// Emulator Firestore, data sintetis: npm run test:rules (di tests/bgn)
const test=require('node:test');
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const compat=require('firebase/compat/app');
require('firebase/compat/firestore');
const assert=require('node:assert/strict');
const FX=require('./fixture.js');
const muat=require('./muat-app.js');

const firebase=compat.default||compat;
const FV=firebase.firestore.FieldValue;
const H='bgn_h_'+FX.TGL8;
const FILE_ASLI='bgn_'+FX.meta('spm_bb',1).key+'_0';
const FILE_TTD='bgn_'+FX.TGL8+'_spm_bb_v1_ttd_0';
let env;

const db=p=>(p?env.authenticatedContext(FX.ORANG[p].uid,{email:FX.ORANG[p].email}):env.unauthenticatedContext()).firestore();
const sims=(p,id)=>db(p).collection('sims').doc(id);
const file=(p,id)=>db(p).collection('sims_files').doc(id);
const isi=(kol,id,data)=>env.withSecurityRulesDisabled(c=>c.firestore().collection(kol).doc(id).set(data));
async function baca(kol,id){let v;await env.withSecurityRulesDisabled(async c=>{v=(await c.firestore().collection(kol).doc(id).get()).data();});return v;}
const entri=(p,a,x)=>Object.assign({t:'2030-01-15T06:00:00.000Z',by:FX.ORANG[p].email,a},x);

test.before(async()=>{
  const [host,port]=(process.env.FIRESTORE_EMULATOR_HOST||'127.0.0.1:8085').split(':');
  env=await initializeTestEnvironment({projectId:'demo-sims-bgn',firestore:{rules:muat.rules(),host,port:Number(port)}});
});
test.after(()=>env&&env.cleanup());
test.beforeEach(async()=>{await env.clearFirestore();await isi('sims','bgn_cfg',FX.CFG);});

test('akses dasar per peran',async()=>{
  await isi('sims','data',{x:1});await isi('sims',H,FX.hari());await isi('sims_files',FILE_TTD,{d:'x'});
  await assertSucceeds(sims('tim','data').get());
  await assertSucceeds(sims('tim','data').set({x:2}));
  await assertFails(sims('dapur','data').get());
  for(const p of ['pemilik','tim','dapur']){
    await assertSucceeds(sims(p,'bgn_cfg').get());
    await assertSucceeds(sims(p,H).get());
    await assertSucceeds(file(p,FILE_TTD).get());
  }
  for(const p of ['luar',null]){
    await assertFails(sims(p,'bgn_cfg').get());await assertFails(sims(p,H).get());await assertFails(file(p,FILE_TTD).get());
  }
});

test('config dan gambar tanda tangan hanya milik pemilik',async()=>{
  await isi('sims','bgn_ttd_uid-pemilik',{png:'x'});
  await assertSucceeds(sims('pemilik','bgn_ttd_uid-pemilik').get());
  await assertSucceeds(sims('pemilik','bgn_ttd_uid-pemilik').set({png:'y'}));
  await assertSucceeds(sims('pemilik','bgn_cfg').set(FX.CFG));
  for(const p of ['tim','dapur']){
    await assertFails(sims(p,'bgn_ttd_uid-pemilik').get());
    await assertFails(sims(p,'bgn_ttd_uid-pemilik').set({png:'z'}));
    await assertFails(sims(p,'bgn_cfg').set({owner_uid:FX.ORANG[p].uid},{merge:true}));
  }
});

test('persetujuan tanpa selisih: hanya pemilik',async()=>{
  const d=FX.hari();await isi('sims',H,d);
  for(const p of ['tim','dapur'])await assertFails(sims(p,H).set(FX.setujui(d)));
  await assertSucceeds(sims('pemilik',H).set(FX.setujui(d)));
});

test('persetujuan dengan selisih wajib alasan dan jumlah yang cocok',async()=>{
  const d=FX.hari({selisih:true});await isi('sims',H,d);
  const tulis=x=>sims('pemilik',H).set(x);
  await assertFails(tulis(FX.setujui(d,{n:2,alasan:''})));
  await assertFails(tulis(FX.setujui(d,{n:2,alasan:' \n '})));
  const tanpa=FX.setujui(d);tanpa.nx=2;await assertFails(tulis(tanpa));
  const beda=FX.setujui(d,{n:2,alasan:'ok'});beda.nx=1;await assertFails(tulis(beda));
  await assertSucceeds(tulis(FX.setujui(d,{n:2,alasan:'alasan sintetis'})));
});

