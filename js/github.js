// GitHub에서 이슈 · PR · 브랜치 불러오기
'use strict';

// ---------- 진행 중 흔적: PR · 브랜치 ----------
const REF='(?:(?:[\\w.-]+/[\\w.-]+)?#\\d+|https://github\\.com/[\\w.-]+/[\\w.-]+/issues/\\d+)';
const CLOSE_RE=new RegExp('\\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\\s*:?\\s+('+REF+'(?:\\s*(?:,|and)\\s*'+REF+')*)','gi');
function prTargets(pr){
  const out=new Set();
  for(const m of ((pr.title||'')+'\n'+(pr.body||'')).matchAll(CLOSE_RE))
    for(const r of m[1].matchAll(/(?:([\w.-]+\/[\w.-]+))?#(\d+)|github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)/gi)){
      const other=r[1]||r[3];if(other&&other.toLowerCase()!==repo.toLowerCase())continue;out.add(+(r[2]||r[4]));
    }
  return [...out];
}
const branchIssue=name=>+(name.match(/(?:^|\/)(?:issue[-_]?|gh-)?(\d{1,6})(?:[-_]|$)/i)?.[1]||0);

// ---------- 조회 한도 (마지막 응답 헤더 기준) ----------
let rate=null,waitKind='',waitTimer=0;
function readRate(id){try{const r=JSON.parse(store.get(RATE+id)||'null');return r&&typeof r.remaining==='number'?r:null}catch{return null}}
function noteRate(h){
  const rem=h.get('x-ratelimit-remaining');if(rem===null||!/^\d+$/.test(rem))return;
  const lim=h.get('x-ratelimit-limit'),rst=h.get('x-ratelimit-reset');
  rate={id:identity(),remaining:+rem,limit:/^\d+$/.test(lim||'')?+lim:null,reset:/^\d+$/.test(rst||'')?+rst*1000:null,at:Date.now()};
  store.set(RATE+rate.id,JSON.stringify(rate));renderRate();
}
function currentRate(){
  const id=identity(),r=rate&&rate.id===id?rate:readRate(id);
  if(!r)return null;
  if(r.reset&&r.reset<=Date.now())return {...r,stale:true};
  return r;
}

// ---------- 시간 · 숫자 표시 (한국 시간) ----------
function timeKo(ms){
  const p=Object.fromEntries(new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'numeric',minute:'2-digit',hour12:true}).formatToParts(new Date(ms)).map(x=>[x.type,x.value]));
  const min=Number(p.minute);return (p.dayPeriod||'')+' '+p.hour+'시'+(min?' '+min+'분':'');
}
function waitKo(ms){const s=Math.max(1,Math.ceil(ms/1000));if(s<60)return s+'초';const m=Math.ceil(s/60);return m<60?m+'분':Math.floor(m/60)+'시간'+(m%60?' '+m%60+'분':'')}
const fmt=n=>Number(n).toLocaleString('ko-KR');

// ---------- 요청 ----------
// 로그인 사용자는 이 사이트의 서버를 거치고, 나머지는 브라우저가 GitHub에 바로 묻는다.
// 서버를 거치는 요청은 탭이 여러 개여도 한 번에 하나씩 보낸다 (토큰 갱신이 겹치지 않게).
// together: 로그인을 방금 확인한 뒤라 토큰 갱신이 겹칠 일이 없는 요청끼리는 함께 보낸다 (다른 탭의 갱신과는 여전히 겹치지 않는다)
function withLock(fn,together){return navigator.locks&&navigator.locks.request?navigator.locks.request('issue-map-github',{mode:together?'shared':'exclusive'},fn):fn()}
async function ghGet(kind,page,etag,together){
  const extra=etag?{'If-None-Match':etag}:{};
  if(authMode()==='oauth'){
    const [owner,name]=repo.split('/');
    const url='/api/github/'+kind+'?owner='+encodeURIComponent(owner)+'&repo='+encodeURIComponent(name)+'&page='+page;
    return withLock(async()=>{
      let r=await fetch(url,{headers:extra,credentials:'same-origin',cache:'no-store'});
      if(r.status===409)r=await fetch(url,{headers:{...extra,'X-Auth-Retry':'1'},credentials:'same-origin',cache:'no-store'});
      return r;
    },together);
  }
  if(kind==='latest')return fetch('https://api.github.com/repos/'+repo+'/issues?state=all&sort=updated&direction=desc&per_page=1',{headers:{...headers(),...extra},cache:'no-store'});
  const q=kind==='issues'?'state=all&per_page=100&page='+page:'per_page=100&page='+page;
  return fetch('https://api.github.com/repos/'+repo+'/'+kind+'?'+q,{headers:{...headers(),...extra},cache:'no-store'});
}

