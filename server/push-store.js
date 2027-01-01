// 알림 받을 브라우저 저장 (마감일과 같은 Redis)
//   issuro:push:repo:<저장소 번호>  브라우저마다 { user, endpoint, keys, at }
//   issuro:push:sub:<브라우저>      그 브라우저가 알림을 받는 저장소 번호들 (끌 때 한 번에 지우려고)
//   issuro:push:own:<브라우저>      누구의 브라우저인지 (GitHub 사용자 번호)
import { createHash } from 'node:crypto';
import { command } from './due-store.js';

const DAY = 24 * 3600;
// 노선도를 30일 동안 열지 않으면 보내지 않는다. 저장소를 볼 권한이 없어진 사람에게 계속 가지 않게 하기 위해서이기도 하다
export const KEEP_MS = 30 * DAY * 1000;
const TTL = 31 * DAY;
export const subId = (endpoint) => createHash('sha256').update(endpoint).digest('base64url');
const repoKey = (id) => `issuro:push:repo:${id}`, subKey = (id) => `issuro:push:sub:${id}`, ownKey = (id) => `issuro:push:own:${id}`;

export async function addSub(store, repoId, user, { endpoint, keys }) {
  const id = subId(endpoint), own = await command(store, ['GET', ownKey(id)]);
  // 같은 브라우저에서 다른 사람이 로그인했으면 앞사람의 알림부터 지운다
  if (own !== null && String(own) !== String(user)) await removeSub(store, endpoint);
  await command(store, ['SET', ownKey(id), String(user), 'EX', TTL]);
  await command(store, ['SADD', subKey(id), String(repoId)]);
  await command(store, ['EXPIRE', subKey(id), TTL]);
  await command(store, ['HSET', repoKey(repoId), id, JSON.stringify({ user, endpoint, keys, at: Date.now() })]);
  await command(store, ['EXPIRE', repoKey(repoId), TTL]);
}

export async function removeSub(store, endpoint) {
  const id = subId(endpoint), repos = (await command(store, ['SMEMBERS', subKey(id)])) || [];
  await Promise.all(repos.map((r) => command(store, ['HDEL', repoKey(r), id])));
  await command(store, ['DEL', subKey(id), ownKey(id)]);
}

// 저장소 하나만 빼기 (저장소 탭을 닫았을 때)
export async function removeRepo(store, endpoint, repoId) {
  const id = subId(endpoint);
  await Promise.all([command(store, ['HDEL', repoKey(repoId), id]), command(store, ['SREM', subKey(id), String(repoId)])]);
}

export async function subsOf(store, repoId) {
  const flat = (await command(store, ['HGETALL', repoKey(repoId)])) || [], out = [];
  for (let i = 1; i < flat.length; i += 2) { try { out.push(JSON.parse(flat[i])); } catch { /* 깨진 값은 건너뛴다 */ } }
  return out;
}

// GitHub가 같은 신호를 다시 보내도 한 번만 알린다
export const firstTime = async (store, delivery) => (await command(store, ['SET', `issuro:push:seen:${delivery}`, '1', 'NX', 'EX', 3600])) === 'OK';
