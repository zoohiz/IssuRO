// 스크롤 막대: 기본 스크롤바를 숨기고 얇은 막대를 직접 그린다 (포트폴리오 · TIL과 같은 모양).
// 화면 위에 떠 있어서 자리를 차지하지 않고, 스크롤할 때만 보이다가 사라진다. 끌어서 옮길 수도 있다 (마우스를 쓰는 기기만)
'use strict';
(function(){
  if(!matchMedia('(hover: hover) and (pointer: fine)').matches)return;
  const root=document.documentElement,area=document.scrollingElement||root;
  const rail=el('div',undefined,'scroll-rail'),thumb=el('i');let timer,grab=null;
  root.classList.add('has-thumb');rail.setAttribute('aria-hidden','true');rail.append(thumb);document.body.append(rail);
  const room=()=>area.scrollHeight-area.clientHeight;
  function draw(){
    rail.hidden=room()<4;if(rail.hidden)return;
    const h=Math.max(area.clientHeight/area.scrollHeight,48/innerHeight);
    thumb.style.height=h*100+'%';
    thumb.style.top=Math.min(1,Math.max(0,area.scrollTop/room()))*(1-h)*100+'%';
  }
  function show(){
    rail.classList.add('is-on');clearTimeout(timer);
    timer=setTimeout(()=>{if(!grab)rail.classList.remove('is-on')},900);
  }
  addEventListener('scroll',()=>{draw();show()},{passive:true});
  addEventListener('resize',draw);
  if('ResizeObserver' in window)new ResizeObserver(draw).observe(document.body);
  thumb.addEventListener('pointerdown',e=>{
    e.preventDefault();thumb.setPointerCapture(e.pointerId);
    grab={y:e.clientY,top:area.scrollTop};rail.classList.add('is-grab');
  });
  thumb.addEventListener('pointermove',e=>{
    if(!grab)return;
    // clientY와 innerHeight는 화면 비율(zoom)의 영향을 받지 않아 둘의 비율로 옮긴다
    const free=(innerHeight-6)*(1-parseFloat(thumb.style.height)/100);
    area.scrollTo({top:grab.top+(e.clientY-grab.y)/free*room(),behavior:'instant'});
  });
  for(const n of ['pointerup','pointercancel'])thumb.addEventListener(n,()=>{grab=null;rail.classList.remove('is-grab');show()});
  draw();
})();
