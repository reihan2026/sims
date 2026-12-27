// Jalankan: node --test tests/restore.test.js
// Memuat js/utils.js, gabung.js, data.js, misc.js, restore.js yang asli (uji cetak: juga
// master.js dan vendor.js) ke konteks terisolasi
// dengan Firestore tiruan. Tidak ada jaringan, tidak ada data produksi.
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const akar=path.join(__dirname,'..');
const tidur=ms=>new Promise(r=>setTimeout(r,ms));

async function siapkan(awal,penyimpanan){
  const el={};
  const buatEl=()=>({style:{},textContent:'',innerHTML:'',scrollTop:0,disabled:false,
    classList:{_s:new Set(),add(c){this._s.add(c);},remove(c){this._s.delete(c);},toggle(){},contains(c){return this._s.has(c);}}});
  const simpan=penyimpanan||new Map();
  const ctx=vm.createContext({
    console:{log(){},warn(){},error(){}},setTimeout,clearTimeout,TextEncoder,
    window:{addEventListener(){}},
    localStorage:{getItem:k=>simpan.has(k)?simpan.get(k):null,setItem:(k,v)=>simpan.set(k,String(v)),removeItem:k=>simpan.delete(k)},
    document:{addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],body:buatEl(),
      getElementById:id=>/^(restore-|modal-restore$|toast$)/.test(id)?(el[id]=el[id]||buatEl()):null}
  });
  const muat=f=>vm.runInContext(fs.readFileSync(path.join(akar,f),'utf8'),ctx,{filename:f});
  const js=s=>vm.runInContext(s,ctx);
  muat('tests/firestore-palsu.js');
  ctx.__awal=awal===undefined?null:JSON.stringify(awal);
  js(`var palsu=buatFirestorePalsu(__awal===null?serverSintetis():JSON.parse(__awal));
    var db=palsu.db,firebase=palsu.firebase;
    let _currentUser={uid:'uji',email:'penguji@example.test'};`);
  ['js/utils.js','js/gabung.js','js/data.js','js/misc.js','js/cadangan.js','js/restore.js'].forEach(muat);
  js(`var muatUlang=0;_rsMuatUlang=()=>{muatUlang++;palsu.jurnal.push({op:'reload'});};_rsBatasWaktu=80;_rsJedaMuat=5;`);
  await js('loadAllData()');
  const ambil=s=>{const x=js('JSON.stringify('+s+')');return x===undefined?undefined:JSON.parse(x);};
  return{js,muat,ambil,el,simpan,palsu:ctx.palsu,
    dok:id=>ambil(`palsu.dok.get(${JSON.stringify(id)})`),
    buka:x=>{ctx.__teks=typeof x==='string'?x:JSON.stringify(x);js(`_rsBuka(__teks,'uji.json')`);},
    jalan:()=>js('jalankanRestore()'),
    tulis:()=>ambil('palsu.jurnal').filter(j=>j.op==='set'),
    body:()=>el['restore-body'].innerHTML,
    backup:()=>ambil('backupSintetis()'),lama:()=>ambil('backupLamaSintetis()')};
}
const urut=x=>Array.isArray(x)?x.map(urut):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,urut(x[k])])):x;
const sama=(a,b)=>assert.deepEqual(urut(a),urut(b));
const logRestore=u=>u.dok('data').log.filter(l=>l.action==='restore_backup');

test('JSON rusak ditolak tanpa penulisan',async()=>{
  const u=await siapkan();const awal=u.dok('data');
  u.buka('{"po":[');
  assert.match(u.body(),/JSON rusak/);
  assert.equal(u.el['restore-jalan'].style.display,'none');
  await u.jalan();
  assert.equal(u.tulis().length,0);sama(u.dok('data'),awal);
  assert.equal(u.js('muatUlang'),0);
});

