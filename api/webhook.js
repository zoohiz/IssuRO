// POST /api/webhook  GitHub App이 PR 신호를 보내는 주소
import { handleWebhook } from '../server/webhook.js';

export default { fetch: (request) => handleWebhook(request) };
