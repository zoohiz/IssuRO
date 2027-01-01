// 아이폰 홈 화면에 추가해 앱처럼 열면 브라우저의 「당겨서 새로고침」이 없다. 맨 위에서 끌어당기면 새로고침하게 직접 만든다.
// 다른 휴대폰 화면에는 브라우저의 기능이 이미 있어서, 두 번 겹치지 않게 아무것도 하지 않는다
'use strict';
const PULLED='issue-map:pulled';
(function(){
  if(navigator.standalone!==true)return;
  const NEED=64,MAX=92;
  const box=el('div',undefined,'pull'),icon=svgIcon(SYNC_ICON);box.setAttribute('aria-hidden','true');box.append(icon);document.body.append(box);
  let from=null,far=0,going=false;
  const draw=()=>{box.style.transform='translate(-50%,'+(far-56)+'px)';box.style.opacity=Math.min(1,far/40);icon.style.transform='rotate('+far*3+'deg)';box.classList.toggle('is-ready',far>=NEED)};
  const stop=()=>{from=null;far=0;box.classList.remove('is-pull');draw()};
  // 안에서 따로 스크롤되는 칸(저장소 목록 등)을 끌 때는 새로고침하지 않는다
  const inner=t=>{for(let e=t;e&&e!==document.body&&e!==document.documentElement;e=e.parentElement)if(e.scrollHeight>e.clientHeight+1&&/auto|scroll/.test(getComputedStyle(e).overflowY))return true;return false};
  addEventListener('touchstart',e=>{
    if(going)return;from=null;
    if(e.touches.length!==1||scrollY>0||!(e.target instanceof Element)||e.target.closest('input,select,textarea')||inner(e.target))return;
    from={x:e.touches[0].clientX,y:e.touches[0].clientY,on:false};
  },{passive:true});
  addEventListener('touchmove',e=>{
    if(!from||going)return;
    const x=e.touches[0].clientX-from.x,y=e.touches[0].clientY-from.y;
    if(e.touches.length!==1||scrollY>0){stop();return}
    if(!from.on){
      if(Math.hypot(x,y)<8)return;
      if(y<=Math.abs(x)){stop();return}  // 옆으로 넘기거나 아래로 스크롤하는 중
      from.on=true;box.classList.add('is-pull');
    }
    far=Math.max(0,Math.min(MAX,y*.5));draw();
  },{passive:true});
  addEventListener('touchend',()=>{
    if(!from||going)return;
    if(far<NEED){stop();return}
    going=true;far=NEED;draw();box.classList.remove('is-pull');box.classList.add('is-going');
    session.set(PULLED,'1');location.reload();
  });
  addEventListener('touchcancel',()=>{if(!going)stop()});
  draw();
})();
