// 시험용 서비스 워커. /app-test 화면만 맡아서 실제 PR 알림(sw.js)에는 영향이 없다
'use strict';
const PR='github.com/zoohiz/IssuRO/pull/101';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('notificationclick',e=>{
  e.notification.close();const n=e.notification.data&&e.notification.data.n;
  // 1 · 5: 지금과 같은 주소 열기 (5는 iOS가 직접 열도록 navigate도 넣었다), 2: 앱 주소, 3 · 4: 이슈로 화면을 거쳐 이동
  const to={2:'github://'+PR,3:'/app-test.html?go=3',4:'/app-test.html?go=4'}[n]||'https://'+PR;
  e.waitUntil(self.clients.openWindow(to));
});
