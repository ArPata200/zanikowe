// Zapis i odczyt ZIP bez kompresji (zdjęcia i PDF-y są już skompresowane). Treść plików nie jest trzymana w pamięci operacyjnej:
// archiwum składa się z odwołań do plików zapisanych w telefonie. Powyżej 4 GB używany jest format ZIP64.
const T=new Uint32Array(256).map((_,n)=>{for(let k=0;k<8;k++)n=n&1?0xEDB88320^(n>>>1):n>>>1;return n});
export function crc32(a,c=0){c=~c;for(let i=0;i<a.length;i++)c=T[(c^a[i])&255]^(c>>>8);return~c>>>0}
const MAX=0xFFFFFFFF,enc=new TextEncoder;
const rec=(...f)=>{const b=new DataView(new ArrayBuffer(f.reduce((n,x)=>n+x[0],0)));let o=0;for(const[s,v]of f){s===2?b.setUint16(o,v,true):s===4?b.setUint32(o,v,true):b.setBigUint64(o,BigInt(v),true);o+=s}return b.buffer};
const dos=t=>{const d=new Date(t),y=d.getFullYear();return y<1980||y>2107||isNaN(d)?[0,33]:[d.getHours()<<11|d.getMinutes()<<5|d.getSeconds()>>1,(y-1980)<<9|(d.getMonth()+1)<<5|d.getDate()]};

export function zipWriter(){const parts=[],dir=[];let off=0,n=0;const push=(...x)=>{for(const p of x){parts.push(p);off+=p.size??p.byteLength}};
  return{async add(path,data,time){const name=enc.encode(path),blob=data instanceof Blob?data:new Blob([data]),crc=crc32(new Uint8Array(await blob.arrayBuffer())),[tm,dt]=dos(time),at=off,big=at>=MAX;
      push(rec([4,0x04034b50],[2,20],[2,0x800],[2,0],[2,tm],[2,dt],[4,crc],[4,blob.size],[4,blob.size],[2,name.length],[2,0]),name,blob);n++;
      dir.push(rec([4,0x02014b50],[2,big?45:20],[2,big?45:20],[2,0x800],[2,0],[2,tm],[2,dt],[4,crc],[4,blob.size],[4,blob.size],[2,name.length],[2,big?12:0],[2,0],[2,0],[2,0],[4,0],[4,big?MAX:at]),name);
      if(big)dir.push(rec([2,1],[2,8],[8,at]))},
    done(){const s=off;push(...dir);const len=off-s,z=off;
      if(s>=MAX||n>=65535)push(rec([4,0x06064b50],[8,44],[2,45],[2,45],[4,0],[4,0],[8,n],[8,n],[8,len],[8,s]),rec([4,0x07064b50],[4,0],[8,z],[4,1]));
      push(rec([4,0x06054b50],[2,0],[2,0],[2,Math.min(n,65535)],[2,Math.min(n,65535)],[4,Math.min(len,MAX)],[4,Math.min(s,MAX)],[2,0]));
      return new Blob(parts,{type:'application/zip'})}}}

// Zwraca mapę: ścieżka -> funkcja czytająca plik (sprawdza sumę kontrolną).
export async function readZip(file){const bad=()=>new Error('to nie jest prawidłowy plik ZIP albo plik jest niekompletny'),view=async(a,b)=>new DataView(await file.slice(a,b).arrayBuffer());
  const t0=Math.max(0,file.size-65557),t=await view(t0,file.size);let e=t.byteLength-22;while(e>=0&&t.getUint32(e,true)!==0x06054b50)e--;if(e<0)throw bad();
  let n=t.getUint16(e+10,true),len=t.getUint32(e+12,true),s=t.getUint32(e+16,true);
  if(e>=20&&t.getUint32(e-20,true)===0x07064b50){const z=Number(t.getBigUint64(e-12,true)),q=await view(z,z+56);if(q.byteLength<56||q.getUint32(0,true)!==0x06064b50)throw bad();n=Number(q.getBigUint64(32,true));len=Number(q.getBigUint64(40,true));s=Number(q.getBigUint64(48,true))}
  const d=await view(s,s+len),out=new Map,dec=new TextDecoder;if(d.byteLength!==len)throw bad();
  for(let i=0,o=0;i<n;i++){if(o+46>len||d.getUint32(o,true)!==0x02014b50)throw bad();
    const method=d.getUint16(o+10,true),crc=d.getUint32(o+16,true),nl=d.getUint16(o+28,true),xl=d.getUint16(o+30,true),cl=d.getUint16(o+32,true);
    let cs=d.getUint32(o+20,true),us=d.getUint32(o+24,true),at=d.getUint32(o+42,true);const name=dec.decode(new Uint8Array(d.buffer,o+46,nl)).replaceAll('\\','/');
    for(let x=o+46+nl,end=x+xl;x+4<=end;){const id=d.getUint16(x,true),l=d.getUint16(x+2,true);if(id===1){let y=x+4;const u=()=>{const v=Number(d.getBigUint64(y,true));y+=8;return v};if(us===MAX)us=u();if(cs===MAX)cs=u();if(at===MAX)at=u()}x+=4+l}
    o+=46+nl+xl+cl;if(name.endsWith('/'))continue;
    out.set(name,async()=>{const h=await view(at,at+30);if(h.byteLength<30||h.getUint32(0,true)!==0x04034b50)throw bad();const a=at+30+h.getUint16(26,true)+h.getUint16(28,true);let b=file.slice(a,a+cs);
      if(method===8)b=await new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();else if(method)throw new Error('nieobsługiwana kompresja: '+name);
      const u=new Uint8Array(await b.arrayBuffer());if(u.length!==us||crc32(u)!==crc)throw new Error('uszkodzony plik w kopii: '+name);return u})}
  return out}
