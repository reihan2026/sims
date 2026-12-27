// ===== RESTORE BACKUP =====
// Alur: pilih file → validasi + ringkasan (belum ada yang ditulis) → konfirmasi
// → baca kondisi server → dokumen tambahan (sims/akons_*, sims/log_*) ditulis &
// diverifikasi → dokumen utama ditulis dalam SATU set() (atomik) → dibaca ulang
// dari server dan dicocokkan → baru dinyatakan sukses & halaman dimuat ulang.
//
// Backup versi 9 (js/cadangan.js) juga membawa lampiran, arsip PO, Kopra, dan BGN:
// - sebelum data utama: hanya lampiran/batch Kopra yang BELUM ada di server;
// - sesudah data utama terverifikasi: arsip, Kopra, dan lampiran yang isinya beda.
//   Jadi kegagalan sebelum itu tidak mengganti dokumen yang masih dipakai;
// - Dokumen BGN hanya mengisi hari/PDF yang hilang, tidak menimpa persetujuan.
//   Yang ditolak rules dilaporkan dan dipulihkan lewat tools/backup;
// - terakhir, semua berkas yang dirujuk hasil akhir di server diperiksa ada dan utuh.
//   Ada yang kurang = "belum lengkap", bukan sukses.
//
// Aman diulang:
// - akons_* ditulis dengan `prev` = baris milik kons_ver yang sedang dipakai
//   dokumen utama, jadi kalau berhenti di tengah, laporan lama tetap terbaca.
// - log_* hanya menambah entri yang id-nya belum ada.
// - entri log "restore_backup" dibuat sekali per percobaan-sampai-sukses dan
//   dipakai lagi saat diulang (juga setelah halaman dimuat ulang).
//
// Selama proses, _restoreLock (js/data.js) menolak semua simpan dan transaksi
// (pembayaran, konversi, dll) supaya isi _cache lama tidak menimpa hasil restore.
const RESTORE_VER_MAKS=Number(CADANGAN_VER); // js/cadangan.js; versi 8 ke bawah tetap diterima
const _rsV9=d=>Number(d.ver)>=9;
const RESTORE_BIDANG={
  po:['PO aktif','array'],invv:['Invoice vendor','array'],invd:['Invoice dapur','array'],
  pov:['PO ke vendor','array'],rek:['Rekening','array'],vendor_saya:['Vendor milik saya','array'],
  master:['Master data','objek'],log:['Log aktivitas terbaru','array'],
  arsip_ringkas:['Ringkasan arsip (periode)','objek'],arsip_idx:['Indeks arsip (periode)','array'],
  periode:['Periode laporan','array'],users:['Profil pengguna','objek'],
  ctr_invv:['Nomor terakhir INV-V','angka'],ctr_invd:['Nomor terakhir INV-D','angka'],ctr_pov:['Nomor terakhir PO vendor','angka']
};
const RESTORE_BATAS_DOK=1048576; // batas keras Firestore per dokumen
const RESTORE_JOB_KEY='sims_restore_job';
let _rsBatasWaktu=60000;  // tunggu konfirmasi server per operasi
let _rsJedaMuat=1500;     // jeda pesan sukses sebelum memuat ulang
let _rsJob=null;

const _rsObj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const _rsPunya=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const _rsKanon=_cdKanon,_rsSidik=_cdSidik;
// Perkiraan ukuran menurut aturan Firestore (string = byte UTF-8 + 1, angka = 8).
function _rsUkuran(v){
  const s=x=>new TextEncoder().encode(x).length+1;
  if(typeof v==='string')return s(v);
  if(typeof v==='number')return 8;
  if(Array.isArray(v))return v.reduce((n,x)=>n+_rsUkuran(x),0);
  if(v&&typeof v==='object')return Object.keys(v).reduce((n,k)=>n+s(k)+_rsUkuran(v[k]),0);
  return 1;
}
// Bentuk yang pasti ditolak Firestore — ketahuan sebelum menulis apa pun.
function _rsTakDidukung(v,jalur){
  if(Array.isArray(v)){
    for(let i=0;i<v.length;i++){
      if(Array.isArray(v[i]))return jalur+'['+i+'] (array di dalam array)';
      const x=_rsTakDidukung(v[i],jalur+'['+i+']');if(x)return x;
    }
  }else if(v&&typeof v==='object'){
    for(const k of Object.keys(v)){
      if(!k)return jalur+' (nama field kosong)';
      const x=_rsTakDidukung(v[k],jalur+'.'+k);if(x)return x;
    }
  }
  return'';
}

