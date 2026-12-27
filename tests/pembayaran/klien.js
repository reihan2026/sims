// Satu "tab browser": memuat file js/ asli ke context vm sendiri dengan DOM
// tiruan minimal. Beberapa klien berbagi satu db tiruan = beberapa pengguna.
const fs=require('fs'),path=require('path'),vm=require('vm');
const TIRUAN=require('./tiruan-db.js');
const JS=path.join(__dirname,'../../js');
const BERKAS=['gabung','data','utils','master','po','invoice-vendor','invoice-dapur','cashflow','misc','cadangan','restore','kopra'];

function elemen(){
  const kelas=new Set();
  return{value:'',innerHTML:'',textContent:'',style:{},dataset:{},disabled:false,checked:false,
    classList:{add:k=>kelas.add(k),remove:k=>kelas.delete(k),contains:k=>kelas.has(k),toggle(k,on){(on===undefined?!kelas.has(k):on)?kelas.add(k):kelas.delete(k);}},
    addEventListener(){},appendChild(){},prepend(){},remove(){},querySelector:()=>null,querySelectorAll:()=>[],closest:()=>null};
}

module.exports=async function klien(db,nama,simpanan){
  const el={},toast=[],ls=simpanan||new Map();
  const document={getElementById:id=>el[id]||(el[id]=elemen()),querySelector:()=>null,querySelectorAll:()=>[],
    createElement:elemen,addEventListener(){},body:elemen()};
  // unref: timer latar aplikasi (retry, tawaran Kopra) tidak menahan proses tes
  const waktu=(f,ms)=>{const t=setTimeout(f,ms);if(ms>200)t.unref();return t;};
  const g={document,db,TextEncoder,setTimeout:waktu,clearTimeout,addEventListener(){},confirm:()=>true,prompt:()=>null,alert(){},
    console:{log(){},warn(){},error(){}},
    localStorage:{getItem:k=>ls.has(k)?ls.get(k):null,setItem:(k,v)=>ls.set(k,String(v)),removeItem:k=>ls.delete(k)},
    firebase:{firestore:{FieldValue:TIRUAN.FieldValue}},
    history:{state:null,pushState(){},replaceState(){}},location:{href:'http://uji.test/'}};
  g.window=g;
  const ctx=vm.createContext(g);
  const js=s=>vm.runInContext(s,ctx);
  js(`let _currentUser={uid:'uid-${nama}',email:'${nama}@example.test'};function getArsipRingkas(){return{};}function getArsipIdx(){return[];}`);
  BERKAS.forEach(b=>vm.runInContext(fs.readFileSync(path.join(JS,b+'.js'),'utf8'),ctx,{filename:b+'.js'}));
  // 'po-baru': segarkanHalamanAktif tidak merender halaman yang DOM-nya tidak ada
  js(`_currentPage='po-baru';_reRenderActivePage=function(){};`);
  g.showToast=(m,err)=>toast.push({m,err:!!err});
  await js('loadAllData()');
  return{js,el,toast,ls,
    bukaBayar(id,isi){
      js(`openBayarInvV('${id}')`);
      Object.entries(Object.assign({'bayar-invv-rek':'R1','bayar-invv-tgl':'2026-12-10'},isi)).forEach(([k,v])=>{document.getElementById(k).value=v;});
    },
    bayar(){return js('saveBayarInvV()');},
    cache:k=>JSON.parse(JSON.stringify(js('_cache.'+k)))};
};
module.exports.tunggu=ms=>new Promise(r=>setTimeout(r,ms||20));
