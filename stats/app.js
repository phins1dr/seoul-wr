/* 휠체어럭비 경기 기록 입력 + 리포트 — 서버 없음, 기기 저장(localStorage)
   데이터 구조 (저장 형식 v3, 2026-11-25: 팀·대회 추가 — 아래 「팀·대회」 참고)
   game = { id, v:3, name(메모), tour(대회 id|null), gno('G1'), div('Quad'|'Open'|'기타'|''), date, time,
            teams:{A:{id,name},B:{id,name}}, roster:{A:[엔트리 ≤12],B:[…]}, starters:{A:[4 idx],B:[4 idx]},
            rookie(국내 신인 감면), passMode, jump('A'|'B'|null = 1P 팁오프 잡은 팀), period(1~7), events:[...] }
   roster 칸 = { pid(팀 선수 id), no:'11', name:'', cls:3.5, f:여자, r:신인 }   ← 팀 명단에서 채움, 이름은 이 기기에만
   event = { id, period, time(초|null=추정), team(공격팀), res, pteam(선수 팀), pidx(명단 칸 번호|null), kind,
             pass:[명단 칸 번호…](첫째=인바운드), pm(패스 라인 모드였나), held(헬드볼로 화살표 뒤집힘), subOut, subIn, src:'수기' }
   res: score 득점 · to 턴오버 · err 실책 · dfoul 수비파울 · sub 교체 · poss 공격 수정(통계 제외) · held 헬드볼 공격 유지(통계 제외)
   코트·공격팀·소유권 화살표는 기록을 처음부터 다시 따라가며 계산(walk) → 앞 기록을 지워도 뒤가 맞게 바뀜.
   피리어드 시작: 1P = 팁오프 잡은 팀 공격, 화살표 반대. 2P부터 = 화살표 팀 공격, 화살표 뒤집기. */
'use strict';

const KINDS = {
  err: ['패스 미스(던진 사람)', '패스 미스(받은 사람)', '볼커버 미스(볼 뺏김)', '기타'],
  to: ['10초(백코트)', '12초(프론트코트 진입)', '40초(공격시간)', '트래블링', '키 에어리어', '아웃오브바운즈', '백코트', '공격파울', '헬드볼', '기타'],
};
const RES = { score: '득점', to: '턴오버', err: '실책', dfoul: '수비파울', poss: '공격 수정', sub: '교체', held: '헬드볼', arrow: '화살표 변경', tout: '타임아웃', tip: '쳐내기' };   // tip = 수비가 쳐서 아웃, 공격 유지 (2027-01-01 대표님). 패스컷·볼스틸은 실책 줄의 by:{i,k}
/* 자리 키 = 숫자패드 모양 그대로: 카드 2×2 화면 위치 기준 (위 왼쪽 4 · 위 오른쪽 5 · 아래 왼쪽 1 · 아래 오른쪽 2). 데이터의 자리(slot 0~3)는 그대로 */
const SLOTKEY = ['4', '5', '1', '2'];
const KEY2SLOT = { 4: 0, 5: 1, 1: 2, 2: 3 };
const K_HALF = 'wr10.halfView';                            // 반코트 보기 (이 기기 설정, 폰 기본 켬)
const PHONE_Q = '(max-width: 767px), (orientation: portrait) and (max-width: 1100px)';   // 폰 + 아이패드 세로 (style.css와 같은 조건)
const isPhone = () => { try { return window.matchMedia(PHONE_Q).matches; } catch (x) { return false; } };
function halfPref() { const v = Store.get(K_HALF); return v == null ? true : !!v; }
const FIX = { poss: 1, held: 1, arrow: 1 };
const NOTE = { tout: 1 };                                  // 기록엔 남지만 공격·통계엔 안 들어가는 줄 (타임아웃)                 // 통계·내보내기에서 빠지는 보조 줄
const SWITCH = { score: 1, to: 1, err: 1, poss: 1 };
const RESULTS = ['score', 'to', 'err', 'dfoul'];          // 진짜 결과 (시간이 붙는 줄)
const TIMED = RESULTS.concat('tout', 'held', 'tip');               // 경기 시간을 넣는 줄: 결과 + 타임아웃·헬드볼 (12-19, 타임아웃에 시간이 안 붙어 앞뒤 기록에 붙던 것 고침)
const ENDS = ['score', 'to', 'err'];                       // 공격이 끝나는 결과 = 공격 1회
const SHEET_RES = ['score', 'to', 'err', 'dfoul'];
const CLASSES = [0.5, 1, 1.5, 2, 2.5, 3, 3.5];
/* PC에선 숫자 전용 칸 표시(inputmode)를 안 씀: 윈도우 한글 입력기가 영어로 바뀌는 원인으로 봄 (12-19). 폰·태블릿은 숫자판이 뜨게 그대로 */
const FINE = (() => { try { return !window.matchMedia('(pointer: coarse)').matches; } catch (x) { return true; } })();
const NUMIN = FINE ? '' : ' inputmode="numeric"';
function parseCls(v) {          // 35·3.5 → 3.5, 3 → 3.0, 05·5·.5 → 0.5. 없는 등급이면 null
  const d = String(v).replace(/[^\d.]/g, '');
  if (!/\d/.test(d)) return null;
  const n = d.includes('.') ? parseFloat(d) : d.length === 1 ? (d === '5' ? 0.5 : +d) : d.length === 2 ? +d / 10 : NaN;
  return CLASSES.includes(n) ? n : null;
}
function parseClock(v) {        // 1430·930·14:30 → '14:30'. 빈 칸 '' , 틀리면 null
  const t = String(v).trim(); if (!t) return '';
  const m = /^(\d{1,2}):(\d{2})$/.exec(t) || /^(\d{1,2})(\d{2})$/.exec(t); if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return m[1].padStart(2, '0') + ':' + m[2];
}
function clsField(p, a) {       // PC = 숫자로 바로 치기(↑↓도 됨), 폰·태블릿 = 고르기
  if (FINE) return '<input type="text" class="clsIn" maxlength="4" autocomplete="off" value="' + f1(p.cls) + '"' + a + ' data-pf="cls" aria-label="등급" title="35 → 3.5 · ↑↓로도 바뀌어요">';
  return '<select' + a + ' data-pf="cls" aria-label="등급">' + CLASSES.map(c => '<option value="' + c + '"' + (c === p.cls ? ' selected' : '') + '>' + f1(c) + '</option>').join('') + '</select>';
}
function commitCls(el, p) {     // 등급 칸 값 → 선수. 틀리면 원래 값으로 되돌리고 이유
  const v = parseCls(el.value);
  if (v == null) { const bad = el.value; if (el.tagName === 'INPUT') el.value = f1(p.cls); return '등급 「' + bad + '」은 없어요 — 0.5~3.5, 0.5 단위 (예: 35 → 3.5)'; }
  p.cls = v; if (el.tagName === 'INPUT') el.value = f1(v);
  return '';
}
const MAXP = 7;
const SHEET_START = { 1: 5, 2: 57, 3: 109, 4: 161 };
const SHEET_ROWS = 50;
const SMALL = 10;                                          // 이보다 적은 공격 수는 회색

const $ = s => document.querySelector(s);
const other = t => (t === 'A' ? 'B' : 'A');
const pLabel = p => (p <= 4 ? p + 'P' : (p === 5 ? '연장' : '연장' + (p - 4)));
const pShort = p => (p <= 4 ? p + 'P' : 'OT' + (p > 5 ? p - 4 : ''));
const pMax = p => (p <= 4 ? ((G && G.plen) || 8) * 60 : 180);   // 1P~4P = 경기 시간(8분/5분), 연장 3분
/* 화면 좌우: 기록 데이터(A/B)는 그대로, 보이는 자리만 바뀜. 후반 코트 체인지(3P~) XOR 수동 바꾸기 */
const flipped = () => !!(G && ((G.swapHalf && G.period >= 3) !== !!G.swapManual));
const leftT = () => (flipped() ? 'B' : 'A');
const f1 = n => Number(n).toFixed(1);
const fmt = s => (s == null ? '' : Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0'));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pct = (a, b) => (b ? Math.round(a / b * 100) + '%' : '—');
const sgn = n => (n > 0 ? '+' : '') + (Math.round(n * 10) / 10);
const grp = c => (c >= 3 ? '하이' : c >= 2 ? '미드' : '로우');

/* ── 저장 ── */
let LOCKED = false;      // 같은 경기를 다른 탭에서 이어 쓰는 중 → 이 탭은 저장 안 함 (2027-01-01 대표님)
const Store = {
  ok: true,
  get(k) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { this.ok = false; return null; } },
  set(k, v) { if (LOCKED) return false; try { localStorage.setItem(k, JSON.stringify(v)); this.ok = true; return true; } catch (e) { this.ok = false; return false; } },
  del(k) { if (LOCKED) return; try { localStorage.removeItem(k); } catch (e) { /* 무시 */ } },
};
const K_INDEX = 'wr10.index', K_LAST = 'wr10.last', K_GAME = id => 'wr10.game.' + id;

function today() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
/* ── 팀·대회 (저장 형식 v3) ──
   팀 = { id:'T…', name, color, players:[{ id:'P…', no, name, cls, f, r, hidden }] }  ← 선수 정보의 원본
   대회 = { id:'C…', name, short(짧은 이름, 비우면 자동), start, end, place, memo }
   경기 칸(roster) = { pid(팀 선수 id), no, name, cls, f, r } — 번호·이름은 열 때마다 팀 명단에서 다시 채움(syncGame), 등급·여자·신인은 엔트리에 넣을 때 고정(재등급돼도 지난 경기는 그대로) */
const DATA_V = 3;
const K_TEAMS = 'wr10.teams', K_TOURS = 'wr10.tours', K_VER = 'wr10.ver';
const DIVS = ['Quad', 'Open', '기타'];
const TCOLORS = ['#2F5D8A', '#B5462F', '#3C7A4E', '#7A4E9A', '#C08A1E', '#5B5B5B'];
let TEAMS = [], TOURS = [];
function loadDb() { TEAMS = Store.get(K_TEAMS) || []; TOURS = Store.get(K_TOURS) || []; }
function saveTeams() { Store.set(K_TEAMS, TEAMS); }
function saveTours() { Store.set(K_TOURS, TOURS); }
const teamById = id => TEAMS.find(t => t.id === id) || null;
const tourById = id => TOURS.find(t => t.id === id) || null;
function mkPlayer(o) { return Object.assign({ id: 'P' + uid(), no: '', name: '', cls: 1, f: false, o: false, r: false, hidden: false }, o || {}); }
function mkTeam(name, players) { const t = { id: 'T' + uid(), name, color: TCOLORS[TEAMS.length % TCOLORS.length], players: players || [] }; TEAMS.push(t); return t; }
function ensureTeams() {        // 처음 쓰는 기기: 「서울」 팀 1개 (예전 기본 명단: 번호·등급만, 이름 없음)
  if (TEAMS.length) return;
  const nums = [11, 3, 7, 22, 5, 8, 12, 14, 17, 30, 2, 6], cls = [3.5, 0.5, 1.5, 2, 1, 2.5, 0.5, 3, 1.5, 2, 1, 2.5];
  mkTeam('서울', nums.map((n, i) => mkPlayer({ no: String(n), cls: cls[i], f: i === 1, r: i === 3 })));
  saveTeams();
}
function shortTour(t) { if (!t) return ''; if (t.short) return t.short; const s = String(t.name || '').replace(/^\s*제\s*\d+\s*회\s*/, '').trim(); return s.split(/\s+/)[0] || ''; }
function gameLabel(g) { return [g.tour ? shortTour(tourById(g.tour)) : '', g.gno, g.div].filter(Boolean).join(' · '); }
function slotOf(p) { return { pid: p.id, no: p.no, name: p.name, cls: p.cls, f: !!p.f, o: !!p.o, r: !!p.r }; }
function syncGame(g) {
  ['A', 'B'].forEach(t => {
    const tm = teamById(g.teams[t].id); if (!tm) return;
    g.teams[t].name = tm.name;
    g.roster[t].forEach(s => { const p = s.pid && tm.players.find(x => x.id === s.pid); if (p) Object.assign(s, { no: p.no, name: p.name }); });   // 등급·여자·신인은 경기별 고정 (그 경기 칸에 저장된 값)
  });
  return g;
}
function usedIdx(g, t) {         // 기록에 쓰인 명단 칸 번호
  const u = new Set();
  g.events.forEach(e => {
    if (e.pteam === t) [e.pidx, e.subOut, e.subIn].forEach(i => { if (i != null) u.add(i); });
    if (e.by && e.by.i != null && e.team !== t) u.add(e.by.i);
    if (e.team === t && e.pass) e.pass.forEach(i => u.add(i));
  });
  return u;
}
function remapEvents(g, t, map) { // 명단 칸 번호가 바뀌면 기록도 같이 (map[옛 칸] = 새 칸)
  const f = i => (i == null ? i : map[i]);
  g.events.forEach(e => {
    if (e.by && e.by.i != null && e.team !== t) e.by.i = f(e.by.i);
    if (e.pteam === t) { if (e.pidx != null) e.pidx = f(e.pidx); if (e.subOut != null) e.subOut = f(e.subOut); if (e.subIn != null) e.subIn = f(e.subIn); }
    if (e.team === t && e.pass) e.pass = e.pass.map(f);
  });
}
/* 엔트리(최대 12) 바꾸기: 남는 선수는 칸 유지, 새 선수는 뒤에 붙임, 기록에 쓰인 선수는 못 뺌. 선발은 예전 자리 순서 유지 */
function applyEntry(g, t, pids, stPids, players) {
  const old = g.roster[t], used = usedIdx(g, t), roster = [], map = {};
  for (let i = 0; i < old.length; i++) {
    const s = old[i];
    if (s.pid && pids.includes(s.pid)) { map[i] = roster.length; roster.push(s); } else if (used.has(i)) return '#' + s.no + ' 선수는 이 경기 기록에 있어서 엔트리에서 뺄 수 없어요';
  }
  pids.forEach(pid => { if (!roster.some(s => s.pid === pid)) { const p = players.find(x => x.id === pid); if (p) roster.push(slotOf(p)); } });
  const oldSt = g.starters[t].map(i => old[i] && old[i].pid);
  const keep = oldSt.map(pid => (stPids.includes(pid) ? pid : null));
  const add = stPids.filter(pid => !oldSt.includes(pid));
  const stP = oldSt.length === 4 ? keep.map(pid => (pid == null ? add.shift() : pid)) : stPids.slice();
  remapEvents(g, t, map);
  g.roster[t] = roster;
  g.starters[t] = stP.map(pid => roster.findIndex(s => s.pid === pid));
  return null;
}
/* 옛 경기(팀 이름 글자·명단 12칸) → 팀 목록에 팀을 만들거나 찾아서 연결 */
function linkTeam(g, t, avoidId) {
  let name = String(g.teams[t].name || '').trim() || (t === 'A' ? '서울' : '상대');
  const avoid = avoidId ? teamById(avoidId) : null;
  if (avoid && avoid.name === name) name += ' 2';
  const tm = TEAMS.find(x => x.name === name && x.id !== avoidId) || mkTeam(name, []);
  const used = usedIdx(g, t), taken = new Set(), keep = [], map = {};
  g.roster[t].forEach((s, i) => {
    if (s.no === '' && !used.has(i) && !g.starters[t].includes(i)) return;          // 빈 칸은 버림
    const nm0 = s.name || '';
    let p = tm.players.find(x => !taken.has(x.id) && x.no === s.no && x.cls === s.cls && !!x.f === !!s.f && !!x.o === !!s.o && !!x.r === !!s.r && (!x.name || !nm0 || x.name === nm0));
    if (p) { if (!p.name && nm0) p.name = nm0; }
    else {                                                   // 같은 번호가 이미 있으면 새 선수는 숨김으로 (팀 명단이 겹치지 않게)
      const clash = tm.players.some(x => !x.hidden && x.no === s.no);
      p = mkPlayer({ no: s.no, name: nm0, cls: s.cls, f: !!s.f, o: !!s.o, r: !!s.r, hidden: clash });
      tm.players.push(p);
    }
    taken.add(p.id); s.pid = p.id; map[i] = keep.length; keep.push(s);
  });
  remapEvents(g, t, map);
  g.starters[t] = g.starters[t].map(i => map[i]);
  g.roster[t] = keep; g.teams[t] = { id: tm.id, name: tm.name };
}
function newGame() {
  return {
    id: 'G' + uid(), v: DATA_V, name: '', tour: null, gno: '', div: '', date: today(), time: '',
    teams: { A: { id: null, name: '' }, B: { id: null, name: '' } }, roster: { A: [], B: [] }, starters: { A: [], B: [] },
    rookie: false, passMode: true, jump: null, period: 1, events: [], plen: 8, swapHalf: true, swapManual: false,
    created: Date.now(), updated: Date.now(),
  };
}
const CLASSIC = /[?&]classic\b/.test(location.search);   // 자동 점검용: 예전처럼 「서울」·「상대」 임시 명단으로 시작
const APP_PAGE = /\/app\.html$/.test(location.pathname);
function blankGame() {           // 처음 온 사람: 임시 명단 없이. 팀을 만들 때까지 저장 안 함 (2027-01-01)
  const g = newGame(); g.blank = true; g.teams.A.name = '우리 팀'; g.teams.B.name = '상대 팀'; return g;
}
const VIDEO_PAGE = location.pathname === '/app/app.html' ? '/rec?j=' : 'video.html?j=';   // 노트북 serve.py / 사이트
const goHome = () => { location.href = './'; };
function firstGame() {           // 저장된 경기가 하나도 없을 때
  if (!CLASSIC) return blankGame();
  ensureTeams();
  const g = newGame();
  const a = TEAMS.find(t => t.name === '서울') || TEAMS[0];
  let b = TEAMS.find(t => t.id !== a.id);
  if (!b) {
    const nums = [9, 21, 4, 15, 2, 6, 10, 13, 18, 24, 27, 33], cls = [2.5, 2.5, 1.5, 1.5, 2, 0.5, 3.5, 1, 2.5, 0.5, 2, 1.5];
    b = mkTeam('상대', nums.map((n, i) => mkPlayer({ no: String(n), cls: cls[i] }))); saveTeams();
  }
  [['A', a], ['B', b]].forEach(([t, tm]) => {
    const ps = tm.players.filter(p => !p.hidden && p.no !== '').slice(0, 12);
    g.teams[t] = { id: tm.id, name: tm.name }; g.roster[t] = ps.map(slotOf); g.starters[t] = ps.slice(0, 4).map((p, i) => i);
  });
  return g;
}
function upgrade(g) {           // 1차·2차에서 만든 경기도 열리게
  if (g.jump === undefined) g.jump = g.events.length ? (g.firstPoss || 'A') : null;
  delete g.firstPoss;
  ['A', 'B'].forEach(t => g.roster[t].forEach(p => { if (p.name == null) p.name = ''; }));
  if (g.plen !== 5 && g.plen !== 8) g.plen = 8;            // 옛 경기 = 8분
  if (g.swapHalf === undefined) g.swapHalf = true;
  if (g.swapManual === undefined) g.swapManual = false;
  if (!(g.v >= 3)) {
    linkTeam(g, 'A', null); linkTeam(g, 'B', g.teams.A.id);
    if (g.tour === undefined) g.tour = null;
    g.gno = g.gno || ''; g.div = g.div || ''; g.time = g.time || '';
    saveTeams();
  }
  if (g.tour && !tourById(g.tour)) g.tour = null;
  g.v = DATA_V;
  return syncGame(g);
}

let G = null;
function loadIndex() { return Store.get(K_INDEX) || []; }
function withGame(g, fn) { const keep = G; G = g; try { return fn(); } finally { G = keep; } }   // 리포트 계산 함수를 다른 경기에 그대로 씀
function idxEntry(g) {
  const s = withGame(g, scores);
  return { id: g.id, name: g.name, date: g.date, time: g.time || '', tour: g.tour || null, gno: g.gno || '', div: g.div || '',
    ta: g.teams.A.id, tb: g.teams.B.id, a: g.teams.A.name, b: g.teams.B.name, sa: s.A, sb: s.B, n: g.events.length, created: g.created || 0, updated: g.updated };
}
function saveGameObj(g, inPlace) {
  const ok1 = Store.set(K_GAME(g.id), g);
  let idx = loadIndex();
  const k = idx.findIndex(x => x.id === g.id);
  if (inPlace && k >= 0) idx[k] = idxEntry(g); else { idx = idx.filter(x => x.id !== g.id); idx.unshift(idxEntry(g)); }
  return Store.set(K_INDEX, idx) && ok1;
}
/* 같은 경기를 두 탭에서 열면 나중에 저장한 쪽이 통째로 덮어씀 → 다른 탭이 저장하는 순간 이 탭을 잠금 */
const SEEN = {};
function lockTab() {
  if (LOCKED) return; LOCKED = true;
  const d = document.createElement('div'); d.className = 'tabLock'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', '다른 탭에서 기록 중');
  d.innerHTML = '<div><b>이 경기를 다른 탭에서 쓰고 있어요</b><p>기록이 서로 덮어쓰지 않게 이 탭은 잠갔어요. 다른 탭에서 계속하거나, 여기서 하려면 아래를 누르세요. 가장 최근 기록을 불러와요.</p><button class="mbtn pri">이 탭에서 이어서 하기</button></div>';
  d.querySelector('button').onclick = () => { if (G.vid || !/app\.html$/.test(location.pathname)) location.reload(); else location.href = location.pathname + '?g=' + encodeURIComponent(G.id); };
  document.body.appendChild(d); d.querySelector('button').focus();
  document.dispatchEvent(new Event('wr-lock'));
}
addEventListener('storage', e => { if (G && G.id && !G.blank && e.key === K_GAME(G.id)) lockTab(); });
addEventListener('pageshow', e => { if (e.persisted && G && G.id && !G.blank) { const c = Store.get(K_GAME(G.id)); if (c && c.updated > (SEEN[G.id] || G.updated || 0)) lockTab(); } });
addEventListener('keydown', e => { if (LOCKED) e.stopImmediatePropagation(); }, true);
function save() {
  if (G.blank || LOCKED) return;
  const was = Store.get(K_GAME(G.id));
  if (was && was.updated > Math.max(SEEN[G.id] || 0, G.updated || 0)) { lockTab(); return; }
  G.updated = Date.now();
  SEEN[G.id] = G.updated;
  const ok = saveGameObj(G);
  Store.set(K_LAST, G.id);
  $('#saveSt').classList.toggle('bad', !ok);
  $('#saveTxt').textContent = ok ? '자동 저장됨' : '저장 안 됨 (브라우저 저장소 막힘)';
  livePush();
}
function getGame(id) {           // 저장된 경기 하나 (옛 형식이면 바꿔서 다시 저장)
  if (G && G.id === id) return G;
  const g = Store.get(K_GAME(id));
  if (!g || !g.teams || !g.roster) return null;
  const v0 = g.v;
  upgrade(g);
  if (v0 !== g.v) saveGameObj(g, true);
  return g;
}
function allGames() { return loadIndex().map(x => getGame(x.id)).filter(Boolean); }
function loadGame(id) {
  const g = getGame(id);
  if (!g) return false;
  if (g.vid && APP_PAGE) { location.href = VIDEO_PAGE + encodeURIComponent(g.vid.job); return true; }   // 영상 기록은 영상 화면에서
  G = g; resetUi(); render(); save(); return true;
}

/* ── 계산: 기록을 처음부터 따라가기 ── */
function insIndex() { let i = 0; while (i < G.events.length && G.events[i].period <= G.period) i++; return i; }
function walk(stop, targetP, cb) {
  const court = { A: G.starters.A.slice(), B: G.starters.B.slice() };
  const j = G.jump || 'A';
  let poss = j, arrow = other(j), p = 1;
  const adv = to => { while (p < to) { p++; poss = arrow; arrow = other(arrow); } };
  for (let i = 0; i < stop; i++) {
    const e = G.events[i];
    adv(e.period);
    if (e.res === 'sub') { const c = court[e.pteam]; const k = c.indexOf(e.subOut); if (k >= 0) c[k] = e.subIn; }
    if (cb) cb(i, { court: { A: court.A.slice(), B: court.B.slice() }, poss, arrow });
    if (SWITCH[e.res]) poss = other(poss);
    if (e.res === 'held' || e.held || e.res === 'arrow') arrow = other(arrow);
  }
  if (targetP) adv(targetP);
  return { court, poss, arrow };
}
function cur() { return walk(insIndex(), G.period); }
function annotate() { const out = []; walk(G.events.length, 0, (i, s) => { out[i] = s; }); return out; }
function periodDone(p) { return G.period > p || G.events.some(e => e.period > p); }
function estTimes() {
  const res = G.events.map(e => (e.time != null ? { t: e.time, est: false } : null));
  for (let p = 1; p <= MAXP; p++) {
    const L = []; G.events.forEach((e, i) => { if (e.period === p) L.push(i); });
    if (!L.length) continue;
    const anchors = [{ k: -1, t: pMax(p) }];
    L.forEach((ix, k) => { if (G.events[ix].time != null) anchors.push({ k, t: G.events[ix].time }); });
    if (periodDone(p)) anchors.push({ k: L.length, t: 0 });
    L.forEach((ix, k) => {
      if (res[ix]) return;
      let a = anchors[0], b = null;
      for (const an of anchors) { if (an.k < k) a = an; else if (an.k > k) { b = an; break; } }
      const t = b ? a.t + (b.t - a.t) * (k - a.k) / (b.k - a.k) : a.t;
      res[ix] = { t: Math.round(t), est: true };
    });
  }
  return res;
}
function scores() { const s = { A: 0, B: 0 }; G.events.forEach(e => { if (e.res === 'score') s[e.pteam]++; }); return s; }
function pl(t, idx) { return idx == null ? null : G.roster[t][idx]; }
function no(t, idx) { const p = pl(t, idx); return p ? p.no : ''; }
function nm(t, idx) { const p = pl(t, idx); return p && p.name ? p.name : ''; }
function who(t, idx) { const p = pl(t, idx); if (!p) return '—'; return '#' + p.no + (p.name ? ' ' + p.name : ''); }
function effCls(p) { return Math.max(0, p.cls - (G.rookie && p.r ? 0.5 : 0)); }
function grade(t, court) {
  let sum = 0, bonus = 0;
  court[t].forEach(i => { const p = pl(t, i); if (!p) return; sum += effCls(p); if (p.f) bonus += p.cls <= 1.5 ? 0.5 : 1.0; if (p.o) bonus += 0.5; });   // o = 45세 이상 (일본 연맹 경기규정 제20조: 1명마다 +0.5)
  const limit = 8 + bonus;
  return { sum, limit, over: sum > limit + 1e-9 };
}
function bench(t, court) { const on = new Set(court[t]); return G.roster[t].map((p, i) => i).filter(i => !on.has(i) && G.roster[t][i].no !== ''); }

/* ── 입력 상태 ── */
const ui = {};
function resetUi() {
  Object.assign(ui, { touches: [], touchedSince: false, timeMode: false, pendingTime: null, timeLocked: false, lockedTime: null, sub: null,
    delStreak: 0, delOk: false, sel: null, filterAll: false, tab: 'input', rmode: 'live', rteam: 'A', modal: null, flash: null, newId: null,
    subTeam: 'A', peek: false });
}
function calm() { ui.delStreak = 0; ui.delOk = false; }

/* ── 동작 ── */
function needJump() { if (G.jump) return false; toast('먼저 팁오프 — 공 잡은 팀을 고르세요 (← 왼쪽 · → 오른쪽)', true); return true; }
function setJump(t) { G.jump = t; ui.touches = []; save(); render(); toast('팁오프 ' + G.teams[t].name + ' → 공격 · 화살표는 ' + G.teams[other(t)].name); }
function addTouch(t, i) {
  calm();
  if (!G.jump) { setJump(t); return; }
  if (ui.sub) {
    if (ui.sub.bench != null && t === ui.sub.t) { doSub(i); return; }
    toast(ui.sub.bench == null ? '들어갈 벤치 선수를 먼저 고르세요' : '교체하는 팀의 코트 선수를 고르세요', true); return;
  }
  const last = ui.touches[ui.touches.length - 1];
  if (G.passMode) {
    if (last && last.t === t && last.i === i) { ui.flash = t + i; render(); return; }
    ui.touches.push({ t, i });
    if (ui.touches.length > 12) ui.touches.shift();
  } else ui.touches = [{ t, i }];
  ui.touchedSince = true;
  ui.flash = t + i;
  render();
}
function slotKey(i) {
  if (needJump()) return;
  if (ui.sub && ui.sub.bench != null) { doSub(i); return; }
  addTouch(cur().poss, i);
}
function record(ev) {
  const isRes = TIMED.includes(ev.res);
  const e = Object.assign({ id: uid(), period: G.period, time: isRes ? ui.pendingTime : null, kind: '', pass: [], pm: G.passMode, src: '수기', pidx: null }, ev);
  G.events.splice(insIndex(), 0, e);
  if (isRes) { ui.pendingTime = null; ui.timeLocked = false; ui.lockedTime = null; ui.touchedSince = false; }
  ui.touches = []; ui.newId = e.id; ui.peek = false;
  ui.sel = (e.res === 'to' || e.res === 'err') && !e.held ? e.id : null;
  calm(); save(); render();
  if (isRes && e.res !== 'err' && e.time == null && autoTimeOk()) enterTime();   // 결과 바로 뒤 시간 칸 (Esc·다른 키 = 건너뜀). 실책은 경기가 안 멈추니 안 엶 → 바로 다음 자리 키 (12-19). Enter로는 넣을 수 있음
  return e;
}
function autoTimeOk() { try { return !window.matchMedia('(pointer: coarse)').matches; } catch (x) { return true; } }
function flipArrow() {
  if (needJump()) return;
  calm();
  const st = cur();
  G.events.splice(insIndex(), 0, { id: uid(), period: G.period, time: null, res: 'arrow', team: st.poss, pteam: st.poss, pidx: null, kind: '', pass: [], pm: G.passMode, src: '수기' });
  save(); render();
  toast('화살표 직접 뒤집음 → ' + G.teams[other(st.arrow)].name + ' (지우기로 되돌림)');
}
function swapCourt() {
  G.swapManual = !G.swapManual;
  save(); render();
  toast('코트 바꿈 — 왼쪽 ' + G.teams[leftT()].name + ' · 오른쪽 ' + G.teams[other(leftT())].name + ' (기록은 그대로)');
}
function setPlen(m) {
  if (m !== 5 && m !== 8) return;
  G.plen = m; save(); render(); toast('경기 시간 ' + m + '분 (1P~4P · 연장 3분)');
}
/* 공격이 끝나기 전에 멈춘 경우(수비파울·헬드볼 유지·타임아웃·교체)에도 그때까지의 패스를 그 줄에 남김 (12-19 대표님).
   그 뒤는 다시 인바운드부터라 새 패스 라인. 패스 통계(공격 1회 기준)에는 안 들어가고 기록·내보내기에만 */
