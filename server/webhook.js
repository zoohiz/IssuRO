// GitHub가 보내는 PR 신호를 받아 알림으로 바꿔 보낸다.
import { createHmac, timingSafeEqual } from 'node:crypto';
import webpush from 'web-push';
import { getConfig } from './config.js';
import { json, methodNotAllowed } from './http.js';
import { pushConfig, validEndpoint } from './push-config.js';
import { subsOf, removeSub, firstTime, KEEP_MS } from './push-store.js';

// GitHub가 보낸 게 맞는지: 비밀값으로 만든 서명을 비교한다
export function validSignature(raw, header, secret) {
  const want = Buffer.from('sha256=' + createHmac('sha256', secret).update(raw).digest('hex')), got = Buffer.from(header || '');
  return want.length === got.length && timingSafeEqual(want, got);
}

// 신호 → 누구에게 무엇을 알릴지. 알릴 일이 아니면 null
export function noticeOf(event, d) {
  const pr = d?.pull_request, repo = d?.repository, author = pr?.user;
  if (!Number.isInteger(pr?.number) || !Number.isInteger(repo?.id) || typeof repo.full_name !== 'string' || !Number.isInteger(author?.id)) return null;
  if (pr.draft || pr.state !== 'open') return null;
  const base = { repoId: repo.id, url: `https://github.com/${repo.full_name}/pull/${pr.number}` };
  if (event === 'pull_request' && ['opened', 'reopened', 'ready_for_review'].includes(d.action)) {
    return { ...base, to: (user) => user !== author.id, tag: `issuro:wait:${repo.id}:${pr.number}`, title: `👀 @${author.login}님의 #${pr.number} PR이 승인을 기다려요!`, body: `지금 한번 봐 주세요 🙌\n${repo.full_name}` };
  }
  if (event === 'pull_request_review' && d.action === 'submitted' && String(d.review?.state).toLowerCase() === 'approved') {
    // 비공개 저장소의 PR 제목은 푸시 서버로 내보내지 않는다
    const what = `#${pr.number}` + (repo.private === false ? ' ' + String(pr.title || '').slice(0, 120) : '');
    return { ...base, to: (user) => user === author.id, tag: `issuro:ok:${repo.id}:${pr.number}`, title: '🎉 내 PR이 승인됐어요!', body: `이제 머지해 주세요 🚀\n${what}\n${repo.full_name}` };
  }
  return null;
}

async function send(cfg, push, sub, payload) {
  const d = webpush.generateRequestDetails({ endpoint: sub.endpoint, keys: sub.keys }, payload, {
    TTL: 24 * 3600, urgency: 'high',
    vapidDetails: { subject: cfg.secure ? cfg.baseOrigin : 'mailto:test@example.com', publicKey: push.publicKey, privateKey: push.privateKey },
  });
  const r = await fetch(d.endpoint, { method: d.method, headers: d.headers, body: d.body, redirect: 'manual', signal: AbortSignal.timeout(6000) });
  // 브라우저에서 알림을 지웠으면 404 · 410이 온다
  if (r.status === 404 || r.status === 410) await removeSub(push.store, sub.endpoint);
  return r.ok;
}

export async function handleWebhook(request) {
  if (request.method !== 'POST') return methodNotAllowed('POST');
  const cfg = getConfig(), push = pushConfig(cfg);
  if (!push) return json({ code: 'push_disabled' }, 404);
  const raw = Buffer.from(await request.arrayBuffer());
  if (!validSignature(raw, request.headers.get('x-hub-signature-256'), push.webhookSecret)) return json({ code: 'bad_signature' }, 401);
  const event = request.headers.get('x-github-event') || '', delivery = request.headers.get('x-github-delivery') || '';
  let notice = null;
  try { notice = noticeOf(event, JSON.parse(raw.toString('utf8'))); } catch { return json({ code: 'bad_request' }, 400); }
  if (!notice) return json({ sent: 0 });
  try {
    if (/^[\w-]{1,64}$/.test(delivery) && !(await firstTime(push.store, delivery))) return json({ sent: 0, repeated: true });
    const subs = (await subsOf(push.store, notice.repoId)).filter((x) => notice.to(x.user) && Date.now() - x.at < KEEP_MS && validEndpoint(x.endpoint, cfg));
    const payload = JSON.stringify({ title: notice.title, body: notice.body, tag: notice.tag, url: notice.url });
    const done = await Promise.allSettled(subs.map((x) => send(cfg, push, x, payload)));
    const sent = done.filter((x) => x.status === 'fulfilled' && x.value).length;
    if (sent < subs.length) console.warn(`[push] ${subs.length}개 중 ${subs.length - sent}개를 보내지 못했어요`);
    return json({ sent });
  } catch { return json({ code: 'store_unavailable' }, 502); }
}
