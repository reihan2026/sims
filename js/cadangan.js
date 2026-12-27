// ===== BACKUP (format versi 9) =====
// Membentuk dan memeriksa backup. Fungsi _cd* murni/tanpa DOM dan dipakai juga oleh
// tools/backup/sims-backup.js (Node); hanya bagian "UNDUH DARI BROWSER" yang butuh
// aplikasi. Peta dokumen, cakupan, dan prosedurnya: docs/backup-pemulihan.md.
//
// Isi versi 9 = semua bidang versi 8, ditambah:
//   arsip  {YYYY-MM: isi sims_arsip/*}      berkas {id: isi sims_files/*}
//   kopra  {utama, batch:{id: isi}}         bgn    {cfg, idx, hari:{YYYYMMDD: isi}}
//   manifest {versi, cakupan, lengkap, masalah, total, sidik, sidik_berkas, hilang, dikecualikan, tidak_termasuk}
// Semua dibaca dari SERVER. _cache hanya berisi lampiran yang kebetulan pernah
// dibuka, jadi tidak pernah dipakai sebagai bukti bahwa sebuah berkas ada.
const CADANGAN_VER='9';
const CADANGAN_UTAMA=['po','invv','invd','pov','rek','vendor_saya','master','log','arsip_ringkas','arsip_idx','periode','users','ctr_invv','ctr_invd','ctr_pov'];
const CADANGAN_LAIN=['akons','log_lama','arsip','kopra','bgn'];
const CADANGAN_LUAR=[
  'API key Scan AI (sims/config)',
  'Token dan URL Apps Script, pemilik halaman, serta daftar email akses Export Kopra dan Dokumen BGN',
  'Gambar tanda tangan pemilik (sims/bgn_ttd_*)',
  'Versi lama PDF BGN yang sudah diganti, dan pilihan tampilan di browser'
];
const CADANGAN_LUAR_BIASA='Paraf vendor mitra dan PDF BGN bertanda tangan (hanya di backup terlindungi)';

// Bentuk baku untuk membandingkan — Firestore tidak menjaga urutan kunci map.
function _cdKanon(v){
  if(Array.isArray(v))return'['+v.map(_cdKanon).join(',')+']';
  if(v&&typeof v==='object')return'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+_cdKanon(v[k])).join(',')+'}';
  return JSON.stringify(v===undefined?null:v);
}
// Sidik untuk mendeteksi file rusak/terpotong, bukan pengaman dari pemalsuan.
function _cdSidik(teks){let h=0x811c9dc5;for(let i=0;i<teks.length;i++){h^=teks.charCodeAt(i);h=Math.imul(h,0x01000193);}return(h>>>0).toString(16)+'-'+teks.length;}
const _cdObj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const _cdIso=t=>t.slice(0,4)+'-'+t.slice(4,6)+'-'+t.slice(6);

// ----- Rahasia & hak akses: tidak pernah masuk backup jenis apa pun -----
const _cdPeka=k=>/^owner_|_emails$|token|secret|sandi|password|api_?key|_url$/i.test(k);
function _cdSaring(d){
  const buang=o=>Object.fromEntries(Object.entries(o).filter(([k])=>!_cdPeka(k)));
  const x=buang(d);if(_cdObj(d.settings))x.settings=buang(d.settings);
  return x;
}
// Kebalikannya saat restore: nilai peka yang sudah ada di tujuan dipertahankan.
function _cdGabungPeka(isi,lama){
  const x={...isi};if(!lama)return x;
  Object.keys(lama).filter(_cdPeka).forEach(k=>{x[k]=lama[k];});
  if(_cdObj(lama.settings)){
    x.settings={...(isi.settings||{})};
    Object.keys(lama.settings).filter(_cdPeka).forEach(k=>{x.settings[k]=lama.settings[k];});
  }
  return x;
}