test('persetujuan harus untuk versi terkini dan tercatat di histori',async()=>{
  const d=FX.hari();await isi('sims',H,d);
  const lama=FX.setujui(d);lama.approved.versi.lpdh=9;await assertFails(sims('pemilik',H).set(lama));
  const tanpaHist=FX.setujui(d);tanpaHist.histori=d.histori;await assertFails(sims('pemilik',H).set(tanpaHist));
});

test('tolak dan batal: hanya pemilik, wajib catatan',async()=>{
  for(const [awal,a] of [[FX.hari(),'tolak'],[FX.setujui(FX.hari()),'batal']]){
    await isi('sims',H,awal);
    const patch=(p,c)=>({tolak:{catatan:c,by:FX.ORANG[p].email,at:'t'},approved:null,signed:null,status:'Ditolak',histori:FV.arrayUnion(entri(p,a,{c}))});
    for(const p of ['tim','dapur'])await assertFails(sims(p,H).set(patch(p,'x'),{merge:true}));
    await assertFails(sims('pemilik',H).set(patch('pemilik',' '),{merge:true}));
    await assertSucceeds(sims('pemilik',H).set(patch('pemilik','perbaiki'),{merge:true}));
  }
});

test('tim dan dapur tidak bisa mengubah persetujuan, status akhir, atau histori',async()=>{
  const d=FX.setujui(FX.hari());await isi('sims',H,d);
  for(const p of ['tim','dapur']){
    await assertFails(sims(p,H).update({approved:null}));
    await assertFails(sims(p,H).update({signed:null}));
    await assertFails(sims(p,H).update({histori:[]}));
    await assertFails(sims(p,H).update({histori:d.histori.slice(1).concat([entri(p,'unduh',{j:'semua'}),entri(p,'unduh',{j:'lpdh'})])}));
    await assertFails(sims(p,H).update({histori:FV.arrayUnion(entri(p,'setuju'))}));
    await assertFails(sims(p,H).update({histori:FV.arrayUnion(entri('pemilik','unduh',{j:'semua'}))}));
    await assertFails(sims(p,H).update({kel_override:{T1:'ops'}}));
    await assertFails(sims(p,H).delete());
    await assertSucceeds(sims(p,H).set({histori:FV.arrayUnion(entri(p,'unduh',{j:'semua'}))},{merge:true}));
  }
  await isi('sims',H,FX.hari());
  for(const p of ['tim','dapur']){
    await assertFails(sims(p,H).update({status:'Disetujui'}));
    await assertSucceeds(sims(p,H).set({status:p==='tim'?'Ada selisih':'Siap disetujui',nx:0,nw:0},{merge:true}));
  }
  await assertFails(sims('dapur',H).set({acuan:{rows:[]}},{merge:true}));
  await assertSucceeds(sims('tim',H).set({tgl:FX.TGL,acuan:FX.acuan()},{merge:true}));
});

test('metadata dokumen tidak bisa diubah tanpa versi baru',async()=>{
  await isi('sims',H,FX.hari());
  const up=v=>entri('dapur','upload',{j:'lpdh',v,f:'x.pdf'});
  await assertFails(sims('dapur',H).update({'docs.lpdh.parsed.bb':1,histori:FV.arrayUnion(up(1))}));
  await assertFails(sims('dapur',H).update({'docs.lpdh':FX.meta('lpdh',3),histori:FV.arrayUnion(up(3))}));
  await assertFails(sims('dapur',H).update({'docs.lpdh':FV.delete(),histori:FV.arrayUnion(up(1))}));
  await assertFails(sims('dapur',H).update({'docs.lpdh':FX.meta('lpdh',2)}));
  await assertSucceeds(sims('dapur',H).update({'docs.lpdh':FX.meta('lpdh',2),histori:FV.arrayUnion(up(2))}));
});