test('tipe, versi, dan relasi salah ditolak sebelum mutasi',async t=>{
  const kasus=[
    ['bukan objek',()=>[],/bukan objek/],
    ['invv hilang',b=>{delete b.invv;return b;},/Bidang wajib/],
    ['po bukan daftar',b=>{b.po={};return b;},/harus berupa daftar/],
    ['bidang null',b=>{b.invd=null;return b;},/harus berupa daftar/],
    ['versi lebih baru',b=>{b.ver='10';return b;},/lebih baru/],
    ['versi 9 tanpa manifest',b=>{b.ver='9';return b;},/Manifest backup tidak ada/],
    ['versi bukan angka',b=>{b.ver='x';return b;},/versi backup tidak valid/],
    ['tanggal rusak',b=>{b.exported='kemarin';return b;},/Tanggal backup tidak valid/],
    ['id ganda',b=>{b.po.push(b.po[0]);return b;},/id ganda/],
    ['total bukan angka',b=>{b.invv[0].total='1000';return b;},/total bukan angka/],
    ['invV tanpa PO tujuan',b=>{b.invv[0].po_id='HILANG';return b;},/merujuk PO/],
    ['invD tanpa PO tujuan',b=>{b.invd[0].po_id='HILANG';return b;},/merujuk PO/],
    ['konsumsi tidak utuh',b=>{b.akons['2026-01'].rows.pop();return b;},/tidak utuh/],
    ['kunci log berbahaya',b=>{b.log_lama={idx:[{id:'x'}]};return b;},/Log lama/],
    ['array bersarang',b=>{b.po[0].items[0].x=[[1]];return b;},/tidak didukung/],
    ['PO tanpa items',b=>{delete b.po[0].items;return b;},/&quot;items&quot;|"items"/],
    ['PO vendor tanpa items',b=>{b.pov=[{id:'PV1',no:'POV-1',po_id:'P1'}];return b;},/&quot;items&quot;|"items"/],
    ['master dapur null',b=>{b.master.dapur=[null];return b;},/dapur baris 1 bukan objek/],
    ['master dapur angka',b=>{b.master.dapur.push(7);return b;},/dapur baris 2 bukan objek/],
    ['master dapur tanpa nama',b=>{b.master.dapur=[{kode:'K1'}];return b;},/dapur baris 1: .*nama/],
    ['master dapur kode objek',b=>{b.master.dapur=[{nama:'A',kode:{}}];return b;},/dapur baris 1: .*kode/],
    ['master vendor null',b=>{b.master.vendor=[null];return b;},/vendor baris 1 bukan objek/],
    ['master vendor string',b=>{b.master.vendor=['Vendor'];return b;},/vendor baris 1 bukan objek/],
    ['master vendor nama angka',b=>{b.master.vendor=[{nama:5}];return b;},/vendor baris 1: .*nama/],
    ['master kategori berisi null',b=>{b.master.kategori=['Sayur',null];return b;},/kategori/],
    ['master dapur kode angka',b=>{b.master.dapur=[{nama:'A',kode:7}];return b;},/dapur baris 1: .*kode/],
    ['nomor invV angka',b=>{b.invv[0].no=123;return b;},/Invoice vendor 123: no harus berupa teks/],
    ['nama item PO objek',b=>{b.po[0].items[0].nama={};return b;},/PO-UJI-1, items 1: nama harus berupa teks/],
    ['nama item PO hilang',b=>{delete b.po[0].items[0].nama;return b;},/items 1: nama tidak ada/],
    ['nomor PO angka',b=>{b.po[0].no=5;return b;},/PO aktif 5: no harus/],
    ['tanggal PO hilang',b=>{delete b.po[0].date;return b;},/date tidak ada/],
    ['dapur PO null',b=>{b.po[0].dapur=null;return b;},/dapur tidak ada/],
    ['deadline item angka',b=>{b.po[0].items[0].deadline=46000;return b;},/deadline harus/],
    ['qty item objek',b=>{b.po[0].items[0].qty={};return b;},/qty bukan angka/],
    ['retur item bukan objek',b=>{b.po[0].items[0].retur='x';return b;},/harus berupa objek/],
    ['revisi PO tanpa changes',b=>{b.po[0].revisions=[{tgl:'2026-01-21'}];return b;},/changes/],
    ['vendor invV hilang',b=>{delete b.invv[0].vendor;return b;},/vendor tidak ada/],
    ['nama item invV angka',b=>{b.invv[0].items[0].nama=1;return b;},/items 1: nama harus/],
    ['tanggal pembayaran hilang',b=>{delete b.invv[0].payments[0].tgl;return b;},/payments 1: tgl tidak ada/],
    ['jumlah pembayaran teks',b=>{b.invv[0].payments[0].jumlah='1000';return b;},/jumlah bukan angka/],
    ['ongkir teks',b=>{b.invv[0].ongkir='5';return b;},/ongkir bukan angka/],
    ['nomor invD objek',b=>{b.invd[0].no={};return b;},/Invoice dapur D1: no harus/],
    ['tanggal invV hilang',b=>{delete b.invv[0].tgl;return b;},/Invoice vendor INV-V-001: tgl tidak ada/],
    ['tanggal invD hilang',b=>{delete b.invd[0].tgl;return b;},/Invoice dapur INV-D-001: tgl tidak ada/],
    ['tanggal invD angka',b=>{b.invd[0].tgl=1;return b;},/tgl harus/],
    ['invD markup tanpa items',b=>{delete b.invd[0].items;return b;},/items/],
    ['pengembalian rekening tanpa jumlah',b=>{b.rek[0].pengembalian=[{}];return b;},/jumlah tidak ada/],
    ['nama periode objek',b=>{b.periode[0].nama={};return b;},/Periode laporan T1: nama harus/],
    ['jam log hilang',b=>{delete b.log[0].time;return b;},/time tidak ada/],
    ['jam log lama angka',b=>{b.log_lama['2025-12'][0].time=8;return b;},/Log lama 2025-12 baris 1: time harus/],
    ['profil pengguna null',b=>{b.users={u1:null};return b;},/Profil pengguna u1/],
    ['nama profil angka',b=>{b.users={u1:{nama:1}};return b;},/Profil pengguna u1: nama harus/],
    ['periode indeks arsip angka',b=>{b.arsip_idx[0].periode=202601;return b;},/periode harus/],
    ['pembayaran arsip null',b=>{b.arsip_ringkas['2026-01'].bayar={'2026-01':null};return b;},/bayar/],
    ['nama konsumsi hilang',b=>{delete b.akons['2026-01'].rows[0].nama;return b;},/rows 1: nama tidak ada/]
  ];
  for(const [nama,ubah,pola] of kasus)await t.test(nama,async()=>{
    const u=await siapkan(),awal=u.ambil('Object.fromEntries(palsu.dok)');u.buka(ubah(u.backup()));
    assert.match(u.body(),pola);
    assert.equal(u.el['restore-jalan'].style.display,'none');
    await u.jalan();
    assert.equal(u.tulis().length,0);
    sama(u.ambil('Object.fromEntries(palsu.dok)'),awal);
  });
});

