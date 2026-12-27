// Membuat pratinjau UI: index.html asli + Firestore tiruan + data sintetis.
//   node tests/pembayaran/buat-pratinjau.js [folder-tujuan]
// lalu buka file yang dicetak. Parameter URL:
//   ?gagal=sesudah  commit masuk tapi jawaban hilang (sekali)
//   ?gagal=sebelum  putus sebelum commit (sekali)
//   ?bayar=V1       langsung membuka form bayar invoice itu
//   ?auto=1         jalankan alur pembayaran lewat tombol, tulis LULUS/GAGAL
//   &henti=N        dengan auto=1: berhenti setelah langkah N (tangkapan layar)
// Tidak pernah terhubung ke Firebase produksi: script SDK Firebase dibuang, dan
// CSP connect-src 'none' memblokir fetch/XHR/WebSocket dari halaman ini.
const fs=require('fs'),path=require('path'),os=require('os'),{pathToFileURL}=require('url');
const akar=path.join(__dirname,'../..');
const tujuan=process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'sims-pratinjau-'));
const baca=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const palsu=`<script>${baca('tiruan-db.js')}</script><script>${baca('fixture.js')}</script><script>${baca('pratinjau-auto.js')}</script><script>
(function(){
  const q=new URLSearchParams(location.search);
  const db=TIRUAN.buat({'sims/data':FIXTURE_BAYAR.data()});db.jeda=400;
  window.TIRUAN_DB=db;
  // Data tiruan kembali ke awal tiap muat, jadi percobaan bayar lama ikut dibuang
  localStorage.removeItem('sims_bayar_tunda');
  const fs=()=>db;fs.FieldValue=TIRUAN.FieldValue;
  const auth={onAuthStateChanged(f){window.addEventListener('load',()=>f({uid:'uid-uji',email:'uji@example.test'}));},signOut:async()=>{}};
  window.firebase={initializeApp(){},auth:()=>auth,firestore:fs};
  window.addEventListener('load',()=>setTimeout(()=>{
    nav('inv-vendor');
    if(q.get('auto')==='1'){pratinjauAuto(db,q);return;}
    if(q.get('bayar')){openBayarInvV(q.get('bayar'));document.getElementById('bayar-invv-rek').value='R1';}
    if(q.get('gagal')){db.gagal=q.get('gagal');db.sisa=1;}
  },2500));
})();
</script>`;
let html=fs.readFileSync(path.join(akar,'index.html'),'utf8');
html=html.replace(/<script src="https:\/\/www\.gstatic\.com\/firebasejs\/[^"]+"><\/script>\s*/g,'');
if(/gstatic\.com\/firebasejs/.test(html))throw new Error('SDK Firebase masih ada di halaman — pratinjau dibatalkan');
html=html.replace('<head>',()=>'<head><meta http-equiv="Content-Security-Policy" content="connect-src \'none\'"><base href="'+pathToFileURL(akar+path.sep).href+'">');
html=html.replace('<script src="js/firebase.js',()=>palsu+'\n<script src="js/firebase.js');
const hasil=path.join(tujuan,'pratinjau-pembayaran.html');
fs.writeFileSync(hasil,html);
console.log('Manual  : '+pathToFileURL(hasil).href+'?bayar=V1&gagal=sesudah');
console.log('Otomatis: '+pathToFileURL(hasil).href+'?auto=1');