function touchPass(off, list) {
  if (!G.passMode) return [];
  const c = cur().court[off], m = list.filter(x => x.t === off).map(x => c[x.i]);
  return m.filter((v, k) => k === 0 || v !== m[k - 1]);
}
function result(res) {
  if (res === 'back') { backspace(); return; }
  if (needJump()) return;
  if (ui.sub) ui.sub = null;
  if (res === 'tout') { hit(res); openTout(); return; }
  const st = cur(), off = st.poss, def = other(off);
  if (res === 'poss') { hit(res); record({ res, team: off, pteam: off }); toast('공격 수정 → ' + G.teams[def].name + ' (기록·통계엔 안 들어가요)'); return; }
  const mine = ui.touches.filter(x => x.t === off).map(x => st.court[off][x.i]);
  const ded = mine.filter((v, k) => k === 0 || v !== mine[k - 1]);
  if (res === 'held') {
    hit(res);
    if (st.arrow === off) {
      record({ res: 'held', team: off, pteam: off, pass: touchPass(off, ui.touches) });
      toast('헬드볼 — 화살표가 ' + G.teams[off].name + ' → 공격 유지 · 화살표 ' + G.teams[def].name);
    } else {
      const pidx = ded.length ? ded[ded.length - 1] : null;
      record({ res: 'to', team: off, pteam: off, pidx, pass: G.passMode ? ded : (pidx != null ? [pidx] : []), kind: '헬드볼', held: true });
      toast('헬드볼 — ' + G.teams[off].name + ' 턴오버 → ' + G.teams[def].name + ' 공격 · 화살표 ' + G.teams[off].name);
    }
    return;
  }
  let pteam = off, pidx = null, pass = [];
  if (res === 'dfoul' || res === 'err') {
    const last = ui.touches[ui.touches.length - 1];
    if (res === 'dfoul' && last && last.t === def) { hit(res); recPick('dfoul', st.court[def][last.i], ''); return; }   // 수비 카드를 직접 눌렀으면 그 선수
    hit(res); openPick(res); return;
  } else {
    if (ded.length) pidx = ded[ded.length - 1];
    if (pidx == null) { warnSlot('먼저 자리 키 4·5·1·2 (선수 없이 ' + RES[res] + ' 안 됨)'); return; }
    pass = G.passMode ? ded : [pidx];
  }
  hit(res);
  record({ res, team: off, pteam, pidx, pass });
  toast(G.teams[pteam].name + ' ' + who(pteam, pidx) + ' ' + RES[res]);
}
/* 수비파울·실책은 누가 했는지 물어봄 (12-19 대표님: 마지막 자리로 상대 선수가 바로 적혔음). 패스 라인은 그대로 남음.
   앱이 아는 공격팀이 실제와 다르면 여기서 바로 뒤집기 (그때까지 누른 자리도 그 팀 선수로) */
function openPick(res) { ui.modal = { type: 'pick', res, kind: '' }; drawPick(); }
function pickTeam(res) { const off = cur().poss; return res === 'dfoul' ? other(off) : off; }
function pickDef() {            // 실책은 마지막에 공을 만진 선수를 미리 골라 둠
  if (ui.modal.res !== 'err') return null;
  const off = cur().poss, l = ui.touches.filter(x => x.t === off).pop(); return l ? l.i : null;
}
function slotCards(t, court, attr, on) {
  return court.map((ix, slot) => { const p = pl(t, ix) || { no: '?', name: '' };
    return '<button class="tcard' + (on === slot ? ' on' : '') + '" ' + attr + '="' + slot + '"><span class="kc">' + SLOTKEY[slot] + '</span><b class="mono">' + esc(p.no) + '</b>' + (p.name ? '<small>' + esc(p.name) + '</small>' : '') + '</button>'; }).join('');
}
function drawPick() {
  const m = ui.modal, st = cur(), off = st.poss, t = pickTeam(m.res), def = pickDef(), ps = touchPass(off, ui.touches);
  openModal('<div class="mHead"><b>' + RES[m.res] + ' — ' + esc(G.teams[t].name) + ' 누구?</b><button class="xbtn" data-m="no" aria-label="닫기">×</button></div><div class="mBody">' +
    '<div class="pkInfo"><span>지금 공격 <b class="t' + off + '">' + esc(G.teams[off].name) + '</b></span><button class="mbtn sm" data-m="pkFlip">공격팀이 반대예요 <span class="kbd">.</span></button></div>' +
    '<div class="tcol t' + t + ' on"><div class="tcards pk">' + slotCards(t, st.court[t], 'data-pk', def) + '</div></div>' +
    (m.res === 'err' ? '<div class="tags pkTags">' + KINDS.err.map(k => '<button class="tag' + (m.kind === k ? ' on' : '') + '" data-pkk="' + esc(k) + '">' + esc(k) + '</button>').join('') + '</div><p class="hint">종류는 안 골라도 돼요. 고를 거면 선수보다 먼저 누르세요.</p>' : '') +
    (ps.length ? '<p class="pkPass">여기까지 패스 <b class="mono">' + passTxt(off, ps) + '</b> · 그대로 남아요</p>' : '') + '</div>' +
    '<div class="mFoot"><button class="mbtn" data-m="no">그만두기 <span class="kbd">⌫</span></button>' + (def != null ? '<button class="mbtn pri" data-m="pkOk">' + esc(who(t, st.court[t][def])) + '로 기록 <span class="kbd">Enter</span></button>' : '') + '</div>', false, 'toutM');
}
function pickSlot(slot) { const m = ui.modal, ix = cur().court[pickTeam(m.res)][slot]; if (ix != null) recPick(m.res, ix, m.kind); }
function recPick(res, pidx, kind) {
  const off = cur().poss, pteam = res === 'dfoul' ? other(off) : off;
  let pass = touchPass(off, ui.touches);
  if (res === 'err' && !pass.length) pass = [pidx];
  closeModal();
  record({ res, team: off, pteam, pidx, pass, kind: kind || '' });
  toast(G.teams[pteam].name + ' ' + who(pteam, pidx) + ' ' + RES[res] + (res === 'dfoul' && pass.length ? ' · 패스는 남아 있어요' : ''));
}
function pickFlip() {
  const off = cur().poss, keep = ui.touches.filter(x => x.t === off).map(x => ({ t: other(off), i: x.i })), m = ui.modal;
  record({ res: 'poss', team: off, pteam: off });
  ui.touches = keep; ui.touchedSince = keep.length > 0; ui.modal = m; render(); drawPick();
  toast('공격팀을 ' + G.teams[other(off)].name + '로 바꿨어요');
}
function pickKey(e) {
  const k = keyOf(e);
  if (k === 'Tab') return;
  e.preventDefault(); if (e.repeat) return;
  if (k === 'Escape' || k === 'Backspace' || k === 'Delete') { closeModal(); return; }
  if (k === '.' || k === ',') { pickFlip(); return; }
  if (k.length === 1 && KEY2SLOT[k] != null) { pickSlot(KEY2SLOT[k]); return; }
  if (k === 'Enter') { const d = pickDef(); if (d != null) pickSlot(d); else toast('선수를 고르세요 — 4·5·1·2', true); }
}
const passTxt = (t, ps) => ps.map(ix => esc(no(t, ix))).join(' → ');
/* 한 공격 안에서 끊긴 토막: i번째 기록 바로 앞까지 거슬러 올라가며, 같은 공격 중의 수비파울·타임아웃·헬드볼·교체를 모음 */
function possCuts(i, team) {
  const out = [], p = G.events[i] ? G.events[i].period : G.period;
  for (let k = i - 1; k >= 0; k--) {
    const e = G.events[k];
    if (e.period !== p || ENDS.includes(e.res) || e.res === 'poss') break;
    if (e.res === 'arrow' || e.team !== team) continue;
    if (e.res === 'sub' && !(e.pass && e.pass.length)) continue;
    out.unshift(e);
  }
  return out;
}
function cutName(e) {
  if (e.res === 'dfoul') return G.teams[e.pteam].name + ' ' + (e.pidx != null ? '#' + no(e.pteam, e.pidx) + ' ' : '') + '수비파울';
  if (e.res === 'tout') return (isBenchTO(e) ? G.teams[e.pteam].name + ' 벤치' : e.kind) + ' 타임아웃';
  if (e.res === 'tip') return G.teams[e.pteam].name + ' ' + (e.pidx != null ? '#' + no(e.pteam, e.pidx) + ' ' : '') + '쳐내기';
  return e.res === 'held' ? '헬드볼' : '교체';
}
const cutHtml = cs => cs.map(c => (c.pass && c.pass.length ? '<span class="sg">' + passTxt(c.team, c.pass) + '</span>' : '') + '<span class="cutm ' + c.res + '">' + esc(cutName(c)) + '</span>').join('');

/* 지난 기록 고치기 (12-19 대표님): 공격팀·결과·선수·종류·패스·시간. 저장을 눌러야 바뀜.
   고쳐도 뒤쪽 기록의 공격팀은 그대로 (필요하면 「공격 수정」 줄을 넣거나 빼서 맞춤) */
const EDITABLE = e => ENDS.includes(e.res) || e.res === 'dfoul' || e.res === 'tout' || e.res === 'held' || (e.res === 'sub' && e.pm);
function openEv(id) {
  const ix = G.events.findIndex(x => x.id === id); if (ix < 0) return;
  const e = G.events[ix];
  if (ui.timeMode) skipTime(true);
  ui.modal = { type: 'ev', id, court: annotate()[ix].court, res: e.res, team: e.team, pteam: e.pteam, pidx: e.pidx, kind: e.kind || (e.res === 'tout' ? '벤치' : ''), pass: (e.pass || []).slice(), time: e.time != null ? fmt(e.time) : '', pi: null, held: !!e.held, pm: e.pm !== false, more: false };
  drawEv();
}
function drawEv() {
  const m = ui.modal, main = ENDS.includes(m.res) || m.res === 'dfoul', tout = m.res === 'tout';
  const seg = (lbl, body) => '<div class="evSec"><h5>' + lbl + '</h5>' + body + '</div>';
  const chip = (on, attr, txt, cls) => '<button class="evc' + (on ? ' on' : '') + (cls ? ' ' + cls : '') + '" ' + attr + '>' + txt + '</button>';
  const pc = (t, ix, attr, on) => { const p = pl(t, ix) || { no: '?', name: '' }; return '<button class="evp t' + t + (on ? ' on' : '') + '" ' + attr + '="' + ix + '"><b class="mono">' + esc(p.no) + '</b>' + (p.name ? '<small>' + esc(p.name) + '</small>' : '') + '</button>'; };
  let h = '';
  if (main && !m.held) {
    h += seg('공격팀', '<div class="evRow">' + [leftT(), other(leftT())].map(t => chip(m.team === t, 'data-evt="' + t + '"', esc(G.teams[t].name), 't' + t)).join('') + '</div>');
    h += seg('결과', '<div class="evRow">' + RESULTS.map(r => chip(m.res === r, 'data-evr="' + r + '"', RES[r])).join('') + '</div>');
  }
  if (tout) {
    h += seg('종류', '<div class="evRow">' + TKIND.map(k => chip(m.kind === k, 'data-evk="' + k + '"', k)).join('') + '</div>');
    h += seg(m.kind === '벤치' ? '부른 팀' : '요청한 팀', '<div class="evRow">' + [leftT(), other(leftT())].map(t => chip(m.pteam === t, 'data-evq="' + t + '"', esc(G.teams[t].name), 't' + t)).join('') + '</div>');
  }
  if (main || (tout && m.kind !== '벤치')) {
    const t = m.pteam, on = m.court[t].slice(); if (m.pidx != null && !on.includes(m.pidx)) on.push(m.pidx);
    const rest = G.roster[t].map((p, i) => i).filter(i => !on.includes(i) && G.roster[t][i].no !== '');
    h += seg(tout ? '요청한 선수' : m.res === 'dfoul' ? '파울한 수비 선수' : '선수', '<div class="evRow">' + on.concat(m.more ? rest : []).map(i => pc(t, i, 'data-evp', m.pidx === i)).join('') +
      (!m.more && rest.length ? '<button class="mbtn sm" data-m="evMore">벤치 선수도</button>' : '') + '</div>');
  }
  if (KINDS[m.res] && !m.held) h += seg('종류', '<div class="evRow">' + KINDS[m.res].filter(k => k !== '헬드볼' || m.kind === k).map(k => chip(m.kind === k, 'data-evk="' + esc(k) + '"', esc(k))).join('') + '</div>');
  if (m.pm) {
    h += seg(ENDS.includes(m.res) ? '패스 라인' : '끊기기 전 패스 라인', '<div class="evPass">' + (m.pass.length ? m.pass.map((i, k) => '<button class="evx' + (m.pi === k ? ' on' : '') + '" data-evi="' + k + '">' + esc(no(m.team, i)) + '</button>').join('<span class="tarrow">→</span>') : '<span class="hint">없음</span>') +
      (m.pi != null ? '<button class="mbtn sm" data-m="evDel" style="color:var(--red)">이 패스 빼기</button>' : '') + '</div>' +
      '<p class="hint">' + (m.pi != null ? '바꿀 선수를 누르세요 (' + (m.pi + 1) + '번째)' : '선수를 누르면 맨 뒤에 붙어요. 가운데를 고치려면 위에서 그 번호를 먼저 누르세요.') + '</p>' +
      '<div class="evRow">' + m.court[m.team].map(i => pc(m.team, i, 'data-eva', false)).join('') + '</div>');
  }
  if (TIMED.includes(m.res)) h += seg('시간', '<input class="mono evTime" id="evTime" inputmode="numeric" autocomplete="off" value="' + esc(m.time) + '" placeholder="추정"> <span class="hint">512 → 5:12 · 비우면 추정</span>');
  openModal('<div class="mHead"><b>기록 고치기</b><button class="xbtn" data-m="no" aria-label="닫기">×</button></div><div class="mBody">' + h + '</div><div class="mFoot"><button class="mbtn" data-m="no">그만두기</button><button class="mbtn pri" data-m="evSave">저장</button></div>', false, 'evM', true);
}
function evClick(b, d) {
  const m = ui.modal, inp = $('#evTime'); if (inp) m.time = inp.value;
  const slotTo = (from, to, i) => { const k = m.court[from].indexOf(i); return k < 0 ? null : m.court[to][k]; };
  if (d.m === 'no') { closeModal(); return; }
  if (d.m === 'evSave') { saveEv(); return; }
  if (d.m === 'evMore') m.more = true;
  else if (d.m === 'evDel') { m.pass.splice(m.pi, 1); m.pi = null; evLast(); }
  else if (d.evt && d.evt !== m.team) {          // 공격팀을 잘못 알고 적은 줄: 같은 자리의 상대 팀 선수로 옮김
    const o = m.team, n = d.evt;
    m.pass = m.pass.map(i => slotTo(o, n, i)).filter(i => i != null);
    const np = other(m.pteam); m.pidx = m.pidx == null ? null : slotTo(m.pteam, np, m.pidx); m.pteam = np; m.team = n; m.pi = null; m.more = false;
  } else if (d.evr && d.evr !== m.res) {
    const was = m.res === 'dfoul'; m.res = d.evr; const now = m.res === 'dfoul';
    if (was !== now) { m.pteam = now ? other(m.team) : m.team; m.pidx = now ? null : (m.pass.length ? m.pass[m.pass.length - 1] : null); m.more = false; }
    if (!(KINDS[m.res] || []).includes(m.kind)) m.kind = '';
  } else if (d.evk) { m.kind = m.kind === d.evk && m.res !== 'tout' ? '' : d.evk; if (m.res === 'tout' && m.kind === '벤치') m.pidx = null; }
  else if (d.evq && d.evq !== m.pteam) { m.pteam = d.evq; m.pidx = null; }
  else if (d.evp != null) m.pidx = m.res === 'tout' && m.pidx === +d.evp ? null : +d.evp;
  else if (d.evi != null) m.pi = m.pi === +d.evi ? null : +d.evi;
  else if (d.eva != null) { if (m.pi != null) { m.pass[m.pi] = +d.eva; m.pi = null; } else m.pass.push(+d.eva); evLast(); }
  drawEv();
}
function evLast() { const m = ui.modal; if (m.res === 'score' && m.pass.length) m.pidx = m.pass[m.pass.length - 1]; }   // 득점은 마지막에 만진 선수
function saveEv() {
  const m = ui.modal, ix0 = G.events.findIndex(x => x.id === m.id); if (ix0 < 0) { closeModal(); return; }
  const e = G.events[ix0], main = ENDS.includes(m.res) || m.res === 'dfoul';
  if (main && !m.held && m.pidx == null) { toast(m.res === 'dfoul' ? '파울한 수비 선수를 고르세요' : '선수를 고르세요', true); return; }
  if (m.res === 'tout' && m.kind === '장비' && m.pidx == null) { toast('요청한 선수를 고르세요', true); return; }
  let time = null;
  if (String(m.time).trim()) { const r = parseTime(m.time, e.period); if (r.err) { toast(r.err, true); return; } time = r.t; }
  // 고치기 전 공격팀 흐름 → 고친 뒤에도 이 줄은 고른 팀, 뒤쪽 줄은 예전 그대로
  const a0 = annotate(), nx = G.events.slice(ix0 + 1).find(x => x.period === e.period && (ENDS.includes(x.res) || x.res === 'dfoul' || x.res === 'held'));
  const want = m.team !== e.team ? other(a0[ix0].poss) : a0[ix0].poss, nxWant = nx ? a0[G.events.indexOf(nx)].poss : null;
  let pass = m.pass.filter((v, k) => k === 0 || v !== m.pass[k - 1]);
  if (main && m.res !== 'dfoul' && m.pidx != null && (!m.pm || !pass.length)) pass = [m.pidx];
  Object.assign(e, { res: m.res, team: m.team, pteam: m.pteam, pidx: m.pidx, kind: m.kind, pass });
  if (TIMED.includes(m.res)) e.time = time;
  const mk = t => ({ id: uid(), period: e.period, time: null, res: 'poss', team: t, pteam: t, pidx: null, kind: '', pass: [], pm: e.pm, src: '수기' });
  const at = x => G.events.indexOf(x);
  if (annotate()[at(e)].poss !== want) { const p = G.events[at(e) - 1]; if (p && p.res === 'poss' && p.period === e.period) G.events.splice(at(p), 1); else G.events.splice(at(e), 0, mk(other(want))); }
  if (nx && annotate()[at(nx)].poss !== nxWant) { const p = G.events.slice(at(e) + 1, at(nx)).find(x => x.res === 'poss'); if (p) G.events.splice(at(p), 1); else G.events.splice(at(e) + 1, 0, mk(annotate()[at(e) + 1].poss)); }
  if (!G.events.slice(at(e) + 1).some(x => x.period === G.period)) ui.touches = ui.touches.filter(x => x.t === cur().poss);
  calm(); ui.sel = null; ui.newId = e.id; closeModal(); save(); render();
  toast('고쳤어요: ' + describe(e) + ' · 지금 공격 ' + G.teams[cur().poss].name);
}
/* 마지막 줄을 지우면 그 줄의 패스 라인을 다시 살려서 결과만 새로 누르면 되게 */
function backPass(e) {
  if (!G.passMode || !e.pm || !e.pass || !e.pass.length || ui.touches.length || e.period !== G.period) return false;
  const st = cur(); if (st.poss !== e.team) return false;
  const sl = e.pass.map(i => st.court[e.team].indexOf(i)); if (sl.some(i => i < 0)) return false;
  ui.touches = sl.map(i => ({ t: e.team, i })); return true;
}
/* 타임아웃 */
/* 12-19 대표님: 종류 먼저 (1 장비 · 2 레프리 · 3 벤치). 장비·레프리는 요청한 선수(소속·등번호), 벤치는 팀만.
   규정 2026 56~58조: 타임아웃은 코치만, 장비는 선수 요청, 레프리는 선수 없이도 가능.
   기록: team = 공격팀, pteam = 요청한 팀, pidx = 요청한 선수, pass = 타임아웃 전까지의 패스 라인 (공격·통계엔 안 들어감).
   kind가 빈 옛 기록 = 벤치. 타임아웃 전후 비교·예상 라인업은 벤치 타임아웃만 봄 */
const TKIND = ['장비', '레프리', '벤치'];
const isBenchTO = e => e.res === 'tout' && (!e.kind || e.kind === '벤치');
function toutLabel(e) {
  const k = (e.kind || '벤치') + ' 타임아웃';
  if (isBenchTO(e)) return G.teams[e.pteam].name + ' ' + k;
  return k + (e.pidx != null ? ' · ' + G.teams[e.pteam].name + ' ' + who(e.pteam, e.pidx) : '');
}
function openTout() { ui.modal = { type: 'tout', kind: null, t: cur().poss }; drawTout(); }
function drawTout() {
  const m = ui.modal, L = leftT(), R = other(L), st = cur();
  const back = (l) => '<div class="mFoot"><button class="mbtn" data-m="' + (m.kind ? 'toutBack' : 'no') + '">' + l + ' <span class="kbd">⌫</span></button>';
  const head = '<div class="mHead"><b>' + (m.kind ? m.kind + ' 타임아웃 — ' + (m.kind === '벤치' ? '어느 팀?' : '누가 요청했나요?') : '어떤 타임아웃?') + '</b><button class="xbtn" data-m="no" aria-label="닫기">×</button></div><div class="mBody">';
  if (!m.kind) {
    const sub = { 장비: '선수가 요청', 레프리: '부상·상황 정리', 벤치: '코치가 요청' };
    openModal(head + '<div class="toutKinds">' + TKIND.map((k, i) => '<button class="mbtn" data-tkind="' + k + '"><span class="kbd">' + (i + 1) + '</span><b>' + k + '</b><small>' + sub[k] + '</small></button>').join('') + '</div></div>' + back('그만두기') + '</div>', false, 'toutM');
    return;
  }
  if (m.kind === '벤치') {
    const bt = t => '<button class="mbtn toutT t' + t + '" data-tout="' + t + '">' + (t === L ? '<span class="kbd">←</span> ' : '') + esc(G.teams[t].name) + (t === R ? ' <span class="kbd">→</span>' : '') + '</button>';
    openModal(head + '<div class="toutPick">' + bt(L) + bt(R) + '</div></div>' + back('뒤로') + '</div>', false, 'toutM');
    return;
  }
  const col = t => '<div class="tcol t' + t + (m.t === t ? ' on' : '') + '"><h5>' + (t === L ? '<span class="kbd">←</span> ' : '') + esc(G.teams[t].name) + (t === R ? ' <span class="kbd">→</span>' : '') + '</h5><div class="tcards">' +
    st.court[t].map((ix, slot) => { const p = pl(t, ix) || { no: '?', name: '' };
      return '<button class="tcard" data-tp="' + t + slot + '"><span class="kc">' + SLOTKEY[slot] + '</span><b class="mono">' + esc(p.no) + '</b>' + (p.name ? '<small>' + esc(p.name) + '</small>' : '') + '</button>'; }).join('') + '</div></div>';
  openModal(head + '<div class="tcols">' + col(L) + col(R) + '</div><p class="hint">선수를 누르세요. 키보드는 <b>← →</b> 팀, <b>4 5 1 2</b> 선수.</p></div>' + back('뒤로') +
    (m.kind === '레프리' ? '<button class="mbtn pri" data-m="toutNone">선수 없이 기록 <span class="kbd">Enter</span></button>' : '') + '</div>', false, 'toutM');
}
function toutPlayer(t, slot) { const ix = cur().court[t][slot]; if (ix != null) recTout(t, ix); }
function toutKey(e) {
  const m = ui.modal, k = keyOf(e);
  if (k === 'Tab') return;
  e.preventDefault(); if (e.repeat) return;
  if (k === 'Escape') { closeModal(); return; }
  if (k === 'Backspace' || k === 'Delete') { if (m.kind) { m.kind = null; drawTout(); } else closeModal(); return; }
  if (!m.kind) { const i = ['1', '2', '3'].indexOf(k); if (i >= 0) { m.kind = TKIND[i]; drawTout(); } return; }
  if (k === 'ArrowLeft' || k === 'ArrowRight') { const t = k === 'ArrowLeft' ? leftT() : other(leftT()); if (m.kind === '벤치') recTout(t, null); else { m.t = t; drawTout(); } return; }
  if (m.kind === '벤치') return;
  if (k.length === 1 && KEY2SLOT[k] != null) { toutPlayer(m.t, KEY2SLOT[k]); return; }
  if (k === 'Enter') { if (m.kind === '레프리') recTout(cur().poss, null); else toast('요청한 선수를 고르세요 — 4·5·1·2', true); }
}
function recTout(t, pidx) {
  const kind = ui.modal.kind, st = cur(), off = st.poss;
  const pass = touchPass(off, ui.touches);
  closeModal();
  const e = record({ res: 'tout', team: off, pteam: t, pidx, kind, pass });
  const n = G.events.filter(x => isBenchTO(x) && x.pteam === t).length;
  toast(toutLabel(e) + (kind === '벤치' ? ' (이번 경기 ' + n + '번째)' : '') + (G.passMode ? ' · 다시 인바운드부터' : ''));
}
function warnSlot(msg) {
  toast(msg, true);
  const c = $('#court'); c.classList.remove('nudge'); void c.offsetWidth; c.classList.add('nudge');
}
function backspace() {
  if (ui.sub) { if (ui.sub.bench != null) ui.sub.bench = null; else ui.sub = null; render(); return; }
  if (ui.touches.length) { ui.touches.pop(); render(); return; }
  let ix = -1; G.events.forEach((e, i) => { if (e.period === G.period) ix = i; });
  if (ix < 0) { toast(pLabel(G.period) + '에 지울 기록이 없어요'); return; }
  if (ui.delStreak >= 3 && !ui.delOk) {
    confirmBox('계속 지울까요?', '방금 기록을 ' + ui.delStreak + '개 연속으로 지웠어요. 하나 더 지우면 <b>' + esc(describe(G.events[ix])) + '</b> 줄이 사라져요.',
      '계속 지우기', () => { ui.delOk = true; delEvent(ix); });
    return;
  }
  delEvent(ix);
}
function delEvent(ix) {
  const e = G.events[ix];
  G.events.splice(ix, 1);
  ui.delStreak++;
  if (ui.sel === e.id) ui.sel = null;
  const back = backPass(e);
  save(); render();
  toast('지움: ' + describe(e) + (back ? ' · 패스는 살려 뒀어요' : ''));
}
function describe(e) {
  if (e.res === 'sub') return G.teams[e.pteam].name + ' 교체 #' + no(e.pteam, e.subOut) + '→#' + no(e.pteam, e.subIn);
  if (e.res === 'poss') return pLabel(e.period) + ' 공격 수정';
  if (e.res === 'held') return pLabel(e.period) + ' 헬드볼(공격 유지)';
  if (e.res === 'arrow') return pLabel(e.period) + ' 화살표 직접 뒤집음';
  if (e.res === 'tout') return pLabel(e.period) + ' ' + toutLabel(e);
  return pLabel(e.period) + ' ' + G.teams[e.pteam].name + (e.pidx != null ? ' ' + who(e.pteam, e.pidx) : '') + ' ' + RES[e.res];
}
function startSub(t, benchIdx) {
  calm();
  if (ui.sub && ui.sub.t === t && benchIdx == null) { ui.sub = null; render(); return; }
  ui.sub = { t, bench: benchIdx == null ? null : benchIdx };
  render();
}
function doSub(slot) {          // 벤치 칩 → 카드(또는 자리 키) 마우스 흐름
  const t = ui.sub.t, inn = ui.sub.bench;
  ui.sub = null;
  subRec(t, slot, inn);
}
function subRec(t, slot, inn) {  // 교체 기록 하나 (기록 방식·등급 계산은 예전 그대로)
  const st = cur();
  const out = st.court[t][slot];
  if (out == null || inn == null) { render(); return false; }
  record({ res: 'sub', team: st.poss, pteam: t, pidx: inn, subOut: out, subIn: inn, pass: touchPass(st.poss, ui.touches) });
  ui.sel = null; ui.subTeam = t;
  const gr = grade(t, cur().court);
  toast(G.teams[t].name + ' 교체: #' + no(t, out) + ' 나가고 #' + no(t, inn) + ' 들어옴' + (gr.over ? ' · ⚠ 등급 초과' : ''), gr.over);
  render();
  return true;
}

/* 교체 창 (Space · 교체 버튼): 팀 ←/→/Tab → 나갈 선수 자리 키(4·5·1·2) → 들어올 선수 벤치 번호(1~8) → Enter. 확정 뒤에도 창 유지, Esc로 닫기 */
function openSub(t) {
  if (needJump()) return;
  calm(); ui.sub = null;
  if (ui.timeMode) skipTime(true);
  ui.modal = { type: 'sub', t: t || ui.subTeam || 'A', out: null, inn: null };
  render(); drawSub();
}
function setSubTeam(t) { const m = ui.modal; if (m.t === t) return; m.t = t; m.out = null; m.inn = null; drawSub(); }
function drawSub() {
  const m = ui.modal, t = m.t, st = cur(), L = leftT();
  const b = bench(t, st.court).slice(0, 8);
  const ready = m.out != null && m.inn != null;
  const pcard = (idx, attr, key, on) => {
    const p = pl(t, idx) || { no: '?', name: '', cls: 0 };
    return '<button class="sbP ' + t + (on ? ' on' : '') + '" ' + attr + '><span class="kc">' + key + '</span><b class="mono">#' + esc(p.no) + '</b>' +
      '<small>' + (p.name ? esc(p.name) : '&nbsp;') + '</small><span class="g mono">' + f1(effCls(p)) + (p.f ? ' 여' : '') + (p.o ? ' 45+' : '') + '</span></button>';
  };
  const teams = [L, other(L)].map((x, k) => '<button class="stBtn ' + x + (x === t ? ' on' : '') + '" data-subt="' + x + '"><span class="kbd">' + (k ? '→' : '←') + '</span>' + esc(G.teams[x].name) + '</button>').join('');
  const outs = st.court[t].map((idx, slot) => pcard(idx, 'data-sout="' + slot + '"', SLOTKEY[slot], m.out === slot)).join('');
  let ins = b.map((idx, k) => pcard(idx, 'data-sin="' + idx + '"', k + 1, m.inn === idx)).join('');
  if (!b.length) ins = '<div class="empty">벤치 선수가 없어요</div>';
  const g0 = grade(t, st.court);
  let gtxt = '등급 <b class="mono">' + f1(g0.sum) + '</b> / ' + f1(g0.limit);
  let gover = g0.over;
  if (ready) {
    const c = { A: st.court.A.slice(), B: st.court.B.slice() }; c[t][m.out] = m.inn;
    const g1 = grade(t, c); gover = g1.over;
    gtxt += ' → 교체 뒤 <b class="mono">' + f1(g1.sum) + '</b> / ' + f1(g1.limit) + (g1.over ? ' 초과' : '');
  }
  const step = m.out == null ? 'out' : (m.inn == null ? 'in' : 'ok');
  const guide = step === 'out' ? '① 나갈 선수 — 자리 키 <b class="mono">4 5 1 2</b> 또는 누르기 · ⌫ 닫기'
    : step === 'in' ? '② 들어올 선수 — 벤치 번호 <b class="mono">1~' + Math.max(1, b.length) + '</b> 또는 누르기 · ⌫ 뒤로'
    : '③ <b>Enter</b> 확정 · ⌫ 뒤로';
  openModal('<div class="mHead"><b>교체</b><div class="stTeams">' + teams + '</div><button class="xbtn" data-m="no" aria-label="닫기">×</button></div>' +
    '<div class="mBody subBody step-' + step + '"><p class="sGuide">' + guide + '</p>' +
    '<div class="sSec sOut"><h5>나갈 선수 <small>코트 · 자리 키</small></h5><div class="sGrid four">' + outs + '</div></div>' +
    '<div class="sSec sIn"><h5>들어올 선수 <small>벤치 · 번호 키</small></h5><div class="sGrid">' + ins + '</div></div></div>' +
    '<div class="mFoot"><span class="sGrade' + (gover ? ' over' : '') + '">' + (gover ? '⚠ ' : '') + gtxt + '</span>' +
    '<button class="mbtn" data-m="no">닫기 <span class="kbd">⌫</span></button><button class="mbtn pri" data-m="subok"' + (ready ? '' : ' disabled') + '>확정 <span class="kbd">Enter</span></button></div>', false, 'sub');
}
function confirmSub() {
  const m = ui.modal; if (!m || m.type !== 'sub') return;
  if (m.out == null || m.inn == null) { toast(m.out == null ? '나갈 선수(자리 키 4·5·1·2)부터 고르세요' : '들어올 벤치 선수 번호를 고르세요', true); return; }
  const ok = subRec(m.t, m.out, m.inn);
  if (!ui.modal || ui.modal.type !== 'sub') return;
  if (ok) { m.out = null; m.inn = null; }
  drawSub();
}
function subKey(e) {
  const m = ui.modal, k = keyOf(e);
  if (k === 'Escape') { e.preventDefault(); closeModal(); render(); return; }
  if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); setSubTeam(k === 'ArrowLeft' ? leftT() : other(leftT())); return; }
  if (k === 'Tab') { e.preventDefault(); setSubTeam(other(m.t)); return; }
  if (k === 'Enter') { e.preventDefault(); if (!e.repeat) confirmSub(); return; }
  if (k === 'Backspace' || k === 'Delete') { e.preventDefault(); if (m.inn != null) m.inn = null; else if (m.out != null) m.out = null; else { if (!e.repeat) { closeModal(); render(); } return; } drawSub(); return; }
  if (k.length === 1 && /\d/.test(k)) {
    e.preventDefault(); if (e.repeat) return;
    if (m.out == null) {
      if (KEY2SLOT[k] == null) { toast('먼저 나갈 선수 — 자리 키 4·5·1·2', true); return; }
      m.out = KEY2SLOT[k];
    } else {
      const idx = bench(m.t, cur().court).slice(0, 8)[+k - 1];
      if (idx == null) { toast('벤치 ' + k + '번이 없어요', true); return; }
      m.inn = idx;
    }
    drawSub(); return;
  }
  if (k === ' ') e.preventDefault();
}
function setPeriod(p) {
  if (p < 1 || p > MAXP) return;
  const wasFlip = flipped();
  G.period = p;
  const chg = wasFlip !== flipped() ? ' · 코트 체인지 (왼쪽 ' + G.teams[leftT()].name + ')' : ''; ui.touches = []; ui.sub = null; ui.sel = null; ui.pendingTime = null; ui.timeLocked = false; ui.lockedTime = null; ui.touchedSince = false;
  cancelTime(); calm(); save(); render();
  if (G.jump) { const s = cur(); toast(pLabel(p) + ' — ' + G.teams[s.poss].name + ' 공격 · 화살표 ' + G.teams[s.arrow].name + chg); }
}

