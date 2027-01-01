// 시험용: 아이폰에서 알림을 눌렀을 때 GitHub 앱이 켜지는 방법 찾기. 다 쓰면 지운다
'use strict';
const PR='github.com/zoohiz/IssuRO/pull/101',say=t=>{document.getElementById('say').textContent=t};
const go=new URLSearchParams(location.search).get('go');
if(go){history.replaceState(null,'','/app-test.html');say(go+'번 알림으로 열렸어요');location.href=(go==='4'?'github://':'https://')+PR}
if('serviceWorker' in navigator)navigator.serviceWorker.register('/app-test-sw.js',{scope:'/app-test'}).catch(e=>say('준비하지 못했어요: '+e.message));
document.addEventListener('click',async e=>{
  const n=e.target.dataset&&e.target.dataset.n;if(!n)return;
  try{
    if(!('Notification' in window)||!('serviceWorker' in navigator))return say('홈 화면에 추가한 아이콘으로 열어 주세요');
    if(await Notification.requestPermission()!=='granted')return say('알림을 허용해 주세요');
    const r=await navigator.serviceWorker.ready;
    await r.showNotification(n+'번 알림',{body:'눌러서 GitHub 앱이 켜지는지 봐 주세요',tag:'t'+n,icon:'/apple-touch-icon.png',data:{n},...(n==='5'?{navigate:'https://'+PR}:{})});
    say(n+'번 알림을 보냈어요');
  }catch(x){say(n+'번을 보내지 못했어요: '+x.message)}
});