test('master format lama (dapur string, field opsional kosong) tetap diterima',async()=>{
  const u=await siapkan(),b=u.lama();
  b.master={dapur:['Dapur Lama',{nama:'Dapur Contoh',kode:'K1',alamat:null}],vendor:[{nama:'Vendor Contoh'}]};
  u.buka(b);await u.jalan();
  assert.equal(u.js('_rsJob.sukses'),true);
  sama(u.dok('data').master,b.master);
});

// Kalau fixture ditolak validasi, semua skenario di bawah tidak menguji apa pun
test('fixture dasar lolos validasi dan bisa dijalankan',async()=>{
  for(const jenis of ['backup','lama']){
    const u=await siapkan();u.buka(u[jenis]());
    assert.deepEqual(u.ambil('_rsJob.hasil.galat'),[],jenis);
    assert.equal(u.el['restore-jalan'].style.display,'',jenis);
  }
});

// Setiap bidang di RESTORE_ATURAN, di kedalaman mana pun, harus menolak {} / teks
test('setiap bidang yang diatur menolak tipe yang salah',async()=>{
  const u=await siapkan();
  const sisa=u.ambil(`(()=>{
    const lolos=[];let n=0;
    const susuri=(aturan,bungkus,jalur)=>Object.entries(aturan).forEach(([k,a])=>{
      const salah=typeof a==='string'?{}:'salah',galat=[];n++;
      _rsBentuk(bungkus({[k]:salah}),akar,'uji',galat);
      if(!galat.some(g=>g.includes(k)&&!g.includes('tidak ada')))lolos.push(jalur+k);
      if(a.daftar)susuri(a.daftar,x=>bungkus({[k]:[x]}),jalur+k+'.');
      if(a.peta)susuri(a.peta,x=>bungkus({[k]:{x}}),jalur+k+'.');
      if(a.objek)susuri(a.objek,x=>bungkus({[k]:x}),jalur+k+'.');
    });
    let akar;
    Object.entries(RESTORE_ATURAN).forEach(([k,a])=>{akar=a;susuri(a,x=>x,k+'.');});
    return{lolos,n};
  })()`);
  assert.ok(sisa.n>100);assert.deepEqual(sisa.lolos,[]);
});

