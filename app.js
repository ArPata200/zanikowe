// Zdjęcia robót zanikowych, etap 4: struktura, rzuty PDF, punkty, zdjęcia, kosz, eksport, kopia zapasowa i wersja Android.
// Ten sam kod działa w Chrome i w aplikacji Android (phone=true, różnice w telefon.js). Dane leżą w IndexedDB, a w aplikacji Android także w folderze Pobrane/Zanikowe. Punkty zapisane są jako ułamek szerokości i wysokości arkusza.
import{zipWriter,readZip}from'./zip.js';
import{phone,saveFile,share,keepOn,openCamera,shotReady,shotFile,shotDone}from'./telefon.js';
const VER='etap 4, wersja 2';
const $=q=>document.querySelector(q),E=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const uid=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const n3=n=>String(n).padStart(3,'0'),clean=s=>s.trim().replace(/[\\/:*?"<>|]+/g,'-').replace(/\s+/g,' ').slice(0,60);
const when=t=>new Date(t).toLocaleString('pl-PL',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});

/* ---------- baza ---------- */
let db;
const open=()=>new Promise((ok,no)=>{const r=indexedDB.open('zanikowe',3);
  r.onupgradeneeded=()=>{const d=r.result,has=d.objectStoreNames;if(!has.contains('projects'))d.createObjectStore('projects',{keyPath:'id'});
    for(const s of['slots','files','points','cache','photos','shots'])if(!has.contains(s))d.createObjectStore(s,{keyPath:'id'}).createIndex('pid','pid')};
  r.onsuccess=()=>{db=r.result;db.onversionchange=()=>db.close();ok()};r.onerror=()=>no(r.error)});
// Jedna transakcja na całą zmianę: albo zapisze się wszystko, albo nic.
const tx=(stores,fn,strict,quiet)=>new Promise((ok,no)=>{const t=db.transaction(stores,'readwrite',strict?{durability:'strict'}:{});let out;
  t.oncomplete=()=>{ok(out);if(!quiet&&stores.some(s=>s!=='cache'&&s!=='files'&&s!=='shots'))touch()};t.onerror=t.onabort=()=>no(t.error||new Error('zapis przerwany'));
  out=fn(...stores.map(s=>t.objectStore(s)))});
const get=(s,f)=>new Promise((ok,no)=>{const r=f(db.transaction(s).objectStore(s));r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
async function safe(fn){try{await fn();return true}catch(e){console.error(e);
  toast(e?.name==='QuotaExceededError'?'Brak miejsca w pamięci telefonu. Zmiana nie została zapisana.':'Nie udało się zapisać zmiany: '+(e?.message||e));return false}}

/* ---------- stan ---------- */
let P=null,projects=[],slots={},pts=[],phs=[]; // slots[id]={id,pid,seq,pdf}; pts: punkty (seq = ostatni numer zdjęcia, del = w koszu); phs: opisy zdjęć, oryginały leżą w 'shots'
let U={pid:null,b:null,k:0,i:null,tab:'str',x:{lay:0,cap:true,pdf:true,b:'',k:'',i:''}};
const keepU=()=>{try{localStorage.setItem('zanikowe-ui',JSON.stringify(U))}catch{}};
const sid=(b=U.b,k=U.k,i=U.i)=>[P.id,b,k,i].join('|');
const lab=k=>k>0?'+'+k:String(k); // parter to 0
const floors=b=>Array.from({length:b.up+b.dn},(_,i)=>b.up-1-i);
const bld=()=>P.buildings.find(b=>b.id===U.b),ins=()=>P.inst.find(i=>i.id===U.i);
const at=s=>pts.filter(p=>p.slot===s&&!p.del),shotsOf=p=>phs.filter(f=>f.point===p.id&&!f.del).sort((a,b)=>a.no-b.no);
function fixU(){if(!bld())U.b=P.buildings[0].id;if(!ins())U.i=P.inst[0].id;if(!floors(bld()).includes(U.k))U.k=0;keepU()}
async function load(id){P=projects.find(p=>p.id===id)||null;slots={};pts=[];phs=[];dropUrls();if(!P)return;
  for(const s of await get('slots',o=>o.index('pid').getAll(id)))slots[s.id]=s;
  pts=await get('points',o=>o.index('pid').getAll(id));phs=await get('photos',o=>o.index('pid').getAll(id));U.pid=id;fixU();touch()}
const saveP=()=>safe(()=>tx(['projects'],o=>{o.put(P)}));

/* ---------- komunikaty ---------- */
let tm,undo;
function toast(t,fn,btn='Cofnij'){undo=fn;clearTimeout(tm);const e=$('#toast');e.innerHTML=`<span>${E(t)}</span>${fn?`<button class="b y" data-a="undo">${E(btn)}</button>`:''}`;e.hidden=false;tm=setTimeout(()=>e.hidden=true,btn!=='Cofnij'?60000:fn?7000:4500)}
function ask({title,text='',value,ok='OK',danger,options,single}){return new Promise(res=>{const d=$('#dlg');
  d.innerHTML=`<h2>${E(title)}</h2>${text?`<p>${E(text)}</p>`:''}${value!==undefined?`<input type="text" id="ask" maxlength="60" autocomplete="off" aria-label="${E(title)}" value="${E(value)}">`:''}${options?`<select id="ask" aria-label="${E(title)}">${options.map((o,i)=>`<option value="${i}">${E(o)}</option>`).join('')}</select>`:''}<div class="two" style="margin-top:14px">${single?'':'<button class="b" id="no">Anuluj</button>'}<button class="b ${danger?'r':'y'}" id="yes">${E(ok)}</button></div>`;
  let out=null;const done=v=>{out=v;d.close()},val=()=>$('#ask')?$('#ask').value:true;
  if(!single)$('#no').onclick=()=>done(null);$('#yes').onclick=()=>done(val());
  d.onkeydown=e=>{if(e.key==='Enter'&&e.target.id==='ask'){e.preventDefault();done(val())}};
  d.onclose=()=>res(out);d.showModal();$('#ask')?.focus();if(value)$('#ask').select()})}
async function askName(title,old,taken,ok='Zapisz'){const v=await ask({title,value:old,ok});if(v===null)return null;const n=clean(v);
  if(!n){toast('Nazwa nie może być pusta.');return null}
  if(n!==old&&taken.some(t=>t.toLowerCase()===n.toLowerCase())){toast(`Nazwa „${n}” już istnieje.`);return null}return n}

/* ---------- usuwanie większych części ---------- */
const pl=(n,a,b,c)=>n+' '+(n===1?a:n%10>1&&n%10<5&&!(n%100>11&&n%100<15)?b:c);
const plPts=n=>pl(n,'punkt','punkty','punktów'),plB=n=>pl(n,'budynek','budynki','budynków'),plZ=n=>pl(n,'zdjęcie','zdjęcia','zdjęć');
const ALL=['projects','slots','files','points','cache','photos','shots'];
function content(test){const ok=x=>test(x.split('|')),s=Object.values(slots).filter(x=>ok(x.id));return{ids:s.map(x=>x.id),pdf:s.filter(x=>x.pdf).length,p:pts.filter(p=>ok(p.slot)),f:phs.filter(f=>ok(f.slot))}}
function purge(c,[,s,f,p,k,ph,sh]){for(const i of c.ids){s.delete(i);f.delete(i);k.delete(i)}for(const x of c.p)p.delete(x.id);for(const x of c.f){ph.delete(x.id);sh.delete(x.id)}}
const whatGone=c=>`Znikną też podpięte rzuty (${c.pdf}), ${plPts(c.p.length)} i ${plZ(c.f.length)}, razem z koszem. Tego nie da się cofnąć.${stays()}`;
async function wipe(c,change){const before=structuredClone(P);change();
  const ok=await safe(()=>tx(ALL,(...o)=>{o[0].put(P);purge(c,o)}));
  if(!ok){Object.assign(P,before);return}for(const i of c.ids)delete slots[i];pts=pts.filter(x=>!c.p.includes(x));phs=phs.filter(x=>!c.f.includes(x));fixU();draw()}
async function removePart(what,test,change){const c=content(test);
  if((c.pdf||c.p.length)&&!await ask({title:`Usunąć: ${what}?`,text:whatGone(c),ok:'Usuń',danger:true}))return;
  await wipe(c,change)}

/* ---------- PDF ---------- */
let lib;
const pdfjs=()=>lib??=import('./pdf.js').then(m=>{m.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.js',import.meta.url).href;return m}).catch(e=>{lib=null;throw e});
async function openPdf(buf){const m=await pdfjs();return m.getDocument({data:new Uint8Array(buf),isEvalSupported:false}).promise}
let forSlot=null;
const pick=s=>{forSlot=s;const f=$('#file');f.value='';f.click()};
$('#file').onchange=async e=>{const f=e.target.files[0],s=forSlot;if(!f||!s)return;toast('Wczytuję plik…');let doc;
  try{const buf=await f.arrayBuffer(),copy=buf.slice(0);
    try{doc=await openPdf(buf)}catch(x){console.error(x);toast(x?.name==='PasswordException'?'Ten PDF jest chroniony hasłem. Podepnij wersję bez hasła.':x?.name==='InvalidPDFException'?'To nie jest prawidłowy plik PDF.':'Nie udało się otworzyć PDF: '+(x?.message||x));return}
    let page=1;if(doc.numPages>1){const v=await ask({title:'Która strona to ten rzut?',text:`Plik „${f.name}” ma ${doc.numPages} stron.`,options:Array.from({length:doc.numPages},(_,i)=>'Strona '+(i+1)),ok:'Podepnij'});if(v===null){$('#toast').hidden=true;return}page=+v+1}
    const old=slots[s],has=at(s).length;
    if(has&&!await ask({title:'Podmienić rzut?',text:`Na tym rzucie jest ${plPts(has)}. Zostaną w tych samych miejscach arkusza, więc nowy PDF musi mieć taki sam układ.`,ok:'Podmień'})){$('#toast').hidden=true;return}
    const rec={id:s,pid:P.id,seq:old?.seq||0,pdf:{name:f.name,size:f.size,page,pages:doc.numPages,added:Date.now()}};
    if(!await safe(()=>tx(['slots','files','cache'],(a,b,c)=>{c.delete(s);a.put(rec);b.put({id:s,pid:P.id,data:new Blob([copy],{type:'application/pdf'})})})))return;
    slots[s]=rec;navigator.storage?.persist?.().catch(()=>{});
    const[,b,k,i]=s.split('|');U.b=b;U.k=+k;U.i=i;U.tab='plan';V.slot=null;keepU();draw();toast('Rzut podpięty.')
  }catch(x){console.error(x);toast('Nie udało się odczytać pliku: '+(x?.message||x))}finally{doc?.loadingTask.destroy()}};

/* ---------- rzut: rysowanie ---------- */
// Jeden ekran (#scr), na którym każda klatka powstaje w całości z gotowych obrazów: cały arkusz w kilku wielkościach (V.lv)
// i ostry wycinek (V.det). Nic nie jest podmieniane w trakcie gestu, więc obraz nie miga.
const V={slot:null,x:0,y:0,s:1,w:0,h:0,W:0,H:0,doc:null,page:null,bb:null,tok:0,busy:false,lv:[],det:null,old:null,ft:0,job:null,held:[],baseS:0,ms:0,dms:0};
let cur=null,moving=null,raf=0,idle=0;
const DPR=()=>Math.min(devicePixelRatio||1,2.5),FADE=160;
const sleepers=()=>{const h=V.held;V.held=[];h.forEach(f=>f())};
const hold=t=>{t.onContinue=c=>V.busy?V.held.push(c):c()};
function closePlan(){V.tok++;clearTimeout(idle);V.job?.task.cancel();V.job=null;V.det=V.old=null;V.lv=[];V.held=[];V.busy=false;V.doc?.loadingTask.destroy();V.doc=V.page=V.bb=null;V.w=0;V.slot=null;V.baseS=0}
function levels(c){const o=[{c,s:V.baseS}];for(let i=0;i<2;i++){const a=o.at(-1),d=document.createElement('canvas');d.width=a.c.width>>1;d.height=a.c.height>>1;const x=d.getContext('2d',{willReadFrequently:true});x.imageSmoothingQuality='high';x.drawImage(a.c,0,0,d.width,d.height);o.push({c:d,s:a.s/2})}return o}
const paint=()=>{raf||=requestAnimationFrame(()=>{raf=0;paintNow()})};
function paintNow(){const e=$('#scr');if(!e||!V.w)return;const k=e.width/V.W,g=e.getContext('2d'),S=V.s*k;
  g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.clearRect(0,0,e.width,e.height);
  const X=V.x*k,Y=V.y*k,W=V.w*S,H=V.h*S;g.fillStyle='#fff';g.fillRect(X,Y,W,H);
  const L=V.lv.findLast(l=>l.s>=S*.95)||V.lv[0];if(L)put(g,L.c,X,Y,W,H,1);
  const n=Math.min(1,(performance.now()-V.ft)/FADE),lay=(d,a)=>{if(!d)return;const q=d.s/S,al=a*Math.min(1,Math.max(0,(2.2-q)/.6));if(al<=0)return;
    const z=Math.abs(q-1)<.002,x=X+d.x*S,y=Y+d.y*S;put(g,d.c,z?Math.round(x):x,z?Math.round(y):y,z?d.c.width:d.w*S,z?d.c.height:d.h*S,al)};
  lay(V.old,V.det?1:1-n);lay(V.det,n);if(n<1&&(V.det||V.old))paint();else V.old=null;
  for(const e of document.querySelectorAll('.pt'))e.style.transform=`translate(${V.x+e.dataset.x*V.w*V.s}px,${V.y+e.dataset.y*V.h*V.s}px)`}
// Rysuje tylko widoczną część obrazu, żeby duże powiększenia nie obciążały telefonu.
function put(g,c,x,y,w,h,a){const cw=g.canvas.width,ch=g.canvas.height,x0=Math.max(0,x),y0=Math.max(0,y),x1=Math.min(cw,x+w),y1=Math.min(ch,y+h);if(x1<=x0||y1<=y0)return;
  g.globalAlpha=a;if(w===c.width&&h===c.height)g.drawImage(c,x,y);else g.drawImage(c,(x0-x)*c.width/w,(y0-y)*c.height/h,(x1-x0)*c.width/w,(y1-y0)*c.height/h,x0,y0,x1-x0,y1-y0)}
function clamp(){const m=60;V.x=Math.min(V.W-m,Math.max(m-V.w*V.s,V.x));V.y=Math.min(V.H-m,Math.max(m-V.h*V.s,V.y))}
const fitS=()=>Math.min(V.W/V.w,V.H/V.h);
function fit(){V.s=fitS()*.97;V.x=(V.W-V.w*V.s)/2;V.y=(V.H-V.h*V.s)/2;paint();settle()}
function zoom(f,cx,cy){const s=Math.min(12,Math.max(fitS()*.7,V.s*f)),q=s/V.s;V.x=cx-(cx-V.x)*q;V.y=cy-(cy-V.y)*q;V.s=s;clamp();paint()}
function settle(){clearTimeout(idle);idle=setTimeout(sharpen,140)}
const seen=()=>({x0:Math.max(0,-V.x/V.s),y0:Math.max(0,-V.y/V.s),x1:Math.min(V.w,(V.W-V.x)/V.s),y1:Math.min(V.h,(V.H-V.y)/V.s)});
const covers=(d,r)=>d&&Math.abs(d.s/(V.s*DPR())-1)<.02&&d.x<=r.x0+.01&&d.y<=r.y0+.01&&d.x+d.w>=r.x1-.01&&d.y+d.h>=r.y1-.01;
async function sharpen(){if(!V.page||!V.baseS||V.busy)return;const r=seen(),S=V.s*DPR();if(r.x1<=r.x0||r.y1<=r.y0)return;
  if(S<=V.baseS*1.05){V.job?.task.cancel();V.job=null;if(V.det){V.old=V.det;V.det=null;V.ft=performance.now();paint()}return}
  if(covers(V.det,r)||covers(V.job,r))return;
  V.job?.task.cancel();V.held=[];
  const mx=(r.x1-r.x0)*.2,my=(r.y1-r.y0)*.2,x=Math.max(0,r.x0-mx),y=Math.max(0,r.y0-my),w=Math.min(V.w,r.x1+mx)-x,h=Math.min(V.h,r.y1+my)-y;
  const c=document.createElement('canvas');c.width=Math.ceil(w*S);c.height=Math.ceil(h*S);
  const bb=V.bb,m=1/256,a=x/V.w-m,b=y/V.h-m,a2=(x+w)/V.w+m,b2=(y+h)/V.h+m,t0=performance.now();
  const task=V.page.render({canvas:c,viewport:V.page.getViewport({scale:S,offsetX:-x*S,offsetY:-y*S}),background:'#fff',
    ...(bb?{operationsFilter:i=>!bb.isEmpty(i)&&bb.minX(i)<=a2&&bb.maxX(i)>=a&&bb.minY(i)<=b2&&bb.maxY(i)>=b}:{})});
  hold(task);const job=V.job={task,c,x,y,w,h,s:S};
  try{await task.promise}catch(e){if(e?.name!=='RenderingCancelledException')console.error(e);if(V.job===job)V.job=null;return}
  if(V.job!==job)return;V.job=null;V.dms=performance.now()-t0;V.old=V.det;V.det=job;V.ft=performance.now();paint()}
// Zapamiętany obraz rzutu i położenie jego elementów (po 4 bajty: minX, minY, maxX, maxY; pusty element ma min > max).
const packBB=bb=>{const n=bb.length,a=new Uint8Array(n*4);for(let i=0;i<n;i++)a.set(bb.isEmpty(i)?[255,255,0,0]:[bb.minX(i)*256,bb.minY(i)*256,bb.maxX(i)*256-1,bb.maxY(i)*256-1],i*4);return a};
const readBB=a=>({length:a.length/4,isEmpty:i=>a[i*4]>a[i*4+2],minX:i=>a[i*4]/256,minY:i=>a[i*4+1]/256,maxX:i=>(a[i*4+2]+1)/256,maxY:i=>(a[i*4+3]+1)/256});
async function openPlan(){const s=sid(),tok=(closePlan(),V.tok),info=t=>{const e=$('#info');if(e){e.hidden=!t;e.textContent=t||''}},off=()=>tok!==V.tok;
  V.slot=s;info('Wczytuję rzut…');const t0=performance.now(),pid=P.id;let shown=false,tick;
  const save=(img,w,h,lib,bb)=>{if(img&&!off()&&slots[s]?.pdf)tx(['cache'],o=>{o.put({id:s,pid,w,h,img,bb,lib})}).catch(e=>console.warn('pamięć rzutu',e))};
  try{const m=await pdfjs();let k=await get('cache',o=>o.get(s)).catch(()=>null);if(off())return;if(k&&k.lib!==m.version)k=null;
    const f=await get('files',o=>o.get(s));if(off())return;if(!f)throw new Error('brak pliku w pamięci przeglądarki');
    if(k)try{const im=await createImageBitmap(k.img);if(off())return;const c=document.createElement('canvas');V.w=k.w;V.h=k.h;size();c.width=im.width;c.height=im.height;c.getContext('2d',{willReadFrequently:true}).drawImage(im,0,0);im.close();
      V.baseS=c.width/V.w;V.lv=levels(c);fit();dots();shown=true;V.ms=performance.now()-t0;info('Doczytuję szczegóły…')}catch(e){console.warn(e);k=null}
    const doc=await openPdf(await f.data.arrayBuffer());if(off()){doc.loadingTask.destroy();return}
    V.doc=doc;const page=await doc.getPage(Math.min(slots[s].pdf.page,doc.numPages));if(off())return;
    const quiet=async(scale,o)=>{const c=document.createElement('canvas'),v=page.getViewport({scale});c.width=Math.max(1,v.width|0);c.height=Math.max(1,v.height|0);const t=page.render({canvas:c,viewport:v,...o});hold(t);await t.promise};
    if(k?.bb){V.bb=readBB(k.bb);await quiet(.001,{operationsFilter:()=>false});if(off())return;V.page=page;info('');sharpen();return}
    let img=k?.img;
    if(!k){const vp=page.getViewport({scale:1});V.w=vp.width;V.h=vp.height;size();const S=Math.min(Math.sqrt(7e6/(V.w*V.h)),4096/Math.max(V.w,V.h),4),c=document.createElement('canvas');
      c.width=Math.round(V.w*S);c.height=Math.round(V.h*S);V.baseS=S;V.lv=[{c,s:S}];fit();dots();shown=true;info('Pierwsze otwarcie: rysuję rzut…');tick=setInterval(()=>off()?clearInterval(tick):paint(),900);
      const task=page.render({canvas:c,viewport:page.getViewport({scale:S}),background:'#fff'});hold(task);await task.promise;clearInterval(tick);if(off())return;
      V.lv=levels(c);paint();V.ms=performance.now()-t0;info('Doczytuję szczegóły…');img=await new Promise(q=>c.toBlob(q,'image/png'));if(off())return;save(img,V.w,V.h,m.version,null)}
    // Położenie elementów pozwala później rysować tylko to, co widać.
    await quiet(Math.min(1,900/Math.max(V.w,V.h)),{recordOperations:true,background:'#fff'});if(off())return;
    V.page=page;V.bb=page.recordedBBoxes;info('');sharpen();if(V.bb)save(img,V.w,V.h,m.version,packBB(V.bb))
  }catch(e){clearInterval(tick);if(off())return;console.error(e);info((shown?'Szczegóły niedostępne: ':'Nie udało się pokazać rzutu: ')+(e?.message||e))}}
function size(){const r=$('#stage')?.getBoundingClientRect();if(!r)return;V.W=r.width;V.H=r.height;const c=$('#scr'),k=DPR(),w=Math.round(V.W*k),h=Math.round(V.H*k);if(c&&(c.width!==w||c.height!==h)){c.width=w;c.height=h}}
function dots(){const l=$('#dots');if(!l)return;l.innerHTML=[...at(sid()),...(cur&&!cur.no?[cur]:[])].map(p=>`<div class="pt${p===cur||p===moving?' on':p.no&&!shotsOf(p).length?' no':''}" data-x="${+p.x}" data-y="${+p.y}">${p.no?+p.no:'+'}</div>`).join('');paintNow()}
function reveal(p){const y=V.y+p.y*V.h*V.s,lim=V.H-($('.sheet')?.offsetHeight||0)-40;if(y>lim){V.y-=y-lim;paint();settle()}}

/* ---------- rzut: gesty ---------- */
function gestures(v){const A=new Map;let mv=0,multi=false;const L=e=>{const r=v.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top}};
  const end=()=>{if(!A.size){V.busy=false;sleepers();settle()}};
  v.onpointerdown=e=>{if(e.button)return;try{v.setPointerCapture(e.pointerId)}catch{}if(!A.size){mv=0;multi=false}else multi=true;A.set(e.pointerId,L(e))};
  v.onpointermove=e=>{const a=A.get(e.pointerId);if(!a)return;const b=L(e);
    if(A.size===1){mv+=Math.hypot(b.x-a.x,b.y-a.y);if(mv<=8&&!multi){return void A.set(e.pointerId,b)}V.busy=true;V.x+=b.x-a.x;V.y+=b.y-a.y;clamp();paint();A.set(e.pointerId,b)}
    else{const o=[...A].find(x=>x[0]!==e.pointerId)[1],d0=Math.hypot(a.x-o.x,a.y-o.y),d=Math.hypot(b.x-o.x,b.y-o.y);V.busy=true;
      V.x+=(b.x-a.x)/2;V.y+=(b.y-a.y)/2;A.set(e.pointerId,b);if(d0>10&&d>10)zoom(d/d0,(b.x+o.x)/2,(b.y+o.y)/2)}};
  v.onpointercancel=e=>{A.delete(e.pointerId);end()};
  v.onpointerup=e=>{if(!A.has(e.pointerId))return;const p=L(e);A.delete(e.pointerId);const tap=!A.size&&!multi&&mv<=8;end();if(tap)tapAt(p)};
  v.onwheel=e=>{e.preventDefault();const p=L(e);zoom(Math.exp(-e.deltaY*(e.deltaMode?.05:.0015)),p.x,p.y);settle()}}
async function tapAt(q){if(!V.w||!V.baseS)return;const x=(q.x-V.x)/V.s/V.w,y=(q.y-V.y)/V.s/V.h,inside=x>=0&&x<=1&&y>=0&&y<=1;
  if(moving){if(!inside)return;const p=moving,old={x:p.x,y:p.y};moving=null;
    if(await putPoint(p,{x,y})){toast(`Punkt ${n3(p.no)} przesunięty`,()=>putPoint(p,old).then(refresh))}refresh();return}
  let hit=null,best=24;for(const p of at(sid())){const d=Math.hypot(V.x+p.x*V.w*V.s-q.x,V.y+p.y*V.h*V.s-q.y);if(d<best){best=d;hit=p}}
  if(!hit&&!inside){cur=null;return refresh()}
  cur=hit||{x,y,room:cur&&!cur.no?cur.room:'',desc:cur&&!cur.no?cur.desc:''};$('#toast').hidden=true;refresh();reveal(cur)}
const putPoint=async(p,ch)=>{const n={...p,...ch};if(!await safe(()=>tx(['points'],o=>{o.put(n)})))return false;Object.assign(p,ch);return true};
const refresh=()=>{sheet();dots()};
let descOpen=false;
function sheet(){const o=$('#sheet');if(!o)return;const c=cur;
  if(moving){o.innerHTML=`<div class="sheet"><b>Dotknij nowego miejsca punktu ${n3(moving.no)}</b><button class="b" data-a="nomove">Anuluj</button></div>`;return}
  if(!c){o.innerHTML='';descOpen=false;return}
  const f=c.no?shotsOf(c):[],rooms=[...new Set(pts.map(p=>p.room).filter(Boolean))].sort();
  o.innerHTML=`<div class="sheet"><div class="bar"><b>${c.no?`Punkt ${n3(c.no)}${f.length?', '+plZ(f.length):', bez zdjęć'}`:'Nowy punkt'}</b><button class="b" data-a="close">Zamknij</button></div>
${f.length?`<div class="thumbs">${f.map(x=>`<button data-a="view" data-id="${E(x.id)}" aria-label="Zdjęcie ${c.no}-${x.no}">${thumb(x)}<small>${c.no}-${x.no}</small></button>`).join('')}</div>`:''}
<button class="b y w" data-a="cam">${f.length?'Dodaj kolejne zdjęcie':'Dodaj zdjęcie'}</button>
<details id="det" ${c.room||c.desc||descOpen?'open':''}><summary>Opis (opcjonalnie)</summary><label>Mieszkanie lub pomieszczenie<input type="text" id="room" maxlength="40" list="rooms" autocomplete="off" value="${E(c.room||'')}"></label><datalist id="rooms">${rooms.map(x=>`<option value="${E(x)}">`).join('')}</datalist><label>Opis<input type="text" id="desc" maxlength="60" autocomplete="off" placeholder="np. PK12" value="${E(c.desc||'')}"></label></details>
<div class="${c.no?'three':'two'}"><button class="b" data-a="gal">Z galerii</button>${c.no?'<button class="b" data-a="move">Przesuń</button><button class="b r" data-a="delp">Usuń punkt</button>':'<button class="b" data-a="addp">Sam punkt</button>'}</div></div>`;
  const l=$('.thumbs');if(l)l.scrollLeft=1e5}
let dt;
document.addEventListener('input',e=>{const t=e.target;if(!cur||(t.id!=='room'&&t.id!=='desc'))return;cur[t.id]=t.value.trim();if(!cur.no)return;const p=cur;clearTimeout(dt);dt=setTimeout(()=>safe(()=>tx(['points'],o=>{o.put(p)})),250)});
document.addEventListener('toggle',e=>{if(e.target.id==='det')descOpen=e.target.open},true);

/* ---------- zdjęcia ---------- */
const urls=new Map();
function dropUrls(){for(const u of urls.values())URL.revokeObjectURL(u);urls.clear()}
const thumb=f=>{if(!f.thumb)return'<span class="noth">brak podglądu</span>';if(!urls.has(f.id))urls.set(f.id,URL.createObjectURL(f.thumb));return`<img src="${urls.get(f.id)}" alt="">`};
// Data wykonania z EXIF (DateTimeOriginal), jeśli zdjęcie ją zawiera.
function exifTime(buf){try{const v=new DataView(buf);if(v.getUint16(0)!==0xFFD8)return null;let o=2;while(o<v.byteLength-12){const mk=v.getUint16(o),len=v.getUint16(o+2);
    if(mk===0xFFE1&&v.getUint32(o+4)===0x45786966){const b=o+10,le=v.getUint16(b)===0x4949,u2=p=>v.getUint16(p,le),u4=p=>v.getUint32(p,le);
      const find=(d,tag)=>{const n=u2(d);for(let i=0;i<n;i++){const p=d+2+i*12;if(u2(p)===tag)return p}return 0};
      const sub=find(b+u4(b+4),0x8769);if(!sub)return null;const p=find(b+u4(sub+8),0x9003);if(!p)return null;
      let t='';for(let i=0,q=b+u4(p+8);i<19;i++)t+=String.fromCharCode(v.getUint8(q+i));const m=t.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/);
      return m&&+m[1]>1990?new Date(+m[1],m[2]-1,+m[3],+m[4],+m[5],+m[6]).getTime():null}
    if((mk&0xFF00)!==0xFF00||mk===0xFFDA)return null;o+=2+len}}catch{}return null}
async function makeThumb(blob){const im=await createImageBitmap(blob,{resizeWidth:320,resizeQuality:'medium'}),c=document.createElement('canvas');c.width=im.width;c.height=im.height;c.getContext('2d').drawImage(im,0,0);im.close();return new Promise(q=>c.toBlob(q,'image/jpeg',.8))}
// Znacznik na czas pracy aparatu: telefon może w tym momencie zamknąć stronę.
const mark=v=>{try{v?localStorage.setItem('zanikowe-aparat',JSON.stringify(v)):localStorage.removeItem('zanikowe-aparat')}catch{}};
let target=null;
function shoot(id){target={slot:sid(),pid:P.id,p:cur};if(id==='cam')mark({no:cur.no||0,slot:target.slot,pid:P.id,p:cur.no?{id:cur.id}:{x:cur.x,y:cur.y,room:cur.room,desc:cur.desc}});
  if(phone&&id==='cam'){try{openCamera()}catch(e){mark(null);throw e}return}const i=$('#'+id);i.value='';i.click()}
async function addShots(files,cam){const g=target;mark(null);if(!g||!files.length)return;if(P?.id!==g.pid||!slots[g.slot])return toast('Nie zapisano zdjęcia: rzut został zmieniony.');
  let p=g.p,done=0;
  for(const f of files){const buf=await f.arrayBuffer(),x=exifTime(buf),now=Date.now(),isNew=!p.no;
    const slot=isNew?{...slots[g.slot],seq:(slots[g.slot].seq||0)+1}:null;
    const np=isNew?{id:uid(),pid:g.pid,slot:g.slot,no:slot.seq,x:p.x,y:p.y,t:now,room:p.room||'',desc:p.desc||'',seq:1}:{...p,seq:(p.seq||0)+1};
    const ph={id:uid(),pid:g.pid,slot:g.slot,point:np.id,no:np.seq,t:x??(cam?now:f.lastModified||now),src:x?'exif':cam?'aparat':'plik',at:now,size:f.size,type:f.type||'image/jpeg',name:f.name};
    const data=new Blob([buf],{type:ph.type});
    if(!await safe(()=>tx(['slots','points','photos','shots'],(a,b,c,d)=>{if(slot)a.put(slot);b.put(np);c.put(ph);d.put({id:ph.id,pid:g.pid,data})},true)))break;
    if(isNew){slots[g.slot]=slot;pts.push(np);if(cur===p)cur=np;p=np}else p.seq=np.seq;
    phs.push(ph);done++;
    try{ph.thumb=await makeThumb(data);await tx(['photos'],o=>{o.put(ph)})}catch(e){console.warn('miniatura',e)}}
  if(done){navigator.storage?.persist?.().catch(()=>{});toast(done===1?`Zdjęcie ${n3(p.no)}-${phs.at(-1).no} zapisane`:`Zapisano ${plZ(done)} w punkcie ${n3(p.no)}`)}
  if(sid()===g.slot&&U.tab==='plan')refresh();return done}
// Aplikacja Android: odbiera zdjęcie z aparatu, także gdy telefon w międzyczasie zamknął aplikację.
let taking=false;
async function fromCamera(){if(taking)return;if(!shotReady()){mark(null);return}taking=true;let m=null;try{m=JSON.parse(localStorage.getItem('zanikowe-aparat'))}catch{}
  try{if(!m?.slot||!projects.some(p=>p.id===m.pid)){shotDone();mark(null);return}
    const live=target&&target.slot===m.slot&&P?.id===m.pid;
    if(!live){if(P?.id!==m.pid)await load(m.pid);const[,b,k,i]=m.slot.split('|');U.b=b;U.k=+k;U.i=i;U.tab='plan';fixU();draw();cur=m.p.id?pts.find(p=>p.id===m.p.id):m.p;if(!cur)throw new Error('punkt został usunięty');target={slot:m.slot,pid:m.pid,p:cur}}
    if(await addShots([await shotFile()],true)){shotDone();mark(null)}else mark(m)
  }catch(x){console.error(x);toast('Nie udało się zapisać zdjęcia: '+(x?.message||x))}finally{taking=false}}
if(phone)window.zAparatu=fromCamera;
$('#cam').onchange=e=>addShots([...e.target.files],true).catch(x=>{console.error(x);toast('Nie udało się zapisać zdjęcia: '+(x?.message||x))});
$('#gal').onchange=e=>addShots([...e.target.files],false).catch(x=>{console.error(x);toast('Nie udało się zapisać zdjęcia: '+(x?.message||x))});
$('#cam').oncancel=()=>mark(null);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)paint()});

