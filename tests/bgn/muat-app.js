// Memuat js/bgn.js asli di Node, satu instance per akun, dengan global tiruan.
const fs=require('fs');
const path=require('path');
const FX=require('./fixture.js');
const SRC=fs.readFileSync(path.join(__dirname,'../../js/bgn.js'),'utf8');

module.exports=function muatApp(peran,{db,firebase,isi={},jawabPrompt=null}={}){
  const toast=[],log=[];
  const document={getElementById:id=>isi[id]||null,body:{classList:{contains:()=>false,add(){}}}};
  const g={
    document,db,firebase,_currentUser:peran?FX.ORANG[peran]:null,_currentPage:'bgn',
    showToast:(m,err)=>toast.push({m,err:!!err}),addLog:(...a)=>log.push(a),
    nav(){},alert(){},confirm:()=>true,prompt:()=>jawabPrompt,today:()=>FX.TGL
  };
  const buat=new Function(...Object.keys(g),SRC+`
    return{_bg,BGN_JENIS,BGN_STATUS,BGN_RULES_VERSI,_bRules,_bDisetujui,_bTolakAktif,_bStatusHitung,_bBuatPersetujuan,
      _bHasil,_bRenderHari,_bUploadSatu,_bAmbilFile,bgnSimpanTtd,bgnTolak,bgnUbahKel,bgnUbahPorsi,bgnSimpanSetting,
      stubPdf(j,P){_bItems=async()=>({items:[{}],pages:1});_bJenis=()=>j;_bParse=()=>P;_bPosNama=()=>null;}};`);
  const app=buat(...Object.values(g));
  app._bg.cfg=JSON.parse(JSON.stringify(FX.CFG));
  app._bg.mode=peran==='dapur'?'dapur':'tim';
  app._bg.tgl=FX.TGL;
  app.toast=toast;app.log=log;
  return app;
};
module.exports.rules=function(){
  const a=module.exports(null);
  return a._bRules([FX.ORANG.dapur.email],[FX.ORANG.pemilik.email,FX.ORANG.tim.email],FX.ORANG.pemilik.uid);
};