test('format baris lama tetap diterima dan bisa dimuat ulang',async()=>{
  const u=await siapkan(),b=u.lama();
  Object.assign(b.po[0].items[0],{qty:'2',harga_vendor:'',vendor:null,retur:null,batal:false});
  delete b.po[0].items[0].id;                       // sebelum kode permanen
  delete b.invv[0].returs;delete b.invv[0].cashbacks;b.invv[0].payments[0].catatan=null;
  b.invd.push({id:'D2',no:'INV-D-002',po_id:'P1',dapur:'',tgl:'',type:'passthrough',pt_inv_id:'V1',total:1000}); // tanpa items
  u.buka(b);
  assert.deepEqual(u.ambil('_rsJob.hasil.galat'),[]);
  await u.jalan();assert.equal(u.js('_rsJob.sukses'),true);
  const v=await siapkan(u.ambil('Object.fromEntries(palsu.dok)'));
  assert.equal(v.js('_dataLoaded'),true);assert.equal(v.js('_cache.ctr_invv'),1);assert.equal(v.js('_cache.ctr_invd'),2);
  assert.ok(v.js('_cache.po[0].items[0].id'));
});

// Restore → muat ulang dari isi server tiruan → printInvDFormal asli (js/vendor.js)
test('invoice dapur tetap bisa dicetak setelah restore alamat/telepon berupa angka',async t=>{
  const kasus=[
    ['angka',90117,81234567,90228,['90117','81234567','90228']],
    ['teks',"Jl. Uji\nBlok A",'0812-UJI',"Jl. Dapur\nBlok B",['Jl. Uji<br>Blok A','0812-UJI','Jl. Dapur<br>Blok B']],
    ['kosong',null,undefined,null,[]]
  ];
  for(const [nama,alamat,telp,alamatDapur,harap] of kasus)
    for(const kop_layout of ['kiri','tengah','banner'])
      for(const logo of [false,true])await t.test(`${nama}, ${kop_layout}, ${logo?'dengan':'tanpa'} logo`,async()=>{
        const u=await siapkan(),b=u.backup();
        b.vendor_saya=[{id:'M1',nama:'PT Contoh',alamat,telp,kop_layout,rekening:[{bank:'Bank Uji',no:123,atas:'PT Contoh'}]}];
        b.master.dapur=[{nama:'Dapur Contoh',alamat:alamatDapur}];
        b.invd[0].vendor_saya_id='M1';
        u.buka(b);
        assert.deepEqual(u.ambil('_rsJob.hasil.galat'),[]);
        await u.jalan();assert.equal(u.js('_rsJob.sukses'),true);

        const v=await siapkan(u.ambil('Object.fromEntries(palsu.dok)'));
        // js/master.js memasang onchange ke elemen form saat dimuat
        v.js(`var _cariEl=document.getElementById;document.getElementById=id=>_cariEl(id)||{style:{}};`);
        v.muat('js/master.js');v.muat('js/vendor.js');
        v.js(`document.getElementById=_cariEl;
          var location={href:'http://uji.test/'},cetakan='',jendelaDitutup=0;
          window.open=()=>({closed:false,close(){jendelaDitutup++;},document:{open(){cetakan='';},write(s){cetakan+=s;},close(){}}});
          _resizeImageForPrint=async x=>x;
          ${logo?`_cache.file_kop_M1='data:image/png;base64,UJI';`:''}`);
        await v.js(`printInvDFormal('D1',false)`);
        assert.equal(v.js('jendelaDitutup'),0,'jendela cetak ditutup = gagal menyiapkan invoice');
        const pdf=await v.js(`printInvDFormal('D1',false,true)`);
        for(const h of [v.js('cetakan'),pdf.body]){
          assert.match(h,/INV-D-001/);assert.match(h,/PT Contoh/);
          assert.equal(h.includes('class="kop-img"'),logo);
          harap.forEach(x=>assert.ok(h.includes(x),x));
        }
      });
});