// ---------- 승인 안 된 PR ----------
// 열려 있고 초안이 아니며 승인이 없는 PR의 개수와 가장 최근에 올라온 시각. 검색 한도는 일반 조회 한도와 따로라 남은 횟수에는 넣지 않는다. 내 PR은 내가 승인할 수 없으니 로그인했으면 뺀다.
const prQuery=()=>'is:pr is:open draft:false -review:approved'+(authMode()==='none'?'':' -author:@me');
// 승인을 받은, 내가 올린 PR (이제 머지하면 되는 것). 로그인하지 않으면 누가 나인지 알 수 없어 세지 않는다
const myPrQuery=()=>'is:pr is:open draft:false review:approved author:@me';
const prKey=()=>PRCOUNT+identity()+':'+repo.toLowerCase();
let prInfo;
// 휴대폰에서 누르면 보여 줄 PR 목록 (최대 20개): n 번호 · t 제목 · by 올린 사람
const prList=nodes=>(Array.isArray(nodes)?nodes:[]).filter(x=>x&&Number.isInteger(x.number)).map(x=>({n:x.number,t:String(x.title||''),by:x.author&&x.author.login||x.user&&x.user.login||''}));
function readPrs(){try{const p=JSON.parse(store.get(prKey())||'null');return p&&Number.isInteger(p.count)?p:null}catch{return null}}
// 개인 토큰: 두 숫자를 한 번에 묻는다 (로그인했을 때는 서버가 같은 일을 한다)
async function bothPrs(){
  const s=x=>'repo:'+repo+' '+x,query='query($wait:String!,$mine:String!){wait:search(query:$wait,type:ISSUE,first:20){issueCount nodes{... on PullRequest{createdAt number title author{login}}}} mine:search(query:$mine,type:ISSUE,first:20){issueCount nodes{... on PullRequest{number title}}}}';
  try{
    const r=await fetch('https://api.github.com/graphql',{method:'POST',headers:headers(),cache:'no-store',body:JSON.stringify({query,variables:{wait:s(prQuery()+' sort:created-desc'),mine:s(myPrQuery())}})});
    const d=r.ok?(await r.json()).data:null,w=d&&d.wait,m=d&&d.mine;
    return w&&m&&Number.isInteger(w.issueCount)&&Number.isInteger(m.issueCount)?{count:w.issueCount,newest:w.nodes&&w.nodes[0]?w.nodes[0].createdAt:null,mine:m.issueCount,list:prList(w.nodes),mineList:prList(m.nodes)}:null;
  }catch{return null}
}
let prAsk=0;
async function loadPrs(){
  const key=prKey(),ask=++prAsk;let p=null;
  try{
    if(authMode()==='oauth'){const r=await ghGet('open-prs',1);if(r.ok)p=await r.json()}
    else if(authMode()==='token')p=await bothPrs();
    if(!p&&authMode()!=='oauth'){
      const r=await fetch('https://api.github.com/search/issues?q='+encodeURIComponent('repo:'+repo+' '+prQuery())+'&sort=created&order=desc&per_page=20',{headers:headers(),cache:'no-store'});
      if(r.ok){const d=await r.json();p={count:d.total_count,newest:d.items&&d.items[0]?d.items[0].created_at:null,list:prList(d.items)}}
    }
  }catch{}
  if(key!==prKey()||ask!==prAsk)return;  // 늦게 온 예전 답은 버린다
  // 확인하지 못했을 때 0개로 보이면 안 되므로 failed로 구분한다 (저장하지 않는다)
  prInfo=p&&Number.isInteger(p.count)?{count:p.count,newest:p.newest||null,mine:Number.isInteger(p.mine)?p.mine:null,list:p.list||null,mineList:p.mineList||null}:{failed:true};
  if(prInfo.failed)store.del(key);else store.set(key,JSON.stringify(prInfo));
  drawPrs();
}
const agoKo=t=>{const m=Math.floor((Date.now()-t)/60000);return m<1?'방금 전':m<60?m+'분 전':m<1440?Math.floor(m/60)+'시간 전':Math.floor(m/1440)+'일 전'};

