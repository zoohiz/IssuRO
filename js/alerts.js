// PR 알림: 승인해야 할 PR이 새로 생기거나 내 PR이 승인되면 알려 준다.
// GitHub가 서버로 신호를 보내고(api/webhook.js) 서버가 이 브라우저로 밀어 준다(sw.js). 그래서 탭을 닫아도 온다.
// 여기서는 켜고 끄기와, 지금 연 저장소를 알림 받을 곳으로 등록하는 일만 한다
'use strict';
const ALERTS='issue-map:alerts',RECHECK=3600e3;
const alertsCan=()=>!!auth.push&&authMode()==='oauth'&&window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
const alertsOn=()=>store.get(ALERTS)==='1'&&alertsCan()&&Notification.permission==='granted';
const pushedKey=r=>PUSHED+identity()+':'+r.toLowerCase();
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
// 저장소 하나를 등록한다. 돌려주는 값: 'ok' · 'not_installed' · 'failed'
// 이미 등록했으면 한 시간에 한 번만 다시 등록한다. 서버에서 등록이 빠졌어도 이때 이어진다 (30일 동안 열지 않은 저장소는 서버가 보내지 않는다)
let helloSent=0;  // 켰을 때 서버가 보낸 확인 알림의 결과 (푸시 서버가 답한 상태 번호, 0이면 보내지 못함)
async function registerRepo(r,hello,again){
  const key=pushedKey(r);
  try{
    const s=await pushSub(await pushReg()),mark=s.endpoint.slice(-24);
    const old=JSON.parse(store.get(key)||'null');if(old&&old.id&&old.mark===mark&&Date.now()-old.at<RECHECK)return 'ok';
    // 설치하지 않은 저장소는 10분에 한 번만 다시 확인한다
    if(old&&old.no&&Date.now()-old.at<600e3)return 'not_installed';
    const [owner,name]=r.split('/'),url='/api/push?owner='+encodeURIComponent(owner)+'&repo='+encodeURIComponent(name);
    const ask=h=>fetch(url,{method:'POST',headers:h,credentials:'same-origin',cache:'no-store',body:JSON.stringify(hello?{...s.toJSON(),hello:true}:s)});
    const res=await withLock(async()=>{const x=await ask({});return x.status===409?ask({'X-Auth-Retry':'1'}):x});
    const d=await res.json().catch(()=>null);
    if(res.ok){if(hello)helloSent=d&&d.hello||0;store.set(key,JSON.stringify({at:Date.now(),mark,id:d&&d.id}));return 'ok'}
    // 푸시 서버에서 없어진 주소면 새로 만들어 한 번 더 등록한다
    if(d&&d.code==='gone'&&!again){await s.unsubscribe();return registerRepo(r,hello,true)}
    if(!d||d.code!=='not_installed')return 'failed';
    store.set(key,JSON.stringify({at:Date.now(),no:1}));return 'not_installed';
  }catch{return 'failed'}
}
// 지금 저장소부터, 이어서 탭으로 띄워 둔 나머지 저장소도 등록한다. 화면에는 지금 저장소의 결과만 보여 준다
let pushState='ok';
async function registerPush(hello){
  if(!alertsOn()||!repo||repo==='example/issuro')return pushState='ok';
  pushState=await registerRepo(repo,hello);
  if(pushState!=='failed')(async()=>{for(const r of openTabs())if(!sameRepo(r,repo)&&alertsOn()&&openTabs().includes(r))await registerRepo(r)})();
  return pushState;
}
// 탭을 닫은 저장소 하나만 알림에서 뺀다
async function stopRepoPush(r){
  const key=pushedKey(r);let old=null;try{old=JSON.parse(store.get(key)||'null')}catch{}
  store.del(key);if(!old||!old.id||!('serviceWorker' in navigator))return;
  try{
    const reg=await navigator.serviceWorker.getRegistration('/'),s=reg&&reg.pushManager&&await reg.pushManager.getSubscription();
    if(s)await fetch('/api/push',{method:'DELETE',credentials:'same-origin',keepalive:true,body:JSON.stringify({endpoint:s.endpoint,repo:old.id})});
  }catch{}
}
// 이 브라우저의 알림을 모두 끈다 (로그아웃할 때도). 서버에 못 알렸어도 구독을 없애면 더는 오지 않는다
async function stopPush(){
  store.del(ALERTS);session.del(ALERT_WANT);dropPushed();pushState='ok';
  if(!('serviceWorker' in navigator))return;
  try{
    const reg=await navigator.serviceWorker.getRegistration('/'),s=reg&&reg.pushManager&&await reg.pushManager.getSubscription();if(!s)return;
    const body=JSON.stringify({endpoint:s.endpoint});
    await Promise.all([s.unsubscribe(),fetch('/api/push',{method:'DELETE',credentials:'same-origin',keepalive:true,body,...(window.AbortSignal&&AbortSignal.timeout?{signal:AbortSignal.timeout(4000)}:{})}).catch(()=>{})]);
  }catch{}
}
const ALERT_HELP='승인해야 할 PR이 생기거나 내 PR이 승인되면 바로 알려 줘요. 위쪽에 띄워 둔 저장소만 알려 주고, 이슈로를 닫아도 와요.';
// 홈 화면에 추가해 앱처럼 열면 주소창이 없어서 기기 설정에서 바꿔야 한다
const asApp=()=>matchMedia('(display-mode: standalone)').matches;
// 아이폰 · 아이패드의 Safari 탭에서는 알림을 켤 수 없고, 홈 화면에 추가해서 연 IssuRO에서만 된다
const needsHome=()=>!!auth.push&&authMode()==='oauth'&&!asApp()&&!('PushManager' in window)&&(/iPhone|iPad|iPod/.test(navigator.userAgent)||(/Mac/.test(navigator.userAgent)&&navigator.maxTouchPoints>1));
const homeGuide=()=>el('p','PR 알림을 받으려면 Safari의 공유 버튼에서 「홈 화면에 추가」를 누르고, 추가된 IssuRO를 열어 주세요.','menu-sub menu-home');
const ALERT_BLOCKED=asApp()?'알림이 차단돼 있어요. 기기 설정의 알림에서 IssuRO를 허용해 주세요.':'브라우저에서 알림이 차단돼 있어요. 주소창 왼쪽의 사이트 설정에서 허용할 수 있어요.';
const ALERT_STATE={ok:ALERT_HELP,not_installed:'이 저장소에는 IssuRO GitHub App이 설치돼 있지 않아 알림이 오지 않아요. 설치한 다른 저장소의 알림은 그대로 와요.',failed:'이 저장소를 알림에 등록하지 못했어요. 잠시 뒤 새로고침해 주세요.'};
// 한 번 차단하면 브라우저가 허용 창을 다시 띄워 주지 않는다. 그래서 바꾸는 방법을 주소창 아래에 잠깐 알려 주고,
// 켜려고 했다는 것을 이 창에 기억해 두었다가 허용으로 바뀌는 순간 켠다 (안내가 사라졌거나 새로고침한 뒤에도)
const ALERT_WANT='issue-map:alertwant';
let toastTimer=0,watching=false,lastAllow='';
function hideToast(){clearTimeout(toastTimer);const t=$('alert-toast');if(t)t.hidden=true}
function askAllow(){
  session.set(ALERT_WANT,'1');watchAllow();lastAllow=Notification.permission;
  // 이미 떠 있을 때 다시 눌러도 처음부터 보여 준다. 시간은 style.css의 alert-toast 움직임과 같다
  const t=$('alert-toast');hideToast();void document.body.offsetWidth;
  if(asApp()){t.classList.add('is-app');t.querySelector('span').textContent='기기 설정에서 IssuRO 알림을 허용하면 켜져요'}
  t.hidden=false;toastTimer=setTimeout(hideToast,3400);
}
const redrawAlerts=()=>{for(const w of document.querySelectorAll('.menu-alert'))if(w.redraw)w.redraw()};
// 사이트 설정에서 알림을 막거나 허용하면 스위치를 바로 맞춘다.
// 켜 둔 채로 막았다가 다시 허용했으면 브라우저가 예전 구독을 지운 뒤라서, 새로 등록해 이어 준다
async function onAllowChange(){
  if(!alertsCan()||Notification.permission===lastAllow)return;
  lastAllow=Notification.permission;redrawAlerts();
  if(lastAllow!=='granted')return;
  if(store.get(ALERTS)==='1'){session.del(ALERT_WANT);hideToast();await registerPush(true);redrawAlerts()}else onAllowed();
}
function onAllowed(){
  if(session.get(ALERT_WANT)!=='1'||!alertsCan()||Notification.permission!=='granted')return;
  const w=document.querySelector('.menu-alert');if(!w)return;
  session.del(ALERT_WANT);hideToast();if(!alertsOn())w.flip();
}
async function watchAllow(){
  if(watching||!alertsCan())return;watching=true;lastAllow=Notification.permission;
  addEventListener('focus',onAllowChange);  // 바뀐 것을 알려 주지 않는 브라우저에서는 화면으로 돌아올 때 확인한다
  try{(await navigator.permissions.query({name:'notifications'})).onchange=onAllowChange}catch{}
}
// 프로필 메뉴의 알림 스위치
function alertSwitch(){
  const w=el('div',undefined,'menu-alert'),b=el('button',undefined,'alert-btn'),knob=el('i'),tip=el('p',undefined,'alert-help');
  b.type='button';b.setAttribute('role','switch');knob.setAttribute('aria-hidden','true');tip.id='alert-help';tip.setAttribute('role','status');b.setAttribute('aria-describedby',tip.id);
  b.append(el('span','PR 알림'),knob);w.append(b,tip);
  const draw=msg=>{b.setAttribute('aria-checked',String(alertsOn()));tip.textContent=msg||(Notification.permission==='denied'?ALERT_BLOCKED:alertsOn()?ALERT_STATE[pushState]:ALERT_HELP)};
  const flip=async()=>{
    if(b.disabled)return;b.disabled=true;
    try{
      if(alertsOn()){await stopPush();draw();return}
      if(Notification.permission==='denied'){draw();askAllow();return}
      let ok=Notification.permission;
      if(ok==='default'){draw('브라우저가 물어보면 「허용」을 눌러 주세요.');try{ok=await Notification.requestPermission()}catch{}}
      if(ok!=='granted'){draw(ok==='denied'?ALERT_BLOCKED:'알림을 허용하지 않아서 켜지 않았어요.');return}
      dropPushed();store.set(ALERTS,'1');draw('알림을 켜는 중이에요…');
      if(await registerPush(true)==='failed'){await stopPush();draw('알림을 켜지 못했어요. 잠시 뒤 다시 시도해 주세요.');return}
      // 서버가 이 기기로 확인 알림을 하나 보낸다. 안 보이면 PR 알림도 오지 않는 상태다
      draw(pushState!=='ok'?'':helloSent>=200&&helloSent<300?'확인 알림을 보냈어요. 안 보이면 브라우저를 완전히 껐다 켠 뒤 다시 켜 주세요.':'알림을 켰지만 이 기기로 보내지 못했어요('+(helloSent||'응답 없음')+'). 잠시 뒤 껐다 켜 주세요.');
    }finally{b.disabled=false}
  };
  b.onclick=e=>{e.stopPropagation();flip()};
  w.flip=flip;w.redraw=()=>draw();draw();return w;
}
// 노선도를 열 때: 등록이 끝나면 이미 그려 둔 스위치의 설명도 맞춘다
async function syncPush(){watchAllow();await registerPush();redrawAlerts();onAllowed()}
// 아이폰: 알림을 눌렀는데 이슈로만 켜졌을 때, 서비스 워커가 적어 둔 PR로 이어서 간다. 1분 안에 누른 것만, 한 번만 연다.
// 주소가 제대로 열리는 중일 수 있어, 누른 지 0.8초가 지나도 그대로일 때만 나선다
async function openNoted(){
  try{
    const r=await (await caches.open('issuro-note')).match('/noted');if(!r)return;
    const n=await r.json();if(!(n.at>Number(store.get('issue-map:note-done')||0))||Date.now()-n.at>60e3||Date.now()-n.at<800||!/^\/open\.html\?/.test(n.to))return;
    store.set('issue-map:note-done',String(n.at));location.replace(n.to);
  }catch{}
}
if(/iPhone|iPod/.test(navigator.userAgent)&&'caches' in window){
  // 이슈로를 보고 있을 때 눌러도 놓치지 않게, 보이는 동안 1초마다 본다 (기기 안에서만 확인하고 서버에는 묻지 않는다)
  const look=()=>{if(!document.hidden)openNoted()};
  look();setInterval(look,1000);document.addEventListener('visibilitychange',look);
}
