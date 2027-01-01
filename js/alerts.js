// PR 알림: 승인해야 할 PR이 새로 생기거나 내 PR이 승인되면 브라우저 알림을 띄운다.
// 서버에서 밀어 주는 알림이 아니라, 노선도를 탭에 열어 둔 동안 1분마다 확인해서 알린다 (다른 탭을 보고 있어도 된다)
'use strict';
const ALERTS='issue-map:alerts';
// 안드로이드 브라우저는 서비스 워커 없이는 알림을 띄우지 못하고, 아이폰 브라우저에는 이 기능이 없다
const alertsCan=()=>'Notification' in window&&window.isSecureContext&&!/Android/i.test(navigator.userAgent);
const alertsOn=()=>store.get(ALERTS)==='1'&&authMode()!=='none'&&alertsCan()&&Notification.permission==='granted';
const seenKey=()=>PRSEEN+identity()+':'+repo.toLowerCase();
function dropSeen(){try{for(const k of Object.keys(localStorage))if(k.startsWith(PRSEEN))localStorage.removeItem(k)}catch{}}
function notify(title,body,tag,url){
  try{const n=new Notification(title,{body,tag,icon:'/apple-touch-icon.png'});n.onclick=()=>{window.focus();if(url)window.open(url,'_blank','noopener');n.close()};return true}catch{return false}
}
// 지난번에 본 PR 번호와 비교해 새로 들어온 것만 알린다. 처음에는 기준만 저장하고 알리지 않는다.
// 기준은 브라우저에 두고 바로 덮어쓰므로, 같은 노선도를 여러 탭에 열어도 한 번만 알린다
function alertPrs(p){
  if(!alertsOn()||!Array.isArray(p.waits)||!Array.isArray(p.mines))return;
  let old=null;try{old=JSON.parse(store.get(seenKey())||'null')}catch{}
  const cut=p.count>p.waits.length;  // 목록은 최근 50개까지만 온다
  store.set(seenKey(),JSON.stringify({w:p.waits.map(x=>x.n),m:p.mines.map(x=>x.n),cut}));
  if(!old||!Array.isArray(old.w)||!Array.isArray(old.m))return;
  // 50개가 넘으면 앞의 것이 빠지면서 예전 PR이 목록에 밀려 들어올 수 있어, 더 새로운 번호만 알린다
  const top=cut||old.cut?Math.max(0,...old.w):0;
  // 하나면 그 PR로, 여러 개면 GitHub의 그 목록으로 간다
  const go=(l,query)=>'https://github.com/'+repo+(l.length===1?'/pull/'+l[0].n:'/pulls?q='+encodeURIComponent(query));
  const say=(fresh,title,ask,url,brief)=>{
    if(!fresh.length)return;
    const body=ask+'\n'+(brief?repo:fresh.slice(0,3).map(x=>(x.by?'@'+x.by+' ':'')+'#'+x.n+' '+x.t).join('\n')+(fresh.length>3?'\n외 '+(fresh.length-3)+'개':'')+'\n'+repo);
    notify(title,body,'issuro:'+repo+':'+fresh.map(x=>x.n).join(','),url);
  };
  const waits=p.waits.filter(x=>!old.w.includes(x.n)&&x.n>top),mines=p.mines.filter(x=>!old.m.includes(x.n)),w=waits.length,m=mines.length;
  const first=waits[0];
  say(waits,w>1?'👀 승인을 기다리는 PR이 '+w+'개 왔어요!':w?'👀 '+(first.by?'@'+first.by+'님의 ':'')+'#'+first.n+' PR이 승인을 기다려요!':'','지금 한번 봐 주세요 🙌',go(waits,prQuery()),w===1);  // 하나면 누구의 몇 번인지 제목에 있으니 되풀이하지 않는다
  say(mines,m>1?'🎉 내 PR '+m+'개가 승인됐어요!':'🎉 내 PR이 승인됐어요!','이제 머지해 주세요 🚀',go(mines,myPrQuery()));
}
// 탭을 보고 있지 않을 때: 이슈는 쉬고 PR만 확인한다. 이어서 실패하면 간격을 최대 10분까지 늘린다
let awayAt=0,awayFails=0,awayBusy=false;
async function awayCheck(){
  const gap=awayFails?Math.min(10,2**awayFails)*60000-5000:AUTO_MS/2;
  if(!alertsOn()||!autoOn()||loading||awayBusy||Date.now()-awayAt<gap||Date.now()<(Number(store.get(RETRY+identity()))||0))return;
  awayBusy=true;awayAt=Date.now();
  try{await loadPrs();awayFails=prInfo&&prInfo.failed?awayFails+1:0}finally{awayBusy=false}
}
const ALERT_HELP='승인해야 할 PR이 생기거나 내 PR이 승인되면 알려 줘요. 이슈로 탭을 열어만 두면, 다른 화면을 보고 있어도 알림이 와요.';
const ALERT_BLOCKED='브라우저에서 알림이 차단돼 있어요. 주소창 왼쪽의 사이트 설정에서 알림을 허용한 뒤 다시 켜 주세요.';
// 프로필 메뉴의 알림 스위치
function alertSwitch(){
  const w=el('div',undefined,'menu-alert'),b=el('button',undefined,'alert-btn'),knob=el('i'),tip=el('p',ALERT_HELP,'alert-help');
  b.type='button';b.setAttribute('role','switch');knob.setAttribute('aria-hidden','true');tip.id='alert-help';tip.setAttribute('role','status');b.setAttribute('aria-describedby',tip.id);
  b.append(el('span','PR 알림'),knob);w.append(b,tip);
  const draw=msg=>{b.setAttribute('aria-checked',String(alertsOn()));tip.textContent=msg||(Notification.permission==='denied'?ALERT_BLOCKED:ALERT_HELP)};
  b.onclick=async e=>{
    e.stopPropagation();
    if(alertsOn()){store.del(ALERTS);dropSeen();draw();return}
    let ok=Notification.permission;
    if(ok==='default'){draw('브라우저가 물어보면 「허용」을 눌러 주세요.');try{ok=await Notification.requestPermission()}catch{}}
    if(ok!=='granted'){draw(ok==='denied'?ALERT_BLOCKED:'알림을 허용하지 않아서 켜지 않았어요.');return}
    dropSeen();store.set(ALERTS,'1');
    // 켜자마자 하나 띄워 본다: 컴퓨터 설정에서 막혀 있으면 안 보이므로 바로 알 수 있다
    if(!notify('🔔 PR 알림을 켰어요!','새 소식이 오면 바로 알려 드릴게요.','issuro:on')){store.del(ALERTS);draw('이 브라우저에서는 알림을 띄울 수 없어요.');return}
    draw();loadPrs();
  };
  draw();return w;
}
