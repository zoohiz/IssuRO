// PR 알림에 쓸 비밀값 3개를 만든다. 화면에만 보여 주고 어디에도 저장하지 않는다.
// 실행: node tools/make-push-keys.mjs
import { randomBytes } from 'node:crypto';
import webpush from 'web-push';

const k = webpush.generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}\nGITHUB_WEBHOOK_SECRET=${randomBytes(32).toString('base64url')}`);
