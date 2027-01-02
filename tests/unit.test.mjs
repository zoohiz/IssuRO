// node --test tests/unit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sanitizeReturnTo, repoQuery, validEtag, validRepo, withAuthResult } from '../server/validate.js';
import { serializeCookie, isSameOrigin, parseCookies } from '../server/http.js';
import { accessUsable, accessAlive, canRefresh, isLoggedIn, sessionCookie, readSession, txCookie, readTx, SKEW_MS } from '../server/session.js';
import { tokenFields } from '../server/github.js';

const O = 'https://app.example';

test('돌아갈 주소: 다른 사이트로는 보내지 않는다 (Open Redirect 방지)', () => {
  for (const bad of ['https://evil.com', '//evil.com', '/\\evil.com', 'javascript:alert(1)', '/%2F%2Fevil.com/x', 'http://app.example@evil.com', '', null, '/api/auth/me', '/x'.repeat(300)])
    assert.equal(sanitizeReturnTo(bad, O), '/', String(bad));
  assert.equal(sanitizeReturnTo('/?repo=U-SWAGGER/rethere-app&due=2026-12-31', O), '/?repo=U-SWAGGER%2Frethere-app&due=2026-12-31');
  assert.equal(sanitizeReturnTo('/?repo=a/b&due=2026-12-31&x=<script>&auth=ok', O), '/?repo=a%2Fb&due=2026-12-31');
  assert.equal(sanitizeReturnTo('/?repo=../../etc&due=bad', O), '/');
  assert.equal(sanitizeReturnTo('/?change=1&repo=a/b', O), '/?repo=a%2Fb&change=1');
  assert.equal(withAuthResult('/?repo=a%2Fb', 'ok'), '/?repo=a%2Fb&auth=ok');
});

test('저장소 · 페이지 · ETag 검증', () => {
  const q = (s, max = 20) => repoQuery(new URLSearchParams(s), max);
  assert.deepEqual(q('owner=U-SWAGGER&repo=rethere-app&page=2'), { owner: 'U-SWAGGER', repo: 'rethere-app', page: 2 });
  for (const bad of ['owner=a&repo=..', 'owner=-a&repo=b', 'owner=a/b&repo=c', 'owner=a&repo=b&page=0', 'owner=a&repo=b&page=21', 'owner=a&repo=b&page=1e2', 'owner=a&repo=b%2F..', 'repo=b'])
    assert.equal(q(bad), null, bad);
  assert.equal(q('owner=a&repo=b&page=4', 3), null);
  assert.ok(validRepo('a', 'b.c_d-e'));
  assert.ok(validEtag('"abc123"') && validEtag('W/"abc"'));
  assert.ok(!validEtag('abc') && !validEtag('"a"\r\nX: y'));
});