test('ringkasan memuat tanggal, jumlah, cakupan, dan aman dari HTML',async()=>{
  const u=await siapkan();const b=u.backup();b.invd[0].no='<img src=x>';b.invd[0].po_id='';
  u.buka(b);
  const h=u.body();
  assert.match(h,/2026/);assert.match(h,/PO aktif<\/td><td class="num">2<\/td><td class="num">1</);
  assert.match(h,/3 entri · 2 bulan/);assert.match(h,/Tidak termasuk dalam backup/);
  assert.ok(!h.includes('<img'));assert.ok(h.includes('&lt;img'));
  assert.equal(u.tulis().length,0);
});

test('sukses: tambahan dulu, utama, verifikasi server, baru reload',async()=>{
  const u=await siapkan();const b=u.backup();
  u.buka(b);await u.jalan();
  assert.equal(u.js('muatUlang'),0,'reload menunggu setelah pesan sukses');
  await tidur(30);
  assert.equal(u.js('muatUlang'),1);
  const d=u.dok('data');
  ['po','invv','invd','master','arsip_ringkas','ctr_invv','periode'].forEach(k=>sama(d[k],b[k]));
  assert.equal(logRestore(u).length,1);sama(d.log.slice(1),b.log);
  sama(u.dok('akons_2026-01').rows,b.akons['2026-01'].rows);
  assert.deepEqual(u.dok('log_2026-01').entries.map(l=>l.id),['LA1','LA2']);
  assert.deepEqual(u.dok('log_idx').bulan.sort(),['2025-12','2026-01']);
  const j=u.ambil('palsu.jurnal'),iUtama=j.findIndex(x=>x.op==='set'&&x.id==='data');
  assert.ok(j.slice(iUtama+1).every(x=>x.op!=='set'),'data utama ditulis terakhir');
  const iCek=j.findIndex((x,i)=>i>iUtama&&x.op==='get'&&x.id==='data'&&x.sumber==='server');
  assert.ok(iCek>iUtama&&j.findIndex(x=>x.op==='reload')>iCek);
});

test('backup lama tanpa versi: bidang yang tidak ada dipertahankan',async()=>{
  const u=await siapkan();const awal=u.dok('data');
  u.buka(u.lama());
  assert.match(u.body(),/tanpa nomor versi/);assert.match(u.body(),/data sekarang dipertahankan/);
  await u.jalan();
  const d=u.dok('data');
  sama(d.po,u.lama().po);sama(d.arsip_ringkas,awal.arsip_ringkas);
  assert.equal(logRestore(u).length,1);assert.equal(d.log[1].id,'S1');
  assert.equal(u.js('_rsJob.sukses'),true);
});

test('backup lama yang PO-nya sudah diarsipkan memberi peringatan hitung ganda',async()=>{
  const u=await siapkan();const b=u.lama();b.po.push({id:'PX',no:'PO-UJI-X',date:'2026-01-02',dapur:'Dapur Contoh',items:[]});
  u.buka(b);assert.match(u.body(),/dua kali/);
});

