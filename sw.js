// Przechowuje pliki aplikacji w telefonie. Przy każdej zmianie plików podnieś numer wersji.
const C='zanikowe-e4-v3';
const FILES=['./','index.html','app.js','telefon.js','zip.js','pdf-lib.js','pdf.js','pdf.worker.js','manifest.json','icon-192.png','icon-512.png','f400.woff2','f500.woff2','f700.woff2','f400-ext.woff2','f500-ext.woff2','f700-ext.woff2'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('zanikowe-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method==='GET'&&new URL(e.request.url).origin===location.origin)e.respondWith(caches.open(C).then(c=>c.match(e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request)))});