class GhError extends Error{constructor(kind,message,until){super(message);this.kind=kind;this.until=until||0}}
async function toError(r){
  let body=null;try{body=await r.json()}catch{}
  const code=body&&typeof body.code==='string'?body.code:'',mode=authMode(),now=Date.now();
  const rem=r.headers.get('x-ratelimit-remaining'),ra=r.headers.get('retry-after'),rst=r.headers.get('x-ratelimit-reset');
  if(r.status===403||r.status===429){
    if(rem==='0')return new GhError('primary','',/^\d+$/.test(rst||'')?+rst*1000+1000:now+60000);
    if(ra!==null){const ms=/^\d+$/.test(ra)?+ra*1000:Math.max(0,Date.parse(ra)-now);return new GhError('secondary','',now+Math.max(1000,ms||60000))}
    // 헤더가 없으면 최소 1분을 쉬고, 거듭되면 대기를 늘린다.
    if(r.status===429||code==='secondary_rate_limited'||(mode!=='oauth'&&rem===null))return new GhError('secondary','',now+Math.min(15,2**Math.min(failures++,4))*60000);
    return new GhError('forbidden','이 저장소에 접근할 권한이 없어요.');
  }
  if(r.status===401){
    if(mode==='oauth')return new GhError('session','GitHub 로그인이 만료됐어요. 다시 로그인해 주세요.');
    return new GhError('token','개인 토큰이 올바르지 않거나 만료됐어요. 고급 설정에서 토큰을 다시 넣어 주세요.');
  }
  if(r.status===404)return new GhError('notfound',
    mode==='oauth'?'저장소를 찾지 못했어요. GitHub 로그인으로는 공개 저장소만 볼 수 있어요. 비공개 저장소라면 고급 설정에서 개인 토큰을 넣어 주세요.'
    :mode==='token'?'저장소가 없거나, 개인 토큰에 이 저장소를 읽을 권한이 없어요.'
    :'저장소를 찾지 못했어요. 이름을 확인하거나, 비공개 저장소라면 고급 설정에서 개인 토큰을 넣어 주세요.');
  if(r.status===410)return new GhError('gone','이 저장소는 이슈 기능이 꺼져 있어요.');
  if(body&&typeof body.message==='string'&&r.headers.get('content-type')?.includes('json')&&code)return new GhError('server',body.message);
  return new GhError('server','GitHub가 오류를 돌려줬어요 (HTTP '+r.status+').');
}

// ---------- 저장 (사람별 · 저장소별) ----------
const cacheKey=()=>CACHE+identity()+':'+repo.toLowerCase();
function readCache(){try{const c=JSON.parse(store.get(cacheKey())||'null');return c&&c.v===2&&Array.isArray(c.pages)?c:null}catch{return null}}
function assemble(pages,branches){
  const all=pages.flatMap(p=>p.items.map(i=>({...i})));
  const work=new Map(),add=(n,v)=>{if(!work.has(n))work.set(n,[]);work.get(n).push(v)};
  for(const p of pages)for(const pr of p.prs)for(const n of pr.t)add(n,{pr:pr.n,draft:pr.d});
  for(const b of branches)for(const name of b.names){const n=branchIssue(name);if(n)add(n,{br:name})}
  for(const i of all)if(i.state==='open'&&work.has(i.number))i.w=work.get(i.number);
  return all;
}

// ---------- 상태 문구 ----------
function setStatus(text,error){$('status').className='status'+(error?' error':'');$('status').textContent=text}
function showWait(){
  clearInterval(waitTimer);
  const tick=()=>{
    const left=retryAt-Date.now();
    if(left<=0){clearInterval(waitTimer);waitKind='';setStatus('다시 불러올 수 있어요. '+(authMode()==='none'?'「GitHub에서 업데이트」를 눌러 주세요.':'곧 자동으로 불러와요.')+(last?' 지금 보이는 건 '+last+'에 업데이트한 내용이에요.':''));renderRate();return}
    const tail=last?' 지금 보이는 건 '+last+'에 업데이트한 내용이에요.':'';
    if(waitKind==='primary')setStatus('GitHub 조회 한도를 다 썼어요. '+timeKo(retryAt)+'에 초기화돼요 (약 '+waitKo(left)+' 남음).'+tail,true);
    else setStatus('요청이 한꺼번에 몰려 GitHub가 잠시 조회를 막았어요. 약 '+waitKo(left)+' 뒤에 다시 불러올 수 있어요.'+tail,true);
  };
  tick();waitTimer=setInterval(tick,15000);
}

