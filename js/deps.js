// 선행 관계 읽기, 담당자 정리, 이슈 상태 판단
'use strict';

// ---------- 선행 관계 ----------
const DEP_HEAD=/^#{1,6}\s*(?:(?:필수\s*)?선행(?:\s*이슈)?|의존(?:\s*(?:이슈|관계))?|depends\s+on|dependencies|blocked\s+by|prerequisites?)\s*:?\s*$/i;
const DEP_INLINE=/(?:depends\s+on|blocked\s+by|선행\s*(?:이슈)?\s*[:：])\s*(.+)/i;
// 꼭 기다릴 필요는 없지만 먼저 끝나 있으면 편한 이슈. 상태(기다리는 중 등)에는 영향을 주지 않고 안내로만 보여 준다
const SOFT_HEAD=/^#{1,6}\s*추천\s*선행(?:\s*이슈)?\s*:?\s*$/;
const SOFT_INLINE=/추천\s*선행\s*(?:이슈)?\s*[:：]\s*(.+)/;
function refs(text,out){
  for(const m of text.matchAll(/(?:^|[^\w&\/])#(\d+)\b/g))out.add(+m[1]);
  const esc=repo.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  for(const m of text.matchAll(new RegExp('github\\.com/'+esc+'/issues/(\\d+)','gi')))out.add(+m[1]);
}
function parseRefs(body,self,head,inline){
  const out=new Set();let inSection=false;
  for(const raw of (body||'').split(/\r?\n/)){
    const line=raw.trim();
    if(/^#{1,6}\s/.test(line)){inSection=head.test(line);continue}
    if(inSection)refs(line,out);
    if(inline!==SOFT_INLINE&&SOFT_INLINE.test(line))continue;  // 「추천 선행: #7」을 선행으로 읽지 않는다
    const m=line.match(inline);if(m)refs(m[1],out);
  }
  out.delete(self);return [...out];
}
const parseDeps=(body,self)=>parseRefs(body,self,DEP_HEAD,DEP_INLINE);
// 선행에도 적혀 있으면 선행으로만 본다
const parseSoft=(body,self)=>{const hard=parseDeps(body,self);return parseRefs(body,self,SOFT_HEAD,SOFT_INLINE).filter(n=>!hard.includes(n))};
const deps=i=>Array.isArray(i.d)?i.d:(i.d=parseDeps(i.body,i.number));
const softLeft=(i,m)=>(i.o||[]).filter(n=>!completed(m.get(n)));  // 추천 선행 가운데 아직 안 끝난 것
const slim=i=>({number:i.number,title:i.title||'',state:i.state,state_reason:i.state_reason,d:parseDeps(i.body,i.number),o:parseSoft(i.body,i.number),
  assignees:(i.assignees||[]).map(a=>({login:a.login,avatar_url:a.avatar_url})),labels:(i.labels||[]).map(l=>typeof l==='string'?l:l.name)});

// ---------- 담당자 = 노선 ----------
const assignees=i=>(i.assignees||[]).map(a=>a.login);
const group=i=>{const a=assignees(i);return a.length?a:['?']};
const owner=i=>group(i)[0];
function computePeople(){
  avatars.clear();const stat=new Map();
  for(const i of list){
    for(const a of i.assignees||[])if(a.avatar_url&&!avatars.has(a.login))avatars.set(a.login,a.avatar_url);
    for(const k of assignees(i)){const s=stat.get(k)||{open:0,total:0};s.total++;if(i.state==='open')s.open++;stat.set(k,s)}
  }
  people=[...stat.keys()].sort((a,b)=>stat.get(b).open-stat.get(a).open||stat.get(b).total-stat.get(a).total||a.localeCompare(b));
  // 같은 사람은 늘 같은 색: 아이디로 자리를 정하고, 겹치면 다음 빈 색으로 (사람 수가 색보다 많으면 다시 처음부터)
  palette={'?':'#A3A0B5'};const used=new Set();
  for(const k of [...people].sort()){
    let h=0;for(const c of k.toLowerCase())h=(h*31+c.charCodeAt(0))>>>0;
    const size=people.length<=7?7:COLORS.length;  // 7명까지는 서로 잘 구분되는 기본 7색만
    let n=h%size;if(used.size<size)while(used.has(n))n=(n+1)%size;
    used.add(n);palette[k]=COLORS[n];
  }
}

// ---------- 상태 ----------
const byId=()=>new Map(list.map(i=>[i.number,i]));
const states={work:'진행 중',ready:'바로 시작',mock:'목으로 시작 가능',blocked:'기다리는 중',unknown:'선행 확인 필요',done:'완료',closed:'닫힘'};
const ORDER=['done','work','mock','ready','unknown','blocked'];
const code=i=>'#'+i.number;
const bare=i=>i.title.replace(/^\[[^\]]+\]\s*/,'')||i.title;
const completed=i=>i?.state==='closed';
const labels=i=>(i.labels||[]).map(x=>typeof x==='string'?x:x.name).join(' ');
// 이 이슈를 닫겠다고 적은 열린 PR (Closes #번호). 여러 개면 가장 최신(번호가 가장 큰) 하나만 보여 준다
const openPrs=i=>(i.w||[]).filter(x=>x.pr).sort((a,b)=>b.pr-a.pr);
const prText=i=>{const x=openPrs(i)[0];return x?'PR #'+x.pr+(x.draft?' (초안)':''):''};
const stateText=(i,ph)=>states[ph]+(ph==='work'&&prText(i)?' · '+prText(i):'');
const workWhy=i=>{const w=i.w||[],pr=prText(i),br=w.find(x=>x.br);
  return pr?pr+' 열림':br?'브랜치 '+br.br:/in.progress|in.review|wip|doing|진행 중|진행중|리뷰 중/i.test(labels(i))?'GitHub 「진행 중」 라벨':''};
const contract=i=>/mock.ready|contract.ready|목으로 시작|계약 확정/i.test(labels(i));
function phase(i,m){
  if(i.state==='closed')return 'done';
  if(workWhy(i))return 'work';
  const pending=deps(i).map(n=>m.get(n)).filter(x=>!completed(x));
  if(pending.length){
    if(contract(i)&&pending.every(x=>x?.state==='open'))return 'mock';
    if(pending.some(x=>x?.state==='open'))return 'blocked';
    return 'unknown';
  }
  return 'ready';
}
