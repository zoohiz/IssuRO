// PR 알림을 받는 서비스 워커. 이슈로 탭이 닫혀 있어도 브라우저가 깨워서 실행한다. 화면 파일을 저장해 두는 일은 하지 않는다.
'use strict';
const ICON='/apple-touch-icon.png',LATE=60000;
// 코드를 고쳐 배포하면 바로 교체한다. 그냥 두면 IssuRO 탭이 모두 닫힐 때까지 예전 코드가 알림을 받는다
self.addEventListener('install',()=>self.skipWaiting());
// 브라우저를 켜면 밀린 알림이 한꺼번에 온다. 「띄우기」와 「처리됨으로 바꾸기」가 엇갈리지 않게 온 순서대로 하나씩 처리한다
let line=Promise.resolve();
self.addEventListener('push',e=>{
  if(e.notification)return;  // 열 주소가 들어 있어 기기가 직접 띄우는 알림(server/webhook.js의 withAddress). 여기서 또 띄우면 그 주소가 사라진다
  let d={};try{d=e.data.json()}catch{}
  const job=line.then(()=>d.clear?doneNote(d):showNote(d));line=job.catch(()=>{});
  e.waitUntil(job);
});
async function showNote(d){
  if(d.about&&Date.now()-d.at>LATE&&await alreadyDone(d.about))return;
  await self.registration.showNotification(d.title||'이슈로에 새 소식이 있어요',{body:d.body||'',tag:d.tag,renotify:!!d.tag,icon:ICON,data:{url:d.url}});
}
// 늦게 온 알림이면 그사이 승인 · 머지됐는지 서버에 묻는다. 확인하지 못하면 알려 주는 쪽을 고른다
async function alreadyDone(about){
  try{
    const s=await self.registration.pushManager.getSubscription();if(!s)return false;
    const r=await fetch('/api/push',{method:'POST',credentials:'same-origin',cache:'no-store',body:JSON.stringify({endpoint:s.endpoint,about}),signal:AbortSignal.timeout(5000)});
    return r.ok&&(await r.json()).done===true;
  }catch{return false}
}
// 처리된 PR의 알림을 소리 없이 「처리된 PR이에요」로 바꿔서 남긴다. 지우면 승인이 빠를 때 알림이 왔던 것도 모르고 지나간다.
// 사용자가 이미 지운 알림이면 아무것도 하지 않는다. 눌렀을 때 그 PR로 가도록 주소를 이어받는다
async function doneNote(d){
  const old=(await self.registration.getNotifications({tag:d.clear}))[0];if(!old)return;
  await self.registration.showNotification(d.title,{tag:d.clear,silent:true,icon:ICON,data:old.data});
}
// 아이폰은 알림에서 연 https 주소를 GitHub 앱으로 넘기지 않는다. 그래서 open.html을 거쳐 노선도로 가서, PR을 열지 묻는 창을 띄운다(js/ask-pr.js)
const IPHONE=/iPhone|iPod/.test(self.navigator&&self.navigator.userAgent||'');
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const d=e.notification.data,url=d&&typeof d.url==='string'&&d.url.startsWith('https://github.com/')?d.url:'/';
  const pr=IPHONE&&/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)$/.exec(url);
  if(!pr)return e.waitUntil(self.clients.openWindow(url));
  // 아이폰은 이 주소를 무시하고 이슈로만 켤 때가 있다. 누른 PR을 적어 두면 켜진 이슈로가 보고 이어서 연다(js/alerts.js의 openNoted)
  const at=Date.now(),to='/open.html?pr='+pr[1]+'/'+pr[2]+'&at='+at;
  const noted=self.caches?self.caches.open('issuro-note').then(c=>c.put('/noted',new Response(JSON.stringify({to,at})))).catch(()=>{}):null;
  e.waitUntil(Promise.all([noted,self.clients.openWindow(to)]));
});
