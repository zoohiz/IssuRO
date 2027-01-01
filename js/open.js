// 아이폰에서 PR 알림을 누르면 거쳐 가는 화면 (open.html?pr=owner/repo/번호&at=누른 시각).
// 아이폰은 알림에서 연 https 주소를 GitHub 앱으로 넘기지 않아, 화면을 한 번 거쳐 앱 주소(github://)로 간다
'use strict';
(()=>{
  const q=new URLSearchParams(location.search),m=/^([\w.-]+\/[\w.-]+)\/(\d+)$/.exec(q.get('pr')||'');
  if(!m)return location.replace('/');
  try{const k='issue-map:note-done';localStorage.setItem(k,String(Math.max(Number(q.get('at'))||0,Number(localStorage.getItem(k))||0)))}catch{}  // 이 알림은 처리했다 (js/alerts.js가 또 열지 않게)
  const pr='github.com/'+m[1]+'/pull/'+m[2],map='/'+m[1];let went=false,hid=0,timer;
  const num=document.createElement('b');num.textContent='#'+m[2];document.getElementById('to').append(m[1]+' ',num);
  document.getElementById('web').href='https://'+pr;document.getElementById('back').href=map;
  history.replaceState(null,'',map);  // 새로고침하면 앱을 또 여는 대신 그 저장소의 노선도가 나온다
  // 이슈로가 켜지는 중에는 화면이 아직 숨어 있을 수 있다. 보인 다음에 앱을 연다
  const go=()=>{
    if(went||document.hidden)return;went=true;
    location.href='github://'+pr;
    timer=setTimeout(()=>{if(!hid&&!document.hidden)location.href='https://'+pr},2500);  // 앱이 없으면 화면이 그대로 남아 있다. 그때는 웹으로 연다
  };
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){if(went)hid=Date.now();return}
    if(!went)return go();
    // 앱에 다녀오면 노선도를 보여 준다. 켜지면서 잠깐 깜빡인 것은 다녀온 것이 아니다
    if(hid&&Date.now()-hid>1500){clearTimeout(timer);location.replace(map)}else hid=0;
  });
  go();
})();
