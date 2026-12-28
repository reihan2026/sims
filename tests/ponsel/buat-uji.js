// Membuat halaman uji navigasi ponsel: index.html, css/style.css, dan js/ yang asli
// + Firebase tiruan di memori + data sintetis.
//   node tests/ponsel/buat-uji.js [folder-tujuan]
// Lihat tests/README.md. Tidak pernah terhubung ke Firebase produksi: semua script
// eksternal dibuang, dan CSP connect-src 'none' memblokir fetch/XHR/WebSocket.
const fs=require('fs'),path=require('path'),os=require('os'),{pathToFileURL}=require('url');
const akar=path.join(__dirname,'../..');
const tujuan=process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'sims-ponsel-'));
const baca=f=>fs.readFileSync(path.join(akar,f),'utf8');
fs.mkdirSync(tujuan,{recursive:true});
// HTTP preview tidak dapat memuat script dari file://; salin script aplikasi ke
// folder preview agar browser menjalankan kode yang sama dari origin lokal.
fs.cpSync(path.join(akar,'js'),path.join(tujuan,'js'),{recursive:true});

let html=baca('index.html');
html=html.replace(/<script src="https?:\/\/[^"]+"><\/script>\s*/g,'');
if(/<script[^>]+src="(https?:)?\/\//.test(html))throw new Error('Masih ada script eksternal di halaman — dibatalkan');
// CSS disisipkan tanpa @import Google Fonts supaya tidak ada permintaan ke luar
const css=baca('css/style.css').replace(/^@import[^\n]*\n/,'');
const tautan=/<link rel="stylesheet" href="css\/style\.css[^"]*">/;
if(!tautan.test(html))throw new Error('Tautan css/style.css tidak ditemukan');
html=html.replace(tautan,()=>'<style>'+css+'</style>');
// charset ditulis lebih dulu: browser hanya mencarinya di 1024 byte pertama
html=html.replace('<head>',()=>'<head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="connect-src \'none\'; font-src \'none\'">'
  +'<script>'+baca('tests/pembayaran/tiruan-db.js')+'</script><script>'+baca('tests/ponsel/uji.js')+'</script>');
fs.writeFileSync(path.join(tujuan,'sims.html'),html);

// Halaman ringkasan: tiap layar di iframe sendiri, jadi media query berlaku sungguhan.
// Berurutan, karena semua iframe berbagi satu riwayat back/forward.
const ringkasan=`<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>BERJALAN</title>
<style>body{font:14px sans-serif;padding:16px}td,th{border:1px solid #ccc;padding:5px 8px;text-align:left;vertical-align:top}table{border-collapse:collapse;margin:12px 0}iframe{border:1px solid #999;display:block;margin-top:4px}figure{margin:16px 0}</style></head><body>
<h2 id="judul">BERJALAN</h2><table><thead><tr><th>Layar</th><th>Akun</th><th>Hasil</th></tr></thead><tbody id="tabel"></tbody></table><div id="layar"></div>
<script>
const LAYAR=[['Desktop',1280,800],['Laptop',1024,768],['Desktop ringkas',768,768],['Ponsel',390,844],['Ponsel kecil',320,700]];
const uji=LAYAR.flatMap(l=>['tim','dapur'].map(akun=>[...l,akun]));
const el=id=>document.getElementById(id);
function jalankan([nama,w,h,akun]){
  return new Promise(selesai=>{
    const f=document.createElement('figure'),i=document.createElement('iframe');
    f.textContent=nama+' '+w+'×'+h+' · '+akun;i.width=w;i.height=h;i.src='sims.html?uji=1&akun='+akun;
    const batas=setTimeout(()=>akhir({lulus:0,gagal:['tidak selesai dalam 60 detik']}),60000);
    function akhir(d){clearTimeout(batas);removeEventListener('message',terima);selesai(d);}
    function terima(e){if(e.source===i.contentWindow&&e.data&&e.data.ponsel)akhir(e.data);}
    addEventListener('message',terima);f.appendChild(i);el('layar').appendChild(f);
    // Iframe yang jauh di bawah viewport dapat menunda transisi/fokus di Chrome headless.
    f.scrollIntoView({block:'start'});
  });
}
(async()=>{
  let lulus=0,total=0;
  for(const u of uji){
    const d=await jalankan(u);lulus+=d.lulus;total+=d.lulus+d.gagal.length;
    const tr=el('tabel').insertRow();
    [u[0]+' '+u[1]+'×'+u[2],u[3],d.gagal.length?'GAGAL — '+d.gagal.join('; '):'lulus ('+d.lulus+')'].forEach(t=>{tr.insertCell().textContent=t;});
    tr.style.color=d.gagal.length?'#a00':'#060';
  }
  document.title=(lulus===total?'LULUS ':'GAGAL ')+lulus+'/'+total;
  el('judul').textContent=document.title+' — '+new Date().toLocaleString('id-ID')+' — '+navigator.userAgent;
})();
</script></body></html>`;
fs.writeFileSync(path.join(tujuan,'ringkasan.html'),ringkasan);
const url=f=>pathToFileURL(path.join(tujuan,f)).href;
console.log('Semua layar : '+url('ringkasan.html'));
console.log('Manual      : '+url('sims.html')+'  (akun dapur: ?akun=dapur)');
