// ===== PENGGABUNGAN TIGA ARAH =====
// Seluruh data SIMS ada di satu dokumen dan tiap field tingkat atas (invv, po,
// log, ...) ditulis utuh. Tanpa penggabungan, menyimpan dari tab yang cache-nya
// tertinggal menghapus pembayaran yang baru dicatat pengguna lain.
//   dasar  = isi server terakhir yang dikenal tab ini
//   lokal  = isi _cache sekarang (dasar + perubahan pengguna ini)
//   server = isi server saat transaksi berjalan
// Fungsi murni: tanpa DOM, tanpa Firestore, tidak mengubah argumennya.
function _gObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
// Sama isi. Urutan kunci diabaikan karena Firestore mengembalikan kunci terurut.
function _samaIsi(a,b){
  if(a===b)return true;
  if(typeof a==='number'&&typeof b==='number')return a!==a&&b!==b;
  if(Array.isArray(a))return Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>_samaIsi(x,b[i]));
  if(!_gObj(a)||!_gObj(b))return false;
  const ka=Object.keys(a).filter(k=>a[k]!==undefined),kb=Object.keys(b).filter(k=>b[k]!==undefined);
  return ka.length===kb.length&&ka.every(k=>_samaIsi(a[k],b[k]));
}
function _gKanon(v){
  if(Array.isArray(v))return '['+v.map(_gKanon).join(',')+']';
  if(_gObj(v))return '{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+_gKanon(v[k])).join(',')+'}';
  return String(JSON.stringify(v));
}

// konflik (array) diisi {jalur,jenis}: 'nilai' = field yang sama diubah dua
// pihak (lokal dipakai), 'hapus_batal' = dihapus di sini tapi diubah pengguna
// lain (dipertahankan), 'terhapus' = diubah di sini tapi sudah dihapus di server.
function gabung3(dasar,lokal,server,jalur,konflik){
  if(_samaIsi(lokal,server))return server;
  if(_samaIsi(dasar,server))return lokal;
  if(_samaIsi(dasar,lokal))return server;
  if(/^ctr_/.test(jalur))return Math.max(Number(lokal)||0,Number(server)||0);
  if(Array.isArray(lokal)&&Array.isArray(server))return _gabungArray(Array.isArray(dasar)?dasar:[],lokal,server,jalur,konflik);
  if(_gObj(lokal)&&_gObj(server)){
    const d=_gObj(dasar)?dasar:{},out={};
    [...new Set([...Object.keys(server),...Object.keys(lokal)])].forEach(k=>{
      const v=gabung3(d[k],lokal[k],server[k],jalur+'/'+k,konflik);
      if(v!==undefined)out[k]=v;
    });
    return out;
  }
  konflik.push({jalur,jenis:'nilai'});
  return lokal===undefined?server:lokal;
}

function _gabungArray(dasar,lokal,server,jalur,konflik){
  const semua=[...dasar,...lokal,...server];
  // Catatan uang & riwayat lama ada yang tanpa id — dikenali dari isinya
  const riwayat=/\/(payments|cashbacks|returs|pengembalian|edits)$/.test(jalur);
  let kunci=null;
  if(semua.every(x=>_gObj(x)&&x.id))kunci=x=>'i:'+x.id;
  else if(semua.every(x=>x===null||typeof x!=='object'))kunci=x=>'n:'+typeof x+':'+x;
  else if(riwayat)kunci=x=>_gObj(x)&&x.id?'i:'+x.id:'j:'+_gKanon(x);

  if(!kunci){
    if(dasar.length===lokal.length&&dasar.length===server.length)
      return server.map((s,i)=>gabung3(dasar[i],lokal[i],s,jalur+'/'+i,konflik));
    const n=dasar.length,awalan=a=>a.length>=n&&dasar.every((x,i)=>_samaIsi(x,a[i]));
    if(awalan(lokal)&&awalan(server)){
      const baruS=server.slice(n);
      return [...server,...lokal.slice(n).filter(x=>!baruS.some(y=>_samaIsi(x,y)))];
    }
    konflik.push({jalur,jenis:'nilai'});
    return lokal;
  }

  // Id kembar diberi nomor urut supaya tidak ada elemen yang hilang
  const peta=arr=>{const m=new Map(),n=new Map();
    arr.forEach(x=>{const k=kunci(x),c=(n.get(k)||0)+1;n.set(k,c);m.set(k+'#'+c,x);});return m;};
  const D=peta(dasar),L=peta(lokal),S=peta(server);
  const inti=[],depan=[],belakang=[];
  S.forEach((s,k)=>{
    if(L.has(k)){inti.push(_gElemen(D.get(k),L.get(k),s,jalur,konflik));return;}
    if(!D.has(k)){inti.push(s);return;}
    if(!_samaIsi(D.get(k),s)){inti.push(s);konflik.push({jalur:jalur+'/'+(s.id||''),jenis:'hapus_batal'});}
  });
  let lewat=false;
  const adaBersama=[...L.keys()].some(k=>S.has(k));
  L.forEach((l,k)=>{
    if(S.has(k)){lewat=true;return;}
    if(D.has(k)){if(!_samaIsi(D.get(k),l))konflik.push({jalur:jalur+'/'+(l.id||''),jenis:'terhapus'});return;}
    // Log memakai unshift (terbaru di depan), daftar lain memakai push
    ((adaBersama?!lewat:jalur==='log')?depan:belakang).push(l);
  });
  return [...depan,...inti,...belakang];
}

// Invoice yang diubah dua pihak: total & status turunan dihitung ulang dari
// hasil gabungan, bukan diambil dari salah satu pihak.
function _gElemen(dasar,lokal,server,jalur,konflik){
  const out=gabung3(dasar,lokal,server,jalur+'/'+(server.id||''),konflik);
  if(out===lokal||out===server||!_gObj(out)||(jalur!=='invv'&&jalur!=='invd'))return out;
  const harga=jalur==='invv'?'harga_vendor':'harga_dapur';
  const nilai=x=>(x.items||[]).reduce((s,i)=>s+(i.qty||0)*(i[harga]||0),0);
  if(!_samaIsi(lokal.items,server.items)&&typeof lokal.total==='number')out.total=lokal.total+nilai(out)-nilai(lokal);
  const f=jalur==='invv'?'bayar_status':'terima_status';
  const net=x=>Math.max(0,(x.total||0)-(jalur==='invv'?(x.returs||[]).reduce((s,r)=>s+(r.val||0),0):0));
  const kurang=x=>(x.payments||[]).reduce((s,p)=>s+(p.jumlah||0),0)<net(x);
  if(net(out)>0){
    if(!kurang(out))out[f]='lunas';
    else{
      // Dua pihak sama-sama lunas belum tentu hasil gabungannya lunas (total satu
      // pihak, pembayaran pihak lain). Invoice vendor tetap lunas hanya kalau sejak
      // awal memang lunas tanpa pembayaran cukup (data pass-through lama).
      const lamaLunas=jalur==='invd'||(_gObj(dasar)&&dasar[f]==='lunas'&&kurang(dasar));
      if(!(lokal[f]==='lunas'&&server[f]==='lunas'&&lamaLunas))out[f]='belum';
    }
  }
  return out;
}
if(typeof module!=='undefined'&&module.exports)module.exports={gabung3,_samaIsi};
