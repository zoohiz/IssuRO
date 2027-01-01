// 테스트 전용 모의 GitHub 서버 (OAuth · REST API 일부)
// 실제 GitHub처럼: PKCE S256 확인, 인가 코드 1회용, Refresh Token 1회용(쓰면 예전 토큰 둘 다 무효), ETag 304, 조회 한도 헤더.
import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';

const CLIENT_ID = 'test-client-id';
const CLIENT_SECRET = 'test-client-secret';
const b64url = (b) => Buffer.from(b).toString('base64url');
const rand = (p) => p + randomBytes(18).toString('hex');

export function createMock({ port = 3200 } = {}) {
  const st = {
    nextUser: 'alice', deny: false, accessTtl: 28800, refreshTtl: 15897600,
    codes: new Map(), access: new Map(), refresh: new Map(),
    counts: { exchange: 0, refresh: 0, refreshRejected: 0, revoke: 0, api: 0, api304: 0 },
    apiLog: [], authorizeLog: [], pushes: [], rate: new Map(), forceRate: null,
  };
  const users = {
    alice: { login: 'alice', id: 1, avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' },
    bob: { login: 'bob', id: 2, avatar_url: 'https://avatars.githubusercontent.com/u/2?v=4' },
  };
  const repos = new Map();   // 'owner/name' -> { issues:[], branches:[], private:bool }
  const redis = new Map();   // 마감일 저장소
  const etagOf = (data) => '"' + createHash('sha1').update(JSON.stringify(data)).digest('hex') + '"';

  function issueTokens(user, scope = '') {
    const at = rand('ghu_'), rt = rand('ghr_'), now = Date.now();
    st.access.set(at, { user, scope, exp: now + st.accessTtl * 1000, revoked: false });
    st.refresh.set(rt, { user, scope, at, exp: now + st.refreshTtl * 1000, used: false });
    return { access_token: at, token_type: 'bearer', scope, expires_in: String(st.accessTtl), refresh_token: rt, refresh_token_expires_in: String(st.refreshTtl) };
  }
  function tokenUser(req) {
    const m = (req.headers.authorization || '').match(/^Bearer (.+)$/);
    if (!m) return null;
    const t = st.access.get(m[1]);
    if (!t || t.revoked || Date.now() > t.exp) return false;
    return t.user;
  }
  function rateHeaders(key, count) {
    let r = st.rate.get(key);
    if (!r || Date.now() > r.reset) { r = { limit: 5000, used: 0, reset: Date.now() + 3600e3 }; st.rate.set(key, r); }
    if (count) r.used++;
    return { 'x-ratelimit-limit': String(r.limit), 'x-ratelimit-remaining': String(Math.max(0, r.limit - r.used)), 'x-ratelimit-reset': String(Math.floor(r.reset / 1000)), 'x-ratelimit-used': String(r.used), 'x-ratelimit-resource': 'core' };
  }
  const body = (req) => new Promise((res) => { let d = ''; req.on('data', (c) => { d += c; }); req.on('end', () => res(d)); });
  const send = (res, status, data, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers });
    res.end(data === undefined ? '' : JSON.stringify(data));
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    const p = url.pathname;

    // ----- 테스트 제어 -----
    if (p === '/__control' && req.method === 'POST') {
      const c = JSON.parse((await body(req)) || '{}');
      for (const k of ['nextUser', 'deny', 'accessTtl', 'refreshTtl', 'forceRate', 'grantScope', 'privateOrgs', 'restrictedOrgs', 'installs', 'installsForbidden', 'installFlow', 'graphqlFail', 'redisDown', 'pushGone']) if (k in c) st[k] = c[k];
      if (c.revokeUser) { for (const t of st.access.values()) if (t.user === c.revokeUser) t.revoked = true; for (const t of st.refresh.values()) if (t.user === c.revokeUser) t.used = true; }
      if (c.expireAccessOf) for (const t of st.access.values()) if (t.user === c.expireAccessOf) t.exp = Date.now() - 1;
      if (c.rename) users[c.rename.user].login = c.rename.login; // GitHub에서 아이디를 바꾼 상황
      if (c.repo) repos.set(c.repo.name, c.repo);
      if (c.reset) { st.counts = { exchange: 0, refresh: 0, refreshRejected: 0, revoke: 0, api: 0, api304: 0 }; st.apiLog = []; st.authorizeLog = []; st.pushes = []; }
      return send(res, 200, { ok: true });
    }
    if (p === '/__state') return send(res, 200, { counts: st.counts, pushes: st.pushes, apiLog: st.apiLog, authorizeLog: st.authorizeLog, liveAccess: [...st.access.values()].filter((t) => !t.revoked && Date.now() < t.exp).length });

    // ----- OAuth 인가 화면 (사용자가 승인 / 취소했다고 치고 바로 돌려보낸다) -----
    if (p === '/login/oauth/authorize') {
      const q = Object.fromEntries(url.searchParams);
      st.authorizeLog.push(q);
      if (q.client_id !== CLIENT_ID) return send(res, 400, { error: 'bad client' });
      if (q.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(q.code_challenge || '')) return send(res, 400, { error: 'pkce required' });
      const back = new URL(q.redirect_uri);
      if (st.deny) { back.searchParams.set('error', 'access_denied'); back.searchParams.set('state', q.state || ''); }
      else {
        const code = rand('code_');
        st.codes.set(code, { challenge: q.code_challenge, redirect: q.redirect_uri, user: st.nextUser, scope: st.grantScope === false ? '' : (q.scope || ''), exp: Date.now() + 600e3 });
        back.searchParams.set('code', code); back.searchParams.set('state', q.state || '');
      }
      res.writeHead(302, { Location: back.toString() }); return res.end();
    }

    // ----- GitHub App 설치 화면 흉내: 사용자가 계정 · 조직과 저장소를 골라 Install(& Authorize)을 누른 것으로 친다 -----
    const sel = p.match(/^\/apps\/([^/]+)\/installations\/(select_target|new)$/);
    if (sel) {
      const f = st.installFlow;
      if (!f) return send(res, 404, { message: 'no install flow' });
      st.installLog = [...(st.installLog || []), { slug: sel[1], path: sel[2] }];
      if (f.action === 'install' && f.install) st.installs = [...(st.installs || []).filter((x) => x.id !== f.install.id), f.install];
      const back = new URL(f.callback);
      if (f.withAuth !== false) {
        const code = rand('code_');
        st.codes.set(code, { install: true, user: f.user || st.nextUser, scope: '', exp: Date.now() + 600e3 });
        back.searchParams.set('code', code);
      }
      if (f.install && f.action !== 'request') back.searchParams.set('installation_id', String(f.install.id));
      back.searchParams.set('setup_action', f.action || 'install');
      res.writeHead(302, { Location: back.toString() }); return res.end();
    }

    // ----- 토큰 발급 · 갱신 -----
    if (p === '/login/oauth/access_token' && req.method === 'POST') {
      const b = JSON.parse((await body(req)) || '{}');
      if (b.client_id !== CLIENT_ID || b.client_secret !== CLIENT_SECRET) return send(res, 200, { error: 'incorrect_client_credentials' });
      if (b.grant_type === 'refresh_token') {
        st.counts.refresh++;
        const r = st.refresh.get(b.refresh_token);
        if (!r || r.used || Date.now() > r.exp) { st.counts.refreshRejected++; return send(res, 200, { error: 'bad_refresh_token' }); }
        r.used = true;
        const old = st.access.get(r.at); if (old) old.revoked = true;   // 예전 Access Token도 무효
        return send(res, 200, issueTokens(r.user, r.scope));
      }
      st.counts.exchange++;
      const c = st.codes.get(b.code);
      if (!c || Date.now() > c.exp) return send(res, 200, { error: 'bad_verification_code' });
      st.codes.delete(b.code);                                          // 1회용
      if (c.install) return send(res, 200, issueTokens(c.user, c.scope));   // 설치와 함께 받은 코드: PKCE · redirect_uri 없음
      if (b.redirect_uri !== c.redirect) return send(res, 200, { error: 'redirect_uri_mismatch' });
      const challenge = b64url(createHash('sha256').update(String(b.code_verifier || '')).digest());
      if (challenge !== c.challenge) return send(res, 200, { error: 'bad_verification_code', error_description: 'code_verifier mismatch' });
      return send(res, 200, issueTokens(c.user, c.scope));
    }

    // ----- 마감일 저장소 흉내 (Upstash Redis REST) -----
    if (p === '/__redis' && req.method === 'POST') {
      if (req.headers.authorization !== 'Bearer test-redis-token') return send(res, 401, { error: 'WRONGPASS invalid password' });
      if (st.redisDown) return send(res, 400, { error: 'ERR down' });
      const [cmd, key, value, ...more] = JSON.parse(await body(req));
      const box = (make) => { if (!redis.has(key)) redis.set(key, make()); return redis.get(key); };
      if (cmd === 'HSET') { box(() => new Map()).set(value, more[0]); return send(res, 200, { result: 1 }); }
      if (cmd === 'HDEL') { redis.get(key)?.delete(value); return send(res, 200, { result: 1 }); }
      if (cmd === 'HGETALL') return send(res, 200, { result: [...(redis.get(key) || [])].flat() });
      if (cmd === 'SADD') { [value, ...more].forEach((v) => box(() => new Set()).add(v)); return send(res, 200, { result: 1 }); }
      if (cmd === 'SREM') { redis.get(key)?.delete(value); return send(res, 200, { result: 1 }); }
      if (cmd === 'SISMEMBER') return send(res, 200, { result: redis.get(key)?.has(value) ? 1 : 0 });
      if (cmd === 'SMEMBERS') return send(res, 200, { result: [...(redis.get(key) || [])] });
      if (cmd === 'EXPIRE') return send(res, 200, { result: 1 });
      if (cmd === 'DEL') { [key, value, ...more].forEach((k) => redis.delete(k)); return send(res, 200, { result: 1 }); }
      if (cmd === 'SET' && more.includes('NX') && redis.has(key)) return send(res, 200, { result: null });
      if (cmd === 'SET') { redis.set(key, value); return send(res, 200, { result: 'OK' }); }
      return send(res, 200, { result: redis.has(key) ? redis.get(key) : null });
    }

    // ----- 브라우저 회사의 푸시 서버 흉내: 받은 암호문을 그대로 모아 둔다 (pushGone에 있으면 지워진 구독) -----
    if (p.startsWith('/__push/') && req.method === 'POST') {
      const chunks = []; for await (const c of req) chunks.push(c);
      const to = p.slice(8);
      if ((st.pushGone || []).includes(to)) return send(res, 410, {});
      st.pushes.push({ to, body: Buffer.concat(chunks).toString('base64'), auth: req.headers.authorization || '', encoding: req.headers['content-encoding'] });
      res.writeHead(201); return res.end();
    }

    // ----- REST API -----
    // 저장소 하나: writers에 있는 사람만 쓰기 권한
    const one = p.match(/^\/repos\/([^/]+\/[^/]+)$/);
    if (one) {
      const u = tokenUser(req);
      if (!u) return send(res, 401, { message: 'Bad credentials' });
      const r = repos.get(one[1]);
      if (!r || (r.private && !(st.installs || []).some((x) => x.repos.includes(one[1]) && (!x.members || x.members.includes(u))))) return send(res, 404, { message: 'Not Found' });
      return send(res, 200, { id: r.id || 0, full_name: one[1], private: !!r.private, permissions: { admin: false, push: (r.writers || []).includes(u), pull: true } });
    }
    if (p === '/user') {
      const u = tokenUser(req);
      if (!u) return send(res, 401, { message: 'Bad credentials' });
      return send(res, 200, users[u]);
    }
    const tokDel = p.match(/^\/applications\/([^/]+)\/token$/);
    if (tokDel && req.method === 'DELETE') {
      const basic = Buffer.from(CLIENT_ID + ':' + CLIENT_SECRET).toString('base64');
      if (req.headers.authorization !== 'Basic ' + basic) return send(res, 401, { message: 'Bad credentials' });
      const b = JSON.parse((await body(req)) || '{}');
      const t = st.access.get(b.access_token); if (t) t.revoked = true;
      st.counts.revoke++;
      res.writeHead(204); return res.end();
    }
    // ----- GitHub App: 설치 목록 · 설치 저장소 -----
    if (p === '/user/installations') {
      const u = tokenUser(req);
      if (!u) return send(res, 401, { message: 'Bad credentials' });
      st.apiLog.push({ user: u, kind: 'user-installations' });
      if (st.installsForbidden) return send(res, 403, { message: 'You must authenticate with an access token authorized to a GitHub App in order to list installations' }, rateHeaders(u, true));
      const list = (st.installs || []).filter((x) => !x.members || x.members.includes(u));
      return send(res, 200, { total_count: list.length, installations: list.map((x) => ({ id: x.id, account: { login: x.account, type: x.type === 'org' ? 'Organization' : 'User', avatar_url: 'https://avatars.githubusercontent.com/u/' + x.id + '?v=4' }, repository_selection: x.selection || 'selected', app_slug: 'issuro-test', suspended_at: null })) }, rateHeaders(u, true));
    }
    const ir = p.match(/^\/user\/installations\/(\d+)\/repositories$/);
    if (ir) {
      const u = tokenUser(req);
      if (!u) return send(res, 401, { message: 'Bad credentials' });
      st.apiLog.push({ user: u, kind: 'installation-repos', id: Number(ir[1]) });
      const ins = (st.installs || []).find((x) => x.id === Number(ir[1]) && (!x.members || x.members.includes(u)));
      if (!ins) return send(res, 404, { message: 'Not Found' });
      const list = ins.repos.map((name, i) => { const r = repos.get(name) || {}; return { id: r.id || 0, full_name: name, private: !!r.private, description: r.description || null, pushed_at: new Date(Date.now() - i * 3600e3).toISOString(), archived: false, owner: { login: name.split('/')[0], type: ins.type === 'org' ? 'Organization' : 'User' } }; });
      return send(res, 200, { total_count: list.length, repositories: list }, rateHeaders(u, true));
    }
    if (p === '/user/orgs') {
      const m2 = (req.headers.authorization || '').match(/^Bearer (.+)$/); const t = m2 && st.access.get(m2[1]);
      const u = tokenUser(req);
      if (!u) return send(res, 401, { message: 'Bad credentials' });
      st.apiLog.push({ user: u, kind: 'user-orgs-all' });
      if (!String(t.scope || '').split(/[ ,]+/).includes('read:org')) return send(res, 403, { message: 'Missing read:org' });
      const orgs = new Set([...repos.entries()].filter(([, r]) => r.org && (!r.members || r.members.includes(u))).map(([n]) => n.split('/')[0]));
      for (const o of (st.privateOrgs || [])) orgs.add(o);
      for (const o of (st.restrictedOrgs || [])) orgs.delete(o);   // OAuth 앱 접근 제한이 걸린 조직은 빠진다
      return send(res, 200, [...orgs].map((login, i) => ({ login, id: 100 + i, avatar_url: 'https://avatars.githubusercontent.com/u/' + (100 + i) + '?v=4' })), rateHeaders(u, true));
    }
    const uo = p.match(/^\/users\/([^/]+)\/orgs$/);
    if (uo) {
      const u = tokenUser(req);
      if (!u) return send(res, 401, { message: 'Bad credentials' });
      st.apiLog.push({ user: u, kind: 'user-orgs', who: uo[1] });
      const orgs = new Set([...repos.entries()].filter(([, r]) => r.org && (!r.members || r.members.includes(uo[1]))).map(([n]) => n.split('/')[0]));
      return send(res, 200, [...orgs].map((login, i) => ({ login, id: 100 + i, avatar_url: 'https://avatars.githubusercontent.com/u/' + (100 + i) + '?v=4' })), rateHeaders(u, true));
    }
    const ur = p.match(/^\/users\/([^/]+)\/repos$/);
    if (ur) {
      const u = tokenUser(req);
      if (!u) return send(res, 401, { message: 'Bad credentials' });
      st.apiLog.push({ user: u, kind: 'users-repos', who: ur[1], q: url.search });
      const list = [...repos.entries()].filter(([n, r]) => n.split('/')[0] === ur[1] && !r.private && !r.org)
        .map(([name, r], i) => ({ full_name: name, private: false, description: r.description || null, pushed_at: new Date(Date.now() - i * 3600e3).toISOString(), archived: false, fork: false, owner: { login: ur[1], type: 'User' } }));
      return send(res, 200, list, rateHeaders(u, true));
    }
    const or = p.match(/^\/orgs\/([^/]+)\/repos$/);
    if (or) {
      const u = tokenUser(req);
      if (!u) return send(res, 401, { message: 'Bad credentials' });
      st.apiLog.push({ user: u, kind: 'org-repos', org: or[1], q: url.search });
      const list = [...repos.entries()].filter(([n, r]) => n.split('/')[0] === or[1] && !r.private)
        .map(([name, r], i) => ({ full_name: name, private: false, description: r.description || null, pushed_at: new Date(Date.now() - i * 3600e3).toISOString(), open_issues_count: r.issues.length, has_issues: true, archived: false, fork: false, owner: { login: name.split('/')[0], type: r.org ? 'Organization' : 'User' } }));
      return send(res, 200, list, rateHeaders(u, true));
    }
    if (p === '/user/repos') {
      const u = tokenUser(req);
      if (!u) return send(res, 401, { message: 'Bad credentials' });
      st.counts.api++;
      st.apiLog.push({ user: u, kind: 'user-repos', page: url.searchParams.get('page'), q: url.search, inm: req.headers['if-none-match'] || null });
      // 실제 GitHub처럼: scope 없는 토큰에는 공개 저장소만
      const list = [...repos.entries()].filter(([, r]) => !r.private && (!r.members || r.members.includes(u)))
        .map(([name, r], i) => ({ full_name: name, private: false, description: r.description || null, pushed_at: new Date(Date.now() - i * 3600e3).toISOString(), open_issues_count: r.issues.length, has_issues: true, archived: false, fork: false, owner: { login: name.split('/')[0], type: r.org ? 'Organization' : 'User' } }));
      const etag = etagOf(list);
      if (req.headers['if-none-match'] === etag) { st.counts.api304++; res.writeHead(304, { etag, ...rateHeaders(u, false) }); return res.end(); }
      return send(res, 200, list, { etag, ...rateHeaders(u, true) });
    }
    // 승인 안 된 PR + 승인된 내 PR을 한 번에: 저장소의 openPrs [{ created_at, by, number, title }], approved { 아이디: 개수 또는 [{ number, title }] }
    if (p === '/graphql' && req.method === 'POST') {
      const u = tokenUser(req), b = JSON.parse(await body(req));
      if (u === false || !u) return send(res, 401, { message: 'Bad credentials' });
      st.apiLog.push({ user: u, kind: 'graphql', v: b.variables });
      if (st.graphqlFail) return send(res, 200, { errors: [{ message: 'x' }] });
      const r = repos.get((b.variables.wait.match(/repo:(\S+)/) || [])[1]);
      const items = (r?.openPrs || []).filter((x) => !(b.variables.wait.includes('-author:@me') && x.by === u)).sort((x, y) => y.created_at.localeCompare(x.created_at));
      const ok = r?.approved?.[u] || 0, okList = Array.isArray(ok) ? ok : [];
      return send(res, 200, { data: { wait: { issueCount: items.length, nodes: items.slice(0, 50).map((x) => ({ createdAt: x.created_at, number: x.number, title: x.title, author: x.by ? { login: x.by } : null })) }, mine: { issueCount: Array.isArray(ok) ? ok.length : ok, nodes: okList } } });
    }
    // 승인 안 된 PR 검색: 저장소의 openPrs [{ created_at, by }]
    if (p === '/search/issues') {
      const u = tokenUser(req);
      if (u === false) return send(res, 401, { message: 'Bad credentials' });
      const q = url.searchParams.get('q') || '', name = (q.match(/repo:(\S+)/) || [])[1];
      st.apiLog.push({ user: u, kind: 'search', q });
      const r = repos.get(name);
      if (!r || r.private) return send(res, 422, { message: 'Validation Failed' });
      const items = (r.openPrs || []).filter((x) => !(q.includes('-author:@me') && x.by === u)).sort((a, b) => b.created_at.localeCompare(a.created_at));
      return send(res, 200, { total_count: items.length, items: items.slice(0, 1) }, { 'x-ratelimit-limit': '30', 'x-ratelimit-remaining': '29', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 60) });
    }
    const m = p.match(/^\/repos\/([^/]+)\/([^/]+)\/(issues|branches)$/);
    if (m) {
      const u = tokenUser(req);
      if (u === false) return send(res, 401, { message: 'Bad credentials' });
      const key = u || 'ip';
      st.counts.api++;
      st.apiLog.push({ user: u, kind: url.searchParams.get('sort') === 'updated' ? 'latest' : m[3], repo: m[1] + '/' + m[2], page: url.searchParams.get('page'), inm: req.headers['if-none-match'] || null });
      if (st.forceRate === 'primary') return send(res, 403, { message: 'API rate limit exceeded' }, { ...rateHeaders(key, false), 'x-ratelimit-remaining': '0' });
      if (st.forceRate === 'secondary') return send(res, 403, { message: 'secondary rate limit' }, { ...rateHeaders(key, false), 'retry-after': '30' });
      const r = repos.get(m[1] + '/' + m[2]);
      // 비공개 저장소는 GitHub App이 그 저장소에 설치돼 있고 사용자가 그 설치에 속할 때만 (사용자 토큰으로) 보인다
      const viaApp = u && (st.installs || []).some((x) => x.repos.includes(m[1] + '/' + m[2]) && (!x.members || x.members.includes(u)));
      if (!r || (r.private && !viaApp)) return send(res, 404, { message: 'Not Found' }, rateHeaders(key, true));
      const page = Number(url.searchParams.get('page') || 1);
      const all = m[3] === 'issues' ? r.issues : r.branches;
      const data = all.slice((page - 1) * 100, page * 100);
      const etag = etagOf(data);
      if (req.headers['if-none-match'] === etag) { st.counts.api304++; res.writeHead(304, { etag, ...rateHeaders(key, false) }); return res.end(); }
      return send(res, 200, data, { etag, ...rateHeaders(key, true) });
    }
    send(res, 404, { message: 'Not Found' });
  });
  return { server, st, listen: () => new Promise((r) => server.listen(port, '127.0.0.1', r)), close: () => new Promise((r) => server.close(r)) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const mock = createMock({ port: Number(process.env.MOCK_PORT || 3200) });
  await mock.listen();
  console.log('mock github on', mock.server.address().port);
}