// ===== ATURAN BENTUK BARIS =====
// Mengikuti cara halaman memakai nilainya. Tanda ! = dipakai tanpa pengaman
// (mis. po.date.localeCompare, s+p.jumlah), jadi harus ada; teks kosong boleh.
// Tanpa ! = boleh tidak ada atau null seperti di data lama, tetapi kalau ada
// tipenya harus benar. Bidang yang tidak tercantum tidak diperiksa.
const _rsKosong=v=>v===undefined||v===null;
const RESTORE_TIPE={
  'teks!':['harus berupa teks',v=>typeof v==='string'],
  teks:['harus berupa teks',v=>_rsKosong(v)||typeof v==='string'],
  // Hanya untuk bidang yang ditampilkan apa adanya atau diubah ke teks dulu oleh pemakainya
  label:['harus berupa teks atau angka',v=>_rsKosong(v)||typeof v==='string'||typeof v==='number'],
  'angka!':['bukan angka',v=>Number.isFinite(v)],
  angka:['bukan angka',v=>_rsKosong(v)||Number.isFinite(v)],
  // Hanya dikalikan / lewat parseFloat: angka berbentuk teks di data lama tetap terbaca
  hitung:['bukan angka',v=>_rsKosong(v)||Number.isFinite(v)||(typeof v==='string'&&Number.isFinite(Number(v)))],
  daftarTeks:['harus berupa daftar teks',v=>_rsKosong(v)||(Array.isArray(v)&&v.every(x=>typeof x==='string'))]
};
const _rsDaftarDari=(daftar,wajib)=>({daftar,wajib}); // daftar objek
const _rsObjek=objek=>({objek});                      // objek tunggal; false/true = penanda lama
const _rsPeta=peta=>({peta});                         // kunci bebas → objek
const _rsBayar={jumlah:'angka!',tgl:'teks!',catatan:'teks'};
const _rsKonsumsi={nama:'teks!',kat:'teks',satuan:'teks',vendor:'teks',dapur:'teks',bulan:'teks',qty:'angka',nilai:'angka'};
const RESTORE_ATURAN={
  po:{no:'teks!',date:'teks!',dapur:'teks!',jenis:'teks',catatan:'teks',created:'teks',
    items:_rsDaftarDari({id:'label',nama:'teks!',vendor:'teks',satuan:'teks',hari:'teks',deadline:'teks',kat:'teks',spek:'label',
      tipe_kirim:'teks',status_kirim:'teks',tgl_kirim:'teks',tgl_diterima:'teks',nota_key:'teks',
      qty:'hitung',harga_po:'hitung',harga_vendor:'hitung',
      batal:_rsObjek({alasan:'teks',tgl:'teks'}),
      alih:_rsObjek({ke_no:'label',catatan:'teks',biaya:'angka'}),
      stok:_rsObjek({dari_no:'label',tgl:'teks',harga:'hitung'}),
      retur:_rsObjek({val:'angka',qty:'hitung',tgl:'teks',ket:'label'}),
      catatan_terima:_rsObjek({teks:'teks',tgl:'teks'})},true),
    alih_masuk:_rsDaftarDari({dari_no:'label',nama:'teks',satuan:'teks',hari:'teks',qty:'hitung',biaya:'angka',dipakai:_rsDaftarDari({qty:'angka'})}),
    revisions:_rsDaftarDari({tgl:'teks!',changes:_rsDaftarDari({nama:'teks',alasan:'label',qty_lama:'label',qty_baru:'label',harga_lama:'hitung',harga_baru:'hitung'},true)})},
  invv:{no:'teks!',vendor:'teks!',tgl:'teks!',total:'angka!',ongkir:'angka',bayar_status:'teks',jatuh:'teks',catatan:'teks',created:'teks',
    items:_rsDaftarDari({nama:'teks!',satuan:'teks',satuan_po:'teks',hari:'teks',deadline:'teks',qty:'hitung',konv:'hitung',harga_vendor:'hitung',harga_vendor_po:'hitung'}),
    payments:_rsDaftarDari(_rsBayar),cashbacks:_rsDaftarDari(_rsBayar),
    returs:_rsDaftarDari({val:'angka!',tgl:'teks!',ket:'label'}),
    edits:_rsDaftarDari({tgl:'teks!',catatan:'teks',total_lama:'hitung',total_baru:'hitung'})},
  invd:{no:'teks!',dapur:'teks!',tgl:'teks!',total:'angka!',type:'teks',terima_status:'teks',jatuh:'teks',catatan:'teks',created:'teks',
    items:_rsDaftarDari({nama:'teks',satuan:'teks',hari:'teks',deadline:'teks',catatan_item:'label',qty:'hitung',harga_dapur:'hitung',
      _src_items:_rsDaftarDari({hari:'teks',deadline:'teks'})},r=>r.type!=='passthrough'), // pass-through dicetak tanpa membaca items
    payments:_rsDaftarDari(_rsBayar)},
  pov:{no:'label',tgl:'teks',vendor:'teks',vendor_hp:'label',dapur:'teks',po_no:'label',catatan:'teks',created:'teks',
    items:_rsDaftarDari({nama:'teks',satuan:'teks',kat:'teks',spek:'label',deadline:'teks',qty:'hitung'},true)},
  rek:{nama:'label',pj:'label',no:'label',pengembalian:_rsDaftarDari({jumlah:'angka!',tgl:'teks'})},
  periode:{nama:'teks',catatan:'teks',created:'teks'},
  vendor_saya:{nama:'teks',telp:'label',alamat:'label',rekening:_rsDaftarDari({bank:'label',no:'label',atas:'label'})},
  log:{tgl:'teks',time:'teks!',user:'label',initial:'label',email:'teks',uid:'teks',action:'teks',label:'label',ref_no:'label',detail:'label'},
  arsip_idx:{periode:'teks!'},
  users:{nama:'teks',initial:'teks',email:'teks'},
  arsip_ringkas:{revenue:'angka',modal:'angka',ongkir:'angka',cashback:'angka',profit:'angka',po_cnt:'angka',tp:'angka',tv:'angka',margin:'angka',
    dapurs:'daftarTeks',vendors:'daftarTeks',
    byVendor:_rsPeta({modal:'angka',ongkir:'angka',cashback:'angka'}),byDapur:_rsPeta({revenue:'angka',cnt:'angka'}),
    bayar:_rsPeta({keluar:'angka',masuk:'angka'}),rek:_rsPeta({keluar:'angka',masuk:'angka'}),
    po:_rsDaftarDari({no:'label',date:'teks!',dapur:'teks',revenue:'angka',modal:'angka',ongkir:'angka',cashback:'angka',profit:'angka'}),
    konsumsi:_rsDaftarDari(_rsKonsumsi)}, // ringkasan lama; sekarang di akons_*
  akons:{rows:_rsDaftarDari(_rsKonsumsi,true),prev:_rsObjek({rows:_rsDaftarDari(_rsKonsumsi,true)})}
};
function _rsBentuk(r,aturan,di,galat){
  Object.entries(aturan).forEach(([k,a])=>{
    const v=r[k];
    if(typeof a==='string'){
      const [salah,cocok]=RESTORE_TIPE[a];
      if(!cocok(v))galat.push(di+': '+k+' '+(_rsKosong(v)?'tidak ada':salah)+'.');
    }else if(a.daftar){
      if(_rsKosong(v)&&!(typeof a.wajib==='function'?a.wajib(r):a.wajib))return;
      if(!Array.isArray(v)||v.some(x=>!_rsObj(x)))galat.push(di+': "'+k+'" harus berupa daftar objek.');
      else v.forEach((x,i)=>_rsBentuk(x,a.daftar,di+', '+k+' '+(i+1),galat));
    }else if(a.peta){
      if(_rsKosong(v))return;
      if(!_rsObj(v)||Object.values(v).some(x=>!_rsObj(x)))galat.push(di+': "'+k+'" harus berupa kumpulan objek.');
      else Object.entries(v).forEach(([id,x])=>_rsBentuk(x,a.peta,di+', '+k+' '+id,galat));
    }else if(v&&v!==true){
      if(!_rsObj(v))galat.push(di+': "'+k+'" harus berupa objek.');
      else _rsBentuk(v,a.objek,di+', '+k,galat);
    }
  });
}

