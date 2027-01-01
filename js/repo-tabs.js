// 저장소 탭: 여러 저장소를 띄워 두고 오간다. 자동 확인은 지금 보고 있는 저장소만 하므로 많이 띄워도 조회가 늘지 않는다.
// 탭은 사람마다 이 브라우저에 기억하고, 로그아웃하면 지운다
'use strict';
const MAX_TABS=20,sameRepo=(a,b)=>a.toLowerCase()===b.toLowerCase();
const tabsKey=()=>TABS_KEY+identity();
function openTabs(){try{const t=JSON.parse(store.get(tabsKey())||'[]');return Array.isArray(t)?t.filter(x=>typeof x==='string'&&parseRepo(x)===x):[]}catch{return []}}
const saveTabs=t=>store.set(tabsKey(),JSON.stringify(t));
// 실제로 열린 저장소만 탭으로 남긴다 (이름을 잘못 적은 주소는 남지 않는다)
function keepTab(){
  const t=openTabs();if(t.some(x=>sameRepo(x,repo)))return;
  // 너무 많아지면 가장 먼저 연 것부터 뺀다
  const all=[...t,repo];for(const x of all.slice(0,-MAX_TABS))stopRepoPush(x);
  saveTabs(all.slice(-MAX_TABS));drawTabs();
}
function renameTab(from,to){const t=openTabs();if(t.some(x=>sameRepo(x,from)))saveTabs(t.map(x=>sameRepo(x,from)?to:x))}
async function closeTab(r){
  const t=openTabs(),at=t.findIndex(x=>sameRepo(x,r)),left=t.filter(x=>!sameRepo(x,r));
  saveTabs(left);
  const quiet=stopRepoPush(r);  // 닫은 저장소의 알림은 더 오지 않는다
  if(!sameRepo(r,repo)){drawTabs();const a=document.querySelector('.rt-tab[aria-current]');if(a)a.focus();return}
  await Promise.race([quiet,new Promise(f=>setTimeout(f,800))]);
  const next=left[Math.min(Math.max(at,0),left.length-1)];
  if(next){passAuth();location.replace(repoUrl(next))}else location.replace('/?change=1');
}
function drawTabs(){
  const box=$('repo-tabs');if(!box)return;
  if(!repo||repo==='example/issuro'){box.hidden=true;return}
  const t=openTabs(),all=t.some(x=>sameRepo(x,repo))?t:[...t,repo],names=all.map(r=>r.split('/')[1].toLowerCase());
  const ul=el('ul',undefined,'rt-list');
  for(const r of all){
    const [owner,name]=r.split('/'),now=sameRepo(r,repo),li=el('li',undefined,'rt-item'+(now?' is-now':'')),a=el('a',undefined,'rt-tab');
    a.href=repoUrl(r);a.title=r;if(now)a.setAttribute('aria-current','page');
    // 이름이 같은 저장소가 둘이면 누구 것인지도 적는다
    if(names.filter(x=>x===name.toLowerCase()).length>1)a.append(el('span',owner+' /','rt-owner'));
    a.append(el('span',name,'rt-name'));
    a.onclick=e=>{if(now){e.preventDefault();return}if(!(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey))passAuth()};
    const x=el('button',undefined,'rt-close');x.type='button';x.title='닫기';x.setAttribute('aria-label',r+' 닫기');x.append(svgIcon('M4.6 3.5L8 6.9l3.4-3.4 1.1 1.1L9.1 8l3.4 3.4-1.1 1.1L8 9.1l-3.4 3.4-1.1-1.1L6.9 8 3.5 4.6z'));x.onclick=()=>closeTab(r);
    li.append(a,x);ul.append(li);
  }
  const add=el('a',undefined,'rt-add');add.append(el('span','저장소 추가'));add.setAttribute('aria-label','저장소 추가');add.href='/?change=1&repo='+repo;add.prepend(svgIcon('M7.2 2.5h1.6v4.7h4.7v1.6H8.8v4.7H7.2V8.8H2.5V7.2h4.7z'));
  box.replaceChildren(ul,add);box.hidden=false;
  // 탭이 많아 옆으로 넘칠 때 지금 저장소가 보이게
  const me=ul.querySelector('.is-now');if(ul.scrollWidth>ul.clientWidth&&me)ul.scrollLeft=me.offsetLeft-(ul.clientWidth-me.offsetWidth)/2;
}
// 다른 창에서 탭을 열거나 닫으면 여기도 맞춘다
addEventListener('storage',e=>{if(e.key===tabsKey()&&!$('dash').hidden)drawTabs()});
