// 알림 켜기 · 끄기. 켜기는 로그인한 사람이, 볼 수 있고 GitHub App이 설치된 저장소에서만 할 수 있다.
import { getConfig, authActiveFor } from './config.js';
import { json, methodNotAllowed, isSameOrigin } from './http.js';
import { repoQuery } from './validate.js';
import { askAsUser, callGitHub } from './as-user.js';
import { send } from './webhook.js';
import { pushConfig, validEndpoint, validKeys } from './push-config.js';
import { addSub, removeSub, removeRepo, hasRepo, isMarked, isGone } from './push-store.js';

const body = async (gh) => (gh?.status === 200 ? gh.json().catch(() => null) : null);

// 이 저장소에 App이 설치돼 있고, 내가 그 설치로 볼 수 있는지. 확인하지 못하면 null
async function installedFor(cfg, token, repo) {
  const all = await body(await callGitHub(cfg, `${cfg.githubApi}/user/installations?per_page=100`, token));
  if (!Array.isArray(all?.installations)) return null;
  const owner = repo.full_name.split('/')[0].toLowerCase();
  const ins = all.installations.find((x) => x?.account?.login?.toLowerCase() === owner && !x.suspended_at);
  if (!ins) return false;
  if (ins.repository_selection === 'all') return true;
  for (let page = 1; page <= 5; page++) {
    const d = await body(await callGitHub(cfg, `${cfg.githubApi}/user/installations/${Number(ins.id)}/repositories?per_page=100&page=${page}`, token));
    if (!Array.isArray(d?.repositories)) return null;
    if (d.repositories.some((r) => r?.id === repo.id)) return true;
    if (d.repositories.length < 100) return false;
  }
  return false;
}

export async function handlePush(request) {
  if (request.method !== 'POST' && request.method !== 'DELETE') return methodNotAllowed('POST, DELETE');
  const cfg = getConfig(), push = pushConfig(cfg);
  if (!push || !authActiveFor(request, cfg)) return json({ code: 'push_disabled' }, 404);
  if (!isSameOrigin(request)) return json({ code: 'forbidden_origin' }, 403);
  let sub = null;
  try { sub = JSON.parse((await request.text()).slice(0, 2000)); } catch { /* 아래에서 거절 */ }
  if (!validEndpoint(sub?.endpoint, cfg)) return json({ code: 'bad_request' }, 400);

  // 끄기: 추측할 수 없는 endpoint를 아는 브라우저만 할 수 있다. 로그인이 만료된 뒤에도 끌 수 있게 로그인은 보지 않는다
  if (request.method === 'DELETE') {
    // repo가 있으면 그 저장소만, 없으면 이 브라우저의 알림을 모두 끈다
    if (sub.repo !== undefined && !(Number.isSafeInteger(sub.repo) && sub.repo > 0)) return json({ code: 'bad_request' }, 400);
    try { await (sub.repo ? removeRepo(push.store, sub.endpoint, sub.repo) : removeSub(push.store, sub.endpoint)); } catch { return json({ code: 'store_unavailable' }, 502); }
    return json({ ok: true });
  }

  // 늦게 도착한 알림을 띄워도 되는지 서비스 워커가 묻는다 (브라우저를 껐다 켠 사이 이미 처리됐을 수 있다). 그 저장소를 등록한 브라우저에만 답한다
  if (sub.about !== undefined) {
    const { repo, pr, kind } = sub.about || {};
    if (![repo, pr].every((n) => Number.isSafeInteger(n) && n > 0)) return json({ code: 'bad_request' }, 400);
    try {
      const x = { repoId: repo, pr }, known = await hasRepo(push.store, sub.endpoint, repo);
      return json({ done: known && ((await isMarked(push.store, 'closed', x)) || (kind === 'wait' && (await isMarked(push.store, 'approved', x)))) });
    } catch { return json({ code: 'store_unavailable' }, 502); }
  }

  const q = repoQuery(new URL(request.url).searchParams, 1);
  if (!q || !validKeys(sub.keys)) return json({ code: 'bad_request' }, 400);
  const { stop, gh, s, cookies } = await askAsUser(request, cfg, (x) => callGitHub(cfg, `${cfg.githubApi}/repos/${encodeURIComponent(q.owner)}/${encodeURIComponent(q.repo)}`, x.at));
  if (stop) return stop;
  const headers = { 'Set-Cookie': cookies, Vary: 'Cookie' };
  if (gh?.status === 404) return json({ code: 'not_installed' }, 403, headers);
  const repo = await body(gh);
  if (!Number.isInteger(repo?.id) || typeof repo.full_name !== 'string' || !s.id) return json({ code: 'upstream_error' }, 502, headers);
  const ok = await installedFor(cfg, s.at, repo);
  if (ok === null) return json({ code: 'upstream_error' }, 502, headers);
  if (!ok) return json({ code: 'not_installed' }, 403, headers);
  try {
    if (await isGone(push.store, sub.endpoint)) return json({ code: 'gone' }, 410, headers);
    await addSub(push.store, repo.id, s.id, { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } });
  } catch { return json({ code: 'store_unavailable' }, 502, headers); }
  // 막 켰을 때: 실제 PR 알림과 같은 길로 하나 보내, 이 기기까지 도착하는지 바로 보이게 한다
  if (sub.hello !== true) return json({ ok: true, id: repo.id }, 200, headers);
  const hello = await send(cfg, push, sub, { title: '🔔 PR 알림을 켰어요!', body: '새 소식이 오면 바로 알려 드릴게요.', tag: 'issuro:on' }).catch(() => 0);
  return json({ ok: true, id: repo.id, hello }, 200, headers);
}
