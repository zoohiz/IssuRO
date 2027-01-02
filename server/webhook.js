// GitHub가 보내는 PR 신호를 받아 알림으로 바꿔 보낸다.
import { createHmac, timingSafeEqual } from 'node:crypto';
import webpush from 'web-push';
import { getConfig } from './config.js';
import { json, methodNotAllowed } from './http.js';
import { pushConfig, validEndpoint } from './push-config.js';
import { subId, subsOf, removeSub, markGone, firstTime, mark, forget, isMarked, saveSent, takeSent, KEEP_MS } from './push-store.js';

// GitHub가 보낸 게 맞는지: 비밀값으로 만든 서명을 비교한다
export function validSignature(raw, header, secret) {
  const want = Buffer.from('sha256=' + createHmac('sha256', secret).update(raw).digest('hex')), got = Buffer.from(header || '');
  return want.length === got.length && timingSafeEqual(want, got);
}

// 신호가 무엇을 뜻하는지: wait(승인을 기다림) · approved · dismissed(승인 취소) · closed(머지 · 닫힘). 알 필요 없는 신호면 null
export function signalOf(event, d) {
  const pr = d?.pull_request, repo = d?.repository, author = pr?.user;
  if (!Number.isInteger(pr?.number) || !Number.isInteger(repo?.id) || typeof repo.full_name !== 'string' || !Number.isInteger(author?.id)) return null;
  const about = { repoId: repo.id, pr: pr.number, author };
  if (event === 'pull_request' && d.action === 'closed') return { ...about, kind: 'closed' };
  if (event === 'pull_request_review' && d.action === 'dismissed') return { ...about, kind: 'dismissed' };
  if (pr.draft || pr.state !== 'open') return null;
  const url = `https://github.com/${repo.full_name}/pull/${pr.number}`;
  if (event === 'pull_request' && ['opened', 'reopened', 'ready_for_review'].includes(d.action)) {
    return { ...about, kind: 'wait', url, title: '👀 승인을 기다려요!', body: `@${author.login}님의 #${pr.number} PR이에요. 지금 한번 봐 주세요 🙌\n${repo.full_name}` };
  }
  if (event === 'pull_request_review' && d.action === 'submitted' && String(d.review?.state).toLowerCase() === 'approved') {
    // 비공개 저장소의 PR 제목은 푸시 서버로 내보내지 않는다
    const what = `#${pr.number}` + (repo.private === false ? ' ' + String(pr.title || '').slice(0, 120) : '');
    return { ...about, kind: 'approved', url, title: '🎉 내 PR이 승인됐어요!', body: `이제 머지해 주세요 🚀\n${what}\n${repo.full_name}` };
  }
  return null;
}
const tagOf = (x, kind) => `issuro:${kind}:${x.repoId}:${x.pr}`;

const isApple = (endpoint) => /\.push\.apple\.com$/.test(new URL(endpoint).hostname);
// 아이폰은 이슈로가 꺼져 있을 때 누른 알림을 서비스 워커에 알리지 않고 앱만 켤 때가 있다.
// 그래서 Apple로 보내는 알림에는 열 주소를 함께 넣어 기기가 직접 열게 한다(Declarative Web Push, iOS 18.4부터).
// 이 형식을 모르는 기기는 나머지 값을 읽어 예전처럼 서비스 워커가 띄운다
export function withAddress(origin, endpoint, x) {
  const pr = isApple(endpoint) && /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+\/)pull\/(\d+)$/.exec(x.url || '');
  return pr ? { ...x, web_push: 8030, notification: { title: x.title, body: x.body, tag: x.tag, navigate: `${origin}/open.html?pr=${pr[1]}${pr[2]}` } } : x;
}