test('dokumen tambahan gagal: data utama utuh, dilaporkan, retry tanpa duplikasi',async()=>{
  const u=await siapkan();const awal=u.dok('data');
  u.palsu.saatSet=id=>id==='log_2025-12'?'tolak':undefined;
  u.buka(u.backup());await u.jalan();
  sama(u.dok('data'),awal);
  assert.match(u.body(),/data utama di server tidak diubah/);assert.match(u.body(),/Log lama 2026-01/);
  assert.equal(u.el['restore-jalan'].textContent,'Coba lagi');
  // Laporan yang masih memakai data utama lama tetap menemukan barisnya
  const ak=u.dok('akons_2026-01');assert.equal(ak.prev.ver,'kv-server');assert.equal(ak.prev.rows[0].nama,'Baris server');
  await tidur(20);assert.equal(u.js('muatUlang'),0);assert.equal(u.js('_restoreLock'),'');
  u.palsu.saatSet=null;await u.jalan();await tidur(20);
  assert.equal(u.js('muatUlang'),1);
  assert.deepEqual(u.dok('log_2026-01').entries.map(l=>l.id),['LA1','LA2']);
  assert.equal(logRestore(u).length,1);
});

test('indeks log ditolak: log yang sudah tersimpan tetap dilaporkan',async()=>{
  const u=await siapkan();const awal=u.dok('data');
  u.palsu.saatSet=id=>id==='log_idx'?'tolak':undefined;
  u.buka(u.backup());await u.jalan();
  sama(u.dok('data'),awal);
  assert.equal(u.dok('log_2025-12').entries.length,1);
  assert.match(u.body(),/\(log_2025-12\) — tertulis dan terverifikasi/);
  assert.match(u.body(),/2025-12 \(log_idx\) — penulisan ditolak server/);
  u.palsu.saatSet=null;await u.jalan();await tidur(20);
  assert.equal(u.js('muatUlang'),1);assert.equal(logRestore(u).length,1);
  assert.equal(u.dok('log_2025-12').entries.length,1);
  assert.deepEqual(u.dok('log_idx').bulan.sort(),['2025-12','2026-01']);
});

test('verifikasi ditolak setelah tertulis: dilaporkan belum terverifikasi, tetap tercatat saat retry gagal',async()=>{
  const kasus=[
    ['akons_2026-01',d=>d&&d.ver==='kv-backup'],
    ['log_2025-12',d=>!!d],
    ['log_idx',d=>d&&d.bulan.includes('2025-12')]
  ];
  for(const [target,sudah] of kasus){
    const u=await siapkan();const awal=u.dok('data');
    u.palsu.saatGet=(id,isi)=>id===target&&sudah(isi)?'tolak':undefined;
    u.buka(u.backup());await u.jalan();
    assert.ok(sudah(u.dok(target)),target+' memang sudah berubah di server');
    assert.ok(u.body().includes('('+target+') — tertulis tetapi belum terverifikasi'),target);
    sama(u.dok('data'),awal);
    // Percobaan kedua melewati dokumen itu (sudah sesuai) lalu gagal di data utama
    u.palsu.saatGet=null;u.palsu.saatSet=id=>id==='data'?'tolak':undefined;await u.jalan();
    assert.ok(u.body().includes('('+target+') — tertulis dan terverifikasi'),target);
    u.palsu.saatSet=null;await u.jalan();await tidur(20);
    assert.equal(u.js('muatUlang'),1);assert.equal(logRestore(u).length,1);
    assert.equal(u.tulis().filter(j=>j.id===target).length,1,target+' tidak ditulis ulang');
  }
});

test('dokumen tambahan tanpa konfirmasi dilaporkan mungkin sudah tertulis',async()=>{
  const u=await siapkan();
  u.palsu.saatSet=id=>id==='akons_2026-01'?'gantung':undefined;
  u.buka(u.backup());await u.jalan();
  assert.match(u.body(),/\(akons_2026-01\) — dikirim, belum dikonfirmasi server/);
  assert.match(u.body(),/data utama di server tidak diubah/);
});