// Aparat wbudowany w stronę (tylko Chrome): telefon nie przełącza się na inną aplikację, więc nie zamyka strony.
let stream=null,camTok=0;
const inCam=()=>!phone&&U.cam&&!!navigator.mediaDevices?.getUserMedia;
async function openCam(){const o=$('#camv'),k=++camTok;target={slot:sid(),pid:P.id,p:cur};$('#toast').hidden=true;o.hidden=false;if(own)history.pushState({photo:1},'');
  o.innerHTML='<div class="pic"><video playsinline muted autoplay></video></div><div class="cap" id="cmsg" role="status">Uruchamiam aparat…</div><div class="four cam3"><button data-a="camoff">Zamknij</button><button data-a="camshot" id="cshot" disabled>Zrób zdjęcie</button><button data-a="camlight" id="clight" hidden>Latarka</button></div>';
  try{const m=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:4096},height:{ideal:3072}}});if(k!==camTok){m.getTracks().forEach(t=>t.stop());return}
    stream=m;const v=o.querySelector('video');v.srcObject=m;await v.play();$('#cshot').disabled=false;$('#clight').hidden=!m.getVideoTracks()[0].getCapabilities?.().torch;$('#cmsg').textContent=cur.no?`Punkt ${n3(cur.no)}`:'Nowy punkt'}
  catch(e){if(k!==camTok)return;console.error(e);closeCam();toast(e?.name==='NotAllowedError'?'Chrome nie ma zgody na aparat. Zezwól na niego albo wyłącz „Aparat w aplikacji” w zakładce Struktura.':'Aparat w aplikacji nie działa. Wyłącz go w zakładce Struktura. '+(e?.message||''))}}
