// /api/due?owner=&repo=  저장소마다 하나씩 저장하는 프로젝트 마감일
import { handleDue } from '../server/due.js';

export default { fetch: (request) => handleDue(request) };
