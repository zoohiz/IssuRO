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

// 푸시 서버가 없어진 주소라고 답한 브라우저. 같은 주소로 다시 등록하려 하면 새 주소를 만들라고 알려 준다
const goneKey = (endpoint) => `issuro:push:gone:${subId(endpoint)}`;
export const markGone = (store, endpoint) => command(store, ['SET', goneKey(endpoint), '1', 'EX', TTL]);
export const isGone = async (store, endpoint) => (await command(store, ['GET', goneKey(endpoint)])) !== null;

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

// 저장소 하나를 등록한 브라우저인지
export const hasRepo = async (store, endpoint, repoId) => (await command(store, ['SISMEMBER', subKey(subId(endpoint)), String(repoId)])) === 1;

// PR의 상태: 승인됐는지(approved) · 머지되거나 닫혔는지(closed). mark는 처음 표시했을 때만 true
const stateKey = (what, x) => `issuro:push:${what}:${x.repoId}:${x.pr}`;
export const mark = async (store, what, x) => (await command(store, ['SET', stateKey(what, x), '1', 'NX', 'EX', TTL])) === 'OK';
export const forget = (store, what, x) => command(store, ['DEL', stateKey(what, x)]);
export const isMarked = async (store, what, x) => (await command(store, ['GET', stateKey(what, x)])) !== null;

// 어느 브라우저에 보냈는지 기억해 두었다가, 처리된 PR의 알림을 그 브라우저에서만 「처리된 PR이에요」로 바꾼다
const sentKey = (tag) => `issuro:push:sent:${tag}`;
export async function saveSent(store, tag, ids) {
  if (!ids.length) return;
  await command(store, ['SADD', sentKey(tag), ...ids]);
  await command(store, ['EXPIRE', sentKey(tag), TTL]);
}
export async function takeSent(store, tag) {
  const ids = (await command(store, ['SMEMBERS', sentKey(tag)])) || [];
  if (ids.length) await command(store, ['DEL', sentKey(tag)]);
  return ids;
}

// GitHub가 같은 신호를 다시 보내도 한 번만 알린다
export const firstTime = async (store, delivery) => (await command(store, ['SET', `issuro:push:seen:${delivery}`, '1', 'NX', 'EX', 3600])) === 'OK';
