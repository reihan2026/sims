// Alur penuh lintas peran memakai js/bgn.js asli; hanya pembacaan PDF ditiru.
// Dipakai app.test.js (db memori, tanpa rules) dan rules.test.js (emulator + rules).
const assert=require('node:assert/strict');
const FX=require('./fixture.js');
const muat=require('./muat-app.js');

module.exports=async function alur(t,{db,firebase,baca}){
  const H='bgn_h_'+FX.TGL8;
  const app=(p,x)=>muat(p,Object.assign({db:db(p),firebase},x));
  const berkas=(j,isi)=>({name:j+'.pdf',type:'application/pdf',size:isi.length,arrayBuffer:async()=>new TextEncoder().encode(isi).buffer});
  const dapur=app('dapur');
  for(const j of FX.JENIS){dapur.stubPdf(j,FX.parsed(j));assert.match(await dapur._bUploadSatu(berkas(j,'asli '+j)),/^✓/);}
  let d=await baca('sims',H);
  assert.deepEqual(Object.keys(d.docs).sort(),FX.JENIS.slice().sort());assert.equal(d.histori.length,4);
  t.diagnostic('LULUS 1: dapur mengunggah empat dokumen');

  const alasan={value:'  ',focus(){}};
  const pemilik=app('pemilik',{isi:{'bgn-alasan-selisih':alasan},jawabPrompt:'perbaiki'});
  const signed={};FX.JENIS.forEach(j=>{signed[j]={bytes:new TextEncoder().encode('ttd '+j),pos:null,versi:1};});
  pemilik._bg.preview={H:{x:1,w:0},tgl:FX.TGL,signed,acuan:FX.acuan()};
  await pemilik.bgnSimpanTtd();
  assert.match(pemilik.toast[0].m,/^Tulis alasan/);assert.ok(!(await baca('sims',H)).approved);
  t.diagnostic('LULUS 2: persetujuan selisih tanpa alasan ditolak, data tidak berubah');

  pemilik.toast.length=0;alasan.value='alasan sintetis';
  await pemilik.bgnSimpanTtd();
  assert.deepEqual(pemilik.toast.filter(x=>x.err),[]);
  d=await baca('sims',H);
  assert.ok(pemilik._bDisetujui(d));assert.equal(d.approved.selisih.alasan,'alasan sintetis');
  assert.equal(d.histori.at(-1).a,'setuju_selisih');
  assert.equal((await baca('sims','bgn_idx')).hari[FX.TGL].status,'Disetujui');
  t.diagnostic('LULUS 3: pemilik menyetujui selisih dengan alasan');

  for(const j of FX.JENIS)assert.equal(new TextDecoder().decode(await dapur._bAmbilFile(d.signed[j].key,d.signed[j].n)),'ttd '+j);
  t.diagnostic('LULUS 4: dapur mengambil empat hasil bertanda tangan');

  dapur.stubPdf('lpdh',FX.parsed('lpdh'));
  assert.match(await dapur._bUploadSatu(berkas('lpdh','revisi lpdh')),/versi 2/);
  d=await baca('sims',H);
  assert.ok(d.approved);assert.ok(!dapur._bDisetujui(d));
  t.diagnostic('LULUS 5: unggah ulang menggugurkan persetujuan');

  pemilik._bg.day=d;await pemilik.bgnTolak();
  assert.deepEqual(pemilik.toast.filter(x=>x.err),[]);
  d=await baca('sims',H);
  assert.ok(pemilik._bTolakAktif(d));assert.equal(d.histori.at(-1).a,'tolak');
  t.diagnostic('LULUS 6: pemilik menolak dengan catatan');
};
