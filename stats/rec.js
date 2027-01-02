/* 영상 보며 기록: 경기분석 앱(원본 그대로)의 함수에 영상 컷을 붙임. 확인한 컷만 기록이 되고, 초안은 기록·리포트에 안 들어감 */
(async()=>{
const JOB=new URLSearchParams(location.search).get("j")||"",V={i:0,team:null,wait:null,unk:false,last:null,undo:[],free:false,ed:false,P:null,rdy:false,pick:{A:[],B:[]}};
const NAME={score:"득점",to:"턴오버",err:"실책",o:"턴오버나 실책",k:"공격 이어짐",x:"공격 · 시간 종료","?":"결과는 직접 골라 주세요"},tm=x=>`${Math.floor(x/60)}:${String(x%60).padStart(2,"0")}`,CUT=()=>G.vid.cuts[V.i];
KINDS.to.splice(0,99,"백코트","12초","40초","8초 드리블","8초 키","8초 인바운더","아웃오브바운드","아웃앤인","팁오프","피지컬","헬드볼","공격파울"); // 대표님이 정한 턴오버 종류 (12-29)
const mainEl=$("#inputView .mainCol"),box=document.createElement("section");box.id="vid";mainEl.before(box);
const fail=t=>{box.innerHTML="";const p=document.createElement("p");p.textContent=t;box.append(p)};
let J,ROS={};
/* 사이트(video.html): 컷 시간표를 주소(#job=)·이 브라우저·사이트 파일 순서로 찾음. 주소로 온 것은 숫자와 정해진 글자만 받음 */
const SITE=/\/video\.html$/.test(location.pathname);
const okJob=j=>{const n=(x,a,b)=>typeof x==="number"&&isFinite(x)&&x>=a&&x<=b,hex=x=>/^#[0-9a-f]{6}$/i.test(x),z=x=>x==null||n(x,-9,9999);
  return !!(j&&/^[\w-]{11}_\d+_\d+$/.test(j.id)&&j.v===j.id.slice(0,11)&&Array.isArray(j.cuts)&&j.cuts.length&&j.cuts.length<400&&Array.isArray(j.chips)&&j.chips.length===2&&j.chips.every(hex)
    &&j.cuts.every(c=>Array.isArray(c)&&c.length===10&&n(c[0],0,4e4)&&n(c[1],0,4e4)&&["a","b"].includes(c[2])&&typeof c[3]==="boolean"&&/^(g|to|err|o|k|x|\?)$/.test(c[4])&&typeof c[5]==="boolean"&&n(c[6],1,9)&&z(c[7])&&z(c[8])&&(c[9]===null||JSON.stringify(c[9]).length<99&&!/[<>"'&]/.test(JSON.stringify(c[9]))))
    &&(j.ros==null||["A","B"].every(t=>Array.isArray(j.ros[t])&&j.ros[t].length<=20&&j.ros[t].every(p=>p&&/^\d{1,2}$/.test(p.no)&&typeof p.name==="string"&&p.name.length<25&&!/[<>"'&]/.test(p.name)&&n(p.cls,.5,3.5)&&p.cls*2%1===0)))
    &&["nNA","nNB"].every(k=>!j[k]||typeof j[k]==="string"&&j[k].length<13))};
const siteJob=async()=>{
  const m=location.hash.match(/^#job=([\w-]+)$/);
  if(m){try{const j=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0))));if(okJob(j)){localStorage.setItem("wr-job:"+j.id,JSON.stringify(j));location.replace("video.html?j="+j.id);return new Promise(()=>{})}}catch(e){}return null}
  if(!/^[\w-]{11}_\d+_\d+$/.test(JOB))return null;
  let j=null;try{j=JSON.parse(localStorage.getItem("wr-job:"+JOB))}catch(e){}
  if(!okJob(j)){try{const x=await fetch("vid/"+JOB+".json");j=x.ok?await x.json():null}catch(e){j=null}}
  return okJob(j)?j:null};
if(SITE){J=await siteJob();if(!J){document.body.classList.add("novid");return (()=>{fail("이 영상은 아직 컷이 없어요. ");const a=document.createElement("a");a.href="./";a.textContent="첫 화면에서 링크 다시 넣기";box.lastChild.append(a)})()}}else
try{J=(await (await fetch("/api/jobs")).json()).find(j=>j.id===JOB&&j.state==="done"&&j.board&&j.cuts[0].length>6);ROS=await (await fetch("/api/rosters")).json()}catch(e){return fail("분석 프로그램이 꺼져 있어요. 김비서에게 켜 달라고 해 주세요.")}
if(!J)return fail("이 영상은 아직 기록할 수 없어요. 「새 영상 분석」에서 다시 골라 주세요.");

/* ── 경기 만들기 (한 번만) ── */
if(!SITE)if(!loadIndex().length||(loadIndex().length===1&&!G.vid&&!G.events.length&&Date.now()-G.created<60000)){Store.del(K_GAME(G.id));Store.set(K_INDEX,[]);TEAMS=[];saveTeams()} // 앱이 처음 켜질 때 만든 빈 예시
const mk=T=>J.cuts.map(([s,e,d,t,w,q,p,c0,c1,cs])=>({s,e,p,c0,c1,cs,steps:[...(t?[{t:other(T(d)),r:"err",q:true}]:[]),{t:T(d),r:w==="g"?"score":w,q}]}));
let g=allGames().find(x=>x.vid&&x.vid.job===JOB);
if(!g){
  let f=SITE?{nNA:J.nNA,nNB:J.nNB,nCA:J.nCA,nCB:J.nCB}:{};if(!SITE)try{f=JSON.parse(localStorage.getItem("wr-new:"+JOB)||"{}")}catch(e){}
  const rgb=x=>[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)),far=(x,y)=>rgb(x).reduce((n,v,i)=>n+(v-rgb(y)[i])**2,0),cA=f.nCA||J.chips[0],cB=f.nCB||J.chips[1];
  const sw=!J.left&&far(cA,J.chips[1])+far(cB,J.chips[0])<far(cA,J.chips[0])+far(cB,J.chips[1]),T=x=>(x==="a")!==sw?"A":"B";
  g=newGame();g.date="";g.name="영상 기록";
  [["A",f.nNA||"A팀"],["B",f.nNB||"B팀"]].forEach(([t,n])=>{let m=TEAMS.find(x=>x.name===n);if(!m)m=mkTeam(n,(ROS[n]||[]).slice().sort((a,b)=>b.cls-a.cls).map(p=>mkPlayer(p)));g.teams[t]={id:m.id,name:n};g.roster[t]=m.players.filter(p=>!p.hidden&&p.no!=="").slice(0,12).map(slotOf);g.starters[t]=g.roster[t].slice(0,4).map((p,i)=>i)});
  g.vid={job:JOB,v:J.v,i:0,skip:{},st:false,cuts:mk(T),ver:J.ver||0,sw};
  g.jump=g.vid.cuts[0].steps[0].t;saveTeams();saveGameObj(g);
}

/* 노트북 화면(/rec)은 찾아 둔 명단을 바로 읽음 */
if(!SITE&&!J.ros&&["A","B"].some(t=>!g.roster[t].length))try{const R=(await (await fetch("/api/gamerosters")).json())[J.v],k=t=>g.teams[t].name.toLowerCase().replace(/\s/g,"");if(R&&(R[k("A")]||R[k("B")]))J.ros={A:R[k("A")]||[],B:R[k("B")]||[]}}catch(e){}
/* 노트북이 명단을 같이 보냈으면: 그 팀 명단이 비어 있을 때만 채움. 직접 넣은 명단과 기록은 안 건드림 (2027-01-01) */
if(J.ros){let ch=0;["A","B"].forEach(t=>{const L=J.ros[t],m=TEAMS.find(x=>x.id===g.teams[t].id);if(!L.length||!m||g.events.length||g.roster[t].length)return;
    if(!m.players.some(p=>!p.hidden&&p.no!==""))m.players=L.map(p=>mkPlayer({no:p.no,name:p.name,cls:p.cls,f:!!p.f,o:!!p.o}));
    const P=m.players.filter(p=>!p.hidden&&p.no!=="").slice(0,12),st=L.filter(p=>p.st).map(p=>p.no),I=P.map((p,i)=>i);
    g.roster[t]=P.map(slotOf);g.starters[t]=[...I.filter(i=>st.includes(P[i].no)),...I.filter(i=>!st.includes(P[i].no))].slice(0,4);ch=1});
  if(ch){saveTeams();saveGameObj(g)}}

/* 컷을 더 정확히 다시 읽었으면 바꿔 넣음. 이미 한 기록은 시간이 겹치는 컷으로 옮기고, 직접 고친 컷이 있으면 그대로 둠 */
if((g.vid.ver||0)<(J.ver||0)&&!g.vid.cuts.some(c=>c.o)&&!g.vid.ed){
  const O=g.vid.cuts,sw=g.vid.sw!=null?g.vid.sw:(J.cuts[0][3]?null:(J.cuts[0][2]==="a")!==(O[0].steps[0].t==="A"));
  if(sw!=null){const N=mk(x=>(x==="a")!==sw?"A":"B"),to=k=>{const c=O[k];let m=0,b=-9;N.forEach((n,j)=>{const v=Math.min(n.e,c.e)-Math.max(n.s,c.s);if(v>b){b=v;m=j}});return m};
    [g.events,g.wiped?g.wiped.events:[]].forEach(L=>L.forEach(e=>{if(e.cut!=null){const k=to(e.cut);if(e.time===O[e.cut].c1)e.time=N[k].c1;e.cut=k}}));
    const sk={};Object.keys(g.vid.skip).forEach(k=>sk[to(+k)]=1);g.vid.skip=sk;g.vid.i=to(g.vid.i||0);g.vid.cuts=N;g.vid.ver=J.ver;g.vid.sw=sw;saveGameObj(g)}
}

/* 직접 고친 컷이 있으면: 손댄 마지막 컷까지는 그대로 두고, 아직 안 한 뒤쪽만 새로 읽은 컷으로 */
else if((g.vid.ver||0)<(J.ver||0)&&g.vid.sw!=null){
  const O=g.vid.cuts,sw=g.vid.sw,k=Math.max(g.vid.i||0,...Object.keys(g.vid.skip).map(Number),...O.map((c,i)=>c.o?i:0),...[g.events,g.wiped?g.wiped.events:[]].flat().map(e=>e.cut!=null?e.cut:0));
  g.vid.cuts=[...O.slice(0,k+1),...mk(x=>(x==="a")!==sw?"A":"B").filter(n=>n.s>=O[k].e-1)];g.vid.ver=J.ver;saveGameObj(g)}

/* 분석이 초안(누가 어떻게 끝냈나)을 바로잡았으면, 손대지 않은 컷의 초안만 새것으로. 기록은 그대로 */
{const O=g.vid.cuts,sw=g.vid.sw;
  if(sw!=null){let ch=0;mk(x=>(x==="a")!==sw?"A":"B").forEach(n=>{const c=O.find(c=>!c.o&&c.s===n.s&&c.e===n.e);if(c&&JSON.stringify(c.steps)!==JSON.stringify(n.steps)){c.steps=n.steps;ch=1}});if(ch)saveGameObj(g)}}

/* ── 컷 상태 ── */
const lastP=i=>{const n=G.vid.cuts[i+1];return !n||n.p!==G.vid.cuts[i].p}; // 피리어드 마지막 컷
const evs=i=>G.events.filter(e=>e.cut===i&&!e.auto);
const nEnd=i=>evs(i).filter(e=>ENDS.includes(e.res)).length;
const isDone=i=>{const l=evs(i),c=G.vid.cuts[i];const goal=c.steps[c.steps.length-1].r==="score",sc=l.filter(e=>e.res==="score").length;return !!G.vid.skip[i]||nEnd(i)>=c.steps.length||(sc&&sc>=c.steps.filter(s=>s.r==="score").length)||(!goal&&l.some(e=>!e.pre&&["dfoul","held","tout","tip"].includes(e.res)))};
const step=()=>{const c=CUT();return c.steps[Math.min(nEnd(V.i),c.steps.length-1)]};
const on=()=>!!(G&&G.vid);
document.addEventListener("wr-lock",()=>stop()); // 다른 탭이 이어받으면 영상도 멈춤

/* ── 앱 함수에 붙이기 ── */
const o={annotate,cur,insIndex,record,save,render,backspace,result,selTools,loadGame,enterTime,autoTimeOk};
insIndex=()=>{if(!on())return o.insIndex();let i=0;const fr=(V.pre||ui.modal&&ui.modal.type==="sub"&&!(gapOf(V.i)<GAP&&V.i+1<G.vid.cuts.length&&gapOf(V.i+1)>=GAP))&&isDone(V.i); // 이미 적은 컷에 나중에 넣는 교체는 그 컷 기록 앞에 (컷 앞 멈춘 시간에 한 교체)
  for(;i<G.events.length;i++){const e=G.events[i];if(e.period>G.period||(e.period===G.period&&e.cut!=null&&(e.cut>V.i||(fr&&e.cut===V.i&&e.res!=="sub"))))break}return i};
/* 교체를 뒤늦게 넣어서, 코트에 없는 선수로 남은 기록 */
const ghosts=()=>{const L=[];seats(G.events.length,(i,c)=>{const e=G.events[i];if(e.cut==null||!TX0.includes(e.res))return;if((e.pidx!=null&&!c[e.pteam].includes(e.pidx))||(e.pass||[]).some(p=>!c[e.team].includes(p)))L.push(e.cut)});return [...new Set(L)]};
/* 코트 자리: 끌어서 바꾼 순서를 나온 4명(라인업)마다 기억. 자리만 바뀌고 기록의 선수는 그대로 */
const lkey=(t,c)=>c.map(i=>(G.roster[t][i]||{}).pid).sort().join(","),fit=(t,c)=>{const p=((G.vid.pos||{})[t]||{})[lkey(t,c)];if(!p)return c;const n=p.map(x=>c.find(i=>G.roster[t][i].pid===x));return n.includes(undefined)?c:n};
function seats(stop,cb){const c={A:fit("A",G.starters.A.slice()),B:fit("B",G.starters.B.slice())};
  for(let i=0;i<stop;i++){const e=G.events[i];if(e.res==="sub"){const t=e.pteam,k=c[t].indexOf(e.subOut);if(k>=0){c[t]=c[t].slice();c[t][k]=e.subIn;c[t]=fit(t,c[t])}}if(cb)cb(i,c)}return c}
function swapSeat(t,a,b){const c=cur().court[t].slice();[c[a],c[b]]=[c[b],c[a]];const p=G.vid.pos=G.vid.pos||{A:{},B:{}};p[t][lkey(t,c)]=c.map(i=>G.roster[t][i].pid);
  ui.touches.forEach(z=>{if(z.t===t)z.i=z.i===a?b:z.i===b?a:z.i});save();render()}
annotate=()=>{const l=o.annotate();if(on())seats(G.events.length,(i,c)=>{if(l[i])l[i].court={A:c.A.slice(),B:c.B.slice()}});return l};
cur=()=>{const s=o.cur();if(on()){s.court=seats(insIndex());if(V.team)s.poss=V.team}return s};
autoTimeOk=()=>on()?false:o.autoTimeOk();
/* 앱이 아는 공격 순서와 영상이 다르면 「공격 수정」 줄을 알아서 넣고 뺌 (통계엔 안 들어감) */
function norm(){
  const out=[];let poss=G.jump||"A",arrow=other(poss),p=1;
  for(const e of G.events.filter(e=>!e.auto)){
    if(e.res==="to"){if(e.kind==="헬드볼")e.held=true;else delete e.held} // 헬드볼 턴오버면 화살표도 뒤집힘
    while(p<e.period){p++;poss=arrow;arrow=other(arrow)}
    if(e.by&&e.res!=="err")delete e.by; // 결과를 바꾸면 패스컷·볼스틸도 빠짐
    if((ENDS.includes(e.res)||["dfoul","held","tout","tip"].includes(e.res))&&e.team!==poss){out.push({id:uid(),period:e.period,time:null,res:"poss",team:poss,pteam:poss,pidx:null,kind:"",pass:[],pm:G.passMode,src:"영상",cut:e.cut,auto:1});poss=other(poss)}
    out.push(e);if(SWITCH[e.res])poss=other(poss);if(e.res==="held"||e.held||e.res==="arrow")arrow=other(arrow)}
  G.events=out}
save=()=>{if(on()){if(V.sk&&!G.wiped&&G.events.length){G.vid.skip=V.sk;V.sk=null} // 비운 기록 되돌리기
  if(!G.jump){V.sk=G.vid.skip;G.jump=G.vid.cuts[0].steps[0].t;G.vid.skip={};V.i=G.vid.i=0;V.team=G.jump;V.wait=null;at(pS())} // 「처음부터 새로하기」
  norm()}o.save()};
record=ev=>{
  if(!on())return o.record(ev);
  if(ev.res==="poss"){V.team=other(V.team);ui.touches=[];render();return null}
  if(ENDS.includes(ev.res)&&nEnd(V.i)>=CUT().steps.length&&evs(V.i).some(e=>e.res===ev.res&&e.pteam===ev.pteam&&e.pidx===ev.pidx)){ui.touches=[];V.unk=false;render();setTimeout(()=>toast("이 컷에 이미 같은 기록이 있어서 안 넣었어요",true),0);return evs(V.i).pop()} // 다시 보다가 두 번 누른 것
  const c=CUT();if(ev.res!=="tout")V.pre=false;if(V.pre)ev={...ev,pre:1,team:c.steps[0].t,pass:[]}; // 컷 앞 멈춘 시간의 타임아웃
  ui.pendingTime=ev.res==="sub"?null:V.pre?c.c0:ev.res==="err"&&c.cs!=null&&nEnd(V.i)===0?c.cs:c.c1;
  V.sk=null;V.undo=[];const ask=V.unk||ev.res==="to"||ev.res==="err",e=o.record({...ev,src:"영상",cut:V.i});V.last=e.id;V.unk=false;V.df=null;V.pre=false;if(e.pidx!=null&&TX0.includes(e.res)&&(e.pass||[]).length)setTimeout(()=>toast(line(e,true)),0); // 턴오버·실책은 선수 다음에 종류를 고름
  if(V.saw===V.i&&TX0.includes(e.res)&&needS(V.i))CUT().ns=1; // 앞 장면을 보고 그대로 기록 = 교체 없음
  if(e.res==="sub"){const g=ghosts();if(g.length)setTimeout(()=>toast(`교체를 넣었어요. 컷 ${g.slice(0,5).map(k=>k+1).join(", ")}${g.length>5?" 등 "+g.length+"개":""} 기록에 코트에 없는 선수가 있어요`,true),0)}
  if(ask&&KINDS[e.res]&&!e.kind)V.wait=e.id;else if(e.res!=="sub"&&!e.pre)next();
  render();return e};
result=r=>{if(on()){V.df=null;V.pre=r==="tout"&&needT(V.i)&&!ui.touches.length&&!V.unk}if(on()&&V.wait&&r!=="back"){V.wait=null;ui.sel=null;if(isDone(V.i)){next();return}}
  if(on()&&V.unk&&RESULTS.includes(r)){const pt=r==="dfoul"?other(V.team):V.team;record({res:r,team:V.team,pteam:pt,pidx:null,pass:[],kind:""});toast(G.teams[pt].name+" "+RES[r]+" · 선수 모름");return}
  o.result(r)};
backspace=()=>{if(!on())return o.backspace();if(V.df){V.df=V.df.k?{}:null;return render()}
  if(ui.sub||ui.touches.length)return o.backspace();if(V.unk){V.unk=false;return render()}V.undo=[];
  let e=evs(V.i).pop();if(!e&&G.vid.skip[V.i]){delete G.vid.skip[V.i];save();return render()}
  if(!e){e=G.events.find(x=>x.id===V.last)||evs(V.i-1).pop();if(!e&&G.vid.skip[V.i-1]){delete G.vid.skip[V.i-1];return go(V.i-1,true)}if(!e)return toast("지울 기록이 없어요");go(e.cut,false)}
  V.wait=null;V.team=e.team;delEvent(G.events.indexOf(e));V.team=ui.touches.length?e.team:step().t;render()};
enterTime=()=>{if(!on())return o.enterTime();if(V.wait){V.wait=null;ui.sel=null;return next()}
  const s=step();if(s.r==="k"||s.r==="x")return skip();if(s.r==="score")return result("score");if(s.r==="err")return result("err");toast(s.r==="?"?"결과를 골라 주세요":"턴오버(7)인지 실책(8)인지 골라 주세요",true)};
selTools=e=>{const h=o.selTools(e);return e.cut==null||!on()?h:h.replace('<div class="selTools">',`<div class="selTools"><button class="fx" data-vcut="${e.cut}">▶ 이 장면</button>`)};
loadGame=id=>{const r=o.loadGame(id);if(r){box.hidden=!on();if(on()&&G.vid.job!==JOB)location.search="?j="+G.vid.job;else if(on())go(G.vid.i,false)}return r};

/* ── 움직이기 ── */
/* 재생은 컷보다 앞 2.5초, 뒤 2초 넉넉히 (옆 컷과 가까우면 최소 1초). 컷 고치는 중에는 컷 그대로 */
/* 컷 사이 = 잘려 나간 멈춘 시간. 교체가 거의 여기서 나와서 「앞 장면」으로 봄 (2027-01-01 대표님). 90초 넘으면 마지막 60초만 */
const GAP=15,gapOf=i=>{const L=G.vid.cuts;return i>0?Math.max(0,L[i].s-L[i-1].e):0},gapS=i=>gapOf(i)>90?G.vid.cuts[i].s-60:G.vid.cuts[i-1].e,rate=()=>V.P.setPlaybackRate(V.slow?.5:1);
/* 점수판 아래 큰 경고: 앞이 오래 멈췄고 교체 기록이 없는 컷. 이미 적은 컷에도 뜸 (2027-01-01 대표님). 교체를 넣거나 「교체 없음」(cut.ns)이면 사라짐 */
/* 앞 컷에 적은 교체도 인정: 앞 컷의 앞이 안 멈췄으면 이 멈춤에서 한 교체. 넣는 자리도 앞 컷 기록 뒤로 (2027-01-01 대표님, 3P 4:18) */
/* 60초 넘게 멈췄으면 벤치 타임아웃도 적으라고 알림(cut.nt = 타임아웃 없음). 앞 컷 끝에 적어 둔 것도 인정. 쿼터 사이는 빼고 */
const LONG=60,END_=["score","to","err","dfoul","held","tip"],after=(i,r)=>{if(i<1)return false;const L=evs(i-1);if(r==="sub"&&gapOf(i-1)<GAP&&L.some(e=>e.res==="sub"))return true;const k=L.findLastIndex(e=>END_.includes(e.res)||(r==="sub"&&e.res==="tout"&&!e.pre));return (r==="sub"&&k<0?[]:L.slice(k+1)).some(e=>e.res===r&&!e.pre)}, // 앞 컷이 끝난 뒤에 적은 것
  has=(i,r)=>evs(i).some(e=>e.res===r)||after(i,r),
  /* 시계가 안 흐르고 결과도 없는 짧은 컷은 앞뒤 멈춤이 한 번의 멈춤: 교체를 그 앞, 그 컷, 그 뒤 어디에 적어도 인정 */
  dead=i=>{const c=G.vid.cuts[i];return !!c&&Math.abs(c.c0-c.c1)<=1&&!evs(i).some(e=>END_.includes(e.res))},
  subB=i=>has(i,"sub")||(i>0&&dead(i-1)&&subB(i-1)),subF=i=>dead(i)&&i+1<G.vid.cuts.length&&(evs(i+1).some(e=>e.res==="sub")||subF(i+1)),
  needS=i=>gapOf(i)>=GAP&&!G.vid.cuts[i].ns&&!subB(i)&&!subF(i),
  needT=i=>gapOf(i)>=LONG&&G.vid.cuts[i].p===G.vid.cuts[i-1].p&&!G.vid.cuts[i].nt&&!has(i,"tout"),need=i=>needS(i)||needT(i);
const warn=i=>{if(!G.vid.st||V.ed)return "";const C=G.vid.cuts,L=C.map((c,k)=>k).filter(k=>k!==i&&isDone(k)&&need(k)),
    more=L.length?`<button class="vmore" data-vwarn="${L.find(k=>k>i)??L[0]}">지나간 컷 중 확인할 곳 <b>${L.length}</b> ▶</button>`:"";
  if(!need(i))return more;const saw=V.saw===i,T=needT(i),S=needS(i),sec=Math.round(gapOf(i));
  if(T||(gapOf(i)>=LONG&&C[i].p===C[i-1].p))return `<div class="vwarn col" role="status"><p><b>${T?S?"⚠ 벤치 타임아웃일 수 있어요":"벤치 타임아웃도 있었나요?":"선수 교체도 있었나요?"}</b><small>${sec}초 멈췄어요.${T&&S?" 타임아웃을 적고 교체도 확인하세요.":""}</small></p><div>${saw?"":`<button class="vb" data-v="gap">앞 장면 ${K("A")}</button>`}${T?`<button class="vb" data-res="tout">타임아웃 ${K("3")}</button>`:""}${S?`<button class="vb" data-v="sub">교체 ${K("6")}</button>`:""}<button class="vb" data-v="nosub">없음 ${K("N")}</button></div></div>`+more;
  return `<div class="vwarn" role="status"><p><b>${saw?"교체가 보였나요?":"⚠ 교체했을 수 있어요"}</b><small>${C[i].p!==C[i-1].p?"쿼터가 바뀌었어요":`이 컷 앞에 ${Math.round(gapOf(i))}초 멈췄어요`}</small></p><div>${saw?`<button class="vb" data-v="sub">교체 ${K("6")}</button><button class="vb" data-v="nosub">없음 ${K("N")}</button>`:`<button class="vb" data-v="gap">앞 장면 보기 ${K("A")}</button>`}</div></div>`+more};
const PRE=2.5,POST=2,pS=(i=V.i)=>{const L=G.vid.cuts,c=L[i],p=L[i-1];return V.ed?c.s:Math.max(0,c.s-PRE,p?Math.min(p.e,c.s-1):0)},pE=(i=V.i)=>{const L=G.vid.cuts,c=L[i],n=L[i+1];return V.ed?c.e:Math.min(c.e+POST,n?Math.max(n.s,c.e+1):1e9)};
/* 지금 볼 가진 팀: 끝난 컷이면 마지막 기록 다음 팀 */
const poss=()=>{const e=evs(V.i).filter(e=>e.res!=="sub"&&e.res!=="arrow").pop();return e&&isDone(V.i)&&!G.vid.skip[V.i]?(SWITCH[e.res]?other(e.team):e.team):step().t};
const at=t=>{if(V.rdy)V.P.seekTo(Math.max(0,t),true)},play=()=>{if(V.rdy)V.P.playVideo()},stop=()=>{if(V.rdy)V.P.pauseVideo()};
function go(i,run){V.i=Math.max(0,Math.min(G.vid.cuts.length-1,i));const c=CUT();G.vid.i=V.i;if(G.vid.back===V.i)delete G.vid.back;G.period=c.p;V.wait=null;V.unk=false;V.df=null;V.pre=false;V.free=false;Object.assign(ui,{touches:[],sub:null,sel:null,pendingTime:null,timeLocked:false});
  V.more=false;V.team=poss();at(pS());V.moved=Date.now();if(run)play();else stop();save();render()}
function next(){if(V.more||!isDone(V.i)){V.more=false;V.team=poss();return render()}
  if(V.i===G.vid.cuts.length-1){stop();toast("마지막 컷까지 봤어요");return render()}go(V.i+1,true)}
function skip(){V.undo=[];if(!evs(V.i).length)G.vid.skip[V.i]=1;if(V.i===G.vid.cuts.length-1){stop();save();return render()}go(V.i+1,true)}
setInterval(()=>{if(!V.rdy||!on())return;const s=V.P.getPlayerState();if(ui.tab!=="input"||ui.modal&&ui.modal.type!=="pick"){if(s===1)stop();return}
  if(s===1&&!V.free&&Date.now()-V.moved>1200&&V.P.getCurrentTime()>=pE()){stop()}if(V.gap!=null&&Date.now()-V.moved>1200&&(V.gap!==V.i||V.P.getCurrentTime()>=CUT().s-1||V.P.getCurrentTime()<gapS(V.i)-3)){V.gap=null;rate()}const b=box.querySelector("[data-v=play] span");if(b)b.textContent=s===1?"멈춤":"재생";const w=$("#vNow");if(w){const t=V.P.getCurrentTime(),c=CUT();w.textContent=`지금 ${hms(t)} · `+(t<c.s-.05?`컷 시작 ${(c.s-t).toFixed(1)}초 전`:t>c.e+.05?`컷 끝나고 ${(t-c.e).toFixed(1)}초`:`컷 안 ${(t-c.s).toFixed(1)}초`)}},150);

/* ── 컷 고치기 ── */
const hms=t=>`${Math.floor(t/3600)}:${String(Math.floor(t/60)%60).padStart(2,"0")}:${String(Math.floor(t%60)).padStart(2,"0")}`;
const org=c=>c.o||(c.o=[c.s,c.e,c.c0,c.c1]),clk=(c,t)=>{const[a,b,x,y]=org(c);return Math.round(x+(y-x)*Math.max(0,Math.min(1,(t-a)/(b-a))))};
const both=()=>[G.events,...(G.wiped?[G.wiped.events]:[])],rekey=(m,f,d)=>{const n={};Object.keys(m||{}).forEach(k=>n[+k>=f?+k+d:k]=1);return n};
function shift(f,d){both().forEach(L=>L.forEach(e=>{if(e.cut!=null&&e.cut>=f)e.cut+=d}));G.vid.skip=rekey(G.vid.skip,f,d);if(G.vid.back>=f)G.vid.back+=d;if(V.sk)V.sk=rekey(V.sk,f,d)}
function snap(){G.vid.ed=1;const m={};both().forEach((L,n)=>L.forEach(e=>m[n+e.id]=[e.cut,e.time]));V.undo.push(JSON.stringify({cuts:G.vid.cuts,skip:G.vid.skip,sk:V.sk||null,i:V.i,back:G.vid.back,m}))}
function fix(op){
  const L=G.vid.cuts,i=V.i,c=CUT(),pv=L[i-1],nx=L[i+1],t=V.rdy?V.P.getCurrentTime():c.s,no_=m=>toast(m,true);
  if(op==="undo"){const u=V.undo.pop();if(!u)return;const x=JSON.parse(u);G.vid.cuts=x.cuts;G.vid.skip=x.skip;if(x.back!=null)G.vid.back=x.back;else delete G.vid.back;V.sk=x.sk;both().forEach((l,n)=>l.forEach(e=>{const a=x.m[n+e.id];if(a){e.cut=a[0];e.time=a[1]}}));go(x.i,false);return toast("컷을 되돌렸어요")}
  if(op[0]==="s"||op[0]==="e"){
    const st=op[0]==="s",lo=pv?Math.min(pv.e,c.s):0,hi=nx?Math.max(nx.s,c.e):c.e+60,cur=st?c.s:c.e,w=op[1]==="n"?t:cur+(op[1]==="+"?1:-1),v=st?Math.max(lo,Math.min(c.e-1,w)):Math.min(hi,Math.max(c.s+1,w));
    if(op[1]==="n"&&Math.abs(v-w)>.05)return no_(st?"시작은 앞 컷 뒤, 이 컷 끝보다 앞이어야 해요":"끝은 이 컷 시작 뒤, 다음 컷보다 앞이어야 해요");
    if(Math.abs(v-cur)<.05)return no_("옆 컷과 붙어 있어서 더 못 움직여요");
    snap();const o1=c.c1;org(c);if(st){c.s=v;c.c0=clk(c,v)}else{c.e=v;c.c1=clk(c,v);G.events.forEach(e=>{if(e.cut===i&&e.time===o1)e.time=c.c1})}
    V.free=false;V.moved=Date.now();at(st?c.s:Math.max(c.s,c.e-3));play();save();return render()}
  if(op==="cut"){if(t<c.s+1||t>c.e-1)return no_("나눌 곳에서 영상을 멈춘 뒤 누르세요 (시작·끝에서 1초 넘게 떨어져야 해요)");
    snap();org(c);const k=clk(c,t),two=c.steps.length>1,a={...c,e:t,c1:k,cs:null,steps:two?c.steps.slice(0,1):[{t:c.steps[0].t,r:"?",q:true}]},b={...c,s:t,c0:k,cs:null,steps:two?c.steps.slice(1):c.steps};a.o=[a.s,a.e,a.c0,a.c1];b.o=[b.s,b.e,b.c0,b.c1];
    const mine=evs(i);delete G.vid.skip[i];shift(i+1,1);let first=two;mine.forEach(e=>{if(first){if(ENDS.includes(e.res))first=false}else e.cut=i+1});
    L.splice(i,1,a,b);go(i,true);return toast(`컷 ${i+1}, ${i+2}로 나눴어요`)}
  if(op==="joinp"){if(!pv||pv.p!==c.p)return no_("같은 쿼터의 앞 컷이 없어요");V.i--;return fix("join")}
  if(op==="join"){if(!nx||nx.p!==c.p)return no_("같은 쿼터의 다음 컷이 없어요");const z=c.steps[c.steps.length-1];
    snap();const sk=G.vid.skip[i]&&G.vid.skip[i+1],same=z.r!=="score"&&z.t===nx.steps[0].t;delete G.vid.skip[i];delete G.vid.skip[i+1];shift(i+1,-1);if(sk)G.vid.skip[i]=1;
    L.splice(i,2,{s:c.s,e:nx.e,p:c.p,c0:c.c0,c1:nx.c1,cs:same?nx.cs:c.c1,steps:same?[...c.steps.slice(0,-1),...nx.steps]:[...c.steps.slice(0,-1),z.r==="score"?z:{t:z.t,r:"err",q:true},...nx.steps]});go(i,true);return toast(`두 컷을 합쳤어요 (컷 ${i+1})`)}
  if(op==="del"){if(evs(i).length)return no_("이 컷에 기록이 있어요. 「컷 고치기」를 닫고 ✕로 기록부터 지워 주세요");if(L.length<2)return;
    snap();delete G.vid.skip[i];shift(i+1,-1);L.splice(i,1);go(Math.min(i,L.length-1),false);return toast("컷을 뺐어요. 「되돌리기」로 살릴 수 있어요")}
  if(op==="add"){if(L.some(x=>t>=x.s&&t<x.e))return no_("여기는 이미 컷이에요. 나누려면 「여기서 나누기」를 누르세요");
    let k=L.findIndex(x=>x.s>t);if(k<0)k=L.length;const a=L[k-1],b=L[k];if(b&&b.s-t<1.5)return no_("다음 컷과 너무 가까워요. 다음 컷의 시작을 앞으로 당겨 주세요");
    snap();const e=b?Math.min(b.s,t+8):t+8,q=a?a.c1:b.c0;shift(k,1);L.splice(k,0,{s:t,e,p:a?a.p:b.p,c0:q,c1:q,cs:null,steps:[{t:b&&(!a||b.p===a.p)?b.steps[0].t:other(a.steps[a.steps.length-1].t),r:"?",q:true}]});go(k,true);return toast(`새 컷 ${k+1}을 넣었어요. 끝을 맞춰 주세요`)}
  /* 시계가 안 가서 잘려 나간 앞 장면을 컷으로 되살림. 인바운드 실패처럼 시간이 안 흐른 공격용 (2027-01-01 대표님, 2P 30.5초) */
  if(op==="keep"){const g=gapOf(i);if(g<1.5)return no_("이 컷 앞에는 잘린 장면이 없어요");
    snap();const s0=gapS(i),z=pv.steps[pv.steps.length-1],e=evs(i-1).filter(e=>ENDS.includes(e.res)||["dfoul","held","tip"].includes(e.res)).pop(),T=pv.p!==c.p?c.steps[0].t:e?(SWITCH[e.res]?other(e.team):e.team):z.r==="score"?other(z.t):c.steps[0].t;
    shift(i,1);L.splice(i,0,{s:s0,e:c.s,p:c.p,c0:c.c0,c1:c.c0,cs:null,steps:[{t:T,r:"?",q:true}],...(c.ns?{ns:1}:{}),...(c.nt?{nt:1}:{})});go(i,true);return toast(`앞 장면 ${Math.round(c.s-s0)}초를 컷 ${i+1}로 살렸어요`)}
}
const EK={1:"s-",2:"s+",3:"sn",4:"e-",5:"e+",6:"en",7:"joinp",8:"join",9:"cut",0:"add","+":"keep","-":"del",Backspace:"undo"};
const edBox=()=>{const c=CUT(),FK=Object.fromEntries(Object.entries(EK).map(([k,o])=>[o,k==="Backspace"?"⌫":k])),b=(o,t,x="")=>`<button class="vb" data-fix="${o}" ${x}>${t} ${K(FK[o])}</button>`;return `<div class="ved"><p><b>컷 ${V.i+1} 고치기</b><span id="vNow"></span></p>
  <div class="vrow"><button class="vb" data-v="b5">◀ 5초 ${K("←")}</button><button class="vb" data-v="f5">5초 ▶ ${K("→")}</button></div>
  <div class="vrow">${b("keep",gapOf(V.i)>=1.5?`앞 장면 ${Math.round(c.s-gapS(V.i))}초 살리기`:"앞 장면 없음",gapOf(V.i)>=1.5?"":"disabled")}</div>
  <div class="vrow"><span>시작 ${hms(c.s)}</span>${b("s-","1초 앞")}${b("s+","1초 뒤")}${b("sn","지금을 시작으로")}</div>
  <div class="vrow"><span>끝 ${hms(c.e)}</span>${b("e-","1초 앞")}${b("e+","1초 뒤")}${b("en","지금을 끝으로")}</div>
  <div class="vrow">${b("joinp","앞 컷과 합치기")}${b("join","다음 컷과 합치기")}</div>
  <div class="vrow">${b("cut","여기서 나누기")}${b("add","여기에 새 컷")}</div>
  <div class="vrow">${b("del","이 컷 빼기")}${b("undo","되돌리기",V.undo.length?"":"disabled")}</div></div>`};

/* ── 그리기 ── */
box.innerHTML='<div class="vL"><div class="vbox"><div id="yt"></div></div><div id="vA"></div></div><div class="vR"><div id="vS"></div><div id="vN"></div><div class="vR" id="vB"></div></div><div class="vst" id="vC"></div>';
const TX0=["score","to","err","dfoul","tip"],K=k=>`<span class="kbd">${k}</span>`;
/* 「충북 #22 → #20 → #13 이름 득점」: 패스라인 + 마지막 선수 + 결과. 볼 잡은 팀과 기록된 팀이 다르거나(수비파울) 마지막 볼 만진 사람이 아니면 · 로 나눔 */
const line=(e,name)=>{const P=e.pass||[],j=P.length&&e.team===e.pteam&&P[P.length-1]===e.pidx,h=ix=>"#"+no(e.team,ix),me=e.pidx!=null?(name?who(e.pteam,e.pidx):"#"+no(e.pteam,e.pidx))+" ":"",T=t=>G.teams[t].name;
  if(e.by){const {by,...x}=e;return line(x,name)+` · ${T(other(e.team))} ${by.i!=null?(name?who(other(e.team),by.i):"#"+no(other(e.team),by.i))+" ":""}${by.k}`}
  if(!TX0.includes(e.res))return name?describe(e).replace(/^\S+ /,""):T(e.pteam)+" "+me+RES[e.res];
  return j||!P.length?`${T(e.pteam)} ${P.slice(0,-1).map(x=>h(x)+" → ").join("")}${me}${RES[e.res]}`:`${T(e.team)} ${P.map(h).join(" → ")} · ${e.pteam===e.team?"":T(e.pteam)+" "}${me}${RES[e.res]}`};
const n2=(t,ix)=>{const p=pl(t,ix);return p?`<b>${esc(p.no)}</b><small>${esc(p.name)}</small><em>${f1(p.cls)}${p.o?"+":""}</em>`:"<b>?</b>"};
function drawFour(){
  const need=["A","B"].filter(t=>G.roster[t].length<4);
  $("#vB").innerHTML=need.length?`<div class="vdraft q"><b>${need.map(t=>esc(G.teams[t].name)).join(", ")} 명단이 없어요</b><small>${J.ros?"노트북에도 이 팀 명단은 없어요. ":""}⚙ 명단 설정에서 선수를 넣고 4명을 골라 주세요.</small></div><button class="vb pri" data-v="set">명단 넣기</button>${SITE&&innerWidth>600?`<button class="vb" data-v="give">노트북에 저장된 명단 가져오기</button>`:""}`:
  `<div class="vdraft q"><b>${V.pick.A.length+V.pick.B.length===8?"처음 코트에 나온 4명이 맞는지 봐 주세요":"처음 코트에 나온 4명을 골라 주세요"}</b><small>재생해서 보고 고르면 돼요. 나중에 「교체」로 바꿀 수 있어요.</small></div>`+["A","B"].map(t=>{const s=V.pick[t].reduce((a,i)=>a+G.roster[t][i].cls,0),b=V.pick[t].reduce((a,i)=>a+(G.roster[t][i].f?(G.roster[t][i].cls<=1.5?.5:1):0)+(G.roster[t][i].o?.5:0),0);
    return `<div class="vfour"><h4>${esc(G.teams[t].name)} ${V.pick[t].length}/4 · 등급 ${f1(s)}${s>8+b?` <span style="color:var(--red)">한도 ${f1(8+b)} 넘음</span>`:""}</h4><div class="vps">${G.roster[t].map((p,i)=>`<button class="vp ${t}${V.pick[t].includes(i)?" on":""}" data-v4="${t}${i}" aria-pressed="${V.pick[t].includes(i)}">${n2(t,i)}</button>`).join("")}</div></div>`}).join("")+
  `<button class="vb pri" data-v="four" ${V.pick.A.length===4&&V.pick.B.length===4?"":"disabled"}>이대로 기록 시작</button>`}
/* 수비행동 묶음(「선수 모름」이 있던 단추) (2027-01-01 대표님): 패스컷·볼스틸 = 공격팀 실책 + 막은 선수(by), 쳐내기 = 공격 유지(tip) */
const DF=[["패스컷","날아가는 패스를 잡음","공격이 바뀜","패스 미스(던진 사람)"],["볼스틸","들고 있는 공을 뺏음","공격이 바뀜","볼커버 미스(볼 뺏김)"],["쳐내기","손으로 쳐서 밖으로 나감","상대 공격 그대로"]];
const defBox=(t,court)=>{const d=other(t),k=V.df.k;return k?`<b>${k}: ${esc(G.teams[d].name)} 누가 했나요?</b><div class="vps">${court[d].map((ix,n)=>`<button class="vp ${d}" data-dp="${n}"><i>${SLOTKEY[n]}</i>${n2(d,ix)}</button>`).join("")}</div><div class="vtwo"><button class="vb" data-dp="x">누군지 모름 ${K("0")}</button><button class="vb" data-v="dfback">뒤로 ${K("⌫")}</button></div>`:
  `<b>${esc(G.teams[d].name)} 수비가 막았나요?</b><div class="vdf">${DF.map((x,n)=>`<button class="vb" data-dk="${n}">${K(n+1)}<b>${x[0]}</b><small>${x[1]}<br>${x[2]}</small></button>`).join("")}</div><div class="vtwo"><button class="vb" data-v="unk">공격 선수 모름 ${K("4")}</button><button class="vb" data-v="dfback">닫기 ${K("Esc")}</button></div>`};
function defRec(n){const t=V.team,d=other(t),x=DF.find(x=>x[0]===V.df.k),ct=cur().court,ix=n==="x"?null:ct[d][+n],pass=touchPass(t,ui.touches);
  const ev=x[3]?{res:"err",team:t,pteam:t,pidx:pass.length?pass[pass.length-1]:null,pass,kind:x[3],by:{i:ix??null,k:x[0]}}:{res:"tip",team:t,pteam:d,pidx:ix??null,pass,kind:""};
  const e=record(ev);if(e)setTimeout(()=>toast(line(e,true)),0)}
function draw(){
  if(!on()||!V.team||ui.tab!=="input")return;const c=CUT(),i=V.i,s=step(),dn=isDone(i),L=evs(i),n=G.vid.cuts.length;
  const sc={A:0,B:0},rc={A:0,B:0};let all=true;G.vid.cuts.forEach((x,k)=>{if(k>i||(k===i&&!dn))return;if(!isDone(k))all=false;x.steps.forEach(q=>{if(q.r==="score")sc[q.t]++});evs(k).forEach(e=>{if(e.res==="score")rc[e.pteam]++})});
  const bad=all&&(sc.A!==rc.A||sc.B!==rc.B);
  $("#vA").innerHTML=`<div class="vinfo"><b>컷 ${i+1} / ${n}</b><span class="mono">${c.p}P ${tm(c.c0)} → ${tm(c.c1)}</span>${!V.ed&&gapOf(i)>=5?`<button class="vs${gapOf(i)>=GAP?" gp":""}" data-v="gap" title="컷 사이에 잘린 장면을 빠르게 봐요. 교체 확인용">앞 장면 ${gapOf(i)>90?"끝 60":Math.round(gapOf(i))}초 ${K("A")}</button>`:""}<button class="vs" data-v="slow" aria-pressed="${!!V.slow}">느리게</button><button class="vs" data-v="ed" aria-pressed="${V.ed}">컷 고치기 ${K("E")}</button>${G.vid.back!=null?`<button class="vs bk" data-vcut="${G.vid.back}">↩ 하던 컷 ${G.vid.back+1}로</button>`:""}</div>`;
  const left=G.vid.cuts.filter((x,k)=>k<i&&!isDone(k)).length,lt=G.events.filter(e=>TX0.includes(e.res)&&e.cut!=null&&e.cut<=i).pop();
  $("#vS").innerHTML=`<div class="vscore${bad?" bad":""}"><span class="A">${esc(G.teams.A.name)}</span><b class="A">${rc.A}</b><em><small>${c.p}P</small>:</em><b class="B">${rc.B}</b><span class="B">${esc(G.teams.B.name)}</span></div>
    ${warn(i)}<p class="vsn${bad?" bad":""}">${left?`앞에 안 적은 컷 ${left}개`:bad?`점수판은 ${sc.A} : ${sc.B} · 안 맞아요`:"점수판과 같아요 ✓"}${lt?`<span>컷 ${lt.cut+1} ${esc(line(lt))}</span>`:""}</p>`;
  $("#vN").innerHTML=`<div class="vnav"><button class="vb" data-v="prev" ${i?"":"disabled"}>◀ 앞 컷 ${K("Z")}</button><button class="vb pri" data-v="play"><span>재생</span> ${K("Space")}</button><button class="vb" data-v="again">다시 보기 ${K("X")}</button><button class="vb" data-v="fwd" ${i<n-1?"":"disabled"}>다음 컷 ▶ ${K("C")}</button></div>`;
  if(V.ed)$("#vB").innerHTML=edBox();else if(!G.vid.st)drawFour();else{
    const st=cur(),t=V.team,w=V.wait&&G.events.find(e=>e.id===V.wait),r=s.r==="o"?["to","err"]:[s.r];
    /* 초안 칸: 선수를 누르기 시작하면 「Freedom #8 → #44 → #11 이름」으로 바뀜 (2027-01-01 대표님) */
    const P=ui.touches,lz=P[P.length-1];
    const head=w?`<div class="vdraft go ${w.team}" role="status"><b>${esc(line(w,true))}</b><small>종류를 고르면 끝나요</small></div>`:P.length||V.unk?`<div class="vdraft go ${t}" role="status"><b>${esc(G.teams[t].name)} ${V.unk?"선수 모름":P.map(z=>"#"+esc(no(z.t,st.court[z.t][z.i]))).join(" → ")+` <span>${esc(pl(lz.t,st.court[lz.t][lz.i])?.name||"")}</span>`}</b><small>기록 중이에요. ${V.unk?"":"이어서 누르거나 "}결과를 누르세요</small></div>`:dn?`<div class="vdraft ok"><b>${L.filter(e=>e.res!=="sub").map(e=>esc(line(e,true))).join("<br>")||(lastP(i)?`${c.p}피리어드 시간 종료`:"기록 없이 넘어간 컷")}</b><small>끝난 컷이에요. 더 넣으려면 그대로 이어서, 잘못 넣은 기록은 ✕</small></div>`:
      `<div class="vdraft${s.q||s.r==="x"?" q":""}"><b>초안: ${esc(G.teams[s.t].name)} ${NAME[s.r]}</b>${"o?".includes(s.r)?"":`<span class="ent">${K("Enter")} 초안대로</span>`}<small>${s.r==="score"?"점수판에서 읽었어요. 볼 만진 순서대로 선수를 누르고 「득점」":s.r==="k"?"득점 없이 멈춘 컷이에요. 이유를 고르거나 그냥 넘어가세요.":s.r==="x"?"공격하다 시간이 다 된 컷이에요. 득점했으면 선수를 누르고 「득점」":s.r==="?"?"새로 나눈 컷이라 초안이 없어요.":c.steps.length>1?"짐작이에요. 도중에 뺏긴 것 같아요.":"짐작이에요. 영상을 보고 골라 주세요."}</small></div>`;
    const rec=L.filter(e=>!w||e.id!==w.id),dl=V.del&&V.del.e.cut===i&&V.del.g===G.id&&!G.events.some(e=>e.id===V.del.e.id)?V.del:null;
    const list=!rec.length&&!dl?"":`<div class="vrecs">${rec.map(e=>`<button data-vdel="${e.id}" class="${e.pteam}" title="이 기록 지우기">${esc(G.teams[e.pteam].name)} ${e.pidx!=null?"#"+esc(no(e.pteam,e.pidx))+" ":""}${RES[e.res]}${e.kind?" · "+esc(e.kind):""}${e.by?` · ${e.by.i!=null?"#"+esc(no(other(e.team),e.by.i))+" ":""}${e.by.k}`:""} <b>✕</b></button>`).join("")}${dl?`<button data-v="undel">↶ 지운 기록 되돌리기</button>`:""}</div>`;
    $("#vB").innerHTML=head+list+(w?`<b>${RES[w.res]} 종류</b><div class="vkind${w.res==="err"?" two":""}">${KINDS[w.res].filter(k=>k!=="헬드볼").map((k,n)=>`<button class="vb" data-vk="${esc(k)}"><span class="kbd">${"1234567890."[n]}</span> ${esc(k)}</button>`).join("")}</div><button class="vb pri" data-v="nokind">종류 없이 다음 <span class="kbd">Enter</span></button>`:V.df?defBox(t,st.court):
    `<div class="vteam">${["A","B"].map(x=>`<button class="${x}${x===t?" on":""}" data-vt="${x}" aria-pressed="${x===t}">${esc(G.teams[x].name)} 공격 <small>${f1(grade(x,st.court).sum)}</small>${x!==t?K("."):""}</button>`).join("")}</div>
    <div class="vps">${st.court[t].map((ix,k)=>{const q=ui.touches.map((z,m)=>z.t===t&&z.i===k?m+1:0).filter(Boolean);return `<button class="vp ${t}${q.length?" on":""}" data-card="${t}${k}"><i>${SLOTKEY[k]}</i>${n2(t,ix)}<u>${q.join("·")}</u></button>`}).join("")}</div>
    <div class="vtl">${V.unk||P.length?"":"인바운더부터 볼 만진 순서대로 · 자리는 끌어서 바꿔요"}</div>
    <div class="vres">${["score","to","err"].map(x=>`<button class="btn res${!dn&&r.includes(x)?" dr":""}" data-res="${x}">${RES[x]} ${K({score:"+",to:"7",err:"8"}[x])}</button>`).join("")}</div>
    <div class="vsub"><button class="vb" data-res="dfoul">수비파울 ${K("9")}</button><button class="vb" data-res="held">헬드볼 ${K("0")}</button><button class="vb" data-res="tout">타임아웃 ${K("3")}</button><button class="vb" data-sub="${t}">교체 ${K("6")}</button></div>
    <div class="vthree">${V.unk?`<button class="vb" data-v="unk" aria-pressed="true">선수 고르기</button>`:`<button class="vb" data-v="df" title="패스컷, 볼스틸, 쳐내기, 선수 모름">수비행동 ${K("D")}</button>`}<button class="vb" data-v="more" aria-pressed="${!!V.more}" title="다음 기록을 넣어도 이 컷에 남아요">하나 더 ${K("V")}</button><button class="vb${s.r==="k"||s.r==="x"?" pri":""}" data-v="skip">${lastP(i)?"시간 종료":"기록 없음"} ${K("B")}</button><button class="vb" data-res="back">지우기 ${K("⌫")}</button></div>`)}
  const N=G.vid.cuts.filter((x,k)=>isDone(k)).length;let h="";
  const TX={score:["득","g"],to:["턴","t"],err:["실","e"],dfoul:["파","f"],held:["·","n"],tout:["·","n"],tip:["막","d"]};
  const cell=k=>{const m=evs(k).filter(e=>TX[e.res]),x=G.vid.cuts[k];if(m.length)return m.map(e=>`<i class="${TX[e.res][1]} ${e.pteam}">${m.length>1?"":TX[e.res][0]}</i>`).join("");
    return x.steps.map(z=>`<i class="${G.vid.skip[k]?"s":"w"} ${z.t}">${G.vid.skip[k]&&lastP(k)&&x.steps.length===1?"끝":""}</i>`).join("")};
  const tip=k=>`컷 ${k+1}`+(gapOf(k)>=GAP?` · 앞에 ${Math.round(gapOf(k))}초 멈춤`:"")+(evs(k).filter(e=>TX[e.res]).map(e=>` · ${G.teams[e.pteam].name} ${RES[e.res]}`).join("")||(G.vid.skip[k]?(lastP(k)?" · 시간 종료":" · 넘어감"):" · 아직"));
  [...new Set(G.vid.cuts.map(x=>x.p))].forEach(p=>h+=`<div class="vl"><span>${p}P</span><div>${G.vid.cuts.map((x,k)=>x.p!==p?"":`<button data-vcut="${k}" class="${k===i?"now":""}${gapOf(k)>=GAP?" gp":""}" title="${esc(tip(k))}" aria-label="${esc(tip(k))}">${cell(k)}</button>`).join("")}</div></div>`);
  $("#vC").innerHTML=h+`<p class="vleg"><i class="g">득</i>득점 <i class="t">턴</i>턴오버 <i class="e">실</i>실책 <i class="f">파</i>수비파울 <i class="d">막</i>쳐내기 <i class="s"></i>넘어감 <i class="w A"></i>${esc(G.teams.A.name)} <i class="w B"></i>${esc(G.teams.B.name)} <i class="gp"></i>앞에 오래 멈춤(교체 확인) <span>테두리 = 팀 · 확인한 컷 ${N} / ${n}, 확인한 컷만 리포트에 들어가요.</span></p><p class="vkeys">${K("/")} 볼 소유 화살표 뒤집기 ${K("[")}${K("]")} 앞뒤 쿼터 ${K("Esc")} 고른 선수 취소</p>`}
render=()=>{o.render();draw()};

/* 마우스로 카드를 끌어 다른 카드에 놓으면 두 선수 자리를 맞바꿈 */
let D=null;
const cardAt=e=>{const b=document.elementFromPoint(e.clientX,e.clientY)?.closest?.("#vB [data-card]");return b&&b.dataset.card[0]===D.t?+b.dataset.card.slice(1):null};
const dropEnd=()=>{box.querySelectorAll(".drag,.over").forEach(b=>{b.classList.remove("drag","over");b.style.transform=""});D=null};
document.addEventListener("pointerdown",e=>{const b=on()&&e.button===0&&e.pointerType!=="touch"&&e.target.closest("#vB [data-card]");if(b)D={t:b.dataset.card[0],k:+b.dataset.card.slice(1),x:e.clientX,y:e.clientY,go:false}});
document.addEventListener("pointermove",e=>{if(!D)return;if(!e.buttons)return dropEnd();const x=e.clientX-D.x,y=e.clientY-D.y;if(!D.go&&Math.hypot(x,y)<8)return;D.go=true;e.preventDefault();
  const b=box.querySelector(`[data-card="${D.t}${D.k}"]`);if(!b)return;b.classList.add("drag");b.style.transform=`translate(${x}px,${y}px)`;const k=cardAt(e);box.querySelectorAll("[data-card]").forEach(c=>c.classList.toggle("over",k!=null&&c.dataset.card===D.t+k))});
document.addEventListener("pointerup",e=>{if(!D)return;const {t,k,go:g}=D,to=g?cardAt(e):null;dropEnd();if(!g)return;V.drop=true;setTimeout(()=>V.drop=false,0);
  if(to!=null&&to!==k){const c=cur().court[t];toast(`${no(t,c[k])}번과 ${no(t,c[to])}번 자리를 바꿨어요`);swapSeat(t,k,to)}});
document.addEventListener("pointercancel",()=>D&&dropEnd());
document.addEventListener("click",e=>{if(V.drop){V.drop=false;e.preventDefault();e.stopImmediatePropagation()}},true);

document.addEventListener("click",e=>{const b=e.target.closest("button");if(!b||!on())return;const d=b.dataset;
  if(d.vcut!=null)return go(+d.vcut,true);
  if(d.dk!=null){V.df={k:DF[+d.dk][0]};return draw()}if(d.dp!=null)return defRec(d.dp);
  if(d.vwarn!=null){const i=+d.vwarn;if(G.vid.back==null)G.vid.back=V.i;return go(i,false)}
  if(d.fix)return fix(d.fix);
  if(d.vt){if(V.team!==d.vt){V.team=d.vt;ui.touches=[];render()}return}
  if(d.vdel){const ix=G.events.findIndex(x=>x.id===d.vdel),ev=G.events[ix];if(!ev)return;V.wait=null;V.undo=[];
    if(ev.res==="sub"){delEvent(ix);V.team=step().t;return render()}
    V.del={e:ev,g:G.id,nx:(G.events.slice(ix+1).find(x=>!x.auto)||{}).id};G.events.splice(ix,1);ui.sel=null;ui.touches=[];save();V.team=step().t;render();return toast("지웠어요")}
  if(d.v==="undel"){const u=V.del;V.del=null;if(!u)return;let ix=G.events.findIndex(x=>x.id===u.nx);G.events.splice(ix<0?G.events.length:ix,0,u.e);save();V.team=step().t;render();return toast("되돌렸어요")}
  if(d.vk){const ev=G.events.find(x=>x.id===V.wait);if(ev)ev.kind=d.vk;V.wait=null;ui.sel=null;save();return next()}
  if(d.v4){const t=d.v4[0],i=+d.v4.slice(1),a=V.pick[t],k=a.indexOf(i);if(k>=0)a.splice(k,1);else if(a.length<4)a.push(i);else toast("4명까지예요. 뺄 선수를 먼저 누르세요",true);return draw()}
  if(d.kind&&V.wait&&!G.events.find(x=>x.id===V.wait&&!x.kind)){V.wait=null;return next()} // 오른쪽 기록에서 종류를 골랐을 때
  switch(d.v){case"prev":return go(V.i-1,true);case"fwd":return go(V.i+1,true);case"ed":V.ed=!V.ed;V.free=false;return draw();case"b5":case"f5":if(!V.rdy)return;V.free=true;return at(V.P.getCurrentTime()+(d.v==="b5"?-5:5));case"again":V.free=false;at(pS());V.moved=Date.now();return play();
    case"play":if(!V.rdy)return;if(V.P.getPlayerState()===1)return stop();if(V.ed&&V.P.getCurrentTime()>=CUT().e-.3)V.free=true;else if(V.P.getCurrentTime()>=pE()-.3){at(pS());V.moved=Date.now()}return play();
    case"slow":V.slow=!V.slow;if(V.rdy){V.gap=null;rate()}return draw();case"gap":if(!V.rdy||!V.i)return;V.free=false;V.gap=V.i;V.moved=Date.now();at(gapS(V.i));V.P.setPlaybackRate(2);V.saw=V.i;play();return draw();case"sub":return openSub();case"nosub":CUT().ns=1;if(gapOf(V.i)>=LONG)CUT().nt=1;save();return draw();case"more":V.more=!V.more;return draw();case"df":V.df=V.df?null:{};return draw();case"dfback":V.df=V.df&&V.df.k?{}:null;return draw();case"unk":V.df=null;V.unk=!V.unk;ui.touches=[];return render();
    case"skip":return skip();case"nokind":V.wait=null;ui.sel=null;return next();case"set":return openSettings();
    case"give":location.href="http://localhost:8778/cut.html#give="+encodeURIComponent(JOB)+"&A="+encodeURIComponent(G.teams.A.name)+"&B="+encodeURIComponent(G.teams.B.name);return;
    case"four":["A","B"].forEach(t=>G.starters[t]=V.pick[t].slice());G.vid.st=true;save();return go(V.i,true)}});
document.addEventListener("keydown",e=>{if(!on()||ui.modal||ui.tab!=="input"||isTextField(e.target)||e.ctrlKey||e.altKey||e.metaKey)return;const k=({KeyZ:"z",KeyX:"x",KeyC:"c",KeyV:"v",KeyB:"b",KeyE:"e",KeyA:"a",KeyN:"n",KeyD:"d",Space:" "})[e.code]||keyOf(e);
  const hit_=q=>{e.preventDefault();e.stopImmediatePropagation();if(e.repeat)return;const b=box.querySelector(q);if(b&&!b.disabled)b.click()};
  if(k==="e"||(V.ed&&k==="Escape"))return hit_("[data-v=ed]");
  if(V.ed&&!["z","x","c"," ","[","]","Tab"].includes(k)&&!NAVKEYS[k]&&!(k==="Enter"&&e.target.tagName==="BUTTON"))return hit_(EK[k]?`[data-fix="${EK[k]}"]`:k==="ArrowLeft"?"[data-v=b5]":k==="ArrowRight"?"[data-v=f5]":"none"); // 고치는 중엔 숫자가 고치기 버튼
  if(k==="d"&&G.vid.st&&!V.ed){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat&&!V.wait&&!V.unk){V.df=V.df?null:{};draw()}return} // 수비행동 열고 닫기
  if(V.df&&!V.wait&&!["z","x","c"," ","a","n","b","Tab"].includes(k)&&!NAVKEYS[k]){if(k==="Enter"&&e.target.tagName==="BUTTON")return;if(k==="Escape"){e.preventDefault();e.stopImmediatePropagation();V.df=null;return draw()}
    return hit_(k==="Backspace"?"[data-v=dfback]":V.df.k?(KEY2SLOT[k]!=null?`[data-dp="${KEY2SLOT[k]}"]`:k==="0"?'[data-dp="x"]':"none"):"123".includes(k)?`[data-dk="${k-1}"]`:k==="4"?"[data-v=unk]":"none")}
  if(k==="n"&&!V.ed)return hit_("[data-v=nosub]");
  if(k==="a"&&!V.ed)return hit_("[data-v=gap]");
  if(k==="v"&&G.vid.st)return hit_("[data-v=more]");
  if(k==="b"&&G.vid.st){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat&&!V.wait&&!V.ed)skip();return}
  if(!G.vid.st&&!["z","x","c"," "].includes(k)&&k!=="Tab"&&!(k==="Enter"&&e.target.tagName==="BUTTON")){e.stopImmediatePropagation();return}
  if(V.wait&&k.length===1&&"1234567890.".includes(k)){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat){const b=box.querySelectorAll("[data-vk]")["1234567890.".indexOf(k)];if(b)b.click()}return} // 종류 고르기
  if("789/".includes(k)){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat){if(k==="/")flipArrow();else result({7:"to",8:"err",9:"dfoul"}[k])}return}
  if(k==="6"||NAVKEYS[k]){e.preventDefault();e.stopImmediatePropagation();if(e.repeat)return;if(k==="6")return openSub();const q=G.vid.cuts.findIndex(x=>x.p===CUT().p+NAVKEYS[k]);return q<0?toast("그 쿼터는 없어요"):go(q,true)}
  const f={z:"prev"," ":"play",x:"again",c:"fwd",ArrowLeft:"prev",ArrowRight:"fwd"}[k];if(!f)return;e.preventDefault();e.stopImmediatePropagation();if(!e.repeat){const b=box.querySelector(`[data-v=${f}]`);if(b&&!b.disabled)b.click()}},true);
document.addEventListener("keyup",e=>{if(e.code==="Space"&&on()&&!ui.modal&&ui.tab==="input"&&e.target.tagName==="BUTTON")e.preventDefault()},true);
addEventListener("blur",()=>setTimeout(()=>{if(document.activeElement&&document.activeElement.tagName==="IFRAME"){document.activeElement.blur();window.focus()}},250)); // 영상을 눌러도 단축키가 되게

/* ── 리포트(report.html)에 영상 이어 주기: 장면 창 열기, 컷의 처음~끝, 그 컷 기록 고치기 ── */
const isMiss=e=>e.res==="to"||e.res==="err",short=k=>k.replace(/\(볼 뺏김\)/,"").replace("(던진 사람)"," (던진 사람)").replace("(받은 사람)"," (받은 사람)");
const fixCut=i=>{ui.tab="input";if(i!==V.i&&G.vid.back==null)G.vid.back=V.i;go(i,true)};
Object.assign(V,{span:i=>[pS(i),pE(i)],done:()=>G.vid.cuts.every((c,i)=>isDone(i)),fix:fixCut,open:(title,xs,at)=>{const l=xs.map(x=>G.events[x]).filter(e=>e&&e.cut!=null);if(l.length)sOpen({title,l},at==null?null:G.events[at]?.cut)}});

/* 장면 이어 보기 창 (기록은 바꾸지 않음) */
const sb=document.createElement("div");sb.id="scn";sb.hidden=true;sb.setAttribute("role","dialog");sb.setAttribute("aria-label","장면 보기");document.body.append(sb);
sb.innerHTML=`<div class="sbox"><div class="sh"><b></b><button class="vb" data-s="x">닫기 ${K("Esc")}</button></div><div class="sm"><div><div class="vbox"><div id="yt2"></div></div><p class="sn" aria-live="polite"></p><div class="snav"><button class="vb" data-s="p">◀ 앞 장면 ${K("Z")}</button><button class="vb pri" data-s="t"><span>재생</span> ${K("Space")}</button><button class="vb" data-s="r">다시 보기 ${K("X")}</button><button class="vb" data-s="n">다음 장면 ▶ ${K("C")}</button></div></div><div><div class="sl"></div><button class="vb sg" data-s="g">이 컷 기록 고치러 가기</button></div></div></div>`;
const REPW=()=>$("#rep")?.contentWindow?.REP;
let Q=null,P2=null,r2=false,mv=0;
const sPlay=()=>{const c=Q.L[Q.k].i;mv=Date.now();Q.end=false;if(r2){P2.seekTo(pS(c),true);P2.playVideo()}};
function sDraw(){const it=Q.L[Q.k];sb.querySelector(".sh b").textContent=`${Q.title} · ${Q.k+1} / ${Q.L.length}`;sb.querySelector(".sn").textContent=it.t;
  sb.querySelector(".sl").innerHTML=Q.L.map((x,k)=>`<button data-sk="${k}" class="${k===Q.k?"on":""}"${k===Q.k?' aria-current="true"':""}><small>${G.vid.cuts[x.i].p}P ${tm(x.c)}</small>${esc(x.t)}</button>`).join("");
  sb.querySelector("[data-s=p]").disabled=!Q.k;sb.querySelector("[data-s=n]").disabled=Q.k===Q.L.length-1;const o=sb.querySelector(".sl .on"),l=sb.querySelector(".sl");l.scrollTop=Math.max(0,o.offsetTop-l.offsetTop-60);REPW()?.tr(sb)}
function sGo(k){if(k<0||k>=Q.L.length)return;Q.k=k;sDraw();sb.scrollTop=0;sPlay()}
function sOpen(q,at){stop();const m=new Map();q.l.slice().sort((a,b)=>a.cut-b.cut).forEach(e=>m.set(e.cut,[...(m.get(e.cut)||[]),e]));
  Q={title:q.title,k:0,end:false,off:[],L:[...m].map(([i,E])=>({i,c:G.vid.cuts[i].c1,t:E.map(e=>line(e,true)+(isMiss(e)&&e.kind?` · ${short(e.kind)}`:"")).join(" / ")}))};Q.k=Math.max(0,Q.L.findIndex(x=>x.i===at));Q.from=document.activeElement;[...document.body.children].forEach(x=>{if(x!==sb&&!x.inert&&!["SCRIPT","STYLE"].includes(x.tagName)&&x.id!=="toast"){x.inert=true;Q.off.push(x)}});sb.hidden=false;document.body.style.overflow="hidden";sDraw();sb.scrollTop=0;sb.querySelector("[data-s=t]").focus();
  if(P2)return sPlay();if(!window.YT||!YT.Player){Q.wait=1;return}mk2()}
function mk2(){mv=Date.now();P2=new YT.Player("yt2",{videoId:J.v,playerVars:{start:Math.floor(pS(Q.L[Q.k].i)),playsinline:1,rel:0,disablekb:1,origin:location.origin},events:{onReady:()=>{r2=true;if(Q)sPlay()},onError:()=>toast("유튜브 영상을 열지 못했어요",true)}})}
function sClose(){if(r2)P2.pauseVideo();sb.hidden=true;Q.off.forEach(x=>x.inert=false);const f=Q.from;Q=null;document.body.style.overflow="";if(f&&f.isConnected)f.focus({preventScroll:true})}
function sDo(a){if(a==="x")sClose();else if(a==="p")sGo(Q.k-1);else if(a==="n")sGo(Q.k+1);else if(a==="r")sPlay();
  else if(a==="t"){if(!r2)return;if(P2.getPlayerState()===1)P2.pauseVideo();else if(Q.end)sGo(0);else P2.playVideo()}
  else if(a==="g"){const i=Q.L[Q.k].i;sClose();fixCut(i)}}
setInterval(()=>{if(!Q)return;if(!P2&&Q.wait&&window.YT&&YT.Player){Q.wait=0;return mk2()}if(!r2)return;const s=P2.getPlayerState();{const x=s===1?"멈춤":"재생";sb.querySelector("[data-s=t] span").textContent=REPW()?.tx(x)||x}
  if(s===1&&Date.now()-mv>1200&&P2.getCurrentTime()>=pE(Q.L[Q.k].i)){if(Q.k<Q.L.length-1)sGo(Q.k+1);else{P2.pauseVideo();Q.end=true}}},150);
document.addEventListener("click",e=>{const b=e.target.closest("#scn [data-s],#scn [data-sk]");if(b){const d=b.dataset;if(Q){if(d.sk!=null)sGo(+d.sk);else sDo(d.s)}}else if(e.target===sb)sClose()});
addEventListener("keydown",e=>{if(!Q||e.ctrlKey||e.altKey||e.metaKey||e.key==="Tab")return;e.stopImmediatePropagation();const a={KeyZ:"p",ArrowLeft:"p",Space:"t",KeyX:"r",KeyC:"n",ArrowRight:"n",Escape:"x"}[e.code];if(e.code==="Enter")return;e.preventDefault();if(a&&!e.repeat)sDo(a)},true);
addEventListener("keyup",e=>{if(Q&&e.code==="Space")e.preventDefault()},true);

o.loadGame(g.id);ui.rmode="post";if(J.ros&&!G.vid.st)["A","B"].forEach(t=>{const n=J.ros[t].filter(p=>p.st).map(p=>p.no),k=G.roster[t].map((p,i)=>n.includes(p.no)?i:-1).filter(i=>i>=0);if(k.length===4)V.pick[t]=k}); /* 영상에서 확인한 선발은 미리 눌러 둠 */V.i=G.vid.i||0;V.team=step().t;G.period=CUT().p;render();
window.WRV=V;
window.onYouTubeIframeAPIReady=()=>{V.P=new YT.Player("yt",{videoId:J.v,playerVars:{start:Math.floor(pS()),playsinline:1,rel:0,disablekb:1,origin:location.origin},events:{onReady:()=>{V.rdy=true;
  if(!G.date){const m=/(\d{1,2})\.\s*(\d{1,2})\.\s*\((.)\)/.exec((V.P.getVideoData()||{}).title||"");if(m){const y=new Date().getFullYear(),d=[y,y-1,y-2,y-3].map(y=>new Date(y,m[1]-1,+m[2])).find(d=>"일월화수목금토"[d.getDay()]===m[3]);if(d){G.date=`${d.getFullYear()}-${m[1].padStart(2,"0")}-${m[2].padStart(2,"0")}`;save()}}}},
  onError:()=>toast("유튜브 영상을 열지 못했어요",true)}})};
const y=document.createElement("script");y.src="https://www.youtube.com/iframe_api";y.onerror=()=>toast("유튜브에 연결하지 못했어요",true);document.head.append(y);
})();