test('laporan dokumen tidak dipotong walau lebih dari 20',async()=>{
  const u=await siapkan(),b=u.backup();
  for(let i=0;i<24;i++){const p=(2020+Math.floor(i/12))+'-'+String(i%12+1).padStart(2,'0');b.log_lama[p]=[{id:'B'+i,tgl:p+'-01',time:'08:00:00'}];}
  u.palsu.saatSet=id=>id==='data'?'tolak':undefined;
  u.buka(b);await u.jalan();
  assert.match(u.body(),/\(log_2021-12\) — tertulis dan terverifikasi/);
});

test('data utama ditolak: tidak berubah, kunci dibuka, retry sukses',async()=>{
  const u=await siapkan();const awal=u.dok('data');
  u.palsu.saatSet=id=>id==='data'?'tolak':undefined;
  u.buka(u.backup());await u.jalan();await tidur(20);
  sama(u.dok('data'),awal);assert.equal(u.js('muatUlang'),0);assert.equal(u.js('_restoreLock'),'');
  assert.match(u.body(),/data utama di server tidak diubah/);assert.match(u.body(),/Konsumsi arsip 2026-01/);
  u.palsu.saatSet=null;await u.jalan();await tidur(20);
  assert.equal(u.js('muatUlang'),1);assert.equal(logRestore(u).length,1);
  assert.equal(u.dok('log_2026-01').entries.length,2);
});

test('data utama tanpa konfirmasi: tidak sukses, simpan tetap terkunci, retry sukses',async()=>{
  const u=await siapkan();
  u.palsu.saatSet=id=>id==='data'?'gantung':undefined;
  u.buka(u.backup());await u.jalan();
  assert.match(u.body(),/belum terverifikasi/);
  assert.equal(u.js('_restoreLock'),'jalan');assert.equal(u.js('muatUlang'),0);
  const n=u.tulis().length;
  u.js(`saveData(['po'])`);await tidur(350);assert.equal(u.tulis().length,n);
  u.palsu.saatSet=null;await u.jalan();await tidur(20);
  assert.equal(u.js('muatUlang'),1);assert.equal(logRestore(u).length,1);
});

test('verifikasi tidak cocok: tidak reload; retry memakai entri log yang sama',async()=>{
  const u=await siapkan();let rusak=true;
  u.palsu.saatGet=(id,isi)=>rusak&&id==='data'&&isi.po[0].id==='P1'?{isi:{...isi,po:[]}}:undefined;
  u.buka(u.lama());await u.jalan();await tidur(20);
  assert.match(u.body(),/Verifikasi gagal/);assert.equal(u.js('muatUlang'),0);
  assert.equal(u.js('_restoreLock'),'jalan');
  rusak=false;await u.jalan();await tidur(20);
  assert.equal(u.js('muatUlang'),1);
  assert.equal(logRestore(u).length,1);assert.equal(u.dok('data').log.length,2);
});

test('retry setelah halaman dimuat ulang tidak menggandakan log restore',async()=>{
  const u=await siapkan();
  u.palsu.saatGet=(id,isi)=>id==='data'&&isi.po[0].id==='P1'?'tolak':undefined;
  u.buka(u.lama());await u.jalan();
  assert.equal(logRestore(u).length,1,'tertulis tetapi belum terverifikasi');
  const server=u.ambil('Object.fromEntries(palsu.dok)');
  const v=await siapkan(server,u.simpan);
  v.buka(v.lama());await v.jalan();await tidur(20);
  assert.equal(v.js('muatUlang'),1);
  assert.equal(logRestore(v).length,1);assert.equal(v.dok('data').log.length,2);
  assert.equal(v.simpan.has('sims_restore_job'),false);
});

