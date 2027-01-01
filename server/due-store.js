// 마감일 저장소 (Upstash Redis REST). 연결하지 않으면 마감일은 예전처럼 브라우저와 링크에만 남는다.

// Vercel에서 Upstash를 연결하면 KV_REST_API_*, Upstash에서 직접 복사하면 UPSTASH_REDIS_REST_* 이름을 쓴다
export function dueStore(env = process.env) {
  for (const [u, t] of [['KV_REST_API_URL', 'KV_REST_API_TOKEN'], ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']]) {
    const url = (env[u] || '').trim().replace(/\/+$/, ''), token = (env[t] || '').trim();
    if (token && /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(url)) return { url, token };
  }
  return null;
}

export async function command(store, args) {
  const r = await fetch(store.url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + store.token, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(5000),
  });
  const data = await r.json();
  if (!r.ok || data.error) throw new Error('store_' + r.status);
  return data.result;
}

const keyOf = (q) => `issuro:due:${q.owner}/${q.repo}`.toLowerCase();

// 저장한 적이 없으면 null. due가 ''이면 「마감일 없음」으로 저장한 것
export async function readDue(store, q) {
  const raw = await command(store, ['GET', keyOf(q)]);
  if (typeof raw !== 'string') return null;
  const d = JSON.parse(raw);
  return { due: typeof d.due === 'string' ? d.due : '', private: d.private !== false };
}

export const writeDue = (store, q, value) => command(store, ['SET', keyOf(q), JSON.stringify(value)]);