test('쿠키: HttpOnly · SameSite · Secure', () => {
  const c = serializeCookie('__Host-x', 'v', { maxAge: 100, secure: true, sameSite: 'Strict' });
  assert.match(c, /HttpOnly/); assert.match(c, /SameSite=Strict/); assert.match(c, /Secure/); assert.match(c, /Path=\//); assert.doesNotMatch(c, /Domain=/i);
  assert.match(serializeCookie('x', '', { maxAge: 0, secure: false }), /Max-Age=0; Expires=Thu, 01 Jan 1970/);
  const req = new Request(O + '/', { headers: { cookie: 'a=1; b=x%3Dy; a=2' } });
  assert.deepEqual(parseCookies(req), { a: '1', b: 'x=y' });
});

test('같은 출처 확인 (CSRF 방어)', () => {
  const r = (h) => new Request(O + '/api/x', { headers: h });
  assert.ok(isSameOrigin(r({ 'sec-fetch-site': 'same-origin' })));
  assert.ok(!isSameOrigin(r({ 'sec-fetch-site': 'cross-site' })));
  assert.ok(!isSameOrigin(r({ 'sec-fetch-site': 'same-site' })));
  assert.ok(isSameOrigin(r({ origin: O })));
  assert.ok(!isSameOrigin(r({ origin: 'https://evil.com' })));
  assert.ok(!isSameOrigin(r({})));
});

test('토큰 만료 판단', () => {
  const now = 1_000_000_000_000;
  const s = { at: 'a', atExp: now + 60_000, rt: 'r', rtExp: now + 10 * 86400e3 };
  assert.equal(accessUsable(s, now), false, '만료 2분 안이면 미리 갱신');
  assert.equal(accessAlive(s, now), true);
  assert.equal(canRefresh(s, now), true);
  assert.equal(accessUsable({ ...s, atExp: now + SKEW_MS + 1000 }, now), true);
  assert.equal(isLoggedIn({ ...s, atExp: now - 1 }, now), true, 'Access Token이 끝나도 Refresh Token이 살아 있으면 로그인 상태');
  assert.equal(isLoggedIn({ ...s, atExp: now - 1, rtExp: now - 1 }, now), false, '둘 다 끝나면 로그아웃');
  assert.equal(isLoggedIn({ at: 'a', atExp: 0, rt: '' }, now), true, '만료 없는 토큰');
  const f = tokenFields({ access_token: 'ghu_x', expires_in: '28800', refresh_token: 'ghr_y', refresh_token_expires_in: 15897600 }, now);
  assert.equal(f.atExp, now + 28800e3); assert.equal(f.rtExp, now + 15897600e3);
  assert.deepEqual(tokenFields({ access_token: 'gho_x' }, now), { at: 'gho_x', scope: '', atExp: 0, rt: '', rtExp: 0 });
  assert.equal(tokenFields({ access_token: 'gho_x', scope: 'read:org' }, now).scope, 'read:org', '받은 권한을 기록');
});

test('세션 쿠키: 암호화되고, 위조 · 다른 키로는 읽히지 않는다', async () => {
  const cfg = { secure: true, sessionSecret: 'x'.repeat(40) };
  const s = { v: 2, at: 'ghu_secret_access', atExp: Date.now() + 3600e3, rt: 'ghr_secret_refresh', rtExp: Date.now() + 86400e3, login: 'alice', id: 1, avatar: '', iat: Date.now() };
  const set = await sessionCookie(cfg, s);
  assert.match(set, /^__Host-inr_session=/);
  assert.ok(!set.includes('ghu_secret_access') && !set.includes('ghr_secret_refresh'), '쿠키에 토큰이 평문으로 들어가지 않는다');
  const value = set.split(';')[0];
  const read = await readSession(new Request(O, { headers: { cookie: value } }), cfg);
  assert.equal(read.login, 'alice'); assert.equal(read.at, 'ghu_secret_access');
  assert.equal(await readSession(new Request(O, { headers: { cookie: value } }), { ...cfg, sessionSecret: 'y'.repeat(40) }), null);
  assert.equal(await readSession(new Request(O, { headers: { cookie: value.slice(0, -4) + 'AAAA' } }), cfg), null);
  const dead = await sessionCookie(cfg, { ...s, atExp: Date.now() - 1, rtExp: Date.now() - 1 });
  assert.match(dead, /Max-Age=0/, 'Refresh Token까지 만료되면 쿠키를 지운다');
  const tx = await txCookie(cfg, { state: 's', verifier: 'v', ret: '/' });
  assert.match(tx, /SameSite=Lax/);
  assert.equal((await readTx(new Request(O, { headers: { cookie: tx.split(';')[0] } }), cfg)).state, 's');
});

test('요청 주소: Vercel이 넘겨주는 Host 헤더 기준 · APP_BASE_URL과 같을 때만 로그인', async () => {
  const { requestOrigin, authActiveFor } = await import('../server/config.js');
  const req = (url, h = {}) => new Request(url, { headers: h });
  assert.equal(requestOrigin(req('http://internal:3000/api/auth/me', { 'x-forwarded-host': 'issuro-old.vercel.app', 'x-forwarded-proto': 'https' })), 'https://issuro-old.vercel.app');
  assert.equal(requestOrigin(req('http://localhost:3100/x')), 'http://localhost:3100');
  const cfg = { enabled: true, baseOrigin: 'https://issuro-old.vercel.app', missing: [] };
  assert.equal(authActiveFor(req('https://issuro-old.vercel.app/api/auth/me', { host: 'issuro-old.vercel.app' }), cfg), true);
  assert.equal(authActiveFor(req('https://issuro-old-git-feature-zoohi.vercel.app/api/auth/me', { host: 'issuro-old-git-feature-zoohi.vercel.app' }), cfg), false);
  assert.equal(authActiveFor(req('https://issuro-old.vercel.app/'), { ...cfg, enabled: false }), false);
});

test('도메인 변경: APP_BASE_URL만 바꾸면 콜백 주소 · 로그인 허용 주소가 함께 바뀐다', async () => {
  const { getConfig, authActiveFor } = await import('../server/config.js');
  const keep = { ...process.env };
  try {
    Object.assign(process.env, { GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 'secret', SESSION_SECRET: 'x'.repeat(32), APP_BASE_URL: 'https://issuro.vercel.app/' });
    const cfg = getConfig();
    assert.equal(cfg.enabled, true);
    assert.equal(cfg.callbackUrl, 'https://issuro.vercel.app/api/auth/callback');
    assert.equal(cfg.secure, true);
    const req = (host) => new Request('https://' + host + '/api/auth/me', { headers: { host } });
    assert.equal(authActiveFor(req('issuro.vercel.app'), cfg), true);
    assert.equal(authActiveFor(req('issuro-old.vercel.app'), cfg), false, '예전 주소에서는 콜백이 맞지 않으니 로그인을 끈다');
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k];
    Object.assign(process.env, keep);
  }
});

