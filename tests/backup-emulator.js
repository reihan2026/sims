// Jalankan lewat firebase emulators:exec; seluruh data sintetis.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createRequire}=require('node:module');
const root=path.join(__dirname,'..');
const deps=createRequire(path.join(root,'tools/backup/package.json'));
const {initializeApp,deleteApp}=deps('firebase-admin/app');
const {getFirestore}=deps('firebase-admin/firestore');
const backupTool=require('../tools/backup/sims-backup.js');
const fixtureSource=fs.readFileSync(path.join(root,'tests/firestore-palsu.js'),'utf8');
const fixture=new Function(fixtureSource+';return serverLengkapSintetis();')();

async function main(){
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST,'Wajib Firestore Emulator.');
  const sourceApp=initializeApp({projectId:'demo-sims-backup-source'},'source');
  const targetApp=initializeApp({projectId:'demo-sims-backup-target'},'target');
  const source=getFirestore(sourceApp),target=getFirestore(targetApp);
  try{
    for(const [key,value] of Object.entries(fixture)){
      const [collection,id]=key.includes('/')?key.split('/'):['sims',key];
      await source.collection(collection).doc(id).set(value);
    }
    const backup=await backupTool.buatDariDb(source,{jeda:0});
    assert.equal(backup.manifest.lengkap,true);
    assert.equal(backup.manifest.cakupan,'terlindungi');
    assert.equal((await backupTool.periksaIsi(backup)).galat.length,0);
    const sandi='kata sandi sintetis untuk uji emulator SIMS 2026';
    const hasil=await backupTool.pulihkanKeDb(target,backupTool.buka(backupTool.kunci(backup,sandi),sandi));
    assert.equal(hasil.dokumen,27);
    for(const id of ['config','bgn_ttd_uji'])assert.equal((await target.collection('sims').doc(id).get()).exists,false);
    await assert.rejects(backupTool.pulihkanKeDb(target,backup),/tidak kosong/);
    console.log(JSON.stringify({status:'LULUS',dokumenSumber:Object.keys(fixture).length,dokumenPulih:hasil.dokumen,total:hasil.total,sidikCocok:true}));
  }finally{await Promise.all([deleteApp(sourceApp),deleteApp(targetApp)]);}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