// ----- Rujukan berkas -----
// Semua dokumen sims_files yang dirujuk data aktif, arsip, dan BGN.
// peka = memuat gambar paraf/tanda tangan; opsional = data tidak menyatakan berkasnya ada.
function _cdRujukan(c){
  const m=new Map(),tambah=(id,dipakai,x)=>{if(!m.has(id))m.set(id,{id,dipakai,...x});};
  [c,...Object.values(c.arsip||{})].forEach(s=>{
    (s.invv||[]).forEach(v=>{if(v.file_key)tambah(v.file_key,'Invoice vendor '+(v.no||v.id));});
    (s.po||[]).forEach(p=>(p.items||[]).forEach(i=>{if(i.nota_key)tambah(i.nota_key,'Nota '+(p.no||p.id)+' · '+(i.nama||''));}));
  });
  (c.vendor_saya||[]).forEach(v=>{
    if(!v.id)return;
    tambah('kop_'+v.id,'Logo kop '+(v.nama||v.id),{opsional:true});
    if(v.paraf_ada)tambah('paraf_'+v.id,'Paraf '+(v.nama||v.id),{peka:true});
  });
  _cdPdf(c).forEach(x=>{for(let i=0;i<x.n;i++)tambah('bgn_'+x.key+'_'+i,x.label,{peka:x.peka,i,n:x.n});});
  return[...m.values()];
}
function _cdPdf(c){
  const out=[];
  Object.entries((c.bgn||{}).hari||{}).forEach(([t,d])=>[['docs',false],['signed',true]].forEach(([b,peka])=>
    Object.entries(d[b]||{}).forEach(([j,x])=>{
      if(x&&x.key)out.push({key:x.key,n:Number.isInteger(x.n)&&x.n>0&&x.n<=100?x.n:1,sha:x.sha,peka,label:'BGN '+_cdIso(t)+' '+j+(peka?' bertanda tangan':'')});
    })));
  return out;
}
const _cdB64=/^[A-Za-z0-9+/]+={0,2}$/;
// Kepala PDF, minimal satu objek, lalu penanda akhir. Isi halamannya tidak dibaca.
function _cdPdfUtuh(s){
  const awal=s.slice(0,1024).indexOf('%PDF-'),akhir=s.lastIndexOf('%%EOF');
  return awal>=0&&akhir>awal&&/\d\s+\d+\s+obj/.test(s.slice(awal,akhir));
}
// ----- Struktur gambar (s = string biner) -----
// Ditelusuri dari awal sampai penanda akhir: ukuran gambar, isi gambar, dan akhir berkas
// harus ada. Pikselnya tidak didekode. Yang masih ditoleransi browser (data tambahan
// setelah akhir, CRC metadata PNG salah) tidak ditolak, supaya lampirannya tetap terbawa.
const _cdBil=(s,i,n)=>{let x=0;while(n--)x=x*256+s.charCodeAt(i++);return x;}; // big-endian
const _cdTabelCrc=[...Array(256)].map((_,c)=>{for(let k=0;k<8;k++)c=(c>>>1)^(c&1?0xEDB88320:0);return c;});
function _cdCrc(s,i,akhir){let c=-1;for(;i<akhir;i++)c=(c>>>8)^_cdTabelCrc[(c^s.charCodeAt(i))&255];return~c>>>0;}
function _cdPngUtuh(s){
  let i=8,ihdr=false,zlib='';
  while(i+12<=s.length){
    const n=_cdBil(s,i,4),jenis=s.substr(i+4,4),akhir=i+8+n;
    if(akhir+4>s.length)return false;
    if(/^[A-Z]/.test(jenis)&&_cdCrc(s,i+4,akhir)!==_cdBil(s,akhir,4))return false;
    if(!ihdr){
      if(jenis!=='IHDR'||n!==13||!_cdBil(s,i+8,4)||!_cdBil(s,i+12,4))return false;
      ihdr=true;
    }else if(jenis==='IDAT'){if(zlib.length<8)zlib+=s.slice(i+8,Math.min(akhir,i+16));}
    else if(jenis==='IEND')return zlib.length>=8&&(zlib.charCodeAt(0)&15)===8&&_cdBil(zlib,0,2)%31===0;
    i=akhir+4;
  }
  return false;
}
function _cdJpgUtuh(s){
  let i=2,dqt=false,sof=false,isi=false;
  while((i=s.indexOf('\xff',i))>=0){
    while(s[i]==='\xff')i++;
    if(i>=s.length)return false;
    const m=s.charCodeAt(i++);
    if(m===0xd9)return isi; // akhir gambar
    if(m<=1||(m>=0xd0&&m<=0xd8))continue; // penanda tanpa isi
    if(i+2>s.length)return false;
    const n=_cdBil(s,i,2),akhir=i+n;
    if(n<2||akhir>s.length)return false;
    if(m===0xdb)dqt=true;
    else if(m>=0xc0&&m<=0xcf&&![0xc4,0xc8,0xcc].includes(m)){
      if(n<11||!_cdBil(s,i+3,2)||!_cdBil(s,i+5,2))return false;
      sof=true;
    }else if(m===0xda){
      if(!sof||!dqt)return false;
      // Data piksel: berakhir di penanda berikutnya (FF00 dan FFD0–D7 masih bagian data)
      let j=akhir;
      while((j=s.indexOf('\xff',j))>=0&&/[\x00\xd0-\xd7]/.test(s[j+1]||''))j+=2;
      if(j<0)return false;
      if(j>akhir)isi=true;
      i=j;continue;
    }
    i=akhir;
  }
  return false;
}
function _cdGifUtuh(s){
  const b=i=>s.charCodeAt(i),palet=x=>x&128?3<<((x&7)+1):0;
  let i=13+palet(b(10)),isi=false;
  const lewati=()=>{let n=0;while(i<s.length&&b(i)){n+=b(i);i+=b(i)+1;}i++;return n;};
  while(i<s.length){
    const t=b(i);
    if(t===0x3b)return isi;
    if(t===0x21){i+=2;lewati();}
    else if(t===0x2c){i+=11+palet(b(i+9));if(lewati())isi=true;}
    else return false;
  }
  return false;
}
function _cdWebpUtuh(s){
  const le=i=>_cdBil([3,2,1,0].map(k=>s[i+k]).join(''),0,4);
  if(s.length<20)return false;
  const akhir=8+le(4);let isi=false;
  if(akhir>s.length)return false;
  for(let i=12;i+8<=akhir;){
    const n=le(i+4);
    if(i+8+n>akhir)return false;
    if(n&&/^(VP8[ L]|ANMF)$/.test(s.substr(i,4)))isi=true;
    i+=8+n+(n&1);
  }
  return isi;
}
function _cdGambarUtuh(s){
  if(s.startsWith('\x89PNG\r\n\x1a\n'))return _cdPngUtuh(s);
  if(s.startsWith('\xff\xd8\xff'))return _cdJpgUtuh(s);
  if(/^GIF8[79]a/.test(s))return _cdGifUtuh(s);
  return/^RIFF[\s\S]{4}WEBP/.test(s)&&_cdWebpUtuh(s);
}
// Lampiran = data URL base64 yang isinya memang jenis berkas itu dan tidak terpotong.
// Jenis di luar PNG/JPG/GIF/WebP/PDF (mis. HEIC) hanya dicek base64-nya. PNG berisi
// JPG diterima karena browser membaca isi, bukan nama jenisnya.
function _cdLampiranSah(url){
  if(typeof url!=='string')return false;
  const i=url.indexOf(','),m=i>0&&/^data:([\w.+-]+\/[\w.+-]+)?(?:;[^;,]+)*;base64$/i.exec(url.slice(0,i));
  if(!m)return false;
  const b=url.slice(i+1),jenis=(m[1]||'').toLowerCase();
  if(b.length%4||!_cdB64.test(b))return false;
  let s;try{s=atob(b);}catch(e){return false;}
  if(jenis==='application/pdf')return _cdPdfUtuh(s);
  if(/^image\/(png|jpe?g|gif|webp)$/.test(jenis))return _cdGambarUtuh(s);
  return s.length>0;
}
function _cdBerkasSah(r,x){
  if(!_cdObj(x))return false;
  return r.n?typeof x.d==='string'&&_cdB64.test(x.d)&&x.i===r.i&&x.n===r.n:_cdLampiranSah(x.data);
}
// PDF BGN disatukan lagi dari potongannya. Formatnya selalu diperiksa: SHA-256 yang cocok
// hanya membuktikan isinya sama dengan yang dicatat, bukan bahwa isinya PDF.
async function _cdPdfRusak(c){
  const rusak=[],b=c.berkas||{};
  for(const x of _cdPdf(c)){
    const id=[...Array(x.n)].map((_,i)=>'bgn_'+x.key+'_'+i);
    if(id.some(k=>!b[k]))continue; // yang tidak ada dilaporkan lewat hilang/dikecualikan
    // Di luar try: tidak adanya SHA-256 di lingkungan ini bukan tanda PDF rusak
    const subtle=(typeof crypto!=='undefined'&&crypto.subtle)||require('crypto').webcrypto.subtle;
    let s='',sah=false;
    try{s=atob(id.map(k=>b[k].d).join(''));}catch(e){}
    sah=_cdPdfUtuh(s);
    if(sah&&x.sha){
      const u=new Uint8Array(s.length);
      for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);
      sah=[...new Uint8Array(await subtle.digest('SHA-256',u))].map(n=>n.toString(16).padStart(2,'0')).join('')===x.sha;
    }
    if(!sah)rusak.push({id,label:x.label});
  }
  return rusak;
}

