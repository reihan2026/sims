// Jalankan: node --test tests/pembayaran/pembayaran.test.js   (tanpa dependensi)
const test=require('node:test'),assert=require('node:assert/strict');
const TIRUAN=require('./tiruan-db.js'),klien=require('./klien.js'),FX=require('./fixture.js');
const {gabung3}=require('../../js/gabung.js');
const {tunggu}=klien;

const siap=async(ubah)=>{const d=FX.data();if(ubah)ubah(d);const db=TIRUAN.buat({'sims/data':d});
  return{db,a:await klien(db,'ani'),b:await klien(db,'budi')};};
const server=db=>db.isi('sims/data');
const inv=(db,id)=>server(db).invv.find(v=>v.id===id);
const logBayar=db=>server(db).log.filter(l=>l.action==='bayar_invv');
const total=iv=>iv.payments.reduce((s,p)=>s+p.jumlah,0);
const rupiah=n=>'Rp '+n.toLocaleString('id-ID');
// fmtF memakai spasi tak-putus (U+00A0); hanya jenis spasinya yang disamakan
const spasi=s=>s.replace(/[\u00a0\u202f]/g,' ');

// Halaman Cashflow & Rekening asli, dirender dari _cache klien
function cocokHalaman(k,{utang,bayar}){
  k.js('_rc.invalidate();renderCashflow();renderRekening();');
  const met=k.el['cf-met'].innerHTML;
  const angka=l=>met.split(l+'</div>')[1].match(/class="mv num[^>]*>([^<]*)</)[1];
  assert.equal(angka('Utang vendor'),k.js('fmt('+utang+')'),'utang vendor');
  assert.equal(angka('Sudah bayar'),k.js('fmt('+bayar+')'),'cashflow keluar');
  assert.equal(spasi(k.el['rek-tbody'].innerHTML).match(/<td role="cell" class="num a"><span class="rek-lb">Total digunakan<\/span> <span class="rek-val">([^<]*)<\/span><\/td>/)[1],rupiah(bayar),'pemakaian rekening');
}

test('dua pengguna membayar invoice berbeda bersamaan: keduanya tersimpan',async()=>{
  const{db,a,b}=await siap();
  a.bukaBayar('V1');b.bukaBayar('V2');
  await Promise.all([a.bayar(),b.bayar()]);
  assert.ok(db.percobaan>2,'transaksi benar-benar bertabrakan lalu diulang');
  assert.equal(total(inv(db,'V1')),100000);assert.equal(total(inv(db,'V2')),250000);
  assert.equal(inv(db,'V1').bayar_status,'lunas');assert.equal(inv(db,'V2').bayar_status,'lunas');
  assert.deepEqual(logBayar(db).map(l=>l.email).sort(),['ani@example.test','budi@example.test']);
  await tunggu();
  [a,b].forEach(k=>{assert.deepEqual(k.cache('invv'),server(db).invv);cocokHalaman(k,{utang:70000,bayar:350000});});
});

test('invoice sama, dua cicilan yang muat: keduanya tercatat dan lunas',async()=>{
  const{db,a,b}=await siap();
  a.bukaBayar('V1',{'bayar-invv-jml':'40000'});b.bukaBayar('V1',{'bayar-invv-jml':'60000'});
  await Promise.all([a.bayar(),b.bayar()]);
  assert.equal(inv(db,'V1').payments.length,2);assert.equal(total(inv(db,'V1')),100000);
  assert.equal(inv(db,'V1').bayar_status,'lunas');assert.equal(logBayar(db).length,2);
  await tunggu();cocokHalaman(a,{utang:320000,bayar:100000});
});

test('invoice sama, dua pelunasan penuh: satu masuk, satu ditahan dengan isian utuh',async()=>{
  const{db,a,b}=await siap();
  a.bukaBayar('V1',{'bayar-invv-cat':'dari ani'});b.bukaBayar('V1',{'bayar-invv-cat':'dari budi'});
  await Promise.all([a.bayar(),b.bayar()]);
  assert.equal(inv(db,'V1').payments.length,1);assert.equal(logBayar(db).length,1);
  const kalah=[a,b].find(k=>k.el['bayar-invv-status'].style.display==='block'&&/Tidak disimpan/.test(k.el['bayar-invv-status'].textContent));
  assert.ok(kalah,'pesan penolakan tampil di form');
  assert.equal(String(kalah.el['bayar-invv-jml'].value),'100000');
  assert.match(kalah.el['bayar-invv-cat'].value,/^dari /);
  assert.ok(kalah.el['modal-bayar-invv'].classList.contains('open'));
  assert.equal(kalah.el['bayar-invv-save'].disabled,false);
  assert.match(spasi(kalah.el['bayar-invv-info'].innerHTML),/Sisa: <span class="num r">Rp 0</);
  // Regresi: menekan simpan lagi tanpa mengubah isian dulu mencatat pembayaran kedua
  for(let i=0;i<2;i++){
    await kalah.bayar();
    assert.match(kalah.el['bayar-invv-status'].textContent,/Tidak disimpan/);
    assert.equal(String(kalah.el['bayar-invv-jml'].value),'100000');
    assert.equal(inv(db,'V1').payments.length,1);assert.equal(logBayar(db).length,1);
  }
  await tunggu();[a,b].forEach(k=>cocokHalaman(k,{utang:320000,bayar:100000}));
});

test('ditolak karena melebihi sisa: retry sama ditolak, nominal yang dikoreksi masuk',async()=>{
  const{db,a,b}=await siap();
  a.bukaBayar('V1',{'bayar-invv-jml':'40000'});b.bukaBayar('V1');
  await a.bayar();await tunggu();
  await b.bayar();await b.bayar();
  assert.equal(total(inv(db,'V1')),40000);assert.equal(logBayar(db).length,1);
  b.el['bayar-invv-jml'].value='60000';await b.bayar();
  assert.equal(total(inv(db,'V1')),100000);assert.equal(inv(db,'V1').bayar_status,'lunas');
  assert.equal(logBayar(db).length,2);assert.equal(b.el['modal-bayar-invv'].classList.contains('open'),false);
  await tunggu();cocokHalaman(b,{utang:320000,bayar:100000});
});

test('jawaban hilang sesudah commit: retry dikenali, tidak ganda',async()=>{
  const{db,a}=await siap();
  a.bukaBayar('V1',{'bayar-invv-jml':'40000','bayar-invv-cat':'cicilan'});
  db.gagal='sesudah';db.sisa=1;
  await a.bayar();
  assert.equal(inv(db,'V1').payments.length,1,'commit pertama sudah masuk');
  assert.match(a.el['bayar-invv-status'].textContent,/Belum terkonfirmasi/);
  assert.equal(a.el['bayar-invv-jml'].value,'40000');assert.equal(a.el['bayar-invv-cat'].value,'cicilan');
  await a.bayar();
  assert.equal(inv(db,'V1').payments.length,1);assert.equal(logBayar(db).length,1);
  assert.equal(inv(db,'V1').payments[0].id,logBayar(db)[0].id,'audit menunjuk pembayaran yang sama');
  assert.equal(a.el['modal-bayar-invv'].classList.contains('open'),false);
  await tunggu();cocokHalaman(a,{utang:380000,bayar:40000});
});

test('retry setelah halaman dimuat ulang tetap memakai ID operasi yang sama',async()=>{
  const{db,a}=await siap();
  a.bukaBayar('V1',{'bayar-invv-jml':'40000'});
  db.gagal='sebelum';db.sisa=1;await a.bayar();
  assert.equal(inv(db,'V1').payments.length,0);
  const op=JSON.parse(a.ls.get('sims_bayar_tunda')).V1.op;
  const a2=await klien(db,'ani',a.ls);
  a2.js("openBayarInvV('V1')");
  assert.equal(String(a2.el['bayar-invv-jml'].value),'40000');
  assert.match(a2.el['bayar-invv-status'].textContent,/dipulihkan/);
  await a2.bayar();
  assert.deepEqual(inv(db,'V1').payments.map(p=>p.id),[op]);
  assert.equal(JSON.parse(a2.ls.get('sims_bayar_tunda')).V1,undefined);
});

test('klik ganda hanya menghasilkan satu pembayaran',async()=>{
  const{db,a}=await siap();a.bukaBayar('V1');
  await Promise.all([a.bayar(),a.bayar()]);
  assert.equal(inv(db,'V1').payments.length,1);assert.equal(logBayar(db).length,1);
});

test('saveData dari cache basi tidak menghapus pembayaran pengguna lain',async()=>{
  const{db,a,b}=await siap();
  // Budi mengedit invoice lain & invoice yang sama; cache-nya belum tahu pembayaran Ani
  b.js("getInvV().find(v=>v.id==='V2').catatan='ubah budi';getInvV().find(v=>v.id==='V1').jatuh='2026-12-31';");
  a.bukaBayar('V1');
  const bayar=a.bayar();
  b.js("addLog('edit_invv','Edit','invv','V2','INV-V-002','');setInvV(getInvV());");
  await Promise.all([bayar,b.js('flushNow()')]);
  assert.equal(total(inv(db,'V1')),100000);assert.equal(inv(db,'V1').jatuh,'2026-12-31');
  assert.equal(inv(db,'V2').catatan,'ubah budi');assert.equal(server(db).log.length,2);
});

test('snapshot saat cache kotor digabung, bukan diabaikan atau menimpa',async()=>{
  const{db,a,b}=await siap();
  b.js("getInvV().find(v=>v.id==='V2').catatan='belum tersimpan';_dirty.add('invv');");
  a.bukaBayar('V1');await a.bayar();await tunggu();
  const v=b.cache('invv');
  assert.equal(total(v.find(x=>x.id==='V1')),100000);assert.equal(v.find(x=>x.id==='V2').catatan,'belum tersimpan');
  await b.js('flushNow()');
  assert.equal(total(inv(db,'V1')),100000);assert.equal(inv(db,'V2').catatan,'belum tersimpan');
});

test('snapshot yang lebih tua dari hasil simpan sendiri diabaikan',async()=>{
  const{db,a}=await siap();const lama=server(db);
  a.bukaBayar('V1');await a.bayar();
  a.js('var _lama='+JSON.stringify(lama));
  assert.equal(a.js('_terapkanServer(_lama)'),null);
  assert.equal(total(a.cache('invv').find(x=>x.id==='V1')),100000);
});

test('revisi naik bersamaan dengan pelunasan: status dihitung ulang jadi belum',()=>{
  const d=[{id:'V1',total:100,bayar_status:'belum',items:[{nama:'x',qty:1,harga_vendor:100}],payments:[]}];
  const revisi=[{...d[0],total:120,items:[{nama:'x',qty:1,harga_vendor:120}]}];
  const bayar=[{...d[0],bayar_status:'lunas',payments:[{id:'P',jumlah:100}]}];
  [gabung3(d,revisi,bayar,'invv',[]),gabung3(d,bayar,revisi,'invv',[])].forEach(([v])=>{
    assert.equal(v.total,120);assert.equal(v.payments.length,1);assert.equal(v.bayar_status,'belum');});
});

test('pembayaran data lama tanpa id tidak hilang saat digabung',()=>{
  const p={jumlah:10,tgl:'2026-01-01'},d=[{id:'V1',total:100,payments:[p]}];
  const [v]=gabung3(d,[{id:'V1',total:100,payments:[p,{id:'A',jumlah:20}]}],[{id:'V1',total:100,payments:[p,{id:'B',jumlah:30}]}],'invv',[]);
  assert.equal(v.payments.reduce((s,x)=>s+x.jumlah,0),60);assert.equal(v.payments.length,3);
});

test('hapus invoice ditolak kalau pembayaran baru masuk dari pengguna lain',async()=>{
  const{db,a,b}=await siap();
  a.bukaBayar('V1');
  const hapus=b.js("_tulisServer(['po','invv','invd','log'],d=>_terapkanHapusInvV(d,{op:'H1',id:'V1',lihatBayar:''}))");
  // Urutan pemenang tidak ditentukan; yang tidak boleh: pembayaran hilang tanpa jejak
  const [h]=await Promise.allSettled([hapus,a.bayar()]);
  if(h.status==='rejected'){assert.equal(total(inv(db,'V1')),100000);assert.equal(logBayar(db).length,1);}
  else{assert.equal(inv(db,'V1'),undefined);assert.equal(logBayar(db).length,0);assert.match(a.el['bayar-invv-status'].textContent,/dihapus/);}
  // Kasus pasti: pembayaran sudah masuk, penghapus masih melihat daftar lama
  a.bukaBayar('V2');await a.bayar();
  await assert.rejects(b.js("_tulisServer(['po','invv','invd','log'],d=>_terapkanHapusInvV(d,{op:'H2',id:'V2',lihatBayar:''}))"),/berubah/);
  assert.equal(total(inv(db,'V2')),250000);
});

test('hapus invoice pass-through ikut menghapus invoice dapurnya dan tercatat',async()=>{
  const{db,a}=await siap();
  await a.js("_konversiPTSimpan({op:'K1',invId:'V1',alasan:'uji',tgl:'2026-12-10'})");
  assert.equal(server(db).invd.length,1);
  await a.js("delInvV('V1')");
  assert.equal(inv(db,'V1'),undefined);assert.equal(server(db).invd.length,0);
  assert.equal(server(db).log.filter(l=>l.action==='hapus_invv').length,1);
});

test('bulk bayar: atomik, retry sesudah commit tidak ganda',async()=>{
  const{db,a}=await siap();
  a.js("['V1','V2'].forEach(id=>_invvSel.add(id));openBulkBayarInvV();renderInvV=function(){};");
  a.el['bulk-bayar-invv-rek'].value='R1';a.el['bulk-bayar-invv-tgl'].value='2026-12-10';
  db.gagal='sesudah';db.sisa=1;
  await a.js('saveBulkBayarInvV()');
  assert.match(a.el['bulk-bayar-invv-status'].textContent,/Belum terkonfirmasi/);
  await a.js('saveBulkBayarInvV()');
  assert.equal(inv(db,'V1').payments.length,1);assert.equal(inv(db,'V2').payments.length,1);
  assert.equal(logBayar(db).length,1);
  await tunggu();cocokHalaman(a,{utang:70000,bayar:350000});
});

test('bulk bayar ditahan seluruhnya kalau salah satu invoice sudah dibayar orang lain',async()=>{
  const{db,a,b}=await siap();
  b.js("['V1','V2'].forEach(id=>_invvSel.add(id));openBulkBayarInvV();");
  b.el['bulk-bayar-invv-rek'].value='R1';
  a.bukaBayar('V1');await a.bayar();
  // Kembalikan pandangan form Budi ke keadaan sebelum snapshot
  b.js("_bulkBayar.sisa={V1:100000,V2:250000}");
  await b.js('saveBulkBayarInvV()');
  assert.equal(inv(db,'V1').payments.length,1);assert.equal(inv(db,'V2').payments.length,0);
  assert.match(b.el['bulk-bayar-invv-status'].textContent,/INV-V-001 berubah/);
  assert.deepEqual(Object.keys(b.js('_bulkBayar.sisa')),['V2']);
});

const BARIS="{row:7,ket:'Beras',nama:'Penerima Uji',kategori:'Bahan',nominal:100000}";
test('Kopra: baris yang sama dari dua tab / diulang hanya tercatat sekali',async()=>{
  const{db,a,b}=await siap();
  const c=`_kCatatSatu(${BARIS},{kind:'invv',id:'V1',no:'INV-V-001',po_id:'PO1',state:'siap'},'2026-12-10','B1')`;
  db.gagal='sesudah';db.sisa=1;
  await assert.rejects(a.js(c));
  const hasil=await Promise.all([a.js(c),b.js(c)]);
  hasil.forEach(h=>assert.equal(h.hasil,'dicatat'));
  const s=server(db);
  assert.equal(inv(db,'V1').payments.length,1);assert.equal(inv(db,'V1').bayar_status,'lunas');
  assert.equal(s.invd.length,1);assert.equal(s.invd[0].pt_inv_id,'V1');assert.equal(s.invd[0].no,'INV-D-001');
  assert.equal(s.log.filter(l=>l.action==='konversi_pt').length,1);
});

test('Kopra menolak invoice yang sudah dibayar manual',async()=>{
  const{db,a,b}=await siap();
  a.bukaBayar('V1');await a.bayar();
  await assert.rejects(b.js(`_kCatatSatu(${BARIS},{kind:'invv',id:'V1',no:'INV-V-001',po_id:'PO1',state:'siap'},'2026-12-10','B1')`),/berubah/);
  assert.equal(total(inv(db,'V1')),100000);assert.equal(server(db).invd.length,0);
});

const ptSebagian=d=>{
  d.invv[0].payments=[{id:'lama',jumlah:60000,tgl:'2026-12-02',rek_id:''}];
  d.invd=[{id:'D1',no:'INV-D-001',tgl:'2026-12-02',dapur:'Dapur Uji',po_id:'PO1',type:'passthrough',pt_inv_id:'V1',items:[],total:100000,terima_status:'lunas',payments:[{id:'x',jumlah:100000,tgl:'2026-12-02',rek_id:''}]}];
};
// Setiap pembayaran otomatis punya tepat satu audit dengan ID yang sama
const auditCocok=db=>assert.deepEqual(logBayar(db).map(l=>l.id).sort(),inv(db,'V1').payments.map(p=>p.id).filter(id=>id!=='lama').sort());

test('sinkron pass-through dari dua tab: satu pelunasan, hanya sebesar sisa',async()=>{
  const{db,a,b}=await siap(ptSebagian);
  a.js('syncPassthroughInvV()');b.js('syncPassthroughInvV()');
  await Promise.all([a.js('flushNow()'),b.js('flushNow()')]);
  assert.equal(inv(db,'V1').payments.length,2);assert.equal(total(inv(db,'V1')),100000);
  assert.equal(logBayar(db).length,1);auditCocok(db);
});

// Regresi: ID dari paid saja membuat pelunasan Rp40.000 dan Rp60.000 dianggap sama
for(const urutan of['revisi dulu','sinkron dulu','bersamaan'])
test('revisi naik dan sinkron pass-through dari tab basi ('+urutan+'): nominal penuh dan teraudit',async()=>{
  const{db,a,b}=await siap(ptSebagian);
  [a,b].forEach(k=>k.js('_snapshotUnsub()')); // masing-masing tetap memegang data lama
  const revisi=()=>{
    Object.entries({'einvv-id':'V1','einvv-qty-0':'10','einvv-hv-0':'12000'}).forEach(([id,v])=>b.js(`document.getElementById('${id}').value='${v}'`));
    b.js('saveEditInvV()');
    return b.js('syncPassthroughInvV()');
  };
  const sinkron=()=>a.js('syncPassthroughInvV()');
  if(urutan==='revisi dulu'){await revisi();await sinkron();}
  else if(urutan==='sinkron dulu'){await sinkron();assert.equal(total(inv(db,'V1')),100000);await revisi();}
  else await Promise.all([revisi(),sinkron()]);
  await a.js('flushNow()');await b.js('flushNow()');
  const v=inv(db,'V1');
  assert.equal(v.total,120000);assert.equal(v.items[0].harga_vendor,12000);
  assert.equal(total(v),120000);assert.equal(v.bayar_status,'lunas');
  assert.ok(logBayar(db).length>=1);auditCocok(db);
});

test('sinkron pass-through: retry sesudah commit tidak ganda',async()=>{
  const{db,a}=await siap(ptSebagian);
  a.js('_snapshotUnsub()');
  db.gagal='sesudah';db.sisa=1;
  await assert.rejects(a.js('syncPassthroughInvV()'));
  assert.equal(total(inv(db,'V1')),100000,'commit pertama sudah masuk');
  assert.equal(await a.js('syncPassthroughInvV()'),0);
  assert.equal(inv(db,'V1').payments.length,2);assert.equal(logBayar(db).length,1);auditCocok(db);
});

test('Rekam terima pass-through melunasi invoice vendor dan tercatat di audit',async()=>{
  const{db,a}=await siap(d=>{ptSebagian(d);d.invd[0].terima_status='belum';d.invd[0].payments=[];});
  Object.entries({'terima-id':'D1','terima-jml':'100000','terima-tgl':'2026-12-11'}).forEach(([id,v])=>a.js(`document.getElementById('${id}').value='${v}'`));
  a.js('saveTerima()');await a.js('flushNow()');await tunggu();
  const s=server(db);
  assert.equal(s.invd[0].terima_status,'lunas');assert.equal(s.invd[0].payments.length,1);
  assert.equal(total(inv(db,'V1')),100000);assert.equal(inv(db,'V1').bayar_status,'lunas');
  assert.equal(inv(db,'V1').payments[1].tgl,'2026-12-11');
  assert.equal(s.log.filter(l=>l.action==='terima_invd').length,1);assert.equal(logBayar(db).length,1);auditCocok(db);
  assert.match(a.toast.at(-1).m,/otomatis lunas/);
});

// ===== Integrasi dengan restore (js/restore.js) =====
const cadangan=()=>{const d=FX.data();d.po[0].date=d.po[0].tgl;return{...d,ver:'8',exported:'2026-12-02T03:00:00.000Z'};};
const bukaRestore=k=>{
  k.js('var _muat=0;_rsMuatUlang=()=>{_muat++;};_rsJedaMuat=5;');
  k.js('_rsBuka('+JSON.stringify(JSON.stringify(cadangan()))+",'uji.json')");
  assert.equal(k.js('JSON.stringify(_rsJob.hasil.galat)'),'[]','backup uji harus lolos validasi');
};
const cari=(k,id)=>k.cache('invv').find(v=>v.id===id);

test('restore menunggu pembayaran berjalan, menolak yang mengantre, dan tab lain tidak menghidupkan data lama',async()=>{
  const{db,a,b}=await siap();
  db.jeda=30;
  a.bukaBayar('V1');const bayar=a.bayar();
  const antre=assert.rejects(a.js("_tulisServer(['invv'],d=>{d.invv[0].catatan='antre';})"),/Restore/);
  await tunggu(10);
  assert.equal(a.js('_saving'),true,'pembayaran memang sedang berjalan');
  bukaRestore(a);const restore=a.js('jalankanRestore()');
  const baru=assert.rejects(a.js("_tulisServer(['invv'],d=>{d.invv[0].catatan='baru';})"),/Restore/);
  await Promise.all([bayar,antre,baru,restore]);
  db.jeda=0;await tunggu(50);
  assert.equal(a.js('_rsJob.sukses'),true);assert.equal(a.js('_muat'),1);
  assert.equal(a.js("_rsJob.kini.invv.find(v=>v.id==='V1').payments.length"),1,'restore membaca server sesudah pembayaran tuntas');
  assert.equal(db.commit,1);
  assert.deepEqual(server(db).invv,cadangan().invv);
  // Budi sempat melihat pembayaran itu; simpanannya tidak boleh mengembalikannya
  assert.deepEqual(b.cache('invv'),cadangan().invv);
  b.js("getInvV().find(v=>v.id==='V2').catatan='sesudah restore';setInvV(getInvV());");
  await b.js('flushNow()');
  assert.equal(inv(db,'V2').catatan,'sesudah restore');assert.equal(inv(db,'V1').payments.length,0);
  assert.equal(inv(db,'V1').bayar_status,'belum');
});

test('restore gagal: _dasar disegarkan, edit yang ditolak dibuang, pembayaran diulang dengan ID sama',async()=>{
  const{db,a,b}=await siap();
  a.js("getInvV().find(v=>v.id==='V3').catatan='edit sah';setInvV(getInvV());");
  a.js("var _tolakTulis=null;_rsTulis=()=>new Promise((_,t)=>{_tolakTulis=()=>t(new Error('ditolak (uji)'));});");
  bukaRestore(a);const restore=a.js('jalankanRestore()');
  await tunggu(40);
  assert.equal(a.js('typeof _tolakTulis'),'function','restore sedang menulis data utama');
  // Selama terkunci: pengguna lain membayar, tab ini mencoba membayar dan mengedit
  b.bukaBayar('V2',{'bayar-invv-jml':'50000'});await b.bayar();
  a.bukaBayar('V1');await a.bayar();
  assert.match(a.el['bayar-invv-status'].textContent,/Restore/);
  const op=JSON.parse(a.ls.get('sims_bayar_tunda')).V1.op;
  a.js("getInvV().find(v=>v.id==='V3').jatuh='2099-01-01';setInvV(getInvV());");
  a.js("getMaster().catatan_vendor='edit ditolak';setMaster(getMaster());");
  await tunggu();
  assert.equal(cari(a,'V2').payments.length,0,'snapshot dilewati selama terkunci');
  a.js('_tolakTulis()');await restore;
  await tunggu();
  assert.equal(a.js('_restoreLock'),'','kunci dibuka begitu data server dimuat ulang');
  assert.equal(total(cari(a,'V2')),50000);
  assert.equal(a.js("_dasar.invv.find(v=>v.id==='V2').payments.length"),1);
  assert.equal(cari(a,'V3').catatan,'edit sah');assert.equal(cari(a,'V3').jatuh,'');
  assert.equal(a.cache('master').catatan_vendor,undefined);
  a.js('setMaster(getMaster())');await a.js('flushNow()');
  assert.equal(total(inv(db,'V2')),50000);
  assert.equal(inv(db,'V3').catatan,'edit sah');assert.equal(inv(db,'V3').jatuh,'');
  assert.equal(server(db).master.catatan_vendor,undefined);
  await a.bayar();
  assert.deepEqual(inv(db,'V1').payments.map(p=>p.id),[op]);
});

// Regresi: edit yang ditolak SELAMA menunggu antrean dulu ikut disalin sebagai edit
// sah, lalu terkirim setelah restore gagal. Batasnya saat kunci dipasang, apa pun
// akhir transaksi yang ditunggu.
for(const akhir of['tersimpan','putus','ditolak','lewat batas tunggu'])
test('restore gagal, pembayaran yang ditunggu '+akhir+': edit selama menunggu dibuang, edit sebelumnya tersimpan',async()=>{
  const{db,a,b}=await siap();
  const editSah=()=>a.js("getInvV().find(v=>v.id==='V3').catatan='edit sah';setInvV(getInvV());");
  a.bukaBayar('V1');
  if(akhir==='ditolak'){
    a.js('_snapshotUnsub()'); // Ani belum tahu Budi sudah melunasi V1
    b.bukaBayar('V1');await b.bayar();
  }
  if(akhir==='putus'){db.gagal='sebelum';db.sisa=1;}
  if(akhir==='lewat batas tunggu')a.js('_rsBatasWaktu=20');
  db.jeda=40;
  // Kotor sebelum transaksi (ikut dikirim, _dirty kosong saat dikunci) atau di tengahnya
  const ikutTransaksi=akhir==='putus'||akhir==='ditolak';
  if(ikutTransaksi)editSah();
  const bayar=a.bayar();await tunggu(10);
  if(!ikutTransaksi)editSah();
  a.js("_rsTulis=()=>Promise.reject(new Error('ditolak (uji)'));");
  bukaRestore(a);const restore=a.js('jalankanRestore()');
  a.js("{const v=getInvV();v.find(x=>x.id==='V3').total=999999;v.find(x=>x.id==='V1').jatuh='2099-01-01';setInvV(v);}");
  assert.equal(a.js('_saving'),true,'edit terjadi selama transaksi masih berjalan');
  assert.match(a.toast.at(-1).m,/TIDAK disimpan/);
  await Promise.all([bayar,restore]);
  db.jeda=0;await tunggu(40);
  assert.equal(a.js('_rsJob.sukses'),false);assert.equal(a.js('_restoreLock'),'');
  const lunas=akhir==='putus'?0:100000;
  const periksa=v=>{
    const v1=v.find(x=>x.id==='V1'),v3=v.find(x=>x.id==='V3');
    assert.equal(v3.total,70000);assert.equal(v3.catatan,'edit sah');
    assert.equal(v1.jatuh,'');assert.equal(total(v1),lunas);
  };
  periksa(a.cache('invv'));
  await a.js('flushNow()');
  periksa(server(db).invv);
  assert.equal(logBayar(db).length,lunas?1:0);
  if(akhir==='putus'){
    const op=JSON.parse(a.ls.get('sims_bayar_tunda')).V1.op;
    await a.bayar();
    assert.deepEqual(inv(db,'V1').payments.map(p=>p.id),[op]);assert.equal(inv(db,'V3').total,70000);
  }
});

// Regresi: kunci dulu dibuka sebelum snapshot muat ulang tiba. Edit di jeda itu
// ditolak saveData tetapi tertinggal di _cache dan ikut simpan berikutnya, karena
// invv masih kotor atau karena isi server sama dengan _dasar.
for(const muat of['server tidak berubah','server berubah','pendengar galat','coba lagi sebelum termuat'])
test('restore gagal, muat ulang tertunda ('+muat+'): edit selama menunggu dibuang, edit sebelumnya tersimpan',async()=>{
  const{db,a,b}=await siap();
  const dibayar=muat==='server berubah'?50000:0;
  if(dibayar){
    a.js('_snapshotUnsub()'); // Ani baru melihat pembayaran Budi dari muat ulang
    b.bukaBayar('V2',{'bayar-invv-jml':String(dibayar)});await b.bayar();
  }
  a.js("getInvV().find(v=>v.id==='V3').catatan='edit sah';setInvV(getInvV());");
  a.js("_rsTulis=()=>Promise.reject(new Error('ditolak (uji)'));");
  bukaRestore(a);db.tahan=[];
  await a.js('jalankanRestore()');
  assert.equal(db.tahan.length,1);assert.equal(a.js('_dataLoaded'),false,'snapshot memang belum tiba');
  a.js("{const v=getInvV();v.find(x=>x.id==='V3').total=999999;v.find(x=>x.id==='V1').jatuh='2099-01-01';setInvV(v);}");
  assert.match(a.toast.at(-1).m,/TIDAK disimpan/);
  a.js("getMaster().catatan_vendor='edit ditolak';setMaster(getMaster());");
  await assert.rejects(a.js('flushNow()'),/restore/);
  if(muat==='coba lagi sebelum termuat'){await a.js('jalankanRestore()');assert.equal(db.tahan.length,2);}
  db.tahan.splice(0).forEach(t=>muat==='pendengar galat'?t.galat():t.kirim());db.tahan=null;
  const periksa=(invv,master)=>{
    const v=id=>invv.find(x=>x.id===id);
    assert.equal(v('V3').total,70000);assert.equal(v('V3').catatan,'edit sah');assert.equal(v('V1').jatuh,'');
    assert.equal(total(v('V2')),dibayar);assert.equal(master.catatan_vendor,undefined);
  };
  // Tanpa menunggu: begitu data diterima, _cache sudah harus bersih
  assert.equal(a.js('_restoreLock'),'');assert.equal(a.js('_dataLoaded'),true);
  periksa(a.cache('invv'),a.cache('master'));
  a.js('setInvV(getInvV());setMaster(getMaster());');await a.js('flushNow()');
  periksa(server(db).invv,server(db).master);
  // Edit sesudah data termuat kembali diterima seperti biasa
  a.js("getInvV().find(v=>v.id==='V1').jatuh='2026-12-31';setInvV(getInvV());");await a.js('flushNow()');
  assert.equal(inv(db,'V1').jatuh,'2026-12-31');
});

test('muat ulang setelah restore gagal tanpa data server maupun cadangan: tetap terkunci, edit sah tidak hilang',async()=>{
  const{db,a}=await siap();
  a.js("getInvV().find(v=>v.id==='V3').catatan='edit sah';setInvV(getInvV());");
  a.js("_rsTulis=()=>Promise.reject(new Error('ditolak (uji)'));");
  bukaRestore(a);db.tahan=[];await a.js('jalankanRestore()');
  a.ls.delete('sims_cache');db.tahan.splice(0).forEach(t=>t.galat());await tunggu();
  assert.equal(a.js('_restoreLock'),'muat');
  a.js("getInvV().find(v=>v.id==='V3').total=999999;setInvV(getInvV());");
  // "Coba lagi" masih bisa dipakai; kali ini server terjangkau lagi
  db.tahan=null;await a.js('jalankanRestore()');await tunggu();
  assert.equal(a.js('_restoreLock'),'');await a.js('flushNow()');
  assert.equal(inv(db,'V3').total,70000);assert.equal(inv(db,'V3').catatan,'edit sah');
});

// Penolakan pasti (e.tolak) membuat form membuang ID operasi, padahal percobaan
// sebelumnya mungkin sudah masuk — form yang dibuka lagi akan membayar dua kali.
test('bayar diulang saat muat ulang tertunda: ID operasi dipertahankan, tidak tercatat dua kali',async()=>{
  const{db,a}=await siap();
  a.js('_snapshotUnsub()');
  a.bukaBayar('V1',{'bayar-invv-jml':'40000'});
  db.gagal='sesudah';db.sisa=1;await a.bayar();
  const op=JSON.parse(a.ls.get('sims_bayar_tunda')).V1.op;
  a.js("_rsTulis=()=>Promise.reject(new Error('ditolak (uji)'));");
  bukaRestore(a);db.tahan=[];await a.js('jalankanRestore()');
  await a.bayar();
  assert.match(a.el['bayar-invv-status'].textContent,/Belum terkonfirmasi/);
  assert.equal(JSON.parse(a.ls.get('sims_bayar_tunda')).V1.op,op);
  db.tahan.splice(0).forEach(t=>t.kirim());db.tahan=null;
  await a.bayar();
  assert.deepEqual(inv(db,'V1').payments.map(p=>p.id),[op]);assert.equal(logBayar(db).length,1);
});

test('restore menyerah menunggu transaksi lambat: kunci baru dibuka setelah transaksi tuntas',async()=>{
  const{db,a}=await siap();
  db.jeda=100;a.js('_rsBatasWaktu=20');
  a.bukaBayar('V1');const bayar=a.bayar();await tunggu(10);
  bukaRestore(a);await a.js('jalankanRestore()');
  assert.match(a.el['restore-body'].innerHTML,/Penyimpanan sebelumnya belum selesai/);
  assert.equal(a.js('_restoreLock'),'jalan');
  a.js('batalRestore()');assert.equal(a.js('_rsJob'),null);
  await bayar;db.jeda=0;await tunggu();
  assert.equal(a.js('_restoreLock'),'');assert.equal(a.js('_dataLoaded'),true);
  assert.equal(total(cari(a,'V1')),100000);
  // Simpan berikutnya tidak boleh membalik pembayaran yang tadi berjalan
  a.js("getInvV().find(v=>v.id==='V2').catatan='lanjut';setInvV(getInvV());");await a.js('flushNow()');
  assert.equal(total(inv(db,'V1')),100000);assert.equal(inv(db,'V2').catatan,'lanjut');
  assert.equal(server(db).log.some(l=>l.action==='restore_backup'),false);
});

test('gabungan dua pihak lunas tapi kurang bayar menjadi belum; pass-through lama tetap lunas',()=>{
  const awal={id:'V1',total:100,bayar_status:'belum',jatuh:'',payments:[{id:'P',jumlah:60}]};
  const s={...awal,bayar_status:'lunas',payments:[{id:'P',jumlah:60},{id:'X',jumlah:40}]};
  const l={...awal,total:120,bayar_status:'lunas',payments:[{id:'P',jumlah:60},{id:'Y',jumlah:60}]};
  assert.equal(gabung3([awal],[l],[s],'invv',[])[0].bayar_status,'lunas','dua pembayaran berbeda tetap dihitung');
  const kembar={...l,payments:[{id:'P',jumlah:60},{id:'X',jumlah:40}]};
  const [v]=gabung3([awal],[kembar],[{...s,jatuh:'2026-12-31'}],'invv',[]);
  assert.equal(v.total,120);assert.equal(v.bayar_status,'belum');
  const pt={id:'V1',total:100,bayar_status:'lunas',jatuh:'',catatan:'',payments:[]};
  assert.equal(gabung3([pt],[{...pt,jatuh:'2026-12-31'}],[{...pt,catatan:'x'}],'invv',[])[0].bayar_status,'lunas');
});
