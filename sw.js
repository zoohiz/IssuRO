// PR 알림을 받는 서비스 워커. 이슈로 탭이 닫혀 있어도 브라우저가 깨워서 실행한다. 화면 파일을 저장해 두는 일은 하지 않는다.
'use strict';
self.addEventListener('push',e=>{
  let d={};try{d=e.data.json()}catch{}
  e.waitUntil(self.registration.showNotification(d.title||'이슈로에 새 소식이 있어요',{body:d.body||'',tag:d.tag,renotify:!!d.tag,icon:'/apple-touch-icon.png',data:{url:d.url}}));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const url=e.notification.data&&e.notification.data.url;
  e.waitUntil(self.clients.openWindow(typeof url==='string'&&url.startsWith('https://github.com/')?url:'/'));
});
