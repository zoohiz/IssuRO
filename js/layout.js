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
// 「지금 확인할 것」 옆: 승인 안 된 PR · 승인된 내 PR. 칸은 처음부터 그려 두고, 값이 오면 숫자 · 상태 점 · 시각만 바꾼다
let prFor='';
function buildPrs(box){
  const pill=(id,mark,name,query,tip)=>{
    const a=el('a',undefined,'pr-pill'+(mark?' is-ok':''));a.href='https://github.com/'+repo+'/pulls?q='+encodeURIComponent(query);a.target='_blank';a.rel='noopener';
    const dot=el('i',mark),go=el('span','›','pr-go');dot.setAttribute('aria-hidden','true');go.setAttribute('aria-hidden','true');
    a.append(dot,el('span',name),el('b'),go);
    // 브라우저 기본 말풍선(title) 대신 노선도 말풍선과 같은 모양으로. 마우스를 올리거나 키보드로 고르면 보인다(CSS)
    const wrap=el('span',undefined,'pr-wrap'),t=el('span',undefined,'pr-tip');t.id='pr-tip-'+id;t.setAttribute('role','tooltip');a.setAttribute('aria-describedby',t.id);
    t.append(el('b',tip[0]),...tip.slice(1).map(x=>el('span',x)));wrap.append(a,t);box.append(wrap);
  };
  box.replaceChildren();
  pill('wait','','승인 안 된 PR',prQuery(),['아직 승인이 없는 PR이에요','내가 올린 PR도 함께 세요.','누르면 GitHub에서 볼 수 있어요.']);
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
  drawPrsAgo();
}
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
// 처음 불러오는 동안: 「이슈가 없어요」 대신 기다리는 화면을 그린다. 다 불러오면 render가 다시 그린다
function drawFirst(){
  const dash=$('dash');dash.classList.toggle('is-first',firstLoad);dash.querySelector('main').setAttribute('aria-busy',String(firstLoad));
  if(!firstLoad)return;
  const wait=text=>{const w=el('span',text,'ld');const d=el('span',undefined,'ld-dots');d.setAttribute('aria-hidden','true');d.append(el('i'),el('i'),el('i'));w.append(d);return w};
  $('lede').replaceChildren(wait('이슈를 불러오는 중이에요'));
  for(const t of ['전체 이슈','완료','남음']){const d=el('div',undefined,'tot-item');d.append(el('dt',t),el('dd'));d.lastChild.append(el('i',undefined,'ld-bar'));$('totals').append(d)}
  for(const c of document.querySelectorAll('#lay-brief .brief-card'))c.lastChild.replaceWith(wait('불러오는 중'));
  $('brief-more').hidden=true;
  const lines=$('lines');lines.replaceChildren();
  for(let n=0;n<4;n++){
    const r=el('div',undefined,'ld-row');r.setAttribute('aria-hidden','true');
    const line=el('span',undefined,'ld-line');for(let k=0;k<5;k++)line.append(el('i',undefined,'ld-stop'));
    // 첫 노선 위로 작은 열차가 천천히 지나간다
    if(!n){const t=svgEl('svg',{viewBox:'-13 -11 26 22',class:'ld-train'});svgEl('rect',{x:-11,y:-9,width:22,height:18,rx:5,fill:'#5035F5'},t);svgEl('rect',{x:-6,y:-5.5,width:12,height:9,rx:2,fill:'#fff'},t);line.append(t)}
    r.append(el('span',undefined,'ld-face'),el('span',undefined,'ld-bar'),line,el('span',undefined,'ld-bar'));lines.append(r);
  }
  $('detail').replaceChildren(wait('불러오는 중'));$('chain-body').replaceChildren(wait('불러오는 중'));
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