test('server menyimpan tetapi membalas error: hasil verifikasi yang menentukan',async()=>{
  const u=await siapkan();
  u.palsu.saatSet=id=>id==='data'?'simpan-lalu-tolak':undefined;
  u.buka(u.backup());await u.jalan();await tidur(20);
  assert.equal(u.js('muatUlang'),1);assert.equal(logRestore(u).length,1);
});

test('edit lokal tertunda: tidak menimpa hasil restore, tidak hilang kalau gagal',async()=>{
  const edit=`_cache.vendor_saya=[{nama:'Edit Lokal'}];saveData(['vendor_saya'])`;
  const u=await siapkan();
  u.js(edit);u.buka(u.backup());await u.jalan();await tidur(350);
  sama(u.dok('data').vendor_saya,[]);
  const v=await siapkan();
  v.palsu.saatSet=id=>id==='akons_2026-01'?'tolak':undefined;
  v.js(edit);v.buka(v.backup());await v.jalan();await tidur(400);
  sama(v.dok('data').vendor_saya,[{nama:'Edit Lokal'}]);sama(v.dok('data').po.map(p=>p.id),['P9']);
});

// ===== Integrasi dengan antrean transaksi (_tulisServer) =====
test('restore menunggu transaksi yang sedang berjalan sebelum menulis apa pun',async()=>{
  const u=await siapkan();let lepas;
  u.js(`_cache.vendor_saya=[{nama:'Edit Lokal'}];saveData(['vendor_saya'])`);
  u.palsu.saatTransaksi=()=>new Promise(r=>{lepas=r;});
  const simpan=u.js('flushNow()');await tidur(5);
  assert.equal(typeof lepas,'function','transaksi memang sedang berjalan');
  const b=u.backup();u.buka(b);const restore=u.jalan();await tidur(20);
  assert.equal(u.js('_restoreLock'),'jalan');assert.equal(u.tulis().length,0);
  u.palsu.saatTransaksi=null;lepas();
  await Promise.all([simpan,restore]);await tidur(20);
  const t=u.tulis();
  assert.deepEqual([t[0].id,t[0].transaksi],['data',true]);
  assert.equal(t.filter(x=>x.transaksi).length,1);
  assert.deepEqual([t.at(-1).id,t.at(-1).transaksi],['data',undefined]);
  assert.equal(u.js('muatUlang'),1);sama(u.dok('data').vendor_saya,b.vendor_saya);
});

test('restore sukses membuang cadangan offline berisi data lama',async()=>{
  const u=await siapkan();
  assert.ok(u.simpan.has('sims_cache'));
  u.buka(u.backup());await u.jalan();
  assert.equal(u.js('_restoreLock'),'selesai');assert.equal(u.simpan.has('sims_cache'),false);
  await assert.rejects(u.js('flushNow()'),/Restore/);
});

test('restore gagal lalu pendengar server galat: edit tertunda tidak ditimpa cadangan offline',async()=>{
  const u=await siapkan();u.js('_showOfflineBanner=()=>{}');
  u.js(`_cache.master.catatan_vendor='Edit Lokal';saveData(['master'])`);
  u.palsu.saatSet=id=>id==='akons_2026-01'?'tolak':undefined;
  u.palsu.saatDengar=()=>'tolak';
  u.buka(u.backup());await u.jalan();await tidur(400);
  assert.equal(u.dok('data').master.catatan_vendor,'Edit Lokal');
  sama(u.dok('data').po.map(p=>p.id),['P9']);
});

test('buatEntriLog dan _entriLog menghasilkan bentuk yang sama',async()=>{
  const u=await siapkan();
  const [a,b]=u.ambil(`[buatEntriLog('uji','Uji','po','P1','NO','x'),_entriLog('TETAP','uji','Uji','po','P1','NO','x')]`);
  assert.ok(a.id);assert.equal(b.id,'TETAP');
  assert.deepEqual(Object.keys(a),Object.keys(b));
  ['email','uid','action','label','ref_type','ref_id','ref_no','detail'].forEach(k=>assert.equal(a[k],b[k],k));
});