// ===== VALIDASI (murni — tidak mengubah apa pun) =====
// kini = isi data utama sekarang; dipakai untuk bidang yang TIDAK ada di backup
// lama, karena bidang itu dipertahankan dan harus tetap cocok dengan isi backup.
function _rsPeriksa(data,kini){
  const galat=[],ingat=[],akons=[],logLama=[];
  const selesai=()=>({galat,ingat,akons,logLama});
  if(!_rsObj(data)){galat.push('Isi file bukan objek backup SIMS.');return selesai();}
  kini=kini||{};

  // Versi & tanggal
  if(data.ver===undefined)ingat.push('Backup lama tanpa nomor versi — hanya bidang yang ada di file yang dipulihkan.');
  else if(!['string','number'].includes(typeof data.ver)||!/^[1-9]\d*$/.test(String(data.ver)))galat.push('Nomor versi backup tidak valid.');
  else if(Number(data.ver)>RESTORE_VER_MAKS)galat.push('Backup versi '+data.ver+' dibuat oleh SIMS yang lebih baru (didukung sampai versi '+RESTORE_VER_MAKS+'). Muat ulang SIMS lalu coba lagi.');
  if(data.exported===undefined)ingat.push('Tanggal backup tidak tercatat di file.');
  else if(typeof data.exported!=='string'||isNaN(Date.parse(data.exported)))galat.push('Tanggal backup tidak valid.');

  // Tipe tingkat atas
  ['po','invv'].forEach(k=>{if(data[k]===undefined)galat.push('Bidang wajib "'+k+'" ('+RESTORE_BIDANG[k][0]+') tidak ada — ini bukan backup SIMS yang lengkap.');});
  Object.entries(RESTORE_BIDANG).forEach(([k,[label,tipe]])=>{
    const v=data[k];if(v===undefined)return;
    const ok=tipe==='array'?Array.isArray(v):tipe==='objek'?_rsObj(v):Number.isInteger(v)&&v>=0;
    if(!ok)galat.push(label+' ("'+k+'") harus berupa '+(tipe==='array'?'daftar':tipe==='objek'?'objek':'bilangan bulat ≥ 0')+'.');
  });
  ['akons','log_lama'].forEach(k=>{if(data[k]!==undefined&&!_rsObj(data[k]))galat.push('Bidang "'+k+'" harus berupa objek.');});
  if(galat.length)return selesai();

  // Isi baris
  const nama=(r,i)=>[r.no,r.nama,r.id].find(x=>x&&(typeof x==='string'||typeof x==='number'))||'baris '+(i+1);
  ['po','invv','invd','pov','rek','periode','vendor_saya','log','arsip_idx'].forEach(k=>{
    const label=RESTORE_BIDANG[k][0],ada=new Set(),butuhId=!['vendor_saya','log','arsip_idx'].includes(k);
    (data[k]||[]).forEach((r,i)=>{
      if(!_rsObj(r)){galat.push(label+' baris '+(i+1)+' bukan objek.');return;}
      if(butuhId){
        if((typeof r.id!=='string'&&typeof r.id!=='number')||r.id==='')galat.push(label+' '+nama(r,i)+' tidak punya id.');
        else if(ada.has(r.id))galat.push(label+' memuat id ganda: '+r.id+'.');
        else ada.add(r.id);
      }
      _rsBentuk(r,RESTORE_ATURAN[k],label+' '+nama(r,i),galat);
    });
  });
  Object.entries(data.users||{}).forEach(([id,u])=>{
    if(!_rsObj(u))galat.push('Profil pengguna '+id+' bukan objek.');
    else _rsBentuk(u,RESTORE_ATURAN.users,'Profil pengguna '+id,galat);
  });
  if(data.master!==undefined){
    const m=data.master,teks=x=>x===undefined||x===null||typeof x==='string'||typeof x==='number';
    [['dapur',['kode','alamat','tlp']],['vendor',['kat','hp','catatan','cashback_pct']]].forEach(([k,bidang])=>{
      if(!Array.isArray(m[k])){galat.push('Master data: daftar "'+k+'" tidak ada atau bukan daftar.');return;}
      let tanpaNama=0;
      m[k].forEach((r,i)=>{
        const di='Master data: '+k+' baris '+(i+1);
        if(k==='dapur'&&typeof r==='string'){if(!r.trim())tanpaNama++;return;} // format lama: nama dapur saja
        if(!_rsObj(r)){galat.push(di+' bukan objek'+(k==='dapur'?' atau nama dapur':'')+'.');return;}
        if(typeof r.nama!=='string')galat.push(di+': "nama" harus berupa teks.');
        else if(!r.nama.trim())tanpaNama++;
        // kode dapur disalin ke po.dapur (normalizeDapurRefs), jadi tidak boleh angka
        if(k==='dapur'&&typeof r.kode==='number')galat.push(di+': "kode" harus berupa teks.');
        bidang.forEach(b=>{if(!teks(r[b]))galat.push(di+': "'+b+'" harus berupa teks atau angka.');});
      });
      if(tanpaNama)ingat.push('Master data: '+tanpaNama+' '+k+' tanpa nama.');
    });
    if(m.kategori!==undefined&&m.kategori!==null&&(!Array.isArray(m.kategori)||m.kategori.some(x=>typeof x!=='string')))galat.push('Master data: "kategori" harus berupa daftar teks.');
    if(!teks(m.catatan_vendor))galat.push('Master data: "catatan_vendor" harus berupa teks.');
  }
  (data.periode||[]).forEach((p,i)=>{if(_rsObj(p)&&p.po_ids!==undefined&&!Array.isArray(p.po_ids))galat.push('Periode laporan '+nama(p,i)+': "po_ids" harus berupa daftar.');});
  const polaPeriode=/^\d{4}-\d{2}$/;
  Object.entries(data.arsip_ringkas||{}).forEach(([p,r])=>{
    if(!polaPeriode.test(p)||!_rsObj(r))galat.push('Ringkasan arsip "'+p+'" tidak valid.');
    else _rsBentuk(r,RESTORE_ATURAN.arsip_ringkas,'Ringkasan arsip '+p,galat);
  });
  Object.entries(data.akons||{}).forEach(([p,d])=>{
    if(!polaPeriode.test(p)||!_rsObj(d))galat.push('Konsumsi arsip "'+p+'" tidak valid.');
    else _rsBentuk(d,RESTORE_ATURAN.akons,'Konsumsi arsip '+p,galat);
  });
  Object.entries(data.log_lama||{}).forEach(([b,arr])=>{
    if(!/^(\d{4}-\d{2}|lain)$/.test(b)||!Array.isArray(arr)||arr.some(x=>!_rsObj(x)))galat.push('Log lama "'+b+'" tidak valid.');
    else if(arr.length){
      arr.forEach((l,i)=>_rsBentuk(l,RESTORE_ATURAN.log,'Log lama '+b+' baris '+(i+1),galat));
      logLama.push([b,arr]);
    }
  });
  [...Object.keys(RESTORE_BIDANG),'akons','log_lama'].forEach(k=>{
    const x=data[k]===undefined?'':_rsTakDidukung(data[k],k);if(x)galat.push('Bentuk data tidak didukung server di '+x+'.');
  });
  if(!galat.length&&_rsV9(data)){
    const x=_cdPeriksa(data);galat.push(...x.galat);ingat.push(...x.ingat);
    if(!galat.length&&data.manifest.cakupan!=='biasa')galat.push('Backup terlindungi hanya dipulihkan lewat tools/backup, bukan dari halaman ini.');
  }
  if(galat.length)return selesai();

  // Relasi — dinilai pada hasil akhir (isi backup + bidang yang dipertahankan)
  const G=k=>data[k]!==undefined?data[k]:kini[k];
  const L=k=>Array.isArray(G(k))?G(k):[];
  const contoh=a=>a.slice(0,5).map(x=>x.no||x.nama||x.id).join(', ')+(a.length>5?', … ('+a.length+' total)':'');
  const idPO=new Set(L('po').map(x=>x.id)),idV=new Set(L('invv').map(x=>x.id)),idRek=new Set(L('rek').map(x=>x.id));
  const idArsip=new Set();
  Object.values(G('arsip_ringkas')||{}).forEach(r=>((r&&r.po)||[]).forEach(p=>idArsip.add(p.id)));
  ['invv','invd'].forEach(k=>{
    const label=RESTORE_BIDANG[k][0],putus=[],kosong=[],diArsip=[];
    L(k).forEach(r=>{if(!r.po_id)kosong.push(r);else if(!idPO.has(r.po_id))(idArsip.has(r.po_id)?diArsip:putus).push(r);});
    if(putus.length)galat.push(label+(data[k]===undefined?' yang sekarang (tidak ada di backup)':'')+' merujuk PO yang tidak ada di backup: '+contoh(putus)+'.');
    if(kosong.length)ingat.push(label+' tanpa PO: '+contoh(kosong)+'.');
    if(diArsip.length)ingat.push(label+' masih aktif padahal PO-nya sudah diarsipkan: '+contoh(diArsip)+'.');
  });
  const ptPutus=L('invd').filter(d=>d.type==='passthrough'&&d.pt_inv_id&&!idV.has(d.pt_inv_id));
  if(ptPutus.length)ingat.push('Invoice dapur pass-through yang invoice vendornya tidak ada: '+contoh(ptPutus)+'.');
  const itemPutus=L('invd').filter(d=>(d.items||[]).some(i=>[i,...(Array.isArray(i._src_items)?i._src_items:[])].some(x=>x&&x.invv_id&&!idV.has(x.invv_id))));
  if(itemPutus.length)ingat.push('Invoice dapur dengan item yang merujuk invoice vendor tidak ada: '+contoh(itemPutus)+'.');
  const povPutus=L('pov').filter(p=>p.po_id&&!idPO.has(p.po_id)&&!idArsip.has(p.po_id));
  if(povPutus.length)ingat.push('PO ke vendor yang PO asalnya tidak ada: '+contoh(povPutus)+'.');
  const perPutus=L('periode').filter(p=>(p.po_ids||[]).some(id=>!idPO.has(id)&&!idArsip.has(id)));
  if(perPutus.length)ingat.push('Periode laporan yang memuat PO tidak ada: '+contoh(perPutus)+'.');
  const rekPutus=[...L('invv'),...L('invd')].filter(v=>[...(v.payments||[]),...(v.cashbacks||[])].some(p=>p.rek_id&&!idRek.has(p.rek_id)));
  if(rekPutus.length)ingat.push('Invoice dengan pembayaran ke rekening yang tidak ada: '+contoh(rekPutus)+'.');
  const dobel=L('po').filter(p=>idArsip.has(p.id));
  if(dobel.length)ingat.push('PENTING: '+dobel.length+' PO akan aktif sekaligus tercatat di ringkasan arsip, sehingga laporan bisa menghitungnya dua kali: '+contoh(dobel)+'.');

  // Konsumsi arsip: hanya baris yang versinya dirujuk ringkasan yang berguna
  const kurang=[];
  Object.entries(data.arsip_ringkas||{}).forEach(([p,r])=>{
    if(!r.kons_ver)return;
    const d=(data.akons||{})[p];
    const rows=!d?null:d.ver===r.kons_ver?d.rows:(d.prev&&d.prev.ver===r.kons_ver?d.prev.rows:null);
    if(!rows)kurang.push(p);
    else if(r.kons_n!==undefined&&rows.length!==r.kons_n)galat.push('Konsumsi arsip '+p+' tidak utuh: '+rows.length+' baris, seharusnya '+r.kons_n+'.');
    else akons.push({p,ver:r.kons_ver,rows});
  });
  if(kurang.length)ingat.push('Konsumsi arsip tidak ada di backup untuk '+kurang.join(', ')+' — hanya tampil kalau dokumen di server masih cocok.');
  if(data.log_lama===undefined&&data.ver!==undefined)ingat.push('Log lama (dokumen bulanan) tidak ada di backup; yang di server tidak diubah.');
  const asing=Object.keys(data).filter(k=>!RESTORE_BIDANG[k]&&!['akons','log_lama','exported','ver',...(_rsV9(data)?['arsip','berkas','kopra','bgn','manifest']:[])].includes(k));
  if(asing.length)ingat.push('Bidang yang tidak dikenal diabaikan: '+asing.slice(0,8).join(', ')+'.');

  // Ukuran dokumen utama sesudah restore
  const jadi={};Object.keys(RESTORE_BIDANG).forEach(k=>{if(G(k)!==undefined)jadi[k]=G(k);});
  const byte=_rsUkuran(jadi)+2048; // cadangan: nama dokumen + entri log restore
  if(byte>RESTORE_BATAS_DOK)galat.push('Data utama ±'+Math.round(byte/1024)+' KB melewati batas server 1024 KB.');
  else if(byte>900*1024)ingat.push('Data utama ±'+Math.round(byte/1024)+' KB, mendekati batas server 1024 KB.');
  return selesai();
}