// ----- Total & manifest -----
function _cdTotal(c){
  const jml=(a,f)=>(a||[]).reduce((s,x)=>s+(Number(f(x))||0),0),arsip=Object.values(c.arsip||{}),batch=Object.values((c.kopra||{}).batch||{});
  const uang=s=>({po:(s.po||[]).length,invv:(s.invv||[]).length,invd:(s.invd||[]).length,
    nilai_invv:jml(s.invv,v=>v.total),nilai_invd:jml(s.invd,v=>v.total),
    dibayar_vendor:jml(s.invv,v=>jml(v.payments,p=>p.jumlah)),diterima_dapur:jml(s.invd,v=>jml(v.payments,p=>p.jumlah))});
  const semua=k=>[].concat(...arsip.map(a=>a[k]||[]));
  return{aktif:uang(c),arsip:{periode:arsip.length,...uang({po:semua('po'),invv:semua('invv'),invd:semua('invd')})},
    kopra:{batch:batch.length,transfer:jml(batch,b=>(b.rows||[]).length),nilai:jml(batch,b=>jml(b.rows,r=>r.nominal))},
    bgn_hari:Object.keys((c.bgn||{}).hari||{}).length,berkas:Object.keys(c.berkas||{}).length};
}
function _cdSidikBagian(c){
  const s={};[...CADANGAN_UTAMA,...CADANGAN_LAIN].forEach(k=>{if(c[k]!==undefined)s[k]=_cdSidik(_cdKanon(c[k]));});
  return s;
}
// PO/invoice yang ada di data aktif sekaligus arsip: totalnya terhitung dua kali
const _cdDobel=c=>[].concat(...['po','invv','invd'].map(k=>{
  const id=new Set((c[k]||[]).map(x=>x.id));
  return[].concat(...Object.values(c.arsip||{}).map(a=>(a[k]||[]).filter(x=>id.has(x.id))));
}));
function _cdManifest(c,{terlindungi,hilang,dikecualikan,luar}={}){
  hilang=hilang||[];luar=luar||[];
  const dobel=_cdDobel(c).map(x=>x.no||x.id);
  const masalah=dobel.length?['Tidak konsisten — tercatat di data aktif sekaligus arsip, sehingga totalnya terhitung dua kali: '+dobel.slice(0,10).join(', ')+(dobel.length>10?', … ('+dobel.length+' total)':'')+'. Arsipkan lagi periodenya, lalu buat backup baru.']:[];
  return{versi:1,cakupan:terlindungi?'terlindungi':'biasa',lengkap:!hilang.length&&!luar.length&&!masalah.length,masalah,total:_cdTotal(c),
    sidik:_cdSidikBagian(c),sidik_berkas:Object.fromEntries(Object.entries(c.berkas||{}).map(([k,x])=>[k,_cdSidik(_cdKanon(x))])),
    hilang,dikecualikan:dikecualikan||[],
    tidak_termasuk:[...luar,...CADANGAN_LUAR,...(terlindungi?[]:[CADANGAN_LUAR_BIASA])]};
}

