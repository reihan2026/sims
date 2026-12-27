// Jalankan: node --test tests/cadangan.test.js
// Backup versi 9 dan pemulihannya, memakai js/ asli dan Firestore tiruan. Semua data
// sintetis (serverLengkapSintetis di firestore-palsu.js); tidak ada jaringan.
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const zlib=require('node:zlib');
const kripto=require('node:crypto');
const ALAT=require('../tools/backup/sims-backup.js');
const C=require('../js/cadangan.js');

const akar=path.join(__dirname,'..'),src=f=>fs.readFileSync(path.join(akar,f),'utf8');
const tidur=ms=>new Promise(r=>setTimeout(r,ms));
const klon=x=>JSON.parse(JSON.stringify(x));
const PALSU=new Function(src('tests/firestore-palsu.js')+';return{buatFirestorePalsu,serverLengkapSintetis,serverSintetis,pngSintetis,jpegSintetis,pngTerpotongSintetis,pdfSintetis,sha256Sintetis,tambahHariBgnSintetis};')();
const sama=(a,b,pesan)=>assert.equal(C._cdKanon(a),C._cdKanon(b),pesan);
const LPDH='bgn_'+PALSU.serverLengkapSintetis().bgn_h_20260105.docs.lpdh.key; // + '_0' / '_1'

// Pembuka berkas mandiri: gagal kalau strukturnya tidak benar-benar bisa dibaca.
function bukaPng(url){
  const b=Buffer.from(url.split(',')[1],'base64');assert.equal(b.toString('latin1',0,8),'\x89PNG\r\n\x1a\n');
  let i=8,lebar=0,idat=[],akhir=false;
  while(i<b.length){
    const n=b.readUInt32BE(i),jenis=b.toString('latin1',i+4,i+8),isi=b.subarray(i+8,i+8+n);
    if(zlib.crc32)assert.equal(b.readUInt32BE(i+8+n),zlib.crc32(b.subarray(i+4,i+8+n)),'CRC '+jenis);
    if(jenis==='IHDR')lebar=isi.readUInt32BE(0);if(jenis==='IDAT')idat.push(isi);if(jenis==='IEND')akhir=true;
    i+=12+n;
  }
  assert.ok(akhir);assert.equal(zlib.inflateSync(Buffer.concat(idat)).length,lebar*(lebar*3+1));
}
function bukaPdf(biner){ // mengikuti startxref → xref → objek, lalu mengembalikan teks halaman
  const x=Number(/startxref\n(\d+)\n%%EOF\n$/.exec(biner)[1]);assert.equal(biner.slice(x,x+4),'xref');
  const baris=biner.slice(x).split('\n').slice(3,8);
  baris.forEach((l,i)=>assert.ok(biner.slice(Number(l.slice(0,10))).startsWith((i+1)+' 0 obj'),'objek '+(i+1)));
  const m=/<<\/Length (\d+)>>\nstream\n/.exec(biner),mulai=m.index+m[0].length;
  assert.equal(biner.substr(mulai+Number(m[1]),10),'\nendstream');
  return/\((.*)\) Tj/.exec(biner.substr(mulai,Number(m[1])))[1];
}
// Semua lampiran dan PDF di peta {sims_files/id: isi} dibuka satu per satu
function bukaSemua(dok,hari){
  ['nota_I1','invv_V1','kop_M1'].forEach(id=>bukaPng(dok['sims_files/'+id].data));
  assert.equal(bukaPdf(Buffer.from(dok['sims_files/invv_VX'].data.split(',')[1],'base64').toString('latin1')),'INV-V-002 sintetis');
  Object.entries(hari.docs).forEach(([j,x])=>{
    const biner=Buffer.from([0,1].map(i=>dok['sims_files/bgn_'+x.key+'_'+i].d).join(''),'base64').toString('latin1');
    assert.equal(bukaPdf(biner),'BGN '+j+' 2026-01-05');
    assert.equal(kripto.createHash('sha256').update(biner,'latin1').digest('hex'),x.sha);
  });
}

