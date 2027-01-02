// 시작 화면, 버튼, 처음 실행
'use strict';

// ---------- 시작 화면 ----------
function showSetup(){
  $('setup').hidden=false;$('dash').hidden=true;document.title='IssuRO — GitHub 이슈 노선도';
  $('repo-input').value=parseRepo(routeQuery().get('repo')||'')||'';
  $('token-saved').hidden=!getToken();
  renderHome();
}
$('setup-form').onsubmit=e=>{
  e.preventDefault();
  const r=parseRepo($('repo-input').value);
  if(!r){$('setup-error').textContent='저장소 주소를 확인해 주세요. owner/repo 형식(예: facebook/react)이나 GitHub 주소로 넣으면 돼요.';$('repo-input').focus();return}
  const t=$('token-input').value.trim();
  if(t){dropCaches('token');if($('remember').checked){store.set(TOKEN,t);session.del(TOKEN)}else{session.set(TOKEN,t);store.del(TOKEN)}store.set(AUTHPREF,'token')}
  goRepo(r,e.submitter||$('setup-form').querySelector('.go-btn'));
};
$('token-clear').onclick=clearToken;
$('share').onclick=async()=>{
  // 받는 사람은 마감일을 모르니 복사하는 링크에는 함께 넣는다
  const u=new URL(repo&&repo!=='example/issuro'?repoUrl(repo,typeof dueSaved==='string'?'':due):location.href,location.href);
  try{await navigator.clipboard.writeText(u.href);$('share').querySelector('.share-t').textContent='링크를 복사했어요'}catch{prompt('이 링크를 복사해서 공유하세요',u.href)}
  setTimeout(()=>$('share').querySelector('.share-t').textContent='링크 복사',2000);
};
const guide=$('guide');
for(const b of document.querySelectorAll('[data-guide]'))b.onclick=()=>{if(guide.showModal)guide.showModal();else guide.setAttribute('open','')};
$('guide-close').onclick=()=>guide.close?guide.close():guide.removeAttribute('open');
guide.addEventListener('click',e=>{if(e.target===guide)guide.close()});
// 탭 두 개(AI로 · 직접)와 프롬프트 내용 펼치기
const guideTabs=[...guide.querySelectorAll('[role=tab]')];
const openGuideTab=t=>{for(const x of guideTabs){const on=x===t;x.setAttribute('aria-selected',String(on));x.tabIndex=on?0:-1;$(x.getAttribute('aria-controls')).classList.toggle('is-off',!on)}};
for(const t of guideTabs){t.onclick=()=>openGuideTab(t);t.onkeydown=e=>{if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;const o=guideTabs.find(x=>x!==t);openGuideTab(o);o.focus()}}
function peek(on){$('guide-prompt').hidden=!on;$('guide-peek').setAttribute('aria-expanded',String(on));$('guide-peek').textContent=on?'내용 접기':'내용 보기'}
$('guide-peek').onclick=()=>peek($('guide-prompt').hidden);
for(const b of document.querySelectorAll('[data-copy]'))b.onclick=async()=>{
  const t=$(b.dataset.copy).textContent,was=b.dataset.was??=b.textContent;
  try{await navigator.clipboard.writeText(t);b.textContent='복사했어요'}catch{peek(true);const r=document.createRange();r.selectNodeContents($(b.dataset.copy));getSelection().removeAllRanges();getSelection().addRange(r);b.textContent='선택했어요'}
  setTimeout(()=>b.textContent=was,1800);
};
// 주소 정리: 저장소만 짧게. 마감일은 이 브라우저에 기억해 두므로, 기억하지 못했을 때만 주소에 남긴다
function tidyUrl(){
  const kept=auth.available&&store.get(DUEKEY+repo.toLowerCase())===due;
  history.replaceState(null,'',repoUrl(repo,kept?'':due)+location.hash);
}
// 다시 불러오지 않고 표시와 주소만 바꾼다
function applyDue(v){
  due=v;saveDue(true);
  if(repo!=='example/issuro')tidyUrl();updateDeadline();
}
function showDuePop(open){$('due-pop').hidden=!open;$('due-btn').setAttribute('aria-expanded',String(open))}
function dueMsg(text,error){const m=$('due-msg');m.textContent=text||'';m.hidden=!text;m.classList.toggle('error',!!error)}

