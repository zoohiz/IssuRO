// PR 알림: 승인해야 할 PR이 새로 생기거나 내 PR이 승인되면 알려 준다.
// GitHub가 서버로 신호를 보내고(api/webhook.js) 서버가 이 브라우저로 밀어 준다(sw.js). 그래서 탭을 닫아도 온다.
// 여기서는 켜고 끄기와, 지금 연 저장소를 알림 받을 곳으로 등록하는 일만 한다
'use strict';
const ALERTS='issue-map:alerts',DAY_MS=24*3600e3;
const alertsCan=()=>!!auth.push&&authMode()==='oauth'&&window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
const alertsOn=()=>store.get(ALERTS)==='1'&&alertsCan()&&Notification.permission==='granted';
const pushedKey=()=>PUSHED+identity()+':'+repo.toLowerCase();
function dropPushed(){try{for(const k of Object.keys(localStorage))if(/^issue-map:(pushed|prseen):/.test(k))localStorage.removeItem(k)}catch{}}
const keyBytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
async function pushReg(){await navigator.serviceWorker.register('/sw.js');return navigator.serviceWorker.ready}
async function pushSub(reg){
  const want=keyBytes(auth.push);let s=await reg.pushManager.getSubscription();
  // 서버의 열쇠가 바뀌었으면 예전 구독으로는 받을 수 없어 새로 만든다
  const has=s&&s.options&&s.options.applicationServerKey;
  if(has&&String(new Uint8Array(has))!==String(want)){await s.unsubscribe();s=null}
  return s||reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:want});
}
// 지금 연 저장소를 등록한다. 돌려주는 값: 'ok' · 'not_installed' · 'failed'
// 이미 등록했으면 하루에 한 번만 다시 알려서 「아직 쓰고 있다」고 표시한다 (30일 동안 열지 않은 저장소는 서버가 보내지 않는다)
let pushState='ok';
async function registerPush(){
  if(!alertsOn()||!repo||repo==='example/issuro')return pushState='ok';
  const key=pushedKey();
  try{
    const s=await pushSub(await pushReg()),mark=s.endpoint.slice(-24);
    const old=JSON.parse(store.get(key)||'null');if(old&&old.mark===mark&&Date.now()-old.at<DAY_MS)return pushState='ok';
    const [owner,name]=repo.split('/'),url='/api/push?owner='+encodeURIComponent(owner)+'&repo='+encodeURIComponent(name);
    const ask=h=>fetch(url,{method:'POST',headers:h,credentials:'same-origin',cache:'no-store',body:JSON.stringify(s)});
    const r=await withLock(async()=>{const x=await ask({});return x.status===409?ask({'X-Auth-Retry':'1'}):x});
    if(r.ok){store.set(key,JSON.stringify({at:Date.now(),mark}));return pushState='ok'}
    const d=await r.json().catch(()=>null);
    return pushState=d&&d.code==='not_installed'?'not_installed':'failed';
  }catch{return pushState='failed'}
}
// 이 브라우저의 알림을 모두 끈다 (로그아웃할 때도). 서버에 못 알렸어도 구독을 없애면 더는 오지 않는다
async function stopPush(){
  store.del(ALERTS);dropPushed();pushState='ok';
  if(!('serviceWorker' in navigator))return;
  try{
    const reg=await navigator.serviceWorker.getRegistration('/'),s=reg&&reg.pushManager&&await reg.pushManager.getSubscription();if(!s)return;
    const body=JSON.stringify({endpoint:s.endpoint});
    await Promise.all([s.unsubscribe(),fetch('/api/push',{method:'DELETE',credentials:'same-origin',keepalive:true,body,...(window.AbortSignal&&AbortSignal.timeout?{signal:AbortSignal.timeout(4000)}:{})}).catch(()=>{})]);
  }catch{}
}
const ALERT_HELP='승인해야 할 PR이 생기거나 내 PR이 승인되면 바로 알려 줘요. 노선도로 띄운 저장소만 알려 주고, 이슈로 탭을 닫아도 와요.';
const ALERT_BLOCKED='브라우저에서 알림이 차단돼 있어요. 주소창 왼쪽의 사이트 설정에서 알림을 허용한 뒤 다시 켜 주세요.';
const ALERT_STATE={ok:ALERT_HELP,not_installed:'이 저장소에는 IssuRO GitHub App이 설치돼 있지 않아 알림이 오지 않아요. 설치한 저장소의 알림은 그대로 와요.',failed:'이 저장소를 알림에 등록하지 못했어요. 잠시 뒤 새로고침해 주세요.'};
// 프로필 메뉴의 알림 스위치
function alertSwitch(){
  const w=el('div',undefined,'menu-alert'),b=el('button',undefined,'alert-btn'),knob=el('i'),tip=el('p',undefined,'alert-help');
  b.type='button';b.setAttribute('role','switch');knob.setAttribute('aria-hidden','true');tip.id='alert-help';tip.setAttribute('role','status');b.setAttribute('aria-describedby',tip.id);
  b.append(el('span','PR 알림'),knob);w.append(b,tip);
  const draw=msg=>{b.setAttribute('aria-checked',String(alertsOn()));tip.textContent=msg||(Notification.permission==='denied'?ALERT_BLOCKED:alertsOn()?ALERT_STATE[pushState]:ALERT_HELP)};
  b.onclick=async e=>{
    e.stopPropagation();if(b.disabled)return;b.disabled=true;
    try{
      if(alertsOn()){await stopPush();draw();return}
      let ok=Notification.permission;
      if(ok==='default'){draw('브라우저가 물어보면 「허용」을 눌러 주세요.');try{ok=await Notification.requestPermission()}catch{}}
      if(ok!=='granted'){draw(ok==='denied'?ALERT_BLOCKED:'알림을 허용하지 않아서 켜지 않았어요.');return}
      dropPushed();store.set(ALERTS,'1');draw('알림을 켜는 중이에요…');
      if(await registerPush()==='failed'){await stopPush();draw('알림을 켜지 못했어요. 잠시 뒤 다시 시도해 주세요.');return}
      draw();
      // 켜자마자 하나 띄워 본다: 컴퓨터 설정에서 막혀 있으면 안 보이므로 바로 알 수 있다
      if(pushState==='ok')(await pushReg()).showNotification('🔔 PR 알림을 켰어요!',{body:'새 소식이 오면 바로 알려 드릴게요.',tag:'issuro:on',icon:'/apple-touch-icon.png'}).catch(()=>{});
    }finally{b.disabled=false}
  };
  w.redraw=()=>draw();draw();return w;
}
// 노선도를 열 때: 등록이 끝나면 이미 그려 둔 스위치의 설명도 맞춘다
async function syncPush(){await registerPush();for(const w of document.querySelectorAll('.menu-alert'))if(w.redraw)w.redraw()}
