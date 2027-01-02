// 처음 노선도를 열면 나오는 튜토리얼: 화면을 어둡게 하고 설명하는 곳만 밝게 보여 준다.
// 스페이스바 · Enter · 방향키 · 누르기 · 밀기로 넘기고, 「건너뛰기」나 Esc로 끝낸다
'use strict';
const TOUR='issue-map:tour:';
const tour=(()=>{
  const box=$('tour'),hole=$('tour-hole'),pop=$('tour-pop'),next=$('tour-next'),prev=$('tour-prev');
  const seen=e=>e&&e.getClientRects().length?e:null,all=q=>[...document.querySelectorAll(q)];
  // 눌러 볼 역: 첫 노선에서 지금 보이는 역 가운데 진행 중이거나 앞으로 할 이슈
  const stop=()=>{
    for(const row of all('#lines .line-row')){
      const t=row.querySelector('.track');if(!t)continue;const r=rectOf(t);
      const s=[...t.querySelectorAll('.stn')].filter(x=>{const b=rectOf(x);return b.left>=r.left&&b.right<=r.right});
      const one=s.find(x=>x.matches('.work'))||s.find(x=>!x.matches('.done'))||s[0];if(one)return one;
    }
    return null;
  };
  // 휴대폰에서는 요약 카드가 세로로 길어서 첫 장만 비춘다
  const STEPS=[
    [()=>seen($('lines').querySelector('.line-row')),'한 줄이 한 사람이에요','역 하나가 이슈 하나예요. 끝낸 이슈부터 앞으로 할 이슈까지 차례로 이어져요.'],
    [()=>seen($('legend')),'역 모양이 상태를 알려 줘요','끝났는지, 지금 시작할 수 있는지, 다른 이슈를 기다리는지 구분할 수 있어요.'],
    [stop,'역을 눌러 보세요','그 이슈를 시작하기 전에 무엇이 먼저 끝나야 하는지 보여줘요.'],
    [()=>innerWidth>760&&seen($('lay-brief'))||seen(document.querySelector('#lay-brief .brief-card')),'먼저 볼 것을 모아 뒀어요','많은 사람이 기다리는 이슈와 고쳐야 할 이슈를 바로 확인할 수 있어요.'],
    [()=>all('#dash [data-guide]').find(seen),'이슈는 여기서 준비해요','프롬프트를 복사해 AI에게 주면 노선도에 맞는 이슈를 만들어 줘요.'],
  ];
  let steps=[],at=0,timer=0,from=null,swiped=false;
  function place(){
    const t=steps[at]&&steps[at][0]();if(!t)return;
    const z=pageZoom(),W=innerWidth/z,H=innerHeight/z,r=rectOf(t),P=t.closest('svg')?6:8;
    const x=Math.max(4,r.left-P),y=Math.max(4,r.top-P),w=Math.min(W-4,r.right+P)-x,h=Math.min(H-4,r.bottom+P)-y;
    Object.assign(hole.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
    const pw=pop.offsetWidth,ph=pop.offsetHeight,G=14;
    const top=y+h+G+ph<=H-8?y+h+G:y-G-ph>=8?y-G-ph:H-ph-16;
    Object.assign(pop.style,{left:Math.min(Math.max(12,x+w/2-pw/2),W-pw-12)+'px',top:top+'px'});
  }
  function go(n){
    if(n<0)return;if(n>=steps.length)return end();
    at=n;const [find,title,text]=steps[n];
    $('tour-title').textContent=title;$('tour-text').textContent=text;$('tour-count').textContent=(n+1)+' / '+steps.length;
    prev.hidden=!n;next.textContent=n===steps.length-1?'시작하기':'다음';
    const t=find();if(t)t.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    place();
  }
  const key=()=>TOUR+(auth.loggedIn?auth.login:'').toLowerCase();
  function end(){
    if(!box.open)return;
    clearInterval(timer);store.set(key(),'1');box.close();scrollTo({top:0,behavior:'instant'});
  }
  function open(){
    if(box.open||!box.showModal||document.querySelector('dialog[open]'))return;
    steps=STEPS.filter(s=>s[0]());if(!steps.length)return;
    box.showModal();next.focus({preventScroll:true});go(0);
    clearInterval(timer);timer=setInterval(place,300);  // 켜 둔 동안 노선도가 새로 그려져도 따라간다
  }
  next.onclick=()=>go(at+1);prev.onclick=()=>go(at-1);$('tour-skip').onclick=end;
  box.addEventListener('cancel',e=>{e.preventDefault();end()});
  box.addEventListener('click',e=>{if(swiped){swiped=false;return}if(!e.target.closest('button'))go(at+1)});
  box.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    const b=document.activeElement===$('tour-skip')||document.activeElement===prev;
    if(e.key==='ArrowRight'||(e.key===' '||e.key==='Enter')&&!b){e.preventDefault();if(!e.repeat)go(at+1)}
    else if(e.key==='ArrowLeft'){e.preventDefault();if(!e.repeat)go(at-1)}
    else if(/^(Arrow(Up|Down)|Page(Up|Down)|Home|End)$/.test(e.key))e.preventDefault();
  });
  box.addEventListener('wheel',e=>{if(!e.ctrlKey)e.preventDefault()},{passive:false});
  box.addEventListener('touchstart',e=>{swiped=false;from=e.touches.length===1?e.touches[0]:null},{passive:true});
  box.addEventListener('touchmove',e=>{if(e.touches.length===1&&e.cancelable)e.preventDefault()},{passive:false});
  box.addEventListener('touchend',e=>{
    if(!from)return;const t=e.changedTouches[0],dx=t.clientX-from.clientX,dy=t.clientY-from.clientY;from=null;
    if(Math.abs(dx)<40||Math.abs(dx)<Math.abs(dy))return;
    swiped=true;setTimeout(()=>swiped=false,400);if(dx>0)go(at-1);else if(at<steps.length-1)go(at+1);
  },{passive:true});
  addEventListener('resize',()=>{if(box.open)place()});
  for(const b of document.querySelectorAll('[data-tour]'))b.onclick=open;
  // 계정마다 한 번. 로그인하지 않고 이미 봤으면, 그 뒤 처음 로그인한 계정은 본 것으로 넘긴다
  function first(){
    if(!list.length||store.get(key()))return;
    if(auth.loggedIn&&store.get(TOUR)){store.set(key(),'1');store.del(TOUR);return}
    open();
  }
  return {first};
})();
