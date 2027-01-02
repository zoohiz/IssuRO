// 처음 노선도를 열었을 때 한 번만 보여 주는 사용법 카드. 스페이스바 · Enter · 방향키 · 누르기 · 밀기로 넘기고 Esc로 닫는다
'use strict';
const HOWTO='issue-map:howto:';
const howto=(()=>{
  const box=$('howto'),pages=[...box.querySelectorAll('.howto-page')],next=$('howto-next'),prev=$('howto-prev');let at=0,swiped=false;
  function go(n){
    if(n<0)return;if(n>=pages.length)return close();
    at=n;pages.forEach((p,i)=>p.classList.toggle('is-off',i!==n));
    $('howto-count').textContent=(n+1)+' / '+pages.length;prev.disabled=!n;next.textContent=n===pages.length-1?'시작하기':'다음';
  }
  function close(){const inside=box.contains(document.activeElement);box.hidden=true;if(inside)document.activeElement?.blur()}
  const open=()=>{box.hidden=false;go(0)};
  next.onclick=()=>go(at+1);prev.onclick=()=>go(at-1);$('howto-close').onclick=close;
  box.addEventListener('click',e=>{if(swiped){swiped=false;return}if(!e.target.closest('button,a')&&!String(getSelection()))go(at+1)});
  // 카드가 화면에 보이고, 다른 칸을 쓰고 있지 않을 때만 키를 받는다
  addEventListener('keydown',e=>{
    if(box.hidden||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||document.querySelector('dialog[open]'))return;
    const f=document.activeElement,r=box.getBoundingClientRect();
    if(f&&f!==document.body&&!box.contains(f)||r.bottom<0||r.top>innerHeight)return;
    if(e.key==='Escape')close();
    else if(e.key==='ArrowRight')go(at+1);
    else if(e.key==='ArrowLeft')go(at-1);
    else if((e.key===' '||e.key==='Enter')&&!(f&&f.closest('button,a')))go(at+1);
    else return;
    e.preventDefault();
  });
  let from=null;
  box.addEventListener('touchstart',e=>{swiped=false;from=e.touches.length===1?e.touches[0]:null},{passive:true});
  box.addEventListener('touchend',e=>{
    if(!from)return;const t=e.changedTouches[0],dx=t.clientX-from.clientX,dy=t.clientY-from.clientY;from=null;
    if(Math.abs(dx)<40||Math.abs(dx)<Math.abs(dy)*1.5)return;
    swiped=true;setTimeout(()=>swiped=false,400);if(dx>0)go(at-1);else if(at<pages.length-1)go(at+1);
  },{passive:true});
  for(const b of document.querySelectorAll('[data-howto]'))b.onclick=()=>{open();box.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'})};
  // 계정마다 한 번. 로그인하지 않고 이미 봤으면, 그 뒤 처음 로그인한 계정은 본 것으로 넘긴다
  function first(){
    if(!list.length)return;
    const key=HOWTO+(auth.login||'').toLowerCase();if(store.get(key))return;
    store.set(key,'1');
    if(auth.login&&store.get(HOWTO)){store.del(HOWTO);return}
    open();
  }
  return {first};
})();
