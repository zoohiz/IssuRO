// 노선도 위 요약 카드 3개 + 노선도 아래 탭 3개 (담당자 노선 순서 · 이슈 전체 보기 · 고쳐야 할 이슈)
'use strict';
const TABS=[['person','담당자 노선 순서'],['chain','이슈 전체 보기'],['check-sec','고쳐야 할 이슈']];
let layoutTab='person';
function showTab(id,scroll){
  layoutTab=id;
  for(const [sid] of TABS){const sec=$(sid);if(sec)sec.classList.toggle('lay-off',sid!==id)}
  for(const b of document.querySelectorAll('.lay-tab'))b.setAttribute('aria-selected',String(b.dataset.id===id));
  if(scroll)$('lay-nav').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
}
function drawBrief(){
  const box=$('lay-brief');if(!box)return;box.replaceChildren();
  const N=5;
  // 접었을 때는 카드마다 첫 줄 하나만 보이고(CSS), 「전체 보기」를 누르면 5개까지 펼친다
  const card=(title,sub,body)=>{const c=el('div',undefined,'brief-card');c.append(el('h3',title),el('p',sub,'brief-sub'),body);box.append(c)};
  const nick=k=>k==='?'?'미배정':'@'+k;
  // 1) 가장 많이 기다리는 이슈: 담당자 사진 · 닉네임 + 이슈 번호 · 제목
  const ul=el('ol',undefined,'brief-list rank-list');
  for(const {i,n} of lastRanking.slice(0,N)){
    const k=owner(i),li=paint(el('li',undefined,'go'),k);
    li.append(badge(k,true),el('span',nick(k),'b-who'),el('span',code(i)+' '+bare(i),'b-title'),el('b',n+'개 대기'));
    li.title=i.title;li.onclick=()=>selectIssue(i.number);ul.append(li);
  }
  if(!ul.childNodes.length)ul.append(el('li','다른 이슈를 막고 있는 이슈가 없어요','b-empty'));
  card('가장 많이 기다리는 이슈','이 이슈를 끝내면 많은 이슈가 풀려요',ul);
  // 3) 누가 먼저 끝내야 하나: 먼저 끝내야 하는 사람 → 그 사람을 기다리는 사람들
  const by=new Map();
  for(const r of lastWaitRows){const g=by.get(r.to)||{to:r.to,waiters:new Map(),mine:new Set(),count:0};g.waiters.set(r.from,(g.waiters.get(r.from)||0)+r.items.length);r.items.forEach(([,dep])=>g.mine.add(dep.number));g.count+=r.items.length;by.set(r.to,g)}
  const rows=[...by.values()].sort((a,b)=>b.count-a.count).slice(0,N);
  const wl=el('ul',undefined,'brief-list first-list');
  for(const g of rows){
    const li=paint(el('li',undefined,'go'),g.to);
    const lead=el('span',undefined,'f-lead');lead.append(badge(g.to,true),el('span',nick(g.to),'b-who strong'),el('span','먼저','f-tag'));
    const arrow=el('span','','f-arrow');arrow.setAttribute('aria-hidden','true');
    const ws=el('span',undefined,'f-wait');for(const k of [...g.waiters.keys()].slice(0,3))ws.append(paint(badge(k,true),k));
    if(g.waiters.size>3)ws.append(el('span','+'+(g.waiters.size-3),'f-more'));
    li.append(lead,arrow,ws,el('b',g.count+'개 대기'));
    li.title=nick(g.to)+'의 '+[...g.mine].map(n=>'#'+n).join(', ')+'이(가) 끝나야 '+[...g.waiters.keys()].map(nick).join(', ')+'이(가) 시작할 수 있어요';
    li.setAttribute('aria-label',li.title);
    li.onclick=()=>selectPerson(g.to);wl.append(li);
  }
  if(!wl.childNodes.length)wl.append(el('li','다른 사람을 기다리는 이슈가 없어요','b-empty'));
  card('누가 먼저 끝내야 하나','왼쪽 사람이 끝내야 오른쪽 사람들이 시작할 수 있어요',wl);
  // 2) 고쳐야 할 이슈: 번호 오류 · 서로 기다림 · 담당자 없음 · 선행보다 먼저 시작
  const b=document.querySelector('#check .check-txt b'),sm=document.querySelector('#check .check-sum'),cn=((b&&b.textContent)||'').match(/(\d+)개/);
  const chk=el('button',undefined,'brief-check');chk.type='button';chk.onclick=()=>showTab('check-sec',true);
  chk.append(el('b',cn?cn[1]+'개':'없음'),el('span',cn?'확인이 필요해요':'모두 잘 적혀 있어요','bc-one'),el('span',cn&&sm?sm.textContent:'모두 잘 적혀 있어요','bc-sum'),el('span','자세히 보기 →','bc-go'));
  card('고쳐야 할 이슈','선행 번호가 틀렸거나 담당자가 없으면 노선도가 잘못 그려져요',chk);
  const more=$('brief-more');if(more)more.hidden=lastRanking.length<2&&rows.length<2;
}
// 「지금 확인할 것」 옆: 승인해야 할 PR · 승인된 내 PR. 칸은 처음부터 그려 두고, 값이 오면 숫자 · 상태 점 · 시각만 바꾼다
let prFor='',prOpen='';
function buildPrs(box){
  const pill=(id,mark,name,query,tip)=>{
    const a=el('a',undefined,'pr-pill'+(mark?' is-ok':''));a.href='https://github.com/'+repo+'/pulls?q='+encodeURIComponent(query);a.target='_blank';a.rel='noopener';
    const dot=el('i',mark),go=el('span','›','pr-go');dot.setAttribute('aria-hidden','true');go.setAttribute('aria-hidden','true');
    a.append(dot,el('span',name),el('b'),go);a.dataset.all=a.href;a.onclick=e=>togglePrs(e,mark?'mineList':'list');
    // 브라우저 기본 말풍선(title) 대신 노선도 말풍선과 같은 모양으로. 마우스를 올리거나 키보드로 고르면 보인다(CSS)
    const wrap=el('span',undefined,'pr-wrap'),t=el('span',undefined,'pr-tip');t.id='pr-tip-'+id;t.setAttribute('role','tooltip');a.setAttribute('aria-describedby',t.id);
    t.append(el('b',tip[0]),...tip.slice(1).map(x=>el('span',x)));wrap.append(a,t);box.append(wrap);
  };
  box.replaceChildren();prOpen='';
  // 로그인하지 않으면 내 PR을 가려낼 수 없으니 「승인해야 할」이라고 하지 않는다
  pill('wait','',authMode()==='none'?'승인 안 된 PR':'승인해야 할 PR',prQuery(),['아직 승인이 없는 PR이에요',authMode()==='none'?'누가 올렸든 모두 세요.':'내가 올린 PR은 빼고 세요.','누르면 GitHub에서 볼 수 있어요.']);
  box.append(el('span',undefined,'pr-ago'));
  if(authMode()==='none')return;  // 로그인하지 않으면 누가 나인지 알 수 없다
  const sep=el('span',undefined,'pr-sep');sep.setAttribute('aria-hidden','true');box.append(sep);
  pill('mine','✓','승인된 내 PR',myPrQuery(),['이제 머지하면 되는 내 PR이에요','머지하거나 닫으면 줄어들어요.','누르면 GitHub에서 볼 수 있어요.']);
}
function drawPrs(){
  const box=$('lay-pr');if(!box||!repo||repo==='example/issuro')return;  // 예시 노선도에는 없다
  if(prInfo===undefined)prInfo=readPrs();
  const now=identity()+' '+repo;if(prFor!==now){prFor=now;buildPrs(box)}
  const put=(a,n)=>{
    if(!a)return;const b=a.querySelector('b'),wait=!prInfo,text=wait?'확인 중':Number.isInteger(n)?n+'개':'확인 못 함';
    if(b.textContent!==text)b.textContent=text;
    b.classList.toggle('is-wait',wait);a.classList.toggle('is-zero',!n);
  };
  put(box.querySelector('.pr-pill:not(.is-ok)'),prInfo&&prInfo.count);
  put(box.querySelector('.pr-pill.is-ok'),prInfo&&prInfo.mine);
  const w=box.querySelector('.pr-pill:not(.is-ok)'),m=box.querySelector('.pr-pill.is-ok');aimPr(w,prInfo&&prInfo.list,prInfo&&prInfo.count);aimPr(m,prInfo&&prInfo.mineList,prInfo&&prInfo.mine);drawPrList();
  drawPrsAgo();
}
// 휴대폰: GitHub는 조건이 붙은 PR 목록 주소를 앱에서 열지 않는다(웹으로만 간다). PR 하나의 주소는 GitHub 앱이 있으면 앱으로 열린다.
// 그래서 한 개면 바로 그 PR로, 여러 개면 여기서 목록을 펼쳐 고르게 한다
const onPhone=()=>matchMedia('(hover:none) and (pointer:coarse)').matches;
const pullUrl=n=>'https://github.com/'+repo+'/pull/'+n;
function aimPr(a,l,n){if(!a)return;const one=onPhone()&&n===1&&l&&l.length===1;a.href=one?pullUrl(l[0].n):a.dataset.all}
function togglePrs(e,key){
  const l=prInfo&&prInfo[key],n=prInfo&&(key==='list'?prInfo.count:prInfo.mine);
  if(!onPhone()||!l||!l.length||n<2)return;  // 한 개거나 목록을 모르면 링크 그대로
  e.preventDefault();e.stopPropagation();prOpen=prOpen===key?'':key;drawPrList();
}
function drawPrList(){
  const box=$('lay-pr');if(!box)return;const old=box.querySelector('.pr-list'),l=prOpen&&prInfo&&prInfo[prOpen];if(old)old.remove();
  const n=prInfo&&(prOpen==='list'?prInfo.count:prInfo.mine);if(!l||!l.length||n<2)prOpen='';
  for(const a of box.querySelectorAll('.pr-pill')){const k=a.classList.contains('is-ok')?'mineList':'list',m=prInfo&&(k==='list'?prInfo.count:prInfo.mine);if(onPhone()&&prInfo&&prInfo[k]&&prInfo[k].length&&m>1)a.setAttribute('aria-expanded',String(prOpen===k));else a.removeAttribute('aria-expanded')}
  if(!prOpen)return;
  const ul=el('ul',undefined,'pr-list');
  const row=(href,...x)=>{const li=el('li'),a=el('a');a.href=href;a.target='_blank';a.rel='noopener';a.append(...x);li.append(a);ul.append(li)};
  for(const p of l)row(pullUrl(p.n),el('b','#'+p.n),el('span',p.t,'pr-t'),...(p.by?[el('span','@'+p.by,'pr-by')]:[]));
  if(n>l.length)row(box.querySelector(prOpen==='list'?'.pr-pill:not(.is-ok)':'.pr-pill.is-ok').dataset.all,el('span','GitHub에서 '+n+'개 모두 보기','pr-all'));
  box.insertBefore(ul,prOpen==='list'?box.querySelector('.pr-sep'):null);  // 누른 버튼 바로 아래에 펼친다
}
document.addEventListener('click',e=>{if(prOpen&&!e.target.closest('.pr-list')){prOpen='';drawPrList()}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&prOpen){prOpen='';drawPrList()}});
setInterval(()=>{if(!document.hidden&&prInfo)drawPrsAgo()},30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&prInfo)drawPrsAgo()});
function drawPrsAgo(){const s=document.querySelector('#lay-pr .pr-ago'),t=Date.parse(prInfo&&prInfo.newest||'');if(s){s.textContent=t?'가장 최근 '+agoKo(t):'';s.hidden=!t}}
// 스크롤할 때 고정: 탭은 늘, 담당자 버튼은 넓은 화면에서만(CSS). 버튼이 많아 두 줄을 넘으면 화면을 너무 가려서 고정하지 않는다
const pinned=()=>{const sec=$(layoutTab);return !!sec&&rectOf(sec).top<$('lay-nav').offsetHeight-1};
function setupPin(nav){
  const tabs=$('tabs'),main=nav.parentElement;
  const fit=()=>{
    main.style.setProperty('--nav-h',nav.offsetHeight+'px');main.style.setProperty('--tabs-h',tabs.offsetHeight+'px');
    const b=tabs.querySelector('.tab');if(b)tabs.classList.toggle('is-many',tabs.scrollHeight>b.offsetHeight*2+40);
  };
  if('ResizeObserver' in window){const ro=new ResizeObserver(fit);ro.observe(nav);ro.observe(tabs)}
  fit();
}
// 저장소를 처음 불러오는 동안: 아직 보여 줄 게 없으니 지하철이 달리는 장면 하나만 크게 보여 준다.
// 아래 정거장(이슈 → 브랜치 → 노선도)은 실제로 어디까지 불러왔는지를 따라간다
const RIDE=['이슈','브랜치','노선도'];
// 너무 빨리 끝나면 장면이 번쩍하고 지나가니 적어도 4초는 보여 준다. 움직임 줄이기를 켠 기기에서는 기다리지 않는다
const RIDE_MIN=4000;let rideAt=0;
function rideOut(){
  const left=matchMedia('(prefers-reduced-motion: reduce)').matches?0:rideAt+RIDE_MIN-performance.now();
  return new Promise(ok=>{const rideDone=()=>ok();left>0?setTimeout(rideDone,left):ok()});
}
function drawFirst(){
  const dash=$('dash'),old=$('ride');dash.classList.toggle('is-first',firstLoad);dash.querySelector('main').setAttribute('aria-busy',String(firstLoad));
  if(!firstLoad){if(old)old.remove();return}
  if(old)return;
  const box=el('div',undefined,'ride');box.id='ride';
  const text=el('p','이슈를 불러오는 중이에요','ride-text');text.id='ride-text';text.setAttribute('role','status');
  const ol=el('ol',undefined,'ride-steps');for(const n of RIDE)ol.append(el('li',n));
  box.append(rideScene(),text,el('p',repo+' 노선도를 준비하고 있어요','ride-sub'),ol);
  $('tot-card').before(box);rideAt=performance.now();rideTo(0);
}
function rideTo(step,text){
  const box=$('ride');if(!box)return;
  [...box.querySelectorAll('.ride-steps li')].forEach((li,n)=>{li.className=n<step?'done':n===step?'now':''});
  if(text)$('ride-text').textContent=text;
}
function rideScene(){
  const s=svgEl('svg',{viewBox:'0 0 900 230',class:'ride-svg','aria-hidden':'true'}),W=900;
  const rect=(p,x,y,w,h,rx,fill,cls)=>svgEl('rect',{x,y,width:w,height:h,rx,...(fill?{fill}:{}),...(cls?{class:cls}:{})},p);
  // 같은 그림을 두 번 이어 붙여 끊김 없이 흐르게 한다
  const loop=(cls,draw)=>{const g=svgEl('g',{class:cls},s);for(const x of [0,W])draw(svgEl('g',{transform:'translate('+x+' 0)'},g))};
  loop('ride-far',g=>{for(const [x,w,h] of [[20,70,62],[104,46,92],[166,84,48],[292,56,80],[362,92,54],[494,48,98],[556,76,66],[676,60,84],[748,96,50]]){rect(g,x,186-h,w,h+4,9,'#EEEAFB');for(let y=186-h+14;y<172;y+=18)for(let k=x+11;k<x+w-14;k+=17)rect(g,k,y,7,7,2,'#F8F7FF')}});
  // 지나가는 역 이름판
  loop('ride-near',g=>{[['이슈',70],['브랜치',370],['PR',670]].forEach(([name,x])=>{
    rect(g,x+40,70,5,120,2,'#CFC7F2');rect(g,x,42,86,34,17,'#fff','ride-sign');
    const t=svgEl('text',{x:x+43,y:64.5,'text-anchor':'middle',class:'ride-name'},g);t.textContent=name})});
  rect(s,0,200,W,5,2.5,'#D6CFF5');
  loop('ride-ties',g=>{for(let x=0;x<W;x+=30)rect(g,x,208,16,5,2.5,'#E6E1F8')});
  // 세 칸짜리 열차. 창문마다 팀원이 타고 있다
  const train=svgEl('g',{class:'ride-train'},s),who=['#2F9BFF','#E968B0','#2FC27A','#FFB02E','#5035F5','#FF7A5C'];
  for(let c=0;c<3;c++){
    const x=196+c*172,last=c===2;
    if(c)rect(train,x-14,150,16,14,3,'#3A22C9');
    svgEl('path',{d:last?'M'+x+' 106a14 14 0 0 1 14-14h100c30 0 46 26 52 62v18a12 12 0 0 1-12 12h-142a12 12 0 0 1-12-12z':'M'+x+' 106a14 14 0 0 1 14-14h132a14 14 0 0 1 14 14v66a12 12 0 0 1-12 12h-136a12 12 0 0 1-12-12z',fill:'#5035F5'},train);
    rect(train,x+34,85,58,9,4,'#3A22C9');rect(train,x,160,last?165:160,6,0,'#9DFFDE');
    for(let k=0;k<2;k++){
      const wx=x+14+k*50;rect(train,wx,106,40,40,9,'#fff');
      const col=who[c*2+k],p=svgEl('g',{class:'ride-pal p'+(c*2+k)},train);
      svgEl('path',{d:'M'+(wx+6)+' 146a14 13 0 0 1 28 0z',fill:col},p);svgEl('circle',{cx:wx+20,cy:126,r:9.5,fill:col},p);
      svgEl('circle',{cx:wx+18.5,cy:125,r:1.5,fill:'#fff'},p);svgEl('circle',{cx:wx+25,cy:125,r:1.5,fill:'#fff'},p);
    }
    if(last){svgEl('path',{d:'M'+(x+116)+' 106c16 2 26 16 32 36h-32z',fill:'#DAD2FF'},train);svgEl('circle',{cx:x+156,cy:173,r:5,fill:'#FFE27A'},train)}
    else{rect(train,x+116,106,32,72,6,'#6A52F8');rect(train,x+131,106,2,72,0,'#3A22C9')}
    for(const w of [34,126]){const g=svgEl('g',{class:'ride-wheel'},train);svgEl('circle',{cx:x+w,cy:190,r:10,fill:'#24223A'},g);svgEl('circle',{cx:x+w,cy:190,r:4,fill:'#fff'},g);rect(g,x+w-1,181,2,18,1,'#6E6A8A')}
  }
  return s;
}
function setupLayout(){
  const dash=$('dash');dash.classList.add('layout-brief');
  const main=dash.querySelector('main'),foot=main.querySelector('footer');
  // 병목 안내 · 먼저 풀 이슈 · 누가 누구를 기다리나는 요약 카드와 같은 정보라 숨긴다
  $('notice').classList.add('lay-hide');
  for(const id of ['sec-ranks','sec-waits'])$(id).classList.add('lay-hide');
  // 고쳐야 할 이슈를 탭 영역으로 옮긴다
  const chk=$('check');const chkSec=el('section',undefined,'block lay-check');chkSec.id='check-sec';
  chkSec.append(el('h2','고쳐야 할 이슈'),el('p','노선도를 정확하게 그리려면 확인해 주세요.','desc'),chk);foot.before(chkSec);
  const nav=el('nav',undefined,'lay-nav');nav.id='lay-nav';nav.setAttribute('role','tablist');
  for(const [id,title] of TABS){const b=el('button',undefined,'lay-tab');b.type='button';b.dataset.id=id;b.setAttribute('role','tab');b.append(el('span',title));b.onclick=()=>{const down=pinned();showTab(id,false);if(down)$(id).scrollIntoView({block:'start'})};nav.append(b)}
  $('person').before(nav);
  setupPin(nav);
  const bx=el('div',undefined,'lay-brief');bx.id='lay-brief';
  const hr=el('div',undefined,'lay-hrow'),pr=el('div',undefined,'lay-pr');pr.id='lay-pr';hr.append(el('h2','지금 확인할 것','lay-h'),pr);document.querySelector('.lines-card').before(hr,bx);
  const BRIEF='issue-map:brief-open',more=el('button',undefined,'brief-toggle');more.type='button';more.id='brief-more';more.setAttribute('aria-controls','lay-brief');
  const setOpen=o=>{bx.classList.toggle('is-open',o);more.textContent=o?'접기':'전체 보기';more.setAttribute('aria-expanded',String(o))};
  more.onclick=()=>{const o=!bx.classList.contains('is-open');setOpen(o);if(o)store.set(BRIEF,'1');else store.del(BRIEF)};
  setOpen(store.get(BRIEF)==='1');hr.append(more);
  showTab('person',false);
  // 노선도에서 이름 · 역을 누르면 해당 탭을 열고 그곳으로 이동
  const oi=selectIssue,op=selectPerson;
  selectIssue=function(n,scroll=true){showTab('chain',false);return oi(n,scroll)};
  selectPerson=function(k,focus,scroll=true){if(scroll&&!focus)showTab('person',false);return op(k,focus,scroll)};
  const or=render;render=function(){const r=or.apply(this,arguments);drawBrief();drawPrs();drawFirst();return r};
}
setupLayout();