/* 게임 시간 */
function parseTime(buf, p) {
  const d = String(buf).replace(/\D/g, '');
  if (!d) return { err: '숫자를 넣어 주세요' };
  let m = 0, s;
  if (d.length <= 2) s = +d;
  else if (d.length === 3) { m = +d[0]; s = +d.slice(1); }
  else if (d.length === 4) { m = +d.slice(0, 2); s = +d.slice(2); }
  else return { err: '숫자가 너무 길어요 (예: 512 → 5:12)' };
  if (s > 59) return { err: '초는 59까지예요' };
  const t = m * 60 + s;
  if (t > pMax(p)) return { err: pLabel(p) + ' 시간은 ' + fmt(pMax(p)) + '까지예요' };
  return { t };
}
function prevResultNoTime() {   // 시간 없는 바로 앞 결과 (그 뒤로 자리 키 안 눌렀을 때만)
  if (ui.touchedSince || ui.touches.length) return null;
  for (let i = G.events.length - 1; i >= 0; i--) {
    const e = G.events[i];
    if (e.period !== G.period) continue;
    if (TIMED.includes(e.res)) return e.time == null ? e : null;
  }
  return null;
}
function enterTime() {
  if (ui.timeLocked) { shakeTime(); toast('시간 잠금 중 — 다음 결과를 기록하면 다시 넣을 수 있어요', true); return; }
  calm();
  ui.timeMode = true;
  const inp = $('#tIn');
  inp.readOnly = false; inp.value = ''; inp.classList.remove('est');
  inp.placeholder = prevResultNoTime() ? '방금' : '다음';
  $('#gtime').classList.add('editing');
  renderTouch(cur());
  inp.focus();
}
function confirmTime() {
  const inp = $('#tIn');
  const r = parseTime(inp.value, G.period);
  if (r.err) { shakeTime(); toast(r.err, true); inp.select(); return false; }
  const pv = prevResultNoTime();
  ui.timeLocked = true; ui.lockedTime = r.t; ui.timeMode = false;
  if (pv) { pv.time = r.t; ui.pendingTime = null; save(); }
  else ui.pendingTime = r.t;
  inp.readOnly = true; $('#gtime').classList.remove('editing'); inp.blur();
  render();
  toast(pv ? '시간 ' + fmt(r.t) + ' → ' + describe(pv) : '시간 ' + fmt(r.t) + ' → 다음 결과에 붙어요');
  return true;
}
function cancelTime() {
  ui.timeMode = false;
  const inp = $('#tIn'); if (!inp) return;
  inp.readOnly = true; $('#gtime').classList.remove('editing');
  if (document.activeElement === inp) inp.blur();
  renderTime(); renderTouch(cur());
}
function skipTime(quiet) {
  const had = ui.timeMode;
  cancelTime();
  if (had && !quiet) toast('시간 건너뜀 — 추정 시간(회색)으로 남아요');
}
function shakeTime() { const g = $('#gtime'); g.classList.remove('shake'); void g.offsetWidth; g.classList.add('shake'); }