async function siapkan(awal,uid='uji'){
  const el={},simpan=new Map(),unduhan=[],dialog=[];
  const buatEl=()=>({style:{},textContent:'',innerHTML:'',classList:{add(){},remove(){},toggle(){},contains:()=>false},click(){unduhan.push(this.download);}});
  const ctx=vm.createContext({
    console:{log(){},warn(){},error(){}},clearTimeout,TextEncoder,atob,crypto:globalThis.crypto||require('node:crypto').webcrypto,
    setTimeout:(f,ms)=>{const t=setTimeout(f,ms);if(ms>1000)t.unref();return t;}, // batas waktu server tidak menahan proses tes
    window:{addEventListener(){}},Blob:class{constructor(p){ctx.__unduh=p.join('');}},URL:{createObjectURL:()=>'blob:uji',revokeObjectURL(){}},
    confirm:t=>{dialog.push(t);return true;},alert:t=>dialog.push(t),
    localStorage:{getItem:k=>simpan.has(k)?simpan.get(k):null,setItem:(k,v)=>simpan.set(k,String(v)),removeItem:k=>simpan.delete(k)},
    document:{addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],body:buatEl(),createElement:buatEl,
      getElementById:id=>/^(restore-|modal-restore$|toast$)/.test(id)?(el[id]=el[id]||buatEl()):null}
  });
  const js=s=>vm.runInContext(s,ctx);
  vm.runInContext(src('tests/firestore-palsu.js'),ctx);
  ctx.__awal=JSON.stringify(awal);
  js(`var palsu=buatFirestorePalsu(JSON.parse(__awal)),db=palsu.db,firebase=palsu.firebase;let _currentUser={uid:'${uid}',email:'penguji@example.test'};`);
  ['utils','gabung','data','misc','cadangan','restore'].forEach(f=>vm.runInContext(src('js/'+f+'.js'),ctx,{filename:f+'.js'}));
  js('var muatUlang=0;_rsMuatUlang=()=>{muatUlang++;};_rsBatasWaktu=200;_rsJedaMuat=5;');
  await js('loadAllData()');
  const u={js,el,ctx,unduhan,dialog,simpan,palsu:ctx.palsu,
    dok:id=>{const x=ctx.palsu.dok.get(id);return x===undefined?undefined:klon(x);},
    isi:()=>klon(Object.fromEntries(ctx.palsu.dok)),
    tulis:()=>klon(ctx.palsu.jurnal).filter(j=>j.op==='set').map(j=>j.id),
    body:()=>el['restore-body'].innerHTML,
    backup:async()=>JSON.parse(await js(`buatCadangan(_cdBacaServer,{uid:'${uid}',jeda:0}).then(c=>JSON.stringify(c))`)),
    buka:c=>{ctx.__teks=JSON.stringify(c);js(`_rsBuka(__teks,'uji.json')`);},
    galat:()=>klon(js('_rsJob.hasil.galat')),jalan:()=>js('jalankanRestore()')};
  return u;
}
const lengkap=()=>PALSU.serverLengkapSintetis();
const segel=c=>{c.manifest=C._cdManifest(c,c.manifest);return c;}; // manifest dihitung ulang setelah isi diubah

test('daftar bidang data utama sama dengan yang dipulihkan restore',async()=>{
  const u=await siapkan({});
  assert.deepEqual([...C.CADANGAN_UTAMA].sort(),klon(u.js('Object.keys(RESTORE_BIDANG)')).sort());
});

test('backup biasa memuat semua bagian dari server, bukan dari cache browser',async()=>{
  const s=lengkap(),u=await siapkan(s);
  u.js(`_cache.file_invv_V1='data:image/png;base64,CACHE-BASI';`);
  const c=await u.backup(),M=c.manifest;
  assert.equal(c.ver,'9');assert.equal(M.cakupan,'biasa');assert.equal(M.lengkap,true,JSON.stringify(M.hilang));
  sama(c.po,s.data.po);sama(c.arsip['2026-01'],s['sims_arsip/2026-01']);sama(c.akons['2026-01'],s['akons_2026-01']);
  sama(c.log_lama['2026-01'],s['log_2026-01'].entries);sama(c.kopra.batch.KB1,s.kopra_b_KB1);sama(c.bgn.hari['20260105'],s.bgn_h_20260105);
  // 2 invoice + 1 nota item + 1 logo + 4 PDF x 2 potong
  assert.equal(Object.keys(c.berkas).length,12);
  Object.entries(c.berkas).forEach(([k,x])=>sama(x,s['sims_files/'+k],k));
  assert.deepEqual(M.total,{aktif:{po:1,invv:1,invd:1,nilai_invv:1000,nilai_invd:1400,dibayar_vendor:400,diterima_dapur:0},
    arsip:{periode:1,po:1,invv:1,invd:1,nilai_invv:5000,nilai_invd:7000,dibayar_vendor:5000,diterima_dapur:7000},
    kopra:{batch:1,transfer:2,nilai:3000},bgn_hari:1,berkas:12});
});

test('backup biasa tidak memuat rahasia, paraf, atau tanda tangan, dan menyebutkannya',async()=>{
  const s=lengkap(),u=await siapkan(s),c=await u.backup(),teks=JSON.stringify(c);
  assert.doesNotMatch(teks,/RAHASIA/);
  assert.equal(teks.includes(s.bgn_ttd_uji.png.split(',')[1]),false,'gambar tanda tangan/paraf');
  Object.keys(s).filter(k=>/_ttd_\d+$/.test(k)).forEach(k=>assert.equal(teks.includes(s[k].d),false,k));
  assert.equal(c.kopra.utama.settings.tab,'Monitoring VA');assert.equal(c.bgn.cfg.settings.nama_ttd,'Pemilik Uji');
  assert.deepEqual(c.manifest.dikecualikan.map(x=>x.kunci).sort(),
    ['bgn_20260105_kuitansi_v1_ttd_0','bgn_20260105_lpdh_v1_ttd_0','bgn_20260105_spm_bb_v1_ttd_0','bgn_20260105_spm_ops_v1_ttd_0','paraf_M1']);
  assert.match(c.manifest.tidak_termasuk.join(' '),/API key.*Token.*tanda tangan pemilik.*Paraf/);
});

