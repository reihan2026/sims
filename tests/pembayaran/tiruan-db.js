// Firestore tiruan di memori dengan transaksi optimistis, untuk tes & pratinjau.
// Meniru bagian yang dipakai aplikasi: baca berversi, commit ditolak bila dokumen
// berubah sejak dibaca lalu fungsi transaksi dijalankan ulang, snapshot asinkron.
// Bukan pengganti emulator: rules dan batas ukuran dokumen tidak ditegakkan.
(function(root){
  const klon=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
  class Union{constructor(x){this.x=x;}}
  function terap(lama,data,opt){
    const out=opt&&(opt.merge||opt.mergeFields)?klon(lama)||{}:{};
    (opt&&opt.mergeFields||Object.keys(data)).forEach(k=>{
      const v=data[k];
      out[k]=v instanceof Union?(out[k]||[]).concat(klon(v.x)):klon(v);
    });
    return out;
  }
  function buat(awal){
    const isi=new Map(),versi=new Map(),pendengar=new Map();
    Object.keys(awal||{}).forEach(p=>{isi.set(p,klon(awal[p]));versi.set(p,1);});
    // gagal: 'sebelum' = putus sebelum commit, 'sesudah' = commit masuk tapi
    // jawabannya hilang. Berlaku untuk `sisa` transaksi berikutnya.
    // tahan: isi [] untuk menahan jawaban pertama onSnapshot; tiap pendengar baru
    // menambah {kirim,galat} yang dipanggil tes kapan pun diperlukan.
    const db={gagal:null,sisa:0,jeda:0,percobaan:0,commit:0,tahan:null};
    const snap=p=>{const v=klon(isi.get(p));return{exists:v!==undefined,data:()=>klon(v),metadata:{hasPendingWrites:false}};};
    const kabari=p=>(pendengar.get(p)||[]).forEach(f=>{const s=snap(p);setTimeout(()=>{if((pendengar.get(p)||[]).includes(f))f(s);},0);});
    const tulis=(p,data,opt)=>{isi.set(p,terap(isi.get(p),data,opt));versi.set(p,(versi.get(p)||0)+1);kabari(p);};
    const jeda=()=>new Promise(r=>setTimeout(r,db.jeda));
    const ref=p=>({
      _p:p,
      get:async()=>{await jeda();return snap(p);},
      set:async(d,o)=>{await jeda();tulis(p,d,o);},
      update:async d=>{await jeda();tulis(p,d,{merge:true});},
      delete:async()=>{await jeda();isi.delete(p);versi.set(p,(versi.get(p)||0)+1);kabari(p);},
      onSnapshot(a,b,c){
        const f=typeof a==='function'?a:b,gagal=typeof a==='function'?b:c;
        pendengar.set(p,(pendengar.get(p)||[]).concat([f]));
        const hidup=()=>(pendengar.get(p)||[]).includes(f);
        if(db.tahan)db.tahan.push({kirim(){if(hidup())f(snap(p));},galat(){if(hidup())gagal(new Error('pendengar putus (tiruan)'));}});
        else{const s=snap(p);setTimeout(()=>f(s),0);}
        return()=>pendengar.set(p,(pendengar.get(p)||[]).filter(x=>x!==f));
      }
    });
    db.collection=k=>({doc:id=>ref(k+'/'+id)});
    db.runTransaction=async fn=>{
      const mode=db.sisa>0?db.gagal:null;if(mode)db.sisa--;
      for(let i=0;i<5;i++){
        db.percobaan++;
        const baca=new Map(),aksi=[];
        const hasil=await fn({
          get:async r=>{await jeda();baca.set(r._p,versi.get(r._p)||0);return snap(r._p);},
          set:(r,d,o)=>{aksi.push([r._p,klon(d),o]);}
        });
        await jeda();
        if(mode==='sebelum')throw new Error('unavailable (tiruan)');
        if([...baca].some(([p,v])=>(versi.get(p)||0)!==v))continue;
        aksi.forEach(a=>tulis(...a));if(aksi.length)db.commit++;
        if(mode==='sesudah')throw new Error('koneksi putus (tiruan)');
        return hasil;
      }
      throw new Error('aborted (tiruan)');
    };
    db.isi=p=>klon(isi.get(p));
    return db;
  }
  const api={buat,FieldValue:{arrayUnion:(...x)=>new Union(x)}};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TIRUAN=api;
})(typeof window!=='undefined'?window:globalThis);
