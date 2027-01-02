// node --test tests/api.test.mjs
// 실제 api/*.js 함수를 로컬 서버로 띄우고 모의 GitHub와 연결해 OAuth 흐름 전체를 시험한다.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, createHmac, createECDH, randomBytes } from 'node:crypto';
import webpush from 'web-push';
import ece from 'http_ece';
import { createMock } from './mock-github.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
import net from 'node:net';
// 다른 프로그램이 쓰는 포트와 겹치지 않게 빈 포트를 고른다
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.once('error', rej); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
const [P_PUSH, P_APP, P_NOENV, P_GH, P_GHAPP, P_DUE] = [await freePort(), await freePort(), await freePort(), await freePort(), await freePort(), await freePort()];
const APP = `http://localhost:${P_APP}`, GH = `http://127.0.0.1:${P_GH}`, NOENV = `http://localhost:${P_NOENV}`, GHAPP = `http://localhost:${P_GHAPP}`, DUE = `http://localhost:${P_DUE}`, PUSH = `http://localhost:${P_PUSH}`;
const VAPID = webpush.generateVAPIDKeys(), HOOK = 'test-webhook-secret-0123456789';
const SECRET = 'test-session-secret-0123456789-abcdefghij';
const mock = createMock({ port: P_GH });
const servers = []; let logs = '';

function startServer(port, env) {
  // 비밀값이 섞이지 않도록 실행에 꼭 필요한 시스템 변수만 넘긴다 (Windows는 SystemRoot 등이 없으면 실행이 안 됨)
  const base = {};
  for (const k of ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'SYSTEMROOT', 'windir', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'ComSpec']) if (process.env[k] !== undefined) base[k] = process.env[k];
  const p = spawn(process.execPath, ['tools/dev-server.mjs'], { cwd: ROOT, env: { ...base, PORT: String(port), ...env } });
  p.stdout.on('data', (d) => { logs += d; }); p.stderr.on('data', (d) => { logs += d; });
  servers.push(p);
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('개발 서버가 시작되지 않았어요 (포트 ' + port + ')\n' + logs)), 10000);
    p.stdout.once('data', () => { clearTimeout(t); res(); });
    p.once('exit', (code) => { clearTimeout(t); rej(new Error('개발 서버가 종료됐어요 (코드 ' + code + ')\n' + logs)); });
  });
}
const control = (c) => fetch(GH + '/__control', { method: 'POST', body: JSON.stringify(c) });
const state = () => fetch(GH + '/__state').then((r) => r.json());

before(async () => {
  await mock.listen();
  await control({ repo: { name: 't/r', issues: Array.from({ length: 3 }, (_, i) => ({ number: i + 1, title: 'Issue ' + (i + 1), state: 'open', state_reason: null, body: '## 선행\n- #1', user: { login: 'x' }, assignees: [{ login: 'alice', avatar_url: 'https://avatars.githubusercontent.com/u/1' }], labels: [{ name: 'bug' }], reactions: { '+1': 0 } })), branches: [{ name: 'main' }, { name: '2-fix' }] } });
  await control({ repo: { name: 't/secret', issues: [], branches: [], private: true } });
  await startServer(P_APP, { GITHUB_CLIENT_ID: 'test-client-id', GITHUB_CLIENT_SECRET: 'test-client-secret', SESSION_SECRET: SECRET, APP_BASE_URL: APP, GITHUB_WEB_BASE_URL: GH, GITHUB_API_BASE_URL: GH });
  await startServer(P_NOENV, {});
  // GitHub App 방식 (GITHUB_APP_SLUG만 더 넣은 같은 설정)
  await startServer(P_GHAPP, { GITHUB_CLIENT_ID: 'test-client-id', GITHUB_CLIENT_SECRET: 'test-client-secret', SESSION_SECRET: SECRET, APP_BASE_URL: GHAPP, GITHUB_WEB_BASE_URL: GH, GITHUB_API_BASE_URL: GH, GITHUB_APP_SLUG: 'issuro-test' });
  // 마감일 저장소까지 연결한 설정
  await startServer(P_DUE, { GITHUB_CLIENT_ID: 'test-client-id', GITHUB_CLIENT_SECRET: 'test-client-secret', SESSION_SECRET: SECRET, APP_BASE_URL: DUE, GITHUB_WEB_BASE_URL: GH, GITHUB_API_BASE_URL: GH, KV_REST_API_URL: GH + '/__redis', KV_REST_API_TOKEN: 'test-redis-token' });
  // PR 알림까지 켠 설정
  await startServer(P_PUSH, { GITHUB_CLIENT_ID: 'test-client-id', GITHUB_CLIENT_SECRET: 'test-client-secret', SESSION_SECRET: SECRET, APP_BASE_URL: PUSH, GITHUB_WEB_BASE_URL: GH, GITHUB_API_BASE_URL: GH, GITHUB_APP_SLUG: 'issuro-test', KV_REST_API_URL: GH + '/__redis', KV_REST_API_TOKEN: 'test-redis-token', VAPID_PUBLIC_KEY: VAPID.publicKey, VAPID_PRIVATE_KEY: VAPID.privateKey, GITHUB_WEBHOOK_SECRET: HOOK });
});
after(async () => { servers.forEach((p) => p.kill()); await mock.close(); });

// 브라우저처럼 쿠키를 기억하는 간단한 클라이언트
class Jar {
  constructor() { this.c = new Map(); }
  header() { return [...this.c].map(([k, v]) => `${k}=${v}`).join('; '); }
  take(res) {
    for (const sc of res.headers.getSetCookie()) {
      const [nv] = sc.split(';'); const i = nv.indexOf('=');
      const k = nv.slice(0, i), v = nv.slice(i + 1);
      if (/Max-Age=0/.test(sc) || v === '') this.c.delete(k); else this.c.set(k, v);
    }
    return res;
  }
  async get(url, headers = {}) { return this.take(await fetch(url, { redirect: 'manual', headers: { cookie: this.header(), 'sec-fetch-site': 'same-origin', ...headers } })); }
  async post(url, headers = {}) { return this.take(await fetch(url, { method: 'POST', redirect: 'manual', headers: { cookie: this.header(), 'sec-fetch-site': 'same-origin', ...headers } })); }
}