/* ── 화면 그리기 ── */
function render() {
  const st = cur();
  $('#pLbl').textContent = pLabel(G.period);
  $('#pPrev').disabled = G.period <= 1; $('#pNext').disabled = G.period >= MAXP;
  $('#passSw').checked = !!G.passMode;
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
  $('#inputView').hidden = ui.tab !== 'input';
  $('#reportView').hidden = ui.tab !== 'report';
  const lb = gameLabel(G);
  const lbS = G.gno || lb.split(' · ')[0] || '';      // 폰: 게임 번호만 (위 띠가 한 줄 더 늘지 않게)
  $('#btnGames').innerHTML = '경기' + (lb ? '<span class="glb"> · ' + esc(lb) + '</span><span class="glbS"> · ' + esc(lbS) + '</span>' : '');
  if (ui.tab === 'report') { renderReport(); ui.flash = null; return; }
  placeCtl();
  $('#courtWrap').classList.toggle('pre', !G.jump);
  renderTime();
  renderBoard(st);
  renderCourt(st);
  renderBench(leftT(), st, 'L'); renderBench(other(leftT()), st, 'R');
  renderTouch(st);
  renderLog();
  ui.flash = null;
  const top = document.querySelector('.top');
  if (top) document.documentElement.style.setProperty('--toph', top.offsetHeight + 'px');
}
/* PC(폭 768 이상): 피리어드·경기 시간을 코트 가운데로, 폰: 위 띠에 그대로 (요소는 옮기기만, 이벤트 그대로) */
function placeCtl() {
  const pc = !isPhone(), per = $('#period'), gt = $('#gtime');
  if (pc) {
    if (gt.parentNode !== $('#cTop')) $('#cTop').appendChild(gt);
    if (per.parentNode !== $('#cPer')) $('#cPer').appendChild(per);
  } else if (per.parentNode !== $('#top')) {
    const sw = $('#top .sw'); $('#top').insertBefore(per, sw); $('#top').insertBefore(gt, sw);
  }
}
function renderTime() {
  const inp = $('#tIn');
  if (ui.timeMode) return;
  $('#gtime').classList.toggle('locked', ui.timeLocked);
  $('#tLock').hidden = !ui.timeLocked;
  if (ui.timeLocked) { inp.value = fmt(ui.lockedTime); inp.classList.remove('est'); return; }
  const ts = estTimes(); let last = null;
  G.events.forEach((e, i) => { if (e.period === G.period && TIMED.includes(e.res)) last = ts[i]; });
  inp.value = ''; inp.placeholder = last ? fmt(last.t) : fmt(pMax(G.period));
  inp.classList.add('est');
}
/* 공격 방향: 왼쪽 팀은 오른쪽 골로(R), 오른쪽 팀은 왼쪽 골로(L) */
function atkDir(t) { return t === leftT() ? 'R' : 'L'; }
function arrSvg(dir, w, h) {
  const m = h / 2;
  const d = dir === 'R' ? 'M1 ' + m + 'H' + (w - 3) + 'M' + (w - 2 - m) + ' 1l' + (m - 1) + ' ' + (m - 1) + '-' + (m - 1) + ' ' + (m - 1)
    : 'M' + (w - 1) + ' ' + m + 'H3M' + (m + 2) + ' 1L3 ' + m + 'l' + (m - 1) + ' ' + (m - 1);
  return '<svg class="arr" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
/* 점수판: [왼쪽 팀 이름·점수] [다음 화살표 (누르면/키 9 뒤집기)] [오른쪽 팀 점수·이름] — 코트 체인지 따라 좌우 바뀜 */
function renderBoard(st) {
  const s = scores(), L = leftT(), R = other(L);
  const off = G.jump ? st.poss : null;
  const tb = (t, side) => '<div class="tb ' + t + ' ' + side + (off === t ? ' atk' : '') + '"><span class="tn"><span class="tnm">' + esc(G.teams[t].name) + '</span>' +
    (off === t ? '<span class="atkTag">공격 중</span>' : '') + '</span><span class="ts mono">' + s[t] + '</span></div>';
  let mid;
  if (G.jump) {
    const a = st.arrow, toL = a === L;   // 화살표는 다음 공격권을 가진 팀 블록 쪽을 가리킴
    mid = '<button class="arrowInd ' + a + '" id="arrowInd" title="소유권 화살표: 다음 헬드볼·다음 피리어드 공격팀 · 누르면(키 9) 뒤집기" aria-label="다음 화살표 ' + esc(G.teams[a].name) + ' — 누르면 뒤집기">' +
      '<small>다음 화살표</small><span class="aline">' + (toL ? arrSvg('L', 34, 18) : '') + '<b>' + esc(G.teams[a].name) + '</b>' + (toL ? '' : arrSvg('R', 34, 18)) + '</span>' +
      '<span class="kbd">9</span></button>';
  } else if (isPhone()) {   // 시작 전엔 화살표가 없으니 그 자리를 코트 교체로 (12-19 대표님)
    mid = '<button class="arrowInd swap" data-swap="1" title="두 팀 좌우 바꾸기"><small>시작 전</small><span class="aline"><b>⇆ 코트 교체</b></span></button>';
  } else mid = '<button class="arrowInd" id="arrowInd" disabled><small>다음 화살표</small><span class="aline"><b>팁오프 전</b></span></button>';
  $('#sboard').innerHTML = tb(L, 'L') + mid + tb(R, 'R');
  const overs = ['A', 'B'].map(t => ({ t, g: grade(t, st.court) })).filter(x => x.g.over);
  const ob = $('#overBanner');
  ob.hidden = !overs.length;
  ob.innerHTML = overs.map(x => '⚠ ' + esc(G.teams[x.t].name) + ' 등급 초과 ' + f1(x.g.sum) + ' / ' + f1(x.g.limit)).join('<br>');
}
function renderCourt(st) {
  const off = G.jump ? st.poss : null;
  const lastT = ui.touches[ui.touches.length - 1];
  const half = (t, side) => {
    const g = grade(t, st.court);
    return '<div class="half ' + side + (off === t ? ' off' + t : '') + (g.over ? ' over' : '') + '">' +
      (g.over ? '<span class="overTag">⚠ 등급 초과 ' + f1(g.sum) + '/' + f1(g.limit) + '</span>' : '') + '</div>';
  };
  const cards = (t, side) => {
    const att = off === t;
    let h = '<div class="cards ' + side + ' ' + t + (att || !off ? '' : ' def') + '">';
    st.court[t].forEach((idx, slot) => {
      const p = pl(t, idx) || { no: '?', cls: 0, name: '' };
      const ords = []; ui.touches.forEach((x, k) => { if (x.t === t && x.i === slot) ords.push(k + 1); });
      const isLast = lastT && lastT.t === t && lastT.i === slot;
      const pick = ui.sub && ui.sub.t === t && ui.sub.bench != null;
      const cls = ['card', att ? 'att' : '', ords.length ? 'sel' : '', isLast ? 'last' : '', pick ? 'pick' : '', ui.flash === t + slot ? 'flash' : ''].join(' ');
      const clsTxt = G.rookie && p.r ? '<s>' + f1(p.cls) + '</s>' + f1(effCls(p)) : f1(p.cls);
      h += '<button class="' + cls + '" data-card="' + t + slot + '" aria-label="' + esc(G.teams[t].name) + ' 자리 키 ' + SLOTKEY[slot] + ' · 등번호 ' + esc(p.no) + '번">' +
        '<span class="keycap" title="자리 키">' + SLOTKEY[slot] + '</span>' +
        '<span class="bdgs">' + (p.f ? '<span class="bdg f">여</span>' : '') + (p.o ? '<span class="bdg o">45+</span>' : '') + (p.r ? '<span class="bdg r">신인</span>' : '') + '</span>' +
        '<span class="no mono">' + esc(p.no) + '</span>' +
        (p.name ? '<span class="pname">' + esc(p.name) + '</span>' : '') + '<span class="cls">' + clsTxt + '</span>' +
        (G.passMode && ords.length ? '<span class="ord">' + ords.join('·') + '번째</span>' : '') + '</button>';
    });
    return h + '</div>';
  };
  const L = leftT(), R = other(L);
  let jump = '';
  if (!G.jump) {
    const pl8 = (G.plen || 8);
    jump = '<div class="jumpBox"><div class="plenRow"><span>경기 시간 (1P~4P)</span>' +
      [8, 5].map(m => '<button class="plenBtn' + (pl8 === m ? ' on' : '') + '" data-plen="' + m + '">' + m + '분</button>').join('') +
      '<small>연장 3분</small></div>' +
      '<b>팁오프 — 공 잡은 팀?</b><div class="jumpBtns">' +
      '<button class="jbtn ' + L + '" data-jump="' + L + '"><span class="kbd">←</span>' + esc(G.teams[L].name) + '</button>' +
      '<button class="jbtn ' + R + '" data-jump="' + R + '">' + esc(G.teams[R].name) + '<span class="kbd">→</span></button></div>' +
      '<small>고른 팀이 공격, 소유권 화살표는 반대 팀 (기록 줄은 안 남아요)</small></div>';
  }
  /* 반코트 보기 (폰): 공격팀 반쪽만 크게, 「상대 보기」로 잠깐 반대쪽 (다음 기록 때 자동 복귀) */
  const hv = !!off && isPhone() && halfPref();
  const showSide = !hv ? '' : ((off === L) !== !!ui.peek ? 'L' : 'R');
  const court = $('#court');
  court.className = 'court' + (hv ? ' halfView show' + showSide : '');
  const arrow = off ? '<div class="atkArrow ' + off + ' ' + atkDir(off) + '" aria-hidden="true"><svg viewBox="0 0 120 60" preserveAspectRatio="none"><polygon points="0,19 74,19 74,2 120,30 74,58 74,41 0,41"/></svg></div>' : '';
  court.innerHTML =
    half(L, 'L') + half(R, 'R') +
    '<div class="cl mid"></div><div class="cl circle"></div><div class="cl key L"></div><div class="cl key R"></div>' +
    '<div class="cl goal L' + (off === R ? ' tgt' + R : '') + '"></div><div class="cl goal R' + (off === L ? ' tgt' + L : '') + '"></div>' +
    arrow + cards(L, 'L') + cards(R, 'R') + jump +
    '<button class="swapBtn" data-swap="1" title="두 팀 좌우 바꾸기 (기록은 그대로)">⇆ 코트' + (flipped() ? ' 바뀜' : '') + '</button>' +
    (hv ? '<button class="peekBtn' + (ui.peek ? ' on' : '') + '" data-peek="1">' + (ui.peek ? '공격팀 보기' : '상대 보기') + '</button>' : '');
}
function renderBench(t, st, pos) {
  const b = bench(t, st.court);
  const picking = ui.sub && ui.sub.t === t;
  let chips = '';
  for (let k = 0; k < 8; k++) {
    const idx = b[k];
    if (idx == null) { chips += '<span class="chip empty">—</span>'; continue; }
    const p = G.roster[t][idx];
    const chosen = picking && ui.sub.bench === idx;
    chips += '<button class="chip' + (chosen ? ' chosen' : '') + '" data-bench="' + t + idx + '" aria-label="벤치 ' + esc(p.no) + '번" title="' + esc(p.name) + '">' +
      (p.f ? '<i class="f"></i>' : '') + (p.r ? '<i class="r"></i>' : '') + '#' + esc(p.no) + '<span class="g">' + f1(p.cls) + (p.o ? '+' : '') + '</span></button>';
  }
  const g = grade(t, st.court);
  const el = $('#bench' + pos);
  el.className = 'bench ' + t + (pos === 'R' ? ' R' : '') + (picking ? ' picking' : '');
  el.innerHTML = '<div class="bwrap"><div class="blbl">' + esc(G.teams[t].name) + ' 벤치</div><div class="chips">' + chips + '</div></div>' +
    '<button class="subBtn' + (st.poss === t && G.jump ? ' act' : '') + (picking ? ' on' : '') + '" data-sub="' + t + '">' +
    (picking ? '취소' : '<span class="sbn">' + esc(G.teams[t].name) + ' </span>교체') + '</button>' +
    '<div class="gradeBox' + (g.over ? ' over' : '') + '" title="코트 위 등급 합 / 한도"><small>' + (g.over ? '⚠ 초과' : '등급') + '</small>' +
    '<span class="mono"><b>' + f1(g.sum) + '</b> / ' + f1(g.limit) + '</span></div>';
}
function renderTouch(st) {
  const el = $('#touchLine');
  if (ui.timeMode) {             // Esc 없이도 건너뛸 수 있게 안내 (12-19)
    el.classList.remove('keyHint');
    el.innerHTML = '<b>시간</b> 숫자 → <span class="kbd">Enter</span> <button class="mbtn sm tskip" data-tskip="1">건너뛰기 <span class="kbd">⌫</span></button>';
    return;
  }
  el.classList.toggle('keyHint', !!G.jump && !ui.sub && !ui.touches.length);
  if (!G.jump && isPhone()) { el.innerHTML = '<b>팁오프</b> 먼저 공 잡은 팀을 누르세요'; return; }   // 폰: 한 줄에 들어가게
  if (!G.jump) { el.innerHTML = '<b>팁오프</b> — 공 잡은 팀을 누르세요 · 키 <b class="mono">←</b> 왼쪽 <b class="mono">→</b> 오른쪽 · 경기 시간은 버튼(또는 ⚙)'; return; }
  if (ui.sub) {
    const t = ui.sub.t;
    el.innerHTML = ui.sub.bench == null
      ? '<b>' + esc(G.teams[t].name) + ' 교체</b> — 들어갈 <b>벤치 선수</b>를 누르세요 <span class="tarrow">(⌫ 취소)</span>'
      : '<b>' + esc(G.teams[t].name) + ' 교체</b> — #' + esc(no(t, ui.sub.bench)) + ' 들어감 → 나갈 <b>코트 선수</b>(카드 또는 자리 키)';
    return;
  }
  const cuts = G.passMode ? possCuts(insIndex(), st.poss) : [];
  const prev = cuts.length ? '<span class="prevSeg" title="이 공격의 앞 토막">' + cutHtml(cuts.slice(-2)) + '</span>' : '';
  if (!ui.touches.length && prev) { el.classList.remove('keyHint'); el.innerHTML = prev + '<span class="tarrow">다시 인바운드부터</span>'; return; }
  if (!ui.touches.length) {
    if (isPhone()) { el.innerHTML = [['Space', '교체'], ['Enter', '시간'], ['[ ]', '피리어드']].map(([k, l]) => '<span class="kh"><span class="kbd">' + k + '</span>' + l + '</span>').join(''); return; }   // 폰: 버튼에 안 적힌 키만
    el.innerHTML = '자리 <b class="mono">4 5 · 1 2</b> → 결과 <span class="mono">+ * - /</span> · <span class="mono">0</span> 헬드볼 · <span class="mono">9</span> 화살표 · <span class="mono">Space</span> 교체 · <span class="mono">Enter</span> 시간 · <span class="mono">[ ]</span> 피리어드' + (G.passMode ? ' · 패스 라인 켬' : '');
    return;
  }
  const slim = isPhone() && window.innerWidth < 600, cutN = slim ? Math.max(0, ui.touches.length - 3) : 0;   // 폰: 한 줄 고정 (줄이 늘면 결과 버튼이 밀려 잘못 눌림) → 최근 3개만
  const chips = (cutN ? '<span class="tarrow">…</span>' : '') + ui.touches.map((x, k) => {
    if (k < cutN) return '';
    const idx = st.court[x.t][x.i];
    return '<span class="tchip ' + x.t + (k === ui.touches.length - 1 ? ' last' : '') + '">' + SLOTKEY[x.i] + '<span style="opacity:.6"> ' + esc(who(x.t, idx)) + '</span>' + '</span>';
  }).filter(Boolean).join('<span class="tarrow">→</span>');
  const pv = slim && cuts.length ? '<span class="cutm ' + cuts[cuts.length - 1].res + '">' + (cuts[cuts.length - 1].res === 'tout' ? '타임아웃' : RES[cuts[cuts.length - 1].res]) + ' 뒤</span>' : prev;
  el.innerHTML = pv + (G.passMode ? (pv || cutN ? '' : '패스 라인 ') : '선택 ') + chips + ((pv && isPhone()) || (slim && ui.touches.length > 1) ? '' : ' <span class="tarrow">· 결과 키로 끝 · ⌫ 하나씩 지움</span>');
}
function renderLog() {
  const ts = estTimes();
  const list = [];
  G.events.forEach((e, i) => { if (ui.filterAll || e.period === G.period) list.push(i); });
  list.reverse();
  const nRes = list.filter(i => RESULTS.includes(G.events[i].res)).length;
  let h = '<div class="logHead"><b>기록 <span>' + nRes + '</span></b>' + restartBtn('restartLog') + '<button class="filt" data-filt="1">' + (ui.filterAll ? '전체 피리어드 ▾' : pLabel(G.period) + ' 전체 ▾') + '</button></div>' +
    '<div class="row hd"><span>P</span><span>시간</span><span>팀</span><span>선수</span><span>결과</span><span>종류</span></div><div class="rows">';
  if (!list.length) h += '<div class="empty">아직 기록이 없어요.<br>자리 키(4·5·1·2) → 결과 키(+ * - /)로 시작하세요.</div>';
  list.forEach(i => {
    const e = G.events[i], t = ts[i];
    if (FIX[e.res] || NOTE[e.res]) { h += ui.sel === e.id ? '<div class="selBox">' + fixRow(e, t) + selTools(e) + '</div>' : fixRow(e, t); return; }
    const row = rowHtml(e, t, ENDS.includes(e.res) ? possCuts(i, e.team) : []);
    h += ui.sel === e.id ? '<div class="selBox">' + row + selTools(e) + '</div>' : row;
  });
  $('#log').innerHTML = h + '</div>';
  ui.newId = null;
}
function fixRow(e, t) {
  const tm = TIMED.includes(e.res) && t ? '<span class="mono ft' + (t.est ? ' est' : '') + '">' + fmt(t.t) + '</span>' : '';
  const pre = e.pass && e.pass.length ? '<small> · 여기까지 ' + passTxt(e.team, e.pass) + ' · 공격 이어짐</small>' : '';
  if (e.res === 'tout') return '<div class="fixRow tout' + (isBenchTO(e) || e.pidx != null ? ' t' + e.pteam : '') + (ui.newId === e.id ? ' new' : '') + '" data-ev="' + e.id + '"><span class="mono">' + pShort(e.period) + '</span>' + tm + '<span>⏸ ' + esc(toutLabel(e)) + pre + '</span></div>';
  const txt = e.res === 'poss' ? '수정 · 공격 → ' + G.teams[other(e.team)].name
    : e.res === 'arrow' ? '화살표 직접 뒤집음 (통계 제외)'
    : '헬드볼 · ' + G.teams[e.team].name + ' 공격 유지 (화살표 → ' + G.teams[other(e.team)].name + ')';
  return '<div class="fixRow' + (ui.newId === e.id ? ' new' : '') + '" data-ev="' + e.id + '"><span class="mono">' + pShort(e.period) + '</span>' + tm + '<span>' + esc(txt) + pre + '</span></div>';
}
function rowHtml(e, t, cuts) {
  let kind, kcls = '';
  if (e.res === 'sub') kind = '#' + no(e.pteam, e.subOut) + ' → #' + no(e.pteam, e.subIn);
  else if (KINDS[e.res]) { kind = (e.kind || '종류 ▾') + (e.by ? ' · 상대 ' + (e.by.i != null ? '#' + no(other(e.team), e.by.i) + ' ' : '') + e.by.k : ''); kcls = e.kind ? '' : 'need'; }
  else { kind = '—'; kcls = 'none'; }
  const player = e.pidx != null ? esc(who(e.pteam, e.pidx)) : '—';
  let h = '<div class="row' + (e.res === 'sub' ? ' minor' : '') + (ui.newId === e.id ? ' new' : '') + '" data-ev="' + e.id + '">' +
    '<span class="mono">' + pShort(e.period) + '</span>' +
    '<span class="mono t' + (t && t.est ? ' est' : '') + '" title="' + (t && t.est ? '추정' : '입력') + '">' + (t ? fmt(t.t) : '') + '</span>' +
    '<span class="t' + e.pteam + '">' + esc(G.teams[e.pteam].name) + '</span>' +
    '<span class="who">' + player + '</span><span>' + RES[e.res] + '</span>' +
    '<span class="k ' + kcls + '">' + esc(kind) + '</span>';
  const cut = !ENDS.includes(e.res);                          // 공격이 끝나기 전 패스
  if (cuts && cuts.length) {                                  // 중간에 끊긴 공격: 토막을 나눠서 이어 보여줌
    h += '<span class="pl segs">' + cutHtml(cuts) + (e.pass && e.pass.length ? '<span class="sg end">' + passTxt(e.team, e.pass) + '</span>' : '') + '<b class="endm">' + RES[e.res] + '</b></span>';
  } else if (e.pass && e.pass.length > (cut ? 0 : 1)) {
    h += '<span class="pl">' + (cut ? '여기까지 ' : '') + e.pass.map(ix => esc(no(e.team, ix))).join(' → ') + (cut ? ' <span class="ib">· 공격 이어짐</span>' : e.pm ? ' <span class="ib">· 인바운드 ' + esc(who(e.team, e.pass[0])) + '</span>' : '') + '</span>';
  }
  return h + '</div>';
}
function selTools(e) {
  let h = '';
  if (KINDS[e.res]) h += '<div class="tags">' + KINDS[e.res].map(k => '<button class="tag' + (e.kind === k ? ' on' : '') + '" data-kind="' + esc(k) + '">' + esc(k) + '</button>').join('') + '</div>';
  h += '<div class="selTools">' + (TIMED.includes(e.res) ? '시간 <input class="mono" data-etime="' + e.id + '" inputmode="numeric" value="' + (e.time != null ? fmt(e.time) : '') + '" placeholder="추정"> <span>(512 → 5:12)</span>' : '') +
    (EDITABLE(e) ? '<button class="fx" data-fixev="' + e.id + '">고치기</button>' : '') + '<button class="x" data-delev="' + e.id + '">이 줄 지우기</button></div>';
  return h;
}

/* ══════════ 리포트 ══════════ */
function stats() {
  const ann = annotate(), ts = estTimes();
  const keyOf = arr => arr.slice().sort((a, b) => a - b).join(',');
  const P = [];   // 공격 1회 = 득점·턴오버·실책
  G.events.forEach((e, i) => {
    if (!ENDS.includes(e.res)) return;
    const c = ann[i].court;
    P.push({ e, i, off: e.team, court: c, kA: keyOf(c.A), kB: keyOf(c.B), mist: e.res !== 'score' });
  });
  return { ann, ts, P, keyOf };
}
function mistakes(list, t) { return list.filter(x => x.mist && x.off === t).length; }
function gameX(p, t) { let x = 0; for (let q = 1; q < p; q++) x += pMax(q); return x + (pMax(p) - t); }
function flowSvg(S) {
  const maxP = Math.max(4, G.period, ...G.events.map(e => e.period));
  let total = 0; for (let q = 1; q <= maxP; q++) total += pMax(q);
  const W = 900, H = 230, L = 40, R = 10, T = 12, chartH = 140, laneY = T + chartH + 22;
  const X = x => L + (W - L - R) * x / total;
  let diff = 0, maxAbs = 3; const pts = [];
  const marks = [], subs = [], touts = [];
  G.events.forEach((e, i) => {
    const x = gameX(e.period, S.ts[i].t);
    if (e.res === 'score') { diff += e.pteam === 'A' ? 1 : -1; maxAbs = Math.max(maxAbs, Math.abs(diff)); pts.push([x, diff]); }
    if (e.res === 'to' || e.res === 'err') marks.push({ x, t: e.team });
    if (e.res === 'sub') subs.push({ x, t: e.pteam });
    if (isBenchTO(e)) touts.push({ x, t: e.pteam });
  });
  const n = G.events.length;
  const lastX = n ? gameX(G.events[n - 1].period, S.ts[n - 1].t) : 0;
  const Y = d => T + chartH / 2 - d * (chartH / 2 - 6) / maxAbs;
  let path = 'M' + X(0) + ' ' + Y(0);
  pts.forEach(([x, d]) => { path += ' H' + X(x).toFixed(1) + ' V' + Y(d).toFixed(1); });
  path += ' H' + X(lastX).toFixed(1);
  let g = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="flow" role="img" aria-label="흐름 그래프">';
  let acc = 0;
  for (let q = 1; q <= maxP; q++) {
    g += '<text x="' + (X(acc) + 4) + '" y="' + (T + 10) + '" class="fx">' + pShort(q) + '</text>';
    if (q > 1) g += '<line x1="' + X(acc) + '" x2="' + X(acc) + '" y1="' + T + '" y2="' + (laneY + 26) + '" class="fp"/>';
    acc += pMax(q);
  }
  subs.forEach(s => { g += '<line x1="' + X(s.x) + '" x2="' + X(s.x) + '" y1="' + T + '" y2="' + (T + chartH) + '" class="fs ' + s.t + '"/>'; });
  touts.forEach(s => { g += '<line x1="' + X(s.x) + '" x2="' + X(s.x) + '" y1="' + T + '" y2="' + (T + chartH) + '" class="ft ' + s.t + '"/><text x="' + (X(s.x) + 3) + '" y="' + (T + chartH - 4) + '" class="ftx ' + s.t + '">T</text>'; });
  g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(0) + '" y2="' + Y(0) + '" class="f0"/>';
  g += '<text x="' + (L - 6) + '" y="' + (Y(maxAbs) + 4) + '" class="fy">+' + maxAbs + '</text><text x="' + (L - 6) + '" y="' + (Y(0) + 4) + '" class="fy">0</text><text x="' + (L - 6) + '" y="' + (Y(-maxAbs) + 4) + '" class="fy">−' + maxAbs + '</text>';
  g += '<path d="' + path + '" class="fl"/>';
  ['A', 'B'].forEach((t, k) => {
    const y = laneY + k * 16;
    g += '<text x="' + (L - 6) + '" y="' + (y + 4) + '" class="fy ' + t + '">' + esc(G.teams[t].name.slice(0, 3)) + '</text>';
    marks.filter(m => m.t === t).forEach(m => { g += '<circle cx="' + X(m.x).toFixed(1) + '" cy="' + y + '" r="4" class="fm ' + t + '"/>'; });
  });
  g += '</svg>';
  return '<div class="flowWrap">' + g + '<div class="legend"><span><i class="lg line"></i>점수차 (' + esc(G.teams.A.name) + ' 기준, 위 = 앞섬)</span><span><i class="lg dot A"></i><i class="lg dot B"></i>실수(턴오버·실책)</span><span><i class="lg vline"></i>교체</span><span><i class="lg tline"></i>T 타임아웃</span></div></div>';
}
/* ── 경기 흐름 그래프 (11-27 대표 요청: 옛 시트 「전광판」 탭 그래프와 같은 내용) ──
   두 팀 누적 득점 선 + 턴오버·실책 ▼(그 팀 선 위) + 교체 눈금(아래 줄) + 타임아웃 T. p = 0 전체, 1~ 그 피리어드만 */
function flow2Svg(S, p) {
  const maxP = Math.max(4, G.period, ...G.events.map(e => e.period));
  const ps = p ? [p] : Array.from({ length: maxP }, (_, k) => k + 1);
  let off0 = 0; for (let q = 1; q < ps[0]; q++) off0 += pMax(q);
  let total = 0; ps.forEach(q => { total += pMax(q); });
  const W = 900, H = 270, L = 34, R = 46, T = 14, chartH = 170, laneY = T + chartH + 26;
  const X = x => L + (W - L - R) * (x - off0) / total;
  const cum = { A: 0, B: 0 }, pts = { A: [], B: [] }, start = { A: 0, B: 0 };
  const marks = [], subs = [], touts = [];
  G.events.forEach((e, i) => {
    const inS = ps.includes(e.period);
    if (!inS && e.period < ps[0] && e.res === 'score') { cum[e.pteam]++; start[e.pteam] = cum[e.pteam]; return; }
    if (!inS) return;
    const x = gameX(e.period, S.ts[i].t);
    if (e.res === 'score') { cum[e.pteam]++; pts[e.pteam].push([x, cum[e.pteam]]); }
    if (e.res === 'to' || e.res === 'err') marks.push({ x, t: e.team, k: e.res });
    if (e.res === 'sub') subs.push({ x, t: e.pteam });
    if (isBenchTO(e)) touts.push({ x, t: e.pteam });
  });
  const lo = Math.min(start.A, start.B), hi = Math.max(cum.A, cum.B, lo + 4);
  const Y = v => T + chartH - (v - lo) * (chartH - 8) / (hi - lo);
  const lastIn = (() => { let lx = null; G.events.forEach((e, i) => { if (ps.includes(e.period)) lx = gameX(e.period, S.ts[i].t); }); return lx; })();
  const done = ps.every(q => periodDone(q));
  const endX = done ? off0 + total : (lastIn == null ? off0 : lastIn);
  const valAt = (t, x) => { let v = start[t]; pts[t].forEach(([px, pv]) => { if (px <= x) v = pv; }); return v; };
  let g = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="flow f2" role="img" aria-label="경기 흐름 그래프">';
  // 눈금: 피리어드 경계(전체) 또는 1분 간격(한 피리어드)
  if (p) { for (let s = 60; s < total; s += 60) g += '<line x1="' + X(off0 + s) + '" x2="' + X(off0 + s) + '" y1="' + T + '" y2="' + (T + chartH) + '" class="fg"/><text x="' + X(off0 + s) + '" y="' + (T + chartH + 14) + '" class="fx c">' + fmt(total - s) + '</text>'; }
  else { let acc = off0; ps.forEach((q, k) => { g += '<text x="' + (X(acc) + 4) + '" y="' + (T + 10) + '" class="fx">' + pShort(q) + '</text>'; if (k) g += '<line x1="' + X(acc) + '" x2="' + X(acc) + '" y1="' + T + '" y2="' + (laneY + 22) + '" class="fp"/>'; acc += pMax(q); }); }
  const step = Math.max(1, Math.ceil((hi - lo) / 5));
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" class="fg"/><text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" class="fy">' + v + '</text>';
  subs.forEach(s => { const y = laneY + (s.t === 'A' ? 0 : 14); g += '<line x1="' + X(s.x).toFixed(1) + '" x2="' + X(s.x).toFixed(1) + '" y1="' + (y - 5) + '" y2="' + (y + 5) + '" class="fsub ' + s.t + '"/>'; });
  touts.forEach(s => { g += '<line x1="' + X(s.x) + '" x2="' + X(s.x) + '" y1="' + T + '" y2="' + (T + chartH) + '" class="ft ' + s.t + '"/><text x="' + (X(s.x) + 3) + '" y="' + (T + 12) + '" class="ftx ' + s.t + '">T</text>'; });
  ['A', 'B'].forEach(t => {
    let d = 'M' + X(off0).toFixed(1) + ' ' + Y(start[t]).toFixed(1);
    pts[t].forEach(([x, v]) => { d += ' H' + X(x).toFixed(1) + ' V' + Y(v).toFixed(1); });
    d += ' H' + X(endX).toFixed(1);
    g += '<path d="' + d + '" class="fl2 ' + t + '"/>';
    g += '<text x="' + (X(endX) + 6).toFixed(1) + '" y="' + (Y(cum[t]) + 5 + (t === 'B' && Math.abs(Y(cum.A) - Y(cum.B)) < 14 ? 14 : 0)).toFixed(1) + '" class="fend ' + t + '">' + cum[t] + '</text>';
  });
  marks.forEach(m => { const x = X(m.x), y = Y(valAt(m.t, m.x)); g += '<path d="M' + (x - 5).toFixed(1) + ' ' + (y - 11).toFixed(1) + ' h10 l-5 8 z" class="fmk ' + m.t + (m.k === 'err' ? ' err' : '') + '"><title>' + esc(G.teams[m.t].name) + ' ' + RES[m.k] + '</title></path>'; });
  ['A', 'B'].forEach((t, k) => { g += '<text x="' + (L - 6) + '" y="' + (laneY + k * 14 + 4) + '" class="fy ' + t + '">' + esc(G.teams[t].name.slice(0, 2)) + '</text>'; });
  g += '</svg>';
  return g + '<div class="legend"><span><i class="lg l2 A"></i>' + esc(G.teams.A.name) + ' 누적 득점</span><span><i class="lg l2 B"></i>' + esc(G.teams.B.name) + '</span>' +
    '<span><i class="lg tri"></i>턴오버 <i class="lg tri err"></i>실책 (그 팀 선 위)</span><span><i class="lg tick"></i>교체 (아래 줄)</span><span><i class="lg tline"></i>T 타임아웃</span></div>';
}
function flowBlock(S, key) {   // 피리어드 고르기 + 그래프
  const maxP = Math.max(4, G.period, ...G.events.map(e => e.period));
  const cur = ui[key] == null ? 0 : ui[key];
  const seg = '<span class="seg sm">' + [0].concat(Array.from({ length: maxP }, (_, k) => k + 1)).map(q => '<button data-fp="' + key + ':' + q + '" class="' + (cur === q ? 'on' : '') + '">' + (q ? pShort(q) : '전체') + '</button>').join('') + '</span>';
  return { seg, svg: flow2Svg(S, cur) };
}
/* ── 출전 시간 (11-27): 교체 줄과 경기 시간으로 라인업·선수별 뛴 시간·비중. 시간 안 친 줄은 추정 시간으로 계산 ── */
function playTime(S) {
  const court = { A: G.starters.A.slice(), B: G.starters.B.slice() };
  const lu = { A: {}, B: {} }, pl = { A: {}, B: {} };
  let total = 0, est = false;
  const add = (from, to) => {
    const d = Math.max(0, from - to); if (!d) return;
    total += d;
    ['A', 'B'].forEach(t => { const k = court[t].slice().sort((a, b) => a - b).join(','); lu[t][k] = (lu[t][k] || 0) + d; court[t].forEach(i => { pl[t][i] = (pl[t][i] || 0) + d; }); });
  };
  const maxP = Math.max(G.period, ...G.events.map(e => e.period), 1);
  for (let p = 1; p <= maxP; p++) {
    let prev = pMax(p);
    G.events.forEach((e, i) => {
      if (e.period !== p) return;
      if (e.res === 'sub') {
        const t = S.ts[i].t; if (S.ts[i].est) est = true;
        add(prev, t); prev = Math.min(prev, t);
        const c = court[e.pteam], k = c.indexOf(e.subOut); if (k >= 0) c[k] = e.subIn;
      }
    });
    if (periodDone(p)) add(prev, 0);
    else { let lt = null; G.events.forEach((e, i) => { if (e.period === p && S.ts[i]) lt = S.ts[i].t; }); if (lt != null) add(prev, lt); }
  }
  return { lu, pl, total, est };
}
function playBlock(S, t) {
  const P = playTime(S);
  if (!P.total) return '<p class="rnone">아직 뛴 시간이 없어요.</p>';
  const bar = v => '<span class="ptbar"><i style="width:' + Math.round(v / P.total * 100) + '%"></i></span>';
  const all = Object.entries(P.lu[t]).sort((a, b) => b[1] - a[1]);
  const lus = all.filter(x => x[1] >= 20), rest = all.filter(x => x[1] < 20).reduce((a, x) => a + x[1], 0);   // 20초 안 되는 라인업 = 교체 도중 잠깐 → 「그 외」
  let h ='<div class="tscroll"><table class="rt pt"><tr><th>라인업 4명</th><th>등급 합</th><th>뛴 시간</th><th>비중</th></tr>' + lus.map(([k, v]) => {
    const sum = k.split(',').reduce((z, i) => z + (pl(t, +i) && pl(t, +i).cls != null ? pl(t, +i).cls : 0), 0);
    return '<tr><td class="mono">' + esc(lineupName(t, k)) + '</td><td class="mono">' + f1(sum) + '</td><td class="mono">' + fmt(v) + '</td><td class="ptc">' + bar(v) + ' <b class="mono">' + pct(v, P.total) + '</b></td></tr>';
  }).join('') + (rest ? '<tr class="small"><td>그 외 (교체 도중 잠깐)</td><td></td><td class="mono">' + fmt(rest) + '</td><td class="ptc">' + bar(rest) + ' <b class="mono">' + pct(rest, P.total) + '</b></td></tr>' : '') + '</table></div>';
  const ps =Object.entries(P.pl[t]).sort((a, b) => b[1] - a[1]);
  h += '<div class="tscroll"><table class="rt pt"><tr><th>선수</th><th>등급</th><th>뛴 시간</th><th>비중</th></tr>' + ps.map(([i, v]) => {
    const p = pl(t, +i);
    return '<tr><td>' + esc(who(t, +i)) + '</td><td class="mono">' + (p && p.cls != null ? f1(p.cls) : '') + '</td><td class="mono">' + fmt(v) + '</td><td class="ptc">' + bar(v) + ' <b class="mono">' + pct(v, P.total) + '</b></td></tr>';
  }).join('') + '</table></div>';
  return h + '<p class="hint">비중 = 지금까지 경기 시간 ' + fmt(P.total) + ' 중 코트에 있던 시간.' + (P.est ? ' 시간을 안 친 교체는 앞뒤 기록으로 추정한 시간이에요.' : '') + '</p>';
}
function card(label, val, sub, tone) { return '<div class="kcard ' + (tone || '') + '"><small>' + label + '</small><b class="mono">' + val + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</div>'; }
function lineupName(t, key) { return key ? key.split(',').map(i => '#' + no(t, +i)).join(' ') : ''; }
function lineupStats(S, t) {
  const map = {};
  S.P.forEach(x => {
    const k = t === 'A' ? x.kA : x.kB;
    const m = map[k] || (map[k] = { k, n: 0, own: 0, opp: 0, pts: 0, ptsOpp: 0 });
    m.n++;
    if (x.mist) { if (x.off === t) m.own++; else m.opp++; }
    if (x.e.res === 'score') { if (x.off === t) m.pts++; else m.ptsOpp++; }
  });
  return Object.values(map).map(m => Object.assign(m, { per: m.n ? (m.opp - m.own) / m.n * 100 : 0 }));
}
function renderReport() {
  const seg = '<div class="seg">' + [['live', '라이브'], ['post', '경기 후'], ['tour', '대회']].map(([k, l]) => '<button data-rmode="' + k + '" class="' + (ui.rmode === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
  if (ui.rmode === 'tour') { $('#reportView').innerHTML = '<div class="rWrap"><div class="rHead">' + seg + '<span class="rTitle">대회 통계 · 우리 팀·상대 모두 같은 표</span></div>' + reportTour() + '</div>'; return; }
  const S = stats();
  const s = scores();
  const lb = gameLabel(G);
  const head = '<div class="rHead">' + seg +
    '<span class="rTitle">' + (lb ? esc(lb) + ' · ' : '') + esc(G.name || (G.teams.A.name + ' vs ' + G.teams.B.name)) + ' · ' + esc(G.date) + ' · <b class="mono">' + s.A + ':' + s.B + '</b></span>' +
    (ui.rmode === 'post' && !VIEW ? '<button class="mbtn sm" data-live="open">리포트 공유' + (G.live && G.live.on ? ' 중' : '') + '</button>' : '') + '</div>';
  const body = ui.rmode === 'live' ? reportLive(S, s) : reportPost(S, s);
  $('#reportView').innerHTML = '<div class="rWrap">' + head + body + '</div>';
}
/* ── 경기 중 = 코치 라이브 화면 (11-27 시안 v5): 우리 줄·상대 줄 × 최근 5 공격 / 턴오버 / 라인업 ──
   등급·번호는 이 기기의 엔트리 칸에서 붙임 (서버엔 안 올림 — 한감사 조건) */
function lvChips(slots, t) {
  const sum = slots.reduce((a, x) => a + (x && x.cls != null ? +x.cls : 0), 0);
  return '<span class="lvchips">' + slots.map(x => '<span class="lvpn ' + t + '"><b>#' + esc(x ? x.no : '?') + '</b><i>' + (x && x.cls != null ? f1(x.cls) : '') + '</i></span>').join('') +
    '<span class="lvsum">합 ' + f1(sum) + '</span></span>';
}
function lvRecent(S, t) {
  const mine = S.P.filter(x => x.off === t);
  const now = mine.slice(-5), prev = mine.slice(-10, -5);
  const g = a => a.filter(x => x.e.res === 'score').length;
  const dots = a => '<span class="lvseq">' + (a.length ? a.map(x => x.e.res === 'score' ? '<i class="G">+1</i>' : '<i class="R">TO</i>').join('') : '<span class="lvnone">—</span>') + '</span>';
  return '<section class="lvc"><div class="lvh">최근 5 공격</div>' +
    '<div class="lvduo"><span class="g"><small>득점</small><b>' + g(now) + '</b></span><span class="r"><small>턴오버</small><b>' + (now.length - g(now)) + '</b></span></div>' +
    '<div class="lvseqs"><span>이전 5</span>' + dots(prev) + '<span>직전 5</span>' + dots(now) + '</div>' +
    '<div class="lvleg">+1 득점 · TO 턴오버' + (prev.length ? ' · 이전 5 공격은 득점 ' + g(prev) + ' · 턴오버 ' + (prev.length - g(prev)) : '') + '</div></section>';
}
const LV_MISS = [[KINDS.err[0], '패스 미스', '패서'], [KINDS.err[1], '캐치 미스', '리시버'], [KINDS.err[2], '볼 커버 미스', '']];
function lvTov(S, t) {
  const mine = S.P.filter(x => x.off === t), tos = mine.filter(x => x.mist).map(x => x.e);
  const row = (cls, label, sub, list) => {
    const by = {}; list.forEach(e => { if (e.pidx != null) by[e.pidx] = (by[e.pidx] || 0) + 1; });
    return '<div class="lvmt ' + cls + '"><span class="k">' + esc(label) + (sub ? '<small>(' + esc(sub) + ')</small>' : '') + '</span><span class="w">' +
      Object.entries(by).sort((a, b) => b[1] - a[1]).map(([i, n]) => '<span class="lvmini ' + t + '"><b>#' + esc(no(t, +i)) + '</b><em>×' + n + '</em></span>').join('') +
      '</span><span class="c">' + list.length + '</span></div>';
  };
  const errs = tos.filter(e => e.res === 'err'), vios = tos.filter(e => e.res === 'to');
  let miss = LV_MISS.map(([k, l, sb]) => [l, sb, errs.filter(e => e.kind === k)]);
  const etc = errs.filter(e => !LV_MISS.some(m => m[0] === e.kind));
  if (etc.length) miss.push(['미스 (종류 안 고름)', '', etc]);
  miss = miss.filter(m => m[2].length);
  const cap = (rows, n) => rows.length > n ? rows.slice(0, n - 1).concat([['그 외', '', [].concat(...rows.slice(n - 1).map(r => r[2]))]]) : rows;
  const vk = {}; vios.forEach(e => { const k = e.kind || '종류 안 고름'; (vk[k] = vk[k] || []).push(e); });
  const vrows = cap(Object.entries(vk).sort((a, b) => b[1].length - a[1].length).map(([k, l]) => [k, '', l]), 3);
  return '<section class="lvc"><div class="lvh">턴오버 <small>이번 경기</small></div>' +
    '<div class="lvst"><b>' + tos.length + '</b><span class="u">회</span><span class="of">공격 ' + mine.length + '회 중</span></div>' +
    '<div class="lvgt"><span>미스</span><span>' + errs.length + '</span></div>' + miss.map(m => row('red', m[0], m[1], m[2])).join('') +
    '<div class="lvgt"><span>바이올레이션</span><span>' + vios.length + '</span></div>' + vrows.map(r => row('ora', r[0], '', r[2])).join('') +
    '</section>';
}
function lvGames() {   // 같은 대회 경기 (대회 없으면 이 경기만). 지금 경기는 화면의 G 그대로
  if (!G.tour) return [G];
  return [G].concat(allGames().filter(g => g.id !== G.id && g.tour === G.tour));
}
function lvSide(g, t) {   // 다른 경기에서 이 경기 t팀이 어느 쪽인지
  if (g === G) return t;
  const id = G.teams[t].id;
  return id && g.teams.A.id === id ? 'A' : id && g.teams.B.id === id ? 'B' : null;
}
function lvKey(g, t, idxs) { return idxs.map(i => (g.roster[t][i] && g.roster[t][i].pid) || (g.id + '-' + i)).sort().join(','); }
function lvSlots(g, t, idxs) {   // 칩에 쓸 번호·등급: 그 경기 엔트리 칸 (지금 경기에 같은 선수가 있으면 지금 경기 칸)
  return idxs.map(i => {
    const x = g.roster[t][i]; if (!x) return null;
    if (g === G || !x.pid) return x;
    const side = lvSide(g, 'A') === t ? 'A' : 'B';
    return G.roster[side].find(y => y.pid === x.pid) || x;
  });
}
function lvLineup(S) {
  const map = {};
  S.P.filter(x => x.off === 'A').forEach(x => { const m = map[x.kB] || (map[x.kB] = { k: x.kB, n: 0, sc: 0 }); m.n++; if (x.e.res === 'score') m.sc++; });
  const all = Object.values(map), tot = all.reduce((x, m) => x + m.n, 0), totSc = all.reduce((x, m) => x + m.sc, 0);
  const lose = all.length < 2 ? null : all.filter(m => m.n >= 2 && m.sc / m.n < totSc / tot).sort((a, b) => a.sc / a.n - b.sc / b.n || b.n - a.n)[0];
  let h = '<section class="lvc' + (lose && lose.n < SMALL ? ' low' : '') + '"><div class="lvh">라인업 <small>상대 라인업별 우리 공격</small></div>';
  if (!lose) return h + '<p class="lvnone">' + (all.length < 2 ? '상대가 아직 라인업 하나로만 뛰었어요. 교체가 나오면 비교해요.' : '우리 평균보다 막힌 상대 라인업이 아직 없어요.') + '</p></section>';
  const loseIdx = lose.k.split(',').map(Number);
  h += '<div class="lvlr"><span class="lvwl L">LOSE</span>' + lvChips(lvSlots(G, 'B', loseIdx), 'B') + '<span class="lvcnt">공격 <b>' + lose.n + '</b>회 중 <b>' + lose.sc + '</b>득점</span></div>';
  const loseKey = lvKey(G, 'B', loseIdx), win = {};
  lvGames().forEach(g => {
    const o = lvSide(g, 'A'), q = lvSide(g, 'B'); if (!o || !q) return;
    const P = g === G ? S.P : withGame(g, () => stats().P);
    P.filter(x => x.off === o && lvKey(g, q, x.court[q]) === loseKey).forEach(x => {
      const k = lvKey(g, o, x.court[o]);
      const m = win[k] || (win[k] = { n: 0, sc: 0, slots: lvSlots(g, o, x.court[o]) });
      m.n++; if (x.e.res === 'score') m.sc++;
    });
  });
  const best = Object.values(win).filter(m => m.n >= 2 && m.sc / m.n > lose.sc / lose.n).sort((a, b) => b.sc / b.n - a.sc / a.n || b.n - a.n)[0];
  h += best ? '<div class="lvlr"><span class="lvwl W">WIN</span>' + lvChips(best.slots, 'A') + '<span class="lvcnt">이 상대에 <b>' + best.n + '</b>회 중 <b>' + best.sc + '</b>득점</span></div>'
    : '<div class="lvlr"><span class="lvwl W">WIN</span><span class="lvnone">이 상대 라인업에 더 잘 된 우리 라인업 기록이 아직 없어요.</span></div>';
  h += '<span class="lvsub">LOSE = 이번 경기 우리 공격이 막힌 상대 4명 · WIN = ' + (G.tour ? '대회 기준' : '이 경기 기준') + ' 그 상대에 가장 잘 된 우리 4명</span>';
  if (lose.n < SMALL) h += '<span class="lvtag">표본 적음 (n&lt;10)</span>';
  return h + '</section>';
}
function lvPred(hi) {   // 상대가 타임아웃 뒤·피리어드 시작에 꺼낸 라인업 (같은 대회)
  const cnt = {}; let N = 0;
  lvGames().forEach(g => {
    const q = lvSide(g, 'B'); if (!q) return;
    const ann = g === G ? annotate() : withGame(g, annotate);
    const ev = g.events, take = i => { if (i < 0 || !ann[i]) return; const c = ann[i].court[q]; if (!c || c.length < 4) return; const k = lvKey(g, q, c); const m = cnt[k] || (cnt[k] = { n: 0, slots: lvSlots(g, q, c) }); m.n++; N++; };
    let lastP = 0;
    ev.forEach((e, i) => {
      if (e.res !== 'tout' && e.res !== 'sub' && e.period !== lastP) { lastP = e.period; take(i); }
      if (isBenchTO(e)) { let j = i + 1; while (j < ev.length && (ev[j].res === 'tout' || ev[j].res === 'sub')) j++; if (j < ev.length && ev[j].period === e.period) take(j); }
    });
  });
  const top = Object.values(cnt).sort((a, b) => b.n - a.n).slice(0, 3);
  let h = '<section class="lvc' + (N < SMALL ? ' low' : '') + (hi ? ' hi' : '') + '"><div class="lvh">예상 라인업 <small>' + (G.tour ? '대회 내' : '이 경기') + ' 타임아웃 후·피리어드 시작 ' + N + '회</small></div>';
  if (!top.length) return h + '<p class="lvnone">아직 기록이 없어요.</p></section>';
  h += top.map(m => '<div class="lvlr">' + lvChips(m.slots, 'B') + '<span class="lvcnt"><b>' + N + '</b>회 중 <b>' + m.n + '</b>회</span></div>').join('');
  if (N < SMALL) h += '<span class="lvtag">표본 적음 (n&lt;10)</span>';
  return h + '</section>';
}
function reportLive(S, s) {
  const last = G.events.slice().reverse().find(e => !FIX[e.res] && e.res !== 'sub');
  const tout = last && isBenchTO(last) ? last.pteam : null;
  const who = tout ? '<span class="lvwho ' + tout + '"><i></i>' + esc(G.teams[tout].name) + ' 타임아웃</span>' : '<span class="lvwho"><i></i>LIVE</span>';
  let ti = -1; G.events.forEach((e, i) => { if (e.period === G.period && S.ts[i] && S.ts[i].t != null) ti = i; });
  const band = '<div class="lvband"><span class="sc">' + esc(G.teams.A.name) + ' <b>' + s.A + ' : ' + s.B + '</b> ' + esc(G.teams.B.name) + '</span>' +
    '<span class="pp"><b>' + pShort(G.period) + '</b>' + (ti >= 0 ? ' ' + fmt(S.ts[ti].t) : '') + ' <small>기록 기준</small></span>' + who + '<button class="lvlink' + (ui.lvg ? ' on' : '') + '" data-lvg="1">' + (ui.lvg ? '◀ 라이브' : '그래프·출전') + '</button>' + viewBadge() + '</div>';
  if (ui.lvg) {
    if (ui.fpLive == null) ui.fpLive = G.period;
    const fb = flowBlock(S, 'fpLive');
    return '<div class="lv">' + band + '<div class="lvgraph"><section class="lvc"><div class="lvh">경기 흐름 ' + fb.seg + '</div>' + fb.svg + '</section>' +
      '<div class="lvpt">' + ['A', 'B'].map(t => '<section class="lvc"><div class="lvh">출전 시간 <small>' + esc(G.teams[t].name) + '</small></div>' + playBlock(S, t) + '</section>').join('') + '</div></div></div>';
  }
  return '<div class="lv">' + band + '<div class="lvgrid">' +
    '<div class="lvside A">' + esc(G.teams.A.name) + '</div>' + lvRecent(S, 'A') + lvTov(S, 'A') + lvLineup(S) +
    '<div class="lvside B">' + esc(G.teams.B.name) + '</div>' + lvRecent(S, 'B') + lvTov(S, 'B') + lvPred(tout === 'B') + '</div></div>';
}
function teamCounts(S, s, t) {   // 팀 비교 표 숫자 (경기 리포트·대회 통계 같이 씀)
  const ev = G.events.filter(e => e.team === t);
  const errK = k => ev.filter(e => e.res === 'err' && e.kind === k).length;
  return { n: S.P.filter(x => x.off === t).length, sc: s[t], to: ev.filter(e => e.res === 'to').length, err: ev.filter(e => e.res === 'err').length,
    e1: errK(KINDS.err[0]), e2: errK(KINDS.err[1]), e3: errK(KINDS.err[2]), e4: ev.filter(e => e.res === 'err' && (!e.kind || e.kind === '기타')).length,
    df: G.events.filter(e => e.res === 'dfoul' && e.pteam === t).length };
}
function reportPost(S, s) {
  const T = ui.rteam;
  const fb = flowBlock(S, 'fpPost');
  let h = '<section class="rsec"><h3>경기 흐름 ' + fb.seg + '</h3>' + fb.svg + '</section>';
  const a = teamCounts(S, s, 'A'), b = teamCounts(S, s, 'B');
  const row = (lbl, x, y, sub) => '<tr' + (sub ? ' class="sub"' : '') + '><td>' + lbl + '</td><td class="mono">' + x + '</td><td class="mono">' + y + '</td></tr>';
  h += '<div class="rgrid"><section class="rsec"><h3>팀 비교</h3><table class="rt"><tr><th></th><th>' + esc(G.teams.A.name) + '</th><th>' + esc(G.teams.B.name) + '</th></tr>' +
    row('공격 수', a.n, b.n) + row('득점', a.sc, b.sc) + row('득점률', pct(a.sc, a.n), pct(b.sc, b.n)) + row('턴오버', a.to, b.to) + row('실책', a.err, b.err) +
    row('ㄴ 패스 미스(던짐)', a.e1, b.e1, 1) + row('ㄴ 패스 미스(받음)', a.e2, b.e2, 1) + row('ㄴ 볼커버 미스', a.e3, b.e3, 1) + row('ㄴ 기타·미분류', a.e4, b.e4, 1) +
    row('수비파울', a.df, b.df) + '</table></section>';
  h += '<section class="rsec"><h3>추가 지표 <span class="seg sm">' + ['A', 'B'].map(t => '<button data-rteam="' + t + '" class="' + (T === t ? 'on' : '') + '">' + esc(G.teams[t].name) + '</button>').join('') + '</span></h3>' + extraMetrics(T) + '</section></div>';
  const lu = lineupStats(S, T).sort((x, y) => y.n - x.n);
  h += '<section class="rsec"><h3>라인업 <small>' + esc(G.teams[T].name) + ' · 실수 차이 = 100공격당(상대 실수 − 우리 실수)</small></h3>' +
    (lu.length ? '<div class="tscroll"><table class="rt"><tr><th>4명</th><th>등급 합</th><th>공격 수</th><th>실수 차이/100</th><th>득실</th></tr>' +
      lu.map(m => { const sum = m.k.split(',').reduce((z, i) => z + (pl(T, +i) ? pl(T, +i).cls : 0), 0); return '<tr class="' + (m.n < SMALL ? 'small' : '') + '"><td class="mono">' + esc(lineupName(T, m.k)) + '</td><td class="mono">' + f1(sum) + '</td><td class="mono">' + m.n + '공격</td><td class="mono ' + (m.per >= 0 ? 'pos' : 'neg') + '">' + sgn(m.per) + '</td><td class="mono">' + m.pts + '−' + m.ptsOpp + '</td></tr>'; }).join('') + '</table></div>'
      : '<p class="rnone">기록이 없어요.</p>') + '</section>';
  h += '<section class="rsec"><h3>출전 시간 <small>' + esc(G.teams[T].name) + ' · 라인업·선수별 뛴 시간과 비중</small></h3>' + playBlock(S, T) + '</section>';
  h += '<div class="rgrid wideL"><section class="rsec"><h3>패스 연결 <small>' + esc(G.teams[T].name) + ' · 선 굵기=횟수 · 빨강=그 연결 실책</small></h3>' + passNet(T) + '</section>';
  h += '<section class="rsec"><h3>선수 <small>' + esc(G.teams[T].name) + ' · 코트 위 실수 차이 = 뛸 때 100공격당</small></h3>' + playerTable(S, T) + '</section></div>';
  h += '<div class="rgrid"><section class="rsec"><h3>패스 패턴 <small>' + esc(G.teams[T].name) + ' · 라인업별 1번 옵션(첫 패스 제일 많이 받은 선수, 추정)</small></h3>' + passPattern(S, T) + '</section>';
  h += '<section class="rsec"><h3>벤치 타임아웃 전후 <small>양 팀 · 타임아웃 직전 5 공격 → 직후 5 공격 득점</small></h3>' + toutTable(S) + '</section></div>';
  h += '<p class="hint">회색 = 표본이 적은 칸(' + SMALL + '공격 미만). 공격 1회 = 득점·턴오버·실책으로 끝난 공격. 헬드볼 공격 유지·공격 수정 줄은 통계에서 빠져요.</p>';
  return h;
}
/* 패스 패턴 (11-27 대표 설명): 인바운드 첫 패스 = 1번 옵션, 막히면 2·4번. 라인업별로 첫 패스 제일 많이 받은 선수를 1번 옵션으로 추정 → 1번에게 갔을 때 vs 다른 선수에게 갔을 때 득점 비교 */
function passPattern(S, t) {
  const lu = {};
  S.P.forEach(x => {
    const e = x.e;
    if (x.off !== t || !e.pm || !e.pass || e.pass.length < 2) return;
    const k = t === 'A' ? x.kA : x.kB;
    (lu[k] || (lu[k] = { k, list: [] })).list.push(e);
  });
  const rows = Object.values(lu).sort((a, b) => b.list.length - a.list.length);
  if (!rows.length) return '<p class="rnone">패스 라인으로 기록한 공격(첫 패스까지)이 없어요.</p>';
  const sc = L => L.filter(e => e.res === 'score').length;
  const frac = (L) => (L.length ? '<b class="mono">' + sc(L) + '/' + L.length + '</b> <span class="dim">' + pct(sc(L), L.length) + '</span>' : '<span class="dim">—</span>');
  let tot1 = [], tot2 = [];
  const body = rows.map(m => {
    const fr = {}; m.list.forEach(e => { fr[e.pass[1]] = (fr[e.pass[1]] || 0) + 1; });
    const opt = +Object.entries(fr).sort((a, b) => b[1] - a[1])[0][0];
    const a = m.list.filter(e => e.pass[1] === opt), b = m.list.filter(e => e.pass[1] !== opt);
    tot1 = tot1.concat(a); tot2 = tot2.concat(b);
    return '<tr class="' + (m.list.length < SMALL ? 'small' : '') + '"><td class="mono">' + esc(lineupName(t, m.k)) + '</td><td><b class="mono">#' + esc(no(t, opt)) + '</b> <span class="dim">' + pct(a.length, m.list.length) + '</span></td><td>' + frac(a) + '</td><td>' + frac(b) + '</td></tr>';
  }).join('');
  let h = '<div class="tscroll"><table class="rt pt"><tr><th>4명</th><th>1번 옵션 (첫 패스 비중)</th><th>1번에게 → 득점</th><th>다른 선수에게 → 득점</th></tr>' + body + '</table></div>';
  h += '<p class="rline">합계: 1번에게 갔을 때 ' + frac(tot1) + ' · 1번이 막혔을 때 ' + frac(tot2) + '</p>';
  return h + '<p class="hint">첫 패스 = 인바운드 다음 받은 선수. 패스 라인 켜고 2명 이상 기록한 공격만. 상대 팀을 고르면 "1번 막으면" 근거로 써요.</p>';
}
/* 타임아웃 전후: 타임아웃마다 양 팀의 직전 5 공격 / 직후 5 공격 (피리어드 넘어가도 이어서 셈) */
function toutTable(S) {
  const TO = G.events.map((e, i) => ({ e, i })).filter(x => isBenchTO(x.e));
  if (!TO.length) return '<p class="rnone">벤치 타임아웃 기록이 없어요.</p>';
  const win = (i, t, dir) => { const L = S.P.filter(x => x.off === t && (dir < 0 ? x.i < i : x.i > i)); return dir < 0 ? L.slice(-5) : L.slice(0, 5); };
  const g = L => L.filter(x => x.e.res === 'score').length;
  const dots = L => '<span class="tods">' + L.map(x => '<i class="' + (x.e.res === 'score' ? 'G' : 'R') + '"></i>').join('') + '</span>';
  const cell = (i, t) => { const b = win(i, t, -1), a = win(i, t, 1); return '<td class="tocell"><b class="mono">' + g(b) + '/' + b.length + '</b> → <b class="mono">' + g(a) + '/' + a.length + '</b><div class="todl">' + dots(b) + '<span class="tosep"></span>' + dots(a) + '</div></td>'; };
  const sum = { A: [0, 0, 0, 0], B: [0, 0, 0, 0] };   // 부른 팀 기준 [전 득점, 전 공격, 후 득점, 후 공격]
  const body = TO.map(({ e, i }) => {
    const c = e.pteam, o = other(c), b = win(i, c, -1), a = win(i, c, 1);
    const z = sum[c]; z[0] += g(b); z[1] += b.length; z[2] += g(a); z[3] += a.length;
    let j = i; while (j > 0 && !(S.ts[j] && S.ts[j].t != null)) j--;
    const when = pShort(e.period) + (S.ts[j] && S.ts[j].t != null ? ' ' + fmt(S.ts[j].t) : '');
    return '<tr><td class="mono">' + when + '</td><td><span class="todot ' + c + '"></span>' + esc(G.teams[c].name) + '</td>' + cell(i, c) + cell(i, o) + '</tr>';
  }).join('');
  let h = '<div class="tscroll"><table class="rt pt"><tr><th>시점</th><th>부른 팀</th><th>부른 팀 득점</th><th>상대 득점</th></tr>' + body + '</table></div>';
  h += ['A', 'B'].filter(t => sum[t][1] || sum[t][3]).map(t => { const z = sum[t]; return '<p class="rline">' + esc(G.teams[t].name) + ' 타임아웃 뒤: 득점률 <b class="mono">' + pct(z[0], z[1]) + '</b> → <b class="mono">' + pct(z[2], z[3]) + '</b></p>'; }).join('');
  return h + '<p class="hint">초록 = 득점, 빨강 = 턴오버·실책. 시점은 타임아웃 직전 기록의 경기 시간.</p>';
}
function pmEnds(t) { return G.events.filter(e => ENDS.includes(e.res) && e.team === t && e.pm && e.pass && e.pass.length); }
function extraMetrics(t) {
  const L = pmEnds(t);
  if (!L.length) return '<p class="rnone">패스 라인으로 기록한 공격이 없어요 (패스 라인 끈 기록은 빠져요).</p>';
  const bk = [0, 1, 2, 3].map(k => ({ k, n: 0, sc: 0 }));
  L.forEach(e => { const b = bk[Math.min(3, e.pass.length - 1)]; b.n++; if (e.res === 'score') b.sc++; });
  const fast = bk[0].n + bk[1].n;
  const sp = { no: { n: 0, sc: 0 }, yes: { n: 0, sc: 0 } };   // 중간에 안 끊긴 공격 / 파울·타임아웃·헬드볼로 끊겼다 이어진 공격
  G.events.forEach((e, i) => { if (!ENDS.includes(e.res) || e.team !== t) return; const b = sp[possCuts(i, t).some(c => c.res !== 'sub') ? 'yes' : 'no']; b.n++; if (e.res === 'score') b.sc++; });
  let h = !sp.yes.n ? '' : '<table class="rt"><tr><th>공격 흐름</th><th>득점률</th><th>공격</th></tr>' + [['한 번에 끝남', sp.no], ['끊겼다 이어짐', sp.yes]].map(([k, b]) => '<tr class="' + (b.n < SMALL ? 'small' : '') + '"><td>' + k + '</td><td class="mono">' + pct(b.sc, b.n) + '</td><td class="mono">' + b.n + '공격</td></tr>').join('') + '</table><p class="hint">끊김 = 수비파울·타임아웃·헬드볼. 아래 패스 숫자는 마지막 인바운드부터 끝까지만 세요 (끊기기 전 패스는 섞지 않음).</p>';
  h += '<table class="rt"><tr><th>패스 수</th><th>득점률</th><th>공격</th></tr>' + bk.map(b => '<tr class="' + (b.n < SMALL ? 'small' : '') + '"><td>' + (b.k === 3 ? '3+' : b.k) + '</td><td class="mono">' + pct(b.sc, b.n) + '</td><td class="mono">' + b.n + '공격</td></tr>').join('') + '</table>';
  h += '<p class="rline">속공 비율(0~1패스) <b class="mono">' + pct(fast, L.length) + '</b> <span>(' + L.length + '공격)</span></p>';
  const g = { 하이: 0, 미드: 0, 로우: 0 }; let all = 0;
  L.forEach(e => e.pass.forEach(i => { const p = pl(t, i); if (p) { g[grp(p.cls)]++; all++; } }));
  h += '<p class="rline">터치 비중 ' + Object.keys(g).map(k => k + ' <b class="mono">' + pct(g[k], all) + '</b>').join(' · ') + '</p>';
  const ib = {}, fr = {};
  L.forEach(e => {
    const m = ib[e.pass[0]] || (ib[e.pass[0]] = { n: 0, ok: 0 });
    m.n++; if (e.pass.length >= 2 || e.res === 'score') m.ok++;
    if (e.pass.length >= 2) { const r = fr[e.pass[1]] || (fr[e.pass[1]] = { n: 0, sc: 0 }); r.n++; if (e.res === 'score') r.sc++; }
  });
  h += '<table class="rt"><tr><th>인바운더</th><th>성공률</th><th>시도</th></tr>' + Object.entries(ib).sort((a, b) => b[1].n - a[1].n).map(([i, m]) => '<tr class="' + (m.n < 5 ? 'small' : '') + '"><td>' + esc(who(t, +i)) + '</td><td class="mono">' + pct(m.ok, m.n) + '</td><td class="mono">' + m.n + '</td></tr>').join('') + '</table>';
  h += '<table class="rt"><tr><th>첫 수신자</th><th>그 공격 득점률</th><th>횟수</th></tr>' + Object.entries(fr).sort((a, b) => b[1].n - a[1].n).map(([i, m]) => '<tr class="' + (m.n < 5 ? 'small' : '') + '"><td>' + esc(who(t, +i)) + '</td><td class="mono">' + pct(m.sc, m.n) + '</td><td class="mono">' + m.n + '</td></tr>').join('') + '</table>';
  h += '<p class="hint">인바운드 성공 = 첫 패스가 이어짐(또는 인바운더가 바로 득점).</p>';
  return h;
}
function passNet(t) {
  const L = pmEnds(t);
  const edges = {}, nodes = {};
  L.forEach(e => {
    e.pass.forEach(i => { nodes[i] = (nodes[i] || 0) + 1; });
    for (let k = 0; k < e.pass.length - 1; k++) {
      const a = e.pass[k], b = e.pass[k + 1]; if (a === b) continue;
      const key = Math.min(a, b) + '-' + Math.max(a, b);
      const m = edges[key] || (edges[key] = { a: Math.min(a, b), b: Math.max(a, b), n: 0, bad: 0 });
      m.n++;
      if (k === e.pass.length - 2 && e.res === 'err' && e.kind !== KINDS.err[2]) m.bad++;
    }
  });
  const ids = Object.keys(nodes).map(Number).sort((x, y) => (+no(t, x)) - (+no(t, y)));
  if (ids.length < 2) return '<p class="rnone">패스 연결이 아직 없어요.</p>';
  const W = 380, H = 300, cx = W / 2, cy = H / 2 - 4, R = 110;
  const pos = {}; ids.forEach((id, k) => { const a = -Math.PI / 2 + k * 2 * Math.PI / ids.length; pos[id] = [cx + R * Math.cos(a), cy + R * Math.sin(a)]; });
  const ev = Object.values(edges);
  const maxN = Math.max(1, ...ev.map(e => e.n)), maxT = Math.max(...Object.values(nodes));
  let g = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="net" role="img" aria-label="패스 연결">';
  ev.sort((x, y) => x.n - y.n).forEach(e => {
    const [x1, y1] = pos[e.a], [x2, y2] = pos[e.b];
    g += '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke-width="' + (1.5 + 8 * e.n / maxN).toFixed(1) + '" class="ne ' + t + (e.bad ? ' bad' : '') + '"><title>#' + no(t, e.a) + '–#' + no(t, e.b) + ' ' + e.n + '회' + (e.bad ? ' · 실책 ' + e.bad : '') + '</title></line>';
  });
  ids.forEach(id => {
    const [x, y] = pos[id]; const r = 13 + 8 * nodes[id] / maxT;
    g += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r.toFixed(1) + '" class="nn ' + t + '"/><text x="' + x.toFixed(1) + '" y="' + (y + 4).toFixed(1) + '" class="nt">' + esc(no(t, id)) + '</text>';
    if (nm(t, id)) g += '<text x="' + x.toFixed(1) + '" y="' + (y + r + 12).toFixed(1) + '" class="nl">' + esc(nm(t, id)) + '</text>';
  });
  return g + '</svg>';
}
function playerData(S, t) {      // 선수별 숫자 (경기 리포트·대회 통계 같이 씀)
  const o = other(t);
  const L = pmEnds(t);
  return G.roster[t].map((p, i) => ({ i, p })).filter(x => x.p.no !== '').map(({ i, p }) => {
    let touch = 0, ast = 0, contrib = 0;
    L.forEach(e => {
      touch += e.pass.filter(x => x === i).length;
      if (e.res === 'score') {
        if (e.pass.length >= 2 && e.pass[e.pass.length - 2] === i) ast++;
        const uniq = [...new Set(e.pass)]; if (uniq.includes(i)) contrib += 1 / uniq.length;
      }
    });
    const mine = G.events.filter(e => e.pteam === t && e.pidx === i);
    const errs = mine.filter(e => e.res === 'err');
    const on = S.P.filter(x => x.court[t].includes(i));
    const own = on.filter(x => x.mist && x.off === t).length, opp = on.filter(x => x.mist && x.off === o).length;
    return { i, p, touch, ast, contrib, goals: mine.filter(e => e.res === 'score').length, err: errs.length,
      thr: errs.filter(e => e.kind === KINDS.err[0]).length, rec: errs.filter(e => e.kind === KINDS.err[1]).length,
      tos: mine.filter(e => e.res === 'to').length, n: on.length, nOff: on.filter(x => x.off === t).length, own, opp, per: on.length ? (opp - own) / on.length * 100 : null };
  }).filter(d => d.n || d.touch || d.goals || d.err || d.tos);
}
function playerTable(S, t) {
  const data = playerData(S, t);
  if (!data.length) return '<p class="rnone">기록이 없어요.</p>';
  data.sort((a, b) => b.n - a.n);
  return '<div class="tscroll"><table class="rt pt"><tr><th>선수</th><th>구분</th><th>터치</th><th>어시</th><th>득점</th><th>실책<br><small>던짐/받음</small></th><th>턴오버</th><th>기여도</th><th>코트 위<br><small>실수 차이</small></th></tr>' +
    data.map(d => '<tr><td>' + esc(who(t, d.i)) + '</td><td>' + grp(d.p.cls) + ' <span class="mono dim">' + f1(d.p.cls) + '</span></td><td class="mono">' + d.touch + '</td><td class="mono">' + d.ast + '</td><td class="mono">' + d.goals + '</td>' +
      '<td class="mono">' + d.err + ' <span class="dim">(' + d.thr + '/' + d.rec + ')</span></td><td class="mono">' + d.tos + '</td><td class="mono">' + (Math.round(d.contrib * 10) / 10) + '</td>' +
      '<td class="mono ' + (d.n < SMALL ? 'small' : (d.per >= 0 ? 'pos' : 'neg')) + '">' + (d.per == null ? '—' : sgn(d.per)) + ' <span class="dim">' + d.n + '공격</span></td></tr>').join('') + '</table></div>' +
    '<p class="hint">터치·어시·기여도는 패스 라인으로 기록한 공격만. 기여도 = 득점 공격에서 공 만진 선수에게 1/n.</p>';
}

/* ══════════ 대회 통계 ══════════
   대회 경기를 하나씩 G로 바꿔 끼워(withGame) 경기 리포트 함수(stats·teamCounts·playerData·lineupStats)를 그대로 돌리고 더함.
   선수는 명단 칸 번호 → 팀 선수 id(pid)로 바꿔서 합침 → 이름·번호를 고쳐도 같은 선수 */
const TV = { tour: null, div: '', team: null };
function tourCalc(games, focus) {
  const T = {}, P = {}, L = {}, GL = [];
  games.forEach(g => withGame(g, () => {
    const S = stats(), s = scores();
    ['A', 'B'].forEach(t => {
      const id = g.teams[t].id, o = other(t), c = teamCounts(S, s, t);
      const r = T[id] || (T[id] = { id, name: g.teams[t].name, g: 0, w: 0, l: 0, d: 0, pf: 0, pa: 0, n: 0, to: 0, err: 0, df: 0 });
      r.g++; r.pf += s[t]; r.pa += s[o];
      if (s[t] > s[o]) r.w++; else if (s[t] < s[o]) r.l++; else r.d++;
      r.n += c.n; r.to += c.to; r.err += c.err; r.df += c.df;
      if (id !== focus) return;
      GL.push({ g, t, sf: s[t], sa: s[o], opp: g.teams[o].name });
      playerData(S, t).forEach(d => {
        const slot = g.roster[t][d.i], pid = slot.pid || (g.id + d.i);
        const m = P[pid] || (P[pid] = { pid, slot, cls: [], gp: 0, n: 0, nOff: 0, own: 0, opp: 0, goals: 0, tos: 0, err: 0, contrib: 0 });
        if (!m.cls.includes(slot.cls)) m.cls.push(slot.cls);
        m.gp++; m.n += d.n; m.nOff += d.nOff; m.own += d.own; m.opp += d.opp; m.goals += d.goals; m.tos += d.tos; m.err += d.err; m.contrib += d.contrib;
      });
      lineupStats(S, t).forEach(x => {
        if (!x.k) return;
        const pids = x.k.split(',').map(i => (g.roster[t][+i] && g.roster[t][+i].pid) || (g.id + i)).sort();
        const k = pids.join(',');
        const m = L[k] || (L[k] = { k, pids, sums: [], n: 0, own: 0, opp: 0, pts: 0, ptsOpp: 0 });
        const sum = Math.round(x.k.split(',').reduce((z, i) => z + ((g.roster[t][+i] && +g.roster[t][+i].cls) || 0), 0) * 10) / 10;
        if (!m.sums.includes(sum)) m.sums.push(sum);
        m.n += x.n; m.own += x.own; m.opp += x.opp; m.pts += x.pts; m.ptsOpp += x.ptsOpp;
      });
    });
  }));
  return { T, P, L, GL };
}
const per100 = (a, n) => (n ? Math.round(a / n * 1000) / 10 : '');
function tpInfo(tid, pid, slot) { const tm = teamById(tid); const p = (tm && tm.players.find(x => x.id === pid)) || slot || { no: '?', name: '', cls: 0 }; return p; }
function rowsTable(rows, opt) {   // rows[0] = 머리줄. opt.cls(i) = 줄 class, opt.btn(i) = 첫 칸 버튼
  opt = opt || {};
  return '<div class="tscroll"><table class="rt pt"><tr>' + rows[0].map(h => '<th>' + esc(h) + '</th>').join('') + '</tr>' +
    rows.slice(1).map((r, i) => '<tr class="' + (opt.cls ? opt.cls(i) : '') + '">' + r.map((v, k) => '<td' + (k && typeof v === 'number' ? ' class="mono"' : '') + '>' + (k === 0 && opt.btn ? opt.btn(i, v) : esc(v)) + '</td>').join('') + '</tr>').join('') + '</table></div>';
}
function tcBlock(id, rows, fname) {
  const tn = (tourById(TV.tour) || {}).name || '', dv = TV.div || '전체';
  rows = rows.map((r, i) => (i ? [tn, dv] : ['대회', '부']).concat(r));
  ui.tRows = ui.tRows || {}; ui.tRows[id] = { rows, fname };
  return '<span class="tcBtns"><button class="mbtn sm" data-tcsv="' + id + '">CSV</button><button class="mbtn sm pri" data-copy="tc_' + id + '">복사</button></span>' +
    '<textarea readonly id="tc_' + id + '" class="hiddenTa" spellcheck="false">' + esc(toTsv(rows)) + '</textarea>';
}
function reportTour() {
  if (!TOURS.length) return '<section class="rsec"><p class="rnone">대회가 아직 없어요. 「경기」 → 「대회」에서 대회를 만들고, 「새 경기」에서 대회를 고르면 여기서 합쳐 보여요.</p></section>';
  if (!tourById(TV.tour)) TV.tour = (G.tour && tourById(G.tour)) ? G.tour : TOURS[0].id;
  const tour = tourById(TV.tour);
  const inTour = allGames().filter(g => g.tour === tour.id);
  const divs = [...new Set(inTour.map(g => g.div).filter(Boolean))];
  if (TV.div && !divs.includes(TV.div)) TV.div = '';
  const games = inTour.filter(g => g.events.length && (!TV.div || g.div === TV.div));
  let h = '<section class="rsec"><div class="tourCtl"><label>대회 <select data-rtour="1">' + TOURS.map(t => '<option value="' + t.id + '"' + (t.id === tour.id ? ' selected' : '') + '>' + esc(t.name) + '</option>').join('') + '</select></label>' +
    (divs.length ? '<span class="seg sm0">' + [''].concat(divs).map(d => '<button data-rdiv="' + esc(d || '*') + '" class="' + (TV.div === d ? 'on' : '') + '">' + esc(d || '전체') + '</button>').join('') + '</span>' : '') +
    '<small>' + [tour.start ? tour.start + (tour.end && tour.end !== tour.start ? ' ~ ' + tour.end : '') : '', tour.place, '기록 있는 경기 ' + games.length + '개'].filter(Boolean).map(esc).join(' · ') + '</small></div></section>';
  if (!games.length) return h + '<section class="rsec"><p class="rnone">이 대회' + (TV.div ? ' ' + esc(TV.div) + '부' : '') + '에 기록한 경기가 없어요.</p></section>';
  const pre = shortTour(tour) + (TV.div ? '_' + TV.div : '');
  const all = tourCalc(games, null);
  const teams = Object.values(all.T).sort((a, b) => b.w - a.w || (b.pf - b.pa) - (a.pf - a.pa) || a.name.localeCompare(b.name));
  if (!all.T[TV.team]) TV.team = all.T[G.teams.A.id] ? G.teams.A.id : teams[0].id;
  const tRows = [['팀', '경기', '승', '패', '무', '득점', '실점', '공격 수', '턴오버', '실책', '수비파울', '100공격당 실수', '득점률']]
    .concat(teams.map(r => [r.name, r.g, r.w, r.l, r.d, r.pf, r.pa, r.n, r.to, r.err, r.df, per100(r.to + r.err, r.n), r.n ? Math.round(r.pf / r.n * 100) + '%' : '']));
  h += '<section class="rsec"><h3>팀 <small>이 대회 기록한 경기 전부 합산 · 팀 이름을 누르면 아래에 그 팀 자세히</small>' + tcBlock('team', tRows, pre + '_팀') + '</h3>' +
    rowsTable(tRows, { cls: i => (teams[i].id === TV.team ? 'pick' : ''), btn: (i, v) => '<button class="tTeamBtn" data-rtteam="' + teams[i].id + '">' + esc(v) + '</button>' }) + '</section>';
  const F = tourCalc(games, TV.team), fid = TV.team, fname = all.T[fid].name;
  const gl = F.GL.sort((a, b) => gnoNum(a.g.gno) - gnoNum(b.g.gno) || String(a.g.date).localeCompare(b.g.date));
  h += '<section class="rsec"><h3>' + esc(fname) + ' 경기 <small>우리 경기·다른 팀끼리 경기 모두</small></h3><div class="tGames">' +
    gl.map(x => '<span class="tg ' + (x.sf > x.sa ? 'w' : x.sf < x.sa ? 'l' : '') + '"><b>' + esc(x.g.gno || '—') + '</b> ' + (x.g.div ? esc(x.g.div) + ' · ' : '') + 'vs ' + esc(x.opp) + ' <span class="mono">' + x.sf + ':' + x.sa + '</span></span>').join('') + '</div></section>';
  const ps = Object.values(F.P).sort((a, b) => b.n - a.n);
  const pRows = [['선수', '등급', '출전', '코트 위 공격', '득점', '턴오버', '실책', '100공격당 실수', '코트 위 실수 차이/100', '기여도']]
    .concat(ps.map(m => { const p = tpInfo(fid, m.pid, m.slot); return ['#' + p.no + (p.name ? ' ' + p.name : ''), m.cls.length ? m.cls.map(f1).join(' / ') : f1(p.cls), m.gp, m.nOff, m.goals, m.tos, m.err, per100(m.tos + m.err, m.nOff), m.n ? sgn((m.opp - m.own) / m.n * 100) : '', Math.round(m.contrib * 10) / 10]; }));
  h += '<section class="rsec"><h3>선수 <small>' + esc(fname) + ' · 100공격당 실수 = 본인 턴오버+실책 ÷ 뛸 때 우리 공격 · 실수 차이 = 뛸 때 (상대 실수 − 우리 실수)/100공격</small>' + tcBlock('player', pRows, pre + '_' + fname + '_선수') + '</h3>' +
    rowsTable(pRows, { cls: i => (ps[i].n < SMALL ? 'small' : '') }) + '</section>';
  const lu = Object.values(F.L).sort((a, b) => b.n - a.n);
  const lRows = [['4명', '등급 합', '공격 수', '실수 차이/100', '득실']]
    .concat(lu.map(m => { const pp = m.pids.map(id => tpInfo(fid, id)); return [pp.map(p => '#' + p.no).join(' '), m.sums.map(f1).join(' / '), m.n, sgn(m.n ? (m.opp - m.own) / m.n * 100 : 0), m.pts + '−' + m.ptsOpp]; }));
  h += '<section class="rsec"><h3>라인업 <small>' + esc(fname) + ' · 공격 수 = 그 4명이 뛸 때 양 팀 공격 전부</small>' + tcBlock('lineup', lRows, pre + '_' + fname + '_라인업') + '</h3>' +
    rowsTable(lRows, { cls: i => (lu[i].n < SMALL ? 'small' : '') }) + '</section>';
  h += '<p class="hint">회색 = 표본이 적은 칸(' + SMALL + '공격 미만). 승패는 저장된 점수 기준(끝나지 않은 경기도 들어가요). 복사·CSV 맨 앞에 대회·부 칸이 붙어요.</p>';
  return h;
}
const gnoNum = s => { const m = /(\d+)/.exec(s || ''); return m ? +m[1] : 1e9; };

/* ── 창 ── */
function openModal(html, wide, kind, keepScroll) {
  const m = $('#modal');
  const prev = !m.hidden && m.querySelector('.mBody');
  const sc = keepScroll && prev ? prev.scrollTop : 0;
  const ae = document.activeElement; let fk = '';            // 다시 그려도 커서는 그 칸에 (12-19)
  if (keepScroll && prev && kind === 'full' && ae && m.contains(ae) && ae.dataset) fk = ['e', 't', 'pid', 'lp', 'pf', 'm'].filter(k => ae.dataset[k] != null).map(k => '[data-' + k + '="' + ae.dataset[k] + '"]').join('');
  m.className = 'modalWrap' + (kind ? ' ' + kind : '');
  m.innerHTML = '<div class="modal' + (wide ? ' wide' : '') + (kind ? ' ' + kind : '') + '" role="dialog" aria-modal="true">' + html + '</div>';
  m.hidden = false;
  if (fk) { const f = m.querySelector(fk); if (f) f.focus({ preventScroll: true }); }
  if (sc) { const b = m.querySelector('.mBody'); if (b) b.scrollTop = sc; }
}
function closeModal() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; m.className = 'modalWrap'; ui.modal = null; }
function confirmBox(title, body, yes, onYes, danger, onNo) {
  ui.modal = { type: 'confirm', onYes, onNo };
  openModal('<div class="mHead"><b>' + esc(title) + '</b></div><div class="mBody">' + body + '</div>' +
    '<div class="mFoot"><button class="mbtn" data-m="no">그만두기</button><button class="mbtn ' + (danger === false ? 'pri' : 'danger') + '" data-m="yes">' + esc(yes) + '</button></div>');
  setTimeout(() => { const b = $('#modal [data-m=no]'); if (b) b.focus(); }, 0);
}

/* ══════════ 경기 정보·명단 (새 경기 / ⚙ 수정) ══════════
   선수 정보는 팀 명단이 원본: 여기서 고친 번호·이름·등급은 팀 명단에 저장되고 그 팀의 다른 경기에도 이어짐 */
const opt = (v, l, cur) => '<option value="' + esc(v) + '"' + (String(v) === String(cur == null ? '' : cur) ? ' selected' : '') + '>' + esc(l) + '</option>';
function sideDraft(g, t, tid) {
  const tm = teamById(tid);
  const players = tm ? JSON.parse(JSON.stringify(tm.players)) : [];
  let entry, st;
  if (g && g.teams[t].id === tid && g.roster[t].length) {
    entry = g.roster[t].map(s => s.pid).filter(Boolean);
    st = g.starters[t].map(i => g.roster[t][i] && g.roster[t][i].pid).filter(Boolean);
    g.roster[t].forEach(s => { const p = s.pid && players.find(x => x.id === s.pid); if (p) Object.assign(p, { cls: s.cls, f: !!s.f, o: !!s.o, r: !!s.r }); });
  } else {
    entry = players.filter(p => !p.hidden && p.no !== '').slice(0, 12).map(p => p.id);
    st = entry.slice(0, 4);
  }
  return { tid: tm ? tid : '', players, entry, st, newTeam: null };
}
function nextGno(tid) {
  if (!tid) return '';
  let mx = 0;
  loadIndex().forEach(x => { if (x.tour === tid) { const m = /^G(\d+)$/i.exec(x.gno || ''); if (m) mx = Math.max(mx, +m[1]); } });
  return 'G' + (mx + 1);
}
function lastDiv(tid) {
  if (!tid) return '';
  const x = loadIndex().filter(y => y.tour === tid && y.div).sort((a, b) => (b.created || 0) - (a.created || 0))[0];
  return x ? x.div : '';
}
function openSettings() { openEdit('edit', G); }
function openEdit(mode, g) {
  const base = mode === 'edit' ? (g || G) : null;
  const src = base || G;                                   // 새 경기 기본값 = 지금 경기
  const tour = base ? base.tour : (G.tour && tourById(G.tour) ? G.tour : null);
  const d = {
    mode, g: base, cur: !base || base === G, hasEv: !!(base && base.events.length),
    tour: tour || '', gno: base ? (base.gno || '') : nextGno(tour), div: base ? (base.div || '') : lastDiv(tour),
    date: base ? base.date : today(), time: base ? (base.time || '') : '', name: base ? (base.name || '') : '',
    plen: src.plen || 8, rookie: !!src.rookie, swapHalf: src.swapHalf !== false, halfView: halfPref(), newTour: null,
    side: { A: sideDraft(base, 'A', src.teams.A.id), B: sideDraft(base, 'B', src.teams.B.id) },
  };
  if (!base) ['A', 'B'].forEach(t => { if (!d.side[t].tid && !TEAMS.some(x => !x.hidden)) d.side[t].newTeam = ''; });
  ui.modal = { type: 'edit', d };
  drawEdit();
  const i = $('#modal [data-e=newTeam]'); if (i) i.focus();
}
function drawEdit(keep) {
  const d = ui.modal.d, isNew = d.mode === 'new';
  const tourSel = '<select data-e="tour" aria-label="대회">' + opt('', '대회 없음', d.tour) + TOURS.map(t => opt(t.id, t.name, d.tour)).join('') + '<option value="__new">＋ 새 대회…</option></select>';
  const info = '<div class="eGrid">' +
    '<label class="fld span2">대회' + tourSel + '</label>' +
    '<label class="fld">게임<input type="text" data-e="gno" value="' + esc(d.gno) + '" maxlength="12" placeholder="예: G1"></label>' +
    (d.newTour != null ? '<div class="addRow span3"><input type="text" data-e="newTour" value="' + esc(d.newTour) + '" maxlength="40" placeholder="대회명 (예: 제17회 ○○컵 전국휠체어럭비대회)"><button class="mbtn sm pri" data-m="addTour">대회 추가</button><button class="mbtn sm" data-m="noTour">취소</button></div>' : '') +
    '<label class="fld">부<select data-e="div">' + opt('', '—', d.div) + DIVS.map(x => opt(x, x, d.div)).join('') + '</select></label>' +
    '<label class="fld">날짜<input type="date" data-e="date" value="' + esc(d.date) + '"></label>' +
    '<label class="fld">시작 시간' + (FINE ? '<input type="text" data-e="time" maxlength="5" autocomplete="off" placeholder="예: 1430" value="' : '<input type="time" data-e="time" value="') + esc(d.time) + '"></label>' +
    '<label class="fld">경기 시간 (1P~4P)<select data-e="plen">' + [8, 5].map(m => opt(m, m + '분', d.plen)).join('') + '</select></label>' +
    '<label class="fld span2">메모 (선택)<input type="text" data-e="name" value="' + esc(d.name) + '" maxlength="30" placeholder="예: 예선, 순위전"></label></div>';
  const tog = (key, title, sub) => '<label class="swRow"><span><b>' + title + '</b><small>' + sub + '</small></span><span class="sw"><input type="checkbox" data-e="' + key + '" ' + (d[key] ? 'checked' : '') + '><span class="track"></span></span></label>';
  let toggles = tog('rookie', '국내 신인 감면', '켜면 신인 등급을 0.5 빼고 등급 합을 계산해요');
  if (!isNew) toggles += tog('swapHalf', '후반 코트 체인지', '켜면 3P부터 화면의 두 팀 좌우·공격 방향이 바뀌어요 (기록은 그대로)');
  if (d.cur) toggles += tog('halfView', '반코트 보기 (폰)', '폰 화면에서 공격팀 반쪽(카드 4장)만 크게 · 이 기기 설정');
  if (!isNew && d.cur) toggles += '<div class="swRow"><span><b>팁오프</b><small>' + (G.jump ? esc(G.teams[G.jump].name) + ' 공 잡음' : '아직 안 고름') + ' · 잘못 골랐을 때만 다시</small></span>' + (G.jump ? '<button class="mbtn sm" data-m="rejump">다시 고르기</button>' : '') + '</div>';
  const html = '<div class="mHead"><b>' + (isNew ? '새 경기' : '경기 정보·명단') + '</b><button class="xbtn" data-m="no" aria-label="닫기">×</button></div><div class="mBody">' +
    info + '<div class="togGrid">' + toggles + '</div>' +
    '<div class="setGrid">' + sideTable('A') + sideTable('B') + '</div>' +
    '<p class="hint">번호·이름은 팀 명단에 저장돼 다른 경기에도 이어져요. 등급·여자·45+·신인은 <b>이 경기에만</b> 고정돼요 (재등급돼도 지난 경기 등급 합은 그대로). 이름은 이 기기에만 저장돼요.</p>' +
    '<p class="hint">엔트리 = 이 경기 명단(최대 12명), 그중 선발 4명. 한도 = 8.0 + 코트 위 여자 보정(여자 선수 등급 0.5~1.5 → +0.5, 2.0~3.5 → +1.0). 일본 대회는 45세 이상(45+)도 한 명마다 +0.5.</p>' +
    (d.hasEv ? '<p class="hint">이미 기록이 있어서 팀은 바꿀 수 없어요. 선발을 바꾸면 그 뒤 코트 명단이 다시 계산돼요.</p>' : '') +
    '</div><div class="mFoot"><span class="note" id="setNote"></span><button class="mbtn" data-m="no">취소</button><button class="mbtn pri" data-m="saveEdit">' + (isNew ? '경기 시작' : '저장') + '</button></div>';
  openModal(html, true, 'full', keep);
  refreshSide('A'); refreshSide('B');
}
function sideTable(t) {
  const d = ui.modal.d, sd = d.side[t];
  const teamSel = '<select data-e="team" data-t="' + t + '" aria-label="팀"' + (d.hasEv ? ' disabled' : '') + '>' + opt('', '팀 고르기', sd.tid) +
    TEAMS.filter(x => !x.hidden || x.id === sd.tid).map(x => opt(x.id, x.name, sd.tid)).join('') + (d.hasEv ? '' : '<option value="__new">＋ 새 팀…</option>') + '</select>';
  let h = '<div class="rTable"><h4><span class="dot ' + t + '"></span>' + (t === 'A' ? 'A (왼쪽)' : 'B (오른쪽)') + teamSel + '</h4>';
  if (sd.newTeam != null) h += '<div class="addRow"><input type="text" data-e="newTeam" data-t="' + t + '" value="' + esc(sd.newTeam) + '" maxlength="12" placeholder="새 팀 이름"><button class="mbtn sm pri" data-m="addTeam" data-t="' + t + '">팀 추가</button><button class="mbtn sm" data-m="noTeam" data-t="' + t + '">취소</button></div>';
  if (!sd.tid) return h + '<p class="hint">팀을 고르세요.</p></div>';
  const show = sd.players.filter(p => !p.hidden || sd.entry.includes(p.id));
  h += '<div class="cntRow" data-cnt="' + t + '"></div><div class="sWhy" data-why="' + t + '" hidden></div>';
  h += '<div class="rr ent hd"><span>엔트리</span><span>번호</span><span>이름(선택)</span><span>등급</span><span>여자</span><span>45+</span><span>신인</span><span>선발</span><span></span></div>';
  show.forEach(p => {
    const a = ' data-t="' + t + '" data-pid="' + p.id + '"';
    h += '<div class="rr ent" data-row="' + t + p.id + '">' +
      '<input type="checkbox" ' + (sd.entry.includes(p.id) ? 'checked' : '') + a + ' data-pf="e" aria-label="엔트리">' +
      '<input type="text"' + NUMIN + ' maxlength="3" autocomplete="off" value="' + esc(p.no) + '"' + a + ' data-pf="no" aria-label="등번호">' +
      '<input type="text" class="nmIn" maxlength="10" autocomplete="off" value="' + esc(p.name) + '"' + a + ' data-pf="name" aria-label="이름" placeholder="이름">' +
      clsField(p, a) +
      '<input type="checkbox" ' + (p.f ? 'checked' : '') + a + ' data-pf="f" aria-label="여자">' +
      '<input type="checkbox" ' + (p.o ? 'checked' : '') + a + ' data-pf="o" aria-label="45세 이상">' +
      '<input type="checkbox" ' + (p.r ? 'checked' : '') + a + ' data-pf="r" aria-label="신인">' +
      '<input type="checkbox" ' + (sd.st.includes(p.id) ? 'checked' : '') + a + ' data-pf="s" aria-label="선발">' +
      '<button class="rdel" tabindex="-1" data-m="delP"' + a + ' aria-label="선수 삭제" title="선수 삭제">×</button></div><div class="rmsg" data-msg="' + t + p.id + '" hidden></div>';
  });
  if (!show.length) h += '<p class="hint">선수가 없어요. 아래에서 추가하세요.</p>';
  const un = sd.undo && sd.undo[sd.undo.length - 1];
  if (un) h += '<div class="undoRow"><span>' + esc(un.lbl) + ' 뺌 · 「' + (d.mode === 'new' ? '경기 시작' : '저장') + '」을 눌러야 반영돼요</span><button class="mbtn sm" data-m="undoP" data-t="' + t + '">되돌리기</button></div>';
  const canDel = !d.hasEv && !loadIndex().some(x => x.ta === sd.tid || x.tb === sd.tid);
  return h + '<div class="addBar"><button class="mbtn sm addP" data-m="addP" data-t="' + t + '">＋ 선수 추가</button>' +
    (canDel ? '<button class="mbtn sm addP" data-m="delTeam" data-t="' + t + '" style="color:var(--red)">이 팀 삭제</button>' : '') + '</div></div>';
}
/* 빨간 줄과 그 이유. 같은 번호는 엔트리 안에서만 막음 (엔트리 아닌 선수와 겹치는 건 알려만 줌, 12-19) */
function entryNos(sd) { return sd.players.filter(p => sd.entry.includes(p.id)).map(p => p.no).filter(Boolean); }
function rowState(sd, p) {
  const nos = entryNos(sd), inE = sd.entry.includes(p.id);
  if (!inE) return { off: true, msg: p.no && nos.includes(p.no) ? '엔트리에 같은 ' + p.no + '번이 있어요 (이 선수는 엔트리가 아니라서 괜찮아요)' : '' };
  if (!p.no) return { bad: true, msg: '등번호를 넣어 주세요' };
  if (nos.filter(n => n === p.no).length > 1) return { bad: true, msg: p.no + '번이 엔트리에 두 명 이상이에요' };
  return { msg: '' };
}
function sideIssues(sd) {
  const o = [], ne = sd.entry.length, ns = sd.st.length;
  if (ne < 4) o.push('엔트리 ' + (4 - ne) + '명 더 필요해요');
  if (ne > 12) o.push('엔트리에서 ' + (ne - 12) + '명 빼야 해요');
  if (ns < 4) o.push('선발 ' + (4 - ns) + '명 더 골라야 해요');
  if (ns > 4) o.push('선발에서 ' + (ns - 4) + '명 빼야 해요');
  const nn = sd.players.filter(p => sd.entry.includes(p.id) && !p.no).length;
  if (nn) o.push('등번호 없는 선수 ' + nn + '명');
  const nos = entryNos(sd), dup = [...new Set(nos.filter((n, i) => nos.indexOf(n) !== i))];
  if (dup.length) o.push(dup.join('·') + '번이 겹쳐요');
  return o;
}
function refreshSide(t) {        // 표를 다시 그리지 않고 색·이유·숫자만 바꿈 → 커서가 안 튐
  const d = ui.modal && ui.modal.d, sd = d && d.side[t], c = $('#modal [data-cnt="' + t + '"]'); if (!sd || !c) return;
  const ne = sd.entry.length, ns = sd.st.length, why = $('#modal [data-why="' + t + '"]'), iss = sideIssues(sd);
  c.innerHTML = '<span class="cnt' + (ne < 4 || ne > 12 ? ' bad' : '') + '">엔트리 ' + ne + '/12</span><span class="cnt' + (ns !== 4 ? ' bad' : '') + '">선발 ' + ns + '/4</span>';
  why.hidden = !iss.length; why.textContent = iss.join(' · ');
  sd.players.forEach(p => {
    const r = $('#modal [data-row="' + t + p.id + '"]'), m = $('#modal [data-msg="' + t + p.id + '"]'); if (!r) return;
    const s = rowState(sd, p);
    r.classList.toggle('off', !!s.off); r.classList.toggle('bad', !!s.bad);
    m.hidden = !s.msg; m.textContent = s.msg; m.classList.toggle('soft', !s.bad);
    const e = r.querySelector('[data-pf=e]'), st = r.querySelector('[data-pf=s]');
    e.checked = !s.off; st.checked = sd.st.includes(p.id); st.disabled = !!s.off;
  });
  const b = $('#modal [data-m=addP][data-t="' + t + '"]');
  if (b) { b.disabled = ne >= 12; b.textContent = ne >= 12 ? '엔트리 12명이 다 찼어요' : '＋ 선수 추가'; }
}
function inRecord(d, t, pid) {   // 이 경기 기록에 나온 선수인가
  if (!d.g || d.g.teams[t].id !== d.side[t].tid) return false;
  const i = d.g.roster[t].findIndex(s => s.pid === pid);
  return i >= 0 && (usedIdx(d.g, t).has(i));
}
function editNote(m) { const n = $('#setNote'); if (n) n.textContent = m || ''; return false; }
function editText(el, done) {
  if (done) editNote('');          // 글자 칸: 다시 그리지 않고 값만
  const d = ui.modal.d, e = el.dataset.e;
  if (e === 'gno' || e === 'name' || e === 'newTour') { d[e] = el.value; return; }
  if (e === 'newTeam') { const sd = d.side[el.dataset.t]; if (sd.newTeam != null) sd.newTeam = el.value; return; }   // 팀을 만든 뒤 늦게 온 change가 칸을 되살리지 않게
  if (el.dataset.pf === 'no' || el.dataset.pf === 'name') {
    const p = d.side[el.dataset.t].players.find(x => x.id === el.dataset.pid); if (!p) return;
    if (el.dataset.pf === 'no') { const v = el.value.replace(/\D/g, '').slice(0, 3); p.no = v; if (v !== el.value) el.value = v; const r = el.closest('.rr'); if (done || (r && r.classList.contains('bad'))) refreshSide(el.dataset.t); } else p.name = el.value;
  }
}
function editChange(el) {
  const d = ui.modal.d, e = el.dataset.e, t = el.dataset.t;
  if (e === 'tour') {
    if (el.value === '__new') { d.newTour = ''; drawEdit(true); const i = $('#modal [data-e=newTour]'); if (i) i.focus(); return; }
    d.tour = el.value; d.newTour = null;
    if (d.mode === 'new') { d.gno = nextGno(d.tour); d.div = lastDiv(d.tour) || d.div; }
    drawEdit(true); return;
  }
  if (e === 'team') {
    if (el.value === '__new') { d.side[t].newTeam = ''; drawEdit(true); const i = $('#modal [data-e=newTeam][data-t=' + t + ']'); if (i) i.focus(); return; }
    if (el.value && el.value === d.side[other(t)].tid) { drawEdit(true); editNote('두 팀이 같아요 — 다른 팀을 고르세요'); return; }
    d.side[t] = sideDraft(d.g, t, el.value); drawEdit(true); return;
  }
  if (e === 'time') {
    const v = parseClock(el.value);
    if (v == null) { editNote('시작 시간 「' + el.value + '」을 모르겠어요 — 1430처럼 넣어 주세요'); el.value = d.time; return; }
    d.time = v; el.value = v; editNote(''); return;
  }
  if (e === 'div' || e === 'date') { d[e] = el.value; return; }
  if (e === 'plen') { d.plen = +el.value === 5 ? 5 : 8; return; }
  if (e === 'rookie' || e === 'swapHalf' || e === 'halfView') { d[e] = el.checked; return; }
  const pf = el.dataset.pf; if (!pf || pf === 'no' || pf === 'name') return;
  const sd = d.side[t], p = sd.players.find(x => x.id === el.dataset.pid); if (!p) return;
  let warn = '';
  if (pf === 'cls') warn = commitCls(el, p);
  if (pf === 'f') p.f = el.checked;
  if (pf === 'o') p.o = el.checked;
  if (pf === 'r') p.r = el.checked;
  if (pf === 'e') {
    const k = sd.entry.indexOf(p.id);
    if (el.checked && k < 0) { if (sd.entry.length >= 12) warn = '엔트리는 12명까지예요'; else sd.entry.push(p.id); }
    if (!el.checked && k >= 0 && inRecord(d, t, p.id)) warn = '#' + p.no + ' 선수는 이 경기 기록에 있어서 엔트리에서 뺄 수 없어요';
    else if (!el.checked && k >= 0) { sd.entry.splice(k, 1); const j = sd.st.indexOf(p.id); if (j >= 0) sd.st.splice(j, 1); }
  }
  if (pf === 's') {
    const k = sd.st.indexOf(p.id);
    if (el.checked && k < 0) { if (sd.st.length >= 4) warn = '선발은 4명까지예요 — 먼저 한 명을 빼세요'; else sd.st.push(p.id); }
    if (!el.checked && k >= 0) sd.st.splice(k, 1);
  }
  refreshSide(t); editNote(warn);
}
function editClick(d0) {
  const d = ui.modal.d, t = d0.t;
  if (d0.m === 'addTour') {
    const name = (d.newTour || '').trim(); if (!name) return editNote('대회명을 넣어 주세요');
    const tr = { id: 'C' + uid(), name, short: '', start: d.date, end: d.date, place: '', memo: '' };
    TOURS.push(tr); saveTours();
    d.tour = tr.id; d.newTour = null;
    if (d.mode === 'new') { d.gno = nextGno(tr.id); d.div = lastDiv(tr.id) || d.div; }
    drawEdit(true); toast('대회 추가: ' + name + ' (기간·장소는 경기 → 대회에서)'); return;
  }
  if (d0.m === 'noTour') { d.newTour = null; drawEdit(true); return; }
  if (d0.m === 'addTeam') {
    const name = (d.side[t].newTeam || '').trim(); if (!name) return editNote('팀 이름을 넣어 주세요');
    if (TEAMS.some(x => x.name === name)) return editNote(TEAMS.some(x => x.name === name && x.hidden) ? '숨긴 팀 중에 같은 이름이 있어요 — 경기 → 팀에서 「보이기」를 누르세요' : '같은 이름의 팀이 있어요 — 목록에서 고르세요');
    const tm = mkTeam(name, []); saveTeams();
    const sd = d.side[t] = sideDraft(d.g, t, tm.id);
    if (!sd.players.length) for (let i = 0; i < 4; i++) { const p = mkPlayer({ cls: 1 }); sd.players.push(p); sd.entry.push(p.id); sd.st.push(p.id); }   // 코트 4명부터
    drawEdit(true); const f = $('#modal [data-t="' + t + '"][data-pf=no]'); if (f) f.focus(); return;
  }
  if (d0.m === 'noTeam') { d.side[t].newTeam = null; drawEdit(true); return; }
  if (d0.m === 'addP') {
    const sd = d.side[t]; if (sd.entry.length >= 12) return editNote('엔트리는 12명까지예요 — 한 명을 빼면 추가할 수 있어요');
    const p = mkPlayer({ cls: 1 });
    sd.players.push(p); sd.entry.push(p.id); if (sd.st.length < 4) sd.st.push(p.id);   // 처음 4명은 선발로
    drawEdit(true);
    const i = $('#modal [data-pid="' + p.id + '"][data-pf=no]'); if (i) { i.focus(); i.scrollIntoView({ block: 'nearest' }); }
    return;
  }
  if (d0.m === 'delP') {          // 명단에서 빼기 (저장해야 반영). 다른 경기에 쓰인 선수는 지우지 않고 숨김 → 지난 기록 그대로
    const sd = d.side[t], i = sd.players.findIndex(x => x.id === d0.pid), p = sd.players[i]; if (!p) return;
    const lbl = p.no || p.name ? (p.no ? '#' + p.no : '') + (p.name ? ' ' + p.name : '') : '빈 줄';
    if (inRecord(d, t, p.id)) return editNote(lbl + ' 선수는 이 경기 기록에 있어서 지울 수 없어요');
    const used = allGames().some(g => !(d.g && g.id === d.g.id) && ['A', 'B'].some(s => g.roster[s].some(x => x.pid === p.id)));
    (sd.undo || (sd.undo = [])).push({ p, i, lbl, entry: sd.entry.slice(), st: sd.st.slice(), hidden: p.hidden, used });
    sd.entry = sd.entry.filter(x => x !== p.id); sd.st = sd.st.filter(x => x !== p.id);
    if (used) p.hidden = true; else sd.players.splice(i, 1);
    drawEdit(true); return;
  }
  if (d0.m === 'undoP') {
    const sd = d.side[t], u = sd.undo && sd.undo.pop(); if (!u) return;
    if (u.used) u.p.hidden = u.hidden; else sd.players.splice(u.i, 0, u.p);
    if (u.entry.includes(u.p.id) && sd.entry.length < 12) sd.entry.splice(u.entry.indexOf(u.p.id), 0, u.p.id);
    if (u.st.includes(u.p.id) && sd.entry.includes(u.p.id) && sd.st.length < 4) sd.st.splice(u.st.indexOf(u.p.id), 0, u.p.id);
    drawEdit(true); return;
  }
  if (d0.m === 'delTeam') {
    const tm = teamById(d.side[t].tid); if (!tm) return;
    const back = () => { ui.modal = { type: 'edit', d }; drawEdit(); };
    confirmBox('팀을 지울까요?', '<b>' + esc(tm.name) + '</b> 팀과 명단(' + tm.players.length + '명)을 지워요. 어느 경기에도 쓰이지 않은 팀이에요.', '지우기', () => {
      TEAMS.splice(TEAMS.indexOf(tm), 1); saveTeams(); d.side[t] = sideDraft(null, t, ''); back(); toast('팀 삭제됨');
    }, true, back);
    return;
  }
  if (d0.m === 'saveEdit') saveEdit();
}
function saveEdit() {
  const d = ui.modal.d;
  if (!d.side.A.tid || !d.side.B.tid) return editNote('두 팀을 고르세요');
  if (d.side.A.tid === d.side.B.tid) return editNote('두 팀이 같아요');
  for (const t of ['A', 'B']) {
    const sd = d.side[t], nm = teamById(sd.tid).name;
    sd.players.forEach(p => { p.no = String(p.no || '').trim(); p.name = (p.name || '').trim(); });
    const ent = sd.players.filter(p => sd.entry.includes(p.id));
    if (ent.length < 4) return editNote(nm + ' 엔트리는 4명 이상이어야 해요');
    if (ent.length > 12) return editNote(nm + ' 엔트리는 12명까지예요');
    if (ent.some(p => !p.no)) return editNote(nm + ' 엔트리에 등번호 없는 선수가 있어요');
    const iss = sideIssues(sd);
    if (iss.length) { refreshSide(t); return editNote(nm + ' — ' + iss.join(' · ')); }
  }
  const isNew = d.mode === 'new';
  const work = JSON.parse(JSON.stringify(isNew ? newGame() : d.g));
  for (const t of ['A', 'B']) {
    const sd = d.side[t];
    if (work.teams[t].id !== sd.tid) {
      if (work.events.length) return editNote('기록이 있는 경기는 팀을 바꿀 수 없어요');
      work.teams[t] = { id: sd.tid, name: '' }; work.roster[t] = []; work.starters[t] = [];
    }
    const err = applyEntry(work, t, sd.entry, sd.st, sd.players);
    if (err) return editNote(err);
    work.roster[t].forEach(s => { const p = sd.players.find(x => x.id === s.pid); if (p) Object.assign(s, { cls: p.cls, f: !!p.f, o: !!p.o, r: !!p.r }); });   // 이 경기 등급 고정
  }
  ['A', 'B'].forEach(t => {        // 팀 명단 저장 (번호·이름 다 빈 새 줄은 버림). 지난 경기 수정이면 팀의 지금 등급은 그대로
    const sd = d.side[t], tm = teamById(sd.tid);
    const keepCls = !isNew && !d.cur;
    tm.players = sd.players.filter(p => p.no || p.name || sd.entry.includes(p.id)).map(p => {
      const o = keepCls && tm.players.find(x => x.id === p.id);
      return o ? Object.assign({}, p, { cls: o.cls, f: !!o.f, o: !!o.o, r: !!o.r }) : p;
    });
  });
  saveTeams();
  Object.assign(work, { tour: d.tour || null, gno: d.gno.trim(), div: d.div, date: d.date, time: d.time, name: d.name.trim(), plen: d.plen, rookie: !!d.rookie, swapHalf: !!d.swapHalf });
  syncGame(work);
  if (d.cur) Store.set(K_HALF, !!d.halfView);
  closeModal();
  if (isNew) { save(); G = work; G.created = G.updated = Date.now(); resetUi(); save(); render(); toast('새 경기 — ' + (gameLabel(G) || G.teams.A.name + ' vs ' + G.teams.B.name) + ' · 팁오프부터'); return; }
  if (d.cur) { G = work; syncGame(G); save(); render(); toast('경기 정보·명단 저장됨'); return; }
  work.updated = Date.now(); saveGameObj(work, true); syncGame(G); render(); openLib('games'); toast('저장됨');
}

/* ══════════ 경기·팀·대회 창 ══════════ */
const LIB = { tab: 'games', filt: 'all', team: null, tour: null, td: null, newTeam: '' };
function openLib(tab, keep) {
  if (tab && tab !== LIB.tab) { LIB.tab = tab; keep = false; }
  ui.modal = { type: 'lib' };
  const tabs = '<div class="exTabs">' + [['games', '경기'], ['teams', '팀'], ['tours', '대회']].map(([k, l]) => '<button data-lib="' + k + '" class="' + (LIB.tab === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
  const body = LIB.tab === 'teams' ? libTeams() : LIB.tab === 'tours' ? libTours() : libGames();
  const foot = LIB.tab === 'games' ? '<div class="mFoot"><button class="mbtn" data-m="demo" title="가상 팀·번호만 들어간 시연용 경기">예시 경기</button><button class="mbtn pri" data-m="newGame">＋ 새 경기</button></div>' : '';
  openModal('<div class="mHead"><b>경기 · 팀 · 대회</b><button class="xbtn" data-m="no" aria-label="닫기">×</button></div><div class="mBody">' + tabs + body + '</div>' + foot, true, 'full', keep);
  if (LIB.tab === 'teams') refreshTeam();
}
function openGames() { openLib('games'); }
/* ── 예시 경기 (시연·테스트용, 11-27): 가상 팀 2개·번호와 등급만(실명 없음), 4피리어드 전부 패스 라인.
   교체·타임아웃·헬드볼·수비파울 포함. 같은 씨앗이라 누를 때마다 똑같은 경기. 이미 있으면 그 경기를 불러옴 */
const DEMO_NAME = '예시 경기';
function demoGame() {
  const old = loadIndex().find(x => x.name === DEMO_NAME);
  if (old && loadGame(old.id)) { closeModal(); toast('예시 경기를 불러왔어요'); return; }
  let seed = 20261212; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const mkT = (name, nums, cls, fi) => TEAMS.find(t => t.name === name) || mkTeam(name, nums.map((n, i) => mkPlayer({ no: String(n), cls: cls[i], f: i === fi })));
  // 번호는 기본 명단(ensureTeams·firstGame)과 겹치지 않는 가상 값 (11-27 한감사 지적)
  const ta = mkT('가상 블루', [1, 4, 9, 10, 13, 15, 16, 19, 20, 23, 25, 26], [3.5, 0.5, 1.5, 2, 1, 2.5, 0.5, 3, 1.5, 2, 1, 2.5], 1);
  const tb = mkT('가상 레드', [31, 34, 40, 41, 44, 45, 47, 50, 52, 55, 57, 60], [2.5, 2.5, 1.5, 1.5, 2, 0.5, 3.5, 1, 2.5, 0.5, 2, 1.5], 5);
  saveTeams();
  let tour = TOURS.find(t => t.name === '예시 대회');
  if (!tour) { tour = { id: 'C' + uid(), name: '예시 대회', short: '예시', start: today(), end: today(), place: '', memo: '시연용 가상 경기' }; TOURS.push(tour); saveTours(); }
  const g = newGame();
  Object.assign(g, { name: DEMO_NAME, tour: tour.id, gno: 'G1', div: 'Quad', jump: 'A', passMode: true, plen: 8 });
  [['A', ta], ['B', tb]].forEach(([t, tm]) => { g.teams[t] = { id: tm.id, name: tm.name }; g.roster[t] = tm.players.slice(0, 12).map(slotOf); });
  const LU = { A: [[0, 3, 2, 4], [7, 5, 1, 8], [0, 11, 1, 4]], B: [[6, 1, 2, 9], [0, 8, 4, 5], [6, 10, 11, 5]] };
  g.starters = { A: LU.A[0].slice(), B: LU.B[0].slice() };
  // 언제 어느 라인업으로: [피리어드, 그 피리어드 몇 번째 공격 전, 팀, 라인업 번호]
  const PLAN = [[1, 18, 'A', 2], [2, 0, 'A', 1], [2, 0, 'B', 1], [2, 16, 'B', 0], [3, 0, 'A', 0], [3, 0, 'B', 2], [3, 14, 'A', 2], [4, 0, 'A', 0], [4, 0, 'B', 0], [4, 12, 'B', 1]];
  const TOUT = [[2, 15, 'B'], [4, 20, 'A']];
  const BASE = { A: [0.9, 0.7], B: [0.84, 0.6] };   // [1번 옵션에게 갔을 때, 다른 선수에게] 득점 확률
  const st = p => withGame(g, () => walk(g.events.length, p));
  const push = (p, time, e) => g.events.push(Object.assign({ id: uid(), period: p, time: rnd() < 0.75 ? time : null, kind: '', pass: [], pm: true, src: '예시', pidx: null }, e));
  for (let p = 1; p <= 4; p++) {
    let time = 480, k = 0;
    while (time > 12) {
      PLAN.filter(x => x[0] === p && x[1] === k).forEach(([, , t, li]) => {
        const want = LU[t][li], c = st(p).court[t];
        const cl = i => g.roster[t][i].cls;   // 높은 등급 빼고 낮은 등급 넣기부터 (중간에 한도 안 넘게)
        const outs = c.filter(i => !want.includes(i)).sort((a, b) => cl(b) - cl(a)), ins = want.filter(i => !c.includes(i)).sort((a, b) => cl(a) - cl(b));
        outs.forEach((o, j) => push(p, null, { time: null, res: 'sub', team: st(p).poss, pteam: t, pidx: ins[j], subOut: o, subIn: ins[j] }));
      });
      TOUT.filter(x => x[0] === p && x[1] === k).forEach(([, , t]) => push(p, null, { time: null, res: 'tout', team: t, pteam: t, kind: '벤치' }));
      const s = st(p), off = s.poss, def = other(off), court = s.court[off];
      const byCls = court.slice().sort((a, b) => g.roster[off][b].cls - g.roster[off][a].cls);
      const opt1 = byCls[0], ib = rnd() < 0.7 ? byCls[3] : byCls[2];
      const first = ib !== opt1 && rnd() < 0.62 ? opt1 : pick(court.filter(i => i !== ib && i !== opt1));
      const pass = [ib, first];
      for (let n = Math.floor(rnd() * 3); n > 0; n--) pass.push(pick(court.filter(i => i !== pass[pass.length - 1])));
      const last = pass[pass.length - 1];
      time -= 13 + Math.floor(rnd() * 8);
      const tt = Math.max(1, time);
      if (rnd() < 0.06) push(p, tt + 4, { res: 'dfoul', team: off, pteam: def, pidx: pick(s.court[def]) });
      if (rnd() < 0.04) {
        if (s.arrow === off) { push(p, tt + 2, { time: null, res: 'held', team: off, pteam: off }); }
        else { push(p, tt, { res: 'to', team: off, pteam: off, pidx: last, pass, kind: '헬드볼', held: true }); k++; continue; }
      }
      const pr = BASE[off][first === opt1 ? 0 : 1];
      if (rnd() < pr) push(p, tt, { res: 'score', team: off, pteam: off, pidx: last, pass });
      else if (rnd() < 0.45) push(p, tt, { res: 'to', team: off, pteam: off, pidx: last, pass, kind: pick(['40초(공격시간)', '12초(프론트코트 진입)', '트래블링', '키 에어리어', '아웃오브바운즈', '공격파울']) });
      else push(p, tt, { res: 'err', team: off, pteam: off, pidx: last, pass, kind: pick(KINDS.err.slice(0, 3)) });
      k++;
    }
  }
  g.period = 4;
  saveGameObj(g);
  G = g; resetUi(); render(); save();
  closeModal(); toast('예시 경기를 만들었어요 — 리포트 탭에서 보세요 (가상 팀·번호만)');
}
function dateRange(t) { return t.start ? t.start + (t.end && t.end !== t.start ? ' ~ ' + t.end : '') : ''; }
function libGames() {
  const idx = loadIndex();
  const tn = (id, nm) => { const t = teamById(id); return t ? t.name : nm; };
  const sel = '<label class="fld inl">대회 <select data-libf="1">' + opt('all', '전체', LIB.filt) + opt('none', '대회 없음', LIB.filt) + TOURS.map(t => opt(t.id, t.name, LIB.filt)).join('') + '</select></label>';
  const groups = TOURS.slice().sort((a, b) => String(b.start || '').localeCompare(String(a.start || '')))
    .map(t => ({ id: t.id, title: t.name, sub: [dateRange(t), t.place].filter(Boolean).join(' · '), list: idx.filter(x => x.tour === t.id) }));
  groups.push({ id: 'none', title: '대회 없음', sub: '', list: idx.filter(x => !x.tour || !tourById(x.tour)) });
  const show = groups.filter(gr => (LIB.filt === 'all' ? gr.list.length : gr.id === LIB.filt));
  let h = '<div class="libBar">' + sel + restartBtn('mbtn restartBtn') + '</div>';
  if (!show.length) h += '<div class="empty">저장된 경기가 없어요.</div>';
  show.forEach(gr => {
    gr.list.sort((a, b) => gnoNum(a.gno) - gnoNum(b.gno) || String(a.date + a.time).localeCompare(String(b.date + b.time)) || (a.created || 0) - (b.created || 0));
    h += '<div class="gGroup"><h5>' + esc(gr.title) + (gr.sub ? ' <small>' + esc(gr.sub) + '</small>' : '') + ' <small>' + gr.list.length + '경기</small></h5><div class="gList">';
    if (!gr.list.length) h += '<div class="empty">이 대회에 경기가 없어요. 아래 「새 경기」에서 대회를 고르세요.</div>';
    gr.list.forEach(x => {
      const isCur = x.id === G.id;
      h += '<div class="gItem' + (isCur ? ' cur' : '') + '"><div class="gi"><b>' + (x.gno ? '<span class="gno">' + esc(x.gno) + '</span>' : '') + (x.div ? '<span class="gdiv">' + esc(x.div) + '</span>' : '') +
        esc(tn(x.ta, x.a) + ' vs ' + tn(x.tb, x.b)) + '</b><small>' + esc([x.date, x.time, x.name].filter(Boolean).join(' · ')) + ' · 기록 ' + x.n + '줄' + (isCur ? ' · 지금 경기' : '') + '</small></div>' +
        '<span class="sc">' + x.sa + ':' + x.sb + '</span><span class="gBtns">' +
        (isCur ? '' : '<button class="mbtn sm" data-load="' + x.id + '">불러오기</button>') +
        '<button class="mbtn sm" data-gedit="' + x.id + '">수정</button>' +
        '<button class="mbtn sm" data-delg="' + x.id + '" style="color:var(--red)">삭제</button></span></div>';
    });
    h += '</div></div>';
  });
  return h + '<p class="hint">이 기기(브라우저)에만 저장돼요. 다른 기기로 옮기려면 내보내기를 쓰세요.</p>';
}
/* 지금 경기 처음부터 새로하기 (12-19 대표님): 팀·명단·설정은 두고 기록만 비워 팁오프부터.
   비운 기록은 이 경기 안에 한 벌 남겨서(G.wiped) 새 기록을 넣기 전엔 되돌릴 수 있음. 그 뒤 명단을 고쳐도 맞게 명단·선발까지 같이 둠 */
const canUnwipe = () => !!(G.wiped && G.wiped.events && G.wiped.events.length && !G.events.length);
function restartBtn(cls) {
  return canUnwipe() ? '<button class="' + cls + '" data-restart="undo">↶ 비운 기록 ' + G.wiped.events.length + '줄 되돌리기</button>'
    : '<button class="' + cls + '" data-restart="1">↺ 처음부터 새로하기</button>';
}
function restartGame(undo) {
  const fresh = msg => {
    const tab = ui.tab; cancelTime(); resetUi(); ui.tab = tab; closeModal(); save(); render(); toast(msg);
  };
  if (undo) {
    if (!canUnwipe()) return;
    const w = JSON.parse(JSON.stringify(G.wiped));
    Object.assign(G, { events: w.events, jump: w.jump, period: w.period, roster: w.roster, starters: w.starters, teams: w.teams });
    delete G.wiped; fresh('되돌렸어요 — 기록 ' + G.events.length + '줄'); return;
  }
  if (!G.events.length) {
    if (!G.jump && G.period === 1) { closeModal(); toast('지금이 처음이에요 — 팁오프부터 시작하세요'); return; }
    G.jump = null; G.period = 1; fresh('처음으로 — 팁오프부터'); return;
  }
  const sc = scores();
  confirmBox('처음부터 새로할까요?', '<b>' + esc(G.teams.A.name + ' ' + sc.A + ' : ' + sc.B + ' ' + G.teams.B.name) + '</b> 기록 ' + G.events.length + '줄을 비우고 팁오프부터 다시 해요. 팀·명단·설정은 그대로예요.<br>새 기록을 넣기 전까지는 되돌릴 수 있어요. 이 기록을 남겨 두고 다른 경기를 하려면 「경기 → 새 경기」를 쓰세요.', '처음부터 새로하기', () => {
    G.wiped = JSON.parse(JSON.stringify({ at: Date.now(), events: G.events, jump: G.jump, period: G.period, roster: G.roster, starters: G.starters, teams: G.teams }));
    G.events = []; G.jump = null; G.period = 1;
    fresh('비웠어요 — 팁오프부터 (되돌리기는 「경기」 창에 있어요)');
  });
}
function deleteGame(id) {
  const x = loadIndex().find(g => g.id === id);
  if (!x) return;
  const lbl = [x.gno, x.date, x.a + ' vs ' + x.b].filter(Boolean).join(' ');
  const g0 = id === G.id ? G : Store.get(K_GAME(id));
  const lv = g0 && g0.live && g0.live.room ? ' 공유하려고 올린 서버 기록도 같이 지워요.' : '';
  confirmBox('경기를 지울까요?', '<b>' + esc(lbl) + '</b> (기록 ' + x.n + '줄)을 이 기기에서 지워요.' + lv + ' 되돌릴 수 없어요.<br>필요하면 먼저 내보내기로 CSV를 받아 두세요.', '지우기', () => {
    const gd = id === G.id ? G : Store.get(K_GAME(id));          // 실시간 방이 있으면 서버 지울 목록에 넣고 지움 (한감사 11-27)
    if (gd && gd.live && gd.live.room) { if (gd === G) { G.live.on = false; clearTimeout(LV.t); } liveQueue(gd.live.room); liveDrain(); }
    Store.del(K_GAME(id));
    Store.set(K_INDEX, loadIndex().filter(g => g.id !== id));
    if (id === G.id) {
      const rest = loadIndex();
      if (!rest.length || !loadGame(rest[0].id)) { G = firstGame(); resetUi(); save(); render(); }
    }
    toast('경기 삭제됨');
    openLib('games');
  }, true, () => openLib('games'));
}
function usedPids() { const u = new Set(); allGames().forEach(g => ['A', 'B'].forEach(t => g.roster[t].forEach(s => { if (s.pid) u.add(s.pid); }))); return u; }
function libTeams() {
  const tm = LIB.team && teamById(LIB.team);
  if (!tm) {
    const idx = loadIndex(), inUse = id => idx.some(x => x.ta === id || x.tb === id);
    let h = '<div class="gList">' + TEAMS.slice().sort((a, b) => !!a.hidden - !!b.hidden).map(t => {
      const vis = t.players.filter(p => !p.hidden).length, hid = t.players.length - vis;
      return '<div class="gItem' + (t.hidden ? ' hid' : '') + '"><span class="tdot" style="background:' + esc(t.color) + '"></span><div class="gi"><b>' + esc(t.name) + '</b><small>' + (t.hidden ? '숨긴 팀 · ' : '') + '선수 ' + vis + '명' + (hid ? ' · 숨김 ' + hid + '명' : '') + '</small></div><span class="gBtns"><button class="mbtn sm" data-tmopen="' + t.id + '">명단 열기</button>' +
        (t.hidden ? '<button class="mbtn sm" data-tmshow="' + t.id + '">보이기</button>' : '<button class="mbtn sm" data-tmdel="' + t.id + '" style="color:var(--red)">' + (inUse(t.id) ? '숨김' : '삭제') + '</button>') + '</span></div>';
    }).join('') + '</div>';
    if (!TEAMS.length) h = '<div class="empty">팀이 없어요.</div>';
    return h + '<div class="addRow"><input type="text" data-newteam="1" value="' + esc(LIB.newTeam) + '" maxlength="12" placeholder="새 팀 이름"><button class="mbtn sm pri" data-m="libAddTeam">팀 추가</button></div>' +
      '<p class="hint">팀 명단이 선수 정보의 원본이에요. 경기의 엔트리(12명)는 「새 경기」나 ⚙에서 이 명단 중에 골라요. 등급을 고치면 <b>다음 새 경기부터</b> 적용돼요 (지난 경기·지금 경기는 그 경기 ⚙에서).</p>';
  }
  const used = usedPids();
  const tUsed = loadIndex().some(x => x.ta === tm.id || x.tb === tm.id);
  let h = '<div class="libBar"><button class="mbtn sm" data-tmback="1">← 팀 목록</button></div>' +
    '<div class="eGrid"><label class="fld span2">팀 이름<input type="text" data-tmf="name" value="' + esc(tm.name) + '" maxlength="12"></label>' +
    '<div class="fld">팀색<div class="swatches">' + TCOLORS.map(c => '<button class="swatch' + (tm.color === c ? ' on' : '') + '" data-tcol="' + c + '" style="background:' + c + '" aria-label="팀색"></button>').join('') + '</div></div></div>';
  h += '<div class="rTable"><div class="rr tm hd"><span>번호</span><span>이름(선택)</span><span>등급</span><span>여자</span><span>45+</span><span>신인</span><span></span></div>';
  tm.players.forEach(p => {
    const a = ' data-lp="' + p.id + '"';
    h += '<div class="rr tm' + (p.hidden ? ' hid' : '') + '" data-row="' + p.id + '">' +
      '<input type="text"' + NUMIN + ' maxlength="3" autocomplete="off" value="' + esc(p.no) + '"' + a + ' data-pf="no" aria-label="등번호">' +
      '<input type="text" class="nmIn" maxlength="10" value="' + esc(p.name) + '"' + a + ' data-pf="name" aria-label="이름" placeholder="이름">' +
      clsField(p, a) +
      '<input type="checkbox" ' + (p.f ? 'checked' : '') + a + ' data-pf="f" aria-label="여자">' +
      '<input type="checkbox" ' + (p.o ? 'checked' : '') + a + ' data-pf="o" aria-label="45세 이상">' +
      '<input type="checkbox" ' + (p.r ? 'checked' : '') + a + ' data-pf="r" aria-label="신인">' +
      (p.hidden ? '<button class="mbtn sm" data-punhide="' + p.id + '">보이기</button>' : '<button class="mbtn sm" data-pdel="' + p.id + '" style="color:var(--red)">' + (used.has(p.id) ? '숨김' : '삭제') + '</button>') + '</div><div class="rmsg soft" data-msg="' + p.id + '" hidden></div>';
  });
  if (!tm.players.length) h += '<p class="hint">선수가 없어요.</p>';
  h += '<button class="mbtn sm addP" data-m="libAddP">＋ 선수 추가</button></div>';
  h += '<p class="hint">이름·번호를 고쳐도 같은 선수로 이어져요(지난 경기·대회 통계 포함). 경기 기록에 쓰인 선수는 지우지 않고 「숨김」으로 — 새 엔트리 후보에서만 빠져요.</p>';
  h += tUsed ? '<p class="hint">이 팀은 경기에 쓰여서 지우지 않고 팀 목록에서 「숨김」으로 감출 수 있어요.</p>' : '<button class="mbtn sm" data-m="libDelTeam" style="color:var(--red);margin-top:10px">이 팀 지우기</button>';
  return h;
}
function refreshTeam() {          // 팀 명단: 겹치는 번호 표시만 새로 (커서 유지)
  const tm = LIB.team && teamById(LIB.team); if (!tm) return;
  tm.players.forEach(p => {
    const r = $('#modal [data-row="' + p.id + '"]'), m = $('#modal [data-msg="' + p.id + '"]'); if (!r || !m) return;
    const dup = !p.hidden && p.no && tm.players.some(x => x !== p && !x.hidden && x.no === p.no);
    m.hidden = !dup; m.textContent = dup ? p.no + '번이 두 명 이상이에요 — 같은 경기 엔트리에는 한 명만 넣을 수 있어요' : '';
  });
}
function teamChanged(redraw) { saveTeams(); syncGame(G); save(); render(); if (redraw) openLib('teams', true); }
function libChange(el) {
  if (el.dataset.libf) { LIB.filt = el.value; openLib('games', true); return; }
  const tm = LIB.team && teamById(LIB.team);
  if (tm && el.dataset.tmf === 'name') {
    const v = el.value.trim();
    if (!v) { el.value = tm.name; return; }
    if (TEAMS.some(x => x !== tm && x.name === v)) { toast('같은 이름의 팀이 있어요', true); el.value = tm.name; return; }
    tm.name = v; teamChanged(false); toast('팀 이름 저장'); return;
  }
  if (tm && el.dataset.lp) {
    const p = tm.players.find(x => x.id === el.dataset.lp); if (!p) return;
    const f = el.dataset.pf;
    if (f === 'no') {
      p.no = el.value.replace(/\D/g, '').slice(0, 3); el.value = p.no;
      teamChanged(false); refreshTeam(); return;
    }
    if (f === 'name') { p.name = el.value.trim(); teamChanged(false); return; }
    if (f === 'cls') { const w = commitCls(el, p); if (w) { toast(w, true); return; } }
    if (f === 'f') p.f = el.checked;
    if (f === 'r') p.r = el.checked;
    if (f === 'o') p.o = el.checked;
    teamChanged(false); return;
  }
  if (LIB.td && el.dataset.tf) LIB.td[el.dataset.tf] = el.value;
}
function libText(el) {
  if (el.dataset.newteam) LIB.newTeam = el.value;
  if (LIB.td && el.dataset.tf) LIB.td[el.dataset.tf] = el.value;
  if (el.dataset.lp && el.dataset.pf === 'no') { const v = el.value.replace(/\D/g, '').slice(0, 3); if (v !== el.value) el.value = v; }
}
function libTours() {
  if (LIB.td) {
    const t = LIB.td;
    return '<div class="libBar"><b>' + (LIB.tour === 'new' ? '새 대회' : '대회 수정') + '</b></div><div class="eGrid">' +
      '<label class="fld span3">대회명<input type="text" data-tf="name" value="' + esc(t.name) + '" maxlength="40" placeholder="예: 제17회 ○○컵 전국휠체어럭비대회"></label>' +
      '<label class="fld">짧은 이름 (화면 표시)<input type="text" data-tf="short" value="' + esc(t.short) + '" maxlength="10" placeholder="' + esc(shortTour({ name: t.name }) || '비우면 자동') + '"></label>' +
      '<label class="fld">시작<input type="date" data-tf="start" value="' + esc(t.start) + '"></label>' +
      '<label class="fld">끝<input type="date" data-tf="end" value="' + esc(t.end) + '"></label>' +
      '<label class="fld span3">장소<input type="text" data-tf="place" value="' + esc(t.place) + '" maxlength="30"></label>' +
      '<label class="fld span3">메모<textarea data-tf="memo" rows="3" maxlength="300">' + esc(t.memo) + '</textarea></label></div>' +
      '<div class="libBar"><span class="note" id="tourNote"></span><button class="mbtn" data-m="tourCancel">취소</button><button class="mbtn pri" data-m="tourSave">저장</button></div>';
  }
  const idx = loadIndex();
  let h = '<div class="gList">' + TOURS.map(t => {
    const n = idx.filter(x => x.tour === t.id).length;
    return '<div class="gItem"><div class="gi"><b>' + esc(t.name) + '</b><small>' + esc([shortTour(t), dateRange(t), t.place].filter(Boolean).join(' · ')) + ' · ' + n + '경기</small></div>' +
      '<span class="gBtns"><button class="mbtn sm" data-tedit="' + t.id + '">수정</button><button class="mbtn sm" data-tdel="' + t.id + '" style="color:var(--red)">삭제</button></span></div>';
  }).join('') + '</div>';
  if (!TOURS.length) h = '<div class="empty">대회가 없어요.</div>';
  return h + '<button class="mbtn sm pri addP" data-m="tourNew">＋ 새 대회</button><p class="hint">대회를 지워도 경기는 지우지 않고 「대회 없음」으로 옮겨요.</p>';
}
function libClick(d) {
  if (d.restart) { restartGame(d.restart === 'undo'); return true; }
  if (d.lib) { if (d.lib !== LIB.tab) { LIB.team = null; LIB.td = null; LIB.tour = null; } openLib(d.lib); return true; }
  if (d.m === 'newGame') { openEdit('new'); return true; }
  if (d.m === 'demo') { demoGame(); return true; }
  if (d.gedit) { const g = getGame(d.gedit); if (g) openEdit('edit', g); return true; }
  if (d.tmopen) { LIB.team = d.tmopen; openLib('teams'); return true; }
  if (d.tmshow) { const t = teamById(d.tmshow); if (t) { delete t.hidden; saveTeams(); } openLib('teams', true); return true; }
  if (d.tmdel) {
    const t = teamById(d.tmdel); if (!t) return true;
    const n = loadIndex().filter(x => x.ta === t.id || x.tb === t.id).length;
    confirmBox(n ? '팀을 숨길까요?' : '팀을 지울까요?', n ? '<b>' + esc(t.name) + '</b> 팀은 경기 ' + n + '개에 쓰여서 지우지 않고 <b>숨겨요</b>. 지난 기록은 그대로고, 새 경기의 팀 고르기에서만 빠져요. 「보이기」로 되돌릴 수 있어요.'
      : '<b>' + esc(t.name) + '</b> 팀과 명단(' + t.players.length + '명)을 지워요. 어느 경기에도 쓰이지 않은 팀이에요.', n ? '숨기기' : '지우기', () => {
      if (n) t.hidden = true; else TEAMS.splice(TEAMS.indexOf(t), 1);
      saveTeams(); openLib('teams'); toast((n ? '숨김: ' : '팀 삭제됨: ') + t.name);
    }, !n, () => openLib('teams'));
    return true;
  }
  if (d.tmback) { LIB.team = null; openLib('teams'); return true; }
  const tm = LIB.team && teamById(LIB.team);
  if (d.tcol && tm) { tm.color = d.tcol; teamChanged(true); return true; }
  if (d.m === 'libAddTeam') {
    const name = (LIB.newTeam || '').trim();
    if (!name) { toast('팀 이름을 넣어 주세요', true); return true; }
    if (TEAMS.some(x => x.name === name)) { toast('같은 이름의 팀이 있어요', true); return true; }
    const t = mkTeam(name, []); saveTeams(); LIB.newTeam = ''; LIB.team = t.id; openLib('teams'); toast('팀 추가: ' + name); return true;
  }
  if (d.m === 'libAddP' && tm) {
    const p = mkPlayer({ cls: 1 }); tm.players.push(p); saveTeams(); openLib('teams', true);
    const i = $('#modal [data-lp="' + p.id + '"][data-pf=no]'); if (i) { i.focus(); i.scrollIntoView({ block: 'nearest' }); }
    return true;
  }
  if (d.punhide && tm) { const p = tm.players.find(x => x.id === d.punhide); if (p) p.hidden = false; teamChanged(true); return true; }
  if (d.pdel && tm) {
    const p = tm.players.find(x => x.id === d.pdel); if (!p) return true;
    const used = usedPids().has(p.id), lbl = '#' + (p.no || '?') + (p.name ? ' ' + p.name : '');
    confirmBox(used ? '선수를 숨길까요?' : '선수를 지울까요?',
      used ? '<b>' + esc(lbl) + '</b> 선수는 경기 기록에 있어서 지우지 않고 <b>숨겨요</b>. 지난 기록·통계는 그대로고, 새 엔트리 후보에서만 빠져요. 「보이기」로 되돌릴 수 있어요.'
        : '<b>' + esc(lbl) + '</b> 선수를 ' + esc(tm.name) + ' 명단에서 지워요. 어느 경기에도 쓰이지 않은 선수예요.',
      used ? '숨기기' : '지우기', () => {
        if (used) p.hidden = true; else tm.players.splice(tm.players.indexOf(p), 1);
        saveTeams(); syncGame(G); save(); render(); openLib('teams'); toast(used ? '숨김: ' + lbl : '지움: ' + lbl);
      }, !used ? true : false, () => openLib('teams'));
    return true;
  }
  if (d.m === 'libDelTeam' && tm) {
    confirmBox('팀을 지울까요?', '<b>' + esc(tm.name) + '</b> 팀과 명단(' + tm.players.length + '명)을 지워요. 어느 경기에도 쓰이지 않은 팀이에요.', '지우기', () => {
      TEAMS.splice(TEAMS.indexOf(tm), 1); saveTeams(); LIB.team = null; openLib('teams'); toast('팀 삭제됨');
    }, true, () => openLib('teams'));
    return true;
  }
  if (d.m === 'tourNew') { LIB.tour = 'new'; LIB.td = { name: '', short: '', start: today(), end: today(), place: '', memo: '' }; openLib('tours'); return true; }
  if (d.tedit) { const t = tourById(d.tedit); if (t) { LIB.tour = t.id; LIB.td = Object.assign({ short: '', place: '', memo: '', start: '', end: '' }, JSON.parse(JSON.stringify(t))); openLib('tours'); } return true; }
  if (d.m === 'tourCancel') { LIB.tour = null; LIB.td = null; openLib('tours'); return true; }
  if (d.m === 'tourSave') {
    const t = LIB.td, note = m => { const n = $('#tourNote'); if (n) n.textContent = m; };
    t.name = (t.name || '').trim(); t.short = (t.short || '').trim(); t.place = (t.place || '').trim();
    if (!t.name) { note('대회명을 넣어 주세요'); return true; }
    if (t.start && t.end && t.end < t.start) { note('끝 날짜가 시작보다 빨라요'); return true; }
    if (LIB.tour === 'new') TOURS.push(Object.assign({ id: 'C' + uid() }, t));
    else { const o = tourById(LIB.tour); if (o) Object.assign(o, t); }
    saveTours(); LIB.tour = null; LIB.td = null; render(); openLib('tours'); toast('대회 저장됨'); return true;
  }
  if (d.tdel) {
    const t = tourById(d.tdel); if (!t) return true;
    const ids = loadIndex().filter(x => x.tour === t.id).map(x => x.id);
    confirmBox('대회를 지울까요?', '<b>' + esc(t.name) + '</b> 대회를 목록에서 지워요.' + (ids.length ? '<br>이 대회 경기 <b>' + ids.length + '개</b>는 지우지 않고 「대회 없음」으로 옮겨요.' : ''), '지우기', () => {
      ids.forEach(id => { const g = getGame(id); if (g) { g.tour = null; if (g === G) save(); else saveGameObj(g, true); } });
      TOURS.splice(TOURS.indexOf(t), 1); saveTours(); render(); openLib('tours'); toast('대회 삭제됨');
    }, true, () => openLib('tours'));
    return true;
  }
  return false;
}

/* ── 내보내기 ── */
function tableRows() {   // 정리된 표: 1줄 = 이벤트 (공격 수정·헬드볼 유지 줄은 빠짐)
  const ann = annotate(), ts = estTimes();
  const head = ['대회', '게임', '부', '날짜', '경기', '피리어드', '게임시간', '시간구분', '공격팀', '결과', '종류', '선수팀', '선수번호', '이름', '패스라인', '인바운드',
    'A코트1', 'A코트2', 'A코트3', 'A코트4', 'B코트1', 'B코트2', 'B코트3', 'B코트4', '공격번호', '토막', '공격끝'];
  const gname = G.name || (G.teams.A.name + ' vs ' + G.teams.B.name);
  const tname = G.tour && tourById(G.tour) ? tourById(G.tour).name : '';
  const rows = [head];
  let pn = 1;                                                  // 공격 번호 = 같은 공격의 줄 묶음, 토막 = 그 공격에서 몇 번째 인바운드 뒤인지
  G.events.forEach((e, i) => {
    const num = pn, end = ENDS.includes(e.res), part = e.res === 'sub' && !(e.pass && e.pass.length) ? '' : possCuts(i, e.team).length + 1;
    if (end || (G.events[i + 1] && G.events[i + 1].period !== e.period && e.period >= 1)) pn++;
    if (FIX[e.res] && !(e.res === 'held' && e.pass && e.pass.length)) return;   // 헬드볼 유지도 패스가 있으면 내보냄
    const pass = (e.pass || []).map(ix => no(e.team, ix));
    const kind = e.res === 'sub' ? '#' + no(e.pteam, e.subOut) + '→#' + no(e.pteam, e.subIn) : (e.kind || (e.res === 'tout' ? '벤치' : ''));
    rows.push([tname, G.gno || '', G.div || '', G.date, gname, pLabel(e.period), fmt(ts[i].t), ts[i].est ? '추정' : '입력', G.teams[e.team].name, RES[e.res], kind, e.res === 'tout' && e.pidx == null && !isBenchTO(e) ? '' : G.teams[e.pteam].name,
      e.pidx != null ? no(e.pteam, e.pidx) : '', e.pidx != null ? nm(e.pteam, e.pidx) : '', pass.join('>'), e.pm && pass.length ? pass[0] : '']
      .concat(ann[i].court.A.map(ix => no('A', ix)), ann[i].court.B.map(ix => no('B', ix)), [num, part, end ? 'O' : '']));
  });
  return rows;
}
function toTsv(rows) { return rows.map(r => r.map(v => String(v).replace(/[\t\n]/g, ' ')).join('\t')).join('\n'); }
function toCsv(rows) { const q = v => { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }; return rows.map(r => r.map(q).join(',')).join('\r\n'); }
function rosterOrder(t) {
  const idx = G.roster[t].map((p, i) => i).filter(i => G.roster[t][i].no !== '');
  idx.sort((a, b) => (+G.roster[t][a].no) - (+G.roster[t][b].no));
  while (idx.length < 12) idx.push(null);
  return idx.slice(0, 12);
}
function sheetRoster(t) {
  return rosterOrder(t).map(i => {
    if (i == null) return ['', '', '', ''].join('\t');
    const p = G.roster[t][i];
    return [t + '-' + p.no, p.no, p.name || '', f1(p.cls) + (p.f ? 'F' : '')].join('\t');
  }).join('\n');
}
function sheetPeriod(p) {
  const ord = { A: rosterOrder('A'), B: rosterOrder('B') };
  const ann = annotate(), ts = estTimes();
  const checks = court => ['A', 'B'].map(t => ord[t].map(i => (i != null && court[t].includes(i) ? 'TRUE' : 'FALSE')));
  const line = (court, F, mm, ss, I, J, flags) => { const [ca, cb] = checks(court); return [F, mm, ss, I, J].concat(flags, [''], ca, [''], cb).join('\t'); };
  const mmss = t => { const m = Math.floor(t / 60), s = Math.round(t % 60); return [m ? String(m) : '', String(s)]; };
  let first = G.events.findIndex(e => e.period >= p); if (first < 0) first = G.events.length;
  let end = first; while (end < G.events.length && G.events[end].period === p) end++;
  const rows = [];
  rows.push(line(walk(first, p).court, pLabel(p), String(pMax(p) / 60), '0', '', '', ['FALSE', 'FALSE', 'FALSE', 'FALSE']));
  let n = 0;
  for (let i = first; i < end; i++) {
    const e = G.events[i];
    if (!SHEET_RES.includes(e.res)) continue;
    const [m, s] = mmss(ts[i].t);
    rows.push(line(ann[i].court, '', m, s, e.pteam, e.pidx != null ? no(e.pteam, e.pidx) : '', SHEET_RES.map(r => (r === e.res ? 'TRUE' : 'FALSE'))));
    n++;
  }
  rows.push(line(walk(end, p).court, '', '', '0', '', '', ['FALSE', 'FALSE', 'FALSE', 'FALSE']));
  const over = rows.length > SHEET_ROWS;
  const blank = line({ A: [], B: [] }, '', '', '', '', '', ['FALSE', 'FALSE', 'FALSE', 'FALSE']);
  while (rows.length < SHEET_ROWS) rows.push(blank);
  return { text: rows.join('\n'), n, over, has: end > first };
}
function openExport(tab) {
  ui.modal = { type: 'export', tab: tab || (ui.modal && ui.modal.tab) || 'table' };
  const tb = ui.modal.tab;
  let body = '<div class="exTabs"><button data-extab="table" class="' + (tb === 'table' ? 'on' : '') + '">정리된 표</button>' +
    '<button data-extab="sheet" class="sub ' + (tb === 'sheet' ? 'on' : '') + '">옛 양식 시트용 (보조)</button></div>';
  if (tb === 'table') {
    const rows = tableRows();
    body += '<p class="exIntro">1줄 = 1이벤트 (득점·턴오버·실책·수비파울·교체). 「공격 수정」·「헬드볼 공격 유지」·「화살표 변경」 줄은 빠져요. <b>복사</b>하면 구글 시트·엑셀에 바로 붙여 넣을 수 있고, <b>CSV 받기</b>는 파일로 저장해요.</p>';
    body += '<div class="exBlock"><div class="exHead"><b>기록 ' + (rows.length - 1) + '줄</b><button class="mbtn sm" data-dl="1" style="margin-left:auto">CSV 받기</button><button class="mbtn sm pri" data-copy="exTbl" style="margin-left:0">복사</button></div>' +
      '<div class="tscroll exPrev"><table class="rt"><tr>' + rows[0].map(h => '<th>' + esc(h) + '</th>').join('') + '</tr>' +
      rows.slice(1, 9).map(r => '<tr>' + r.map(v => '<td>' + esc(v) + '</td>').join('') + '</tr>').join('') + '</table></div>' + (rows.length > 9 ? '<p class="hint">미리보기는 8줄까지 · 복사·CSV에는 전부 들어가요</p>' : '') +
      '<textarea readonly id="exTbl" class="hiddenTa" spellcheck="false">' + esc(toTsv(rows)) + '</textarea></div>';
  } else {
    body += '<p class="exIntro">예전 구글 시트 「게임기록」 탭 양식. 덩어리마다 <b>복사</b> → 적힌 칸에 붙여넣기. 피리어드 덩어리는 50줄이라 예전 내용도 덮어써요.</p>';
    const blk = (title, where, text, id, warn) => '<div class="exBlock"><div class="exHead"><b>' + title + '</b><span class="where">붙일 곳 <code>' + where + '</code></span>' +
      '<button class="mbtn sm pri" data-copy="' + id + '">복사</button>' + (warn ? '<span class="warn">' + warn + '</span>' : '') + '</div><textarea readonly id="' + id + '" spellcheck="false">' + esc(text) + '</textarea></div>';
    body += blk('명단 A · ' + esc(G.teams.A.name), 'A5', sheetRoster('A'), 'exRA');
    body += blk('명단 B · ' + esc(G.teams.B.name), 'A21', sheetRoster('B'), 'exRB');
    for (let p = 1; p <= MAXP; p++) {
      const r = sheetPeriod(p);
      if (p > 4 && !r.has) continue;
      const where = SHEET_START[p] ? 'F' + SHEET_START[p] : '(옛 시트에 연장 칸 없음)';
      const warn = r.over ? '⚠ 줄이 50칸을 넘어요 (' + (r.n + 2) + '줄).' : (p > 4 ? '옛 양식엔 연장 칸이 없어요. 정리된 표에는 들어 있어요.' : '');
      body += blk(pLabel(p) + ' · 결과 ' + r.n + '줄', where, r.text, 'exP' + p, warn);
    }
  }
  openModal('<div class="mHead"><b>내보내기</b><button class="xbtn" data-m="no" aria-label="닫기">×</button></div><div class="mBody">' + body + '</div>', true);
}
function copyText(id) {
  const ta = document.getElementById(id); if (!ta) return;
  const fallback = () => {
    ta.classList.remove('hiddenTa'); ta.focus(); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    toast(ok ? '복사됨' : '선택해 뒀어요 — Ctrl+C 로 복사하세요', !ok);
  };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(ta.value).then(() => toast('복사됨 — 시트에 붙여넣기 하세요'), fallback);
  else fallback();
}
function downloadCsv() {
  const lb = [G.tour && tourById(G.tour) ? shortTour(tourById(G.tour)) : '', G.gno].filter(Boolean).join('_');
  downloadRows(tableRows(), '경기기록_' + (lb ? lb + '_' : '') + G.date + '_' + G.teams.A.name + '_vs_' + G.teams.B.name);
}
function downloadRows(rows, fname) {
  try {
    const blob = new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (fname + '.csv').replace(/[\\/:*?"<>|\s]/g, '_');
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch (e) { toast('파일 받기가 안 돼요 — 복사를 쓰세요', true); }
}

/* ── 알림 ── */
let toastT = null;
function toast(msg, bad) {
  const t = $('#toast');
  t.textContent = msg; t.classList.toggle('bad', !!bad); t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), bad ? 2600 : 1800);
}
function hit(res) { const b = document.querySelector('.btn[data-res="' + res + '"]'); if (!b) return; b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 140); }

/* ── 키보드 ── */
const KEYMAP = { '+': 'score', '=': 'score', '*': 'to', '-': 'err', '/': 'dfoul', '.': 'poss', ',': 'poss', '0': 'held' };
const NUMPAD = { NumpadDecimal: '.', NumpadAdd: '+', NumpadSubtract: '-', NumpadMultiply: '*', NumpadDivide: '/', NumpadEnter: 'Enter',
  Numpad0: '0', Numpad1: '1', Numpad2: '2', Numpad3: '3', Numpad4: '4', Numpad5: '5', Numpad6: '6', Numpad7: '7', Numpad8: '8', Numpad9: '9' };
function isTextField(el) { return el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && /^(text|number|date|time|search|tel|)$/.test(el.type))); }
document.addEventListener('keydown', e => {
  if (ui.modal && ui.modal.type === 'sub') { subKey(e); return; }
  if (ui.modal && ui.modal.type === 'tout') { toutKey(e); return; }
  if (ui.modal && ui.modal.type === 'pick') { pickKey(e); return; }
  if (ui.modal && ui.modal.type === 'ev') { if (e.key === 'Escape') { e.preventDefault(); closeModal(); } else if (e.key === 'Enter' && e.target.id === 'evTime') { e.preventDefault(); ui.modal.time = e.target.value; saveEv(); } return; }
  if (ui.modal) {
    if (e.key === 'Escape') { e.preventDefault(); const f = ui.modal.type === 'confirm' && ui.modal.onNo; closeModal(); if (f) f(); return; }
    if (ui.modal.type === 'confirm') {
      if (e.key === 'Enter') { e.preventDefault(); const f = ui.modal.onYes; closeModal(); f(); }
      else if (e.key === 'Backspace' || e.key === 'Delete') e.preventDefault();
    } else rosterKey(e);
    return;
  }
  if (e.target === $('#tIn')) return;
  if (isTextField(e.target)) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (ui.tab !== 'input') return;
  appKey(e, keyOf(e));
});
function rosterKey(e) {          // 명단 표: Enter = 다음 칸(마지막이면 선수 추가 버튼), 등급 칸 ↑↓ = 0.5씩
  const el = e.target;
  if (!el || el.tagName !== 'INPUT' || el.type !== 'text' || !el.dataset.pf || e.isComposing || e.keyCode === 229) return;
  if (el.dataset.pf === 'cls' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault();
    const v = parseCls(el.value), i = CLASSES.indexOf(v == null ? 1 : v) + (e.key === 'ArrowUp' ? 1 : -1);
    if (i < 0 || i >= CLASSES.length) return;
    el.value = f1(CLASSES[i]);
    if (ui.modal.type === 'edit') editChange(el); else libChange(el);
    el.select(); return;
  }
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const box = el.closest('.rTable'), all = [...box.querySelectorAll('.rr input[type=text]')], nx = all[all.indexOf(el) + 1];
  if (nx) { nx.focus(); nx.select(); } else { const b = box.querySelector('.addP:not(:disabled)'); if (b) b.focus(); else el.blur(); }
}
document.addEventListener('click', e => { const el = e.target; if (el.classList && el.classList.contains('clsIn')) { const v = el.value; setTimeout(() => { if (el.value === v) el.select(); }, 0); } });   // 눌러도 전체 선택 → 바로 덮어쓰기
document.addEventListener('focusin', e => { const el = e.target; if (el.classList && el.classList.contains('clsIn')) { const v = el.value; setTimeout(() => { if (document.activeElement === el && el.value === v) el.select(); }, 0); } });
function keyOf(e) { return NUMPAD[e.code] || e.key; }
const NAVKEYS = { PageDown: 1, PageUp: -1, ']': 1, '[': -1 };
function appKey(e, k) {         // 입력 화면 키 하나 처리 (시간 칸에서 건너뛴 키도 여기로)
  if (k === 'Backspace' || k === 'Delete') { e.preventDefault(); if (!e.repeat) backspace(); return; }
  if (e.repeat) { if ('0123456789+=*-/.,[] '.includes(k) || k === 'Enter' || NAVKEYS[k]) e.preventDefault(); return; }
  if (!G.jump && (k === 'ArrowLeft' || k === 'ArrowRight')) { e.preventDefault(); setJump(k === 'ArrowLeft' ? leftT() : other(leftT())); return; }
  if (k === ' ') { e.preventDefault(); openSub(); return; }
  if (k.length === 1 && KEY2SLOT[k] != null) { e.preventDefault(); slotKey(KEY2SLOT[k]); return; }
  if (k === '3') { e.preventDefault(); result('tout'); return; }
  if (k.length === 1 && '678'.includes(k)) { e.preventDefault(); return; }           // 비워 둔 키
  if (k === '9') { e.preventDefault(); flipArrow(); return; }
  if (KEYMAP[k]) { e.preventDefault(); result(KEYMAP[k]); return; }
  if (NAVKEYS[k]) { e.preventDefault(); setPeriod(G.period + NAVKEYS[k]); return; }
  if (k === 'Enter') { e.preventDefault(); if (!needJump()) enterTime(); return; }
  if (k === 'Escape') { ui.touches = []; ui.sub = null; ui.sel = null; ui.peek = false; render(); }
}

/* 시간 칸 */
(function () {
  const inp = $('#tIn');
  inp.addEventListener('keydown', e => {
    if (!ui.timeMode) { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); enterTime(); } return; }
    const k = keyOf(e);
    if (k === 'Enter') {
      e.preventDefault(); if (e.repeat) return;
      if (inp.value.trim()) confirmTime(); else skipTime();     // 빈 칸 Enter = 건너뜀
      return;
    }
    if (k === 'Escape') { e.preventDefault(); skipTime(); return; }
    if (k.length === 1 && /\d/.test(k)) return;                  // 숫자 = 시간 (자리 키·헬드볼 0도 여기선 시간 숫자)
    if (k === 'Backspace' && !inp.value) { e.preventDefault(); skipTime(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (KEYMAP[k] || NAVKEYS[k] || k === ' ') { e.preventDefault(); skipTime(true); appKey(e, k); return; }   // 다른 입력 키 = 건너뛰고 그 키 처리
    if (k.length === 1) e.preventDefault();
  });
  inp.addEventListener('input', () => { const v = inp.value.replace(/\D/g, '').slice(0, 4); if (v !== inp.value) inp.value = v; });
  inp.addEventListener('focus', () => { if (!ui.timeMode) { if (ui.timeLocked || !G.jump) { inp.blur(); if (!needJump()) enterTime(); } else enterTime(); } });
  inp.addEventListener('blur', () => {
    if (!ui.timeMode) return;
    setTimeout(() => { if (!ui.timeMode || document.activeElement === inp) return; if (inp.value) { if (!confirmTime()) cancelTime(); } else cancelTime(); }, 0);
  });
})();

/* ── 클릭 ── */
document.addEventListener('click', e => {
  const b = e.target.closest('button, [data-ev], .tag');
  if (!b) return;
  if (b.tagName === 'BUTTON' && e.detail > 0 && !b.closest('#modal')) b.blur();
  const d = b.dataset;
  if (b.closest('#modal')) { modalClick(b, d); return; }
  if (d.tskip) { skipTime(); return; }
  if (d.jump) { setJump(d.jump); return; }
  if (d.plen) { setPlen(+d.plen); return; }
  if (d.swap) { swapCourt(); return; }
  if (d.restart) { restartGame(d.restart === 'undo'); return; }
  if (b.id === 'arrowInd') { flipArrow(); return; }
  if (d.res) { result(d.res); return; }
  if (d.card) { addTouch(d.card[0], +d.card.slice(1)); return; }
  if (d.bench) { if (needJump()) return; startSub(d.bench[0], +d.bench.slice(1)); return; }
  if (d.sub) { if (needJump()) return; if (ui.sub && ui.sub.t === d.sub) { ui.sub = null; render(); } else openSub(d.sub); return; }
  if (d.peek) { ui.peek = !ui.peek; render(); return; }
  if (d.kind) {
    const ev = G.events.find(x => x.id === ui.sel); if (!ev) return;
    ev.kind = ev.kind === d.kind ? '' : d.kind; ui.sel = null; save(); render(); return;
  }
  if (d.fixev) { openEv(d.fixev); return; }
  if (d.delev) {
    const ix = G.events.findIndex(x => x.id === d.delev); if (ix < 0) return;
    confirmBox('이 줄을 지울까요?', '<b>' + esc(describe(G.events[ix])) + '</b>', '지우기', () => {
      const e = G.events[ix], last = !G.events.slice(ix + 1).some(x => x.period === e.period);
      G.events.splice(ix, 1); ui.sel = null; const back = last && backPass(e); save(); render(); toast('지움' + (back ? ' · 패스는 살려 뒀어요' : ''));
    });
    return;
  }
  if (d.filt) { ui.filterAll = !ui.filterAll; renderLog(); return; }
  if (d.tab) { ui.tab = d.tab; render(); return; }
  if (d.live === 'open') { openLive(); return; }
  if (d.lvg) { ui.lvg = !ui.lvg; renderReport(); return; }
  if (d.fp) { const [k, q] = d.fp.split(':'); ui[k] = +q; renderReport(); return; }
  if (d.rmode) { ui.rmode = d.rmode; renderReport(); return; }
  if (d.rteam) { ui.rteam = d.rteam; renderReport(); return; }
  if (d.rdiv) { TV.div = d.rdiv === '*' ? '' : d.rdiv; renderReport(); return; }
  if (d.rtteam) { TV.team = d.rtteam; renderReport(); return; }
  if (d.copy) { copyText(d.copy); return; }
  if (d.tcsv) { const x = ui.tRows && ui.tRows[d.tcsv]; if (x) downloadRows(x.rows, x.fname); return; }
  if (d.ev) { if (e.target.closest('input')) return; ui.sel = ui.sel === d.ev ? null : d.ev; renderLog(); return; }
  if (b.id === 'pPrev') setPeriod(G.period - 1);
  else if (b.id === 'pNext') setPeriod(G.period + 1);
  else if (b.id === 'btnSet') openSettings();
  else if (b.id === 'btnGames') openGames();
  else if (b.id === 'btnExport') openExport('table');
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset && el.dataset.etime) {
    const ev = G.events.find(x => x.id === el.dataset.etime); if (!ev) return;
    if (!el.value.trim()) { ev.time = null; save(); render(); toast('시간 비움 → 추정'); return; }
    const r = parseTime(el.value, ev.period);
    if (r.err) { toast(r.err, true); el.value = ev.time != null ? fmt(ev.time) : ''; return; }
    ev.time = r.t; save(); render(); toast('시간 ' + fmt(r.t) + ' 저장');
    return;
  }
  if (el.id === 'passSw') { G.passMode = el.checked; ui.touches = []; save(); render(); toast(el.checked ? '패스 라인 켬' : '패스 라인 끔 (마지막 자리만)'); el.blur(); return; }
  if (el.dataset && el.dataset.rtour) { TV.tour = el.value; TV.div = ''; TV.team = null; renderReport(); return; }
  if (ui.modal && el.closest('#modal')) {
    if (ui.modal.type === 'edit') { if (el.type === 'text' && el.dataset.pf !== 'cls' && el.dataset.e !== 'time') editText(el, true); else editChange(el); return; }
    if (ui.modal.type === 'lib') { libChange(el); return; }
  }
});
document.addEventListener('input', e => {
  const el = e.target;
  if (ui.modal && el.closest && el.closest('#modal') && (el.type === 'text' || el.tagName === 'TEXTAREA')) {
    if (ui.modal.type === 'edit') editText(el);
    else if (ui.modal.type === 'lib') libText(el);
  }
  if (el.dataset && el.dataset.etime) { const v = el.value.replace(/[^\d:]/g, ''); if (v !== el.value) el.value = v; }
});
document.addEventListener('keydown', e => {
  if (e.target.dataset && e.target.dataset.etime && e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
}, true);
function modalClick(b, d) {
  if (ui.modal && ui.modal.type === 'live') { liveClick(d); return; }
  if (ui.modal && ui.modal.type === 'ev') { evClick(b, d); return; }
  if (ui.modal && ui.modal.type === 'pick') {
    if (d.pk != null) pickSlot(+d.pk); else if (d.pkk) { ui.modal.kind = ui.modal.kind === d.pkk ? '' : d.pkk; drawPick(); }
    else if (d.m === 'pkFlip') pickFlip(); else if (d.m === 'pkOk') pickSlot(pickDef()); else if (d.m === 'no') closeModal();
    return;
  }
  if (ui.modal && ui.modal.type === 'tout') { 
    if (d.tkind) { ui.modal.kind = d.tkind; drawTout(); } else if (d.tout) recTout(d.tout, null); else if (d.tp) toutPlayer(d.tp[0], +d.tp.slice(1));
    else if (d.m === 'toutBack') { ui.modal.kind = null; drawTout(); } else if (d.m === 'toutNone') recTout(cur().poss, null); else if (d.m === 'no') closeModal();
    return;
  }
  if (ui.modal && ui.modal.type === 'sub') {
    const m = ui.modal;
    if (d.m === 'no') { closeModal(); render(); return; }
    if (d.m === 'subok') { confirmSub(); return; }
    if (d.subt) { setSubTeam(d.subt); return; }
    if (d.sout != null) { m.out = +d.sout; drawSub(); return; }
    if (d.sin != null) { m.inn = +d.sin; drawSub(); return; }
    return;
  }
  if (d.m === 'no' && G.blank && APP_PAGE && ui.modal && ui.modal.type === 'edit') { goHome(); return; }   // 팀을 안 만들고 닫으면 첫 화면으로
  if (d.m === 'no') { const f = ui.modal && ui.modal.type === 'confirm' && ui.modal.onNo; closeModal(); if (f) f(); return; }
  if (d.m === 'yes') { const f = ui.modal.onYes; closeModal(); f(); return; }
  if (ui.modal && ui.modal.type === 'edit' && d.m && d.m !== 'rejump') { editClick(d); return; }
  if (ui.modal && ui.modal.type === 'lib' && libClick(d)) return;
  if (d.m === 'rejump') {
    confirmBox('팁오프을 다시 고를까요?', '고른 팀에 따라 모든 피리어드의 공격팀·화살표가 다시 계산돼요. 기록 줄은 그대로예요.', '다시 고르기', () => { G.jump = null; save(); render(); }, false);
    return;
  }
  if (d.load) { save(); closeModal(); if (loadGame(d.load)) toast('경기 불러옴'); return; }
  if (d.delg) { deleteGame(d.delg); return; }
  if (d.extab) { openExport(d.extab); return; }
  if (d.copy) { copyText(d.copy); return; }
  if (d.dl) { downloadCsv(); return; }
}
$('#modal').addEventListener('click', e => { if (e.target === $('#modal')) { const wasSub = ui.modal && ui.modal.type === 'sub'; closeModal(); if (wasSub) render(); } });
let rsT = null;
window.addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(() => { if (G && ui.tab === 'input') render(); }, 120); });
try { const mq = window.matchMedia(PHONE_Q); const f = () => { if (G) { placeCtl(); if (ui.tab === 'input') render(); } }; mq.addEventListener ? mq.addEventListener('change', f) : mq.addListener(f); } catch (x) {}

/* ── 실시간 보기 (11-27, Firebase 무료 Spark · 서버 없이 REST) ──
   기록 기기: 경기마다 「방」 하나 → 저장할 때마다 이 경기 기록을 올림. 태블릿: #view=방id 링크로 3초마다 읽어 라이브 화면만.
   한감사 조건: 이름·선수별 등급은 안 올림(번호·여자·신인만, 등급은 태블릿 기기 명단에서 붙임), 링크엔 방 id만, 익명 로그인 uid만 쓰기,
   끄기 = 서버에서 지우기 + 못 끈 방은 마지막 기록 30일 뒤 기록 기기가 앱 열 때 지움(liveSweep, 11-27 대표 결정 C — 무료 요금제라 TTL 못 씀.
   expireAt은 보안 규칙 때문에 그대로 둠), 애널리틱스 없음. 설정값은 공개돼도 되는 앱 주소 같은 것(비밀번호 아님) */
const FB = { key: 'AIzaSyBVk3OM0iz0_q9-tadHhFlBkn8kD_bJwTY', pid: 'wr-live-999eb' };
const K_FBAUTH = 'wr10.fbAuth';
const LIVE_NOTE = '이 링크는 경기 기록만 보여주며 선수 이름·연락처는 없습니다. 번호·여자·신인 표시와 경기 기록이 들어 있으니 다른 사람에게 전달하지 마세요. 기록원이 연결을 끄면 바로 지워지고, 끄지 못한 기록은 마지막 기록 30일 뒤 기록 기기에서 앱을 열 때 지워집니다. 기록 기기의 브라우저 기록을 지우면 서버 기록을 지울 수 없게 됩니다.';
const VIEW = (location.hash.match(/view=([A-Za-z0-9]{12,40})/) || [])[1] || null;
const LV = { busy: false, again: false, t: null, last: null, err: '', viewAt: null, viewUpd: null, gone: false };
const fbDoc = room => 'https://firestore.googleapis.com/v1/projects/' + FB.pid + '/databases/(default)/documents/rooms/' + room;
async function fbAuth() {
  let a = Store.get(K_FBAUTH);
  if (a && a.exp > Date.now() + 60000) return a;
  let r, j;
  if (a && a.refresh) {
    r = await fetch('https://securetoken.googleapis.com/v1/token?key=' + FB.key, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(a.refresh) });
    j = await r.json();
    if (r.ok) { a = { uid: j.user_id, id: j.id_token, refresh: j.refresh_token, exp: Date.now() + (+j.expires_in) * 1000 }; Store.set(K_FBAUTH, a); return a; }
  }
  r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + FB.key, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' });
  j = await r.json();
  if (!r.ok) throw new Error('익명 로그인 실패: ' + ((j.error && j.error.message) || r.status));
  a = { uid: j.localId, id: j.idToken, refresh: j.refreshToken, exp: Date.now() + (+j.expiresIn) * 1000 };
  Store.set(K_FBAUTH, a); return a;
}
function liveData(g) {          // 올리는 내용: 이름·등급 없음
  const ev = g.events.map(e => {
    const o = { id: e.id, period: e.period, time: e.time, res: e.res, team: e.team, pteam: e.pteam, pidx: e.pidx, kind: e.kind || '', pass: e.pass || [], pm: !!e.pm };
    if (e.held) o.held = true;
    if (e.subOut != null) { o.subOut = e.subOut; o.subIn = e.subIn; }
    if (e.by) o.by = { i: e.by.i, k: e.by.k };
    return o;
  });
  const ros = t => g.roster[t].map(p => ({ no: p.no, f: !!p.f, r: !!p.r }));
  return { v: 1, teams: { A: { name: g.teams.A.name }, B: { name: g.teams.B.name } }, roster: { A: ros('A'), B: ros('B') }, starters: g.starters, jump: g.jump,
    period: g.period, plen: g.plen, swapHalf: !!g.swapHalf, rookie: !!g.rookie, gno: g.gno || '', div: g.div || '', date: g.date, events: ev };
}
function livePush() { if (LOCKED) return;           // save() 뒤에 부름 — 1.2초 모아서 한 번
  if (VIEW || !G || !G.live || !G.live.on) return;
  clearTimeout(LV.t); LV.t = setTimeout(liveSend, 1200);
}
async function liveSend() {
  if (!G || !G.live || !G.live.on) return;
  if (LV.busy) { LV.again = true; return; }
  LV.busy = true; const g = G;
  try {
    const a = await fbAuth();
    const body = { fields: { owner: { stringValue: a.uid }, expireAt: { timestampValue: new Date(Date.now() + 30 * 864e5).toISOString() },
      updated: { integerValue: String(Date.now()) }, v: { integerValue: '1' }, game: { stringValue: JSON.stringify(liveData(g)) } } };
    const r = await fetch(fbDoc(g.live.room), { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + a.id }, body: JSON.stringify(body) });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error((j.error && j.error.status) || ('HTTP ' + r.status)); }
    LV.last = Date.now();
    if (LV.err) { LV.err = ''; toast('실시간 전송 다시 됨'); }
  } catch (x) {
    if (!LV.err) toast('실시간 전송 안 됨 — 기록은 이 기기에 저장돼요 (' + x.message + ')', true);
    LV.err = x.message;
  } finally {
    LV.busy = false;
    if (LV.again) { LV.again = false; livePush(); }
    if (ui.modal && ui.modal.type === 'live') openLive();
    else if (ui.tab === 'report') renderReport();
  }
}
const SITE_URL = 'https://phins1dr.github.io/seoul-wr/stats/';
function liveLink() { return (/\/(app|video)\.html$/.test(location.pathname) ? location.origin + location.pathname.replace(/[^/]*$/, '') : SITE_URL) + '#view=' + G.live.room; }
function newRoom() { const a = new Uint8Array(15); crypto.getRandomValues(a); return Array.from(a, b => 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 56]).join(''); }
function openLive() {
  ui.modal = { type: 'live' };
  const on = G.live && G.live.on;
  let b;
  if (!on) {
    b = '<p>이 경기 리포트를 폰이나 태블릿에서 <b>보기 전용</b>으로 열 수 있게 해요. 경기 중이면 실시간으로 바뀌어요. 기록은 지금처럼 이 기기에 저장되고, 서버엔 팀 이름·날짜·등번호·여자/신인 표시·경기 기록만 올라가요 (선수 이름·등급 안 올림).</p>' +
      '<p class="hint">켜면 링크가 생겨요. 링크를 열면 5초마다 새로 고쳐져요. 등급은 보는 기기에 같은 팀 명단이 있을 때만 보여요. 다 봤으면 꺼 주세요, 끄면 링크가 안 열려요. 못 끈 방은 마지막 기록 30일 뒤 이 기기에서 앱을 열 때 지워져요. 이 브라우저 기록을 지우면 서버 기록을 지울 수 없게 돼요.</p>' +
      (G.live && G.live.room ? '<p class="rline" style="color:var(--red)">지난번 끌 때 서버 기록을 못 지웠어요. 아래 「서버 기록 다시 지우기」를 눌러 주세요.</p>' : '');
  } else {
    const st = LV.err ? '<span style="color:var(--red)">전송 안 됨: ' + esc(LV.err) + '</span>' : LV.last ? '마지막 전송 ' + new Date(LV.last).toLocaleTimeString() : '전송 대기';
    b = '<label class="fld">리포트 링크 <input readonly value="' + esc(liveLink()) + '" onclick="this.select()"></label>' +
      '<p class="hint">' + esc(LIVE_NOTE) + '</p><p class="rline">' + st + '</p>';
  }
  openModal('<div class="mHead"><b>리포트 공유</b><button class="xbtn" data-m="no" aria-label="닫기">×</button></div><div class="mBody">' + b + '</div>' +
    '<div class="mFoot">' + (on ? '<button class="mbtn" data-live="off" style="color:var(--red)">끄고 서버에서 지우기</button><button class="mbtn" data-live="send">지금 보내기</button><button class="mbtn pri" data-copy="' + esc(liveLink() + '\n' + LIVE_NOTE) + '">링크·안내문 복사</button>'
      : (G.live && G.live.room ? '<button class="mbtn" data-live="off" style="color:var(--red)">서버 기록 다시 지우기</button>' : '<button class="mbtn" data-m="no">닫기</button>') + '<button class="mbtn pri" data-live="on">켜기</button>') + '</div>');
}
function liveClick(d) {
  if (d.m === 'no') { closeModal(); renderReport(); return; }
  if (d.copy) { copyText(d.copy); return; }
  if (d.live === 'on') { G.live = { room: newRoom(), on: true }; save(); liveSend(); openLive(); return; }
  if (d.live === 'send') { liveSend(); return; }
  if (d.live === 'off') {
    const room = G.live.room;
    confirmBox('리포트 공유를 끌까요?', '링크가 더 이상 안 열리고, 서버에 올린 이 경기 기록을 지워요. 이 기기 기록은 그대로예요.', '끄고 지우기', async () => {
      G.live.on = false; clearTimeout(LV.t); save();   // 전송은 바로 멈춤. 방 id는 지우기 성공 뒤에 버림 (실패하면 다시 지울 수 있게)
      let r = null;
      try { const a = await fbAuth(); r = await fetch(fbDoc(room), { method: 'DELETE', headers: { Authorization: 'Bearer ' + a.id } }); } catch (x) { /* 연결 안 됨 */ }
      if (r && (r.ok || r.status === 404)) { G.live = null; save(); toast('실시간 보기 끔 · 서버 기록 지움'); }
      else if (r && r.status === 403) { G.live = null; save(); toast('껐어요 (이 기기가 방 주인이 아니라 서버 기록은 못 지움)', true); }
      else toast('껐어요 · 서버 지우기 실패 — 「리포트 공유」에서 다시 지우기', true);
      renderReport();
    });
  }
}
/* 못 끈 방 정리: 앱 열 때 마지막 기록(updated) 30일 지난 경기의 방을 서버에서 지움. 연결 안 되면 다음에 다시 */
const LIVE_DAYS = 30;
function liveExpired() {         // 시작할 때 save()가 updated를 바꾸기 전에 부름 → 대상 경기는 전송부터 멈춤
  // 대상 = 30일 지난 방 + 전에 끄다가 못 지운 방(on false인데 room 남음 — 다음에 열 때 다시 시도)
  const ids = allGames().filter(g => g.live && g.live.room && (!g.live.on || Date.now() - (g.updated || g.created || 0) > LIVE_DAYS * 864e5)).map(g => g.id);
  ids.forEach(id => { const g = getGame(id); if (g.live.on) { g.live.on = false; saveGameObj(g, true); } });
  return ids;
}
/* 지운 경기의 방: 「서버 지울 목록」에 남겨 두고 성공(또는 404·403)할 때까지 앱 열 때마다 다시 */
const K_LIVEDEL = 'wr10.liveDel';
function liveQueue(room) { const q = Store.get(K_LIVEDEL) || []; if (!q.includes(room)) { q.push(room); Store.set(K_LIVEDEL, q); } }
async function liveDrain() {
  const q = Store.get(K_LIVEDEL) || [];
  if (!q.length) return;
  for (let i = 0; LV.busy && i < 100; i++) await new Promise(r => setTimeout(r, 100));   // 날아가던 전송이 지운 뒤 방을 다시 만들지 않게
  let a; try { a = await fbAuth(); } catch (x) { return; }
  for (const room of q) {
    let r = null;
    try { r = await fetch(fbDoc(room), { method: 'DELETE', headers: { Authorization: 'Bearer ' + a.id } }); } catch (x) { continue; }
    if (r.ok || r.status === 404 || r.status === 403) Store.set(K_LIVEDEL, (Store.get(K_LIVEDEL) || []).filter(x => x !== room));
  }
}
async function liveSweep(ids) {
  await liveDrain();
  const old = ids.map(getGame).filter(g => g && g.live && g.live.room);
  if (!old.length) return 0;
  let a; try { a = await fbAuth(); } catch (x) { return 0; }
  let n = 0;
  for (const g of old) {
    let r = null;
    try { r = await fetch(fbDoc(g.live.room), { method: 'DELETE', headers: { Authorization: 'Bearer ' + a.id } }); } catch (x) { continue; }
    if (r.ok || r.status === 404 || r.status === 403) {        // 403 = 이 기기가 주인 아님 → 더 할 수 있는 게 없어 방 id 버림
      if (g === G) clearTimeout(LV.t);
      g.live = null; saveGameObj(g, true); if (r.status !== 403) n++;
    }
  }
  if (n) { toast('30일 지난 실시간 보기 ' + n + '개를 서버에서 지웠어요'); if (ui.tab === 'report' && !ui.modal) renderReport(); }
  return n;
}
/* 태블릿(보기 전용): 5초마다 읽기 → 라이브 화면. 이 기기엔 저장 안 함 */
function viewGame(d) {
  const g = newGame();
  const local = name => TEAMS.find(t => t.name === name);
  ['A', 'B'].forEach(t => {
    const tm = local(d.teams[t].name);
    g.teams[t] = { id: null, name: d.teams[t].name };
    g.roster[t] = d.roster[t].map(p => { const ms = tm ? tm.players.filter(x => !x.hidden && x.no === p.no) : [], m = ms.length === 1 ? ms[0] : null; return { pid: m ? m.id : null, no: p.no, name: '', cls: m ? m.cls : null, f: p.f, o: !!(m && m.o), r: p.r }; });
  });
  Object.assign(g, { id: 'LIVE-' + VIEW, starters: d.starters, jump: d.jump, period: d.period, plen: d.plen, swapHalf: d.swapHalf, rookie: d.rookie, gno: d.gno, div: d.div, date: d.date, events: d.events, passMode: true });
  return g;
}
async function viewPoll() {
  try {
    const a = await fbAuth();
    const r = await fetch(fbDoc(VIEW), { headers: { Authorization: 'Bearer ' + a.id } });
    if (r.status === 404) { LV.gone = true; LV.err = ''; }
    else if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error((j.error && j.error.status) || ('HTTP ' + r.status)); }
    else {
      const j = await r.json(); const upd = j.fields.updated.integerValue;
      LV.gone = false; LV.err = ''; LV.viewAt = Date.now();
      if (upd !== LV.viewUpd) { LV.viewUpd = upd; G = viewGame(JSON.parse(j.fields.game.stringValue)); }
    }
  } catch (x) { LV.err = x.message; }
  if (!ui.modal) render();
  setTimeout(viewPoll, document.hidden ? 30000 : 5000);   // 5초마다 (화면 꺼짐·다른 앱이면 30초) — 무료 읽기 한도 아끼기
}
function viewBadge() {
  if (!VIEW) return '<button class="lvlink' + (G.live && G.live.on ? (LV.err ? ' bad' : ' on') : '') + '" data-live="open">리포트 공유' + (G.live && G.live.on ? ' 중' : '') + '</button>';
  const s = LV.gone ? '방이 닫혔어요 (기록원이 껐거나 30일 지남)' : LV.err ? '연결 안 됨 · ' + LV.err : LV.viewAt ? '보기 전용 · ' + new Date(LV.viewAt).toLocaleTimeString() + ' 확인' : '불러오는 중…';
  return '<span class="lvview' + (LV.gone || LV.err ? ' bad' : '') + '">' + esc(s) + '</span>';
}
if (VIEW) document.addEventListener('keydown', e => { if (!ui.modal) e.stopImmediatePropagation(); }, true);

