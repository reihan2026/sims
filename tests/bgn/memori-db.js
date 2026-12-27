// Firestore tiruan di memori untuk app.test.js dan preview.html.
// TIDAK menegakkan rules; penegakan rules hanya dibuktikan rules.test.js (emulator).
(function(root){
  class Union{constructor(x){this.x=x;}}
  const FieldValue={arrayUnion:(...x)=>new Union(x)};
  const klon=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
  const peta=v=>!!v&&typeof v==='object'&&!Array.isArray(v)&&!(v instanceof Union);
  function nilai(v,lama){
    if(v instanceof Union){
      const a=Array.isArray(lama)?lama.slice():[];
      v.x.forEach(x=>{if(!a.some(y=>JSON.stringify(y)===JSON.stringify(x)))a.push(klon(x));});
      return a;
    }
    return peta(v)?gabung({},v):klon(v);
  }
  function gabung(lama,baru){
    const o=Object.assign({},lama);
    Object.keys(baru).forEach(k=>{o[k]=peta(baru[k])?gabung(peta(o[k])?o[k]:{},baru[k]):nilai(baru[k],o[k]);});
    return o;
  }
  function buat(){
    const isi=new Map(),pendengar=new Map();
    const snap=p=>({exists:isi.has(p),data:()=>klon(isi.get(p))});
    const kabari=p=>(pendengar.get(p)||[]).forEach(f=>Promise.resolve().then(()=>{if((pendengar.get(p)||[]).includes(f))f(snap(p));}));
    function ref(p){
      return{
        get:async()=>snap(p),
        set:async(data,opt)=>{isi.set(p,gabung(opt&&opt.merge&&isi.get(p)||{},data));kabari(p);},
        update:async patch=>{
          if(!isi.has(p))throw new Error('Dokumen '+p+' belum ada.');
          const d=klon(isi.get(p));
          Object.keys(patch).forEach(k=>{
            const jalur=k.split('.'),akhir=jalur.pop();let o=d;
            jalur.forEach(s=>{if(!peta(o[s]))o[s]={};o=o[s];});
            o[akhir]=nilai(patch[k],o[akhir]);
          });
          isi.set(p,d);kabari(p);
        },
        onSnapshot:f=>{
          pendengar.set(p,(pendengar.get(p)||[]).concat([f]));
          Promise.resolve().then(()=>{if((pendengar.get(p)||[]).includes(f))f(snap(p));});
          return()=>pendengar.set(p,(pendengar.get(p)||[]).filter(x=>x!==f));
        }
      };
    }
    return{
      collection:kol=>({doc:id=>ref(kol+'/'+id)}),
      batch(){
        const aksi=[];
        return{set:(r,d,o)=>{aksi.push(()=>r.set(d,o));},update:(r,d)=>{aksi.push(()=>r.update(d));},
          commit:async()=>{for(const a of aksi)await a();}};
      }
    };
  }
  const api={buat,firebase:{firestore:{FieldValue}}};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.MEMORI=api;
})(typeof window!=='undefined'?window:globalThis);