// ---------- 사이트에 저장한 마감일 (서버에 저장소를 연결했을 때만) ----------
// dueSaved: 저장된 값('' = 마감일 없음으로 저장). null = 저장한 적 없음, undefined = 아직 모름
let dueSaved,dueTurn=0;
const dueShared=()=>!!auth.dueStore&&repo!=='example/issuro';
function askDue(body){
  const [owner,name]=repo.split('/'),url='/api/due?owner='+encodeURIComponent(owner)+'&repo='+encodeURIComponent(name);
  const send=extra=>fetch(url,{credentials:'same-origin',cache:'no-store',headers:{...(body?{'Content-Type':'application/json'}:{}),...extra},...(body?{method:'POST',body:JSON.stringify(body)}:{}),...(window.AbortSignal&&AbortSignal.timeout?{signal:AbortSignal.timeout(15000)}:{})});
  return withLock(async()=>{
    let r=await send({});if(r.status===409)r=await send({'X-Auth-Retry':'1'});
    return {ok:r.ok,...await r.json()};
  });
}
// 저장된 날짜가 있으면 링크나 이 브라우저에 남은 옛날 날짜보다 먼저다
async function loadDue(){
  if(!dueShared())return;
  const turn=dueTurn;let r;try{r=await askDue()}catch{return}
  if(turn!==dueTurn||!r.ok)return;
  dueSaved=typeof r.due==='string'?r.due:null;
  if(dueSaved!==null)applyDue(dueSaved);
}
// 마감일 고치기
let dueBusy=false;
async function setDue(v){
  v=/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v:'';
  if(!dueShared()){applyDue(v);showDuePop(false);return}
  if(dueBusy)return;
  let code='login_required';
  if(authMode()==='oauth'){
    dueBusy=true;$('due-save').disabled=$('due-clear').disabled=true;dueMsg('저장하는 중이에요…');
    try{const r=await askDue({due:v});code=r.ok?'':r.code||'error'}catch{code='error'}
    dueBusy=false;$('due-save').disabled=$('due-clear').disabled=false;
  }
  if(!code){dueTurn++;dueSaved=v;applyDue(v);showDuePop(false);return}
  const why={login_required:'GitHub로 로그인해야 모두에게 보이게 저장할 수 있어요.',session_expired:'GitHub 로그인이 만료됐어요. 다시 로그인해 주세요.',no_permission:'이 저장소에 쓰기 권한이 있는 사람만 모두에게 보이게 저장할 수 있어요.'}[code];
  // 아직 아무도 저장하지 않은 저장소에서는 예전처럼 이 브라우저에만이라도 남긴다
  if(why&&dueSaved===null){applyDue(v);dueMsg(why+' 지금은 이 브라우저에만 저장했어요.')}
  else dueMsg(why?why+' 마감일은 바뀌지 않았어요.':'저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.',true);
  showDuePop(true);
}
$('due-btn').onclick=e=>{e.stopPropagation();const p=$('due-pop'),open=p.hidden;closeMenus();p.hidden=!open;$('due-btn').setAttribute('aria-expanded',String(open));if(open){dueMsg(dueShared()&&authMode()==='oauth'?'저장하면 이 노선도를 보는 모두에게 보여요.':'');$('due-edit').value=due;$('due-edit').focus()}};
$('due-pop').onclick=e=>e.stopPropagation();
$('due-save').onclick=()=>setDue($('due-edit').value);
$('due-clear').onclick=()=>setDue('');
$('due-edit').onkeydown=e=>{if(e.key==='Enter')setDue($('due-edit').value)};
document.addEventListener('click',()=>{if(!$('due-pop').hidden){$('due-pop').hidden=true;$('due-btn').setAttribute('aria-expanded','false')}});
$('pick').onchange=event=>selectIssue(Number(event.target.value),false);
$('refresh').onclick=()=>refresh(true);