test('file: asli tidak bisa ditimpa, hasil bertanda tangan hanya ditulis pemilik',async()=>{
  await assertSucceeds(file('dapur',FILE_ASLI).set({d:'a',i:0,n:1}));
  await assertSucceeds(file('dapur',FILE_ASLI).set({d:'a',i:0,n:1}));
  for(const p of ['dapur','tim','pemilik'])await assertFails(file(p,FILE_ASLI).set({d:'b',i:0,n:1}));
  for(const p of ['dapur','tim']){
    await assertFails(file(p,FILE_TTD).set({d:'a'}));await assertFails(file(p,FILE_ASLI).delete());
  }
  await assertSucceeds(file('pemilik',FILE_TTD).set({d:'a'}));
  await assertSucceeds(file('tim','nota_sintetis').set({data:'x'}));
  await assertFails(file('dapur','nota_sintetis').get());
});

test('indeks hari: status akhir hanya dari pemilik, satu hari per tulis',async()=>{
  const set=(p,hari,last)=>sims(p,'bgn_idx').set({hari,last},{merge:true});
  await assertSucceeds(set('dapur',{[FX.TGL]:{status:'Siap disetujui',nx:0,saldo:1}},FX.TGL));
  await assertSucceeds(set('tim',{[FX.TGL]:{ada:true}},FX.TGL));
  await assertFails(set('dapur',{[FX.TGL]:{status:'Disetujui'}},FX.TGL));
  await assertFails(set('tim',{'2030-01-16':{status:'Disetujui'}},FX.TGL));
  await assertSucceeds(set('pemilik',{[FX.TGL]:{status:'Disetujui'}},FX.TGL));
});

// Kode aplikasi asli (js/bgn.js) dijalankan terhadap rules; hanya pembacaan PDF ditiru.
test('alur penuh: dapur unggah 4, pemilik setujui selisih, dapur unduh, unggah ulang, tolak',async()=>{
  const app=(p,x)=>muat(p,Object.assign({db:db(p),firebase},x));
  const berkas=(j,isi)=>({name:j+'.pdf',type:'application/pdf',size:isi.length,arrayBuffer:async()=>new TextEncoder().encode(isi).buffer});
  const dapur=app('dapur');
  for(const j of FX.JENIS){dapur.stubPdf(j,FX.parsed(j));assert.match(await dapur._bUploadSatu(berkas(j,'asli '+j)),/^✓/);}
  let d=await baca('sims',H);
  assert.deepEqual(Object.keys(d.docs).sort(),FX.JENIS.slice().sort());assert.equal(d.histori.length,4);

  const pemilik=app('pemilik',{isi:{'bgn-alasan-selisih':{value:'alasan sintetis',focus(){}}},jawabPrompt:'perbaiki'});
  const signed={};FX.JENIS.forEach(j=>{signed[j]={bytes:new TextEncoder().encode('ttd '+j),pos:null,versi:1};});
  pemilik._bg.preview={H:{x:1,w:0},tgl:FX.TGL,signed,acuan:FX.acuan()};
  await pemilik.bgnSimpanTtd();
  assert.deepEqual(pemilik.toast.filter(t=>t.err),[]);
  d=await baca('sims',H);
  assert.ok(pemilik._bDisetujui(d));assert.equal(d.approved.selisih.alasan,'alasan sintetis');
  assert.equal(d.histori.at(-1).a,'setuju_selisih');
  assert.equal((await baca('sims','bgn_idx')).hari[FX.TGL].status,'Disetujui');

  for(const j of FX.JENIS)assert.equal(new TextDecoder().decode(await dapur._bAmbilFile(d.signed[j].key,d.signed[j].n)),'ttd '+j);

  dapur.stubPdf('lpdh',FX.parsed('lpdh'));
  assert.match(await dapur._bUploadSatu(berkas('lpdh','revisi lpdh')),/versi 2/);
  d=await baca('sims',H);
  assert.ok(d.approved);assert.ok(!dapur._bDisetujui(d));

  pemilik._bg.day=d;await pemilik.bgnTolak();
  assert.deepEqual(pemilik.toast.filter(t=>t.err),[]);
  d=await baca('sims',H);
  assert.ok(pemilik._bTolakAktif(d));assert.equal(d.histori.at(-1).a,'tolak');
});
