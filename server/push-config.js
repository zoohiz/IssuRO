// PR 알림(웹 푸시) 설정. 하나라도 없으면 알림 기능이 꺼지고 화면에 스위치가 보이지 않는다.
import { dueStore } from './due-store.js';

const KEY = (len) => new RegExp(`^[A-Za-z0-9_-]{${len}}$`);

export function pushConfig(cfg, env = process.env) {
  const publicKey = (env.VAPID_PUBLIC_KEY || '').trim(), privateKey = (env.VAPID_PRIVATE_KEY || '').trim();
  const webhookSecret = (env.GITHUB_WEBHOOK_SECRET || '').trim(), store = dueStore(env);
  // 신호는 GitHub App을 설치한 저장소에서만 온다
  if (!cfg.enabled || !cfg.appSlug || !store || webhookSecret.length < 20 || !KEY(87).test(publicKey) || !KEY(43).test(privateKey)) return null;
  return { publicKey, privateKey, webhookSecret, store };
}

// 서버가 대신 요청을 보낼 주소이므로 브라우저 회사의 푸시 서버만 허용한다 (SSRF 방지)
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/];
export function validEndpoint(raw, cfg) {
  if (typeof raw !== 'string' || raw.length > 1000) return false;
  let u;
  try { u = new URL(raw); } catch { return false; }
  // 모의 GitHub로 시험할 때만 그 서버도 허용한다
  if (/^http:\/\/127\.0\.0\.1:\d+$/.test(cfg.githubApi) && u.origin === cfg.githubApi) return true;
  return u.protocol === 'https:' && !u.port && !u.username && !u.password && PUSH_HOSTS.some((h) => h.test(u.hostname));
}
export const validKeys = (k) => KEY(87).test(k?.p256dh || '') && KEY(22).test(k?.auth || '');