function closeCam(back){const o=$('#camv');if(o.hidden)return;camTok++;stream?.getTracks().forEach(t=>t.stop());stream=null;o.hidden=true;o.innerHTML='';if(!back&&own&&history.state?.photo)history.back()}
async function camShot(){const b=$('#cshot'),v=$('#camv video'),t=stream?.getVideoTracks()[0];if(!t)return;b.disabled=true;$('#cmsg').textContent='Zapisuję…';
  try{let f=null;if('ImageCapture'in window)try{f=await new ImageCapture(t).takePhoto()}catch(e){console.warn('takePhoto',e)}
    if(!f){const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);f=await new Promise(q=>c.toBlob(q,'image/jpeg',.92))}
    if(!f)throw new Error('aparat nie oddał zdjęcia');target={...target,p:cur};const n=await addShots([new File([f],'aparat.jpg',{type:f.type||'image/jpeg',lastModified:Date.now()})],true);
    if(n){$('#toast').hidden=true;if($('#cmsg'))$('#cmsg').textContent=`Zdjęcie ${n3(cur.no)}-${phs.at(-1).no} zapisane`}}
  catch(e){console.error(e);if($('#cmsg'))$('#cmsg').textContent='Zdjęcie się nie zapisało: '+(e?.message||e)}finally{if($('#cshot'))$('#cshot').disabled=false}}
