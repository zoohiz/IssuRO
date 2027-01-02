// 아이폰에서 PR 알림으로 들어왔을 때, 노선도 위에 「GitHub에서 열겠습니까?」를 띄운다 (주소 끝의 #pr=번호&at=누른 시각).
// 아이폰은 사람이 직접 누른 GitHub 주소만 GitHub 앱의 그 PR로 보낸다. 앱 주소(github://)는 앱만 켜고 PR로는 가지 않는다
// (실제 아이폰에서 8가지를 비교했다). 그래서 아이폰의 확인 창은 쓸 수 없고, 같은 모양의 창을 직접 만든다
'use strict';
(()=>{
  const m=/^#pr=(\d+)&at=(\d+)$/.exec(location.hash),r=/^\/([\w.-]+\/[\w.-]+)$/.exec(location.pathname);
  if(!m||!r)return;
  history.replaceState(null,'',location.pathname+location.search);  // 새로고침하면 다시 묻지 않는다
  const d=document.createElement('dialog'),add=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
  if(!d.showModal)return;
  const title=add('h2','‘GitHub’에서 열겠습니까?'),row=document.createElement('div'),no=add('button','취소'),yes=add('a','열기');
  d.className='ask-pr';d.autofocus=true;d.tabIndex=-1;title.id='ask-pr-title';d.setAttribute('aria-labelledby',title.id);row.className='ask-pr-row';
  no.type='button';no.onclick=()=>d.close();
  yes.href='https://github.com/'+r[1]+'/pull/'+m[1];yes.onclick=()=>setTimeout(()=>d.close(),300);  // 누른 링크가 먼저 열리게 잠깐 뒤에 닫는다. 다녀오면 노선도가 보인다
  d.onclose=()=>d.remove();
  // GitHub 로고 (index.html의 로그인 화면과 같은 그림)
  const NS='http://www.w3.org/2000/svg',logo=document.createElementNS(NS,'svg'),mark=document.createElementNS(NS,'path');
  logo.setAttribute('viewBox','0 0 16 16');logo.setAttribute('aria-hidden','true');mark.setAttribute('d','M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z');logo.append(mark);title.prepend(logo);
  row.append(no,yes);d.append(title,add('p','PR #'+m[1]+'\n'+r[1]),row);document.body.append(d);d.showModal();
  // 화면이 보이면 이 알림은 처리한 것이다 (js/alerts.js가 또 열지 않게). 숨은 채로 끝나면 적지 않아, 켜진 이슈로가 이어서 연다
  const seen=()=>{if(document.hidden)return;try{const k='issue-map:note-done';localStorage.setItem(k,String(Math.max(Number(m[2]),Number(localStorage.getItem(k))||0)))}catch{}};
  seen();document.addEventListener('visibilitychange',seen);
})();
