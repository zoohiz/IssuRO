// GitHub 로그인 · 로그인 상태 표시 · 조회 한도 안내
'use strict';

const GH_MARK='M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z';
const AUTH_MESSAGES={
  ok:'GitHub로 로그인했어요. 이제 개인별 조회 한도로 불러와요.',
  requested:'조직 관리자에게 IssuRO 설치를 요청했어요. 관리자가 승인하면 그 조직의 저장소가 목록에 나와요.',
  cancelled:'GitHub 로그인을 취소했어요. 로그인 없이 계속 쓸 수 있어요.',
  expired:'로그인 시간이 지났어요. 다시 「GitHub로 로그인」을 눌러 주세요.',
  state:'로그인 요청을 확인하지 못했어요. 다시 「GitHub로 로그인」을 눌러 주세요.',
  network:'GitHub에 연결하지 못해 로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  error:'GitHub 로그인에 실패했어요. 다시 시도해 주세요.',
  unavailable:'이 주소에서는 GitHub 로그인을 쓸 수 없어요.',
  session:'GitHub 로그인이 만료됐어요. 다시 로그인해 주세요.',
};

function svgIcon(d,cls){const ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg');s.setAttribute('viewBox','0 0 16 16');s.setAttribute('aria-hidden','true');if(cls)s.setAttribute('class',cls);const p=document.createElementNS(ns,'path');p.setAttribute('d',d);p.setAttribute('fill','currentColor');s.append(p);return s}
const safeAvatar=u=>typeof u==='string'&&u.startsWith('https://avatars.githubusercontent.com/')?u:'';
// 돌아올 주소는 서버가 아는 ?repo= 모양으로 넘긴다 (돌아오면 화면이 짧은 주소로 바꾼다)
function backHref(){const q=routeQuery();if(due&&!q.has('due'))q.set('due',due);return encodeURIComponent('/'+(q.toString()?'?'+q:''))}
function loginHref(){return '/api/auth/login?return='+backHref()}
// GitHub App 방식: GitHub에서 계정 · 조직과 저장소를 고르고(설치) 로그인까지 한 번에 끝내고 돌아온다
function installHref(){return '/api/auth/install?return='+backHref()}
function loginLink(text,cls){const a=el('a',undefined,cls||'btn gh-login');a.href=loginHref();a.append(svgIcon(GH_MARK,'gh-mark'),el('span',text||'GitHub로 로그인'));return a}

// 저장소 탭을 누르면 다음 화면이 로그인 상태를 다시 묻지 않고 바로 뜨게 넘겨 준다 (토큰은 들어 있지 않다)
const passAuth=()=>{if(auth.available)session.set(AUTHPASS,JSON.stringify({at:Date.now(),auth}))};
// 로그인 기능이 있는 서버(Vercel)인지, 로그인했는지 확인한다.
// 이 기능이 없는 곳(정적 파일만 올린 곳)에서는 한 번 확인한 뒤 하루 동안 다시 묻지 않는다.
async function initAuth(force){
  auth={available:false,loggedIn:false,login:'',avatar:'',expired:false,mode:'oauth',installUrl:''};
  // 예시 페이지만 따로 올린 곳(포트폴리오 등)에서는 로그인 서버가 없으니 묻지 않는다
  if(window.ISSURO_EXAMPLE)return;
  // 저장소 탭으로 막 넘어왔으면 방금 확인한 로그인 상태를 그대로 쓴다 (한 번만, 10초 안에)
  const pass=session.get(AUTHPASS);session.del(AUTHPASS);
  if(!force&&pass){try{const p=JSON.parse(pass);if(Date.now()-p.at<10000&&p.auth.available===true){auth=p.auth;return}}catch{}}
  if(!force&&Date.now()<Number(store.get(NOAUTH)||0))return;
  try{
    const opt={credentials:'same-origin',cache:'no-store'};
    if(window.AbortSignal&&AbortSignal.timeout)opt.signal=AbortSignal.timeout(4000);
    const r=await fetch('/api/auth/me',opt);
    if(!r.ok||!(r.headers.get('content-type')||'').includes('application/json')){store.set(NOAUTH,String(Date.now()+24*3600e3));return}
    const d=await r.json();
    // 서버는 있는데 설정이 덜 된 상태(setup: incomplete)면 곧 고쳐질 수 있으니 30초만 기억한다
    if(!d||d.enabled!==true){store.set(NOAUTH,String(Date.now()+(d&&d.setup==='incomplete'?30e3:10*60e3)));return}
    store.del(NOAUTH);auth.available=true;auth.dueStore=d.due_store===true;
    // PR 알림을 보낼 수 있는 서버면 구독에 쓸 공개 열쇠를 받는다
    if(typeof d.push==='string'&&/^[A-Za-z0-9_-]{87}$/.test(d.push))auth.push=d.push;
    // GitHub App 방식이면 설치 화면 주소를 받는다 (https://github.com/apps/<이름>/installations/select_target 모양만)
    if(d.mode==='app'&&typeof d.install_url==='string'){try{const u=new URL(d.install_url);if(/^https?:$/.test(u.protocol)&&/^\/apps\/[a-z0-9-]+\/installations\/(new|select_target)$/.test(u.pathname)){auth.mode='app';auth.installUrl=u.href}}catch{}}
    if(d.loggedIn===true&&typeof d.login==='string'&&/^[A-Za-z0-9-]{1,39}$/.test(d.login)){auth.loggedIn=true;auth.login=d.login;auth.avatar=safeAvatar(d.avatar_url)}
    else auth.expired=d.expired===true;
  }catch{store.set(NOAUTH,String(Date.now()+5*60e3))}
}

// GitHub에서 아이디를 바꿨으면 예전 아이디 이름으로 저장한 내용을 지운다 (마지막에 고른 저장소는 옮긴다)
function moveAccount(from){
  if(typeof from!=='string'||!from||from.toLowerCase()===auth.login.toLowerCase())return;
  const old='oauth:'+from.toLowerCase(),now='oauth:'+auth.login.toLowerCase(),last=store.get('issue-map:picked:'+old);
  if(last){store.set('issue-map:picked:'+now,last);store.del('issue-map:picked:'+old)}
  const num=store.get('issue-map:picked:'+old+':id');if(num){store.set('issue-map:picked:'+now+':id',num);store.del('issue-map:picked:'+old+':id')}
  const tabs=store.get(TABS_KEY+old);if(tabs){store.set(TABS_KEY+now,tabs);store.del(TABS_KEY+old)}
  dropCaches(old);dropAccountLists();
}
// 프로필 메뉴의 ↻: 바꾼 GitHub 아이디 · 사진만 가져온다. 돌려주는 값: 'changed' · 'same' · 'failed'
async function recheckProfile(){
  try{
    // 로그인 토큰이 만료돼 있으면 조회 요청이 먼저 갱신한다 (바뀐 게 없으면 304라 조회 한도를 쓰지 않는다)
    if(repo)await ghGet('latest',1,(readCache()||{}).probe);
    const d=await withLock(async()=>{const r=await fetch('/api/auth/me?check=1',{credentials:'same-origin',cache:'no-store'});return r.ok?r.json():null});
    if(!d||d.loggedIn!==true||d.checked!==true||!auth.loggedIn||!/^[A-Za-z0-9-]{1,39}$/.test(d.login||''))return 'failed';
    const avatar=safeAvatar(d.avatar_url);if(d.login===auth.login&&avatar===auth.avatar)return 'same';
    auth.login=d.login;auth.avatar=avatar;moveAccount(d.renamed_from);
    renderAuth();renderRate();if(!$('dash').hidden&&list.length)render();
    return 'changed';
  }catch{return 'failed'}
}

function closeMenus(){for(const m of document.querySelectorAll('.auth-menu'))m.hidden=true;for(const b of document.querySelectorAll('.profile'))b.setAttribute('aria-expanded','false')}
document.addEventListener('click',e=>{if(!e.target.closest('.auth-box'))closeMenus()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeMenus();const p=$('due-pop');if(p&&!p.hidden){p.hidden=true;$('due-btn').setAttribute('aria-expanded','false')}}});

