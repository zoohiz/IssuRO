// 아이폰에서 PR 알림을 누르면 거쳐 가는 화면 (open.html?pr=owner/repo/번호&at=누른 시각).
// 아이폰은 알림에서 연 https 주소를 GitHub 앱으로 넘기지 않아, 화면을 한 번 거쳐 앱 주소(github://)로 간다
'use strict';
(()=>{
  const q=new URLSearchParams(location.search),m=/^([\w.-]+\/[\w.-]+)\/(\d+)$/.exec(q.get('pr')||'');
  if(!m)return location.replace('/');
  const pr='github.com/'+m[1]+'/pull/'+m[2],map='/'+m[1];let went=false,out=false,hid=0,timer;
  if(/Macintosh|iPad/.test(navigator.userAgent))return location.replace('https://'+pr);  // Mac · 아이패드의 Safari도 이 주소로 온다. 앱 주소 대신 바로 웹으로 연다
  history.replaceState(null,'',map);  // 새로고침하면 앱을 또 여는 대신 그 저장소의 노선도가 나온다
  const home=()=>{clearTimeout(timer);location.replace(map)},show=on=>{document.querySelector('main').style.visibility=on?'':'hidden'};
  // 앱이 없으면 화면이 그대로 남아 있다. 그때는 웹으로 연다.
  // 홈 화면 앱에서는 웹이 이 화면 위에 겹쳐 열린다. 닫았을 때 바로 노선도가 보이도록 뒤에서 미리 바꿔 둔다
  const web=()=>{if(document.hidden)return;out=true;location.href='https://'+pr;if(navigator.standalone)setTimeout(home,1500)};
  const wait=()=>{clearTimeout(timer);timer=setTimeout(web,2500)};
  // 이슈로가 켜지는 중에는 화면이 아직 숨어 있을 수 있다. 보인 다음에 앱을 연다
  const open=()=>{
    if(went||document.hidden)return;went=true;
    // 이 알림은 처리했다 (js/alerts.js가 또 열지 않게). 숨은 채로 끝나면 적지 않아, 켜진 이슈로가 이어서 연다
    try{const k='issue-map:note-done';localStorage.setItem(k,String(Math.max(Number(q.get('at'))||0,Number(localStorage.getItem(k))||0)))}catch{}
    location.href='github://'+pr;
    wait();
  };
  // 홈 화면 앱은 알림을 누르면 앞으로 나오는 중에 이 화면이 열린다. 그때 바로 넘기면 GitHub 앱이 PR 대신 첫 화면을 띄울 때가 있어, 다 나온 뒤에 넘긴다
  let ready;
  const go=()=>{clearTimeout(ready);if(navigator.standalone)ready=setTimeout(open,700);else open()};
  document.addEventListener('visibilitychange',()=>{
    // 앱으로 넘어가면 이 화면을 비우고 뒤에서 노선도로 바꿔 둔다. 돌아왔을 때 이 화면이 다시 보이지 않는다
    if(document.hidden){clearTimeout(ready);if(went){hid=Date.now();show(false);if(!out){clearTimeout(timer);timer=setTimeout(home,1500)}}return}
    if(!went)return go();
    // 뒤에서 못 바꿨으면 지금 바꾼다. 켜지면서 잠깐 깜빡인 것은 다녀온 것이 아니므로 그대로 이어 간다
    if(out||hid&&Date.now()-hid>1500)return home();
    hid=0;show(true);wait();
  });
  go();
})();