test('akun selain pemilik Kopra tidak mengekspor data Kopra',async()=>{
  const u=await siapkan(lengkap(),'orang-lain'),c=await u.backup();
  assert.equal(c.kopra,undefined);assert.equal(c.manifest.lengkap,false);
  assert.match(c.manifest.tidak_termasuk[0],/Export Kopra/);
});

test('berkas hilang atau rusak dicatat, bukan dianggap ada',async()=>{
  const s=lengkap(),pdf=LPDH+'_1';
  delete s['sims_files/invv_VX'];delete s['sims_arsip/2026-01'].arsip_at;s['sims_files/'+pdf].d='XX';
  const u=await siapkan(s),c=await u.backup();
  assert.equal(c.manifest.lengkap,false);
  assert.deepEqual(c.manifest.hilang.map(x=>x.kunci).sort(),[LPDH+'_0',pdf,'invv_VX']);
  assert.match(c.manifest.hilang.find(x=>x.kunci==='invv_VX').dipakai,/INV-V-002/);
  assert.equal(c.berkas[pdf],undefined);
  u.buka(c);assert.deepEqual(u.galat(),[]);assert.match(u.body(),/TIDAK lengkap/);
});

test('fixture PNG/PDF sintetis benar-benar bisa dibuka dan SHA-256-nya benar',()=>{
  const s=lengkap();bukaSemua(s,s.bgn_h_20260105);
  ['','abc','x'.repeat(55),'x'.repeat(64),PALSU.pdfSintetis('uji')].forEach(t=>
    assert.equal(PALSU.sha256Sintetis(t),kripto.createHash('sha256').update(t,'latin1').digest('hex')));
});

test('lampiran yang bukan berkas valid ditolak',async()=>{
  const png=PALSU.pngSintetis(9,9,9),pdf='data:application/pdf;base64,'+btoa(PALSU.pdfSintetis('uji')),jpg=PALSU.jpegSintetis().split(',')[1];
  const sah=[png,pdf,'data:image/jpeg;base64,'+jpg,'data:image/png;base64,'+jpg,'data:image/heic;base64,AAAA','data:application/pdf;name=a.pdf;base64,'+pdf.split(',')[1]];
  const salah=['data:broken','data:','data:image/png;base64,','data:image/png;base64,####','data:image/png,abc',png.slice(0,-1),
    'data:image/png;base64,'+btoa('bukan gambar'),'data:application/pdf;base64,'+btoa('hello world!'),png.replace('image/png','application/pdf'),
    'data:application/pdf;base64,'+btoa(PALSU.pdfSintetis('uji').slice(0,300)),'data:image/png;base64,'+btoa(atob(png.split(',')[1]).slice(0,60)),null,{}];
  sah.forEach(x=>assert.equal(C._cdLampiranSah(x),true,x.slice(0,40)));
  salah.forEach(x=>assert.equal(C._cdLampiranSah(x),false,String(x).slice(0,40)));
  const s=lengkap();s['sims_files/invv_V1'].data='data:broken';
  const c=await (await siapkan(s)).backup();
  assert.equal(c.manifest.lengkap,false);assert.equal(c.berkas.invv_V1,undefined);
  assert.deepEqual(c.manifest.hilang.map(x=>x.kunci),['invv_V1']);assert.match(c.manifest.hilang[0].dipakai,/isi tidak sah/);
});