// ---------- 불러오기 ----------
// manual: true면 버튼을 누른 것, 'auto'면 자동 확인에서 바뀐 게 있어 조용히 다시 불러오는 것
async function refresh(manual){
  const auto=manual==='auto';
  if(loading){if(manual===true)$('refresh').classList.add('spin');return}
  if(!repo)return;
  const id=identity();
  retryAt=Math.max(Number(store.get(RETRY+id))||0,0);waitKind=store.get(RETRY+id+':kind')||'secondary';
  if(Date.now()<retryAt){if(!auto)showWait();return}
  if(manual===true&&Date.now()-lastFetchAt<30000){
    setStatus('방금 불러왔어요. '+waitKo(30000-(Date.now()-lastFetchAt))+' 뒤에 다시 불러올 수 있어요.');return;
  }
  loading=true;if(!auto){$('refresh').disabled=true;$('refresh').classList.add('spin');$('refresh').querySelector('span').textContent='GitHub 업데이트 중…';setStatus(repo+'의 이슈와 담당자를 불러오고 있어요.')}
  try{
    // 불러오는 사이에 바뀐 것도 다음 확인에서 잡히도록, 먼저 지금 상태의 ETag를 받아 둔다
    let probe='';if(autoOn())try{const r=await ghGet('latest',1);if(r.ok)probe=r.headers.get('etag')||''}catch{}
    const prev=readCache(),pages=[],branches=[];let page=1,cut=false;
    // 요청은 한 번에 하나씩 나간다. 저장해 둔 노선도가 이미 보이면 PR 개수를 먼저 묻고, 처음이라 빈 화면이면 이슈부터 불러온다
    let prAsked=!!prev;if(prAsked)loadPrs();
    // 첫 묶음(100개)은 혼자 보내 로그인을 확인하고, 나머지는 세 묶음씩 함께 받는다.
    // 최신순이라 첫 묶음의 가장 큰 번호로 많아야 몇 묶음인지 알 수 있다. 로그인하지 않으면 한도가 적어 한 묶음씩만 받는다
    let got=0,most=1;const step=authMode()==='none'?1:3;
    const load=async(n,together)=>{
      const old=prev&&prev.pages[n-1],r=await ghGet('issues',n,old&&old.etag,together);noteRate(r.headers);
      let p;
      if(r.status===304&&old)p=old;
      else if(r.ok){
        const x=await r.json();if(!Array.isArray(x))throw new GhError('server','GitHub 응답을 읽지 못했어요.');
        p={etag:r.headers.get('etag')||'',count:x.length,top:x.reduce((m,i)=>Math.max(m,i.number||0),0),items:x.filter(i=>!i.pull_request).map(slim),
          prs:x.filter(i=>i.pull_request&&i.state==='open').map(pr=>({n:pr.number,d:!!pr.draft,t:prTargets(pr)}))};
      }else throw await toError(r);
      got+=p.items.length;if(firstLoad&&p.count===100)rideTo(0,'이슈를 불러오는 중이에요 · '+got+'개');
      return p;
    };
    pages.push(await load(1));most=Math.ceil((pages[0].top||0)/100);
    while(pages[pages.length-1].count>=100){
      if(page>=MAX_PAGES){cut=true;break}
      const size=Math.max(1,Math.min(step,most-page,MAX_PAGES-page));
      for(const p of await Promise.all(Array.from({length:size},(_,k)=>load(page+1+k,size>1)))){
        if(pages[pages.length-1].count<100)break;  // 앞 묶음에서 이미 끝났다
        pages.push(p);
      }
      page+=size;
    }
    if(firstLoad)rideTo(1,'누가 작업 중인지 확인하고 있어요');
    // 브랜치는 진행 중 표시에만 쓰므로, 실패해도 이슈는 그대로 보여 준다.
    try{
      for(let p=1;p<=3;p++){
        const old=prev&&prev.branches&&prev.branches[p-1];
        const r=await ghGet('branches',p,old&&old.etag);noteRate(r.headers);
        if(r.status===304&&old){branches.push(old);if(old.count<100)break;continue}
        if(!r.ok)break;
        const x=await r.json();if(!Array.isArray(x))break;
        branches.push({etag:r.headers.get('etag')||'',count:x.length,names:x.map(b=>b&&b.name).filter(n=>typeof n==='string')});
        if(x.length<100)break;
      }
    }catch{}
    const same=auto&&prev&&dataOf(prev.pages,prev.branches||[])===dataOf(pages,branches);
    failures=0;autoFails=0;checkedAt=Date.now();prAgain=true;capped=cut;list=assemble(pages,branches);last=whenKo(Date.now());lastFetchAt=Date.now();
    store.set(cacheKey(),JSON.stringify({v:2,at:Date.now(),last,capped,pages,branches,probe}));
    store.del(OLD_CACHE+repo.toLowerCase());store.del(RETRY+id);store.del(RETRY+id+':kind');
    addRecent(repo);keepTab();
    // 받은 내용은 위에서 이미 저장했다. 지하철 화면이 남은 시간 동안 PR 개수를 미리 물어 둔다
    if(firstLoad){rideTo(2,'노선도를 그리고 있어요');prAsked=true;loadPrs();await rideOut();firstLoad=false}
    if(!same)render();
    setStatus(loadedText());
    if(!prAsked)loadPrs();
  }catch(e){
    if(e instanceof GhError&&(e.kind==='primary'||e.kind==='secondary')){
      retryAt=e.until;waitKind=e.kind;store.set(RETRY+id,String(retryAt));store.set(RETRY+id+':kind',e.kind);showWait();
    }else if(auto&&!(e instanceof GhError&&e.kind==='session')){autoFails++}
    else{
      if(e instanceof GhError&&e.kind==='session'){auth.loggedIn=false;auth.expired=true;store.set(AUTHPREF,'none');renderAuth()}
      setStatus('불러오지 못했어요. '+(e instanceof GhError?e.message:e instanceof TypeError?'인터넷 연결을 확인해 주세요.':'잠시 뒤 다시 시도해 주세요.')+(last?' 지금 보이는 건 '+last+'에 업데이트한 내용이에요.':''),true);
    }
  }finally{loading=false;$('refresh').disabled=false;$('refresh').classList.remove('spin');$('refresh').querySelector('span').textContent='GitHub에서 업데이트';renderRate()}
}