// 푸시 서버가 답한 상태 번호를 돌려준다 (2xx면 받아 준 것)
export async function send(cfg, push, sub, payload) {
  const d = webpush.generateRequestDetails({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(withAddress(cfg.baseOrigin, sub.endpoint, payload)), {
    TTL: 24 * 3600, urgency: 'high',
    vapidDetails: { subject: cfg.secure ? cfg.baseOrigin : 'mailto:test@example.com', publicKey: push.publicKey, privateKey: push.privateKey },
  });
  const r = await fetch(d.endpoint, { method: d.method, headers: d.headers, body: d.body, redirect: 'manual', signal: AbortSignal.timeout(6000) });
  // 브라우저에서 알림을 지웠으면 404 · 410이 온다
  if (r.status === 404 || r.status === 410) { await removeSub(push.store, sub.endpoint); await markGone(push.store, sub.endpoint); }
  return r.status;
}
// 보낸 브라우저만 돌려준다
async function sendAll(cfg, push, subs, payload) {
  const done = await Promise.allSettled(subs.map((x) => send(cfg, push, x, payload)));
  const ok = subs.filter((_, i) => done[i].value >= 200 && done[i].value < 300);
  if (ok.length < subs.length) console.warn(`[push] ${subs.length}개 중 ${subs.length - ok.length}개를 보내지 못했어요 (${subs.filter((x) => !ok.includes(x)).map((x) => new URL(x.endpoint).hostname + ' ' + (done[subs.indexOf(x)].value || '응답 없음')).join(', ')})`);
  return ok;
}
// 이미 보낸 알림을 「처리된 PR이에요」로 바꾼다(sw.js의 doneNote). 받은 브라우저에만 보낸다.
// Safari는 새 알림을 띄우지 않는 푸시가 몇 번 오면 알림을 아예 끊어서 보내지 않는다
async function clear(cfg, push, x, kind, subs) {
  const got = await takeSent(push.store, tagOf(x, kind));
  const to = subs.filter((s) => got.includes(subId(s.endpoint)) && !isApple(s.endpoint));
  return (await sendAll(cfg, push, to, { clear: tagOf(x, kind), title: `✅ 처리된 PR이에요 (#${x.pr})` })).length;
}

async function act(cfg, push, x) {
  const { store } = push;
  if (x.kind === 'dismissed') { await forget(store, 'approved', x); return { sent: 0 }; }
  // 첫 승인만 알린다. 이미 승인된 PR은 승인을 기다린다고 알리지도 않는다
  if (x.kind === 'approved' && !(await mark(store, 'approved', x))) return { sent: 0 };
  if (x.kind === 'wait') {
    await forget(store, 'closed', x);
    if (await isMarked(store, 'approved', x)) return { sent: 0 };
  }
  if (x.kind === 'closed') await mark(store, 'closed', x);
  const subs = (await subsOf(store, x.repoId)).filter((s) => Date.now() - s.at < KEEP_MS && validEndpoint(s.endpoint, cfg));
  let cleared = 0;
  if (x.kind !== 'wait') cleared += await clear(cfg, push, x, 'wait', subs);
  if (x.kind === 'closed') return { sent: 0, cleared: cleared + (await clear(cfg, push, x, 'approved', subs)) };
  const to = subs.filter((s) => (x.kind === 'wait') !== (s.user === x.author.id)), tag = tagOf(x, x.kind);
  const ok = await sendAll(cfg, push, to, { title: x.title, body: x.body, tag, url: x.url, at: Date.now(), about: { repo: x.repoId, pr: x.pr, kind: x.kind } });
  await saveSent(store, tag, ok.map((s) => subId(s.endpoint)));
  return { sent: ok.length, cleared };
}

export async function handleWebhook(request) {
  if (request.method !== 'POST') return methodNotAllowed('POST');
  const cfg = getConfig(), push = pushConfig(cfg);
  if (!push) return json({ code: 'push_disabled' }, 404);
  const raw = Buffer.from(await request.arrayBuffer());
  if (!validSignature(raw, request.headers.get('x-hub-signature-256'), push.webhookSecret)) return json({ code: 'bad_signature' }, 401);
  const event = request.headers.get('x-github-event') || '', delivery = request.headers.get('x-github-delivery') || '';
  let signal = null;
  try { signal = signalOf(event, JSON.parse(raw.toString('utf8'))); } catch { return json({ code: 'bad_request' }, 400); }
  if (!signal) return json({ sent: 0 });
  try {
    if (/^[\w-]{1,64}$/.test(delivery) && !(await firstTime(push.store, delivery))) return json({ sent: 0, repeated: true });
    const { sent, cleared } = await act(cfg, push, signal);
    return json({ sent, ...(cleared ? { cleared } : {}) });
  } catch { return json({ code: 'store_unavailable' }, 502); }
}