test('gambar terpotong atau tanpa isi gambar ditolak; gambar utuh diterima',async()=>{
  const biner=url=>atob(url.split(',')[1]),url=(jenis,s)=>'data:image/'+jenis+';base64,'+btoa(s);
  const png=biner(PALSU.pngSintetis(9,9,9)),jpg=biner(PALSU.jpegSintetis());
  const gif=atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'),webp=atob('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA');
  const semua={png,jpeg:jpg,gif,webp};
  // Data tambahan setelah akhir gambar (umum di foto HP) tidak membuatnya rusak
  Object.entries(semua).forEach(([j,s])=>[s,s+'ekor'].forEach(x=>assert.equal(C._cdLampiranSah(url(j,x)),true,j)));
  // Dipotong di titik mana pun
  Object.entries(semua).forEach(([j,s])=>{for(let n=1;n<s.length;n++)assert.equal(C._cdLampiranSah(url(j,s.slice(0,n))),false,j+' '+n+' byte');});
  const iIdat=png.indexOf('IDAT')-4,iIend=png.indexOf('IEND')-4,iSof=jpg.indexOf('\xff\xc0'),iSos=jpg.indexOf('\xff\xda');
  const salah={
    'PNG 12 byte tanpa IHDR/IDAT':PALSU.pngTerpotongSintetis(),
    'JPEG 3 byte':url('jpeg','\xff\xd8\xff'),
    'PNG tanpa IDAT':url('png',png.slice(0,iIdat)+png.slice(iIend)),
    'PNG tanpa IHDR':url('png',png.slice(0,8)+png.slice(iIdat)),
    'PNG dengan isi berubah':url('png',png.slice(0,iIdat+20)+'\x55'+png.slice(iIdat+21)),
    'JPEG tanpa data piksel':url('jpeg',jpg.slice(0,iSos+10)+'\xff\xd9'),
    'JPEG tanpa ukuran':url('jpeg',jpg.slice(0,iSof)+jpg.slice(iSof+13)),
    'JPEG hanya awal dan akhir':url('jpeg','\xff\xd8\xff\xd9')
  };
  for(const [nama,data] of Object.entries(salah)){
    assert.equal(C._cdLampiranSah(data),false,nama);
    const s=lengkap();s['sims_files/invv_V1'].data=data;
    const c=await (await siapkan(s)).backup();
    assert.equal(c.manifest.lengkap,false,nama);assert.deepEqual(c.manifest.hilang.map(x=>x.kunci),['invv_V1'],nama);
  }
  // File backup yang terlanjur membawanya juga ditolak
  const c=await (await siapkan(lengkap())).backup();c.berkas.invv_V1.data=salah['JPEG 3 byte'];segel(c);
  assert.match(C._cdPeriksa(c).galat.join(' '),/Isi berkas invv_V1 tidak sah/);
});

test('PDF BGN yang bukan PDF ditolak walau SHA-256-nya cocok',async t=>{
  const sha=isi=>kripto.createHash('sha256').update(isi,'latin1').digest('hex'),TTD='bgn_20260105_lpdh_v1_ttd_0';
  // Mengganti isi lpdh beserta SHA-256 di metadatanya; berkas(id) → dokumen potongannya
  const ganti=(hari,berkas,isi)=>{const b=btoa(isi);hari.docs.lpdh.sha=sha(isi);berkas(LPDH+'_0').d=b.slice(0,8);berkas(LPDH+'_1').d=b.slice(8);};
  const kasus={'teks biasa':'plain text, not a PDF','kepala dan akhir tanpa objek':'%PDF-1.4\nbukan PDF\n%%EOF\n','PDF terpotong':PALSU.pdfSintetis('uji').slice(0,300)};
  const asli=await (await siapkan(lengkap())).backup();
  for(const [nama,isi] of Object.entries(kasus))await t.test(nama,async()=>{
    // Backup dari server
    const s=lengkap();ganti(s.bgn_h_20260105,id=>s['sims_files/'+id],isi);
    const c=await (await siapkan(s)).backup();
    assert.equal(c.manifest.lengkap,false);assert.deepEqual(c.manifest.hilang.map(x=>x.kunci).sort(),[LPDH+'_0',LPDH+'_1']);
    assert.match(c.manifest.hilang[0].dipakai,/bukan PDF utuh/);assert.equal(c.berkas[LPDH+'_0'],undefined);
    // File backup yang terlanjur membawanya
    const b=klon(asli);ganti(b.bgn.hari['20260105'],id=>b.berkas[id],isi);segel(b);
    assert.deepEqual((await C._cdPdfRusak(b)).map(x=>x.label),['BGN 2026-01-05 lpdh']);
    assert.match((await ALAT.periksaIsi(b)).galat.join(' '),/BGN 2026-01-05 lpdh: bukan PDF utuh/);
    const u=await siapkan(PALSU.serverSintetis());u.buka(b);assert.deepEqual(u.galat(),[]);await u.jalan();
    assert.match(u.body(),/bukan PDF utuh.*BGN 2026-01-05 lpdh/);assert.deepEqual(u.tulis(),[]);
    // Berkas di server yang dipertahankan restore
    const v=await siapkan(s);v.buka(asli);await v.jalan();
    assert.equal(v.js('_rsJob.selesai'),true,v.body());assert.equal(v.js('_rsJob.sukses'),false);
    assert.match(v.body(),/BGN 2026-01-05 lpdh: isi PDF di server rusak/);
  });
  await t.test('PDF bertanda tangan di backup terlindungi',async()=>{
    const s=lengkap(),isi=kasus['teks biasa'];s.bgn_h_20260105.signed.lpdh.sha=sha(isi);s['sims_files/'+TTD].d=btoa(isi);
    const c=await ALAT.buatDariDb(PALSU.buatFirestorePalsu(s).db,{jeda:0});
    assert.equal(c.manifest.lengkap,false);assert.deepEqual(c.manifest.hilang.map(x=>x.kunci),[TTD]);
  });
});

