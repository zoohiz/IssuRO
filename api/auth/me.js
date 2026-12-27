// GET /api/auth/me  로그인 상태만 알려 준다. 토큰은 절대 돌려주지 않는다.
import { getConfig, authActiveFor, setupIncomplete } from '../../server/config.js';
import { json, methodNotAllowed } from '../../server/http.js';
import { readSession, hasSessionCookie, clearSessionCookie, sessionCookie } from '../../server/session.js';
import { fetchUser } from '../../server/github.js';

// GitHub App 방식이면 설치 화면 주소를 알려 준다 (공개 정보)
const appInfo = (cfg) => (cfg.appSlug ? { mode: 'app', install_url: cfg.installUrl } : { mode: 'oauth' });

// 로그인은 몇 달씩 유지되므로, 그 사이 GitHub에서 바꾼 아이디 · 사진을 10분에 한 번 다시 확인한다.
// 토큰 갱신은 여기서 하지 않는다(Refresh Token은 한 번만 쓸 수 있어 조회 요청 쪽에서만 갱신).
// 토큰이 곧 만료되면 stale로 알려 주고, 화면이 다음 조회(갱신) 뒤에 다시 물어본다.
const CHECK_MS = 10 * 60 * 1000;
async function freshProfile(cfg, s) {
  const now = Date.now();
  if (s.chk && now - s.chk < CHECK_MS) return { s };
  if (s.atExp && s.atExp - now < CHECK_MS) return { s, stale: true };
  const u = await fetchUser(cfg, s.at, 2000);
  if (!u || (s.id && u.id !== s.id)) return { s };
  const next = { ...s, login: u.login, avatar: u.avatar, chk: now };
  return { s: next, cookie: await sessionCookie(cfg, next), renamedFrom: u.login !== s.login ? s.login : '' };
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
    const { s, cookie, renamedFrom, stale } = await freshProfile(cfg, saved);
    return json({
      enabled: true, loggedIn: true, login: s.login, avatar_url: s.avatar, ...appInfo(cfg),
      ...(renamedFrom ? { renamed_from: renamedFrom } : {}), ...(stale ? { stale: true } : {}),
    }, 200, { ...(cookie ? { 'Set-Cookie': cookie } : {}), Vary: 'Cookie' });
  },
};