// ----- Membentuk backup -----
async function _cdPar(a,fn){
  const out=[];let i=0;
  await Promise.all([...Array(Math.min(6,a.length))].map(async()=>{while(i<a.length){const k=i++;out[k]=await fn(a[k],k);}}));
  return out;
}
async function _cdBacaDokumen(server,baca,opsi){
  const c={},hilang=[],luar=[],ada=opsi.daftar?await opsi.daftar('sims'):[];
  const berawalan=a=>ada.filter(id=>id.startsWith(a)).map(id=>id.slice(a.length));
  const gabung=(...a)=>[...new Set([].concat(...a))].sort();
  CADANGAN_UTAMA.forEach(k=>{if(server[k]!==undefined)c[k]=server[k];});
  c.po=c.po||[];c.invv=c.invv||[];
  const ambil=async(kunci,wajib,label)=>{
    const out={};
    await _cdPar(kunci,async([nama,kol,id])=>{
      const x=await baca(kol,id);
      if(x)out[nama]=x;else if(wajib(nama))hilang.push({kunci:kol+'/'+id,dipakai:label});
    });
    return out;
  };
  const R=c.arsip_ringkas||{};
  const periode=gabung(Object.keys(R),(c.arsip_idx||[]).map(a=>a.periode),opsi.daftar?await opsi.daftar('sims_arsip'):[]);
  c.arsip=await ambil(periode.map(p=>[p,'sims_arsip',p]),()=>true,'Indeks/ringkasan arsip');
  c.akons=await ambil(Object.keys(R).filter(p=>R[p]&&R[p].kons_ver).map(p=>[p,'sims','akons_'+p]),()=>true,'Konsumsi arsip');
  const idx=await baca('sims','log_idx'),bulan=(idx&&idx.bulan)||[];
  const log=await ambil(gabung(bulan,berawalan('log_').filter(b=>b!=='idx')).map(b=>[b,'sims','log_'+b]),()=>true,'Indeks log lama');
  c.log_lama=Object.fromEntries(Object.entries(log).map(([b,x])=>[b,x.entries||[]]));

  const kopra=await baca('sims','kopra');let tglKopra=[];
  if(kopra&&!opsi.terlindungi&&kopra.owner_uid&&kopra.owner_uid!==opsi.uid)luar.push('Data Export Kopra (hanya ikut kalau backup dibuat akun pemilik halaman itu)');
  else if(kopra){
    const bi=kopra.batches_idx||[];tglKopra=bi.map(b=>b.tgl).filter(Boolean);
    c.kopra={utama:_cdSaring(kopra),batch:await ambil(gabung(bi.map(b=>b.id),berawalan('kopra_b_')).map(id=>[id,'sims','kopra_b_'+id]),()=>true,'Riwayat export Kopra')};
  }

  // bgn_h_* tidak bisa didaftar klien (rules: get saja) — pakai indeks + tanggal batch Kopra
  const bIdx=await baca('sims','bgn_idx'),bCfg=await baca('sims','bgn_cfg'),t8=t=>String(t).replace(/-/g,'');
  const tglIdx=Object.keys((bIdx&&bIdx.hari)||{}).map(t8);
  const hari=await ambil(gabung(tglIdx,tglKopra.map(t8),berawalan('bgn_h_')).filter(t=>/^\d{8}$/.test(t)).map(t=>[t,'sims','bgn_h_'+t]),t=>tglIdx.includes(t),'Indeks Dokumen BGN');
  if(bIdx||bCfg||Object.keys(hari).length)c.bgn={hari,...(bIdx?{idx:bIdx}:{}),...(bCfg?{cfg:_cdSaring(bCfg)}:{})};
  return{c,hilang,luar};
}
// baca(kol,id) → isi dokumen dari server, atau null kalau tidak ada.
// opsi: uid (akun pembuat), terlindungi (sertakan paraf & PDF bertanda tangan),
// daftar(kol) → id dokumen (hanya admin), lapor(teks), jeda (ms antar-percobaan)
async function buatCadangan(baca,opsi){
  opsi=opsi||{};const lapor=opsi.lapor||(()=>{});
  let r,server;
  // Pengarsipan memindah PO antar-dokumen. Diulang kalau data utama berubah selama
  // dibaca, atau ada PO/invoice yang tertangkap di dua tempat. Kalau tetap di dua
  // tempat, datanya memang begitu di server: backup dibuat tetapi _cdManifest
  // menandainya tidak lengkap beserta penyebabnya.
  for(let ke=1;;ke++){
    lapor('membaca data');
    server=await baca('sims','data');
    if(!server)throw new Error('Dokumen sims/data tidak ada di server.');
    r=await _cdBacaDokumen(server,baca,opsi);
    const tetap=_cdKanon(await baca('sims','data'))===_cdKanon(server);
    if(tetap&&(ke>=3||!_cdDobel(r.c).length))break;
    if(ke>=3)throw new Error('Data terus berubah selama dibaca. Coba lagi sebentar lagi.');
    await new Promise(ok=>setTimeout(ok,opsi.jeda===undefined?1500:opsi.jeda));
  }
  const {c,hilang,luar}=r,dikecualikan=[],perlu=[];
  _cdRujukan(c).forEach(x=>{(x.peka&&!opsi.terlindungi?dikecualikan:perlu).push(x);});
  c.berkas={};let n=0;
  await _cdPar(perlu,async x=>{
    let isi=await baca('sims_files',x.id);
    // Lampiran lama pernah disimpan di dokumen utama sebagai file_<id>
    if(!isi&&typeof server['file_'+x.id]==='string')isi={data:server['file_'+x.id]};
    if(isi&&_cdBerkasSah(x,isi))c.berkas[x.id]=isi;
    else if(isi||!x.opsional)hilang.push({kunci:x.id,dipakai:x.dipakai+(isi?' (isi tidak sah)':'')});
    lapor('membaca berkas '+(++n)+'/'+perlu.length);
  });
  (await _cdPdfRusak(c)).forEach(x=>x.id.forEach(k=>{delete c.berkas[k];hilang.push({kunci:k,dipakai:x.label+' (bukan PDF utuh atau tidak cocok dengan sidiknya)'});}));
  c.manifest=_cdManifest(c,{terlindungi:opsi.terlindungi,hilang,luar,dikecualikan:dikecualikan.map(x=>({kunci:x.id,dipakai:x.dipakai}))});
  c.exported=new Date().toISOString();c.ver=CADANGAN_VER;
  return c;
}

