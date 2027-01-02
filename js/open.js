// 아이폰에서 PR 알림을 누르면 거쳐 가는 화면 (open.html?pr=owner/repo/번호&at=누른 시각).
// 아이폰은 알림에서 연 https 주소를 GitHub 앱으로 넘기지 않아, 화면을 한 번 거쳐 앱 주소(github://)로 간다
'use strict';
(()=>{
  const q=new URLSearchParams(location.search),m=/^([\w.-]+\/[\w.-]+)\/(\d+)$/.exec(q.get('pr')||'');
  if(!m)return location.replace('/');
  try{const k='issue-map:note-done';localStorage.setItem(k,String(Math.max(Number(q.get('at'))||0,Number(localStorage.getItem(k))||0)))}catch{}  // 이 알림은 처리했다 (js/alerts.js가 또 열지 않게)
  const pr='github.com/'+m[1]+'/pull/'+m[2],map='/'+m[1];let went=false,out=false,hid=0,timer;
  const num=document.createElement('b');num.textContent='#'+m[2];document.getElementById('to').append(m[1]+' ',num);
  document.getElementById('web').href='https://'+pr;document.getElementById('back').href=map;
  history.replaceState(null,'',map);  // 새로고침하면 앱을 또 여는 대신 그 저장소의 노선도가 나온다
  // 이슈로가 켜지는 중에는 화면이 아직 숨어 있을 수 있다. 보인 다음에 앱을 연다
  const log=x=>{try{const k='issue-map:note-log',l=JSON.parse(localStorage.getItem(k)||'[]');l.push([Date.now(),x]);localStorage.setItem(k,JSON.stringify(l.slice(-30)))}catch{}};  // 시험용 기록 (확인이 끝나면 지운다)
  log('갈아타는 화면 열림'+(document.hidden?' (숨어 있음)':''));
  const home=()=>{clearTimeout(timer);location.replace(map)},show=on=>{document.querySelector('main').style.visibility=on?'':'hidden'};
  // 홈 화면 앱에서는 웹이 이 화면 위에 겹쳐 열린다. 닫았을 때 바로 노선도가 보이도록 뒤에서 미리 바꿔 둔다
  const over=()=>{out=true;clearTimeout(timer);if(navigator.standalone)setTimeout(home,1500)};
  document.getElementById('web').onclick=over;
  // 앱이 없으면 화면이 그대로 남아 있다. 그때는 웹으로 연다
  const wait=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(!document.hidden){log('앱이 안 켜져 웹으로');location.href='https://'+pr;over()}},2500)};
  const go=()=>{
    if(went||document.hidden)return;went=true;log('GitHub 앱 열기');
    location.href='github://'+pr;
    wait();
  };
  document.addEventListener('visibilitychange',()=>{
    log(document.hidden?'화면 숨음':'화면 보임');
    // 앱으로 넘어가면 이 화면을 비우고 뒤에서 노선도로 바꿔 둔다. 돌아왔을 때 갈아타는 화면이 다시 보이지 않는다
    if(document.hidden){if(went){hid=Date.now();show(false);if(!out){clearTimeout(timer);timer=setTimeout(home,1500)}}return}
    if(!went)return go();
    // 뒤에서 못 바꿨으면 지금 바꾼다. 켜지면서 잠깐 깜빡인 것은 다녀온 것이 아니므로 그대로 이어 간다
    if(out||hid&&Date.now()-hid>1500)return home();
    hid=0;show(true);wait();
  });
  // 「이슈로로 가기」: 지하철이 IssuRO 역으로 되돌아간 다음 노선도를 연다
  document.getElementById('back').onclick=e=>{
    if(e.ctrlKey||e.metaKey||e.shiftKey)return;
    e.preventDefault();clearTimeout(timer);
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return home();
    document.querySelector('h1').textContent='IssuRO로 돌아가는 중이에요';document.querySelector('.else').style.visibility='hidden';
    for(const [n,to] of [['.run span','translateX(0)'],['.rail i','scaleX(.12)']]){
      const x=document.querySelector(n);x.animate([{transform:getComputedStyle(x).transform},{transform:to}],{duration:550,easing:'cubic-bezier(.5,0,.3,1)',fill:'forwards'});
    }
    setTimeout(home,600);
  };
  go();
})();
