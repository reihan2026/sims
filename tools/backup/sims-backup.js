#!/usr/bin/env node
// Backup terlindungi SIMS (terjadwal) dan pemulihannya ke lingkungan uji.
// Pemakaian & jadwal: docs/backup-pemulihan.md. Isi backup dibentuk oleh
// js/cadangan.js, modul yang sama dengan tombol Backup di aplikasi.
//
//   node sims-backup.js buat     --proyek ID --keluar FOLDER [--simpan 30]
//   node sims-backup.js periksa  FILE.simsbk
//   node sims-backup.js pulihkan FILE.simsbk --proyek ID_UJI [--konfirmasi ID_UJI]
//
// Kata sandi enkripsi dibaca dari berkas SIMS_BACKUP_SANDI_FILE, tidak pernah dari
// argumen (argumen terlihat di daftar proses).
'use strict';
const fs=require('node:fs'),path=require('node:path'),kripto=require('node:crypto'),zlib=require('node:zlib');
const C=require('../../js/cadangan.js');
const PROYEK_PRODUKSI='sims-supply',TANDA=Buffer.from('SIMSBK1\n'),POLA=/^sims-\d{8}T\d{6}Z\.simsbk$/;

// ----- Enkripsi: scrypt + AES-256-GCM (perubahan satu bit pun ditolak) -----
const kunciDari=(sandi,garam)=>kripto.scryptSync(sandi,garam,32,{N:32768,r:8,p:1,maxmem:128*1024*1024});
function kunci(c,sandi){
  const garam=kripto.randomBytes(16),iv=kripto.randomBytes(12),s=kripto.createCipheriv('aes-256-gcm',kunciDari(sandi,garam),iv);
  const isi=Buffer.concat([s.update(zlib.gzipSync(JSON.stringify(c))),s.final()]);
  return Buffer.concat([TANDA,garam,iv,s.getAuthTag(),isi]);
}
function buka(buf,sandi){
  if(!buf.subarray(0,8).equals(TANDA))throw new Error('Bukan berkas backup terlindungi SIMS.');
  const s=kripto.createDecipheriv('aes-256-gcm',kunciDari(sandi,buf.subarray(8,24)),buf.subarray(24,36),{authTagLength:16});
  s.setAuthTag(buf.subarray(36,52));
  let isi;
  try{isi=Buffer.concat([s.update(buf.subarray(52)),s.final()]);}catch(e){throw new Error('Kata sandi salah atau berkas rusak.');}
  return JSON.parse(zlib.gunzipSync(isi).toString('utf8'));
}
function bacaSandi(){
  const f=process.env.SIMS_BACKUP_SANDI_FILE;
  if(!f)throw new Error('SIMS_BACKUP_SANDI_FILE belum diisi.');
  if(process.platform!=='win32'&&fs.statSync(f).mode&0o077)throw new Error('Berkas kata sandi bisa dibaca akun lain. Jalankan: chmod 600 '+f);
  const s=fs.readFileSync(f,'utf8').trim();
  if(s.length<20)throw new Error('Kata sandi minimal 20 karakter.');
  return s;
}

// ----- Firestore -----
const pembaca=db=>async(kol,id)=>{const s=await db.collection(kol).doc(id).get();return s.exists?s.data():null;};
const buatDariDb=(db,opsi)=>C.buatCadangan(pembaca(db),{terlindungi:true,daftar:async kol=>(await db.collection(kol).listDocuments()).map(d=>d.id),...opsi});
async function periksaIsi(c){
  const {galat,ingat}=C._cdPeriksa(c);
  if(!galat.length)(await C._cdPdfRusak(c)).forEach(x=>galat.push(x.label+': bukan PDF utuh atau tidak cocok dengan SHA-256.'));
  return{galat,ingat};
}
function semuaDokumen(c){
  const utama={};C.CADANGAN_UTAMA.forEach(k=>{if(c[k]!==undefined)utama[k]=c[k];});
  const bulan=Object.keys(c.log_lama||{});
  return[
    ...Object.entries(c.akons||{}).map(([p,x])=>({kol:'sims',id:'akons_'+p,isi:x})),
    ...bulan.map(b=>({kol:'sims',id:'log_'+b,isi:{bulan:b,entries:c.log_lama[b]}})),
    ...(bulan.length?[{kol:'sims',id:'log_idx',isi:{bulan}}]:[]),
    ...C._cdDokumenLain(c),
    {kol:'sims',id:'data',isi:utama} // terakhir: selama belum ada, pemulihan belum selesai
  ];
}
// Hanya ke database KOSONG, lalu dibaca ulang dan dibandingkan dengan isi backup.
async function pulihkanKeDb(db,c){
  const {galat}=await periksaIsi(c);
  if(galat.length)throw new Error('Backup tidak valid: '+galat.join(' '));
  for(const kol of ['sims','sims_arsip','sims_files'])
    if((await db.collection(kol).listDocuments()).length)throw new Error('Database tujuan tidak kosong (koleksi '+kol+'). Pakai proyek/emulator uji yang kosong.');
  const dok=semuaDokumen(c),baca=pembaca(db);
  for(const d of dok)await db.collection(d.kol).doc(d.id).set(d.isi);
  for(const d of dok)if(C._cdKanon(await baca(d.kol,d.id))!==C._cdKanon(d.isi))throw new Error('Verifikasi gagal: '+d.kol+'/'+d.id+' tidak sama dengan backup.');
  // Backup baru dari hasil pemulihan harus punya total, sidik, dan rujukan yang sama
  const ulang=await buatDariDb(db,{jeda:0,terlindungi:c.manifest.cakupan==='terlindungi'});
  for(const k of ['total','sidik','sidik_berkas'])
    if(C._cdKanon(ulang.manifest[k])!==C._cdKanon(c.manifest[k]))throw new Error('Verifikasi gagal: '+k+' hasil pemulihan berbeda dengan backup.');
  return{dokumen:dok.length,total:ulang.manifest.total};
}
// Produksi selalu ditolak. Emulator lokal butuh proyek demo-*; proyek cloud lain
// (mis. sims-uji) harus disebut dua kali supaya tidak salah tujuan.
function pastikanTujuanUji(proyek,konfirmasi,env){
  if(!proyek)throw new Error('--proyek wajib diisi.');
  if(proyek===PROYEK_PRODUKSI)throw new Error('Pemulihan ke proyek produksi '+PROYEK_PRODUKSI+' ditolak.');
  if(env.FIRESTORE_EMULATOR_HOST){
    if(!proyek.startsWith('demo-'))throw new Error('Dengan emulator, pakai ID proyek berawalan demo-.');
  }else if(konfirmasi!==proyek)throw new Error('Tujuan '+proyek+' ada di cloud. Ulangi dengan --konfirmasi '+proyek+'.');
}
function bukaDb(proyek){
  const {initializeApp,applicationDefault}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
  return getFirestore(initializeApp({projectId:proyek,...(process.env.FIRESTORE_EMULATOR_HOST?{}:{credential:applicationDefault()})}));
}

