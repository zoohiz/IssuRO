// 아이폰에서 PR 알림을 누르면 거쳐 가는 화면 (open.html?pr=owner/repo/번호).
// 아이폰은 알림에서 연 https 주소를 GitHub 앱으로 넘기지 않아, 화면을 한 번 거쳐 앱 주소(github://)로 간다
'use strict';
(()=>{
  const m=/^([\w.-]+\/[\w.-]+)\/(\d+)$/.exec(new URLSearchParams(location.search).get('pr')||'');
  if(!m)return location.replace('/');
  const pr='github.com/'+m[1]+'/pull/'+m[2],map='/'+m[1];let left=false;
  document.getElementById('web').href='https://'+pr;document.getElementById('back').href=map;
  history.replaceState(null,'',map);  // 새로고침하면 앱을 또 여는 대신 그 저장소의 노선도가 나온다
  // 앱에 다녀오면 그 저장소의 노선도를 보여 준다
  document.addEventListener('visibilitychange',()=>{if(document.hidden)left=true;else if(left)location.replace(map)});
  location.href='github://'+pr;
  // 앱이 없으면 화면이 그대로 남아 있다. 그때는 웹으로 연다
  setTimeout(()=>{if(!left&&!document.hidden)location.href='https://'+pr},2500);
})();
