// 마감일 읽기 · 저장. 공개 저장소는 누구나 읽고, 비공개 저장소는 그 저장소를 볼 수 있는 사람만 읽는다.
// 저장은 그 저장소에 쓰기 권한이 있는 사람만 할 수 있다.
import { getConfig, authActiveFor } from './config.js';
import { json, methodNotAllowed, isSameOrigin } from './http.js';
import { repoQuery, validDate } from './validate.js';
import { askAsUser, callGitHub } from './as-user.js';
import { dueStore, readDue, writeDue } from './due-store.js';

const unavailable = (extra) => json({ code: 'store_unavailable' }, 502, extra);

export async function handleDue(request) {
  if (request.method !== 'GET' && request.method !== 'POST') return methodNotAllowed('GET, POST');
  const cfg = getConfig(), store = dueStore();
  if (!store || !authActiveFor(request, cfg)) return json({ code: 'store_disabled' }, 404);
  if (!isSameOrigin(request)) return json({ code: 'forbidden_origin' }, 403);
  const q = repoQuery(new URL(request.url).searchParams, 1);
  if (!q) return json({ code: 'bad_request' }, 400);
  const askRepo = () => askAsUser(request, cfg, (s) => callGitHub(cfg, `${cfg.githubApi}/repos/${encodeURIComponent(q.owner)}/${encodeURIComponent(q.repo)}`, s.at));
  return request.method === 'GET' ? read(store, q, askRepo) : save(request, store, q, askRepo);
}

async function read(store, q, askRepo) {
  let saved;
  try { saved = await readDue(store, q); } catch { return unavailable(); }
  if (!saved) return json({ due: null });
  if (!saved.private) return json({ due: saved.due });
  // 볼 수 없는 사람에게는 저장한 적이 없는 것과 똑같이 답한다 (비공개 저장소가 있다는 것도 알리지 않는다)
  const { stop, gh, cookies } = await askRepo();
  if (stop) return stop.status === 401 ? json({ due: null }) : stop;
  return json({ due: gh?.status === 200 ? saved.due : null }, 200, { 'Set-Cookie': cookies, Vary: 'Cookie' });
}

async function save(request, store, q, askRepo) {
  let due;
  try { due = JSON.parse((await request.text()).slice(0, 200)).due; } catch { /* 아래에서 거절 */ }
  if (due !== '' && !validDate(due)) return json({ code: 'bad_request' }, 400);
  const { stop, gh, cookies } = await askRepo();
  if (stop) return stop;
  const headers = { 'Set-Cookie': cookies, Vary: 'Cookie' };
  if (gh?.status === 404) return json({ code: 'no_permission' }, 403, headers);
  if (gh?.status !== 200) return json({ code: 'upstream_error' }, 502, headers);
  const repo = await gh.json().catch(() => null);
  if (!repo) return json({ code: 'upstream_error' }, 502, headers);
  const p = repo.permissions || {};
  if (!(p.push || p.maintain || p.admin)) return json({ code: 'no_permission' }, 403, headers);
  try { await writeDue(store, q, { due, private: repo.private !== false }); } catch { return unavailable(headers); }
  return json({ due }, 200, headers);
}