test('예시 노선도 파일: 화면 코드를 모두 담은 HTML 하나로 만든다', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'issuro-example-'));
  try {
    const out = path.join(dir, 'demo.html');
    execFileSync(process.execPath, [fileURLToPath(new URL('../tools/build-example.mjs', import.meta.url)), out, '--home=https://app.example/']);
    const html = readFileSync(out, 'utf8');
    assert.ok(html.includes('window.ISSURO_EXAMPLE=true') && html.includes('window.ISSURO_HOME="https://app.example/"'));
    assert.ok(html.includes('function renderPerson(') && html.includes('.feed.done'), '스크립트와 스타일이 파일 안에 있다');
    assert.ok(!/<script[^>]+src=/.test(html) && !/<link rel="stylesheet" href="\//.test(html), '따로 불러오는 파일이 없다');
    assert.ok(!html.includes('\r'), '줄바꿈이 운영체제와 상관없이 같다');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('홈 화면 앱: 매니페스트와 아이콘이 있고, 예시 노선도 파일에는 넣지 않는다', () => {
  const at = (p) => new URL('../' + p, import.meta.url);
  const m = JSON.parse(readFileSync(at('manifest.json'), 'utf8')), html = readFileSync(at('index.html'), 'utf8');
  assert.equal(m.display, 'standalone'); assert.equal(m.start_url, '/');
  for (const i of m.icons) {
    const png = readFileSync(at(i.src.slice(1)));
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), i.sizes);
  }
  assert.match(html, /<link rel="manifest" href="\/manifest\.json">/); assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/);
  const out = path.join(mkdtempSync(path.join(tmpdir(), 'issuro-')), 'example.html');
  execFileSync(process.execPath, [fileURLToPath(at('tools/build-example.mjs')), out]);
  assert.doesNotMatch(readFileSync(out, 'utf8'), /rel="manifest"|apple-mobile/);
});

test('서비스 워커: 새 코드는 바로 교체되고, 바꿀 알림이 없으면 아무것도 띄우지 않는다', async () => {
  const on = {}, shown = []; let skipped = false;
  const self = {
    addEventListener: (k, f) => { on[k] = f; }, skipWaiting: async () => { skipped = true; },
    registration: { showNotification: async (title, o) => { shown.push({ title, ...o }); }, getNotifications: async () => [] },
  };
  new Function('self', readFileSync(new URL('../sw.js', import.meta.url), 'utf8'))(self);
  on.install({}); assert.ok(skipped, '예전 코드가 계속 알림을 받지 않게 바로 교체한다');
  const push = async (d) => { let job; on.push({ data: { json: () => d }, waitUntil: (p) => { job = p; } }); await job; };
  await push({ title: '승인을 기다려요', tag: 'issuro:wait:1:2', url: 'https://github.com/a/b/pull/2', at: Date.now() });
  assert.deepEqual(shown.map((n) => n.tag), ['issuro:wait:1:2']);
  await push({ clear: 'issuro:wait:1:9', title: '✅ #9 PR은 처리됐어요' });
  assert.equal(shown.length, 1, '바꿀 알림이 없으면 「처리됐어요」를 띄우지 않는다');
});