test('PO yang tetap ada di data aktif dan arsip: backup ditandai tidak lengkap beserta penyebabnya',async()=>{
  const s=lengkap();s['sims_arsip/2026-01'].po.push(s.data.po[0]);
  const u=await siapkan(s),c=await u.backup();
  assert.equal(c.manifest.lengkap,false);assert.deepEqual(c.manifest.hilang,[]);assert.match(c.manifest.masalah[0],/aktif sekaligus arsip.*PO-UJI-1/);
  u.js('var _asliBuat=buatCadangan;buatCadangan=(b,o)=>_asliBuat(b,{...o,jeda:0});');
  await u.js('backupData()');
  assert.match(u.unduhan[0],/TIDAK-LENGKAP/);assert.match(u.dialog[0],/PO-UJI-1/);
  u.buka(c);assert.deepEqual(u.galat(),[]);assert.match(u.body(),/TIDAK lengkap/);
});

test('lampiran lama di dokumen utama tetap terbawa',async()=>{
  const s=lengkap();s.data.file_invv_V1=s['sims_files/invv_V1'].data;delete s['sims_files/invv_V1'];
  const c=await (await siapkan(s)).backup();
  assert.equal(c.manifest.lengkap,true);assert.equal(c.berkas.invv_V1.data,s.data.file_invv_V1);
});

test('data utama berubah selama dibaca: diulang sampai konsisten',async()=>{
  const u=await siapkan(lengkap());let n=0;
  u.palsu.saatGet=(id,isi)=>{if(id==='sims_arsip/2026-01'&&!n++){const d=u.palsu.dok.get('data');u.palsu.dok.set('data',{...d,ctr_pov:9});}};
  const c=await u.backup();assert.equal(c.ctr_pov,9);assert.equal(n,2);
});

test('tombol Backup mengunduh berkas yang bisa dibuka lagi; server gagal ditandai tidak lengkap',async()=>{
  const u=await siapkan(lengkap());await u.js('backupData()');
  assert.match(u.unduhan[0],/^SIMS-backup-\d{4}-\d{2}-\d{2}\.json$/);assert.deepEqual(u.dialog,[]);
  assert.ok(u.simpan.has('sims_last_backup'));
  u.buka(JSON.parse(u.ctx.__unduh));assert.deepEqual(u.galat(),[]);
  u.js('_rsJob=null');u.palsu.saatGet=()=>'tolak';await u.js('backupData()');
  assert.match(u.unduhan[1],/TIDAK-LENGKAP/);assert.match(u.dialog[0],/Arsip, lampiran, Kopra, dan BGN TIDAK ikut/);
  const c=JSON.parse(u.ctx.__unduh);assert.equal(c.manifest.lengkap,false);assert.equal(c.arsip,undefined);
  u.palsu.saatGet=null;u.buka(c);assert.deepEqual(u.galat(),[]);
});

test('backup yang diubah atau terpotong ditolak sebelum ada penulisan',async t=>{
  const asli=await (await siapkan(lengkap())).backup();
  const kasus=[
    ['total arsip diubah',c=>{c.arsip['2026-01'].invv[0].total=1;},/tidak sama dengan manifest: arsip/],
    ['berkas dihapus',c=>{delete c.berkas.invv_VX;},/Berkas rusak atau hilang dari backup: invv_VX/],
    ['isi berkas diubah',c=>{c.berkas.invv_V1.data+='A';},/Berkas rusak/],
    ['bagian BGN dihapus',c=>{delete c.bgn;},/manifest: bgn/],
    ['rujukan tanpa berkas',c=>{delete c.berkas.invv_VX;segel(c);},/INV-V-002 merujuk berkas yang tidak ada/],
    ['id berkas berbahaya',c=>{c.berkas['a/b']={data:'data:x'};segel(c);},/isi tidak valid: a\/b/],
    ['arsip bukan daftar',c=>{c.arsip['2026-01'].po={};},/"arsip" memuat isi tidak valid|&quot;arsip&quot; memuat isi tidak valid/],
    ['backup terlindungi',c=>{c.manifest.cakupan='terlindungi';},/hanya dipulihkan lewat tools\/backup/]
  ];
  for(const [nama,ubah,pola] of kasus)await t.test(nama,async()=>{
    const u=await siapkan(PALSU.serverSintetis()),c=klon(asli);ubah(c);u.buka(c);
    assert.match(u.body(),pola);await u.jalan();assert.deepEqual(u.tulis(),[]);
  });
  await t.test('PDF yang tidak cocok SHA-256',async()=>{
    const u=await siapkan(PALSU.serverSintetis()),c=klon(asli);
    c.berkas[LPDH+'_1'].d='XX';segel(c);u.buka(c);await u.jalan();
    assert.match(u.body(),/tidak cocok dengan sidiknya: BGN 2026-01-05 lpdh/);assert.deepEqual(u.tulis(),[]);
  });
});

