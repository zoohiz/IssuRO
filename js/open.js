// 아이폰에서 PR 알림을 누르면 오는 주소 (open.html?pr=owner/repo/번호&at=누른 시각).
// 그 저장소의 노선도로 보내고, 노선도 위에 PR을 열지 묻는 창을 띄우게 한다(js/ask-pr.js)
'use strict';
(()=>{
  const q=new URLSearchParams(location.search),m=/^([\w.-]+\/[\w.-]+)\/(\d+)$/.exec(q.get('pr')||'');
  if(!m)return location.replace('/');
  // Mac · 아이패드의 Safari도 이 주소로 온다. 바로 웹으로 연다
  if(/Macintosh|iPad/.test(navigator.userAgent))return location.replace('https://github.com/'+m[1]+'/pull/'+m[2]);
  location.replace('/'+m[1]+'#pr='+m[2]+'&at='+(Number(q.get('at'))||0));
})();