// ----- Memeriksa backup versi 9 (murni) -----
const _cdIdAman=k=>/^[^/]{1,300}$/.test(k)&&k!=='.'&&k!=='..'&&!/^__.*__$/.test(k);
function _cdPeriksa(c){
  const galat=[],ingat=[],hasil={galat,ingat},M=c.manifest;
  if(!_cdObj(M)||!_cdObj(M.sidik)||!_cdObj(M.sidik_berkas)||!Array.isArray(M.hilang)||!Array.isArray(M.dikecualikan)||!Array.isArray(M.tidak_termasuk)){galat.push('Manifest backup tidak ada atau rusak.');return hasil;}
  if(M.versi!==1){galat.push('Manifest versi '+M.versi+' belum didukung. Muat ulang SIMS lalu coba lagi.');return hasil;}
  // Bentuk
  const peta=(v,nama,pola,cek)=>{
    if(v===undefined)return;
    if(!_cdObj(v)){galat.push('Bagian "'+nama+'" harus berupa objek.');return;}
    Object.entries(v).forEach(([k,x])=>{if(!pola.test(k)||!_cdIdAman(k)||!cek(x))galat.push('Bagian "'+nama+'" memuat isi tidak valid: '+k+'.');});
  };
  const baris=a=>Array.isArray(a)&&a.every(_cdObj);
  peta(c.arsip,'arsip',/^\d{4}-\d{2}$/,x=>_cdObj(x)&&['po','invv','invd'].every(k=>x[k]===undefined||baris(x[k]))&&(x.po||[]).every(p=>p.items===undefined||baris(p.items)));
  peta(c.berkas,'berkas',/./,_cdObj);
  if(c.kopra!==undefined){
    if(!_cdObj(c.kopra)||!_cdObj(c.kopra.utama))galat.push('Bagian "kopra" tidak valid.');
    else peta(c.kopra.batch,'kopra.batch',/./,x=>_cdObj(x)&&(x.rows===undefined||baris(x.rows)));
  }
  if(c.bgn!==undefined){
    if(!_cdObj(c.bgn))galat.push('Bagian "bgn" tidak valid.');
    else peta(c.bgn.hari,'bgn.hari',/^\d{8}$/,_cdObj);
  }
  if(galat.length)return hasil;
  // Keutuhan
  const sidik=_cdSidikBagian(c),beda=[...new Set([...Object.keys(sidik),...Object.keys(M.sidik)])].filter(k=>sidik[k]!==M.sidik[k]);
  if(beda.length)galat.push('Isi backup tidak sama dengan manifest: '+beda.join(', ')+'.');
  const B=c.berkas||{},rusak=[...new Set([...Object.keys(B),...Object.keys(M.sidik_berkas)])].filter(k=>!B[k]||_cdSidik(_cdKanon(B[k]))!==M.sidik_berkas[k]);
  if(rusak.length)galat.push('Berkas rusak atau hilang dari backup: '+rusak.slice(0,5).join(', ')+(rusak.length>5?', … ('+rusak.length+' total)':'')+'.');
  if(_cdKanon(_cdTotal(c))!==_cdKanon(M.total))galat.push('Total di manifest tidak cocok dengan isi backup.');
  // Rujukan berkas
  const tercatat=new Set([...M.hilang,...M.dikecualikan].map(x=>x&&x.kunci));
  _cdRujukan(c).forEach(r=>{
    if(!B[r.id]){if(!r.opsional&&!tercatat.has(r.id))galat.push(r.dipakai+' merujuk berkas yang tidak ada di backup: '+r.id+'.');}
    else if(!_cdBerkasSah(r,B[r.id]))galat.push('Isi berkas '+r.id+' tidak sah ('+r.dipakai+').');
  });
  if(galat.length)return hasil;
  // Relasi di luar data utama
  const dobel=_cdDobel(c);
  if(!M.lengkap)ingat.push('Backup ini TIDAK lengkap. '+(dobel.length&&!M.hilang.length?'Isinya tidak konsisten.':M.hilang.length?'Tidak terbaca saat dibuat: '+M.hilang.slice(0,8).map(x=>x.kunci+' ('+x.dipakai+')').join(', ')+(M.hilang.length>8?', … ('+M.hilang.length+' total)':'')+'.':'Lihat daftar yang tidak termasuk.'));
  Object.entries(c.arsip||{}).forEach(([p,a])=>{
    const id=new Set((a.po||[]).map(x=>x.id)),putus=[...(a.invv||[]),...(a.invd||[])].filter(x=>!id.has(x.po_id));
    if(putus.length)ingat.push('Arsip '+p+': invoice tanpa PO di arsip yang sama: '+putus.slice(0,5).map(x=>x.no||x.id).join(', ')+'.');
    const i=(c.arsip_idx||[]).find(x=>x.periode===p);
    if(!i)ingat.push('Arsip '+p+' tidak tercatat di indeks arsip.');
    else if([['po_cnt','po'],['invv_cnt','invv'],['invd_cnt','invd']].some(([n,k])=>i[n]!==undefined&&i[n]!==(a[k]||[]).length))ingat.push('Arsip '+p+': jumlah isi berbeda dengan indeks arsip.');
  });
  if(dobel.length)ingat.push('PO/invoice aktif yang juga masih ada di dokumen arsip (terhitung dua kali): '+dobel.slice(0,5).map(p=>p.no||p.id).join(', ')+'.');
  if(c.kopra)((c.kopra.utama.batches_idx)||[]).forEach(b=>{
    const x=(c.kopra.batch||{})[b.id];if(!x)return; // sudah tercatat di hilang
    if((x.rows||[]).reduce((s,r)=>s+(Number(r.nominal)||0),0)!==(b.total||0))ingat.push('Batch Kopra '+(b.file||b.id)+': total baris berbeda dengan indeksnya.');
  });
  return hasil;
}

