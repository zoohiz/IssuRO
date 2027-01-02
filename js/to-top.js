// 「맨 위로」 버튼: 화면 절반 넘게 내려가면 오른쪽 아래에 나타난다 (포트폴리오 · TIL과 같은 모양)
'use strict';
(function(){
  const b=el('button',undefined,'to-top');b.type='button';b.setAttribute('aria-label','맨 위로');
  const s=svgEl('svg',{viewBox:'0 0 24 24','aria-hidden':'true'},b);svgEl('path',{d:'M12 19V5.5M6 11.5l6-6 6 6'},s);
  document.body.append(b);
  let wait=false;
  const draw=()=>{wait=false;b.classList.toggle('is-on',scrollY>innerHeight*.5)},queue=()=>{if(!wait){wait=true;requestAnimationFrame(draw)}};
  addEventListener('scroll',queue,{passive:true});addEventListener('resize',queue);
  b.onclick=()=>{scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})};
  draw();
})();
