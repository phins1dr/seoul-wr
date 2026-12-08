/* 작전보드 오프라인 캐시 (v15). 페이지는 인터넷 먼저(새 버전 받기) → 안 되면 저장본. */
const C='board-v15';
const CORE=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png','apple-touch-icon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('board-')&&k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;if(/firestore\.googleapis|identitytoolkit|securetoken/.test(r.url))return;  /* 로그인·선수 작전 데이터는 캐시 안 함 */
  if(r.mode==='navigate'){const k=/\/guide\//.test(r.url)?r.url:'index.html';  /* 사용법 페이지는 따로 저장 (작전보드 저장본 덮어쓰지 않게) */
  e.respondWith(fetch(r,{cache:'no-store'}).then(res=>{const cp=res.clone();caches.open(C).then(c=>c.put(k,cp));return res;}).catch(()=>caches.match(k)));return;}
  e.respondWith(caches.match(r).then(hit=>hit||fetch(r).then(res=>{if(res.ok||res.type==='opaque'){const cp=res.clone();caches.open(C).then(c=>c.put(r,cp));}return res;})));});