/* ── 시작 ── */
(function start() {
  resetUi();
  loadDb();
  loadIndex().forEach(x => getGame(x.id));          // 옛 형식 경기 → v3 (팀 목록에 자동 연결, 대회 없음)
  if (CLASSIC) ensureTeams();
  Store.set(K_VER, DATA_V);
  if (VIEW) {                                       // 태블릿 보기 전용 링크
    document.body.classList.add('viewer');
    G = viewGame({ teams: { A: { name: '…' }, B: { name: '…' } }, roster: { A: [], B: [] }, starters: { A: [], B: [] }, jump: 'A', period: 1, plen: 8, events: [] });
    ui.tab = 'report'; ui.rmode = 'live'; render(); viewPoll(); return;
  }
  const last = Store.get(K_LAST);
  const expired = liveExpired();
  const ask = new URLSearchParams(location.search);
  G = (ask.get('g') && getGame(ask.get('g'))) || (last && getGame(last)) || firstGame();
  if (APP_PAGE && G.blank && !ask.has('new') && !ask.has('demo')) { location.replace('./'); return; }
  if (APP_PAGE && G.vid && (!ask.size || ask.has('g'))) { location.replace(VIDEO_PAGE + encodeURIComponent(G.vid.job)); return; }
  save(); render();
  if (APP_PAGE && ask.has('demo')) { demoGame(); ui.tab = 'report'; ui.rmode = 'post'; render(); }
  else if (APP_PAGE && ask.has('new')) openEdit('new');
  if (APP_PAGE && ask.size && !CLASSIC) history.replaceState(null, '', G.blank ? 'app.html?new' : 'app.html');
  liveSweep(expired).catch(() => {});
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* 오프라인 기능만 빠짐 */ });
  }
})();

window.WR10 = { get game() { return G; }, get teams() { return TEAMS; }, get tours() { return TOURS; }, getGame, allGames, tourCalc, withGame, playerData, teamCounts, lineupStats, gameLabel, annotate, estTimes, scores, grade, walk, cur, stats, tableRows, sheetPeriod, sheetRoster, KINDS, RES };