test('restore ke server kosong: total, relasi, dan berkas kembali; yang tidak dibawa dilaporkan',async()=>{
  const c=await (await siapkan(lengkap())).backup(),u=await siapkan({});
  u.buka(c);assert.deepEqual(u.galat(),[]);assert.match(u.body(),/Arsip PO/);
  await u.jalan();await tidur(20);
  assert.equal(u.js('_rsJob.selesai'),true,u.body());
  assert.equal(u.js('_rsJob.sukses'),false,'paraf dan PDF bertanda tangan belum ada');assert.match(u.body(),/BELUM LENGKAP/);
  assert.equal(u.js('muatUlang'),0,'daftar yang perlu ditangani harus sempat dibaca');
  bukaSemua(u.isi(),u.dok('bgn_h_20260105'));
  assert.match(u.body(),/paraf_M1 tidak ada di backup maupun di server/);assert.match(u.body(),/bgn_20260105_lpdh_v1_ttd_0/);
  const v=await siapkan(u.isi()),h=await v.backup();
  sama(h.manifest.total,c.manifest.total);sama(h.manifest.sidik_berkas,c.manifest.sidik_berkas);
  ['po','invv','invd','arsip','log_lama','kopra','bgn'].forEach(k=>sama(h[k],c[k],k));
  assert.equal(h.akons['2026-01'].ver,c.akons['2026-01'].ver);sama(h.akons['2026-01'].rows,c.akons['2026-01'].rows);
  assert.equal(h.invv[0].po_id,h.po[0].id);assert.equal(h.arsip['2026-01'].invv[0].po_id,h.arsip['2026-01'].po[0].id);
});

test('data utama gagal: lampiran dan arsip di server tidak berubah; retry menyamakan dan menjaga token',async()=>{
  const c=await (await siapkan(lengkap())).backup(),s=lengkap();
  s['sims_files/invv_V1'].data='data:image/png;base64,QkFSVQ==';delete s['sims_files/nota_I1'];
  s['sims_arsip/2026-01'].po.push({id:'PZ',no:'PO-UJI-Z',date:'2026-01-09',items:[]});
  s.kopra.settings.gas_token='RAHASIA-baru';s.kopra.remarks=[];
  const u=await siapkan(s);u.palsu.saatSet=id=>id==='data'?'tolak':undefined;
  u.buka(c);await u.jalan();await tidur(20);
  assert.match(u.body(),/data utama di server tidak diubah/);
  sama(u.dok('sims_files/invv_V1'),s['sims_files/invv_V1']);sama(u.dok('sims_arsip/2026-01'),s['sims_arsip/2026-01']);sama(u.dok('kopra'),s.kopra);
  sama(u.dok('sims_files/nota_I1'),c.berkas.nota_I1,'yang belum ada boleh diisi lebih dulu');
  u.palsu.saatSet=null;await u.jalan();await tidur(20);
  assert.equal(u.js('muatUlang'),1,u.body());
  sama(u.dok('sims_files/invv_V1'),c.berkas.invv_V1);sama(u.dok('sims_arsip/2026-01'),c.arsip['2026-01']);
  const k=u.dok('kopra');sama(k.remarks,c.kopra.utama.remarks);
  assert.equal(k.settings.gas_token,'RAHASIA-baru');assert.equal(k.owner_uid,'uji');
});

test('arsip gagal setelah data utama: tetap terkunci, retry tidak menulis ulang data utama',async()=>{
  const c=await (await siapkan(lengkap())).backup(),u=await siapkan(PALSU.serverSintetis());
  u.palsu.saatSet=id=>id==='sims_arsip/2026-01'?'tolak':undefined;
  u.buka(c);await u.jalan();
  assert.match(u.body(),/Data utama sudah dipulihkan, tetapi dokumen lain belum selesai/);
  assert.equal(u.js('_restoreLock'),'jalan');assert.equal(u.el['restore-muat'].style.display,'');assert.equal(u.el['restore-batal'].style.display,'none');
  await assert.rejects(u.js(`saveFile('x','data:x')`),/Restore/);
  u.palsu.saatSet=null;await u.jalan();
  assert.equal(u.js('_rsJob.selesai'),true,u.body());
  assert.equal(u.tulis().filter(id=>id==='data').length,1);sama(u.dok('sims_arsip/2026-01'),c.arsip['2026-01']);
});

test('BGN: hari yang ada tidak ditimpa, penolakan rules dilaporkan tanpa menggagalkan restore',async()=>{
  const c=await (await siapkan(lengkap())).backup(),s=lengkap();s.bgn_h_20260105.status='Ditolak';
  const u=await siapkan(s);u.buka(c);await u.jalan();
  assert.equal(u.dok('bgn_h_20260105').status,'Ditolak');assert.equal(u.js('_rsJob.selesai'),true);
  assert.match(u.body(),/berbeda dengan backup dan dipertahankan: 2026-01-05/);
  const v=await siapkan(PALSU.serverSintetis());v.palsu.saatSet=id=>/^bgn_h_/.test(id)?'tolak':undefined;
  v.buka(c);await v.jalan();
  assert.equal(v.js('_rsJob.selesai'),true,v.body());assert.match(v.body(),/Dokumen BGN 2026-01-05 ditolak Firestore rules/);
  assert.equal(v.dok('bgn_idx'),undefined,'indeks tidak menunjuk hari yang gagal');
});

