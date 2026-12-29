// 로그인한 사람의 토큰으로 GitHub에 묻는다. 토큰이 만료됐으면 갱신하고 새 쿠키를 함께 돌려준다.
import { json } from './http.js';
import {
  readSession, sessionCookie, clearSessionCookie, hasSessionCookie,
  accessUsable, accessAlive, canRefresh,
} from './session.js';
import { refreshTokens, tokenFields, apiHeaders } from './github.js';

export async function callGitHub(cfg, url, token, etag, body) {
  try {
    return await fetch(url, {
      ...(body ? { method: 'POST', body } : {}),
      headers: apiHeaders(token, etag ? { 'If-None-Match': etag } : {}),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return null;
  }
}

export const expired = (cfg) => json(
  { code: 'session_expired', message: 'GitHub 로그인이 만료됐어요. 다시 로그인해 주세요.' },
  401, { 'Set-Cookie': clearSessionCookie(cfg), Vary: 'Cookie' },
);
// 다른 요청이 먼저 토큰을 갱신했을 수 있다. 브라우저가 새 쿠키로 한 번만 다시 시도하게 한다.
const retryWithNewCookie = () => json(
  { code: 'auth_retry', message: '로그인 정보를 새로 고치는 중이에요. 다시 시도해 주세요.' },
  409, { Vary: 'Cookie' },
);
const refreshUnavailable = () => json(
  { code: 'refresh_unavailable', message: 'GitHub 로그인 갱신에 잠시 실패했어요. 잠시 뒤 다시 시도해 주세요.' },
  502, { Vary: 'Cookie' },
);

// call(세션)으로 GitHub에 묻는다.
// 돌려주는 값: { stop: 바로 돌려줄 응답 } 또는 { gh: GitHub 응답(연결 실패면 null), s: 세션, cookies: 응답에 실을 쿠키 }
export async function askAsUser(request, cfg, call) {
  const isRetry = request.headers.get('x-auth-retry') === '1';
  let s = await readSession(request, cfg);
  if (!s) {
    return { stop: hasSessionCookie(request, cfg) ? expired(cfg) : json({ code: 'login_required', message: 'GitHub 로그인이 필요해요.' }, 401, { Vary: 'Cookie' }) };
  }

  const cookies = [];
  let refreshed = false;

  // 갱신: 성공하면 새 토큰으로 바꾸고, 실패하면 무엇을 할지 돌려준다.
  async function refresh() {
    if (!canRefresh(s)) return 'expired';
    const r = await refreshTokens(cfg, s.rt);
    if (r.ok) {
      s = { ...s, ...tokenFields(r.data) };
      cookies.length = 0;
      cookies.push(await sessionCookie(cfg, s));
      refreshed = true;
      return 'ok';
    }
    if (r.network) return 'network';
    return 'rejected';
  }

  if (!accessUsable(s)) {
    const r = await refresh();
    // 아직 예전 Access Token이 살아 있으면 그대로 쓴다. 아니면 새 쿠키로 한 번 더 시도하게 한다.
    if (r !== 'ok' && !accessAlive(s)) return { stop: r === 'network' ? refreshUnavailable() : r === 'expired' || isRetry ? expired(cfg) : retryWithNewCookie() };
  }

  let gh = await call(s);
  if (gh && gh.status === 401 && !refreshed) {
    const r = await refresh();
    if (r === 'ok') gh = await call(s);
    else return { stop: r === 'network' ? refreshUnavailable() : r === 'expired' || isRetry ? expired(cfg) : retryWithNewCookie() };
  }
  return { gh, s, cookies };
}
