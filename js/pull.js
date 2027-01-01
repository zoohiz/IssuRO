// 당겨서 새로고침 (휴대폰). 포트폴리오 · TIL과 같은 움직임: 맨 위에서 당기면 내용이 따라 내려오고, 로고 줄 아래에 살이 하나씩 켜진다.
// 충분히 당겼다 놓으면 내려온 채로 돌다가, 새 내용을 받으면 제자리로 올라간다
'use strict';
(function(){
  if(!('ontouchstart' in window))return;
  const NEED=64,WAIT=600,spin=el('div',undefined,'pull-spin');
  let start=null,pulled=0,pulling=false,busy=false,moved=[];
  spin.setAttribute('aria-hidden','true');for(let i=0;i<8;i++){const s=el('i');s.style.setProperty('--i',i);spin.append(s)}
  document.body.append(spin);
  const page=()=>$('dash').hidden?$('setup'):$('dash');
  function draw(y,smooth){
    pulled=y;
    for(const n of moved){n.style.transition=smooth?'transform .28s cubic-bezier(.2,.8,.2,1)':'none';n.style.transform=y?'translateY('+y+'px)':''}
    spin.style.transition=smooth?'opacity .28s':'none';
    spin.style.opacity=Math.min(1,y/NEED);spin.style.setProperty('--on',Math.min(8,Math.floor(y/NEED*8)));
  }
  function clear(){pulling=busy=false;spin.classList.remove('is-busy');for(const n of moved)n.style.transition=n.style.transform='';moved=[];draw(0)}
  const back=()=>{draw(0,true);setTimeout(()=>{if(!start&&!busy)clear()},300)};
  // 메뉴 · 입력 칸이나 안에서 따로 스크롤되는 칸(저장소 목록 등)을 끌 때는 건드리지 않는다
  function inner(t){
    if(t.closest('input,select,textarea,.auth-menu,.due-pop,dialog,[role=dialog]'))return true;
    for(let e=t;e&&e!==document.body;e=e.parentElement)if(e.scrollTop>0||e.scrollHeight>e.clientHeight+1&&/auto|scroll/.test(getComputedStyle(e).overflowY))return true;
    return false;
  }
  addEventListener('touchstart',e=>{
    if(busy)return;if(pulling)clear();
    start=e.touches.length===1&&scrollY<=0&&onPhone()&&!(window.visualViewport&&visualViewport.scale>1.01)&&e.target instanceof Element&&!inner(e.target)?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null;
  },{passive:true});
  addEventListener('touchmove',e=>{
    if(!start)return;
    const dx=e.touches[0].clientX-start.x,dy=e.touches[0].clientY-start.y;
    if(!pulling){
      if(!dx&&!dy)return;
      if(dy<=0||Math.abs(dx)>dy||e.touches.length>1||!e.cancelable){start=null;return}
      const head=page().querySelector('header');if(!head){start=null;return}
      pulling=true;spin.style.top=head.getBoundingClientRect().bottom+20+'px';
      moved=[...head.parentElement.children].filter(n=>n!==head&&n.offsetHeight);
    }
    if(e.cancelable)e.preventDefault();  // 브라우저가 가진 당겨서 새로고침과 겹치지 않게 한다
    draw(130*(1-Math.exp(-Math.max(0,dy)/170)));  // 당길수록 뻑뻑해진다
  },{passive:false});
  // 노선도는 화면을 다시 열지 않고 이슈와 PR만 새로 받는다. 로그인하지 않았으면 한도가 적어서 버튼처럼 30초에 한 번만 받는다
  async function reload(){
    if($('dash').hidden||!repo||repo==='example/issuro'){setTimeout(()=>location.reload(),450);return}
    const least=new Promise(r=>setTimeout(r,WAIT));
    try{await refresh(authMode()==='none'?true:undefined);for(let i=0;loading&&i<60;i++)await new Promise(r=>setTimeout(r,250))}catch{}
    await least;busy=false;back();
  }
  function end(e){
    start=null;if(!pulling||busy)return;
    if(e.type==='touchend'&&pulled>=NEED){busy=true;spin.classList.add('is-busy');draw(NEED,true);reload()}else back();
  }
  addEventListener('touchend',end);addEventListener('touchcancel',end);
  addEventListener('pageshow',e=>{if(e.persisted)clear()});
})();