// ---------- 1분마다 자동 확인 ----------
// 노선도를 보고 있는 동안 「바뀐 게 있는지」만 묻고(ETag · 304), 바뀌었을 때만 새로 불러온다.
// 로그인하지 않으면 하지 않는다: 한도가 공인 IP마다 시간당 60번이고, 그때는 304도 한도를 쓴다.
const AUTO_MS=60000;
let checkedAt=0,checking=false,autoFails=0,prAgain=false;
const autoOn=()=>authMode()!=='none'&&!!repo&&repo!=='example/issuro'&&!$('dash').hidden;
const dataOf=(pages,branches)=>JSON.stringify([pages.map(p=>[p.items,p.prs]),branches.map(b=>b.names)]);
// 언제 업데이트했는지와 자동으로 불러오는지만 짧게. 오늘이면 시각만, 아니면 날짜도 (한국 시간)
function whenKo(t){
  const day=x=>new Date(x).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric'}),time=new Date(t).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'numeric',minute:'2-digit'});
  return day(t)===day(Date.now())?time:day(t)+' '+time;
}
const loadedText=()=>last+'에 업데이트했어요.'+(autoOn()?' 1분마다 자동으로 불러와요.':'')+(capped?' 이슈가 많아 최근 '+MAX_PAGES*100+'개만 보여요.':'');
async function autoCheck(){
  // 이어서 실패하면 2분 · 4분 · 8분 · 최대 10분으로 간격을 늘린다
  const gap=autoFails?Math.min(10,2**autoFails)*60000-5000:AUTO_MS/2;
  if(!autoOn()||document.hidden||loading||checking||Date.now()-checkedAt<gap)return;
  if(Date.now()<(Number(store.get(RETRY+identity()))||0))return;
  const c=readCache(),key=cacheKey();if(!c){checkedAt=Date.now();return refresh('auto')}
  checking=true;checkedAt=Date.now();let changed=false;
  try{
    // 승인한 직후에는 GitHub 검색에 늦게 반영될 수 있어, 새로 불러온 다음 확인 때 PR 개수를 한 번 더 본다
    // 예전에 저장한 값에는 승인된 내 PR이나 목록이 없으니 한 번 더 본다
    if(prAgain||prInfo&&!prInfo.failed&&(prInfo.mine===undefined||prInfo.list===undefined)){prAgain=false;loadPrs()}
    const asks=[['latest',1,c.probe],...(c.branches||[]).map((b,n)=>['branches',n+1,b.etag])];
    for(const [kind,page,etag] of asks){
      const r=await ghGet(kind,page,etag);noteRate(r.headers);
      if(r.status===304)continue;
      if(r.status>=500)throw new Error('server');
      changed=true;break;  // 바뀌었거나, 로그인 만료 · 한도 초과처럼 refresh가 처리할 응답
    }
    if(!changed)autoFails=0;
  }catch{autoFails++;return}finally{checking=false}
  if(loading||key!==cacheKey())return;
  if(changed){await refresh('auto');return}
  last=whenKo(Date.now());
  // 매분 바뀌는 시각을 화면 낭독기가 읽지 않게 잠시 끈다
  const st=$('status');st.setAttribute('aria-live','off');setStatus(loadedText());setTimeout(()=>st.removeAttribute('aria-live'),1000);
}
setInterval(autoCheck,AUTO_MS);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)autoCheck()});