let seen1=null,bigUrl=null;
async function view(f){const o=$('#photo'),p=pts.find(x=>x.id===f.point),l=shotsOf(p),i=l.indexOf(f);if(!seen1&&own)history.pushState({photo:1},'');seen1=f;$('#toast').hidden=true;
  o.hidden=false;o.innerHTML=`<div class="pic" id="pic"><span>Wczytuję zdjęcie…</span></div><div class="cap"><b>Zdjęcie ${n3(p.no)}-${f.no}</b> ${when(f.t)}${f.src==='plik'?' (data pliku)':''}<br>${E([ins().n,'bud. '+bld().n,'kond. '+lab(U.k),p.room,p.desc].filter(Boolean).join(' · '))}</div>
<div class="four"><button data-a="unview">Wróć</button><button data-a="prev" ${i>0?'':'disabled'} aria-label="Poprzednie zdjęcie">‹</button><button data-a="next" ${i<l.length-1?'':'disabled'} aria-label="Następne zdjęcie">›</button><button data-a="delf">Usuń</button></div>`;
  try{const r=await get('shots',s=>s.get(f.id));if(seen1!==f)return;if(bigUrl)URL.revokeObjectURL(bigUrl);bigUrl=URL.createObjectURL(r.data);const im=new Image;im.alt=`Zdjęcie ${n3(p.no)}-${f.no}`;im.onerror=()=>{$('#pic').innerHTML='<span>Zdjęcie jest zapisane, ale ta przeglądarka nie umie go pokazać.</span>'};
    im.onclick=e=>{const b=$('#pic'),z=im.classList.toggle('z'),q=im.getBoundingClientRect();if(z){b.scrollLeft=e.offsetX*3-b.clientWidth/2;b.scrollTop=e.offsetY*3-b.clientHeight/2}};im.src=bigUrl;$('#pic').replaceChildren(im)}
  catch(e){console.error(e);if($('#pic'))$('#pic').textContent='Nie udało się odczytać zdjęcia.'}}
function unview(back){const o=$('#photo');if(o.hidden)return;o.hidden=true;o.innerHTML='';seen1=null;if(bigUrl){URL.revokeObjectURL(bigUrl);bigUrl=null}if(!back&&own&&history.state?.photo)history.back()}
addEventListener('popstate',()=>{unview(true);closeCam(true)});
document.addEventListener('visibilitychange',()=>{if(document.hidden)closeCam()});

/* ---------- kosz ---------- */
const setDel=(store,x,v)=>{const n={...x};if(v)n.del=v;else delete n.del;return tx([store],o=>{o.put(n)}).then(()=>{if(v)x.del=v;else delete x.del})};
const binP=()=>pts.filter(p=>p.del),binF=()=>phs.filter(f=>f.del&&!pts.find(p=>p.id===f.point)?.del);
function place(slot){const[,b,k,i]=slot.split('|'),B=P.buildings.find(x=>x.id===b),I=P.inst.find(x=>x.id===i);return`bud. ${B?.n}, ${lab(+k)}, ${I?.n}`}
const binHtml=()=>{const a=binP(),b=binF();if(!a.length&&!b.length)return'';
  return`<h2>Kosz</h2>${a.map(p=>{const n=phs.filter(f=>f.point===p.id&&!f.del).length;return`<div class="row"><span><b>Punkt ${n3(p.no)}</b>${n?', '+plZ(n):''}<br><small>${E(place(p.slot))}</small></span><button class="b" data-a="backp" data-id="${E(p.id)}">Przywróć</button></div>`}).join('')}${b.map(f=>{const p=pts.find(x=>x.id===f.point);return`<div class="row"><span class="mini">${thumb(f)}<span><b>Zdjęcie ${n3(p.no)}-${f.no}</b><br><small>${E(place(f.slot))}<br>${when(f.t)}</small></span></span><button class="b" data-a="backf" data-id="${E(f.id)}">Przywróć</button></div>`}).join('')}<button class="b r" data-a="empty" style="margin-top:12px">Opróżnij kosz</button>`};

