// Zdjęcia robót zanikowych, etap 1: struktura, rzuty PDF, punkty.
// Dane leżą wyłącznie w IndexedDB tej przeglądarki. Punkty zapisane są jako ułamek szerokości i wysokości arkusza.
const VER='etap 1, wersja 2';
const $=q=>document.querySelector(q),E=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const uid=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const n3=n=>String(n).padStart(3,'0'),clean=s=>s.trim().replace(/[\\/:*?"<>|]+/g,'-').replace(/\s+/g,' ').slice(0,60);
const when=t=>new Date(t).toLocaleString('pl-PL',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});

/* ---------- baza ---------- */
let db;
const open=()=>new Promise((ok,no)=>{const r=indexedDB.open('zanikowe',2);
  r.onupgradeneeded=()=>{const d=r.result,has=d.objectStoreNames;if(!has.contains('projects'))d.createObjectStore('projects',{keyPath:'id'});
    for(const s of['slots','files','points','cache'])if(!has.contains(s))d.createObjectStore(s,{keyPath:'id'}).createIndex('pid','pid')};
  r.onsuccess=()=>{db=r.result;db.onversionchange=()=>db.close();ok()};r.onerror=()=>no(r.error)});
// Jedna transakcja na całą zmianę: albo zapisze się wszystko, albo nic.
const tx=(stores,fn,mode='readwrite')=>new Promise((ok,no)=>{const t=db.transaction(stores,mode);let out;
  t.oncomplete=()=>ok(out);t.onerror=t.onabort=()=>no(t.error||new Error('zapis przerwany'));
  out=fn(...stores.map(s=>t.objectStore(s)))});
const get=(s,f)=>new Promise((ok,no)=>{const r=f(db.transaction(s).objectStore(s));r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
async function safe(fn){try{await fn();return true}catch(e){console.error(e);
  toast(e?.name==='QuotaExceededError'?'Brak miejsca w pamięci telefonu. Zmiana nie została zapisana.':'Nie udało się zapisać zmiany: '+(e?.message||e));return false}}

/* ---------- stan ---------- */
let P=null,projects=[],slots={},pts=[]; // slots[id]={id,pid,seq,pdf:{name,size,page,pages}}
let U={pid:null,b:null,k:0,i:null,tab:'str'};
const keepU=()=>{try{localStorage.setItem('zanikowe-ui',JSON.stringify(U))}catch{}};
const sid=(b=U.b,k=U.k,i=U.i)=>[P.id,b,k,i].join('|');
const lab=k=>k===0?P.ground:k>0?'+'+k:String(k);
const floors=b=>Array.from({length:b.up+b.dn},(_,i)=>b.up-1-i);
const bld=()=>P.buildings.find(b=>b.id===U.b),ins=()=>P.inst.find(i=>i.id===U.i);
const at=s=>pts.filter(p=>p.slot===s);
function fixU(){if(!bld())U.b=P.buildings[0].id;if(!ins())U.i=P.inst[0].id;if(!floors(bld()).includes(U.k))U.k=0;keepU()}
async function load(id){P=projects.find(p=>p.id===id)||null;slots={};pts=[];if(!P)return;
  for(const s of await get('slots',o=>o.index('pid').getAll(id)))slots[s.id]=s;
  pts=await get('points',o=>o.index('pid').getAll(id));U.pid=id;fixU()}
const saveP=()=>safe(()=>tx(['projects'],o=>{o.put(P)}));

/* ---------- komunikaty ---------- */
let tm,undo;
function toast(t,fn){undo=fn;clearTimeout(tm);const e=$('#toast');e.innerHTML=`<span>${E(t)}</span>${fn?'<button class="b y" data-a="undo">Cofnij</button>':''}`;e.hidden=false;tm=setTimeout(()=>e.hidden=true,fn?7000:4500)}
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
const plPts=n=>n===1?'1 punkt':n%10>1&&n%10<5&&!(n%100>11&&n%100<15)?n+' punkty':n+' punktów';
const plB=n=>n===1?'1 budynek':n%10>1&&n%10<5&&!(n%100>11&&n%100<15)?n+' budynki':n+' budynków';
function content(test){const s=Object.values(slots).filter(x=>test(x.id.split('|'))),ids=new Set(s.map(x=>x.id));return{ids:[...ids],pdf:s.filter(x=>x.pdf).length,p:pts.filter(p=>ids.has(p.slot))}}
async function wipe(c,change){const before=structuredClone(P);change();
  const ok=await safe(()=>tx(['projects','slots','files','points','cache'],(o,s,f,p,c2)=>{o.put(P);for(const i of c.ids){s.delete(i);f.delete(i);c2.delete(i)}for(const x of c.p)p.delete(x.id)}));
  if(!ok){Object.assign(P,before);return}for(const i of c.ids)delete slots[i];const d=new Set(c.p.map(x=>x.id));pts=pts.filter(x=>!d.has(x.id));fixU();draw()}
async function removePart(what,test,change){const c=content(test);
  if((c.pdf||c.p.length)&&!await ask({title:`Usunąć: ${what}?`,text:`Znikną też podpięte rzuty (${c.pdf}) i ${plPts(c.p.length)}. Tego nie da się cofnąć.`,ok:'Usuń',danger:true}))return;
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
// Dwie warstwy: cały arkusz w średniej jakości (#base) i ostry wycinek widocznego fragmentu (#det).
// W czasie gestu tylko przesuwamy gotowe obrazy, a rysowanie jest wstrzymane.
const V={slot:null,x:0,y:0,s:1,w:0,h:0,W:0,H:0,doc:null,page:null,tok:0,busy:false,det:null,job:null,held:[],baseS:0,ms:0,dms:0};
let cur=null,moving=null,raf=0,idle=0;
const DPR=()=>Math.min(devicePixelRatio||1,2.5);
const sleepers=()=>{const h=V.held;V.held=[];h.forEach(f=>f())};
const hold=t=>{t.onContinue=c=>V.busy?V.held.push(c):c()};
function closePlan(){V.tok++;clearTimeout(idle);V.job?.task.cancel();V.job=null;V.det=null;V.held=[];V.busy=false;V.doc?.loadingTask.destroy();V.doc=V.page=V.bb=null;V.w=0;V.slot=null;V.baseS=0}
const paint=()=>{raf||=requestAnimationFrame(()=>{raf=0;paintNow()})};
function paintNow(){const b=$('#base');if(!b||!V.w)return;
  if(V.baseS)b.style.transform=`translate(${V.x}px,${V.y}px) scale(${V.s/V.baseS})`;
  if(V.det)V.det.c.style.transform=`translate(${V.x+V.det.x*V.s}px,${V.y+V.det.y*V.s}px) scale(${V.s/V.det.s})`;
  for(const e of document.querySelectorAll('.pt'))e.style.transform=`translate(${V.x+e.dataset.x*V.w*V.s}px,${V.y+e.dataset.y*V.h*V.s}px)`}
function clamp(){const m=60;V.x=Math.min(V.W-m,Math.max(m-V.w*V.s,V.x));V.y=Math.min(V.H-m,Math.max(m-V.h*V.s,V.y))}
const fitS=()=>Math.min(V.W/V.w,V.H/V.h);
function fit(){V.s=fitS()*.97;V.x=(V.W-V.w*V.s)/2;V.y=(V.H-V.h*V.s)/2;paint();settle()}
function zoom(f,cx,cy){const s=Math.min(12,Math.max(fitS()*.7,V.s*f)),q=s/V.s;V.x=cx-(cx-V.x)*q;V.y=cy-(cy-V.y)*q;V.s=s;clamp();paint()}
function settle(){clearTimeout(idle);idle=setTimeout(sharpen,140)}
const seen=()=>({x0:Math.max(0,-V.x/V.s),y0:Math.max(0,-V.y/V.s),x1:Math.min(V.w,(V.W-V.x)/V.s),y1:Math.min(V.h,(V.H-V.y)/V.s)});
const covers=(d,r)=>d&&Math.abs(d.s/(V.s*DPR())-1)<.02&&d.x<=r.x0+.01&&d.y<=r.y0+.01&&d.x+d.w>=r.x1-.01&&d.y+d.h>=r.y1-.01;
async function sharpen(){if(!V.page||!V.baseS||V.busy)return;const r=seen(),S=V.s*DPR();if(r.x1<=r.x0||r.y1<=r.y0)return;
  if(S<=V.baseS*1.05){V.job?.task.cancel();V.job=null;V.det?.c.remove();V.det=null;return}
  if(covers(V.det,r)||covers(V.job,r))return;
  V.job?.task.cancel();V.held=[];
  const mx=(r.x1-r.x0)*.2,my=(r.y1-r.y0)*.2,x=Math.max(0,r.x0-mx),y=Math.max(0,r.y0-my),w=Math.min(V.w,r.x1+mx)-x,h=Math.min(V.h,r.y1+my)-y;
  const c=document.createElement('canvas');c.width=Math.ceil(w*S);c.height=Math.ceil(h*S);
  const bb=V.bb,a=x/V.w,b=y/V.h,a2=(x+w)/V.w,b2=(y+h)/V.h,t0=performance.now();
  const task=V.page.render({canvas:c,viewport:V.page.getViewport({scale:S,offsetX:-x*S,offsetY:-y*S}),background:'#fff',
    ...(bb?{operationsFilter:i=>!bb.isEmpty(i)&&bb.minX(i)<=a2&&bb.maxX(i)>=a&&bb.minY(i)<=b2&&bb.maxY(i)>=b}:{})});
  hold(task);const job=V.job={task,c,x,y,w,h,s:S};
  try{await task.promise}catch(e){if(e?.name!=='RenderingCancelledException')console.error(e);if(V.job===job)V.job=null;return}
  if(V.job!==job)return;V.job=null;V.dms=performance.now()-t0;V.det?.c.remove();V.det=job;$('#base')?.after(c);paint()}
// Zapamiętany obraz rzutu i położenie jego elementów (po 4 bajty: minX, minY, maxX, maxY; pusty element ma min > max).
const packBB=bb=>{const n=bb.length,a=new Uint8Array(n*4);for(let i=0;i<n;i++)a.set(bb.isEmpty(i)?[255,255,0,0]:[bb.minX(i)*256,bb.minY(i)*256,bb.maxX(i)*256-1,bb.maxY(i)*256-1],i*4);return a};
const readBB=a=>({length:a.length/4,isEmpty:i=>a[i*4]>a[i*4+2],minX:i=>a[i*4]/256,minY:i=>a[i*4+1]/256,maxX:i=>(a[i*4+2]+1)/256,maxY:i=>(a[i*4+3]+1)/256});
async function openPlan(){const s=sid(),tok=(closePlan(),V.tok),info=t=>{const e=$('#info');if(e){e.hidden=!t;e.textContent=t||''}},off=()=>tok!==V.tok;
  V.slot=s;info('Wczytuję rzut…');const t0=performance.now();let shown=false;
  try{const m=await pdfjs();let k=await get('cache',o=>o.get(s)).catch(()=>null);if(off())return;if(k&&k.lib!==m.version)k=null;
    const f=await get('files',o=>o.get(s));if(off())return;if(!f)throw new Error('brak pliku w pamięci przeglądarki');
    if(k)try{const im=await createImageBitmap(k.img);if(off())return;const c=$('#base');V.w=k.w;V.h=k.h;size();c.width=im.width;c.height=im.height;c.getContext('2d').drawImage(im,0,0);im.close();
      V.baseS=c.width/V.w;fit();dots();shown=true;V.ms=performance.now()-t0;info('Doczytuję szczegóły…')}catch(e){console.warn(e);k=null}
    const doc=await openPdf(await f.data.arrayBuffer());if(off()){doc.loadingTask.destroy();return}
    V.doc=doc;const page=await doc.getPage(Math.min(slots[s].pdf.page,doc.numPages));if(off())return;
    if(k){V.bb=readBB(k.bb);const c1=document.createElement('canvas');c1.width=c1.height=1;await page.render({canvas:c1,viewport:page.getViewport({scale:.01}),operationsFilter:()=>false}).promise;if(off())return;V.page=page;info('');sharpen();return}
    const vp=page.getViewport({scale:1});V.w=vp.width;V.h=vp.height;size();fit();dots();
    info('Pierwsze otwarcie: rysuję rzut…');const S=Math.min(Math.sqrt(7e6/(V.w*V.h)),4096/Math.max(V.w,V.h),4),c=$('#base');
    c.width=Math.round(V.w*S);c.height=Math.round(V.h*S);V.baseS=S;paint();
    const task=page.render({canvas:c,viewport:page.getViewport({scale:S}),background:'#fff',recordOperations:true});hold(task);await task.promise;
    if(off())return;V.page=page;V.bb=page.recordedBBoxes;V.ms=performance.now()-t0;info('');settle();
    const pid=P.id,w=V.w,h=V.h,bb=V.bb;if(bb)c.toBlob(img=>{if(img&&!off()&&slots[s]?.pdf)tx(['cache'],o=>{o.put({id:s,pid,w,h,img,bb:packBB(bb),lib:m.version})}).catch(e=>console.warn('pamięć rzutu',e))},'image/png')
  }catch(e){if(off())return;console.error(e);info((shown?'Szczegóły niedostępne: ':'Nie udało się pokazać rzutu: ')+(e?.message||e))}}
function size(){const r=$('#stage')?.getBoundingClientRect();if(!r)return;V.W=r.width;V.H=r.height}
function dots(){const l=$('#dots');if(!l)return;l.innerHTML=[...at(sid()),...(cur&&!cur.no?[cur]:[])].map(p=>`<div class="pt${p===cur||p===moving?' on':''}" data-x="${+p.x}" data-y="${+p.y}">${p.no?+p.no:'+'}</div>`).join('');paintNow()}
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
  cur=hit||{x,y};$('#toast').hidden=true;refresh();reveal(cur)}
const putPoint=async(p,ch)=>{const n={...p,...ch};if(!await safe(()=>tx(['points'],o=>{o.put(n)})))return false;Object.assign(p,ch);return true};
const refresh=()=>{sheet();dots()};
function sheet(){const o=$('#sheet');if(!o)return;
  o.innerHTML=moving?`<div class="sheet"><b>Dotknij nowego miejsca punktu ${n3(moving.no)}</b><button class="b" data-a="nomove">Anuluj</button></div>`
  :!cur?'':cur.no?`<div class="sheet"><div class="bar"><span><b>Punkt ${n3(cur.no)}</b><br><small>${when(cur.t)}</small></span><button class="b" data-a="close">Zamknij</button></div><div class="two"><button class="b" data-a="move">Przesuń</button><button class="b r" data-a="delp">Usuń</button></div></div>`
  :`<div class="sheet"><span><b>Nowy punkt</b><br><small>Dotknij obok, żeby poprawić miejsce.</small></span><div class="two"><button class="b" data-a="close">Anuluj</button><button class="b y" data-a="addp">Postaw punkt</button></div></div>`}

/* ---------- ekrany ---------- */
const opt=(a,v)=>a.map(([k,t])=>`<option value="${E(k)}" ${String(k)===String(v)?'selected':''}>${E(t)}</option>`).join('');
function selects(){const mark=(b,k,i)=>slots[sid(b,k,i)]?.pdf?'':' (brak rzutu)';
  return`<div class="sel"><select id="sb" aria-label="Budynek">${opt(P.buildings.map(b=>[b.id,'Bud. '+b.n]),U.b)}</select><select id="sk" aria-label="Kondygnacja">${opt(floors(bld()).map(k=>[k,lab(k)+(U.tab==='plan'?mark(U.b,k,U.i):'')]),U.k)}</select>${U.tab==='plan'?`<select id="si" aria-label="Instalacja">${opt(P.inst.map(i=>[i.id,i.n+mark(U.b,U.k,i.id)]),U.i)}</select>`:''}</div>`}
function draw(){cur=moving=null;const v=$('#view'),h=$('#hd'),top=v.scrollTop;
  $('#nav').hidden=!P;
  if(!P){closePlan();h.innerHTML=`<div class="bar"><b>Zdjęcia robót zanikowych</b><small>${VER}</small></div>`;
    v.innerHTML=`<div class="pad"><h1>Projekty</h1><p class="mut">Dane są zapisane tylko w tej przeglądarce. Wyczyszczenie danych Chrome je usuwa.</p><p id="net" style="font-weight:700"></p>${projects.map(p=>`<div class="row"><button class="t" data-a="openp" data-id="${E(p.id)}">${E(p.name)}</button><small>${plB(p.buildings.length)}</small></div>`).join('')}<button class="b y w" data-a="newp" style="margin-top:18px">Nowy projekt</button></div>`;netState();return}
  $('#nav').innerHTML=[['str','Struktura'],['plan','Rzut']].map(t=>`<button data-tab="${t[0]}" aria-current="${U.tab===t[0]}">${t[1]}</button>`).join('');
  h.innerHTML=`<div class="bar"><button class="t" data-a="projects" aria-label="Lista projektów" style="text-decoration:none">‹ ${E(P.name)}</button>${U.tab==='plan'&&slots[sid()]?.pdf?'<button class="t" data-a="pinfo" style="font-weight:500">O rzucie</button>':''}</div>${U.tab==='plan'?selects():''}`;
  if(U.tab==='plan'){v.style.overflow='hidden';
    if(!slots[sid()]?.pdf){closePlan();v.innerHTML=`<div class="empty"><b>${E(ins().n)}, bud. ${E(bld().n)}, kondygnacja ${E(lab(U.k))}</b><span class="mut">Nie ma tu jeszcze rzutu.</span><button class="b y" data-a="pdf" data-s="${E(sid())}">Podepnij PDF</button></div>`;return}
    v.innerHTML=`<div id="stage"><canvas id="base" width="1" height="1"></canvas><div id="dots"></div></div><div id="info" role="status" hidden></div><div class="zoom"><button class="sq" data-a="zi" aria-label="Przybliż">+</button><button class="sq" data-a="zo" aria-label="Oddal">−</button><button class="sq s" data-a="fit">Cały</button></div><div id="sheet"></div>`;
    gestures($('#stage'));openPlan();return}
  closePlan();v.style.overflow='auto';
  const step=(b,q,t)=>`<div class="row" style="border:0;padding:3px 0"><span>${t}</span><button class="sq" data-a="step" data-b="${E(b.id)}" data-q="${q}" data-d="-1" aria-label="${t}: mniej">−</button><span class="num">${b[q]}</span><button class="sq" data-a="step" data-b="${E(b.id)}" data-q="${q}" data-d="1" aria-label="${t}: więcej">+</button></div>`;
  v.innerHTML=`<div class="pad"><h2 style="margin-top:0">Budynki</h2>${P.buildings.map(b=>`<div class="bud"><div class="bar"><button class="t" data-a="renb" data-b="${E(b.id)}">Budynek ${E(b.n)}</button>${P.buildings.length>1?`<button class="b r" data-a="delb" data-b="${E(b.id)}">Usuń</button>`:''}</div>${step(b,'up','Nadziemne (z parterem)')}${step(b,'dn','Podziemne')}<small>${floors(b).reverse().map(k=>E(lab(k))).join(', ')}</small></div>`).join('')}
<button class="b" data-a="addb">Dodaj budynek</button>
<div class="row" style="margin-top:14px"><span>Oznaczenie parteru</span><select id="ground" aria-label="Oznaczenie parteru" style="width:130px">${opt([['0','0'],['PARTER','PARTER']],P.ground)}</select></div>
<h2>Instalacje</h2>${P.inst.map(i=>`<div class="row"><button class="t" data-a="reni" data-i="${E(i.id)}">${E(i.n)}</button>${P.inst.length>1?`<button class="b r" data-a="deli" data-i="${E(i.id)}">Usuń</button>`:''}</div>`).join('')}<button class="b" data-a="addi" style="margin-top:12px">Dodaj instalację</button>
<h2>Rzuty PDF</h2>${selects()}${P.inst.map(i=>{const s=sid(U.b,U.k,i.id),x=slots[s]?.pdf;return`<div class="row"><span><b>${E(i.n)}</b><br><small style="overflow-wrap:anywhere">${x?E(x.name)+(x.pages>1?`, str. ${x.page}`:'')+' · '+plPts(at(s).length):'brak rzutu'}</small></span>${x?`<button class="b y" data-a="show" data-i="${E(i.id)}">Otwórz</button>`:''}<button class="b" data-a="pdf" data-s="${E(s)}">${x?'Zmień':'Podepnij'}</button></div>`}).join('')}
<h2>Projekt</h2><div class="two"><button class="b" data-a="renp">Zmień nazwę</button><button class="b r" data-a="delproj">Usuń projekt</button></div></div>`;v.scrollTop=top}

/* ---------- akcje ---------- */
const B=e=>P.buildings.find(b=>b.id===e.dataset.b),I=e=>P.inst.find(i=>i.id===e.dataset.i);
const mid=f=>{zoom(f,V.W/2,V.H/2);settle()};
const act={
  undo(){const f=undo;undo=null;$('#toast').hidden=true;f?.()},
  async newp(){const n=await askName('Nazwa projektu','',projects.map(p=>p.name),'Utwórz');if(!n)return;
    const p={id:uid(),name:n,ground:'0',t:Date.now(),buildings:[{id:uid(),n:'A',up:1,dn:0}],inst:['WOD-KAN','WENTYLACJA','KLIMATYZACJA'].map(x=>({id:uid(),n:x}))};
    if(!await safe(()=>tx(['projects'],o=>{o.put(p)})))return;projects.push(p);U.tab='str';await load(p.id);draw()},
  async openp(e){await load(e.dataset.id);draw()},
  projects(){P=null;U.pid=null;keepU();draw();$('#view').style.overflow='auto';$('#view').scrollTop=0},
  async renp(){const n=await askName('Nazwa projektu',P.name,projects.map(p=>p.name));if(n){P.name=n;await saveP();draw()}},
  async delproj(){const c=content(()=>true),v=await ask({title:`Usunąć projekt ${P.name}?`,text:`Znikną wszystkie rzuty (${c.pdf}) i ${plPts(pts.length)}. Tego nie da się cofnąć.`,ok:'Usuń projekt',danger:true});if(!v)return;
    const id=P.id;if(!await safe(()=>tx(['projects','slots','files','points','cache'],(o,s,f,p,c2)=>{o.delete(id);for(const i of c.ids){s.delete(i);f.delete(i);c2.delete(i)}for(const x of pts)p.delete(x.id)})))return;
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
  async addp(){const s=sid(),c=cur;if(!c||c.no)return;cur=null;const rec={...slots[s],seq:(slots[s].seq||0)+1},p={id:uid(),pid:P.id,slot:s,no:rec.seq,x:c.x,y:c.y,t:Date.now()};
    if(await safe(()=>tx(['slots','points'],(a,b)=>{a.put(rec);b.put(p)}))){slots[s]=rec;pts.push(p);toast(`Punkt ${n3(p.no)} postawiony`)}refresh()},
  async delp(){const p=cur;cur=null;if(await safe(()=>tx(['points'],o=>{o.delete(p.id)}))){pts=pts.filter(x=>x!==p);
      toast(`Punkt ${n3(p.no)} usunięty`,async()=>{if(await safe(()=>tx(['points'],o=>{o.put(p)}))){if(P?.id===p.pid)pts.push(p);refresh()}})}refresh()},
  pinfo(){const x=slots[sid()].pdf,mm=v=>Math.round(v*25.4/72);ask({title:'O rzucie',text:`${x.name}, ${(x.size/1048576).toFixed(1).replace('.',',')} MB, arkusz ${mm(V.w)} × ${mm(V.h)} mm. Otwarcie: ${(V.ms/1000).toFixed(1).replace('.',',')} s, ostatnie wyostrzenie: ${(V.dms/1000).toFixed(1).replace('.',',')} s. Chrome ${navigator.userAgent.match(/Chrome\/(\d+)/)?.[1]||'?'}, ${VER}.`,ok:'Zamknij',single:true})}};
let working=false;
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||b.closest('dialog'))return;
  if(b.dataset.tab){if(U.tab!==b.dataset.tab){U.tab=b.dataset.tab;keepU();$('#view').scrollTop=0;draw()}return}
  const f=act[b.dataset.a];if(!f||working)return;working=true;try{await f(b)}catch(x){console.error(x);toast('Błąd: '+(x?.message||x))}finally{working=false}});
document.addEventListener('change',async e=>{const t=e.target;if(t.id==='sb')U.b=t.value;else if(t.id==='sk')U.k=+t.value;else if(t.id==='si')U.i=t.value;else if(t.id==='ground'){P.ground=t.value;await saveP();return draw()}else return;fixU();draw()});
new ResizeObserver(()=>{if(U.tab!=='plan'||!$('#stage'))return;const w=V.W,h=V.H;size();if(V.w&&(w!==V.W||h!==V.H)){V.x+=(V.W-w)/2;V.y+=(V.H-h)/2;clamp();paint();settle()}}).observe($('#view'));

/* ---------- praca bez zasięgu ---------- */
// Działa tylko w wersji pod własnym adresem. W podglądzie Claude strona zawsze wymaga internetu przy otwieraniu.
let offline=null;const own=self===top&&'serviceWorker'in navigator&&isSecureContext;
function netState(){const e=$('#net');if(e)e.textContent=!own?'Ta wersja wymaga internetu przy otwieraniu.':offline===true?'Gotowa do pracy bez zasięgu.':offline===false?'Nie udało się przygotować pracy bez zasięgu. Odśwież stronę przy dobrym internecie.':'Przygotowuję pracę bez zasięgu…'}
if(own){const l=document.createElement('link');l.rel='manifest';l.href='manifest.json';document.head.append(l);
  navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(()=>navigator.serviceWorker.ready).then(()=>offline=true,e=>{console.error(e);offline=!!navigator.serviceWorker.controller}).then(netState)}

/* ---------- start ---------- */
try{await open();projects=(await get('projects',o=>o.getAll())).sort((a,b)=>a.t-b.t);
  try{U={...U,...JSON.parse(localStorage.getItem('zanikowe-ui')||'{}')}}catch{}
  if(U.pid)await load(U.pid);draw()
}catch(e){console.error(e);$('#view').innerHTML=`<div class="pad"><h1>Nie można zapisać danych</h1><p>Ta przeglądarka blokuje pamięć strony (${E(e?.message||e)}). Otwórz adres w zwykłej karcie Chrome, nie w trybie incognito.</p></div>`}