// ----- Dokumen Firestore di luar data utama, konsumsi, dan log -----
function _cdDokumenLain(c){
  const out=[],B=c.berkas||{},t=(jenis,kol,id,isi,label,tgl)=>out.push({jenis,kol,id,isi,label,tgl});
  Object.keys(B).filter(k=>!k.startsWith('bgn_')).forEach(k=>t('lampiran','sims_files',k,B[k],'Lampiran'));
  if(c.kopra){
    Object.entries(c.kopra.batch||{}).forEach(([id,x])=>t('batch','sims','kopra_b_'+id,x,'Batch Kopra'));
    t('kopra','sims','kopra',c.kopra.utama,'Data Export Kopra');
  }
  Object.entries(c.arsip||{}).forEach(([p,x])=>t('arsip','sims_arsip',p,x,'Arsip PO '+p));
  if(c.bgn){
    if(c.bgn.cfg)t('bgn_cfg','sims','bgn_cfg',c.bgn.cfg,'Setting Dokumen BGN');
    Object.entries(c.bgn.hari||{}).forEach(([h,x])=>{
      Object.keys(B).filter(k=>k.startsWith('bgn_'+h+'_')).forEach(k=>t('bgn','sims_files',k,B[k],'PDF BGN',h));
      t('bgn','sims','bgn_h_'+h,x,'Dokumen BGN',h);
    });
    if(c.bgn.idx)t('bgn_idx','sims','bgn_idx',c.bgn.idx,'Indeks Dokumen BGN');
  }
  return out;
}