// 마감일은 저장소마다 이 브라우저에 기억해 둔다 (다음에 같은 저장소를 열면 그대로)
// own: 직접 정했거나 사이트에 저장된 날짜. 나중에 옛날 링크를 열어도 링크의 날짜로 덮어쓰지 않는다
const DUEKEY='issue-map:due:',DUEOWN='issue-map:due-own:';
function saveDue(own){
  if(!repo||repo==='example/issuro')return;const k=repo.toLowerCase();
  if(due)store.set(DUEKEY+k,due);else store.del(DUEKEY+k);
  if(due&&own)store.set(DUEOWN+k,'1');else store.del(DUEOWN+k);
}
// ---------- 시작 ----------
(async function boot(){
  const q=new URLSearchParams(location.search);
  // 로그인에서 돌아왔으면 결과만 읽고 주소에서는 지운다 (저장소 · 마감일은 그대로 둔다).
  // GitHub App 설치 · 설정을 마치고 돌아오면(Setup URL) 저장소 목록을 새로 받는다
  let justInstalled=false;
  if(q.has('installation_id')||q.has('setup_action')){
    justInstalled=true;
    // 방금 설치한 곳의 저장소를 로그인 뒤 바로 고르기 위해 이 탭에 잠시 기억해 둔다
    // 조직 멤버가 설치를 '요청'만 하고 돌아오면 installation_id 없이 setup_action=request로 온다
    const iid=q.get('installation_id')||'';session.set(JUSTINSTALLED,q.get('setup_action')==='request'?'request':/^\d{1,12}$/.test(iid)?iid:'any');
    q.delete('installation_id');q.delete('setup_action');q.delete('code');q.delete('state');
    history.replaceState(null,'',location.pathname+(q.toString()?'?'+q:''));
    try{for(const k of Object.keys(sessionStorage))if(k.startsWith('issue-map:installs:'))sessionStorage.removeItem(k)}catch{}
  }
  const authResult=q.get('auth');
  if(authResult!==null){q.delete('auth');history.replaceState(null,'',location.pathname+(q.toString()?'?'+q:''))}
  repo=parseRepo(routeQuery().get('repo')||'');due=/^\d{4}-\d{2}-\d{2}$/.test(q.get('due')||'')?q.get('due'):'';
  await initAuth(authResult!==null||justInstalled);
  // 설치하고 돌아왔는데 로그인 전이면 바로 GitHub 로그인으로 이어 준다 (설치만으로는 로그인되지 않는다)
  if(justInstalled&&auth.available&&auth.mode==='app'&&!auth.loggedIn&&!repo){location.replace(loginHref());return}
  if((authResult==='ok'||justInstalled)&&auth.loggedIn)store.set(AUTHPREF,'oauth');
  let notice=authResult==='ok'&&!auth.loggedIn?'error':authResult;
  if(auth.expired&&store.get(AUTHPREF)==='oauth'){store.set(AUTHPREF,'none');notice='session'}
  renderAuth();showAuthResult(notice);
  if(q.has('example')||window.ISSURO_EXAMPLE){showExample();return}
  if(!repo||q.has('change')){showSetup();return}
  $('setup').hidden=true;$('dash').hidden=false;
  const name=repo.split('/')[1];document.title=name+' 노선도 | IssuRO';$('title').textContent=name+' 노선도';
  const a=$('repo-link');a.href='https://github.com/'+repo;a.replaceChildren(el('span',repo.replace('/',' / '),'crumb-repo'),el('span','저장소 바로가기','crumb-go'));a.title='GitHub에서 저장소 열기 (새 창)';
  const kept=store.get(DUEKEY+repo.toLowerCase())||'';
  if(/^\d{4}-\d{2}-\d{2}$/.test(kept)&&(!due||store.get(DUEOWN+repo.toLowerCase())))due=kept;
  else if(due)saveDue();
  tidyUrl();loadDue();
  updateDeadline();renderRate();
  const cached=readCache();
  if(cached)keepTab();drawTabs();syncPush();
  if(cached){
    list=assemble(cached.pages,cached.branches||[]);last=cached.at?whenKo(cached.at):cached.last||'';capped=!!cached.capped;render();
    setStatus(loadedText());
    if(!(Date.now()-cached.at<30*60000))refresh();else{autoCheck();if(!prInfo)loadPrs()}
  }else{
    firstLoad=true;render();
    // 불러오지 못했으면 기다리는 화면을 끝내고 안내 문구를 보여 준다
    await refresh();if(firstLoad){firstLoad=false;render()}
  }
  howto.first();
})();