// ===== PILIH FILE & RINGKASAN =====
function restoreData(){
  if(_restoreLock||(_rsJob&&_rsJob.jalan)){if(_rsJob)_rsRender();else showToast('Penyimpanan sebelumnya belum selesai — tunggu sebentar.',true);return;}
  if(!_currentUser||!_dataLoaded){showToast('Data SIMS belum selesai dimuat — tunggu sebentar.',true);return;}
  const input=document.createElement('input');input.type='file';input.accept='.json,application/json';
  input.onchange=()=>{
    const file=input.files[0];if(!file)return;
    const r=new FileReader();
    r.onload=()=>_rsBuka(String(r.result),file.name);
    r.onerror=()=>showToast('File tidak bisa dibaca.',true);
    r.readAsText(file);
  };
  input.click();
}
function _rsBuka(teks,namaFile){
  if(_restoreLock)return;
  let data,hasil;
  try{data=JSON.parse(teks);}catch(e){hasil={galat:['File JSON rusak atau tidak lengkap: '+e.message],ingat:[],akons:[],logLama:[]};}
  if(!hasil)hasil=_rsPeriksa(data,_cache);
  _rsJob={data,hasil,file:namaFile||'',sidik:_rsSidik(teks),utama:'aman',jalan:false,
    selesai:false,sukses:false, // selesai = tidak ada lagi yang bisa ditulis; sukses = selesai DAN lengkap
pesan:null,dok:{},beres:new Set(),lain:[],lewati:[]};
  _rsRender();
}
function _rsHitung(k,v){
  if(v===undefined||v===null)return'—';
  if(k==='master')return(v.dapur||[]).length+' dapur · '+(v.vendor||[]).length+' vendor';
  if(typeof v==='number')return String(v);
  return String(Array.isArray(v)?v.length:Object.keys(v).length);
}
function _rsKotak(warna,isi){
  const w={galat:['--dbg','--dbd','--dt'],ingat:['--wbg','--wb','--wt'],info:['--ibg','--ib','--it'],ok:['--abg','--ab','--at']}[warna];
  return`<div style="padding:9px 11px;background:var(${w[0]});border:1px solid var(${w[1]});border-radius:var(--r);font-size:12px;color:var(${w[2]});margin-bottom:10px;overflow-wrap:anywhere">${isi}</div>`;
}
function _rsDaftar(a,maks=20){
  return'<ul style="margin:5px 0 0;padding-left:18px">'+a.slice(0,maks).map(x=>'<li>'+_acEsc(x)+'</li>').join('')+(a.length>maks?'<li>… dan '+(a.length-maks)+' lainnya</li>':'')+'</ul>';
}
function _rsRender(){
  const j=_rsJob;if(!j)return;
  const {galat,ingat}=j.hasil,sah=!galat.length;
  let h='';
  if(j.pesan)h+=_rsKotak(j.pesan.jenis,'<strong>'+_acEsc(j.pesan.judul)+'</strong>'+(j.pesan.isi?'<div style="margin-top:4px">'+_acEsc(j.pesan.isi)+'</div>':'')+(j.pesan.daftar&&j.pesan.daftar.length?_rsDaftar(j.pesan.daftar,Infinity):'')); // laporan dokumen tidak boleh terpotong
  if(!sah)h+=_rsKotak('galat','<strong>Backup tidak bisa dipulihkan. Tidak ada data yang diubah.</strong>'+_rsDaftar(galat));
  else{
    const d=j.data;
    const tgl=d.exported?new Date(d.exported).toLocaleString('id-ID',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'}):'tidak tercatat';
    h+=`<div class="r2" style="margin-bottom:6px">
      <div class="fg"><span class="lbl">Tanggal backup</span><div style="font-size:13px">${_acEsc(tgl)}</div></div>
      <div class="fg"><span class="lbl">File / versi</span><div style="font-size:13px;overflow-wrap:anywhere">${_acEsc(j.file||'—')} · ${d.ver===undefined?'tanpa versi':'v'+_acEsc(d.ver)}</div></div></div>`;
    if(!j.selesai)h+=_rsKotak('ingat','<strong>Data sekarang akan digantikan isi backup.</strong> Perubahan setelah tanggal backup hilang dari data aktif, termasuk log terbaru. Download backup terbaru dulu dan pastikan tidak ada pengguna lain yang sedang mengedit.');
    if(ingat.length)h+=_rsKotak('ingat','<strong>Perlu diperhatikan</strong>'+_rsDaftar(ingat));
    const brs=Object.entries(RESTORE_BIDANG).map(([k,[label]])=>`<tr><td>${label}</td><td class="num">${d[k]===undefined?'<span style="color:var(--t3);font-family:var(--sn)">tidak ada — data sekarang dipertahankan</span>':_acEsc(_rsHitung(k,d[k]))}</td><td class="num">${_acEsc(_rsHitung(k,j.kini?j.kini[k]:_cache[k]))}</td></tr>`).join('');
    const nLog=j.hasil.logLama.reduce((n,x)=>n+x[1].length,0);
    const T=_rsV9(d)?d.manifest.total:null,brsLain=!T?'':[
      ['Arsip PO',T.arsip.po+' PO · '+(T.arsip.invv+T.arsip.invd)+' invoice · '+T.arsip.periode+' periode','diganti'],
      ['Lampiran & PDF',T.berkas+' berkas','diisi/diganti'],
      ['Batch Kopra',T.kopra.batch+' batch · '+T.kopra.transfer+' transfer','diganti'],
      ['Dokumen BGN',T.bgn_hari+' hari','hanya mengisi yang hilang']
    ].map(x=>`<tr><td>${_acEsc(x[0])}</td><td class="num">${_acEsc(x[1])}</td><td class="num">${x[2]}</td></tr>`).join('');
    const luar=T?_rsDaftar([...d.manifest.tidak_termasuk,...(d.manifest.dikecualikan.length?[d.manifest.dikecualikan.length+' berkas paraf/PDF bertanda tangan dirujuk data tetapi tidak dibawa backup ini']:[])],Infinity)
      :'Lampiran nota, isi PO yang sudah diarsipkan, data Export Kopra, dan Dokumen BGN. Semuanya tidak diubah oleh restore.';
    h+=`<div class="ct">Jumlah data</div><div style="overflow-x:auto;margin-bottom:10px"><table class="tbl"><thead><tr><th>Data</th><th>Di backup</th><th>Sebelum restore</th></tr></thead><tbody>${brs}
      <tr><td>Konsumsi arsip</td><td class="num">${j.hasil.akons.length} periode</td><td class="num">—</td></tr>
      <tr><td>Log lama</td><td class="num">${nLog} entri · ${j.hasil.logLama.length} bulan</td><td class="num">digabung</td></tr>${brsLain}</tbody></table></div>
      <div class="ct">Tidak termasuk dalam backup</div>
      <div style="font-size:12px;color:var(--t2)">${luar}</div>`;
  }
  document.getElementById('restore-body').innerHTML=h;
  const tak=j.utama!=='aman'; // data utama sudah atau mungkin sudah berganti
  const tampil=(id,ya)=>{document.getElementById(id).style.display=ya?'':'none';};
  tampil('restore-tutup',!j.jalan&&!j.selesai&&!tak);
  tampil('restore-batal',!j.jalan&&!j.selesai&&!tak);
  tampil('restore-muat',!j.jalan&&(j.selesai||tak));
  tampil('restore-jalan',sah&&!j.selesai);
  const b=document.getElementById('restore-jalan');
  b.disabled=j.jalan;b.textContent=j.jalan?'Memulihkan...':j.dicoba?'Coba lagi':'Ganti data dengan backup ini';
  openModal('modal-restore');
  document.getElementById('restore-body').scrollTop=0;
}
function batalRestore(){
  // Bukan _restoreLock: kunci bisa masih menunggu transaksi lama setelah restore gagal
  if(_rsJob&&(_rsJob.jalan||_rsJob.selesai||_rsJob.utama!=='aman'))return;
  closeModal('modal-restore');_rsJob=null;
}

// ===== EKSEKUSI =====
function _rsTunggu(fn,apa){
  let t;
  const batas=new Promise((_,tolak)=>{t=setTimeout(()=>{
    const e=new Error('Server belum mengonfirmasi ('+apa+') setelah '+Math.round(_rsBatasWaktu/1000)+' detik. Periksa koneksi internet.');
    e.tanpaKonfirmasi=true;tolak(e);
  },_rsBatasWaktu);});
  return Promise.race([Promise.resolve().then(fn),batas]).finally(()=>clearTimeout(t));
}
// Selalu dari server — cache lokal SDK bukan bukti bahwa data sudah tersimpan.
async function _rsBaca(id,kol='sims'){
  const s=await _rsTunggu(()=>db.collection(kol).doc(id).get({source:'server'}),'membaca '+id);
  if(s.metadata&&(s.metadata.hasPendingWrites||s.metadata.fromCache))throw new Error('Isi '+id+' belum dikonfirmasi server.');
  return s.exists?(s.data()||{}):null;
}
function _rsTulis(id,isi,opsi,kol='sims'){
  const ref=db.collection(kol).doc(id);
  return _rsTunggu(()=>opsi?ref.set(isi,opsi):ref.set(isi),'menulis '+id);
}
// Status tiap operasi dokumen tambahan. Dicatat saat terjadi (bukan setelah
// semuanya beres) dan bertahan antar-percobaan, supaya laporan kegagalan memuat
// setiap dokumen yang sudah atau mungkin sudah berubah di server.
const RESTORE_STATUS={
  tidak_pasti:'dikirim, belum dikonfirmasi server (mungkin sudah tertulis)',
  ditolak:'penulisan ditolak server, isinya belum dipastikan',
  tertulis:'tertulis tetapi belum terverifikasi',
  terverifikasi:'tertulis dan terverifikasi',
  sama:'sudah sesuai backup, tidak ditulis ulang',
  dibiarkan:'sudah ada di server dengan isi lain, tidak ditimpa'
};
function _rsCatat(job,op,status){job.dok[op.kunci]={label:op.label,status};}
function _rsSudahSesuai(job,op){
  const d=job.dok[op.kunci];
  _rsCatat(job,op,d&&d.status!=='sama'?'terverifikasi':'sama');
}
function _rsLaporanDok(job){return Object.values(job.dok).map(d=>d.label+' — '+RESTORE_STATUS[d.status]);}
async function _rsTulisTambahan(job,op,id,isi,opsi,kol){
  _rsCatat(job,op,'tidak_pasti');
  try{await _rsTulis(id,isi,opsi,kol);}
  catch(e){if(!e.tanpaKonfirmasi)_rsCatat(job,op,'ditolak');throw e;}
  _rsCatat(job,op,'tertulis');
}
async function _rsTulisAkons(job,{p,ver,rows},utamaKini){
  const id='akons_'+p,op={kunci:id,label:'Konsumsi arsip '+p+' ('+id+')'},lama=await _rsBaca(id);
  const cocok=d=>!!d&&d.ver===ver&&_rsKanon(d.rows||[])===_rsKanon(rows);
  if(cocok(lama)){_rsSudahSesuai(job,op);return;}
  const isi={periode:p,ver,rows,n:rows.length,updated:new Date().toISOString()};
  // Dokumen utama belum berganti: simpan baris yang masih dirujuknya di prev
  const verKini=((utamaKini.arsip_ringkas||{})[p]||{}).kons_ver;
  if(lama&&verKini&&verKini!==ver){
    const pr=lama.ver===verKini?lama.rows:(lama.prev&&lama.prev.ver===verKini?lama.prev.rows:null);
    if(pr)isi.prev={ver:verKini,rows:pr};
  }
  await _rsTulisTambahan(job,op,id,isi);
  if(!cocok(await _rsBaca(id)))throw new Error('Verifikasi '+id+' gagal — isi di server tidak sama dengan backup.');
  _rsCatat(job,op,'terverifikasi');
}
async function _rsTulisLog(job,b,entri){
  const FV=firebase.firestore.FieldValue,id='log_'+b;
  const op={kunci:id,label:'Log lama '+b+' ('+id+')'};
  // log_idx dicatat per bulan: gagal di satu bulan tidak menutupi bulan yang sudah masuk
  const opIdx={kunci:'log_idx:'+b,label:'Indeks log lama untuk '+b+' (log_idx)'};
  const kunci=l=>l.id?'id:'+l.id:_rsKanon(l);
  const punya=d=>new Set(((d||{}).entries||[]).map(kunci));
  const ada=punya(await _rsBaca(id)),baru=[];
  entri.forEach(l=>{const k=kunci(l);if(!ada.has(k)){ada.add(k);baru.push(l);}});
  if(baru.length){
    await _rsTulisTambahan(job,op,id,{bulan:b,entries:FV.arrayUnion(...baru)},{merge:true});
    const cek=punya(await _rsBaca(id));
    if(!entri.every(l=>cek.has(kunci(l))))throw new Error('Verifikasi '+id+' gagal — sebagian entri tidak ada di server.');
    _rsCatat(job,op,'terverifikasi');
  }else _rsSudahSesuai(job,op);
  const idx=await _rsBaca('log_idx');
  if(!((idx||{}).bulan||[]).includes(b)){
    await _rsTulisTambahan(job,opIdx,'log_idx',{bulan:FV.arrayUnion(b)},{merge:true});
    if(!(((await _rsBaca('log_idx'))||{}).bulan||[]).includes(b))throw new Error('Verifikasi log_idx gagal untuk '+b+'.');
    _rsCatat(job,opIdx,'terverifikasi');
  }else _rsSudahSesuai(job,opIdx);
}
// ----- Dokumen lain dari backup versi 9 -----
// Dijalankan sebelum ada yang ditulis: susun daftar dokumen & tolak PDF yang rusak.
async function _rsSiapkanLain(job){
  job.lain=[];job.lewati=[];job.beres=new Set();
  if(!_rsV9(job.data))return;
  const rusak=await _cdPdfRusak(job.data);
  if(rusak.length)throw new Error('Isi PDF di backup bukan PDF utuh atau tidak cocok dengan sidiknya: '+rusak.map(x=>x.label).join(', ')+'.');
  let lain=_cdDokumenLain(job.data);
  if(job.data.kopra){
    const k=await _rsBaca('kopra');
    if(k&&k.owner_uid&&k.owner_uid!==_currentUser.uid){
      lain=lain.filter(d=>d.jenis!=='kopra'&&d.jenis!=='batch');
      job.lewati.push('Data Export Kopra tidak dipulihkan: hanya akun pemilik halaman Kopra yang boleh menggantinya.');
    }
  }
  const idx=((job.data.bgn||{}).idx||{}).hari||{};
  job.lain=lain.filter(d=>d.jenis!=='bgn_idx');
  // Indeks BGN ditulis per hari (syarat rules), sesudah dokumen harinya
  [...new Set(job.lain.filter(d=>d.jenis==='bgn').map(d=>d.tgl))].forEach(h=>{
    const iso=_cdIso(h);
    if(idx[iso])job.lain.push({jenis:'bgn',kol:'sims',id:'bgn_idx',bagian:'#'+iso,label:'Indeks Dokumen BGN '+iso,tgl:h,
      isi:idx[iso],tulis:{hari:{[iso]:idx[iso]},last:iso},ambil:x=>x&&x.hari&&x.hari[iso]});
  });
}
// cara: 'baru' = lewati kalau sudah ada (tahap sebelum data utama), 'isi' = jangan
// menimpa yang sudah ada, 'ganti' = samakan dengan backup.
async function _rsTulisDok(job,d,cara){
  const kunci=d.kol+'/'+d.id+(d.bagian||''),op={kunci,label:d.label+' ('+kunci+')'},ambil=d.ambil||(x=>x);
  if(job.beres.has(kunci))return;
  const lama=ambil(await _rsBaca(d.id,d.kol)),isi=d.jenis==='kopra'?_cdGabungPeka(d.isi,lama):d.isi;
  const cocok=x=>!!x&&_rsKanon(x)===_rsKanon(isi);
  if(cocok(lama))_rsSudahSesuai(job,op);
  else if(lama&&cara==='baru')return;
  else if(lama&&cara==='isi')_rsCatat(job,op,'dibiarkan');
  else{
    await _rsTulisTambahan(job,op,d.id,d.tulis||isi,d.tulis?{merge:true}:undefined,d.kol);
    if(!cocok(ambil(await _rsBaca(d.id,d.kol))))throw new Error('Verifikasi '+kunci+' gagal — isi di server tidak sama dengan backup.');
    _rsCatat(job,op,'terverifikasi');
  }
  job.beres.add(kunci);
}
// Sesudah data utama terverifikasi. Mengembalikan daftar yang masih perlu ditangani.
async function _rsEksekusiLain(job,lapor){
  const belum=[...job.lewati],bgn=new Map();
  for(const d of job.lain){
    if(d.jenis==='bgn'||d.jenis==='bgn_cfg'){const k=d.tgl||'setting';bgn.set(k,[...(bgn.get(k)||[]),d]);continue;}
    lapor('Menulis '+d.label+'...');
    await _rsTulisDok(job,d,'ganti');
  }
  for(const [h,dok] of bgn){
    lapor('Memeriksa Dokumen BGN '+h+'...');
    try{for(const d of dok)await _rsTulisDok(job,d,'isi');}
    catch(e){
      if(e.code!=='permission-denied')throw e;
      belum.push((h==='setting'?'Setting Dokumen BGN':'Dokumen BGN '+_cdIso(h))+' ditolak Firestore rules. Pulihkan lewat tools/backup (docs/backup-pemulihan.md).');
    }
  }
  const beda=[...bgn.keys()].filter(h=>(job.dok['sims/bgn_h_'+h]||{}).status==='dibiarkan');
  if(beda.length)belum.push('Dokumen BGN yang sudah ada di server berbeda dengan backup dan dipertahankan: '+beda.map(_cdIso).join(', ')+'.');
  if(_rsV9(job.data))belum.push(...await _rsPeriksaBerkas(job,lapor));
  return belum;
}
// Setiap berkas yang dirujuk HASIL AKHIR di server (bukan isi backup) harus ada dan
// utuh, termasuk yang dipertahankan. Hanya membaca: yang rusak dilaporkan, tidak
// ditimpa, karena bisa terikat persetujuan BGN.
async function _rsPeriksaBerkas(job,lapor){
  lapor('Memeriksa berkas di server...');
  const belum=[],M=job.data.manifest,B=job.data.berkas||{},A=job.data.arsip||{},hariBackup=(job.data.bgn||{}).hari||{};
  const utama=(await _rsBaca('data'))||{},c={...utama,arsip:{},bgn:{hari:{}},berkas:{}};
  for(const p of new Set([...Object.keys(A),...Object.keys(utama.arsip_ringkas||{}),...(utama.arsip_idx||[]).map(a=>a.periode)])){
    const x=A[p]||await _rsBaca(p,'sims_arsip'); // yang dari backup sudah diverifikasi saat ditulis
    if(x)c.arsip[p]=x;else belum.push('Arsip PO '+p+' tidak ada di backup maupun di server.');
  }
  const hari=new Set(Object.keys(hariBackup));
  for(const x of M.hilang.filter(_rsObj)){
    const id=(/^sims\/(.+)$/.exec(x.kunci)||[])[1],h=(/^bgn_h_(\d{8})$/.exec(id||'')||[])[1];
    if(h)hari.add(h);
    if(id&&!(await _rsBaca(id)))belum.push(x.dipakai+': dokumen '+x.kunci+' tidak ada di backup maupun di server.');
  }
  // Hari lain yang sudah ada di server ikut dipertahankan, jadi PDF-nya juga diperiksa
  let idx=null;
  try{idx=await _rsBaca('bgn_idx');}
  catch(e){
    if(e.code!=='permission-denied')throw e;
    belum.push('Indeks Dokumen BGN tidak boleh dibaca akun ini, jadi hari BGN di luar backup belum diperiksa.');
  }
  const diIndeks=new Set(Object.keys((idx&&idx.hari)||{}).map(t=>t.replace(/-/g,'')).filter(t=>/^\d{8}$/.test(t)));
  diIndeks.forEach(h=>hari.add(h));
  for(const h of [...hari].sort()){
    const x=await _rsBaca('bgn_h_'+h);
    if(x)c.bgn.hari[h]=x; // yang ditolak rules atau tercatat hilang sudah dilaporkan
    else if(diIndeks.has(h)&&!M.hilang.some(y=>_rsObj(y)&&y.kunci==='sims/bgn_h_'+h))belum.push('Dokumen BGN '+_cdIso(h)+' tercatat di indeks server, tetapi dokumen sims/bgn_h_'+h+' tidak ada.');
  }
  const rujukan=_cdRujukan(c);let n=0,galat=null;
  await _cdPar(rujukan,async r=>{
    if(galat)return; // dilempar setelah semua berhenti, supaya lapor() tidak menimpa pesan gagal
    // Isi yang baru ditulis/dicocokkan sudah terbukti sama dengan backup
    let isi=['sama','terverifikasi'].includes((job.dok['sims_files/'+r.id]||{}).status)?B[r.id]:null;
    if(!isi)try{isi=await _rsBaca(r.id,'sims_files');}
    catch(e){
      if(e.code==='permission-denied')belum.push(r.dipakai+': berkas '+r.id+' tidak boleh dibaca akun ini, jadi belum diperiksa.');
      else galat=e;
      return;
    }
    if(!isi&&typeof utama['file_'+r.id]==='string')isi={data:utama['file_'+r.id]}; // lampiran lama
    if(isi&&_cdBerkasSah(r,isi))c.berkas[r.id]=isi;
    else if(isi)belum.push(r.dipakai+': isi berkas '+r.id+' di server rusak.');
    else if(!r.opsional)belum.push(r.dipakai+': berkas '+r.id+' tidak ada di '+(B[r.id]?'server.':'backup maupun di server.'));
    lapor('Memeriksa berkas di server '+(++n)+'/'+rujukan.length+'...');
  });
  if(galat)throw galat;
  (await _cdPdfRusak(c)).forEach(x=>belum.push(x.label+': isi PDF di server rusak atau tidak cocok dengan SHA-256-nya, tidak ditimpa ('+x.id.join(', ')+').'));
  return belum;
}
// Entri log yang sama dipakai sampai restore file ini sukses, termasuk kalau
// halaman dimuat ulang di antara dua percobaan (berlaku 24 jam).
function _rsEntriLog(job){
  if(job.entri)return job.entri;
  try{
    const s=JSON.parse(localStorage.getItem(RESTORE_JOB_KEY)||'null');
    if(s&&s.sidik===job.sidik&&s.entri&&s.entri.id&&Date.now()-s.waktu<864e5)job.entri=s.entri;
  }catch(e){}
  if(!job.entri)job.entri=buatEntriLog('restore_backup','Restore backup','sistem','','',job.data.exported||'tanggal tidak tercatat');
  try{localStorage.setItem(RESTORE_JOB_KEY,JSON.stringify({sidik:job.sidik,entri:job.entri,waktu:Date.now()}));}catch(e){}
  return job.entri;
}
async function _rsEksekusi(job,lapor){
  lapor('Memeriksa data di server...');
  const kini=(await _rsBaca('data'))||{};
  if(!job.kini)job.kini=kini;
  // Data server bisa sudah berubah sejak ringkasan ditampilkan
  const hasil=_rsPeriksa(job.data,kini);
  if(hasil.galat.length)throw new Error('Backup tidak cocok dengan data server terbaru: '+hasil.galat.slice(0,3).join(' '));
  job.hasil=hasil;
  await _rsSiapkanLain(job);

  for(const d of job.lain.filter(d=>d.jenis==='lampiran'||d.jenis==='batch')){
    lapor('Menulis '+d.label+' yang belum ada di server...');
    await _rsTulisDok(job,d,'baru');
  }
  for(const a of hasil.akons){
    lapor('Menulis konsumsi arsip '+a.p+'...');
    await _rsTulisAkons(job,a,kini);
  }
  for(const [b,entri] of hasil.logLama){
    lapor('Menulis log lama '+b+'...');
    await _rsTulisLog(job,b,entri);
  }

  lapor('Menulis data utama...');
  const entri=_rsEntriLog(job),isi={};
  Object.keys(RESTORE_BIDANG).forEach(k=>{if(job.data[k]!==undefined)isi[k]=job.data[k];});
  isi.log=[entri,...(job.data.log||kini.log||[]).filter(l=>l.id!==entri.id)];
  const sama=d=>!!d&&Object.keys(isi).every(k=>_rsPunya(d,k)&&_rsKanon(d[k])===_rsKanon(isi[k]));
  let tolak=null;
  // simpan_rev sengaja tidak ditulis: tab lain menerima snapshot dengan revisi yang
  // sama atau lebih baru, sedangkan revisi yang mundur akan mereka abaikan.
  try{
    await _rsTulis('data',isi,{mergeFields:Object.keys(isi)}); // bukan merge:true, lihat _tulisServerInti
    job.utama='tidak-pasti'; // diterima server, belum diverifikasi
  }catch(e){
    if(e.tanpaKonfirmasi){job.utama='tidak-pasti';throw e;} // masih bisa menyusul masuk
    tolak=e;
  }
  lapor('Memverifikasi data utama...');
  let cek;
  try{cek=await _rsBaca('data');}catch(e){job.utama='tidak-pasti';throw tolak||e;}
  if(!sama(cek)){
    if(tolak)throw tolak;
    throw new Error('Verifikasi gagal — data utama di server tidak sama dengan backup. Mungkin ada pengguna lain yang menyimpan bersamaan.');
  }
  job.utama='terverifikasi';
}
let _rsKunciKe=0;         // membatalkan pembukaan kunci tertunda dari percobaan lama
let _rsAntreTuntas=false;
function _rsHentikanTimer(){if(_saveTimer){clearTimeout(_saveTimer);_saveTimer=null;}}
async function _rsKunci(){
  _restoreLock='jalan';_rsKunciKe++;_rsAntreTuntas=false;
  _rsHentikanTimer();
  // Disalin sebelum await pertama: edit selama menunggu antrean sudah ditolak
  // saveData. Semua key, bukan hanya _dirty — transaksi yang sedang berjalan
  // mengosongkan _dirty dan mengisinya lagi kalau gagal. Saat diulang tanpa kunci
  // sempat dibuka, salinan pertama yang berlaku.
  if(!_isiKunci){_isiKunci={};Object.keys(_cache).forEach(k=>{if(!k.startsWith('file_'))_isiKunci[k]=stripUndefined(_cache[k]);});}
  // Transaksi yang sudah berjalan harus tuntas dulu; yang masih mengantre
  // ditolak oleh _tulisServerInti begitu gilirannya tiba.
  try{await _rsTunggu(()=>_antreanTulis,'penyimpanan sebelumnya');}
  catch(e){throw new Error('Penyimpanan sebelumnya belum selesai. Periksa koneksi internet.');}
  _rsAntreTuntas=true;
  _rsHentikanTimer(); // transaksi yang gagal memasang timer percobaan ulang
}
// saveData yang ditolak selama terkunci sudah terlanjur mengubah _cache. Tanpa
// langkah ini gabung3 membacanya sebagai edit sah (beda dari _dasar) dan ikut
// mengirimnya di simpan berikutnya. Edit sebelum kunci dipasang (_dirty) diambil
// dari _isiKunci, yang sudah memuat hasil transaksi yang ditunggu (js/data.js).
function _rsPulihkanCache(){
  const s=_isiKunci||{};_isiKunci=null;
  Object.keys(_cache).forEach(k=>{
    if(k.startsWith('file_'))return;
    if(_dirty.has(k)){if(_rsPunya(s,k))_cache[k]=s[k];}
    else if(_dasar[k]!==undefined)_cache[k]=stripUndefined(_dasar[k]);
  });
  _rc.invalidate();
}
// Dipanggil hanya kalau data utama pasti tidak berubah: ambil ulang data server
// (snapshot selama terkunci dilewati), lalu lanjutkan simpan yang tertunda.
// loadAllData menggabungkan isi server ke _cache dan memperbarui _dasar. Kunci
// tetap terpasang ('muat') sampai isi server itu diterima: edit selama menunggu
// ditolak, dan _isiKunci masih menjadi batas edit yang sah — juga kalau "Coba
// lagi" ditekan sebelum pemuatan selesai.
function _rsBukaKunci(){
  if(!_rsAntreTuntas){
    // Transaksi lama masih berjalan: memuat ulang sekarang mengacaukan _dasar yang
    // sedang dipakainya, jadi kunci baru dibuka setelah transaksi itu tuntas.
    const ke=_rsKunciKe;
    _antreanTulis.then(()=>{if(ke===_rsKunciKe){_rsAntreTuntas=true;_rsBukaKunci();}});
    return;
  }
  _rsHentikanTimer();
  _restoreLock='muat';
  loadAllData().then(()=>{
    if(_restoreLock||!_dirty.size)return;
    if(_saveTimer)clearTimeout(_saveTimer); // bisa berisi timer yang sudah lewat selama terkunci
    _saveTimer=setTimeout(_flushSave,300);
  });
}
// Dipanggil loadAllData (js/data.js) tepat sebelum isi server digabung. Harus sinkron.
function _rsSelesaiMuat(){_rsPulihkanCache();_restoreLock='';}
async function jalankanRestore(){
  const job=_rsJob;
  if(!job||job.jalan||job.selesai||job.hasil.galat.length)return;
  job.jalan=true;job.dicoba=true;
  const lapor=t=>{job.pesan={jenis:'info',judul:t,isi:'Jangan tutup halaman ini.'};_rsRender();};
  try{
    lapor('Menyiapkan restore...');
    await _rsKunci();
    // Data utama yang sudah terverifikasi tidak ditulis ulang saat "Coba lagi":
    // pengguna lain mungkin sudah menyimpan di atasnya.
    if(job.utama!=='terverifikasi')await _rsEksekusi(job,lapor);
    const belum=await _rsEksekusiLain(job,lapor);
    job.jalan=false;job.selesai=true;job.sukses=!belum.length;
    _rsTutupTab();
    try{localStorage.removeItem(RESTORE_JOB_KEY);}catch(e){}
    if(belum.length){ // tidak memuat ulang sendiri supaya daftarnya sempat dibaca
      job.pesan={jenis:'ingat',judul:'Data utama sudah dipulihkan dan diverifikasi, tetapi pemulihan BELUM LENGKAP.',isi:'Catat daftar ini sebelum memuat ulang halaman. Cara menanganinya ada di docs/backup-pemulihan.md.',daftar:belum};
      _rsRender();return;
    }
    job.pesan={jenis:'ok',judul:'Restore berhasil dan sudah diverifikasi di server.',isi:(_rsV9(job.data)?'':'Backup versi lama tidak membawa lampiran, jadi lampiran tidak diperiksa. ')+'Memuat ulang halaman...'};
    _rsRender();
    setTimeout(_rsMuatUlang,_rsJedaMuat);
  }catch(e){
    console.error('[SIMS] Restore gagal:',e);
    job.jalan=false;
    const daftar=_rsLaporanDok(job);
    const sudah=daftar.length?' Status dokumen tambahan di bawah ini; "Coba lagi" tidak akan menggandakan isinya:':'';
    if(job.utama==='terverifikasi')job.pesan={jenis:'galat',judul:'Data utama sudah dipulihkan, tetapi dokumen lain belum selesai.',
      isi:e.message+' Klik "Coba lagi" untuk melanjutkan; data utama tidak ditulis ulang.'+sudah,daftar};
    else if(job.utama==='tidak-pasti')job.pesan={jenis:'galat',judul:'Restore belum terverifikasi — data utama di server mungkin sudah tergantikan.',
      isi:e.message+' Penyimpanan dikunci supaya data lama tidak menimpa hasil restore. Klik "Coba lagi", atau muat ulang halaman untuk melihat isi server saat ini (perubahan yang belum tersimpan akan hilang).'+sudah,daftar};
    else{
      job.pesan={jenis:'galat',judul:'Restore gagal — data utama di server tidak diubah oleh restore.',isi:e.message+sudah,daftar};
      _rsBukaKunci();
    }
    _rsRender();
  }
}
// Isi tab ini usang dan tidak boleh tersimpan lagi atau tertahan beforeunload.
// Kunci tidak pernah dibuka; _cache dan _dasar baru dibangun dari server setelah
// muat ulang. Cadangan offline ikut dibuang supaya data sebelum restore tidak
// menjadi _dasar kalau server tidak terjangkau saat itu.
function _rsTutupTab(){
  _restoreLock='selesai';_dirty.clear();_rsHentikanTimer();_isiKunci=null;
  try{localStorage.removeItem('sims_cache');}catch(e){}
}
function _rsMuatUlang(){location.reload();}
function muatUlangRestore(){
  _rsTutupTab();
  _rsMuatUlang();
}