// ===== UNDUH DARI BROWSER =====
let _cdJalan=false;
async function _cdBacaServer(kol,id){
  const s=await _batasWaktu(db.collection(kol).doc(id).get({source:'server'}),60000);
  return s.exists?(s.data()||{}):null;
}
// Server tidak terbaca: hanya data utama yang ada di tab ini, ditandai tidak lengkap.
function _cdDarurat(sebab){
  const c={};CADANGAN_UTAMA.forEach(k=>{if(_cache[k]!==undefined)c[k]=stripUndefined(_cache[k]);});
  const catat=x=>({kunci:x.id,dipakai:x.dipakai}),r=_cdRujukan(c).filter(x=>!x.opsional);
  c.manifest=_cdManifest(c,{hilang:[{kunci:'server',dipakai:sebab},...r.filter(x=>!x.peka).map(catat)],dikecualikan:r.filter(x=>x.peka).map(catat),
    luar:['Arsip PO, lampiran, konsumsi arsip, log lama, Export Kopra, dan Dokumen BGN (server tidak terbaca)']});
  c.exported=new Date().toISOString();c.ver=CADANGAN_VER;
  return c;
}
async function backupData(){
  if(_cdJalan){showToast('Backup masih berjalan — tunggu sebentar.');return;}
  if(!_currentUser||!_dataLoaded||_restoreLock){showToast('Data SIMS belum siap — tunggu sebentar.',true);return;}
  _cdJalan=true;
  try{
    let c;
    try{
      await _batasWaktu(flushNow(),30000);
      if(_dirty.size)throw new Error('perubahan di tab ini belum tersimpan ke server');
      c=await buatCadangan(_cdBacaServer,{uid:_currentUser.uid,lapor:t=>_setSaveStatus('⟳ Backup: '+t,'var(--wn)')});
      const {galat}=_cdPeriksa(c);if(galat.length)throw new Error(galat[0]);
    }catch(e){
      console.error('[SIMS] backup:',e);
      if(!confirm('Backup lengkap gagal: '+e.message+'\n\nDownload data utama di tab ini saja? Arsip, lampiran, Kopra, dan BGN TIDAK ikut.'))return;
      c=_cdDarurat(e.message);
    }
    const blob=new Blob([JSON.stringify(c)],{type:'application/json'}),M=c.manifest,T=M.total;
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);
    a.download='SIMS-backup-'+(M.lengkap?'':'TIDAK-LENGKAP-')+today()+'.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    localStorage.setItem('sims_last_backup',new Date().toISOString());
    showToast('Backup '+(M.lengkap?'':'TIDAK lengkap ')+'didownload: '+(T.aktif.po+T.arsip.po)+' PO, '+T.berkas+' berkas, '+T.kopra.batch+' batch Kopra, '+T.bgn_hari+' hari BGN',!M.lengkap);
    if(!M.lengkap)alert('Backup ini TIDAK lengkap.\n\n'+[...M.masalah.map(x=>'• '+x),...M.hilang.slice(0,10).map(x=>'• '+x.kunci+' — '+x.dipakai),...M.tidak_termasuk.slice(0,1).filter(x=>!CADANGAN_LUAR.includes(x)).map(x=>'• '+x)].join('\n')+(M.hilang.length>10?'\n… dan '+(M.hilang.length-10)+' lainnya (daftar penuh ada di manifest)':''));
  }catch(e){
    console.error('[SIMS] backup:',e);showToast('Backup gagal: '+e.message,true);
  }finally{_cdJalan=false;_setSaveStatus(_dirty.size?'⟳ Belum tersimpan':'✓ Tersimpan','var(--t3)');}
}
if(typeof module!=='undefined'&&module.exports)module.exports={CADANGAN_UTAMA,buatCadangan,_cdPeriksa,_cdPdfRusak,_cdLampiranSah,_cdDokumenLain,_cdGabungPeka,_cdKanon,_cdSidik,_cdTotal,_cdManifest};