test('아이폰 알림: Apple로 보낼 때만 열 주소를 넣고, 서비스 워커는 그 알림을 또 띄우지 않는다', async () => {
  const { withAddress } = await import('../server/webhook.js');
  const x = { title: 't', body: 'b', tag: 'g', url: 'https://github.com/a-b/c.d/pull/12' }, apple = 'https://web.push.apple.com/x';
  assert.deepEqual(withAddress('https://issuro.test', apple, x), { ...x, web_push: 8030, notification: { title: 't', body: 'b', tag: 'g', navigate: 'https://issuro.test/open.html?pr=a-b/c.d/12' } });
  assert.equal(withAddress('https://issuro.test', 'https://fcm.googleapis.com/x', x), x);
  const on = {}; let shown = 0;
  new Function('self', readFileSync(new URL('../sw.js', import.meta.url), 'utf8'))({ addEventListener: (k, f) => { on[k] = f; }, registration: { showNotification: async () => { shown++; } } });
  on.push({ notification: {}, data: { json: () => x }, waitUntil() { shown++; } }); assert.equal(shown, 0);
});

test('서비스 워커: 처리된 PR의 알림은 그 PR 주소를 이어받고, 지우지 않고 소리 없이 남긴다', async () => {
  const on = {}, data = { url: 'https://github.com/a/b/pull/9' }; let notes = [{ data, close() { notes = []; } }], shown;
  const self = {
    addEventListener: (k, f) => { on[k] = f; },
    registration: { showNotification: async (title, o) => { shown = o; notes = [{ title, ...o, close() { notes = []; } }]; }, getNotifications: async () => notes },
  };
  new Function('self', readFileSync(new URL('../sw.js', import.meta.url), 'utf8'))(self);
  let job; on.push({ data: { json: () => ({ clear: 'issuro:wait:1:9', title: '✅ #9 PR은 처리됐어요' }) }, waitUntil: (p) => { job = p; } }); await job;
  assert.deepEqual(shown.data, data); assert.equal(shown.tag, 'issuro:wait:1:9'); assert.equal(shown.silent, true);
  await new Promise((r) => setTimeout(r, 1600));  // 예전에는 1.5초 뒤에 지웠다
  assert.deepEqual(notes.map((n) => n.title), ['✅ #9 PR은 처리됐어요']);
});

test('서비스 워커: 알림을 누르면 아이폰은 앱을 여는 화면으로, 다른 기기는 PR 주소로 간다', () => {
  const click = (userAgent, url) => {
    const on = {}, opened = [];
    const self = { navigator: { userAgent }, addEventListener: (k, f) => { on[k] = f; }, clients: { openWindow: async (u) => { opened.push(u); } } };
    new Function('self', readFileSync(new URL('../sw.js', import.meta.url), 'utf8'))(self);
    on.notificationclick({ notification: { close() {}, data: { url } }, waitUntil() {} });
    return opened;
  };
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)', pc = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', pr = 'https://github.com/a-b/c.d/pull/12';
  assert.match(click(iphone, pr).join(), /^\/open\.html\?pr=a-b\/c\.d\/12&at=\d+$/);
  assert.deepEqual(click(pc, pr), [pr]);
  assert.deepEqual([click(iphone, 'https://evil.example/a/b/pull/1'), click(pc, undefined)], [['/'], ['/']]);
});

test('선행과 추천 선행을 나눠 읽는다', () => {
  const src = readFileSync(new URL('../js/deps.js', import.meta.url), 'utf8');
  const { parseDeps, parseSoft, phase, slim } = new Function('repo', src + ';return {parseDeps,parseSoft,phase,slim}')('a/b');
  const body = '## 할 일\n- #3 참고\n\n## 선행\n- #5\n\n## 추천 선행\n- #7\n- #5\n- #1\n\n## 완료 조건\n- #9';
  assert.deepEqual(parseDeps(body, 1), [5]);
  assert.deepEqual(parseSoft(body, 1), [7]);
  assert.deepEqual(parseSoft('추천 선행: #7, #8', 1), [7, 8]);
  assert.deepEqual(parseDeps('추천 선행: #7', 1), []);
  assert.deepEqual(parseDeps('## 필수 선행\n- #4\n\n## 추천 선행\n- #7', 1), [4]);
  assert.deepEqual(parseDeps('필수 선행: #4', 1), [4]);
  // 안 끝났어도 기다리는 중이 되지 않는다
  const a = slim({ number: 1, state: 'open', body: '### 추천 선행\n- #7' }), b = slim({ number: 7, state: 'open', body: '' });
  assert.equal(phase(a, new Map([[1, a], [7, b]])), 'ready');
});