function menuButton(text,fn,cls){const b=el('button',text,cls||'menu-item');b.type='button';b.onclick=()=>{closeMenus();fn()};return b}

async function logout(){
  await stopPush();  // 함께 쓰는 컴퓨터에서 다음 사람에게 내 알림이 가지 않게
  try{await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin',cache:'no-store'})}catch{}
  const id=identity();
  auth.loggedIn=false;auth.login='';auth.avatar='';store.set(AUTHPREF,'none');
  if(id.startsWith('oauth:')){dropCaches(id);store.del(RECENT);store.del(TABS_KEY+id)}  // 비공개 저장소 이름도 남기지 않는다
  dropAccountLists();
  // 보던 저장소에 남지 않고 첫 화면으로 간다 (뒤로 가기로도 돌아오지 않게 바꿔치기)
  if(!$('dash').hidden){location.replace('/');return}
  renderAuth();renderRate();
}
function useMode(mode){
  store.set(AUTHPREF,mode);renderAuth();renderRate();
  if(!$('dash').hidden)setStatus((mode==='token'?'개인 토큰으로':mode==='oauth'?'GitHub 로그인으로':'로그인 없이')+' 불러오도록 바꿨어요.'+(mode==='none'?' 「GitHub에서 업데이트」를 누르면 바뀐 방식으로 불러와요.':''));
  if(mode!=='none'&&!$('dash').hidden)refresh();
}
function clearToken(){
  store.del(TOKEN);session.del(TOKEN);dropCaches('token');store.del(TABS_KEY+'token');
  if(store.get(AUTHPREF)==='token')store.set(AUTHPREF,'none');
  renderAuth();renderRate();if($('token-saved'))$('token-saved').hidden=true;
}

function avatarPic(){
  const av=el('span',undefined,'pf-av'),ini=()=>{av.replaceChildren(el('span',auth.login.slice(0,2).toUpperCase(),'pf-ini'))};
  if(auth.avatar){const img=new Image();img.alt='';img.src=auth.avatar+(auth.avatar.includes('?')?'&':'?')+'s=88';img.width=44;img.height=44;img.onerror=ini;av.append(img)}else ini();
  return av;
}
const OUT_ICON='M6.5 2H3.8C2.8 2 2 2.8 2 3.8v8.4c0 1 .8 1.8 1.8 1.8h2.7v-1.5H3.8a.3.3 0 0 1-.3-.3V3.8c0-.2.1-.3.3-.3h2.7V2zm3.9 2.4L9.3 5.5l1.8 1.8H5.8v1.5h5.3L9.3 10.6l1.1 1 3.6-3.6-3.6-3.6z';
function menuTop(name,state,pic){
  const top=el('div',undefined,'menu-top'),t=el('div',undefined,'menu-id');
  t.append(el('p',name,'menu-user'),el('p',state,'menu-state'));if(pic)top.append(pic);top.append(t);return top;
}
// 남은 조회 횟수: 숫자 · 막대 · 다시 채워지는 시각 (내용은 renderRate가 채운다)
function rateBox(){const b=el('div',undefined,'menu-rate');b.dataset.rate='1';return b}
function fillRateBox(b,r){
  // 초기화 시각이 지났으면 한도가 다시 채워진 것이니, 새로 불러오지 않아도 가득 찬 숫자로 보여 준다
  const full=r&&r.stale&&r.limit;if(full)r={...r,remaining:r.limit};
  b.replaceChildren();const on=r&&(!r.stale||full);
  const row=el('div',undefined,'mr-row');row.append(el('span','남은 GitHub 조회','mr-label'));
  if(on){const n=el('span',undefined,'mr-num');n.append(el('b',fmt(r.remaining)),(r.limit?' / '+fmt(r.limit):'')+'회');row.append(n)}
  b.append(row);
  if(on&&r.limit){
    const bar=el('div',undefined,'mr-bar'),i=el('i');bar.setAttribute('aria-hidden','true');i.style.width=Math.max(0,Math.min(100,r.remaining/r.limit*100))+'%';bar.append(i);b.append(bar);
    b.classList.toggle('low',r.remaining<=Math.max(5,Math.floor(r.limit*0.1)));
  }
  b.append(el('p',full?'한도가 다시 채워졌어요':on?(r.reset?timeKo(r.reset)+'에 다시 채워져요':''):'GitHub에서 불러오면 표시돼요','mr-reset'));
}
const autoNote=()=>el('p','이슈 · PR은 1분마다 자동으로 갱신돼요.','menu-auto');
function outButton(text,fn){const b=menuButton(text,fn,'menu-item danger');b.prepend(svgIcon(OUT_ICON,'out-ico'));return b}
// 상단 메뉴: 로그인 버튼 또는 프로필(아이디 · 사진) + 드롭다운
function authBox(onMap){
  const mode=authMode(),box=el('div',undefined,'auth-box');
  if(mode==='none'){
    if(auth.available)box.append(loginLink());
    return box.childNodes.length?box:null;
  }
  const btn=el('button',undefined,'profile');btn.type='button';btn.setAttribute('aria-haspopup','true');btn.setAttribute('aria-expanded','false');
  const menu=el('div',undefined,'auth-menu');menu.hidden=true;
  if(mode==='oauth'){
    // 상단에는 프로필 사진만. 사진이 없거나 못 불러오면 아이디 첫 글자 동그라미. 아이디는 메뉴 안에서 보여 준다.
    btn.classList.add('is-avatar');btn.append(avatarPic(),el('span','@'+auth.login,'who-name'));btn.setAttribute('aria-label','@'+auth.login+' 로그인 메뉴');btn.title='@'+auth.login;
    menu.append(menuTop('@'+auth.login,'GitHub 로그인으로 조회 중',avatarPic()),rateBox());
    // GitHub App 로그인은 저장소 고르기 목록에 비공개도 볼 수 있다고 적혀 있어 여기서 되풀이하지 않는다
    if(auth.mode!=='app')menu.append(el('p','공개 저장소만 볼 수 있어요. 비공개 저장소는 개인 토큰을 써 주세요.','menu-sub'));
    if(onMap)menu.querySelector('.menu-top').append(syncButton());
    if(onMap)menu.append(autoNote(),...(alertsCan()?[alertSwitch()]:needsHome()?[homeGuide()]:[]));
    if(getToken())menu.append(menuButton('저장된 개인 토큰 쓰기',()=>useMode('token')));
    menu.append(outButton('로그아웃',logout));
  }else{
    btn.append(el('span','개인 토큰','who-name'));btn.setAttribute('aria-label','개인 토큰 메뉴');
    menu.append(menuTop('개인 토큰','개인 토큰으로 조회 중'),rateBox(),el('p','토큰 권한이 있으면 비공개 저장소도 볼 수 있어요.','menu-sub'));
    if(onMap)menu.append(autoNote());
    if(auth.available)menu.append(auth.loggedIn?menuButton('GitHub 로그인으로 바꾸기',()=>useMode('oauth')):loginLink('GitHub로 로그인','menu-item gh-inline'));
    menu.append(outButton('개인 토큰 지우기',clearToken));
  }
  if(!btn.classList.contains('is-avatar'))btn.append(el('span','▾','caret'));
  btn.onclick=e=>{e.stopPropagation();const open=menu.hidden;closeMenus();menu.hidden=!open;btn.setAttribute('aria-expanded',String(open));if(open)renderRate()};
  box.append(btn,menu);return box;
}

// 자동으로 갱신하는 동안(로그인 · 개인 토큰)에는 화면의 업데이트 버튼을 뺀다
function renderRefresh(){const b=$('refresh');if(b)b.hidden=authMode()!=='none'||repo==='example/issuro'}
const SYNC_ICON='M8 2.5a5.5 5.5 0 0 0-4.6 2.5V3H2v4.5h4.5V6H4.4A4 4 0 0 1 12 8h1.5A5.5 5.5 0 0 0 8 2.5zM9.5 8.5V10h2.1A4 4 0 0 1 4 8H2.5a5.5 5.5 0 0 0 10.1 3v2H14V8.5z';
const SYNC_HELP='닉네임 · 프로필 사진을 바꿨을 때 눌러 주세요';
const SYNC_DONE={changed:'새 프로필을 가져왔어요',same:'이미 최신 프로필이에요',failed:'가져오지 못했어요. 잠시 뒤 다시 눌러 주세요'};
function syncButton(){
  const w=el('span',undefined,'menu-sync-wrap'),b=el('button',undefined,'menu-sync'),tip=el('span',SYNC_HELP,'sync-tip');
  b.type='button';b.setAttribute('aria-label','프로필 새로고침. '+SYNC_HELP);b.append(svgIcon(SYNC_ICON));tip.setAttribute('role','status');
  b.onclick=async e=>{
    e.stopPropagation();if(b.disabled)return;
    b.disabled=true;b.classList.add('spin');const res=await recheckProfile();
    // 바뀌었으면 메뉴가 새로 그려지므로, 새 메뉴를 다시 열고 거기에 결과를 보여 준다
    let box=w.closest('.auth-box');
    if(res==='changed'){box=document.querySelector('#auth-slot .auth-box');const p=box&&box.querySelector('.profile');if(p)p.click()}
    b.disabled=false;b.classList.remove('spin');
    const t=box&&box.querySelector('.sync-tip');if(!t)return;
    t.textContent=SYNC_DONE[res];t.classList.add('show');setTimeout(()=>{t.classList.remove('show');t.textContent=SYNC_HELP},3500);
  };
  w.append(b,tip);return w;
}
function renderAuth(){
  renderRefresh();
  for(const id of ['auth-slot','landing-auth']){const slot=$(id);if(slot){slot.replaceChildren();const b=authBox(id==='auth-slot'&&repo!=='example/issuro');if(b)slot.append(b)}}
  // 시작 화면
  const s=$('setup-auth');if(s){
    s.replaceChildren();const mode=authMode();
    if(auth.available&&mode==='none'){
      s.append(loginLink('GitHub로 로그인','gh-primary'),el('p','로그인하면 내 저장소를 골라서 바로 열 수 있어요.','hint'),el('p','또는 공개 저장소 주소로 열기','or'));
    }else if(mode==='oauth'){
      const p=el('p',undefined,'setup-who');
      if(auth.avatar){const img=new Image();img.alt='';img.src=auth.avatar+(auth.avatar.includes('?')?'&':'?')+'s=48';img.width=24;img.height=24;img.onerror=()=>img.remove();p.append(img)}
      p.append(el('b','@'+auth.login),el('span','어느 저장소를 열까요?','setup-ask'));s.append(p);
    }else if(mode==='token'){
      s.append(el('p','저장된 개인 토큰으로 불러와요.','setup-who'));
    }
    s.hidden=!s.childNodes.length;
  }
  if(typeof renderHome==='function'&&$('setup')&&!$('setup').hidden)renderHome();
}

// 조회 한도 안내 (마지막으로 받은 GitHub 응답 기준)
function renderRate(){
  const mode=authMode(),r=currentRate();
  for(const b of document.querySelectorAll('[data-rate]'))fillRateBox(b,r);
  const box=$('rate');if(!box)return;box.replaceChildren();
  const low=r&&!r.stale&&r.limit&&r.remaining<=Math.max(5,Math.floor(r.limit*0.1));
  // 로그인 · 개인 토큰이면 남은 횟수는 프로필 메뉴에 있다. 여기서는 얼마 남지 않았을 때만 알린다
  if(mode!=='none'&&!low)return;
  const line=el('p',undefined,'rate-line');
  if(mode==='oauth')line.append(el('b','@'+auth.login));else if(mode==='token')line.append(el('b','개인 토큰'));
  if(r&&!r.stale){
    line.append(el('span','남은 GitHub 조회 '),el('b',fmt(r.remaining)+(r.limit?' / '+fmt(r.limit):'')+'회'));
    if(r.reset)line.append(el('span',timeKo(r.reset)+' 초기화 예정','muted'));
  }else line.append(el('span',r&&r.stale?'조회 한도가 초기화됐어요. 다음에 불러올 때 남은 횟수를 다시 보여줘요.':'남은 조회 횟수는 GitHub에서 불러오면 표시돼요.','muted'));
  box.append(line);
  if(low)
    box.append(el('p','조회 한도가 얼마 남지 않았어요. '+(r.reset?timeKo(r.reset)+'에 다시 채워져요.':''),'rate-warn'));
  if(mode==='none'){
    const p=el('p',undefined,'rate-note');
    p.append('같은 네트워크를 쓰면 조회 한도를 함께 써요. ');
    if(auth.available){p.append('GitHub로 로그인하면 개인별 조회 한도를 쓸 수 있어요. ');p.append(loginLink('GitHub로 로그인','rate-login'))}
    else p.append('고급 설정에서 개인 토큰을 넣으면 개인별 조회 한도를 써요.');
    if(getToken()){const b=el('button','저장된 개인 토큰 쓰기','rate-login');b.type='button';b.onclick=()=>useMode('token');p.append(' ',b)}
    box.append(p);
  }
}

function showAuthResult(code){
  const msg=AUTH_MESSAGES[code];if(!msg)return;
  const n=$('auth-notice');if(!n)return;
  n.textContent=msg;n.className='auth-notice'+(code==='ok'||code==='requested'?'':code==='cancelled'?' muted':' error');n.hidden=false;
  setTimeout(()=>{n.hidden=true},8000);
}