test('berkas yang dipertahankan tetapi rusak atau hilang: restore tidak dinyatakan sukses',async t=>{
  const c=await (await siapkan(lengkap())).backup(),ttd='sims_files/bgn_20260105_lpdh_v1_ttd_0';
  await t.test('semua utuh → sukses',async()=>{
    const u=await siapkan(lengkap());u.buka(c);await u.jalan();assert.equal(u.js('_rsJob.sukses'),true,u.body());
  });
  await t.test('hari BGN lain di server dengan PDF utuh → sukses',async()=>{
    const u=await siapkan(PALSU.tambahHariBgnSintetis(lengkap(),true));u.buka(c);await u.jalan();assert.equal(u.js('_rsJob.sukses'),true,u.body());
  });
  await t.test('indeks BGN tidak boleh dibaca → dilaporkan',async()=>{
    const u=await siapkan(lengkap()),b=klon(c);delete b.bgn;segel(b);
    u.palsu.saatGet=id=>id==='bgn_idx'?'tolak':undefined;u.buka(b);assert.deepEqual(u.galat(),[]);await u.jalan();
    assert.equal(u.js('_rsJob.selesai'),true,u.body());assert.equal(u.js('_rsJob.sukses'),false);assert.match(u.body(),/hari BGN di luar backup belum diperiksa/);
  });
  const kasus=[
    ['hari BGN lain di indeks server, semua PDF hilang',s=>{PALSU.tambahHariBgnSintetis(s);},/BGN 2026-01-06 lpdh: berkas bgn_20260106_lpdh_v1_\w+_0 tidak ada di backup maupun di server/],
    ['hari BGN di indeks server tanpa dokumen',s=>{PALSU.tambahHariBgnSintetis(s);delete s.bgn_h_20260106;},/2026-01-06 tercatat di indeks server, tetapi dokumen sims\/bgn_h_20260106 tidak ada/],
    ['potongan PDF rusak',s=>{s['sims_files/'+LPDH+'_1'].d='XX';},/BGN 2026-01-05 lpdh: isi PDF di server rusak/],
    ['PDF bertanda tangan hilang',s=>{delete s[ttd];},/lpdh_v1_ttd_0 tidak ada di backup maupun di server/],
    ['PDF bertanda tangan rusak',s=>{s[ttd].d=btoa(PALSU.pdfSintetis('isi lain'));},/lpdh bertanda tangan: isi PDF di server rusak/],
    ['paraf rusak',s=>{s['sims_files/paraf_M1'].data='data:broken';},/isi berkas paraf_M1 di server rusak/],
    ['arsip lain di server menunjuk lampiran hilang',s=>{
      s.data.arsip_idx.push({periode:'2025-12'});s['sims_arsip/2025-12']={periode:'2025-12',po:[],invv:[{id:'VQ',no:'INV-V-Q',file_key:'invv_VQ'}],invd:[]};
    },/2025-12/]
  ];
  for(const [nama,ubah,pola] of kasus)await t.test(nama,async()=>{
    const s=lengkap();ubah(s);const u=await siapkan(s),b=klon(c);
    if(nama.startsWith('arsip lain')){b.arsip_idx.push({periode:'2025-12'});b.manifest.hilang.push({kunci:'sims_arsip/2025-12',dipakai:'uji'});segel(b);}
    u.buka(b);assert.deepEqual(u.galat(),[]);await u.jalan();await tidur(20);
    assert.equal(u.js('_rsJob.selesai'),true,u.body());assert.equal(u.js('_rsJob.sukses'),false);assert.equal(u.js('muatUlang'),0);
    assert.match(u.body(),/BELUM LENGKAP/);
    assert.match(u.body(),nama.startsWith('arsip lain')?/INV-V-Q: berkas invv_VQ tidak ada/:pola);
    sama(u.dok('bgn_h_20260105'),s.bgn_h_20260105,'persetujuan tidak berubah');
    sama(u.dok('sims_files/'+LPDH+'_1'),s['sims_files/'+LPDH+'_1']);
  });
});

test('server terputus saat memeriksa berkas: bukan sukses, retry melanjutkan',async()=>{
  const c=await (await siapkan(lengkap())).backup(),u=await siapkan(lengkap());
  u.js(`var _bacaAsli=_rsBaca;_rsBaca=(id,kol)=>id==='paraf_M1'?Promise.reject(new Error('jaringan putus')):_bacaAsli(id,kol);`);
  u.buka(c);await u.jalan();await tidur(20);
  assert.equal(u.js('_rsJob.selesai'),false);assert.match(u.body(),/dokumen lain belum selesai/);assert.match(u.body(),/jaringan putus/);
  u.js('_rsBaca=_bacaAsli');await u.jalan();
  assert.equal(u.js('_rsJob.sukses'),true,u.body());assert.equal(u.tulis().filter(id=>id==='data').length,1);
});

