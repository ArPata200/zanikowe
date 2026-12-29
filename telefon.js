// Łącznik z aplikacją Android. W Chrome obiektu Telefon nie ma, wtedy phone=false i nic z tego pliku nie jest używane.
const T=globalThis.Telefon;
export const phone=!!T;
const ok=r=>{r=String(r??'');if(r[0]==='!')throw new Error(r.slice(1));return r};
const b64=blob=>new Promise((y,n)=>{const r=new FileReader;r.onload=()=>y(r.result.slice(r.result.indexOf(',')+1));r.onerror=()=>n(r.error);r.readAsDataURL(blob)});
const PART=1572864; // podzielne przez 3
// Zapisuje plik w Pobrane/<path>. Zwraca {path,uri,size}; path może różnić się dopiskiem (1), gdy taki plik już był.
export async function saveFile(path,data,{over=false,step}={}){const blob=data instanceof Blob?data:new Blob([data]),id=ok(T.zacznij(path,over));
  try{for(let o=0;o<blob.size;o+=PART){ok(T.dopisz(id,await b64(blob.slice(o,o+PART))));await step?.(Math.min(1,(o+PART)/blob.size))}
    const r=JSON.parse(ok(T.koniec(id)));if(r.size!==blob.size)throw new Error('niepełny plik');return r}
  catch(e){T.porzuc(id);throw e}}
export const share=uri=>ok(T.udostepnij(uri));
export const keepOn=v=>{if(phone)T.ekran(v)};
export const openCamera=()=>ok(T.aparat());
export const shotReady=()=>phone&&T.czyZdjecie();
export async function shotFile(){const r=await fetch('/_aparat.jpg?'+Date.now());if(!r.ok)throw new Error('brak zdjęcia z aparatu');return new File([await r.arrayBuffer()],'aparat.jpg',{type:'image/jpeg',lastModified:Date.now()})}
export const shotDone=()=>T.zdjecieOdebrane();
