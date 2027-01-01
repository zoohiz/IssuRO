// GET /api/auth/me  로그인 상태만 알려 준다. 토큰은 절대 돌려주지 않는다.
import { getConfig, authActiveFor, setupIncomplete } from '../../server/config.js';
import { json, methodNotAllowed } from '../../server/http.js';
import { readSession, hasSessionCookie, clearSessionCookie, sessionCookie, accessUsable } from '../../server/session.js';
import { fetchUser } from '../../server/github.js';
import { dueStore } from '../../server/due-store.js';
import { pushConfig } from '../../server/push-config.js';

// GitHub App 방식이면 설치 화면 주소를 알려 준다 (공개 정보)
// 마감일 저장소를 연결했으면 화면이 마감일을 서버에서 읽고 저장하게 알려 준다
// PR 알림을 쓸 수 있으면 구독에 필요한 공개 열쇠를 알려 준다 (비밀 열쇠는 서버에만 있다)
const appInfo = (cfg) => { const push = pushConfig(cfg); return { ...(cfg.appSlug ? { mode: 'app', install_url: cfg.installUrl } : { mode: 'oauth' }), ...(dueStore() ? { due_store: true } : {}), ...(push ? { push: push.publicKey } : {}) }; };

// 로그인은 몇 달씩 유지되므로, 그 사이 GitHub에서 바꾼 아이디 · 사진을 다시 확인한다.
// 프로필 메뉴의 새로고침을 누를 때(?check=1)만 GitHub에 묻는다. 페이지를 열 때는 쿠키에 있는 값만 쓴다.
// 토큰 갱신은 여기서 하지 않는다(Refresh Token은 한 번만 쓸 수 있어 조회 요청 쪽에서만 갱신).
async function freshProfile(cfg, s) {
  const u = accessUsable(s) ? await fetchUser(cfg, s.at, 5000) : null;
  if (!u || (s.id && u.id !== s.id)) return { s };
  if (u.login === s.login && u.avatar === s.avatar) return { s, checked: true };
  const next = { ...s, login: u.login, avatar: u.avatar };
  return { s: next, checked: true, cookie: await sessionCookie(cfg, next), renamedFrom: u.login !== s.login ? s.login : '' };
}

export default {
  async fetch(request) {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const cfg = getConfig();
    if (!authActiveFor(request, cfg)) return json(setupIncomplete(cfg) ? { enabled: false, setup: 'incomplete' } : { enabled: false });
    const saved = await readSession(request, cfg);
    if (!saved) {
      const extra = hasSessionCookie(request, cfg) ? { 'Set-Cookie': clearSessionCookie(cfg) } : {};
      return json({ enabled: true, loggedIn: false, expired: !!extra['Set-Cookie'], ...appInfo(cfg) }, 200, { ...extra, Vary: 'Cookie' });
    }
    const check = new URL(request.url).searchParams.get('check') === '1';
    const { s, cookie, renamedFrom, checked } = check ? await freshProfile(cfg, saved) : { s: saved };
    return json({
      enabled: true, loggedIn: true, login: s.login, avatar_url: s.avatar, ...appInfo(cfg),
      ...(renamedFrom ? { renamed_from: renamedFrom } : {}), ...(checked ? { checked: true } : {}),
    }, 200, { ...(cookie ? { 'Set-Cookie': cookie } : {}), Vary: 'Cookie' });
  },
};
