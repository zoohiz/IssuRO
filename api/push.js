// POST · DELETE /api/push?owner=&repo=  PR 알림 켜기 · 끄기 (이 브라우저)
import { handlePush } from '../server/push.js';

export default { fetch: (request) => handlePush(request) };
