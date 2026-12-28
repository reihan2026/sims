// Disisipkan ke index.html asli oleh buat-uji.js, sebelum script aplikasi.
//   ?akun=dapur  masuk sebagai tim keuangan dapur (hanya Dokumen BGN)
//   ?uji=1       jalankan pemeriksaan dan kirim hasilnya ke ringkasan.html
(function(){
  const q=new URLSearchParams(location.search),dapur=q.get('akun')==='dapur';
  // Penyimpanan di memori: tidak membaca atau meninggalkan apa pun di browser
  const isi=new Map();
  Object.defineProperty(window,'localStorage',{configurable:true,value:{
    getItem:k=>isi.has(k)?isi.get(k):null,setItem:(k,v)=>{isi.set(k,String(v));},removeItem:k=>{isi.delete(k);}}});

  // ===== DATA SINTETIS =====
  const DAPUR='SPPG Uji Kebayoran Lama Selatan',VENDOR='CV Sumber Pangan Sintetis Nusantara';
  const data={po:[],invv:[],invd:[],pov:[],vendor_saya:[],log:[],rek:[{id:'R1',nama:'Rekening Uji',pj:'Penguji',no:'',pengembalian:[]}],
    master:{dapur:[{kode:'UJI001',nama:DAPUR,tlp:''}],vendor:[{nama:VENDOR,kat:'Beras',hp:'',cashback:false,cashback_pct:0}]}};
  for(let n=1;n<=12;n++){
    const tgl='2026-12-'+String(n).padStart(2,'0'),dasar={nama:'Beras Uji Premium',qty:10,satuan:'kg',hari:'Senin',deadline:tgl};
    data.po.push({id:'PO'+n,no:'PO-UJI-'+n,dapur:DAPUR,date:tgl,jenis:'bahan_baku',catatan:'',items:[Object.assign({id:'IT'+n,kat:'Beras',harga_po:20000,harga_vendor:15000,vendor:VENDOR,tipe_kirim:'bulk',status_kirim:'belum'},dasar)]});
    data.invv.push({id:'V'+n,no:'INV-V-'+n,tgl,vendor:VENDOR,po_id:'PO'+n,items:[Object.assign({idx:0,poItemId:'IT'+n,harga_vendor:15000},dasar)],total:150000,ongkir:0,jatuh:tgl,catatan:'',bayar_status:'belum',payments:[],returs:[],cashbacks:[],edits:[]});
    data.invd.push({id:'D'+n,no:'INV-D-'+n,tgl,dapur:DAPUR,po_id:'PO'+n,type:'markup',items:[Object.assign({poItemId:'IT'+n,harga_dapur:20000},dasar)],total:200000,jatuh:tgl,catatan:'',terima_status:'belum',payments:[]});
  }

  // ===== FIREBASE & CHART TIRUAN =====
  const EMAIL='uji@example.test';
  const db=TIRUAN.buat({'sims/data':data,'sims/bgn_cfg':{owner_uid:'uid-lain',owner_email:'pemilik@example.test',dapur_emails:dapur?[EMAIL]:[]}});
  const firestore=()=>db;firestore.FieldValue=TIRUAN.FieldValue;
  const auth={onAuthStateChanged(f){window.addEventListener('load',()=>f({uid:'uid-uji',email:EMAIL}));},signOut:async()=>{}};
  window.firebase={initializeApp(){},auth:()=>auth,firestore};
  window.Chart=class{constructor(){this.data={datasets:[]};this.options={};}destroy(){}update(){}resize(){}};
  if(!q.get('uji'))return;

  // ===== PEMERIKSAAN =====
  const galat=[];
  window.addEventListener('error',e=>{galat.push(e.message);});
  window.addEventListener('unhandledrejection',e=>{galat.push(String(e.reason&&e.reason.message||e.reason));});
  const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
  const tunda=ms=>new Promise(r=>setTimeout(r,ms));
  const gagal=[];let lulus=0;
  const cek=(ok,apa)=>{if(ok)lulus++;else gagal.push(apa);};
  async function sampai(f,apa){for(let i=0;i<100;i++){if(f())return;await tunda(50);}throw new Error('tidak tercapai: '+apa);}
  const ada=e=>!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility==='visible';
  // Terlihat, di dalam layar, dan elemen teratas di titik tengahnya (jadi bisa disentuh)
  function tersentuh(e){
    if(!ada(e))return false;
    const r=e.getBoundingClientRect();
    return r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1&&e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
  }
  const ukuran44=e=>{const r=e.getBoundingClientRect();return r.width>=44&&r.height>=43.9;};
  const teksJudul=n=>$('#page-'+n+' .ph-t').textContent;
  const bn=n=>$('.bn[data-page="'+n+'"]');
  const terbuka=()=>$('#sidebar').classList.contains('open');
  const escape=()=>(document.activeElement||document.body).dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  const PINTASAN=['dash','daftar-po','inv-vendor','inv-dapur'];

  function cekLebar(apa){
    const d=document.documentElement;
    cek(d.scrollWidth<=d.clientWidth,apa+': halaman melebar '+d.scrollWidth+' > '+d.clientWidth);
  }
  function cekHalaman(n,ponsel){
    cek(ada($('#page-'+n))&&$$('.page.active').length===1,n+': halaman tidak tampil');
    cekLebar(n);
    if(!ponsel)return;
    cek($('#mob-title').textContent===teksJudul(n)&&tersentuh($('#mob-title')),n+': judul header "'+$('#mob-title').textContent+'"');
    const aktif=$$('.bn[aria-current]'),harap=dapur?'bgn':PINTASAN.includes(n)?n:'menu';
    cek(aktif.length===1&&aktif[0].dataset.page===harap&&aktif[0].classList.contains('active'),n+': penanda aktif bukan '+harap);
    const kecil=$$('#page-'+n+' input,#page-'+n+' select,#page-'+n+' textarea').filter(e=>ada(e)&&!/checkbox|radio/.test(e.type)&&parseFloat(getComputedStyle(e).fontSize)<16);
    cek(!kecil.length,n+': font isian di bawah 16px ('+kecil.map(e=>e.id||e.tagName).join(', ')+')');
  }
  async function mundurMaju(arah,halaman,ponsel){
    history[arah]();
    await sampai(()=>_currentPage===halaman,arah+' ke '+halaman);
    await tunda(50);cekHalaman(halaman,ponsel);
  }
  async function cekRiwayat(ponsel){
    nav('dash');nav('daftar-po');
    const i=history.state.i;nav('daftar-po');
    cek(history.state.i===i,'memilih halaman yang sama menambah riwayat');
    showDetail('PO1');await tunda(50);cekHalaman('detail-po',ponsel);
    cek(teksJudul('detail-po').includes('PO-UJI-1 '),'judul detail PO1');
    showDetail('PO2');cek(teksJudul('detail-po').includes('PO-UJI-2 '),'judul detail PO2');
    history.back();await sampai(()=>_currentPoId==='PO1','back ke PO1');await tunda(50);cekHalaman('detail-po',ponsel);
    await mundurMaju('back','daftar-po',ponsel);
    await mundurMaju('forward','detail-po',ponsel);
    cek(_currentPoId==='PO1','forward tidak kembali ke PO1');
  }
  async function cekSemuaHalaman(ponsel){
    for(const n of PAGES.filter(n=>n!=='detail-po')){nav(n);await tunda(150);cekHalaman(n,ponsel);}
  }

  async function cekMenu(){
    const hb=$('.hamburger'),menu=bn('menu'),pemicu=[hb,menu];
    const keadaan=(buka,apa)=>{
      cek(terbuka()===buka,apa+': sidebar '+(buka?'tidak terbuka':'masih terbuka'));
      cek(pemicu.every(b=>b.getAttribute('aria-expanded')===String(buka)),apa+': aria-expanded');
      cek((getComputedStyle(document.body).overflowY==='hidden')===buka,apa+': kunci scroll belakang');
      cek(ada($('#overlay'))===buka,apa+': overlay');
      cek(ada($('#sidebar'))===buka,apa+': sidebar terlihat');
      cek($$('.bn:not(.bn-menu)').every(b=>b.inert===buka),apa+': pintasan lain masih bisa menerima fokus');
    };
    cek(hb.getAttribute('aria-label')&&ukuran44(hb)&&tersentuh(hb),'tombol menu header: nama/ukuran/terlihat');
    for(const b of pemicu){
      const nama=b===hb?'header':'nav bawah';
      b.click();await tunda(300);keadaan(true,nama+' buka');
      cek($('#sidebar').contains(document.activeElement),nama+': fokus tidak masuk sidebar');
      cek(tersentuh(menu),nama+': tombol Menu tertutup saat sidebar terbuka');
      cek($$('.snav .ni').filter(ada).every(ukuran44),nama+': target menu di bawah 44px');
      cekLebar(nama+' sidebar terbuka');
      escape();await tunda(300);keadaan(false,nama+' Escape');
      cek(document.activeElement===b,nama+': fokus tidak kembali setelah Escape');
      b.click();await tunda(300);
      const luar=document.elementFromPoint(innerWidth-10,innerHeight/2);
      cek(luar===$('#overlay'),nama+': area luar bukan overlay');$('#overlay').click();
      await tunda(300);keadaan(false,nama+' overlay');
      cek(document.activeElement===b,nama+': fokus tidak kembali setelah overlay');
    }
    menu.click();await tunda(300);menu.click();await tunda(300);keadaan(false,'Menu ditekan lagi');
    menu.click();await tunda(300);
    const tujuan=dapur?'bgn':'cashflow';
    $$('.snav .ni').find(b=>b.getAttribute('onclick')==="nav('"+tujuan+"')").click();
    await tunda(300);keadaan(false,'pilih halaman');cekHalaman(tujuan,true);
  }
  async function cekModal(ponsel){
    nav('rekening');nav('daftar-po');
    // Dibuka lewat fungsi yang dipakai tombolnya, jadi isian terisi seperti aslinya
    const MODAL=[
      ['modal-rek',()=>openModalRek(),['rek-nama','rek-pj','rek-no']],
      ['modal-vendor-saya',()=>openModalVendorSaya(),['vs-nama','vs-telp','vs-alamat','vs-kop-file','vs-kop-layout','vs-kop-warna','vs-kop-logo-pos','vs-kop-logo-size','vs-kop-teks','vs-paraf-file']],
      ['modal-invv',()=>openNewInvV(''),['invv-no','invv-tgl','invv-vendor','invv-po','invv-total','invv-jatuh','invv-ongkir','invv-cat','invv-file']],
      ['modal-bayar-invv',()=>openBayarInvV('V1'),['bayar-invv-jml','bayar-invv-tgl','bayar-invv-rek','bayar-invv-cat']]];
    for(const [id,buka,isian] of MODAL){
      buka();await tunda(50);
      const m=$('#'+id+' .modal'),r=m.getBoundingClientRect(),mb=m.querySelector('.mb');
      cek(mb.scrollWidth<=mb.clientWidth+1,id+': isi modal harus digeser ke samping');
      for(const f of isian){
        const e=$('#'+id+' #'+f);
        if(!e){cek(false,id+': isian '+f+' tidak ada');continue;}
        e.scrollIntoView({block:'center'});
        const l=e.closest('.fg').querySelector('.lbl');
        cek(tersentuh(e),id+': isian '+f+' tidak terlihat atau tertutup');
        cek(l&&l.textContent.trim()&&tersentuh(l),id+': label '+f+' tidak terlihat bersama isiannya');
        if(ponsel)cek(e.getBoundingClientRect().height>=43.9,id+': isian '+f+' di bawah 44px');
      }
      // Setelah isi digulir, judul dan tombol tutup harus tetap di tempat
      cek(tersentuh(m.querySelector('.mht'))&&tersentuh(m.querySelector('.mh .btn')),id+': judul atau tombol tutup ikut bergulir');
      cek(r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&m.scrollWidth<=m.clientWidth+1,id+': keluar dari layar');
      cek($$('#'+id+' .mf .btn').filter(ada).every(tersentuh)&&$$('#'+id+' .mf .btn').some(ada),id+': tombol footer tertutup');
      if(ponsel){
        cek(getComputedStyle(document.body).overflowY==='hidden',id+': halaman belakang masih bisa bergulir');
        cek(!tersentuh(bn('menu')),id+': navigasi bawah menutupi modal');
        cek($$('#'+id+' .mf .btn').filter(ada).every(b=>b.getBoundingClientRect().height>=43.9),id+': tombol footer di bawah 44px');
      }
      history.back();await sampai(()=>!$('#'+id).classList.contains('open'),id+' tertutup oleh back');
      cek(_currentPage==='daftar-po',id+': back memindahkan halaman');
    }
    cek(getComputedStyle(document.body).overflowY!=='hidden','scroll tetap terkunci setelah modal ditutup');
  }
  // Hasil render halaman operasional: terbaca tanpa geser samping, tombol bisa disentuh
  const muat=e=>{const r=e.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&e.scrollWidth<=e.clientWidth+1;};
  async function cekOperasional(){
    const sentuh=async(e,apa)=>{
      if(!e){cek(false,apa+': tidak ada');return;}
      e.scrollIntoView({block:'center'});await tunda(30);
      cek(tersentuh(e)&&e.getBoundingClientRect().height>=43.9,apa+': tertutup atau di bawah 44px');
    };
    nav('dash');await tunda(50);
    cek($$('.kpi').length===6&&$$('.kpi-v').every(muat),'dash: angka KPI hilang atau terpotong');
    await sentuh($('#dash-dapur-filter'),'dash: filter dapur');
    await sentuh($('#page-dash .ph .bp'),'dash: Input PO');
    const gayaFilter=getComputedStyle($('#dash-dapur-filter'));
    cek(gayaFilter.color!==gayaFilter.backgroundColor,'dash: teks filter dapur sewarna latarnya');
    await tunda(150);
    cekWarna([[$('#mob-hdr'),'230, 240, 232','header'],[$('#page-dash .ph'),'230, 240, 232','kepala halaman'],[$('#sidebar'),'221, 233, 223','sidebar']]);
    cekTerbaca([[$('#mob-title'),'judul header'],[$('.hamburger'),'tombol menu'],[$('#hdr-date'),'tanggal'],[$('#dash-dapur-filter'),'filter dapur'],[$('#page-dash .ph .bp'),'Input PO'],[bn('dash'),'nav bawah aktif'],[bn('dash').querySelector('svg'),'ikon nav aktif'],[bn('daftar-po'),'nav bawah biasa']]);
    await sentuh($('#backup-reminder .btn'),'dash: Backup sekarang');
    const kartu=$$('.kpi').map(e=>e.getBoundingClientRect());
    cek(kartu.every((r,i)=>i%2?Math.abs(r.top-kartu[i-1].top)<1&&r.left>kartu[i-1].right:!i||r.top>kartu[i-1].bottom),'dash: kartu KPI bukan dua kolom terpisah');
    const bagian=$('.agenda-sec-hdr');await sentuh(bagian,'dash: judul agenda');
    if(bagian){
      const isi=document.getElementById(bagian.getAttribute('aria-controls'));
      cek(!ada(isi.querySelector('.btn')),'dash: tombol agenda terlipat masih bisa difokus');
      bagian.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));await tunda(300);
      cek(bagian.getAttribute('aria-expanded')==='true','dash: agenda tidak terbuka dengan Enter');
      await sentuh(isi.querySelector('.btn'),'dash: aksi agenda');
    }
    const kotak=$('#dash-att>div');
    cek(kotak&&kotak.scrollWidth<=kotak.clientWidth+1,'dash: PO aktif harus digeser ke samping');
    await sentuh($('#dash-att .btn'),'dash: Detail PO aktif');

    for(const [n,daftar,kartu] of [['daftar-po','daftar-list','.po-card'],['inv-vendor','invv-list','.inv-card'],['inv-dapur','invd-list','.inv-card']]){
      nav(n);await tunda(50);
      for(const e of $$('#page-'+n+' .ph .btn,#page-'+n+' .fbar input,#page-'+n+' .fbar select').filter(ada))await sentuh(e,n+': '+(e.id||e.textContent));
      const k=$('#'+daftar+' '+kartu);
      cek(k&&muat(k),n+': kartu terpotong');
      const tombol=k?[...k.querySelectorAll('.btn,.kbb-btn')].filter(ada):[];
      cek(tombol.length>=3&&tombol.every(muat),n+': tombol kartu hilang atau terpotong');
      for(const b of tombol)await sentuh(b,n+': tombol kartu '+b.textContent);
      const lain=k&&k.querySelector('.kbb-btn');
      if(lain){
        lain.click();await tunda(30);
        const m=k.querySelector('.kbb-menu'),r=m.getBoundingClientRect();
        cek(ada(m)&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,n+': menu aksi lain keluar layar');
        document.body.click();
      }
    }

    nav('po-baru');switchTab(0);await tunda(50);cekLebar('po-baru manual');
    const sel=$$('#manual-tbody tr:first-child td[data-l]');
    cek(sel.length===9&&sel.every(td=>ada(td.firstElementChild)&&muat(td)&&getComputedStyle(td,'::before').display==='block'),'po-baru: isian atau label item tidak tampil');
    window.scrollTo(0,0);await tunda(30);
    cek($$('.form-act .btn').every(b=>tersentuh(b)&&ukuran44(b)),'po-baru: Batal/Simpan PO tidak terjangkau dari atas form');
  }
  // Master Data: tabel pengguna menjadi kartu di ponsel, tetap tabel di desktop
  async function cekMaster(ponsel){
    nav('master');await tunda(150);
    const wrap=$('#users-admin-list .ua-wrap'),nama=$('#ua-nama-uid-uji'),inisial=$('#ua-init-uid-uji');
    if(!wrap||!nama||!inisial){cek(false,'master: akun sendiri tidak tampil');return;}
    const tabel=wrap.querySelector('table'),baris=nama.closest('tr'),simpan=baris.querySelector('.btn');
    for(const [e,label] of [[nama,'Nama tampilan'],[inisial,'Inisial']])
      cek(e.labels.length===1&&e.labels[0].textContent===label+' untuk '+EMAIL,'master: label '+label+' tanpa identitas akun');
    cek(simpan.textContent==='Simpan'&&simpan.getAttribute('aria-label').includes(EMAIL),'master: nama tombol Simpan');
    cek(tabel.getAttribute('role')==='table'&&tabel.querySelectorAll('[role=columnheader]').length===6&&baris.getAttribute('role')==='row'&&baris.querySelectorAll('[role=cell]').length===6,'master: hubungan tabel pengguna hilang');
    cek(ada($('#page-master .ph-s')),'master: keterangan halaman tidak tampil');
    cek(ada($('#page-master .ph-t'))===!ponsel,'master: judul halaman '+(ponsel?'tampil dua kali':'hilang di desktop'));
    if(!ponsel){cek(getComputedStyle(tabel).display==='table'&&getComputedStyle(baris).display==='table-row','master: tabel pengguna desktop berubah');return;}
    cek(wrap.scrollWidth<=wrap.clientWidth+1,'master: pengguna harus digeser ke samping');
    for(const [e,apa] of [[nama,'nama'],[inisial,'inisial'],[simpan,'Simpan']]){
      e.scrollIntoView({block:'center'});await tunda(30);
      cek(tersentuh(e)&&ukuran44(e),'master: '+apa+' tertutup atau di bawah 44px');
    }
    cek(ada(nama.labels[0])&&ada(inisial.labels[0]),'master: label isian pengguna tidak tampil');
    cek(simpan.getBoundingClientRect().width>=simpan.parentElement.getBoundingClientRect().width-1,'master: Simpan tidak selebar kartu');
    const kecil=$$('#page-master button').filter(b=>ada(b)&&!ukuran44(b));
    cek(!kecil.length,'master: tombol di bawah 44px ('+kecil.map(b=>b.textContent.trim()).join(', ')+')');
    window.scrollTo(0,0);
  }
  // Vendor & mitra: kartu di ponsel, tabel di desktop. Baris uji hanya ada di _cache
  // selama pemeriksaan ini (tanpa saveData), lalu dikembalikan.
  async function cekVendor(ponsel){
    nav('master');await tunda(150);
    const m=getMaster(),vendorAsli=m.vendor,mitraAsli=_cache.vendor_saya;
    const MITRA='PT Mitra Sintetis Penyedia Bahan Pangan Nusantara Sejahtera',PANJANG='CV "Uji" PemasokSayurTanpaSpasiYangSangatPanjangSekaliNamanya',REK='BankPembangunanDaerahSintetis 123456789012345678901234567890';
    const lebar=(wrap,apa)=>{cekLebar('master '+apa);if(ponsel)cek(wrap.scrollWidth<=wrap.clientWidth+1,'master: '+apa+' harus digeser ke samping');};
    try{
      _cache.vendor_saya=[{id:'VSUJI',nama:MITRA,telp:'+62 812-0000-0000-000',alamat:'',rekening:[{bank:'BankPembangunanDaerahSintetis',no:'123456789012345678901234567890',atas:''},{bank:'BCA',no:'0000000001',atas:''}]}];
      m.vendor=[...vendorAsli,{nama:PANJANG,kat:'Sayur',hp:'0812-0000-0000',cashback:true,cashback_pct:12.5}];
      renderMaster();await tunda(50);
      const wrap=$('#page-master .vnd-wrap'),tabel=wrap.querySelector('table'),baris=$$('#vendor-tbl tr'),akhir=vendorAsli.length;
      cek(baris.length===akhir+2&&baris[0].cells[0].textContent===MITRA+' MITRA'&&baris[akhir+1].cells[0].textContent===PANJANG,'master: urutan mitra lalu vendor berubah');
      cek(tabel.getAttribute('role')==='table'&&tabel.querySelectorAll('[role=columnheader]').length===5&&baris.every(b=>b.getAttribute('role')==='row'&&b.querySelectorAll('[role=cell]').length===5),'master: hubungan tabel vendor hilang');
      lebar(wrap,'vendor');
      const KASUS=[[baris[0],'mitra',MITRA,'Rekening',[REK,'BCA 0000000001','+62 812-0000-0000-000'],["openModalVendorSaya('VSUJI')","delVendorSaya('VSUJI')"]],
        [baris[akhir+1],'vendor',PANJANG,'Kategori',['Sayur','0812-0000-0000','CB ~12.5%'],['editVendor('+akhir+')','rmVendor('+akhir+')']]];
      for(const [b,jenis,nama,label,nilai,aksi] of KASUS){
        cek(nilai.every(n=>b.textContent.includes(n)),'master: nilai '+jenis+' hilang');
        const lb=[...b.querySelectorAll('.vnd-lb')],tombol=[...b.querySelectorAll('button')];
        cek(lb.map(e=>e.textContent).join('|')===label+'|No. HP / Telp|Cashback'&&lb.every(e=>ada(e)===ponsel),'master: label '+jenis+' salah atau tampil di layar yang keliru');
        cek(tombol.map(e=>e.textContent).join()==='Edit,Hapus'&&tombol.map(e=>e.getAttribute('onclick')).join()===aksi.join(),'master: aksi '+jenis+' berubah');
        cek(tombol.every(e=>e.getAttribute('aria-label')===e.textContent+' '+jenis+' '+nama),'master: nama tombol '+jenis+' tanpa identitas');
        if(ponsel)cek([...b.cells].every(muat),'master: isi '+jenis+' terpotong');
        for(const e of tombol){
          e.scrollIntoView({block:'center',inline:'nearest'});await tunda(30);
          cek(tersentuh(e)&&(!ponsel||ukuran44(e)),'master: '+e.textContent+' '+jenis+' tertutup atau di bawah 44px');
        }
      }
      if(!ponsel)cek(getComputedStyle(tabel).display==='table'&&baris.every(b=>getComputedStyle(b).display==='table-row'&&[...b.cells].every(c=>getComputedStyle(c).display==='table-cell')),'master: tabel vendor desktop berubah');
      _cache.vendor_saya=[];m.vendor=[];renderMaster();await tunda(30);
      const kosong=$('#vendor-tbl .empty');
      cek(ada(kosong)&&kosong.textContent==='Belum ada vendor'&&muat(kosong),'master: keterangan vendor kosong tidak tampil');
      lebar(wrap,'vendor kosong');
    }finally{_cache.vendor_saya=mitraAsli;m.vendor=vendorAsli;renderMaster();window.scrollTo(0,0);}
  }
  async function cekPonsel(){
    const harap=dapur?['bgn','menu']:[...PINTASAN,'menu'],tampil=$$('.bn').filter(ada);
    cek(tampil.map(b=>b.dataset.page).join()===harap.join(),'tombol nav bawah: '+tampil.map(b=>b.dataset.page));
    tampil.forEach(b=>cek(tersentuh(b)&&ukuran44(b)&&b.getAttribute('aria-label')&&b.scrollWidth<=b.clientWidth+1,'nav bawah '+b.dataset.page+': ukuran/nama/terpotong'));
    if(!dapur)for(const n of PINTASAN.slice().reverse()){
      window.scrollTo(0,500);bn(n).click();await tunda(100);cekHalaman(n,true);
      cek(window.scrollY===0,n+': tidak mulai dari atas');
      const i=history.state.i;bn(n).click();cek(history.state.i===i,n+': ketuk ulang menambah riwayat');
    }
    // Isi paling bawah harus bisa digulir sampai lepas dari navigasi bawah
    window.scrollTo(0,document.documentElement.scrollHeight);await tunda(50);
    const akhir=$('.page.active .pc').getBoundingClientRect().bottom;
    cek(akhir<=$('.bnav').getBoundingClientRect().top+1,'isi terakhir tertutup navigasi bawah');
    window.scrollTo(0,0);
    await cekMenu();
  }
  async function cekDesktop(){
    cek(!ada($('#mob-hdr'))&&!ada($('.bnav')),'header/nav ponsel tampil di desktop');
    const s=$('#sidebar').getBoundingClientRect();
    cek(ada($('#sidebar'))&&s.left===0&&s.width===220&&$('.main').getBoundingClientRect().left===220,'tata letak sidebar desktop berubah');
    cek(!ada($('#overlay')),'overlay tampil di desktop');
    if(dapur)return;
    await cekDashDesktop();
    nav('daftar-po');cek(getComputedStyle($('#srch')).fontSize==='12px','ukuran isian desktop berubah');
  }
  // Rasio kontras WCAG antara teks dan latar yang benar-benar dirender di belakangnya
  function kontras(e){
    const angka=w=>(w.match(/[\d.]+/g)||[]).map(Number);
    const terang=w=>{const [r,g,b]=angka(w).slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);});return .2126*r+.7152*g+.0722*b;};
    let p=e,latar='rgb(255,255,255)';
    for(;p;p=p.parentElement){const w=getComputedStyle(p).backgroundColor,n=angka(w);if(n.length===3||n[3]===1){latar=w;break;}}
    const a=terang(getComputedStyle(e).color),b=terang(latar);
    return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  }
  // Palet Pastel Sage: warna permukaan yang dirender harus persis pilihan pengguna
  function cekWarna(khusus){
    const kpi=$$('.kpi');
    for(const [e,rgb,apa] of [[document.body,'247, 250, 246','kanvas'],[kpi[0],'255, 240, 230','KPI keluar'],[kpi[1],'231, 243, 233','KPI masuk'],[kpi[2],'255, 255, 255','kartu KPI'],...khusus])
      cek(e&&getComputedStyle(e).backgroundColor==='rgb('+rgb+')','warna '+apa+' bukan rgb('+rgb+')');
  }
  function cekTerbaca(daftar){
    for(const [e,apa] of [...daftar,...$$('.kpi-l,.kpi-v,.kpi-s').map(e=>[e,'KPI "'+e.textContent+'"'])])
      cek(ada(e)&&kontras(e)>=4.5,'dash: '+apa+' tidak terbaca');
  }
  async function cekDashDesktop(){
    nav('dash');window.scrollTo(0,0);await tunda(200);
    const kpi=$$('.kpi'),r=kpi.map(e=>e.getBoundingClientRect());
    cek($$('.kpi-l').map(e=>e.textContent).join('|')==='Keluar hari ini · ke vendor|Masuk hari ini · dari dapur|Estimasi margin|Tagihan vendor|Piutang dapur|Harga belum diisi','dash: metrik KPI hilang atau berubah urutan');
    cek($$('.kpi-v').every(muat),'dash: angka KPI terpotong');
    if(r.length===6){
      const pisah=(a,b)=>b.left-a.right>=8||a.left-b.right>=8||b.top-a.bottom>=8||a.top-b.bottom>=8;
      cek(r.every((a,i)=>r.slice(i+1).every(b=>pisah(a,b))),'dash: kartu KPI menempel atau bertumpuk');
      const baris=innerWidth>=1101?[0,0,1,1,1,1]:[0,0,1,1,2,2],puncak=[...new Set(r.map(x=>Math.round(x.top)))];
      cek(r.map(x=>puncak.indexOf(Math.round(x.top))).join()===baris.join(),'dash: susunan baris KPI '+r.map(x=>Math.round(x.top)));
      const latar=kpi.map(e=>getComputedStyle(e).backgroundColor);
      cek(new Set(latar.slice(0,3)).size===3&&new Set(latar.slice(2)).size===1,'dash: dua kartu kas hari ini tidak dibedakan');
    }
    const ph=$('#page-dash .ph'),filter=$('#dash-dapur-filter'),aksi=$('#page-dash .ph .bp');
    cekWarna([[$('#sidebar'),'221, 233, 223','sidebar'],[ph,'230, 240, 232','kepala halaman']]);
    cekTerbaca([[ph.querySelector('.ph-t'),'judul'],[$('#hdr-date'),'tanggal'],[filter,'filter dapur'],[aksi,'Input PO'],[$('.ni.active'),'menu aktif'],[$('.ni:not(.active)'),'menu biasa'],[$('.nsec'),'judul grup menu'],
      [$('.slogo-s'),'keterangan logo'],[$('#gsearch-input'),'pencarian'],[$('#user-display-name'),'nama pengguna'],[$('#save-status'),'status simpan'],[$('#sf-backup .btn'),'tombol Backup']]);
    cek(tersentuh(filter)&&tersentuh(aksi),'dash: filter atau Input PO tertutup');
    cek(ph.getBoundingClientRect().right-aksi.getBoundingClientRect().right<=32,'dash: aksi kepala halaman tidak di kanan');
    cek(ada($('.ag-hdr'))&&$('.ag-hdr').getBoundingClientRect().bottom<=innerHeight,'dash: agenda tidak terlihat di layar pertama');
    const tabel=$('#dash-att>div');
    cek(tabel&&tabel.scrollWidth<=tabel.clientWidth+1,'dash: PO aktif harus digeser ke samping');
  }

  window.addEventListener('load',async()=>{
    try{
      const ponsel=innerWidth<=720;
      await sampai(()=>dapur?_currentPage==='bgn'&&_bg.day:_dataLoaded&&history.state&&history.state.page==='dash','data sintetis termuat');
      await tunda(200);
      cekHalaman(dapur?'bgn':'dash',ponsel);
      if(ponsel)await cekPonsel();else await cekDesktop();
      if(dapur){
        cek($$('.snav .ni').filter(e=>getComputedStyle(e).display!=='none').map(e=>e.id).join()==='ni-bgn','sidebar dapur memuat halaman lain');
        nav('dash');await tunda(50);cekHalaman('bgn',ponsel);
        cek(_currentPage==='bgn','akun dapur bisa membuka Dashboard');
      }else{
        if(ponsel)await cekOperasional();
        await cekMaster(ponsel);
        await cekVendor(ponsel);
        await cekRiwayat(ponsel);await cekModal(ponsel);await cekSemuaHalaman(ponsel);
        nav('dash');
      }
    }catch(e){gagal.push('berhenti: '+e.message);}
    galat.forEach(g=>gagal.push('galat JS: '+g));
    parent.postMessage({ponsel:true,lulus,gagal},'*');
  });
})();