test('restore oleh akun bukan pemilik tidak mengganti data Kopra',async()=>{
  const c=await (await siapkan(lengkap())).backup(),s=lengkap();s.kopra.remarks=[];
  const u=await siapkan(s,'orang-lain');u.buka(c);await u.jalan();
  assert.equal(u.js('_rsJob.selesai'),true,u.body());sama(u.dok('kopra'),s.kopra);assert.match(u.body(),/hanya akun pemilik/);
});

test('PO yang aktif lagi setelah restore tidak dihitung dua kali saat diarsipkan',()=>{
  const f=new Function(src('js/arsip-data.js')+';return _arsipTanpaAktif;')();
  const d={po:[{id:'A'},{id:'B'}],invv:[{id:'1',po_id:'A'},{id:'2',po_id:'B'}],invd:[{id:'3',po_id:'A'}]};
  assert.deepEqual(f(d,[{id:'A'}]),{po:[{id:'B'}],invv:[{id:'2',po_id:'B'}],invd:[]});
  assert.deepEqual(f({},[]),{po:[],invv:[],invd:[]});
});

// ===== Backup terlindungi (tools/backup) =====
const SANDI='kata-sandi-sintetis-untuk-uji';
test('backup terlindungi: buat, simpan, buka, pulihkan ke database kosong',async()=>{
  const s=lengkap();
  s['sims_arsip/2025-12']={periode:'2025-12',po:[{id:'PY',no:'PO-UJI-Y',items:[]}],invv:[],invd:[]}; // tidak tercatat di indeks
  const c=await ALAT.buatDariDb(PALSU.buatFirestorePalsu(s).db,{jeda:0});
  assert.equal(c.manifest.cakupan,'terlindungi');assert.equal(c.manifest.lengkap,true);assert.deepEqual(c.manifest.dikecualikan,[]);
  assert.ok(c.arsip['2025-12']);assert.ok(c.berkas.paraf_M1);assert.ok(c.berkas.bgn_20260105_lpdh_v1_ttd_0);
  assert.doesNotMatch(JSON.stringify(c),/RAHASIA/);assert.equal(c.bgn_ttd_uji,undefined);

  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sims-uji-'));
  try{
    const f=await ALAT.simpanBerkas(c,dir,SANDI,new Date('2026-01-31T02:00:00.000Z')),buf=fs.readFileSync(f);
    assert.equal(path.basename(f),'sims-20260131T020000Z.simsbk');assert.deepEqual(fs.readdirSync(dir),[path.basename(f)]);
    if(process.platform!=='win32')assert.equal(fs.statSync(f).mode&0o777,0o600);
    assert.equal(buf.includes('PO-UJI-1'),false);
    assert.throws(()=>ALAT.buka(buf,'kata sandi lain yang salah'),/Kata sandi salah/);
    const rusak=Buffer.from(buf);rusak[rusak.length-1]^=1;assert.throws(()=>ALAT.buka(rusak,SANDI),/berkas rusak/);

    const tujuan=PALSU.buatFirestorePalsu({}),h=await ALAT.pulihkanKeDb(tujuan.db,ALAT.buka(buf,SANDI));
    sama(h.total,c.manifest.total);
    bukaSemua(Object.fromEntries(tujuan.dok),tujuan.dok.get('bgn_h_20260105'));
    const t=Object.fromEntries(tujuan.dok),setara=id=>sama(t[id],s[id],id);
    Object.keys(s).filter(id=>/^sims_|^bgn_h_|^bgn_idx$|^kopra_b_|^akons_|^log_|^data$/.test(id)).forEach(setara);
    ['config','bgn_ttd_uji'].forEach(id=>assert.equal(t[id],undefined,id));
    assert.equal(t.kopra.owner_uid,undefined);assert.equal(t.kopra.settings.gas_token,undefined);
    await assert.rejects(ALAT.pulihkanKeDb(tujuan.db,c),/tidak kosong/);

    ['sims-20260101T020000Z.simsbk','sims-20260102T020000Z.simsbk','catatan.txt'].forEach(n=>fs.writeFileSync(path.join(dir,n),'x'));
    assert.deepEqual(ALAT.buangLama(dir,2),['sims-20260101T020000Z.simsbk']);
    assert.ok(fs.existsSync(path.join(dir,'catatan.txt')));
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('pemulihan alat admin menolak proyek produksi dan tujuan yang meragukan',()=>{
  const p=ALAT.pastikanTujuanUji,emu={FIRESTORE_EMULATOR_HOST:'127.0.0.1:8085'};
  assert.throws(()=>p('sims-supply','sims-supply',{}),/ditolak/);assert.throws(()=>p('sims-supply',undefined,emu),/ditolak/);
  assert.throws(()=>p(undefined,undefined,emu),/wajib/);assert.throws(()=>p('sims-uji',undefined,emu),/demo-/);
  assert.throws(()=>p('sims-uji',undefined,{}),/--konfirmasi/);
  p('demo-sims-uji',undefined,emu);p('sims-uji','sims-uji',{});
});