async function login(user = 'alice', ret = '/?repo=t/r&due=2026-12-31', base = APP) {
  await control({ nextUser: user, deny: false });
  const jar = new Jar();
  const r1 = await jar.get(base + '/api/auth/login?return=' + encodeURIComponent(ret));
  assert.equal(r1.status, 303);
  const authorize = new URL(r1.headers.get('location'));
  const r2 = await fetch(authorize, { redirect: 'manual' });
  const callback = r2.headers.get('location');
  const r3 = await jar.get(callback);
  return { jar, authorize, r1, r3, callback };
}
const issues = (jar, extra = '', headers = {}) => jar.get(APP + '/api/github/issues?owner=t&repo=r&page=1' + extra, headers);

test('로그인 전: 상태만 알려 주고 캐시하지 않는다', async () => {
  const r = await fetch(APP + '/api/auth/me');
  assert.deepEqual(await r.json(), { enabled: true, loggedIn: false, expired: false, mode: 'oauth' });
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('로그인: PKCE S256 · state · read:org 권한만 · 정해진 콜백 주소', async () => {
  const { jar, authorize, r1, r3 } = await login();
  const q = authorize.searchParams;
  assert.equal(authorize.origin + authorize.pathname, GH + '/login/oauth/authorize');
  assert.equal(q.get('code_challenge_method'), 'S256');
  assert.match(q.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/);
  assert.ok(q.get('state').length >= 32);
  assert.equal(q.get('scope'), 'read:org', '조직 목록 읽기 권한 하나만 요청한다');
  assert.equal(q.get('redirect_uri'), APP + '/api/auth/callback');
  const tx = r1.headers.getSetCookie()[0];
  assert.match(tx, /HttpOnly/); assert.match(tx, /SameSite=Lax/);
  assert.equal(r3.status, 303);
  assert.equal(r3.headers.get('location'), '/?repo=t%2Fr&due=2026-12-31&auth=ok', '저장소와 마감일을 그대로 두고 돌아간다');
  const sc = r3.headers.getSetCookie().join('\n');
  assert.match(sc, /inr_session=.*HttpOnly.*SameSite=Strict/);
  assert.ok(!/ghu_|ghr_/.test(sc), '쿠키에 토큰 평문 없음');
  const me = await jar.get(APP + '/api/auth/me');
  const text = await me.text();
  assert.deepEqual(JSON.parse(text), { enabled: true, loggedIn: true, login: 'alice', avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4', mode: 'oauth' });
  assert.ok(!/ghu_|ghr_|token/i.test(text), '응답에 토큰 없음');
});

test('GitHub에서 아이디를 바꾸면: 프로필 새로고침 때(check=1)만 확인하고, 다시 로그인하지 않아도 바뀐다', async () => {
  const { jar } = await login('alice');
  const me = async (q = '') => (await jar.get(APP + '/api/auth/me' + q)).json();
  try {
    await control({ rename: { user: 'alice', login: 'alice-new' } });
    assert.equal((await me()).login, 'alice', '페이지를 열 때는 GitHub에 묻지 않는다');
    let d = await me('?check=1');
    assert.equal(d.login, 'alice-new'); assert.equal(d.renamed_from, 'alice');
    d = await me();
    assert.equal(d.login, 'alice-new', '새 아이디가 쿠키에 저장된다'); assert.equal(d.renamed_from, undefined);
    assert.equal((await issues(jar)).status, 200, '로그인은 그대로 유지된다');
  } finally { await control({ rename: { user: 'alice', login: 'alice' } }); }
});

test('자동 확인: 바뀐 게 없으면 304, 바뀌면 200이고 내용은 돌려주지 않는다', async () => {
  const { jar } = await login('alice');
  const url = APP + '/api/github/latest?owner=t&repo=r&page=1';
  const a = await jar.get(url);
  assert.equal(a.status, 200);
  assert.deepEqual(Object.keys((await a.json())[0]), ['number']);
  assert.equal((await jar.get(url, { 'if-none-match': a.headers.get('etag') })).status, 304);
});

test('승인 안 된 PR: 내가 올린 것은 빼고 개수 · 가장 최근 시각 · 하나일 때 번호만 돌려주고, 검색 한도는 섞지 않는다', async () => {
  const { jar } = await login('alice');
  await control({ repo: { name: 't/pr', issues: [], branches: [], openPrs: [{ created_at: '2026-12-20T00:00:00Z' }, { created_at: '2026-12-26T00:00:00Z', number: 12, title: '조회 고치기', by: 'bob' }, { created_at: '2026-12-27T00:00:00Z', by: 'alice' }], approved: { alice: [{ number: 9, title: '내 것' }], bob: 5 } } });
  await control({ reset: true });
  const r = await jar.get(APP + '/api/github/open-prs?owner=t&repo=pr&page=1');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-ratelimit-remaining'), null);
  assert.deepEqual(await r.json(), { count: 2, newest: '2026-12-26T00:00:00Z', mine: 1, one: null, mineOne: 9 });
  const asked = (await state()).apiLog;
  assert.deepEqual(asked.map((x) => x.kind), ['graphql'], 'GitHub에는 한 번만 묻는다');
  assert.equal(asked[0].v.wait, 'repo:t/pr is:pr is:open draft:false -review:approved -author:@me sort:created-desc');
  assert.equal(asked[0].v.mine, 'repo:t/pr is:pr is:open draft:false review:approved author:@me');
  // 한 번에 묻지 못하면 승인 안 된 PR 개수라도 예전 방법으로 가져온다
  await control({ graphqlFail: true });
  assert.deepEqual(await (await jar.get(APP + '/api/github/open-prs?owner=t&repo=pr&page=1')).json(), { count: 2, newest: '2026-12-26T00:00:00Z', mine: null });
  await control({ graphqlFail: false });
  const last = (await state()).apiLog.filter((x) => x.kind === 'search').pop();
  assert.equal(last.q, 'repo:t/pr is:pr is:open draft:false -review:approved -author:@me');
  assert.equal((await jar.get(APP + '/api/github/open-prs?owner=t&repo=' + encodeURIComponent('pr is:closed'))).status, 400, '검색어를 끼워 넣을 수 없다');
  assert.equal((await fetch(APP + '/api/github/open-prs?owner=t&repo=pr', { headers: { 'sec-fetch-site': 'same-origin' } })).status, 401);
});

test('로그인 취소 · state 위조 · 진행 쿠키 없음', async () => {
  await control({ deny: true });
  let jar = new Jar();
  let r = await jar.get(APP + '/api/auth/login?return=' + encodeURIComponent('/?repo=t/r'));
  let back = await fetch(r.headers.get('location'), { redirect: 'manual' });
  r = await jar.get(back.headers.get('location'));
  assert.equal(r.headers.get('location'), '/?repo=t%2Fr&auth=cancelled');
  assert.equal(jar.c.size, 0, '세션이 생기지 않는다');
  await control({ deny: false });

  jar = new Jar();
  r = await jar.get(APP + '/api/auth/login?return=/');
  back = await fetch(r.headers.get('location'), { redirect: 'manual' });
  const cb = new URL(back.headers.get('location')); cb.searchParams.set('state', 'forged-state-value');
  r = await jar.get(cb);
  assert.equal(r.headers.get('location'), '/?auth=state');
  assert.ok(![...jar.c.keys()].some((k) => k.includes('session')));

  r = await fetch(APP + '/api/auth/callback?code=x&state=y', { redirect: 'manual' });
  assert.equal(r.headers.get('location'), '/?auth=expired');
});

test('PKCE: 다른 challenge로 받은 코드는 토큰으로 바꿀 수 없다 · 코드는 1회용', async () => {
  const jar = new Jar();
  const r = await jar.get(APP + '/api/auth/login?return=/');
  const a = new URL(r.headers.get('location'));
  const otherChallenge = createHash('sha256').update(randomBytes(32).toString('base64url')).digest('base64url');
  a.searchParams.set('code_challenge', otherChallenge);
  const back = await fetch(a, { redirect: 'manual' });
  const cb = await jar.get(back.headers.get('location'));
  assert.equal(cb.headers.get('location'), '/?auth=error');
  assert.ok(![...jar.c.keys()].some((k) => k.includes('session')));

  // 같은 콜백 주소를 다시 열어도(진행 쿠키를 되살려도) 코드는 다시 쓸 수 없다
  const fresh = new Jar();
  const start = await fresh.get(APP + '/api/auth/login?return=/');
  const auth2 = new URL(start.headers.get('location'));
  const back2 = await fetch(auth2, { redirect: 'manual' });
  const cbUrl = back2.headers.get('location');
  const savedTx = fresh.header();
  assert.equal((await fresh.get(cbUrl)).headers.get('location'), '/?auth=ok');
  const replayJar = new Jar(); replayJar.c = new Map(savedTx.split('; ').map((kv) => [kv.slice(0, kv.indexOf('=')), kv.slice(kv.indexOf('=') + 1)]));
  const replay = await replayJar.get(cbUrl);
  assert.equal(replay.headers.get('location'), '/?auth=error', '이미 쓴 코드는 거절된다');
});

test('Open Redirect: 다른 사이트 주소로는 돌아가지 않는다', async () => {
  for (const ret of ['https://evil.com/', '//evil.com', '/\\evil.com']) {
    const { r3 } = await login('alice', ret);
    assert.equal(r3.headers.get('location'), '/?auth=ok', ret);
  }
});

test('조회 대행: 정해진 경로 · 입력 검증 · 같은 출처 · 로그인 필요', async () => {
  const { jar } = await login();
  const r = await issues(jar);
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.equal(data.length, 3);
  assert.deepEqual(Object.keys(data[0]).sort(), ['assignees', 'body', 'labels', 'number', 'state', 'state_reason', 'title']);
  assert.equal(r.headers.get('x-ratelimit-limit'), '5000');
  assert.ok(r.headers.get('x-ratelimit-remaining'));
  assert.match(r.headers.get('vary'), /Cookie/);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const etag = r.headers.get('etag');
  const before = (await state()).counts.api304;
  const r304 = await issues(jar, '', { 'if-none-match': etag });
  assert.equal(r304.status, 304);
  assert.equal((await state()).counts.api304, before + 1);
  assert.equal((await jar.get(APP + '/api/github/branches?owner=t&repo=r&page=1')).status, 200);

  assert.equal((await jar.get(APP + '/api/github/issues?owner=..&repo=r&page=1')).status, 400);
  assert.equal((await jar.get(APP + '/api/github/issues?owner=t&repo=r&page=21')).status, 400);
  assert.equal((await jar.get(APP + '/api/github/branches?owner=t&repo=r&page=4')).status, 400);
  assert.equal((await jar.get(APP + '/api/github/issues?owner=t&repo=r&page=1&url=https://evil.com')).status, 200, '추가 값은 무시하고 정해진 주소만 부른다');
  assert.equal((await issues(jar, '', { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await new Jar().get(APP + '/api/github/issues?owner=t&repo=r&page=1')).status, 401);
  assert.equal((await jar.post(APP + '/api/github/issues?owner=t&repo=r&page=1')).status, 405);
  const priv = await jar.get(APP + '/api/github/issues?owner=t&repo=secret&page=1');
  assert.equal(priv.status, 404, 'scope 없는 로그인으로는 비공개 저장소를 볼 수 없다');
});

test('토큰 갱신: Access Token이 곧 끝나면 Refresh Token으로 바꾸고 쿠키를 교체한다', async () => {
  await control({ accessTtl: 60, reset: true });
  const { jar } = await login();
  const old = jar.header();
  const r = await issues(jar);
  assert.equal(r.status, 200);
  assert.equal((await state()).counts.refresh, 1);
  assert.match(r.headers.getSetCookie().join(), /inr_session=/);
  assert.notEqual(jar.header(), old, '새 세션 쿠키로 바뀐다');
  await control({ accessTtl: 28800 });
  // 새 Access Token은 길게 유효 → 다시 갱신하지 않는다
  await control({ accessTtl: 28800 });
});

test('동시 갱신: 같은 쿠키로 두 요청이 겹쳐도 로그아웃되지 않는다', async () => {
  await control({ accessTtl: 60, reset: true });
  const { jar } = await login();
  const [a, b] = await Promise.all([issues(jar), issues(jar)]);
  const statuses = [a.status, b.status].sort();
  console.log('# 동시 요청 결과:', statuses.join(', '));
  assert.ok(statuses.every((s) => s === 200 || s === 409), String(statuses));
  const s = await state();
  assert.ok(s.counts.refresh >= 1);
  if (statuses.includes(409)) {
    const retry = await issues(jar, '', { 'x-auth-retry': '1' });   // 브라우저가 새 쿠키로 한 번 더
    assert.equal(retry.status, 200);
  }
  assert.equal((await (await jar.get(APP + '/api/auth/me')).json()).loggedIn, true);
  await control({ accessTtl: 28800 });
});

test('Refresh Token까지 폐기되면 그때만 다시 로그인하게 한다', async () => {
  const { jar } = await login('bob');
  assert.equal((await issues(jar)).status, 200);
  await control({ revokeUser: 'bob', expireAccessOf: 'bob' });
  const first = await issues(jar);
  assert.equal(first.status, 409, '먼저 새 쿠키로 다시 시도하게 한다');
  const second = await issues(jar, '', { 'x-auth-retry': '1' });
  assert.equal(second.status, 401);
  assert.equal((await second.json()).code, 'session_expired');
  assert.match(second.headers.getSetCookie().join(), /Max-Age=0/);
  assert.equal((await (await jar.get(APP + '/api/auth/me')).json()).loggedIn, false);
});

test('로그아웃: 같은 사이트 요청만 받고, 토큰을 폐기하고, 쿠키를 지운다', async () => {
  await control({ reset: true });
  const { jar } = await login();
  assert.equal((await jar.post(APP + '/api/auth/logout', { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await jar.get(APP + '/api/auth/logout')).status, 405);
  const r = await jar.post(APP + '/api/auth/logout');
  assert.equal(r.status, 200);
  assert.match(r.headers.getSetCookie().join(), /Max-Age=0/);
  assert.equal((await state()).counts.revoke, 1);
  assert.equal((await (await jar.get(APP + '/api/auth/me')).json()).loggedIn, false);
});

test('사용자 격리: 각자 자기 토큰으로만 조회한다', async () => {
  await control({ reset: true });
  const A = (await login('alice')).jar, B = (await login('bob')).jar;
  await issues(A); await issues(B); await issues(A);
  const users = (await state()).apiLog.filter((x) => x.kind === 'issues').map((x) => x.user);
  assert.deepEqual(users, ['alice', 'bob', 'alice']);
  assert.equal((await (await A.get(APP + '/api/auth/me')).json()).login, 'alice');
  assert.equal((await (await B.get(APP + '/api/auth/me')).json()).login, 'bob');
});

test('미리보기 주소 · 환경변수 없음: 로그인을 끄고 기존 기능에 맡긴다', async () => {
  assert.deepEqual(await (await fetch(`http://127.0.0.1:${P_APP}/api/auth/me`)).json(), { enabled: false });
  assert.deepEqual(await (await fetch(NOENV + '/api/auth/me')).json(), { enabled: false });
  const r = await fetch(NOENV + '/api/auth/login?return=' + encodeURIComponent('/?repo=t/r'), { redirect: 'manual' });
  assert.equal(r.headers.get('location'), '/?repo=t%2Fr&auth=unavailable');
  assert.equal((await fetch(NOENV + '/api/github/issues?owner=t&repo=r&page=1', { headers: { 'sec-fetch-site': 'same-origin' } })).status, 404);
  const page = await fetch(NOENV + '/');
  assert.equal(page.status, 200);
});

test('마감일 저장: 쓰기 권한이 있는 사람만 바꾸고, 바꾼 날짜는 누구에게나 보인다', async () => {
  await control({ repo: { name: 'due/pub', issues: [], branches: [], writers: ['alice'] } });
  const anon = new Jar(), url = (r) => DUE + '/api/due?owner=due&repo=' + r;
  const save = async (jar, r, due, headers = {}) => jar.take(await fetch(url(r), { method: 'POST', body: JSON.stringify({ due }), headers: { cookie: jar.header(), 'sec-fetch-site': 'same-origin', ...headers } }));
  const seen = async (jar, r) => (await jar.get(url(r))).json();
  const { jar: alice } = await login('alice', '/', DUE), { jar: bob } = await login('bob', '/', DUE);
  assert.equal((await (await alice.get(DUE + '/api/auth/me')).json()).due_store, true);
  assert.deepEqual(await seen(anon, 'pub'), { due: null }, '저장한 적 없음');
  assert.equal((await save(anon, 'pub', '2027-01-10')).status, 401);
  assert.equal((await save(bob, 'pub', '2027-01-10')).status, 403);
  assert.equal((await save(alice, 'pub', '2027-01-10', { 'sec-fetch-site': 'cross-site' })).status, 403);
  for (const bad of ['2027-02-30', 'x', null, 5]) assert.equal((await save(alice, 'pub', bad)).status, 400, String(bad));
  assert.deepEqual(await seen(anon, 'pub'), { due: null }, '거절한 저장은 남지 않는다');
  assert.equal((await save(alice, 'pub', '2027-01-10')).status, 200);
  assert.deepEqual(await seen(anon, 'pub'), { due: '2027-01-10' });
  assert.deepEqual(await seen(bob, 'PUB'), { due: '2027-01-10' }, '대소문자가 달라도 같은 저장소');
  await control({ expireAccessOf: 'alice' });
  assert.equal((await save(alice, 'pub', '')).status, 200, '토큰이 만료됐으면 갱신하고 저장');
  assert.deepEqual(await seen(anon, 'pub'), { due: '' }, '지운 것도 저장된다');
  await control({ redisDown: true });
  assert.equal((await alice.get(url('pub'))).status, 502); assert.equal((await save(alice, 'pub', '2027-01-10')).status, 502);
  await control({ redisDown: false });
});

test('마감일 저장: 비공개 저장소의 날짜는 볼 수 있는 사람에게만 알려 준다', async () => {
  await control({ repo: { name: 'due/priv', issues: [], branches: [], private: true, writers: ['alice'] }, installs: [{ id: 77, account: 'due', repos: ['due/priv'], members: ['alice'] }] });
  const url = DUE + '/api/due?owner=due&repo=priv', { jar: alice } = await login('alice', '/', DUE), { jar: bob } = await login('bob', '/', DUE);
  const save = (jar) => fetch(url, { method: 'POST', body: '{"due":"2027-03-01"}', headers: { cookie: jar.header(), 'sec-fetch-site': 'same-origin' } });
  assert.equal((await save(bob)).status, 403);
  assert.equal((await save(alice)).status, 200);
  assert.deepEqual(await (await alice.get(url)).json(), { due: '2027-03-01' });
  for (const jar of [bob, new Jar()]) assert.deepEqual(await (await jar.get(url)).json(), { due: null });
  await control({ installs: [] });
});

test('마감일 저장소를 연결하지 않으면 저장 기능이 꺼진다', async () => {
  assert.equal((await new Jar().get(APP + '/api/due?owner=t&repo=r')).status, 404);
});

// 알림을 받는 브라우저 흉내: 실제 브라우저처럼 열쇠를 만들고, 받은 암호문을 풀어 본다
class Browser {
  constructor(name) { this.name = name; this.dh = createECDH('prime256v1'); this.dh.generateKeys(); this.secret = randomBytes(16); }
  get sub() { return { endpoint: GH + '/__push/' + this.name, keys: { p256dh: this.dh.getPublicKey('base64url'), auth: this.secret.toString('base64url') } }; }
  async got() { return (await state()).pushes.filter((x) => x.to === this.name).map((x) => JSON.parse(ece.decrypt(Buffer.from(x.body, 'base64'), { version: 'aes128gcm', privateKey: this.dh, authSecret: this.secret.toString('base64url') }).toString())); }
}
const pushCall = async (jar, method, repo, body, headers = {}) => jar.take(await fetch(PUSH + '/api/push?owner=push&repo=' + repo, { method, body: JSON.stringify(body), headers: { cookie: jar.header(), 'sec-fetch-site': 'same-origin', ...headers } }));
let hookNo = 0;
const hook = (event, d, { secret = HOOK, id = 'd-' + ++hookNo } = {}) => { const raw = JSON.stringify(d); return fetch(PUSH + '/api/webhook', { method: 'POST', body: raw, headers: { 'x-github-event': event, 'x-github-delivery': id, 'x-hub-signature-256': 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex') } }); };

test('PR 알림: 올린 사람을 뺀 사람에게 새 PR을, 올린 사람에게 승인을 알린다', async () => {
  for (const [name, id, priv] of [['pub', 501, false], ['priv', 502, true], ['none', 503, false]]) await control({ repo: { name: 'push/' + name, id, issues: [], branches: [], private: priv } });
  await control({ reset: true, installs: [{ id: 88, account: 'push', repos: ['push/pub', 'push/priv'], members: ['alice', 'bob'] }] });
  const { jar: alice } = await login('alice', '/', PUSH), { jar: bob } = await login('bob', '/', PUSH), A = new Browser('a'), B = new Browser('b');
  const me = await (await alice.get(PUSH + '/api/auth/me')).text();
  assert.equal(JSON.parse(me).push, VAPID.publicKey); assert.ok(!me.includes(VAPID.privateKey) && !me.includes(HOOK), '비밀값은 알려 주지 않는다');
  const ids = { alice: 1, bob: 2 };
  const on = (jar, b, repo = 'pub', h) => pushCall(jar, 'POST', repo, b.sub, h);
  assert.equal((await on(new Jar(), A)).status, 401);
  assert.equal((await on(alice, A, 'pub', { 'sec-fetch-site': 'cross-site' })).status, 403);
  for (const endpoint of ['http://169.254.169.254/x', 'https://example.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://fcm.googleapis.com:8443/x', 'x']) assert.equal((await pushCall(alice, 'POST', 'pub', { ...A.sub, endpoint })).status, 400, endpoint);
  const no = await on(alice, A, 'none'); assert.equal(no.status, 403); assert.equal((await no.json()).code, 'not_installed');
  for (const r of ['pub', 'priv']) { assert.equal((await on(alice, A, r)).status, 200); assert.equal((await on(bob, B, r)).status, 200); }

  const C = new Browser('hello'), hi = await pushCall(alice, 'POST', 'pub', { ...C.sub, hello: true }), said = await hi.json();
  assert.ok(said.hello >= 200 && said.hello < 300, '켠 브라우저로 확인 알림을 보낸다'); assert.deepEqual((await C.got()).map((x) => x.title), ['🔔 PR 알림을 켰어요!']);
  assert.deepEqual([(await A.got()).length, (await pushCall(new Jar(), 'DELETE', 'pub', { endpoint: C.sub.endpoint })).status], [0, 200]);

  const pr = (who, extra = {}) => ({ number: 52, title: '로그인 고치기', state: 'open', draft: false, user: { login: who, id: ids[who] }, ...extra });
  const pub = { id: 501, full_name: 'push/pub', private: false }, priv = { id: 502, full_name: 'push/priv', private: true };
  const sent = async (...a) => (await hook(...a)).json();
  assert.equal((await hook('pull_request', { action: 'opened', pull_request: pr('bob'), repository: pub }, { secret: 'wrong-secret-wrong-secret' })).status, 401, '위조한 신호');
  assert.deepEqual(await sent('pull_request', { action: 'opened', pull_request: pr('bob'), repository: pub }, { id: 'same' }), { sent: 1 });
  assert.deepEqual(await sent('pull_request', { action: 'opened', pull_request: pr('bob'), repository: pub }, { id: 'same' }), { sent: 0, repeated: true }, '같은 신호는 한 번만');
  const [first, ...rest] = await A.got(), { at, ...shown } = first;
  assert.ok(Math.abs(Date.now() - at) < 10000 && !rest.length);
  assert.deepEqual([shown], [{ title: '👀 승인을 기다려요!', body: '@bob님의 #52 PR이에요. 지금 한번 봐 주세요 🙌\npush/pub', tag: 'issuro:wait:501:52', url: 'https://github.com/push/pub/pull/52', about: { repo: 501, pr: 52, kind: 'wait' } }]);
  assert.deepEqual(await B.got(), [], '내가 올린 PR은 나에게 알리지 않는다');

  const review = (state, extra) => ({ action: 'submitted', review: { state }, pull_request: pr('bob', extra), repository: pub });
  const late = async (b, about) => (await (await pushCall(new Jar(), 'POST', 'pub', { endpoint: b.sub.endpoint, about })).json()).done;
  assert.equal(await late(A, { repo: 501, pr: 52, kind: 'wait' }), false, '아직 승인 전');
  assert.deepEqual(await sent('pull_request_review', review('approved')), { sent: 1, cleared: 1 });
  assert.equal((await A.got())[1].clear, 'issuro:wait:501:52', '승인되면 남의 승인 요청 알림을 지운다');
  assert.equal(await late(A, { repo: 501, pr: 52, kind: 'wait' }), true); assert.equal(await late(B, { repo: 501, pr: 52, kind: 'approved' }), false);
  assert.equal(await late(new Browser('stranger'), { repo: 501, pr: 52, kind: 'wait' }), false, '등록하지 않은 브라우저에는 알려 주지 않는다');
  assert.deepEqual(await sent('pull_request_review', review('approved')), { sent: 0 }, '두 번째 승인은 알리지 않는다');
  assert.equal((await B.got())[0].title, '🎉 내 PR이 승인됐어요!'); assert.match((await B.got())[0].body, /^이제 머지해 주세요 🚀\n#52 로그인 고치기\npush\/pub$/);
  await sent('pull_request_review', { ...review('approved'), repository: priv });
  assert.ok(!(await B.got())[1].body.includes('로그인 고치기'), '비공개 저장소의 PR 제목은 내보내지 않는다');
  for (const [ev, d] of [['pull_request_review', review('commented')], ['pull_request', { action: 'synchronize', pull_request: pr('bob'), repository: pub }], ['pull_request', { action: 'opened', pull_request: pr('bob', { draft: true }), repository: pub }], ['ping', { zen: 'x' }]]) assert.deepEqual(await sent(ev, d), { sent: 0 }, ev + d.action);

  // 머지하면 승인 알림도 지우고, 승인된 PR은 다시 열어도 승인을 기다린다고 알리지 않는다. 승인이 취소되면 다음 승인을 다시 알린다
  const act = (action) => sent('pull_request', { action, pull_request: pr('bob', action === 'closed' ? { state: 'closed' } : {}), repository: pub });
  assert.deepEqual(await act('closed'), { sent: 0, cleared: 1 }); assert.equal((await B.got()).at(-1).clear, 'issuro:approved:501:52');
  assert.equal(await late(B, { repo: 501, pr: 52, kind: 'approved' }), true);
  assert.deepEqual(await act('reopened'), { sent: 0 }); assert.equal(await late(B, { repo: 501, pr: 52, kind: 'approved' }), false);
  await sent('pull_request_review', { ...review('dismissed'), action: 'dismissed' });
  assert.deepEqual(await sent('pull_request_review', review('approved')), { sent: 1 });
  // 승인 없이 머지해도 승인 요청 알림을 지운다
  const other = (action, state) => sent('pull_request', { action, pull_request: pr('bob', { number: 70, state }), repository: pub });
  assert.deepEqual([await other('opened', 'open'), await other('closed', 'closed'), await other('closed', 'closed')], [{ sent: 1 }, { sent: 0, cleared: 1 }, { sent: 0 }]);

  // 저장소 탭 하나를 닫으면 그 저장소만 빠진다
  const opened = (n, repository) => sent('pull_request', { action: 'opened', pull_request: pr('alice', { number: n }), repository });
  assert.equal((await pushCall(bob, 'DELETE', 'pub', { endpoint: B.sub.endpoint, repo: 501 })).status, 200);
  assert.deepEqual([await opened(60, pub), await opened(61, priv)], [{ sent: 0 }, { sent: 1 }]);
  assert.equal((await pushCall(bob, 'DELETE', 'pub', { endpoint: B.sub.endpoint, repo: 'x' })).status, 400);
  assert.deepEqual(await (await on(bob, B, 'pub')).json(), { ok: true, id: 501 });

  // 같은 브라우저에서 다른 사람이 로그인하면 앞사람의 알림은 모두 지운다
  assert.equal((await on(bob, A, 'pub')).status, 200);
  assert.deepEqual(await sent('pull_request', { action: 'opened', pull_request: pr('bob', { number: 80 }), repository: priv }), { sent: 0 }, 'alice의 priv 등록도 사라진다');
  // 지워진 구독은 다음부터 보내지 않고, 끄면 모든 저장소에서 빠진다
  await control({ pushGone: ['a'] });
  assert.deepEqual(await opened(81, pub), { sent: 1 });
  await control({ pushGone: [] });
  assert.deepEqual(await opened(82, pub), { sent: 1 }, 'a는 지워졌다');
  const dead = await on(bob, A, 'pub'); assert.equal(dead.status, 410); assert.equal((await dead.json()).code, 'gone', '없어진 주소로는 다시 등록하지 않고 새로 만들라고 알린다');
  assert.equal((await pushCall(new Jar(), 'DELETE', 'pub', { endpoint: B.sub.endpoint })).status, 200, '로그인이 만료돼도 끌 수 있다');
  for (const repository of [pub, priv]) assert.deepEqual(await opened(83, repository), { sent: 0 });
  await control({ installs: [] });
});

test('PR 알림을 설정하지 않으면 기능이 꺼진다', async () => {
  for (const p of ['push', 'webhook']) assert.equal((await new Jar().post(APP + '/api/' + p)).status, 404);
});

test('서버 로그에 토큰 · 비밀값이 남지 않는다', () => {
  assert.ok(!logs.includes(VAPID.privateKey) && !logs.includes(HOOK) && !logs.includes('/__push/'));
  assert.ok(!/ghu_|ghr_|test-redis-token|test-client-secret|test-session-secret/.test(logs), logs.slice(0, 500));
});

test('내 저장소 목록: 로그인해야 하고, 공개 저장소만 필요한 값만 돌려준다', async () => {
  const anon = await fetch(APP + '/api/github/repos?page=1', { headers: { 'sec-fetch-site': 'same-origin' } });
  assert.equal(anon.status, 401);
  assert.equal((await fetch(APP + '/api/github/repos?page=9', { headers: { 'sec-fetch-site': 'same-origin' } })).status, 400);
  const { jar } = await login('alice');
  const r = await jar.get(APP + '/api/github/repos?page=1');
  assert.equal(r.status, 200);
  const list = await r.json();
  assert.ok(list.some((x) => x.full_name === 't/r'));
  assert.ok(!list.some((x) => x.full_name === 't/secret'));
  assert.deepEqual(Object.keys(list[0]).sort(), ['archived', 'description', 'fork', 'full_name', 'has_issues', 'id', 'open_issues', 'owner_type', 'pushed_at']);
  assert.ok(r.headers.get('x-ratelimit-limit'));
  const cross = await jar.get(APP + '/api/github/repos?page=1', { 'sec-fetch-site': 'cross-site' });
  assert.equal(cross.status, 403);
});

test('조직 목록 · 조직 저장소: 로그인해야 하고, 공개 저장소만 필요한 값만 돌려준다', async () => {
  await control({ repo: { name: 'acme/app', org: true, description: '조직 앱', issues: [], branches: [] } });
  await control({ repo: { name: 'acme/hidden', org: true, issues: [], branches: [], private: true } });
  assert.equal((await fetch(APP + '/api/github/orgs', { headers: { 'sec-fetch-site': 'same-origin' } })).status, 401);
  // 예전 로그인처럼 read:org 없이 받은 토큰: 공개 멤버십만
  await control({ grantScope: false, privateOrgs: ['u-swagger'] });
  const old = (await login('alice')).jar;
  const po = await old.get(APP + '/api/github/orgs');
  assert.equal(po.status, 200);
  assert.equal(po.headers.get('x-issuro-orgs'), 'public');
  assert.deepEqual((await po.json()).map((x) => x.login), ['acme']);
  // read:org를 받은 로그인: 비공개 멤버십 조직까지
  await control({ grantScope: true });
  const { jar } = await login('alice');
  const o = await jar.get(APP + '/api/github/orgs');
  assert.equal(o.status, 200);
  assert.equal(o.headers.get('x-issuro-orgs'), 'all');
  const orgs = await o.json();
  assert.deepEqual(orgs.map((x) => x.login).sort(), ['acme', 'u-swagger']);
  // 접근 제한이 걸려 /user/orgs에서 빠진 조직도, 공개 멤버십이면 함께 보여 준다
  await control({ restrictedOrgs: ['acme'] });
  const rr = await jar.get(APP + '/api/github/orgs');
  assert.deepEqual((await rr.json()).map((x) => x.login).sort(), ['acme', 'u-swagger']);
  await control({ restrictedOrgs: [] });
  assert.deepEqual(Object.keys(orgs[0]).sort(), ['avatar_url', 'login']);
  assert.equal((await jar.get(APP + '/api/github/org-repos?org=bad%2Fname&page=1')).status, 400);
  assert.equal((await jar.get(APP + '/api/github/org-repos?page=1')).status, 400);
  const r = await jar.get(APP + '/api/github/org-repos?org=acme&page=1');
  assert.equal(r.status, 200);
  const list = await r.json();
  assert.deepEqual(list.map((x) => x.full_name), ['acme/app']);
  assert.equal((await jar.get(APP + '/api/github/org-repos?org=acme&page=1', { 'sec-fetch-site': 'cross-site' })).status, 403);
});


test('GitHub App 방식: scope 없이 로그인, 설치한 계정 · 조직의 저장소(비공개 포함)를 보여 준다', async () => {
  await control({ repo: { name: 'team/web', org: true, issues: [{ number: 1, title: 'A', state: 'open', state_reason: null, body: '', user: { login: 'x' }, assignees: [], labels: [] }], branches: [], private: true } });
  await control({ installs: [
    { id: 11, account: 'alice', type: 'user', selection: 'all', repos: ['t/r'] },
    { id: 22, account: 'team', type: 'org', selection: 'selected', repos: ['team/web'], members: ['alice'] },
    { id: 33, account: 'other', type: 'org', repos: ['t/secret'], members: ['bob'] },
  ] });
  const { jar, authorize } = await login('alice', '/', GHAPP);
  assert.equal(authorize.searchParams.get('scope'), null, 'GitHub App은 scope를 보내지 않는다');
  const me = await (await jar.get(GHAPP + '/api/auth/me')).json();
  assert.equal(me.mode, 'app');
  assert.equal(me.install_url, GH + '/apps/issuro-test/installations/select_target');
  const ins = await (await jar.get(GHAPP + '/api/github/installs')).json();
  assert.deepEqual(ins.map((x) => [x.id, x.account, x.type]), [[11, 'alice', 'user'], [22, 'team', 'org']]);
  assert.deepEqual(Object.keys(ins[0]).sort(), ['account', 'avatar_url', 'id', 'selection', 'type']);
  const rr = await jar.get(GHAPP + '/api/github/install-repos?id=22&page=1');
  assert.equal(rr.status, 200);
  const repos = await rr.json();
  assert.deepEqual(repos.map((x) => [x.full_name, x.private]), [['team/web', true]]);
  assert.equal((await jar.get(GHAPP + '/api/github/install-repos?id=33&page=1')).status, 404, '내가 속하지 않은 설치는 못 본다');
  assert.equal((await jar.get(GHAPP + '/api/github/install-repos?id=abc&page=1')).status, 400);
  // 설치된 비공개 저장소의 이슈도 사용자 토큰으로 읽힌다
  const iss = await jar.get(GHAPP + '/api/github/issues?owner=team&repo=web&page=1');
  assert.equal(iss.status, 200);
  assert.equal((await iss.json()).length, 1);
  // 설치 없이 볼 수 있는 내 공개 저장소
  await control({ repo: { name: 'alice/blog', issues: [], branches: [] } });
  const pub = await jar.get(GHAPP + '/api/github/public-repos?page=1');
  assert.equal(pub.status, 200);
  assert.ok((await pub.json()).some((r) => r.full_name === 'alice/blog'));
  // OAuth App 방식 서버에서는 설치 목록 주소가 없다
  const { jar: j2 } = await login('alice');
  assert.equal((await j2.get(APP + '/api/github/installs')).status, 404);
  assert.equal((await (await j2.get(APP + '/api/auth/me')).json()).mode, 'oauth');
  // OAuth App 토큰으로 설치 목록을 물으면(앱 방식으로 바꾼 직후) 세션을 끝내고 다시 로그인하게 한다
  await control({ installsForbidden: true });
  const old = await jar.get(GHAPP + '/api/github/installs');
  assert.equal(old.status, 401);
  assert.match(old.headers.get('set-cookie') || '', /Max-Age=0|Expires=Thu, 01 Jan 1970/i);
  await control({ installsForbidden: false, installs: [] });
});

test('GitHub App 설치하면서 로그인: IssuRO에서 시작한 설치만 로그인시키고, 설치 정보를 화면에 넘긴다', async () => {
  await control({ repo: { name: 'team/web', org: true, issues: [], branches: [], private: true } });
  await control({ installs: [], installFlow: { callback: GHAPP + '/api/auth/callback', user: 'alice', action: 'install', install: { id: 44, account: 'team', type: 'org', repos: ['team/web'], members: ['alice'] } } });
  const jar = new Jar();
  const r1 = await jar.get(GHAPP + '/api/auth/install?return=' + encodeURIComponent('/'));
  assert.equal(r1.status, 303);
  assert.equal(r1.headers.get('location'), GH + '/apps/issuro-test/installations/select_target');
  const back = await fetch(r1.headers.get('location'), { redirect: 'manual' });
  const cbUrl = back.headers.get('location');
  const cb = new URL(cbUrl);
  assert.equal(cb.searchParams.get('state'), null, '설치 흐름에서는 GitHub가 state를 주지 않는다');
  // 다른 브라우저(설치 시작 표시 없음)가 같은 콜백 주소를 열면 로그인시키지 않는다
  const other = new Jar();
  const o = await other.get(cbUrl);
  assert.equal(o.headers.get('location'), '/?installation_id=44&setup_action=install');
  assert.ok(![...other.c.keys()].some((k) => k.includes('session')));
  // 시작한 브라우저는 로그인되고, 화면이 방금 설치한 곳을 알 수 있다
  const r3 = await jar.get(cbUrl);
  assert.equal(r3.headers.get('location'), '/?auth=ok&installation_id=44&setup_action=install');
  const me = await (await jar.get(GHAPP + '/api/auth/me')).json();
  assert.equal(me.loggedIn, true);
  assert.equal(me.login, 'alice');
  const ins = await (await jar.get(GHAPP + '/api/github/installs')).json();
  assert.ok(ins.some((x) => x.id === 44 && x.account === 'team'));
  // 설치 시작 표시로 보통 로그인(state 있는 콜백)을 받지 않는다
  const j3 = new Jar();
  await j3.get(GHAPP + '/api/auth/install?return=/');
  const fake = await j3.get(GHAPP + '/api/auth/callback?code=x&state=y');
  assert.equal(fake.headers.get('location'), '/?auth=state');
  // OAuth App 방식 서버에서는 설치 화면 대신 보통 로그인으로
  const j4 = new Jar();
  const r4 = await j4.get(APP + '/api/auth/install?return=/');
  assert.match(r4.headers.get('location'), /^\/api\/auth\/login\?return=/);
  // 보통 로그인: 연결된 곳이 없으면 로그인된 채 바로 설치 화면으로, 있으면 IssuRO로
  await control({ installs: [] });
  const first = await login('alice', '/', GHAPP);
  assert.equal(first.r3.headers.get('location'), GH + '/apps/issuro-test/installations/select_target');
  assert.equal((await (await first.jar.get(GHAPP + '/api/auth/me')).json()).loggedIn, true);
  const onMap = await login('alice', '/?repo=t/r', GHAPP);
  assert.match(onMap.r3.headers.get('location'), /auth=ok/);
  await control({ installs: [{ id: 44, account: 'team', type: 'org', repos: ['team/web'], members: ['alice'] }] });
  assert.equal((await login('alice', '/', GHAPP)).r3.headers.get('location'), '/?auth=ok');
  await control({ installs: [], installFlow: null });
});

test('배포 한도: Vercel Hobby 요금제는 함수 12개까지, 모르는 조회 주소는 404', async () => {
  const { readdirSync } = await import('node:fs');
  const n = readdirSync(new URL('../api/', import.meta.url), { recursive: true }).filter((f) => String(f).endsWith('.js')).length;
  assert.ok(n <= 12, `api/ 함수가 ${n}개예요 (최대 12개)`);
  assert.equal((await fetch(APP + '/api/github/nope')).status, 404);
  assert.equal((await fetch(APP + '/api/github/constructor')).status, 404);
});
