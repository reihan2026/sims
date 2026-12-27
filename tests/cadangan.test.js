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
const ALAT=require('../tools/backup/sims-backup.js');
const C=require('../js/cadangan.js');

const akar=path.join(__dirname,'..'),src=f=>fs.readFileSync(path.join(akar,f),'utf8');
const tidur=ms=>new Promise(r=>setTimeout(r,ms));
const klon=x=>JSON.parse(JSON.stringify(x));
const PALSU=new Function(src('tests/firestore-palsu.js')+';return{buatFirestorePalsu,serverLengkapSintetis,serverSintetis};')();
const sama=(a,b,pesan)=>assert.equal(C._cdKanon(a),C._cdKanon(b),pesan);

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
  const u=await siapkan(lengkap()),c=await u.backup(),teks=JSON.stringify(c);
  assert.doesNotMatch(teks,/RAHASIA|TTD-PRIBADI|aGVsbG8gd29ybGQ/);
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
  const s=lengkap(),pdf='bgn_20260105_lpdh_v1_ba7816bf8f01_1';
  delete s['sims_files/invv_VX'];delete s['sims_arsip/2026-01'].arsip_at;s['sims_files/'+pdf].d='XX';
  const u=await siapkan(s),c=await u.backup();
  assert.equal(c.manifest.lengkap,false);
  assert.deepEqual(c.manifest.hilang.map(x=>x.kunci).sort(),['bgn_20260105_lpdh_v1_ba7816bf8f01_0',pdf,'invv_VX']);
  assert.match(c.manifest.hilang.find(x=>x.kunci==='invv_VX').dipakai,/INV-V-002/);
  assert.equal(c.berkas[pdf],undefined);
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
    c.berkas.bgn_20260105_lpdh_v1_ba7816bf8f01_1.d='XX';segel(c);u.buka(c);await u.jalan();
    assert.match(u.body(),/tidak cocok dengan sidiknya: BGN 2026-01-05 lpdh/);assert.deepEqual(u.tulis(),[]);
  });
});

test('restore ke server kosong: total, relasi, dan berkas kembali; yang tidak dibawa dilaporkan',async()=>{
  const c=await (await siapkan(lengkap())).backup(),u=await siapkan({});
  u.buka(c);assert.deepEqual(u.galat(),[]);assert.match(u.body(),/Arsip PO/);
  await u.jalan();await tidur(20);
  assert.equal(u.js('_rsJob.sukses'),true,u.body());
  assert.equal(u.js('muatUlang'),0,'daftar yang perlu ditangani harus sempat dibaca');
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
  assert.equal(u.js('_rsJob.sukses'),true,u.body());
  assert.equal(u.tulis().filter(id=>id==='data').length,1);sama(u.dok('sims_arsip/2026-01'),c.arsip['2026-01']);
});

test('BGN: hari yang ada tidak ditimpa, penolakan rules dilaporkan tanpa menggagalkan restore',async()=>{
  const c=await (await siapkan(lengkap())).backup(),s=lengkap();s.bgn_h_20260105.status='Ditolak';
  const u=await siapkan(s);u.buka(c);await u.jalan();
  assert.equal(u.dok('bgn_h_20260105').status,'Ditolak');assert.equal(u.js('_rsJob.sukses'),true);
  const v=await siapkan(PALSU.serverSintetis());v.palsu.saatSet=id=>/^bgn_h_/.test(id)?'tolak':undefined;
  v.buka(c);await v.jalan();
  assert.equal(v.js('_rsJob.sukses'),true,v.body());assert.match(v.body(),/Dokumen BGN 2026-01-05 ditolak Firestore rules/);
  assert.equal(v.dok('bgn_idx'),undefined,'indeks tidak menunjuk hari yang gagal');
});

test('restore oleh akun bukan pemilik tidak mengganti data Kopra',async()=>{
  const c=await (await siapkan(lengkap())).backup(),s=lengkap();s.kopra.remarks=[];
  const u=await siapkan(s,'orang-lain');u.buka(c);await u.jalan();
  assert.equal(u.js('_rsJob.sukses'),true,u.body());sama(u.dok('kopra'),s.kopra);assert.match(u.body(),/hanya akun pemilik/);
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
