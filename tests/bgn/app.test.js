// Tanpa dependensi: node --test tests/bgn/app.test.js
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs');
const path=require('path');
const FX=require('./fixture.js');
const muat=require('./muat-app.js');
const MEMORI=require('./memori-db.js');
const alur=require('./alur.js');

function render(peran,day){const a=muat(peran);a._bg.day=day;const root={innerHTML:''};a._bRenderHari(root);return root.innerHTML;}
const status=day=>{const a=muat('tim');a._bg.day=day;return a._bStatusHitung(day,a._bHasil());};

test('salinan rules berversi sama dengan keluaran generator',()=>{
  const v=muat(null).BGN_RULES_VERSI;
  const f=fs.readFileSync(path.join(__dirname,'rules',v+'.rules'),'utf8');
  assert.equal(f.trimEnd(),muat.rules());
  assert.ok(f.includes(v));
});

test('generator meloloskan tanda kutip di email',()=>{
  assert.ok(muat(null)._bRules(["o'x@example.test"],['t@example.test'],'u').includes("'o\\'x@example.test'"));
});

test('status: siap, selisih, disetujui',()=>{
  assert.equal(status(FX.hari()),'Siap disetujui');
  assert.equal(status(FX.hari({selisih:true})),'Ada selisih');
  assert.equal(status(FX.setujui(FX.hari())),'Disetujui');
});

test('upload versi baru menggugurkan persetujuan tanpa menghapusnya',()=>{
  const d=FX.setujui(FX.hari());d.docs.spm_bb=FX.meta('spm_bb',2);
  assert.ok(d.approved);
  assert.equal(status(d),'Siap disetujui');
  assert.ok(!render('dapur',d).includes('bgnUnduh'));
});

test('penolakan gugur setelah upload baru, termasuk data lama tanpa versi',()=>{
  const v={spm_bb:1,spm_ops:1,kuitansi:1,lpdh:1};
  for(const tolak of [{catatan:'x',at:'2030-01-15T01:01:30.000Z',versi:v},{catatan:'x',at:'2030-01-15T01:01:30.000Z'}]){
    const d=Object.assign(FX.hari(),{tolak});
    assert.equal(status(d),'Ditolak');
    d.docs.lpdh=FX.meta('lpdh',2);
    assert.equal(status(d),'Siap disetujui');
  }
});

test('tombol persetujuan hanya dirender untuk pemilik',()=>{
  for(const d of [FX.hari(),FX.hari({selisih:true})]){
    const p=render('pemilik',d);
    assert.ok(p.includes('bgnSiapkanTtd')&&p.includes('bgnTolak')&&p.includes('id="bgn-rules"'));
    for(const r of ['tim','dapur']){
      const h=render(r,d);
      for(const x of ['bgnSiapkanTtd','bgnTolak','bgnUbahKel','bgnUbahPorsi','id="bgn-rules"'])assert.ok(!h.includes(x),r+' '+x);
      assert.ok(h.includes('Upload dokumen'));
    }
  }
});

test('dapur melihat unduhan hasil dan alasan selisih setelah disetujui',()=>{
  const h=render('dapur',FX.setujui(FX.hari({selisih:true}),{n:2,alasan:'alasan sintetis'}));
  assert.ok(h.includes('bgnUnduhSemua()'));
  for(const j of FX.JENIS)assert.ok(h.includes("bgnUnduh('"+j+"')"));
  assert.ok(h.includes('alasan sintetis'));
  assert.ok(!h.includes('bgnTolak'));
});

test('selisih wajib alasan',()=>{
  const a=muat('pemilik');
  assert.throws(()=>a._bBuatPersetujuan(2,'  \n',{},'p','t'),/alasan/i);
  const r=a._bBuatPersetujuan(2,' ok ',{},'p','t');
  assert.deepEqual(r.approved.selisih,{n:2,alasan:'ok'});
  assert.equal(r.hist.a,'setuju_selisih');assert.equal(r.hist.c,'ok');
  const s=a._bBuatPersetujuan(0,'',{},'p','t');
  assert.equal(s.approved.selisih,undefined);assert.equal(s.hist.a,'setuju');
});

test('simpan dengan alasan kosong berhenti sebelum menyentuh database',async()=>{
  const a=muat('pemilik',{isi:{'bgn-alasan-selisih':{value:'   ',focus(){}}}});
  a._bg.preview={H:{x:1},tgl:FX.TGL,signed:{}};
  await a.bgnSimpanTtd(); // db undefined: akses apa pun akan tercatat sebagai "Gagal menyimpan"
  assert.equal(a.toast.length,1);assert.match(a.toast[0].m,/^Tulis alasan/);
});

test('alur penuh di db memori (tanpa rules)',async t=>{
  const db=MEMORI.buat();
  await db.collection('sims').doc('bgn_cfg').set(FX.CFG);
  await alur(t,{db:()=>db,firebase:MEMORI.firebase,baca:async(kol,id)=>(await db.collection(kol).doc(id).get()).data()});
});

test('aksi pemilik diabaikan untuk tim dan dapur',async()=>{
  for(const r of ['tim','dapur']){
    const a=muat(r,{jawabPrompt:'catatan'});
    a._bg.day=FX.hari();a._bg.preview={H:{x:0},tgl:FX.TGL,signed:{}};
    await a.bgnSimpanTtd();await a.bgnTolak();await a.bgnUbahKel('T1','ops');await a.bgnUbahPorsi('T1','1');await a.bgnSimpanSetting();
    assert.deepEqual(a.toast,[]);assert.deepEqual(a.log,[]);
  }
});
