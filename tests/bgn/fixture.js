// Data sintetis — dipakai app.test.js, rules.test.js, dan preview.html.
(function(root){
  const JENIS=['spm_bb','spm_ops','kuitansi','lpdh'];
  const TGL='2030-01-15',TGL8='20300115';
  const ORANG={
    pemilik:{uid:'uid-pemilik',email:'pemilik@example.test'},
    tim:{uid:'uid-tim',email:'tim@example.test'},
    dapur:{uid:'uid-dapur',email:'dapur@example.test'},
    luar:{uid:'uid-luar',email:'luar@example.test'}
  };
  const CFG={owner_uid:ORANG.pemilik.uid,owner_email:ORANG.pemilik.email,dapur_emails:[ORANG.dapur.email],
    tim_emails:[ORANG.pemilik.email,ORANG.tim.email],settings:{nama_ttd:'Penanda Sintetis',tarif_insentif:2000}};
  const BARIS={
    bb:{ref:'T1',nama:'Vendor Sintetis',bank:'Mandiri',rek:'1110001',nominal:1000000,ket:'',kategori:'',obu:false,kel:'bb'},
    ops:{ref:'T2',nama:'Jasa Sintetis',bank:'Mandiri',rek:'1110002',nominal:200000,ket:'',kategori:'',obu:false,kel:'ops'},
    ins:{ref:'T3',nama:'Yayasan Sintetis',bank:'Mandiri',rek:'1110003',nominal:400000,ket:'',kategori:'',obu:false,kel:'ins'}
  };
  function acuan(){return{rows:[BARIS.bb,BARIS.ops,BARIS.ins].map(r=>Object.assign({},r)),batches:[{id:'b1',file:'sintetis.txt',status:'Terverifikasi'}],biaya_obu:0,belum_verif:false};}
  function parsed(j){
    const spm=r=>({nomor:'001/SPM',tgl:TGL,rows:[{no:'1',tanggal:'15/01/2030',tglIso:TGL,uraian:'Uraian sintetis',bank:r.bank,rek:r.rek,nama:r.nama,jumlah:r.nominal}],total:r.nominal});
    if(j==='spm_bb')return spm(BARIS.bb);
    if(j==='spm_ops')return spm(BARIS.ops);
    if(j==='kuitansi')return{nomor:'1/KUI',jumlah:400000,terbilang:'Empat ratus ribu rupiah',pm:200,tgl:TGL,tgl_untuk:TGL,va:''};
    return{tgl:TGL,pm:200,bb:1000000,ops:200000,ins_hitung:400000,ins_bayar:400000,saldo:5000000,topup:1600000,periksa:'Lengkap',id_sppg:'SINTETIS'};
  }
  function meta(j,versi,by){
    const sha=String(versi).repeat(64).slice(0,64);
    return{key:TGL8+'_'+j+'_v'+versi+'_'+sha.slice(0,12),n:1,nama:j+'.pdf',size:10,sha,versi,by:by||ORANG.dapur.email,at:'2030-01-15T01:0'+versi+':00.000Z',parsed:parsed(j),pos:null,halaman:1};
  }
  function hari(opt){
    opt=opt||{};
    const docs={};JENIS.forEach(j=>{docs[j]=meta(j,1);});
    if(opt.selisih)docs.spm_bb.parsed.total+=1;
    return{tgl:TGL,docs,acuan:acuan(),histori:JENIS.map(j=>({t:docs[j].at,by:docs[j].by,a:'upload',j,v:1,f:docs[j].nama}))};
  }
  function setujui(d,selisih){
    const at='2030-01-15T05:00:00.000Z',by=ORANG.pemilik.email,signed={},versi={};
    JENIS.forEach(j=>{versi[j]=d.docs[j].versi;signed[j]={key:TGL8+'_'+j+'_v'+versi[j]+'_ttd',n:1,sha:'0'};});
    const approved={by,at,versi},hist={t:at,by,a:selisih?'setuju_selisih':'setuju'};
    if(selisih){approved.selisih=selisih;hist.c=selisih.alasan;}
    return Object.assign({},d,{signed,approved,tolak:null,status:'Disetujui',nx:selisih?selisih.n:0,histori:d.histori.concat([hist])});
  }
  const api={JENIS,TGL,TGL8,ORANG,CFG,acuan,parsed,meta,hari,setujui};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.FX=api;
})(typeof window!=='undefined'?window:globalThis);
