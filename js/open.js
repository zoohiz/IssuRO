// 아이폰에서 PR 알림을 누르면 나오는 화면 (open.html?pr=owner/repo/번호&at=누른 시각).
// 아이폰은 사람이 직접 누른 GitHub 주소만 GitHub 앱의 그 PR로 보낸다. 저절로 넘기면 웹으로 열리고,
// 앱 주소(github://)는 앱만 켜고 PR로는 가지 않는다(실제 아이폰에서 7가지를 비교했다). 그래서 버튼을 한 번 누르게 한다
'use strict';
(()=>{
  const q=new URLSearchParams(location.search),m=/^([\w.-]+\/[\w.-]+)\/(\d+)$/.exec(q.get('pr')||'');
  if(!m)return location.replace('/');
  const pr='https://github.com/'+m[1]+'/pull/'+m[2],map='/'+m[1],$=id=>document.getElementById(id);
  if(/Macintosh|iPad/.test(navigator.userAgent))return location.replace(pr);  // Mac · 아이패드의 Safari도 이 주소로 온다. 바로 웹으로 연다
  $('num').textContent='PR #'+m[2];$('repo').textContent=m[1];$('go').href=pr;$('map').href=map;document.querySelector('main').hidden=false;
  history.replaceState(null,'',map);  // 새로고침하면 그 저장소의 노선도가 나온다
  const home=()=>location.replace(map);let went=false,hid=0;
  // 화면이 보이면 이 알림은 처리한 것이다 (js/alerts.js가 또 열지 않게). 숨은 채로 끝나면 적지 않아, 켜진 이슈로가 이어서 연다
  const seen=()=>{try{const k='issue-map:note-done';localStorage.setItem(k,String(Math.max(Number(q.get('at'))||0,Number(localStorage.getItem(k))||0)))}catch{}};
  // GitHub에 다녀오면 노선도가 보이도록 뒤에서 바꿔 둔다. 앱이 없으면 홈 화면 앱에서는 웹이 이 화면 위에 겹쳐 열리므로, 그때도 바꿔 둔다
  $('go').onclick=()=>{went=true;if(navigator.standalone)setTimeout(home,1500)};
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){hid=Date.now();return}
    seen();if(went&&hid&&Date.now()-hid>1500)home();
  });
  if(!document.hidden)seen();
})();