/* ---------- eksport: nazwy i lista plików ---------- */
const p2=n=>String(n).padStart(2,'0'),day=t=>{const d=new Date(t);return`${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())}`},stampNow=()=>{const d=new Date;return`${day(d)}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`};
// Nazwa bezpieczna dla Windows i OneDrive.
const slug=(s,n=60)=>{const x=String(s||'').trim().replace(/[\\/:*?"<>|#%&{}~\u0000-\u001f]+/g,'-').replace(/[\s-]+/g,'-').slice(0,n).replace(/[.\s-]+$/,'');return/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(x)?'_'+x:x};
const extOf=f=>({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/heic':'heic','image/heif':'heif'})[f.type]||(f.name||'').match(/\.(\w{2,5})$/)?.[1].toLowerCase()||'jpg';
const LAY=['Wg instalacji','Wg mieszkania lub pomieszczenia','Wg punktu z opisem'];
const where=slot=>{const[,b,k,i]=slot.split('|'),B=P.buildings.find(x=>x.id===b),I=P.inst.find(x=>x.id===i);return B&&I?{b:B.n,k:lab(+k),i:I.n}:null};
const baseName=w=>[slug(P.name,40),slug(w.b,20),w.k,slug(w.i,30)].join('_');
function shotPath(p,f,w,lay,ext){const d=slug(p.desc),dir=[slug(P.name),slug(w.b),w.k,...(lay===1?[slug(p.room)||'BEZ_POMIESZCZENIA']:lay===2?[slug(w.i),n3(p.no)+(d&&'_'+d)]:[slug(w.i)])];
  return dir.join('/')+`/${baseName(w)}_${n3(p.no)}-${f.no}_${day(f.t)}${d&&'_'+d}.${ext}`}
// Pilnuje, żeby dwa pliki nie dostały tej samej nazwy (Windows nie rozróżnia wielkości liter).
const unique=()=>{const u=new Set;return s=>{let x=s,n=2;while(u.has(x.toLowerCase()))x=s.replace(/(\.\w+)$/,`(${n++})$1`);u.add(x.toLowerCase());return x}};
const inScope=slot=>{const[,b,k,i]=slot.split('|'),x=U.x;return(!x.b||x.b===b)&&(x.k===''||+x.k===+k)&&(!x.i||x.i===i)&&!!where(slot)};
function exItems(){const a=pts.filter(p=>!p.del&&inScope(p.slot));
  return{shots:a.flatMap(p=>shotsOf(p).map(f=>({p,f,w:where(p.slot)}))),plans:U.x.pdf?Object.values(slots).filter(s=>s.pdf&&inScope(s.id)&&at(s.id).length):[]}}

/* ---------- aplikacja Android: zapis na bieżąco w folderze telefonu ---------- */
// Pobrane/Zanikowe/<projekt>/ ma układ kopii ZIP (dane.json, rzuty, zdjecia), więc spakowany folder da się odtworzyć w aplikacji.
// Pole out to ścieżka zapisanego pliku. Aplikacja nigdy nie usuwa plików z tego folderu.
// W Chrome folder wskazuje użytkownik (D.h), a przeglądarka może po ponownym otwarciu wymagać potwierdzenia dostępu (D.ok=false).
const ROOT='Zanikowe/',D={h:null,id:null,ok:false},canDir=()=>own&&'showDirectoryPicker'in window,auto=()=>P&&P.auto!==false&&(phone||D.ok);
const dirName=()=>phone?'Pobrane/'+ROOT:D.h?D.h.name+'/':'',stays=()=>P?.dir&&dirName()?` Pliki w folderze ${dirName()}${P.dir} zostają w telefonie.`:'';
async function loadDir(){if(!canDir())return;try{const x=await get('cache',o=>o.get('folder'));if(x?.h){D.h=x.h;D.id=x.fid;D.ok=await x.h.queryPermission({mode:'readwrite'})==='granted'}}catch(e){console.warn('folder',e)}}
const paused=()=>canDir()&&D.h&&!D.ok&&P?.auto!==false;
async function pickDir(){let h;try{h=await showDirectoryPicker({id:'zanikowe-stale',mode:'readwrite'})}catch(e){if(e?.name!=='AbortError'){console.error(e);toast('Telefon nie pozwala zapisywać w tym folderze. Wybierz lub utwórz inny, np. Zanikowe w Dokumentach.')}return}
  const same=D.h&&await h.isSameEntry(D.h).catch(()=>false),fid=same?D.id:uid();if(!await safe(()=>tx(['cache'],o=>{o.put({id:'folder',h,fid})})))return;D.h=h;D.id=fid;D.ok=true;fErr='';if(P.auto===false){P.auto=true;await saveP()}draw();sync()}
async function resumeDir(){try{D.ok=await D.h.requestPermission({mode:'readwrite'})==='granted'}catch(e){console.error(e)}if(D.ok){fErr='';toast('Zapis w folderze wznowiony.');sync()}else toast('Bez zgody zdjęcia są tylko w aplikacji.');if(U.tab==='exp')draw()}
// Zapis we wskazanym folderze. Bez nadpisywania istniejących plików, chyba że over.
async function webSave(path,data,{over}={}){const l=path.slice(ROOT.length).split('/'),n=l.pop();let d=D.h,x=n;for(const q of l)d=await d.getDirectoryHandle(q,{create:true});
  if(!over)for(let i=1;;i++){try{await d.getFileHandle(x)}catch(e){if(e?.name==='NotFoundError')break;throw e}x=n.replace(/(\.\w+)$/,` (${i})$1`)}
  const w=await(await d.getFileHandle(x,{create:true})).createWritable();try{await w.write(data);await w.close()}catch(e){await w.abort().catch(()=>{});throw e}return{path:[ROOT.slice(0,-1),...l,x].join('/')}}
const store=(...a)=>phone?saveFile(...a):webSave(...a);
// Nowy folder: zapisz w nim wszystko od początku.
async function newDir(p){if(phone||p.fid===D.id)return;for(const x of[...phs,...Object.values(slots)])delete x.out;p.fid=D.id;p.dir=null;const f=[...phs],s=Object.values(slots);await tx(['projects','photos','slots'],(a,b,c)=>{a.put(p);f.forEach(x=>b.put(x));s.forEach(x=>c.put(x))},false,true)}
let syncing=false,again=false,fErr='',st;
function touch(){if(!phone&&!D.ok)return;clearTimeout(st);st=setTimeout(sync,1200)}
const setOut=(store,id,out)=>tx([store],o=>{o.get(id).onsuccess=e=>{const r=e.target.result;if(r)o.put({...r,out})}},false,true);
async function sync(){clearTimeout(st);if(!auto())return;if(syncing){again=true;return}syncing=true;const p=P,ok=()=>P===p&&auto();
  try{do{again=false;await newDir(p);if(!p.dir){p.dir=`${slug(p.name,40)||'PROJEKT'}_${stampNow()}`;await tx(['projects'],o=>{o.put(p)},false,true)}
      const base=ROOT+p.dir+'/',cut=x=>x?.startsWith(base)?x.slice(base.length):null,put=async(from,id,path)=>(await store(base+path,(await get(from,q=>q.get(id))).data)).path;
      for(const s of Object.values(slots)){const w=ok()&&s.pdf&&!s.out&&where(s.id);if(!w)continue;const out=await put('files',s.id,`rzuty/${baseName(w)}.pdf`);if(slots[s.id]===s){s.out=out;await setOut('slots',s.id,out)}}
      for(const f of[...phs]){const q=ok()&&!f.out&&phs.includes(f)&&pts.find(x=>x.id===f.point),w=q&&where(q.slot);if(!w)continue;
        const out=await put('shots',f.id,shotPath(q,f,w,0,extOf(f)).replace(/^[^/]*/,'zdjecia'));f.out=out;await setOut('photos',f.id,out);folderState()}
      if(!ok())break;const t=Date.now(),map={rzuty:{},zdjecia:{},miniatury:{}};for(const s of Object.values(slots))if(s.pdf)map.rzuty[s.id]=cut(s.out);for(const f of phs)map.zdjecia[f.id]=cut(f.out);
      await store(base+'dane.json',dataFile(t,map),{over:true})}while(again);fErr=''}
  catch(e){console.error(e);if(!phone&&e?.name==='NotAllowedError'){D.ok=false;askResume();return}const m=!phone&&e?.name==='NotFoundError'?'folder został usunięty lub przeniesiony. Wskaż go ponownie w zakładce Eksport.':e?.message||String(e);if(fErr!==m)toast('Dane są w aplikacji, ale nie udało się zapisać ich w folderze telefonu: '+m);fErr=m}
  finally{syncing=false;folderState();if(P&&P!==p)touch()}}
const dataFile=(t,map)=>JSON.stringify({format:'zanikowe-kopia',v:1,app:VER,t,project:P,slots:Object.values(slots),points:pts,photos:phs.map(({thumb,...f})=>f),map});
function folderState(){const e=$('#fst');if(e&&P)e.textContent=!auto()?'Zapis na bieżąco jest wyłączony.':`Zapisane w folderze: ${phs.filter(f=>f.out).length} z ${phs.length} zdjęć (z koszem).${fErr?' Ostatni błąd: '+fErr+'.':''}`}
const askResume=()=>toast('Zapis zdjęć w folderze telefonu jest wstrzymany.',resumeDir,'Wznów');
const folderHtml=()=>{if(!phone&&!canDir())return'';const h='<h2>Folder w telefonie</h2>',chg='<button class="b" data-a="pickdir" style="margin-top:10px">Zmień folder</button>';
  if(!phone&&!D.h)return h+'<p>Aplikacja może od razu zapisywać każde zdjęcie także w folderze telefonu. Utwórz lub wskaż folder, np. Zanikowe w Dokumentach.</p><button class="b w" data-a="pickdir">Wybierz folder</button>';
  if(!phone&&!D.ok)return h+`<p>Zapis w folderze ${E(D.h.name)} jest wstrzymany, bo Chrome wymaga ponownej zgody.</p><button class="b y w" data-a="resumedir">Wznów zapis</button>${chg}`;
  return h+`<p style="overflow-wrap:anywhere">${E(dirName()+(P.dir||''))}</p><p class="mut" id="fst"></p><label class="opt"><input type="checkbox" id="xauto" ${auto()?'checked':''}><span>Zapisuj na bieżąco<small>Każde zdjęcie otwartego projektu trafia też do folderu, więc zajmuje w telefonie dwa razy więcej miejsca.</small></span></label>${phone?'':chg}`};
// Po otwarciu projektu: wznowienie zapisu w folderze albo przypomnienie o kopii ZIP.
const REMIND=20;
function remind(){if(!P)return;if(paused())return askResume();if(auto())return;const n=phs.filter(f=>!f.del&&(f.at||f.t)>(P.copied||0)).length;if(n>=REMIND)toast(`Bez kopii zapasowej: ${plZ(n)}.`,()=>doBackup().catch(e=>toast('Błąd: '+(e?.message||e))),'Zrób kopię')}
document.addEventListener('visibilitychange',()=>{if(document.hidden)sync()});

/* ---------- eksport: nadruk i rzuty ---------- */
let fonts;
async function stamp(blob,lines){fonts??=Promise.all([400,700].map(w=>document.fonts.load(w+' 40px "Hanken Grotesk"','Ażółć 1'))).catch(()=>{});await fonts;
  let im;try{im=await createImageBitmap(blob)}catch{return null}
  const q=Math.min(1,4096/Math.max(im.width,im.height)),W=Math.round(im.width*q),H=Math.round(im.height*q),c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(im,0,0,W,H);im.close();
  const z=Math.max(11,Math.min(W,H)*.032),pad=z*.8,rows=[],font=b=>g.font=`${b?700:400} ${z}px "Hanken Grotesk",sans-serif`;
  lines.forEach((t,i)=>{font(!i);let l='';for(const x of t.split(' ')){const n=l?l+' '+x:x;if(l&&g.measureText(n).width>W-2*pad){rows.push([l,!i]);l=x}else l=n}rows.push([l,!i])});
  const h=rows.length*z*1.36+pad*1.3;g.fillStyle='rgba(17,17,17,.86)';g.fillRect(0,H-h,W,h);g.fillStyle='#ffe600';g.fillRect(0,H-h-z*.24,W,z*.24);g.fillStyle='#fff';g.textBaseline='middle';
  rows.forEach(([t,b],i)=>{font(b);g.fillText(t,pad,H-h+pad*.65+z*1.36*(i+.5),W-2*pad)});
  const out=await new Promise(r=>c.toBlob(r,'image/jpeg',.9));c.width=c.height=0;if(!out)throw new Error('za mało pamięci na nadruk opisu');return out}
const capLines=({p,f,w})=>[`${P.name} · bud. ${w.b} · kond. ${w.k}`,[w.i,`punkt ${n3(p.no)}-${f.no}`,p.room].filter(Boolean).join(' · '),[when(f.t)+(f.src==='plik'?' (data pliku)':''),p.desc].filter(Boolean).join(' · ')];
// Rysuje punkty w nowym pliku. Współrzędne liczone są od lewego górnego rogu arkusza widzianego na ekranie, także gdy strona jest obrócona.
async function putMarks(L,d,pg,list){const m=pg.getMediaBox(),c=pg.getCropBox();let x0=Math.max(m.x,c.x),y0=Math.max(m.y,c.y),x1=Math.min(m.x+m.width,c.x+c.width),y1=Math.min(m.y+m.height,c.y+c.height);
  if(x1<=x0||y1<=y0){x0=m.x;y0=m.y;x1=m.x+m.width;y1=m.y+m.height}
  const rot=((pg.getRotation().angle%360)+360)%360,side=rot%180!==0,W=side?y1-y0:x1-x0,H=side?x1-x0:y1-y0,uu=pg.node.get(L.PDFName.of('UserUnit'))?.asNumber?.()||1;
  const M={0:[1,0,0,1,x0,y0],90:[0,1,-1,0,x1,y0],180:[-1,0,0,-1,x1,y1],270:[0,-1,1,0,x0,y1]}[rot]||[1,0,0,1,x0,y0];
  const r=Math.min(12.5,Math.max(6.5,Math.max(W,H)*uu*.0035))/uu,font=await d.embedFont(L.StandardFonts.HelveticaBold),ink=L.rgb(.067,.067,.067);
  pg.pushOperators(L.pushGraphicsState(),L.concatTransformationMatrix(...M));
  for(const p of list){const x=p.x*W,y=(1-p.y)*H,t=String(p.no),z=r*(t.length>2?.88:1.12);pg.drawCircle({x,y,size:r,color:shotsOf(p).length?L.rgb(1,.902,0):L.rgb(1,1,1),borderColor:ink,borderWidth:r*.16});
    pg.drawText(t,{x:x-font.widthOfTextAtSize(t,z)/2,y:y-z*.36,size:z,font,color:ink})}
  pg.pushOperators(L.popGraphicsState());return new Blob([await d.save({updateFieldAppearances:false})],{type:'application/pdf'})}
async function markPdf(buf,no,list){const L=await import('./pdf-lib.js');
  try{const d=await L.PDFDocument.load(buf.slice(0),{updateMetadata:false,parseSpeed:1500}),i=Math.min(no,d.getPageCount())-1;for(let j=d.getPageCount()-1;j>=0;j--)if(j!==i)d.removePage(j);return{blob:await putMarks(L,d,d.getPage(0),list)}}
  catch(e){console.warn('rzut jako obraz',e)}
  // Pliku zabezpieczonego przed edycją nie da się zmienić, więc rzut trafia do nowego PDF jako obraz.
  const doc=await openPdf(buf.slice(0));try{const page=await doc.getPage(Math.min(no,doc.numPages)),v=page.getViewport({scale:1}),S=Math.min(6000/Math.max(v.width,v.height),Math.sqrt(2e7/(v.width*v.height))),c=document.createElement('canvas');
    c.width=v.width*S;c.height=v.height*S;await page.render({canvas:c,viewport:page.getViewport({scale:S}),background:'#fff'}).promise;const j=await new Promise(q=>c.toBlob(q,'image/jpeg',.85)),d=await L.PDFDocument.create(),pg=d.addPage([v.width,v.height]);
    pg.drawImage(await d.embedJpg(await j.arrayBuffer()),{x:0,y:0,width:v.width,height:v.height});return{blob:await putMarks(L,d,pg,list),flat:true}}finally{doc.loadingTask.destroy()}}

/* ---------- długie operacje ---------- */
const STOP=Symbol('stop'),MB=n=>n<1048576?'poniżej 1 MB':n<1073741824?Math.round(n/1048576)+' MB':(n/1073741824).toFixed(1).replace('.',',')+' GB';
// Okno z postępem i przyciskiem Anuluj. Zwraca wynik albo null po anulowaniu lub błędzie.
async function job(title,fn){const d=$('#prog');let stop=false,lock;$('#toast').hidden=true;
  d.innerHTML=`<h2>${E(title)}</h2><p id="pt" role="status">Przygotowuję…</p><progress id="pb" max="1" value="0" aria-label="Postęp"></progress><p class="mut">Nie zamykaj aplikacji i nie wygaszaj ekranu.</p><button class="b w" id="px">Anuluj</button>`;
  $('#px').onclick=()=>{stop=true;$('#px').disabled=true};d.oncancel=e=>{e.preventDefault();stop=true};d.onclose=()=>stop=true;d.showModal();
  keepOn(true);try{lock=await navigator.wakeLock?.request('screen')}catch{}
  try{return await fn(async(t,i,n)=>{if(stop)throw STOP;if($('#pt')){$('#pt').textContent=t;$('#pb').value=n?i/n:0}await new Promise(q=>setTimeout(q))})}
  catch(e){if(e===STOP)toast('Przerwane.');else{console.error(e);toast(e?.name==='QuotaExceededError'?'Brak miejsca w pamięci telefonu.':'Nie udało się: '+(e?.message||e))}return null}
  finally{keepOn(false);d.onclose=d.oncancel=null;d.close();lock?.release().catch(()=>{})}}
// Okno końcowe. Plik zapisuje się po dotknięciu przycisku, bo bez dotknięcia Chrome może zablokować pobieranie.
function finish({title,lines,file,blob,saved}){return new Promise(ok=>{const d=$('#prog');let url;const zf=!phone&&file&&new File([blob],file,{type:'application/zip'}),canS=zf&&!!navigator.canShare?.({files:[zf]});
  d.innerHTML=`<h2>${E(title)}</h2>${lines.filter(Boolean).map(t=>`<p>${E(t)}</p>`).join('')}${file?`<p style="font-size:14px"><b>${E(file)}</b>, ${MB(blob.size)}</p><button class="b y w" id="ps">Zapisz w folderze Pobrane</button>${canS?'<button class="b w" id="psh" style="margin-top:8px">Udostępnij, np. do OneDrive</button>':''}${phone?'<button class="b w" id="pu" style="margin-top:8px" hidden>Udostępnij, np. do OneDrive</button>':'showSaveFilePicker'in window?'<button class="b w" id="pw" style="margin-top:8px">Wybierz miejsce zapisu</button><p class="mut" style="margin-top:6px">Tu może pojawić się OneDrive, jeśli telefon na to pozwala.</p>':''}<button class="b w" id="px" style="margin-top:8px">Zamknij bez zapisu</button>`:'<button class="b y w" id="px">Zamknij</button>'}`;
  $('#px').onclick=()=>d.close();
  if(file&&phone)$('#ps').onclick=async()=>{const all=[$('#ps'),$('#px')];all.forEach(b=>b.disabled=true);d.oncancel=e=>e.preventDefault();keepOn(true);say('Zapisuję… Nie zamykaj aplikacji.');
    try{const r=await saveFile(ROOT+file,blob,{step:q=>say(`Zapisuję… ${Math.round(q*100)}%. Nie zamykaj aplikacji.`)});say(`Zapisano: Pobrane/${r.path}`);$('#ps').hidden=true;$('#px').textContent='Zamknij';const u=$('#pu');u.hidden=false;u.classList.add('y');u.onclick=()=>{try{share(r.uri)}catch(e){say('Nie udało się udostępnić: '+e.message)}};done1()}
    catch(e){console.error(e);say('Nie udało się zapisać pliku: '+(e?.message||e))}finally{keepOn(false);all.forEach(b=>b.disabled=false);d.oncancel=null}};
  else if(file)$('#ps').onclick=()=>{url??=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=file;document.body.append(a);a.click();a.remove();$('#ps').textContent='Zapisz jeszcze raz w Pobranych';$('#ps').classList.remove('y');$('#px').textContent='Zamknij';
    say('Chrome zapisuje plik w folderze Pobrane. Zaczekaj na powiadomienie o zakończeniu pobierania.');done1()};
  const say=t=>{if(!$('#pok'))$('#ps').insertAdjacentHTML('beforebegin','<p id="pok" role="status" style="font-weight:700"></p>');$('#pok').textContent=t},done1=()=>{saved?.();saved=null};
  if(canS)$('#psh').onclick=()=>navigator.share({files:[zf]}).then(()=>{say('Plik przekazany. Sprawdź, czy jest w wybranym miejscu.');done1()},e=>{if(e?.name!=='AbortError')say('Nie udało się udostępnić. Zapisz plik w folderze Pobrane.')});
  // Systemowe okno zapisu. Miejsca, które pokazuje (np. OneDrive), zależą od telefonu i zasad firmy.
  if($('#pw'))$('#pw').onclick=async()=>{const all=['ps','pw','px'].map(i=>$('#'+i));let h;try{h=await showSaveFilePicker({suggestedName:file,types:[{description:'ZIP',accept:{'application/zip':['.zip']}}]})}catch(e){if(e?.name!=='AbortError'){console.error(e);say('Telefon nie pozwala wybrać miejsca. Zapisz plik w folderze Pobrane.')}return}
    all.forEach(b=>b.disabled=true);d.oncancel=e=>e.preventDefault();say('Zapisuję… Nie zamykaj aplikacji.');
    try{const w=await h.createWritable();try{await w.write(blob);await w.close()}catch(e){await w.abort().catch(()=>{});throw e}
      const n=(await h.getFile()).size;if(n!==blob.size)throw new Error('niepełny plik');say(`Zapisano: ${h.name}. Jeśli to OneDrive, sprawdź w jego aplikacji, czy wysyłanie się zakończyło.`);$('#ps').classList.remove('y');$('#px').textContent='Zamknij';done1()}
    catch(e){console.error(e);say('Nie udało się zapisać w tym miejscu. Zapisz plik w folderze Pobrane.')}
    finally{all.forEach(b=>b.disabled=false);d.oncancel=null}};
  d.onclose=()=>{if(d.open)return;d.onclose=null;if(url)setTimeout(()=>URL.revokeObjectURL(url),6e5);ok()};d.showModal()})}
const missing=l=>l.length?`UWAGA: nie udało się odczytać (${l.length}): ${l.slice(0,5).join(', ')}${l.length>5?' i inne':''}.`:'';
const dirSink=root=>{const seenDirs=new Map([['',root]]);const dir=async p=>{if(!seenDirs.has(p)){const i=p.lastIndexOf('/');seenDirs.set(p,await(await dir(i<0?'':p.slice(0,i))).getDirectoryHandle(p.slice(i+1),{create:true}))}return seenDirs.get(p)};
  return{async add(path,data){const i=path.lastIndexOf('/'),w=await(await(await dir(path.slice(0,i))).getFileHandle(path.slice(i+1),{create:true})).createWritable();try{await w.write(data);await w.close()}catch(e){await w.abort().catch(()=>{});throw e}}}};

async function doExport(toDir){const{shots,plans}=exItems(),x={...U.x},n=shots.length+plans.length;if(!n)return;let root=null;
  const B=P.buildings.find(b=>b.id===x.b),I=P.inst.find(i=>i.id===x.i),label=[slug(P.name,40),B&&slug(B.n,20),x.k!==''&&lab(+x.k),I&&slug(I.n,30),...(shots.length?['zdjecia',['wg-instalacji','wg-pomieszczen','wg-punktow'][x.lay],x.cap?'z-opisem':'bez-opisu']:['rzuty']),stampNow()].filter(Boolean).join('_');
  if(toDir&&phone)root={name:`Pobrane/${ROOT}Eksport/${label}`,add:(path,data)=>saveFile(`${ROOT}Eksport/${label}/${path}`,data)};
  else if(toDir)try{root=await showDirectoryPicker({id:'zanikowe',mode:'readwrite'})}catch(e){if(e?.name!=='AbortError'){console.error(e);toast('Telefon nie pozwala zapisać w folderze. Użyj przycisku „Zapisz jako ZIP”.')}return}
  const bad=[],plain=[],flat=[];let ph=0,pl1=0;
  const blob=await job('Eksport',async step=>{const z=toDir?(phone?root:dirSink(root)):zipWriter(),name=unique();let i=0;
    for(const s of shots){await step(`Zdjęcie ${i+1} z ${shots.length}`,i,n);i++;const o=`punkt ${n3(s.p.no)}-${s.f.no}`;let data,ext=extOf(s.f);
      try{data=(await get('shots',q=>q.get(s.f.id))).data;await data.slice(0,1).arrayBuffer()}catch(e){console.error(e);bad.push(o);continue}
      if(x.cap){const c=await stamp(data,capLines(s));if(c){data=c;ext='jpg'}else plain.push(o)}
      await z.add(name(shotPath(s.p,s.f,s.w,x.lay,ext)),data,s.f.t);ph++}
    for(const s of plans){const w=where(s.id);await step(`Rzut ${pl1+1} z ${plans.length}: ${w.i}, kond. ${w.k}`,i,n);i++;let m;
      try{m=await markPdf(await(await get('files',q=>q.get(s.id))).data.arrayBuffer(),s.pdf.page,at(s.id))}catch(e){console.error(e);bad.push('rzut '+baseName(w));continue}
      if(m.flat)flat.push(baseName(w));await z.add(name([slug(P.name),slug(w.b),w.k,baseName(w)+'_RZUT.pdf'].join('/')),m.blob,Date.now());pl1++}
    await step('Kończę…',1,1);return toDir?true:z.done()});
  if(!blob)return;
  await finish({title:toDir?'Eksport zapisany':'Eksport gotowy',lines:[`${plZ(ph)}, rzuty PDF: ${pl1}.${toDir?` Folder: ${root.name}/${slug(P.name)}.`:''}`,missing(bad),plain.length&&`Bez nadruku, bo telefon nie umie otworzyć tego formatu: ${plain.join(', ')}.`,flat.length&&`Rzut zabezpieczony przed edycją zapisany jako obraz: ${flat.join(', ')}.`],
    ...(toDir?{}:{blob,file:label+'.zip'})})}

/* ---------- kopia zapasowa ---------- */
const lastCopy=()=>P.copied?`Ostatnia kopia: ${when(P.copied)}.${(n=>n?` Od tego czasu przybyło: ${plZ(n)}.`:'')(phs.filter(f=>!f.del&&(f.at||f.t)>P.copied).length)}`:'Ten projekt nie ma jeszcze kopii zapasowej.';
async function doBackup(){const bad=[],files=Object.values(slots).filter(s=>s.pdf),n=files.length+phs.length,t=Date.now();
  const blob=await job('Kopia zapasowa',async step=>{const z=zipWriter(),name=unique(),map={rzuty:{},zdjecia:{},miniatury:{}};let i=0;
    const one=async(store,id,path,time)=>{let data;try{data=(await get(store,q=>q.get(id))).data;await data.slice(0,1).arrayBuffer()}catch(e){console.error(e);bad.push(path);return null}await z.add(path,data,time);return path};
    for(const s of files){await step(`Rzut ${++i} z ${files.length}`,i,n);const w=where(s.id);if(w)map.rzuty[s.id]=await one('files',s.id,name(`rzuty/${baseName(w)}.pdf`),s.pdf.added)}
    let j=0;for(const f of phs){await step(`Zdjęcie ${++j} z ${phs.length}`,++i,n);const p=pts.find(q=>q.id===f.point),w=p&&where(p.slot);if(!w)continue;
      map.zdjecia[f.id]=await one('shots',f.id,name(shotPath(p,f,w,0,extOf(f)).replace(/^[^/]*/,f.del||p.del?'zdjecia/KOSZ':'zdjecia')),f.t);
      if(f.thumb&&map.zdjecia[f.id])try{const u=new Blob([await f.thumb.arrayBuffer()]);await z.add(map.miniatury[f.id]=`miniatury/${f.id}.jpg`,u,f.t)}catch(e){delete map.miniatury[f.id];console.warn(e)}}
    await step('Kończę…',1,1);await z.add('dane.json',dataFile(t,map),t);return z.done()});
  if(!blob)return;const live=pts.filter(p=>!p.del).reduce((n,p)=>n+shotsOf(p).length,0);
  await finish({title:'Kopia gotowa',lines:[`${plZ(live)}, ${plPts(pts.filter(p=>!p.del).length)}, rzuty PDF: ${files.length}, a także kosz.`,missing(bad)],blob,file:`${slug(P.name,40)}_kopia_${stampNow()}.zip`,saved:()=>{if(!bad.length){P.copied=t;saveP()}}});draw()}
const mkMark=v=>{try{v?localStorage.setItem('zanikowe-odtwarzanie',v):localStorage.removeItem('zanikowe-odtwarzanie')}catch{}};
async function dropPid(pid){for(const s of ALL.slice(1)){const ids=await get(s,o=>o.index('pid').getAllKeys(pid));if(ids.length)await tx([s],o=>{for(const i of ids)o.delete(i)})}}
// Sprząta po odtwarzaniu przerwanym zamknięciem aplikacji. Dotyczy wyłącznie niedokończonego projektu.
async function sweep(){let id=null;try{id=localStorage.getItem('zanikowe-odtwarzanie')}catch{}if(!id)return;try{if(!projects.some(p=>p.id===id)){await dropPid(id);toast('Odtwarzanie kopii zostało przerwane. Zacznij je od nowa.')}mkMark(null)}catch(e){console.error(e)}}
async function doRestore(file){const bad=[];
  const res=await job('Odtwarzanie z kopii',async step=>{const z=await readZip(file),key=[...z.keys()].filter(k=>k==='dane.json'||k.endsWith('/dane.json')).sort((a,b)=>a.length-b.length)[0];
    if(!key)throw new Error('w tym pliku nie ma danych projektu. Wybierz plik z „kopia” w nazwie.');
    const pre=key.slice(0,-9),D=JSON.parse(new TextDecoder().decode(await z.get(key)()));if(D.format!=='zanikowe-kopia'||!D.project?.buildings?.length||!D.project.inst?.length)throw new Error('to nie jest kopia z tej aplikacji.');if(D.v>1)throw new Error('kopia pochodzi z nowszej wersji aplikacji.');
    const q=await navigator.storage?.estimate?.().catch(()=>null);if(q&&q.quota-q.usage<file.size*1.05)throw new Error(`za mało miejsca, potrzeba ${MB(file.size)}.`);
    const pid=uid(),src=D.project,sl=s=>[pid,...String(s).split('|').slice(1)].join('|'),read=async path=>{const f=path&&z.get(pre+path);if(!f)throw new Error('brak w kopii: '+path);return f()};
    let nm=clean(src.name)||'Projekt';for(let i=1,b=nm;projects.some(p=>p.name.toLowerCase()===nm.toLowerCase());i++)nm=`${b.slice(0,48)} (kopia${i>1?' '+i:''})`;
    const proj={id:pid,name:nm,t:Date.now(),copied:+D.t||undefined,buildings:src.buildings.map(b=>({id:String(b.id),n:String(b.n),up:+b.up||1,dn:+b.dn||0})),inst:src.inst.map(i=>({id:String(i.id),n:String(i.n)}))};
    const pid2=new Map(D.points.map(p=>[p.id,uid()])),n=D.photos.length+D.slots.length;let i=0,np=0,nr=0;mkMark(pid);
    try{const recs=[];for(const s of D.slots){await step('Rzuty…',i++,n);const r={id:sl(s.id),pid,seq:+s.seq||0,pdf:s.pdf?{...s.pdf,page:+s.pdf.page||1,pages:+s.pdf.pages||1,size:+s.pdf.size||0}:null};
        if(s.pdf){let u=null;try{u=await read(D.map.rzuty[s.id])}catch(e){console.error(e);bad.push('rzut '+s.pdf.name);r.pdf=null}if(u){await tx(['files'],o=>{o.put({id:r.id,pid,data:new Blob([u],{type:'application/pdf'})})});nr++}}recs.push(r)}
      for(const f of D.photos){await step(`Zdjęcie ${np+1} z ${D.photos.length}`,i++,n);const pt=pid2.get(f.point);if(!pt)continue;let u;try{u=await read(D.map.zdjecia[f.id])}catch(e){console.error(e);bad.push(`zdjęcie ${f.no}, ${where2(D,f.slot)}`);continue}
        const id=uid(),type=String(f.type||'image/jpeg'),data=new Blob([u],{type}),rec={...f,out:undefined,id,pid,slot:sl(f.slot),point:pt,no:+f.no,t:+f.t,size:u.length,type};
        try{rec.thumb=D.map.miniatury[f.id]?new Blob([await read(D.map.miniatury[f.id])],{type:'image/jpeg'}):await makeThumb(data)}catch(e){try{rec.thumb=await makeThumb(data)}catch{}}
        await tx(['photos','shots'],(a,b)=>{a.put(rec);b.put({id,pid,data})});np++}
      await step('Kończę…',1,1);
      await tx(['projects','slots','points'],(a,b,c)=>{a.put(proj);for(const r of recs)b.put(r);for(const p of D.points)c.put({...p,id:pid2.get(p.id),pid,slot:sl(p.slot),no:+p.no,x:+p.x,y:+p.y,seq:+p.seq||0})},true);mkMark(null)
    }catch(e){try{await dropPid(pid);mkMark(null)}catch(x){console.error(x)}throw e}
    return{proj,np,nr,pp:D.points.length}});
  if(!res)return;projects.push(res.proj);navigator.storage?.persist?.().catch(()=>{});U.tab='str';await load(res.proj.id);draw();
  await finish({title:'Projekt odtworzony',lines:[`${res.proj.name}: ${plZ(res.np)}, ${plPts(res.pp)}, rzuty PDF: ${res.nr}. Liczby obejmują kosz.`,missing(bad)]})}
const where2=(D,s)=>{const[,b,k,i]=String(s).split('|');return`${D.project.buildings.find(x=>x.id===b)?.n}/${k}/${D.project.inst.find(x=>x.id===i)?.n}`};
$('#zip').onchange=async e=>{const f=e.target.files[0];if(!f||working)return;working=true;try{await doRestore(f)}catch(x){console.error(x);toast('Błąd: '+(x?.message||x))}finally{working=false}};

/* ---------- eksport: ekran ---------- */
function exHtml(){const x=U.x;if(!P.buildings.some(b=>b.id===x.b))x.b='';if(!P.inst.some(i=>i.id===x.i))x.i='';const ks=[...new Set(P.buildings.filter(b=>!x.b||b.id===x.b).flatMap(floors))].sort((a,b)=>b-a);if(!ks.includes(+x.k))x.k='';
  const{shots,plans}=exItems(),s=shots[0]||{p:{no:17,desc:'PK12',room:'B.2.1'},f:{no:1,t:Date.now()},w:{b:P.buildings[0].n,k:lab(0),i:P.inst[0].n}},n=shots.length,none=n+plans.length?'':'disabled';
  const box=(id,on,t,d)=>`<label class="opt"><input type="checkbox" id="${id}" ${on?'checked':''}><span>${t}<small>${d}</small></span></label>`;
  return`<div class="pad"><h2 style="margin-top:0">Układ folderów</h2>${LAY.map((t,i)=>`<label class="opt"><input type="radio" name="lay" value="${i}" ${x.lay===i?'checked':''}><span>${t}<small>${E(shotPath(s.p,s.f,s.w,i,'jpg').replace(/[^/]*$/,''))}</small></span></label>`).join('')}
<h2>Zakres</h2><div class="sel one"><select id="xb" aria-label="Budynek">${opt([['','Wszystkie budynki'],...P.buildings.map(b=>[b.id,'Bud. '+b.n])],x.b)}</select><select id="xk" aria-label="Kondygnacja">${opt([['','Wszystkie kondygnacje'],...ks.map(k=>[k,'Kondygnacja '+lab(k)])],x.k)}</select><select id="xi" aria-label="Instalacja">${opt([['','Wszystkie instalacje'],...P.inst.map(i=>[i.id,i.n])],x.i)}</select></div>
<h2>Zawartość</h2>${box('xcap',x.cap,'Nadruk opisu na zdjęciach','Miejsce, punkt, data i opis. Oryginał w aplikacji zostaje czysty.')}${box('xpdf',x.pdf,'Rzuty PDF z punktami','Żółty punkt ma zdjęcia, biały nie ma. Kopia rzutu, oryginał bez zmian.')}
<p><b>${plZ(n)}</b>${n?`, ${MB(shots.reduce((q,o)=>q+o.f.size,0))}`:''}${x.pdf?`, rzuty PDF: ${plans.length}`:''}</p>
<button class="b y w" data-a="exzip" ${none}>Zapisz jako ZIP</button>${phone||'showDirectoryPicker'in window?`<button class="b w" data-a="exdir" ${none} style="margin-top:10px">Zapisz do folderu</button>`:''}
${folderHtml()}<h2>Kopia zapasowa</h2><p>Jeden plik ZIP z całym projektem. Przenieś go poza telefon. Projekt odtworzysz z niego na liście projektów.</p><p class="mut">${E(lastCopy())}</p><button class="b w" data-a="backup">Utwórz kopię ZIP</button></div>`}
function exChange(t){const x=U.x;if(t.id==='xcam'){U.cam=t.checked;keepU();return}if(t.id==='xauto'){P.auto=t.checked;saveP().then(folderState);return}if(t.name==='lay')x.lay=+t.value;else if(t.id==='xcap')x.cap=t.checked;else if(t.id==='xpdf')x.pdf=t.checked;else if(t.id==='xb')x.b=t.value;else if(t.id==='xk')x.k=t.value;else if(t.id==='xi')x.i=t.value;else return;
  const id=t.id;draw();keepU();if(id)$('#'+id)?.focus();else $(`[name=lay][value="${x.lay}"]`)?.focus()}

/* ---------- ekrany ---------- */
const opt=(a,v)=>a.map(([k,t])=>`<option value="${E(k)}" ${String(k)===String(v)?'selected':''}>${E(t)}</option>`).join('');
function selects(){const mark=(b,k,i)=>slots[sid(b,k,i)]?.pdf?'':' (brak rzutu)';
  return`<div class="sel"><select id="sb" aria-label="Budynek">${opt(P.buildings.map(b=>[b.id,'Bud. '+b.n]),U.b)}</select><select id="sk" aria-label="Kondygnacja">${opt(floors(bld()).map(k=>[k,lab(k)+(U.tab==='plan'?mark(U.b,k,U.i):'')]),U.k)}</select>${U.tab==='plan'?`<select id="si" aria-label="Instalacja">${opt(P.inst.map(i=>[i.id,i.n+mark(U.b,U.k,i.id)]),U.i)}</select>`:''}</div>`}
function draw(){unview();closeCam();cur=moving=null;const v=$('#view'),h=$('#hd'),top=v.scrollTop;
  $('#nav').hidden=!P;
  if(!P){closePlan();h.innerHTML=`<div class="bar"><b>Zdjęcia robót zanikowych</b><small>${VER}</small></div>`;
    v.innerHTML=`<div class="pad"><h1>Projekty</h1><p class="mut">${phone?'Dane są zapisane tylko w tej aplikacji i w folderze Pobrane/Zanikowe. Odinstalowanie aplikacji usuwa projekty, a folder zostaje.':'Dane są zapisane tylko w tej przeglądarce. Wyczyszczenie danych Chrome je usuwa.'}</p><p id="net" style="font-weight:700"></p><p class="mut" id="use"></p>${projects.map(p=>`<div class="row"><button class="t" data-a="openp" data-id="${E(p.id)}">${E(p.name)}</button><small>${plB(p.buildings.length)}</small></div>`).join('')}<button class="b y w" data-a="newp" style="margin-top:18px">Nowy projekt</button><button class="b w" data-a="restore" style="margin-top:10px">Odtwórz z kopii ZIP</button></div>`;netState();return}
  $('#nav').innerHTML=[['str','Struktura'],['plan','Rzut'],['exp','Eksport']].map(t=>`<button data-tab="${t[0]}" aria-current="${U.tab===t[0]}">${t[1]}</button>`).join('');
  h.innerHTML=`<div class="bar"><button class="t" data-a="projects" aria-label="Lista projektów" style="text-decoration:none">‹ ${E(P.name)}</button>${U.tab==='plan'&&slots[sid()]?.pdf?'<button class="t" data-a="pinfo" style="font-weight:500">O rzucie</button>':''}</div>${U.tab==='plan'?selects():''}`;
  if(U.tab==='plan'){v.style.overflow='hidden';
    if(!slots[sid()]?.pdf){closePlan();v.innerHTML=`<div class="empty"><b>${E(ins().n)}, bud. ${E(bld().n)}, kondygnacja ${E(lab(U.k))}</b><span class="mut">Nie ma tu jeszcze rzutu.</span><button class="b y" data-a="pdf" data-s="${E(sid())}">Podepnij PDF</button></div>`;return}
    v.innerHTML=`<div id="stage"><canvas id="scr"></canvas><div id="dots"></div></div><div id="info" role="status" hidden></div><div class="zoom"><button class="sq" data-a="zi" aria-label="Przybliż">+</button><button class="sq" data-a="zo" aria-label="Oddal">−</button><button class="sq s" data-a="fit">Cały</button></div><div id="sheet"></div>`;
    gestures($('#stage'));openPlan();return}
  closePlan();v.style.overflow='auto';if(U.tab==='exp'){v.innerHTML=exHtml();folderState();v.scrollTop=top;return}
  const step=(b,q,t)=>`<div class="row" style="border:0;padding:3px 0"><span>${t}</span><button class="sq" data-a="step" data-b="${E(b.id)}" data-q="${q}" data-d="-1" aria-label="${t}: mniej">−</button><span class="num">${b[q]}</span><button class="sq" data-a="step" data-b="${E(b.id)}" data-q="${q}" data-d="1" aria-label="${t}: więcej">+</button></div>`;
  v.innerHTML=`<div class="pad"><h2 style="margin-top:0">Budynki</h2>${P.buildings.map(b=>`<div class="bud"><div class="bar"><button class="t" data-a="renb" data-b="${E(b.id)}">Budynek ${E(b.n)}</button>${P.buildings.length>1?`<button class="b r" data-a="delb" data-b="${E(b.id)}">Usuń</button>`:''}</div>${step(b,'up','Nadziemne (z parterem)')}${step(b,'dn','Podziemne')}<small>${floors(b).reverse().map(k=>E(lab(k))).join(', ')}</small></div>`).join('')}
<button class="b" data-a="addb">Dodaj budynek</button>
<h2>Instalacje</h2>${P.inst.map(i=>`<div class="row"><button class="t" data-a="reni" data-i="${E(i.id)}">${E(i.n)}</button>${P.inst.length>1?`<button class="b r" data-a="deli" data-i="${E(i.id)}">Usuń</button>`:''}</div>`).join('')}<button class="b" data-a="addi" style="margin-top:12px">Dodaj instalację</button>
<h2>Rzuty PDF</h2>${selects()}${P.inst.map(i=>{const s=sid(U.b,U.k,i.id),x=slots[s]?.pdf;return`<div class="row"><span><b>${E(i.n)}</b><br><small style="overflow-wrap:anywhere">${x?E(x.name)+(x.pages>1?`, str. ${x.page}`:'')+' · '+plPts(at(s).length)+', '+plZ(at(s).reduce((n,p)=>n+shotsOf(p).length,0)):'brak rzutu'}</small></span>${x?`<button class="b y" data-a="show" data-i="${E(i.id)}">Otwórz</button>`:''}<button class="b" data-a="pdf" data-s="${E(s)}">${x?'Zmień':'Podepnij'}</button></div>`}).join('')}
${binHtml()}${!phone&&navigator.mediaDevices?.getUserMedia?`<h2>Aparat</h2><label class="opt"><input type="checkbox" id="xcam" ${U.cam?'checked':''}><span>Aparat w aplikacji<small>Włącz, jeśli telefon zamyka stronę podczas robienia zdjęcia. Jakość zdjęć może być niższa niż ze zwykłego aparatu.</small></span></label>`:''}<h2>Projekt</h2><div class="two"><button class="b" data-a="renp">Zmień nazwę</button><button class="b r" data-a="delproj">Usuń projekt</button></div></div>`;v.scrollTop=top}

/* ---------- akcje ---------- */
const B=e=>P.buildings.find(b=>b.id===e.dataset.b),I=e=>P.inst.find(i=>i.id===e.dataset.i);
const mid=f=>{zoom(f,V.W/2,V.H/2);settle()};
const act={
  undo(){const f=undo;undo=null;$('#toast').hidden=true;f?.()},
  async newp(){const n=await askName('Nazwa projektu','',projects.map(p=>p.name),'Utwórz');if(!n)return;
    const p={id:uid(),name:n,t:Date.now(),buildings:[{id:uid(),n:'A',up:1,dn:0}],inst:['WOD-KAN','WENTYLACJA','KLIMATYZACJA'].map(x=>({id:uid(),n:x}))};
    if(!await safe(()=>tx(['projects'],o=>{o.put(p)})))return;projects.push(p);U.tab='str';await load(p.id);draw()},
  async openp(e){await load(e.dataset.id);draw();remind()},
  projects(){P=null;U.pid=null;keepU();draw();$('#view').style.overflow='auto';$('#view').scrollTop=0},
  async renp(){const n=await askName('Nazwa projektu',P.name,projects.map(p=>p.name));if(n){P.name=n;await saveP();draw()}},
  async delproj(){const c=content(()=>true),v=await ask({title:`Usunąć projekt ${P.name}?`,text:whatGone(c)+' '+lastCopy(),ok:'Usuń projekt',danger:true});if(!v)return;
    const id=P.id;if(!await safe(()=>tx(ALL,(...o)=>{o[0].delete(id);purge(c,o)})))return;
    projects=projects.filter(p=>p.id!==id);act.projects()},
  async addb(){const used=P.buildings.map(b=>b.n),d=[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find(x=>!used.includes(x))||'',n=await askName('Oznaczenie budynku',d,[...used],'Dodaj');
    if(n){if(used.includes(n))return toast(`Nazwa „${n}” już istnieje.`);const l=P.buildings.at(-1);P.buildings.push({id:uid(),n,up:l.up,dn:l.dn});await saveP();draw()}},
  async renb(e){const b=B(e),n=await askName('Oznaczenie budynku',b.n,P.buildings.map(x=>x.n));if(n){b.n=n;await saveP();draw()}},
  delb(e){const b=B(e);return removePart('budynek '+b.n,k=>k[1]===b.id,()=>P.buildings=P.buildings.filter(x=>x.id!==b.id))},
  async step(e){const b=B(e),q=e.dataset.q,d=+e.dataset.d,n=b[q]+d;if(n<(q==='up'?1:0)||n>60)return;
    if(d>0){b[q]=n;await saveP();draw();return}
    const k=q==='up'?b.up-1:-b.dn;await removePart(`kondygnacja ${lab(k)} w budynku ${b.n}`,x=>x[1]===b.id&&+x[2]===k,()=>B(e)[q]=n)},
  async addi(){const n=await askName('Nazwa instalacji','',P.inst.map(x=>x.n),'Dodaj');if(n){P.inst.push({id:uid(),n:n.toUpperCase()});await saveP();draw()}},
  async reni(e){const i=I(e),n=await askName('Nazwa instalacji',i.n,P.inst.map(x=>x.n));if(n){i.n=n.toUpperCase();await saveP();draw()}},
  deli(e){const i=I(e);return removePart('instalacja '+i.n,k=>k[3]===i.id,()=>P.inst=P.inst.filter(x=>x.id!==i.id))},
  pdf(e){pick(e.dataset.s)},show(e){U.i=e.dataset.i;U.tab='plan';keepU();draw()},
  zi:()=>mid(1.6),zo:()=>mid(1/1.6),fit,
  close(){cur=null;refresh()},nomove(){moving=null;refresh()},move(){moving=cur;cur=null;refresh()},
  async addp(){const s=sid(),c=cur;if(!c||c.no)return;cur=null;const rec={...slots[s],seq:(slots[s].seq||0)+1},p={id:uid(),pid:P.id,slot:s,no:rec.seq,x:c.x,y:c.y,t:Date.now(),room:c.room||'',desc:c.desc||'',seq:0};
    if(await safe(()=>tx(['slots','points'],(a,b)=>{a.put(rec);b.put(p)}))){slots[s]=rec;pts.push(p);toast(`Punkt ${n3(p.no)} postawiony`)}refresh()},
  exzip(){return doExport(false)},exdir(){return doExport(true)},backup(){return doBackup()},restore(){const f=$('#zip');f.value='';f.click()},
  cam(){return inCam()?openCam():shoot('cam')},camoff(){closeCam()},camshot(){return camShot()},
  async camlight(){const t=stream?.getVideoTracks()[0],b=$('#clight'),on=b.getAttribute('aria-pressed')!=='true';if(!t)return;await t.applyConstraints({advanced:[{torch:on}]});b.setAttribute('aria-pressed',on)},
  pickdir(){return pickDir()},resumedir(){return resumeDir()},gal(){shoot('gal')},
  view(e){return view(phs.find(f=>f.id===e.dataset.id))},unview(){unview()},
  prev(){const l=shotsOf(pts.find(p=>p.id===seen1.point));return view(l[l.indexOf(seen1)-1])},next(){const l=shotsOf(pts.find(p=>p.id===seen1.point));return view(l[l.indexOf(seen1)+1])},
  async delf(){const f=seen1,p=pts.find(x=>x.id===f.point);unview();if(await safe(()=>setDel('photos',f,Date.now())))toast(`Zdjęcie ${n3(p.no)}-${f.no} jest w koszu`,()=>safe(()=>setDel('photos',f)).then(refresh));refresh()},
  async backp(e){const p=pts.find(x=>x.id===e.dataset.id);if(await safe(()=>setDel('points',p)))toast(`Punkt ${n3(p.no)} przywrócony`);draw()},
  async backf(e){const f=phs.find(x=>x.id===e.dataset.id);if(await safe(()=>setDel('photos',f)))toast('Zdjęcie przywrócone');draw()},
  async empty(){const p=binP(),ids=new Set(p.map(x=>x.id)),f=phs.filter(x=>x.del||ids.has(x.point));if(!await ask({title:'Opróżnić kosz?',text:`Zostanie trwale usunięte: ${plPts(p.length)} i ${plZ(f.length)}. Tego nie da się cofnąć.${stays()}`,ok:'Usuń trwale',danger:true}))return;
    if(await safe(()=>tx(['points','photos','shots'],(a,b,c)=>{for(const x of p)a.delete(x.id);for(const x of f){b.delete(x.id);c.delete(x.id)}}))){pts=pts.filter(x=>!p.includes(x));phs=phs.filter(x=>!f.includes(x))}draw()},
  async delp(){const p=cur;cur=null;if(await safe(()=>setDel('points',p,Date.now())))toast(`Punkt ${n3(p.no)} jest w koszu`,()=>safe(()=>setDel('points',p)).then(refresh));refresh()},
  pinfo(){const x=slots[sid()].pdf,mm=v=>Math.round(v*25.4/72);ask({title:'O rzucie',text:`${x.name}, ${(x.size/1048576).toFixed(1).replace('.',',')} MB, arkusz ${mm(V.w)} × ${mm(V.h)} mm. Otwarcie: ${(V.ms/1000).toFixed(1).replace('.',',')} s, ostatnie wyostrzenie: ${(V.dms/1000).toFixed(1).replace('.',',')} s. Chrome ${navigator.userAgent.match(/Chrome\/(\d+)/)?.[1]||'?'}, ${VER}.`,ok:'Zamknij',single:true})}};
let working=false;
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||b.closest('dialog'))return;
  if(b.dataset.tab){if(U.tab!==b.dataset.tab){U.tab=b.dataset.tab;keepU();$('#view').scrollTop=0;draw()}return}
  const f=act[b.dataset.a];if(!f||working)return;working=true;try{await f(b)}catch(x){console.error(x);toast('Błąd: '+(x?.message||x))}finally{working=false}});
document.addEventListener('change',async e=>{const t=e.target;if(t.id==='sb')U.b=t.value;else if(t.id==='sk')U.k=+t.value;else if(t.id==='si')U.i=t.value;else{exChange(t);return}fixU();draw()});
new ResizeObserver(()=>{if(U.tab!=='plan'||!$('#stage'))return;const w=V.W,h=V.H;size();if(V.w&&(w!==V.W||h!==V.H)){V.x+=(V.W-w)/2;V.y+=(V.H-h)/2;clamp();paintNow();settle()}}).observe($('#view'));

/* ---------- praca bez zasięgu ---------- */
// Działa tylko w wersji pod własnym adresem. W podglądzie Claude strona zawsze wymaga internetu przy otwieraniu.
let offline=null;const own=!phone&&self===top&&'serviceWorker'in navigator&&isSecureContext;
function netState(){navigator.storage?.estimate?.().then(async q=>{const e=$('#use'),keep=await navigator.storage.persisted?.();if(e)e.textContent=`Zajęte: ${(q.usage/1048576).toFixed(0)} MB. ${keep?'Telefon nie usunie danych sam.':'Przy braku miejsca telefon może usunąć dane.'}`}).catch(()=>{});const e=$('#net');if(e)e.textContent=phone?'Działa bez zasięgu i nie ma dostępu do internetu.':!own?'Ta wersja wymaga internetu przy otwieraniu.':offline===true?'Gotowa do pracy bez zasięgu.':offline===false?'Nie udało się przygotować pracy bez zasięgu. Odśwież stronę przy dobrym internecie.':'Przygotowuję pracę bez zasięgu…'}
if(own){const l=document.createElement('link');l.rel='manifest';l.href='manifest.json';document.head.append(l);
  navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(g=>{g.addEventListener('updatefound',()=>{const w=g.installing;if(w&&navigator.serviceWorker.controller)w.addEventListener('statechange',()=>{if(w.state==='activated')toast('Jest nowa wersja aplikacji.',()=>location.reload(),'Odśwież')})});return navigator.serviceWorker.ready}).then(()=>offline=true,e=>{console.error(e);offline=!!navigator.serviceWorker.controller}).then(netState)}

// Przycisk Wstecz w aplikacji Android. Zwraca true, gdy coś zamknął.
if(phone)window.wstecz=()=>{const d=$('#prog').open?$('#prog'):$('#dlg').open?$('#dlg'):null;if(d){if(d.dispatchEvent(new Event('cancel',{cancelable:true})))d.close();return true}
  if(!$('#photo').hidden){unview();return true}if(moving||cur){moving=cur=null;refresh();return true}return false};

/* ---------- start ---------- */
try{await open();projects=(await get('projects',o=>o.getAll())).sort((a,b)=>a.t-b.t);
  try{U={...U,...JSON.parse(localStorage.getItem('zanikowe-ui')||'{}')}}catch{}
  await loadDir();await sweep();if(U.pid)await load(U.pid);draw();remind();
  if(phone)await fromCamera();else if(localStorage.getItem('zanikowe-aparat')){mark(null);toast('Telefon zamknął stronę w czasie robienia zdjęcia. Ostatnie zdjęcie się nie zapisało. Możesz użyć aparatu wbudowanego w aplikację.',...(U.cam?[]:[()=>{U.cam=true;keepU();toast('Od teraz zdjęcia robi aparat w aplikacji. Możesz to zmienić w zakładce Struktura.')},'Zmień aparat']))}
}catch(e){console.error(e);$('#view').innerHTML=`<div class="pad"><h1>Nie można zapisać danych</h1><p>Ta przeglądarka blokuje pamięć strony (${E(e?.message||e)}). Otwórz adres w zwykłej karcie Chrome, nie w trybie incognito.</p></div>`}