// ----- Berkas -----
// Ditulis sementara, dibuka & diperiksa ulang, baru diberi nama akhir.
async function simpanBerkas(c,folder,sandi,waktu){
  const nama='sims-'+(waktu||new Date()).toISOString().replace(/[-:]/g,'').replace(/\.\d+/,'')+'.simsbk';
  fs.mkdirSync(folder,{recursive:true,mode:0o700});
  const akhir=path.join(folder,nama),sementara=akhir+'.sementara';
  try{
    fs.writeFileSync(sementara,kunci(c,sandi),{flag:'wx',mode:0o600});
    const {galat}=await periksaIsi(buka(fs.readFileSync(sementara),sandi));
    if(galat.length)throw new Error('Backup yang baru ditulis tidak valid: '+galat.join(' '));
    fs.renameSync(sementara,akhir);
  }finally{fs.rmSync(sementara,{force:true});}
  return akhir;
}
function buangLama(folder,simpan){
  const lama=fs.readdirSync(folder).filter(f=>POLA.test(f)).sort().reverse().slice(simpan);
  lama.forEach(f=>fs.rmSync(path.join(folder,f)));
  return lama;
}

async function utama(argv){
  const [perintah,...sisa]=argv,o={_:[]};
  for(let i=0;i<sisa.length;i++){if(sisa[i].startsWith('--'))o[sisa[i].slice(2)]=sisa[++i];else o._.push(sisa[i]);}
  const lapor=(c,ingat)=>{
    console.log('Dibuat   : '+c.exported+' · cakupan '+c.manifest.cakupan+' · '+(c.manifest.lengkap?'LENGKAP':'TIDAK LENGKAP'));
    console.log('Total    : '+JSON.stringify(c.manifest.total));
    ingat.forEach(x=>console.log('Perhatian: '+x));
  };
  if(perintah==='buat'){
    const simpan=o.simpan===undefined?30:Number(o.simpan);
    if(!o.proyek||!o.keluar||!Number.isInteger(simpan)||simpan<1)throw new Error('Pakai: buat --proyek ID --keluar FOLDER [--simpan 30]');
    const sandi=bacaSandi(),c=await buatDariDb(bukaDb(o.proyek)),{galat,ingat}=await periksaIsi(c);
    if(galat.length)throw new Error(galat.join(' '));
    console.log('Tersimpan: '+await simpanBerkas(c,o.keluar,sandi));lapor(c,ingat);
    // Backup lama tidak dibuang berdasarkan backup yang tidak lengkap
    if(!c.manifest.lengkap)return 2;
    buangLama(o.keluar,simpan).forEach(f=>console.log('Dibuang  : '+f));
    return 0;
  }
  if((perintah==='periksa'||perintah==='pulihkan')&&o._.length===1){
    if(perintah==='pulihkan')pastikanTujuanUji(o.proyek,o.konfirmasi,process.env);
    const c=buka(fs.readFileSync(o._[0]),bacaSandi()),{galat,ingat}=await periksaIsi(c);
    if(galat.length)throw new Error(galat.join(' '));
    lapor(c,ingat);
    if(perintah==='pulihkan'){
      const h=await pulihkanKeDb(bukaDb(o.proyek),c);
      console.log('Pulih    : '+h.dokumen+' dokumen ke '+o.proyek+'; total, relasi, dan berkas cocok dengan backup.');
    }
    return c.manifest.lengkap?0:2;
  }
  throw new Error('Perintah: buat | periksa | pulihkan (lihat docs/backup-pemulihan.md)');
}
if(require.main===module)utama(process.argv.slice(2)).then(k=>{process.exitCode=k;},e=>{console.error('GAGAL: '+e.message);process.exitCode=1;});
module.exports={kunci,buka,buatDariDb,periksaIsi,pulihkanKeDb,pastikanTujuanUji,simpanBerkas,buangLama};
