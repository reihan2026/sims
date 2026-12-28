// ===== CONSTANTS =====
const DEFAULT_CATS=['Daging','Sayur','Buah','Bumbu','Telur','Beras','UMKM','Others'];
function getCats(){const m=getMaster();return(m.kategori&&m.kategori.length)?m.kategori:DEFAULT_CATS;}
function getCatOpts(selected=''){return['<option value="">—</option>',...getCats().map(c=>`<option value="${c}"${c===selected?' selected':''}>${c}</option>`)].join('');}
// ===== UTILS =====
const today=()=>new Date().toISOString().split('T')[0];
const uid=()=>'ID'+Date.now()+Math.floor(Math.random()*9999);
// Kode permanen untuk item PO (lihat js/data.js — backfill saat data dimuat).
// Pakai counter, bukan cuma random seperti uid() — backfill bisa menandai
// ratusan item dalam satu tick sinkron (Date.now() sama persis), dan ruang
// random uid() (0-9998) cukup kecil untuk bentrok di volume segitu.
let _itemIdCtr=0;
const _newItemId=()=>{_itemIdCtr++;return'IT'+Date.now().toString(36)+_itemIdCtr.toString(36);};
// Nama item invoice bisa berisi baris tambahan / badge ⚠✕ — ambil nama dasarnya saja
const baseNama=n=>(n||'').split('\n')[0].replace(/[⚠✕].*/,'').trim();
const fmt=n=>{n=Math.round(n||0);if(Math.abs(n)>=1e9)return'Rp '+(n/1e9).toFixed(2)+'M';if(Math.abs(n)>=1e6)return'Rp '+(n/1e6).toFixed(1)+'jt';return'Rp '+n.toLocaleString('id-ID')};
const fmtF=n=>'Rp '+Math.round(n||0).toLocaleString('id-ID');
const _BULAN={'Januari':1,'Februari':2,'Maret':3,'April':4,'Mei':5,'Juni':6,'Juli':7,'Agustus':8,'September':9,'Oktober':10,'November':11,'Desember':12};
function parseDeadline(tgl){
  if(!tgl)return null;
  // Already YYYY-MM-DD
  if(/^\d{4}-\d{2}-\d{2}$/.test(tgl))return tgl;
  // Format: "Senin, 3 Mei 2026" or "3 Mei 2026"
  const m=tgl.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if(m){const bln=_BULAN[m[2]];if(bln)return m[3]+'-'+String(bln).padStart(2,'0')+'-'+m[1].padStart(2,'0');}
  return null;
}
const diffDays=tgl=>{const p=parseDeadline(tgl);return p?Math.ceil((new Date(p)-new Date(today()))/(864e5)):null;};

// Item PO yang masih aktif — yang ditandai dibatalkan dikecualikan dari semua
// kalkulasi & progres. Pencocokan PO<->invoice (buildLookup) sengaja TIDAK
// memakai ini: invoice untuk item batal tetap nyata dan harus tetap cocok.
const aktifItems=po=>(po&&po.items||[]).filter(i=>!i.batal);

function poTotals(po){
  let tp=0,tv=0,tpAll=0,wv=0;
  // Item yang dibatalkan (i.batal) tidak ikut dihitung di mana pun — ini
  // chokepoint utama, jadi daftar PO/detMetrics/dashboard/buildRingkasan
  // ikut benar tanpa perubahan masing-masing.
  const aktif=aktifItems(po);
  aktif.forEach(i=>{
    tpAll+=(i.qty||0)*(i.harga_po||0);
    if(i.harga_vendor>0){
      tp+=(i.qty||0)*(i.harga_po||0);
      tv+=(i.qty||0)*(i.harga_vendor||0);
      wv++;
    }
  });
  // Use cached ongkir map instead of re-scanning all invV
  _rc._build();
  const totalOngkir=_rc._ongkirMap.get(po.id)||0;
  return{tp:tpAll,tv,margin:tp-tv-totalOngkir,tpFilled:tp,wv,total:aktif.length,ongkir:totalOngkir};
}

// Modal (biaya) PO berbasis invoice vendor — SATU-SATUNYA tempat rumus ini.
// Dipakai Daftar PO, Detail PO, Laporan PO, Laporan Keuangan, buildRingkasan.
// - bruto: Σ invV.total, SUDAH termasuk ongkir (jangan kurangkan ongkir lagi)
// - retur: Σ retur vendor — uang yang tidak jadi dibayar, mengurangi modal
//   (keputusan user 2026-12-01, menggantikan "COGS gross")
// - alihKeluar: item PO ini yang ditagih ke dapur di PO lain (item.alih) —
//   biayanya ikut pindah ke PO tujuan supaya margin kedua PO sama-sama benar
// - alihMasuk: snapshot di po.alih_masuk (bukan lookup ke PO asal, supaya
//   tetap benar walau PO asal sudah diarsipkan)
function modalPO(po,invVs){
  const bruto=(invVs||[]).reduce((s,v)=>s+(v.total||0),0);
  const retur=(invVs||[]).reduce((s,v)=>s+(v.returs||[]).reduce((a,r)=>a+(r.val||0),0),0);
  const alihKeluar=(po?.items||[]).reduce((s,i)=>s+(i.alih&&!i.batal?(i.alih.biaya||0):0),0);
  const alihMasuk=(po?.alih_masuk||[]).reduce((s,a)=>s+(a.biaya||0),0);
  return{bruto,retur,alihKeluar,alihMasuk,modal:bruto-retur-alihKeluar+alihMasuk};
}

// ===== STOK DARI PO LAIN (item.stok) =====
// Sisi penerima dari item.alih: baris PO tujuan yang dipenuhi dari stok bawaan
// (po.alih_masuk), bukan dibeli ke vendor. Biayanya SUDAH masuk modal lewat
// alihMasuk di modalPO — jangan dihitung lagi. Baris ini tidak butuh invoice
// vendor; ivAtauStok() memberi "invoice semu" lunas supaya status/progres/
// terima-otomatis memperlakukannya seperti item yang sudah dibeli & dibayar.
function stokSisa(a){return (a.qty||0)-(a.dipakai||[]).reduce((s,d)=>s+(d.qty||0),0);}
function ivAtauStok(ivObj,item){
  if(ivObj)return ivObj;
  if(item&&item.stok&&!item.batal)return{id:null,no:'Stok '+item.stok.dari_no,vendor:'stok '+item.stok.dari_no,bayar_status:'lunas',items:[],payments:[],returs:[],total:0,_stok:true};
  return undefined;
}

// ===== RENDER CACHE =====
// Computed once per render cycle, invalidated on data change
// Avoids O(n²) re-computation inside loops
const _rc={
  _ptSet:null,     // Set of passthrough invV ids
  _netMap:null,    // Map of invV.id → invVNet result
  _valid:false,

  invalidate(){this._ptSet=null;this._netMap=null;this._ongkirMap=null;this._valid=false;},

  _build(){
    if(this._valid)return;
    const invDs=getInvD();const invVs=getInvV();
    // Build passthrough set — O(n) once
    this._ptSet=new Set(invDs.filter(d=>d.type==='passthrough'&&d.pt_inv_id).map(d=>d.pt_inv_id));
    // Build net map — O(n) once
    this._netMap=new Map();
    invVs.forEach(iv=>{
      const paid=(iv.payments||[]).reduce((s,p)=>s+p.jumlah,0);
      const retur=(iv.returs||[]).reduce((s,r)=>s+r.val,0);
      const cb=(iv.cashbacks||[]).reduce((s,c)=>s+c.jumlah,0);
      const ongkir=iv.ongkir||0;
      const netTotal=Math.max(0,iv.total-retur);
      this._netMap.set(iv.id,{paid,retur,cb,ongkir,netTotal,sisa:Math.max(0,netTotal-paid)});
    });
    // Build ongkir-per-PO map — O(n) once (used by poTotals)
    this._ongkirMap=new Map();
    invVs.forEach(iv=>{
      const cur=this._ongkirMap.get(iv.po_id)||0;
      this._ongkirMap.set(iv.po_id,cur+(iv.ongkir||0));
    });
    this._valid=true;
  },

  isPassthrough(invVId){this._build();return this._ptSet.has(invVId);},
  net(iv){this._build();return this._netMap.get(iv.id)||invVNet_compute(iv);}
};

// Raw compute (fallback, used by _rc internally on cache miss)
function invVNet_compute(iv){
  const paid=(iv.payments||[]).reduce((s,p)=>s+p.jumlah,0);
  const retur=(iv.returs||[]).reduce((s,r)=>s+r.val,0);
  const cb=(iv.cashbacks||[]).reduce((s,c)=>s+c.jumlah,0);
  const ongkir=iv.ongkir||0;
  const netTotal=Math.max(0,iv.total-retur);
  return{paid,retur,cb,ongkir,netTotal,sisa:Math.max(0,netTotal-paid)};
}

// Public API — these are what the rest of the code calls
function invVNet(iv){return _rc.net(iv);}
function isPassthrough(invVId){return _rc.isPassthrough(invVId);}
function catBadge(cat){return cat?`<span class="cat-badge cat-${cat}">${cat}</span>`:'';}
function tipeTag(t){return t==='bulk'?'<span class="tag ttl">Bulk</span>':'<span class="tag twn">Fresh</span>';}
function jenisBadge(j){return j==='operasional'?'<span class="tag tpu" style="font-size:9px">Operasional</span>':'<span class="tag tin" style="font-size:9px">Bahan Baku</span>';}
function statusIcon(allDone,hasWarn){
  if(allDone)return`<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="7" fill="#2D5A3D"/><path d="M5 8l2 2 4-4" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  if(hasWarn)return`<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="7" fill="#7A5B0A"/><text x="8" y="12" text-anchor="middle" fill="#fff" font-size="10" font-weight="700">!</text></svg>`;
  return`<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="7" fill="#D8D3C8"/><path d="M8 5v3M8 10v1" stroke="#6B6560" stroke-width="1.5" stroke-linecap="round"/></svg>`;
}
function getRekNama(id){return getReks().find(r=>r.id===id)?.nama||'—';}
function hasCashback(vendorNama){
  const vObj=getVendorObj(vendorNama);
  if(vObj?.cashback)return true;
  // Fallback: check if vendor has any cashback history in invoices
  return getInvV().some(iv=>iv.vendor===vendorNama&&(iv.cashbacks||[]).length>0);
}
function getVendorObj(nama){
  if(!nama)return null;
  const m=getMaster();
  // Exact match first
  const exact=m.vendor.find(v=>v.nama===nama);if(exact)return exact;
  // Case-insensitive fallback
  return m.vendor.find(v=>v.nama.toLowerCase()===nama.toLowerCase())||null;
}
function showToast(msg,err){const t=document.getElementById('toast');t.textContent=msg;t.style.background=err?'var(--dn)':'var(--tx)';t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2400);}
function openModal(id){document.getElementById(id).classList.add('open');}
function closeModal(id){document.getElementById(id).classList.remove('open');}

// ===== SIDEBAR & NAVIGASI PONSEL =====
const _mqPonsel=window.matchMedia?window.matchMedia('(max-width:720px)'):null; // sama dengan css/style.css
let _pemicuSidebar=null; // tombol yang membuka sidebar, penerima fokus saat ditutup
function _setSidebar(buka){
  document.getElementById('sidebar').classList.toggle('open',buka);
  document.getElementById('overlay').classList.toggle('show',buka);
  document.body.classList.toggle('menu-open',buka); // menahan scroll halaman di belakang
  document.querySelectorAll('[aria-controls="sidebar"]').forEach(b=>b.setAttribute('aria-expanded',String(buka)));
  document.querySelectorAll('.bn:not(.bn-menu)').forEach(b=>b.toggleAttribute('inert',buka));
  const main=document.querySelector('.main');if(main)main.toggleAttribute('inert',buka);
}
function toggleSidebar(pemicu){
  const sb=document.getElementById('sidebar');
  if(sb.classList.contains('open')){closeSidebar(true);return;}
  _pemicuSidebar=pemicu||document.activeElement; // Safari tidak memfokuskan tombol yang disentuh
  _setSidebar(true);
  // Sidebar bertransisi 200ms; fokus baru dipindah saat benar-benar tampil.
  setTimeout(()=>{
    if(sb.classList.contains('open'))(sb.querySelector('.ni.active')||sb.querySelector('.ni'))?.focus();
  },220);
}
// kePemicu: ditutup tanpa memilih halaman → fokus kembali ke tombol pembuka.
// Lewat nav() fokus pindah ke judul halaman, karena menu yang dipilih sudah hilang.
function closeSidebar(kePemicu){
  const sb=document.getElementById('sidebar');
  if(!sb.classList.contains('open'))return;
  _setSidebar(false);
  const tujuanFokus=kePemicu===true&&_pemicuSidebar||(_mqPonsel?.matches?document.getElementById('mob-title'):sb.querySelector('.ni.active')||sb.querySelector('.ni'));
  tujuanFokus?.focus({preventScroll:true});
  _pemicuSidebar=null;
}
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||document.querySelector('.modal-bg.open'))return;
  if(document.getElementById('sidebar')?.classList.contains('open')){e.preventDefault();closeSidebar(true);}
});
// Layar dilebarkan/diputar ke tata letak desktop: jangan tinggalkan overlay & kunci scroll
_mqPonsel?.addEventListener?.('change',()=>closeSidebar());
// Judul header + penanda halaman aktif. Halaman tanpa pintasan ditandai di "Menu".
function _segarkanNavPonsel(name){
  const judul=document.getElementById('mob-title');
  if(judul)judul.textContent=document.querySelector('#page-'+name+' .ph-t')?.textContent||'SIMS';
  const tombol=[...document.querySelectorAll('.bn')];
  const pintasan=tombol.some(b=>b.dataset.page===name)&&(name!=='bgn'||document.body.classList.contains('mode-dapur'));
  const aktif=pintasan?name:'menu';
  tombol.forEach(b=>{
    const on=b.dataset.page===aktif;b.classList.toggle('active',on);
    if(on)b.setAttribute('aria-current',aktif==='menu'?'true':'page');else b.removeAttribute('aria-current');
  });
  document.querySelectorAll('.ni').forEach(b=>{if(b.classList.contains('active'))b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
}

// Populate rekening select — show inline add if empty
function populateRek(selId,emptyId='',selectedId=''){
  const reks=getReks();const el=document.getElementById(selId);if(!el)return;
  el.innerHTML='<option value="">— Pilih rekening —</option>'+reks.map(r=>`<option value="${r.id}" ${r.id===selectedId?'selected':''}>${r.nama}${r.pj?' ('+r.pj+')':''}</option>`).join('');
  if(emptyId){const ew=document.getElementById(emptyId);if(ew)ew.style.display=reks.length===0?'block':'none';}
}
// Add rekening inline without leaving modal
function inlineAddRek(targetSelId){
  const nama=prompt('Nama rekening baru:');if(!nama||!nama.trim())return;
  const pj=prompt('Penanggung jawab (boleh kosong):');
  const reks=getReks();const r={id:uid(),nama:nama.trim(),pj:(pj||'').trim(),no:'',pengembalian:[]};
  reks.push(r);setReks(reks);
  populateRek(targetSelId,'',r.id);
  const emptyId=targetSelId==='bayar-invv-rek'?'bayar-invv-rek-empty':targetSelId==='terima-rek'?'terima-rek-empty':'';
  if(emptyId){const ew=document.getElementById(emptyId);if(ew)ew.style.display='none';}
  renderMaster();renderRekening();showToast('Rekening ditambahkan');
}

// ===== NAVIGATION =====
const PAGES=['dash','po-baru','daftar-po','detail-po','pov','inv-vendor','inv-dapur','arsip-nota','cashflow','rekening','konsumsi','laporan-keu','master','kopra','bgn'];
function nav(name){
  // Akun tim keuangan dapur hanya boleh di Dokumen BGN (tombol ←, back browser, tautan lain)
  if(document.body.classList.contains('mode-dapur')&&name!=='bgn')name='bgn';
  const ganti=_currentPage!==name;
  _currentPage=name; // track for real-time re-render
  PAGES.forEach(p=>{const el=document.getElementById('page-'+p);if(el)el.classList.toggle('active',p===name);});
  document.querySelectorAll('.ni').forEach(b=>b.classList.remove('active'));
  const MAP={dash:0,'po-baru':1,'daftar-po':2,pov:3,'inv-vendor':4,'inv-dapur':5,'arsip-nota':6,cashflow:7,rekening:8,konsumsi:9,'laporan-keu':10,master:11,kopra:12,bgn:13};
  const i=MAP[name];if(i!==undefined)document.querySelectorAll('.ni')[i]?.classList.add('active');
  _segarkanNavPonsel(name);
  closeSidebar();closeStatPopup();
  renderPOShortcut();
  if(name==='dash')renderDashboard();
  if(name==='daftar-po')renderDaftar();
  if(name==='inv-vendor')renderInvV();
  if(name==='inv-dapur')renderInvD();
  if(name==='arsip-nota')renderArsipNota();
  if(name==='cashflow')renderCashflow();
  if(name==='rekening')renderRekening();
  if(name==='pov')renderPOV();
  if(name==='konsumsi')renderKonsumsi();
  if(name==='laporan-keu')renderLaporanKeu();
  if(name==='master'){renderMaster();initUserProfile();renderUsersAdmin();_logShowAll=false;renderLog();renderArsipPeriode();}
  if(name==='kopra')renderKopra();
  if(name==='bgn')renderBgn();
  if(name==='po-baru')initPOForm();
  _pushNavState();
  renderBackBtn();
  // Ponsel: halaman baru mulai dari atas; back/forward memakai posisi dari browser
  if(ganti&&!_navRestoring&&_mqPonsel?.matches)window.scrollTo(0,0);
}

// ===== RIWAYAT NAVIGASI — back seperti di browser =====
// Satu-satunya pintu masuk perpindahan halaman adalah nav(); showDetail() pun
// berakhir di nav('detail-po'). Jadi cukup rekam {page, poId} di History API —
// tombol back browser & swipe-back di HP otomatis ikut jalan.
let _navRestoring=false; // true saat popstate memulihkan view — jangan push ulang
let _navDepth=0;         // berapa langkah masih bisa mundur di dalam app

// Kedalaman disimpan DI DALAM state (i), bukan dihitung dari arah gerak: popstate
// menyala untuk back maupun forward, jadi menaik/menurunkan counter sendiri salah.
function _navState(i){return{page:_currentPage,poId:_currentPage==='detail-po'?_currentPoId:null,i:i};}

function _pushNavState(){
  if(_navRestoring)return; // popstate yang menyetir — history sudah bergerak sendiri
  const prev=history.state;
  const poId=_currentPage==='detail-po'?_currentPoId:null;
  // Navigasi ke view yang sama (mis. showDetail dipanggil ulang setelah simpan)
  // tidak boleh menambah langkah back
  if(prev&&prev.page===_currentPage&&prev.poId===poId){history.replaceState(_navState(prev.i??_navDepth),'',location.href);return;}
  _navDepth=(prev&&typeof prev.i==='number'?prev.i:_navDepth)+1;
  history.pushState(_navState(_navDepth),'',location.href);
}

function initNavHistory(){
  _navDepth=0;
  history.replaceState(_navState(0),'',location.href);
  window.addEventListener('popstate',e=>{
    // Modal terbuka → back menutupnya dulu, bukan pindah halaman
    const openModal=document.querySelector('.modal-bg.open');
    if(openModal){
      openModal.classList.remove('open');
      history.pushState(_navState(_navDepth),'',location.href); // ganti langkah yang barusan terpakai
      return;
    }
    const st=e.state;
    if(!st||!st.page)return;
    _navDepth=typeof st.i==='number'?st.i:0;
    _navRestoring=true;
    try{
      if(st.page==='detail-po'&&st.poId)showDetail(st.poId);
      else nav(st.page);
    }finally{_navRestoring=false;}
    renderBackBtn();
  });
  renderBackBtn();
}

function goBack(){history.back();}

// Tombol back dipindah-pindahkan ke header halaman yang sedang aktif
function renderBackBtn(){
  let btn=document.getElementById('nav-back');
  if(!btn){
    btn=document.createElement('button');
    btn.id='nav-back';btn.className='btn bgh bsm';btn.type='button';
    btn.title='Kembali ke halaman sebelumnya';
    btn.onclick=goBack;
    btn.innerHTML='<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>';
  }
  if(_navDepth<1){btn.remove();return;} // belum ada tujuan mundur — sembunyikan
  const ph=document.querySelector('#page-'+_currentPage+' .ph');
  if(!ph)return;
  if(ph.firstElementChild!==btn)ph.prepend(btn);
  // Dorong blok aksi tetap di kanan, judul merapat ke tombol back
  const title=btn.nextElementSibling;
  if(title)title.style.marginRight='auto';
}

// ===== AUTOCOMPLETE (pengganti <datalist>) =====
// Datalist bawaan browser tidak konsisten (Safari/iPad sering tidak memfilter
// saat mengetik), jadi saran dirender sendiri: cocok di mana saja dalam nama,
// tidak peka huruf besar/kecil.
const _acState={};
function _acEsc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function acShow(input,listId,names,onPick){
  const list=document.getElementById(listId);if(!list)return;
  const q=input.value.trim().toLowerCase();
  let rows=[...new Set(names.filter(Boolean))];
  if(q){
    rows=rows.map(n=>{const l=n.toLowerCase();const i=l.indexOf(q);if(i<0)return null;
      const rank=i===0?0:(/\s/.test(l[i-1])?1:2);return{n,i,rank};}).filter(Boolean)
      .sort((a,b)=>a.rank-b.rank||a.n.localeCompare(b.n));
  }else rows=rows.sort((a,b)=>a.localeCompare(b)).map(n=>({n,i:-1}));
  rows=rows.slice(0,50);
  _acState[listId]={input,rows,on:-1,onPick};
  if(!rows.length){list.innerHTML='<div class="ac-empty">Tidak ada vendor yang cocok</div>';list.classList.add('open');return;}
  list.innerHTML=rows.map((r,k)=>{
    const txt=r.i<0?_acEsc(r.n):_acEsc(r.n.slice(0,r.i))+'<b>'+_acEsc(r.n.slice(r.i,r.i+q.length))+'</b>'+_acEsc(r.n.slice(r.i+q.length));
    return `<div class="ac-item" data-k="${k}" onmousedown="event.preventDefault();acPick('${listId}',${k})">${txt}</div>`;}).join('');
  list.classList.add('open');
}
function acHide(listId){const list=document.getElementById(listId);if(list){list.classList.remove('open');list.innerHTML='';}delete _acState[listId];}
function acPick(listId,k){
  const st=_acState[listId];if(!st||!st.rows[k])return;
  st.input.value=st.rows[k].n;const cb=st.onPick;acHide(listId);if(cb)cb(st.input.value);
}
function acKey(e,listId){
  const st=_acState[listId];const list=document.getElementById(listId);
  if(!st||!list||!list.classList.contains('open'))return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();if(!st.rows.length)return;
    st.on=e.key==='ArrowDown'?Math.min(st.on+1,st.rows.length-1):Math.max(st.on-1,0);
    list.querySelectorAll('.ac-item').forEach((el,k)=>el.classList.toggle('on',k===st.on));
    const cur=list.querySelector('.ac-item.on');if(cur)cur.scrollIntoView({block:'nearest'});
  }else if(e.key==='Enter'){
    if(st.on>=0){e.preventDefault();acPick(listId,st.on);}
  }else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();acHide(listId);}
}
function acVendorInvV(input){acShow(input,'ac-vendor-invv',getMaster().vendor.map(v=>v.nama),()=>loadInvVItems());}

// ===== PENGATURAN: LACAK PENGIRIMAN =====
// master.lacak_kirim===false → centang status kirim disembunyikan dan item
// otomatis "diterima" setelah deadline bila sudah ada invoice vendor (lihat syncTerimaOtomatis
// di po.js). Status kirim TETAP diisi karena arsip, status Selesai, cashback
// pass-through, dan laporan konsumsi bergantung padanya.
function lacakKirim(){const m=getMaster();return !m||m.lacak_kirim!==false;}
function applyKirimMode(){document.body.classList.toggle('no-kirim',!lacakKirim());}
function toggleLacakKirim(on){
  const cb=document.getElementById('set-lacak-kirim');
  if(!on&&!confirm('Matikan pelacakan pengiriman?\n\nItem yang sudah punya invoice vendor (lunas atau belum) akan otomatis ditandai "diterima dapur" begitu deadline-nya lewat (tanggal diterima = deadline), termasuk yang sudah ada sekarang. Berlaku untuk semua pengguna.')){if(cb)cb.checked=true;return;}
  const m=getMaster();m.lacak_kirim=on;
  const n=on?0:syncTerimaOtomatis();
  saveData(n?['master','po']:['master']);_rc.invalidate();applyKirimMode();
  addLog('pengaturan','Pengaturan','master','','Lacak pengiriman',on?'Dinyalakan':'Dimatikan · '+n+' item otomatis diterima');
  showToast(on?'Pelacakan pengiriman dinyalakan':'Pelacakan pengiriman dimatikan'+(n?' — '+n+' item ditandai diterima':''));
}

// ===== TAMPILAN ITEM INVOICE VENDOR "SESUAI NOTA" =====
// PO dibuat per hari (mis. Beras 160kg × 5 hari) tapi nota vendor sering satu
// baris (Beras 800kg). Data tetap disimpan per baris PO — wajib, karena
// invoice dapur ditagih harian & buildLookup memetakan 1 baris PO ↔ 1 invV —
// jadi penggabungan HANYA untuk tampilan/cetak: item dengan nama+satuan+harga
// (+konversi) sama digabung, qty dijumlah.
function groupInvVItems(items){
  const out=[];const map=new Map();
  (items||[]).forEach(i=>{
    const k=baseNama(i.nama)+'||'+(i.satuan||'').toLowerCase()+'||'+(parseFloat(i.harga_vendor)||0)+'||'+(i.konv||'');
    let g=map.get(k);
    if(!g){g={nama:baseNama(i.nama),satuan:i.satuan||'',harga_vendor:parseFloat(i.harga_vendor)||0,qty:0,_n:0,_hari:[]};map.set(k,g);out.push(g);}
    g.qty+=parseFloat(i.qty)||0;g._n++;
    const h=(i.hari||'').split(',')[0].trim();if(h&&!g._hari.includes(h))g._hari.push(h);
  });
  out.forEach(g=>{g.qty=Math.round(g.qty*1000)/1000;});
  return out;
}
function invVGrpLbl(g){
  if(g._n<2)return'';
  return g._hari.length===g._n?g._n+' hari: '+g._hari.map(h=>h.slice(0,3)).join(', '):g._n+' baris PO';
}

// Modal invoice dibuka dari tombol di baris item PO → centang item itu saja,
// beri sorotan, dan gulir ke barisnya. Cocokkan lewat id item permanen;
// item lama tanpa id dicocokkan lewat index PO (data-idx / data-merged-idxs).
function fokusItemInvoice(cbSel,itemId,idx){
  // itemId boleh satu id atau array id (mode pilih Detail PO). Mengembalikan
  // daftar id yang berhasil dicentang, supaya pemanggil bisa melaporkan yang
  // tidak ada di form (mis. sudah masuk invoice lain).
  const ids=Array.isArray(itemId)?itemId.filter(Boolean):(itemId?[itemId]:[]);
  if(!ids.length&&(idx==null||idx===''))return[];
  const cbs=[...document.querySelectorAll(cbSel)];
  const idsOf=cb=>[cb.dataset.itemId,...(cb.dataset.mergedItemIds||'').split(',')].filter(Boolean);
  const cocok=cb=>ids.length
    ?idsOf(cb).some(x=>ids.includes(x))
    :(cb.dataset.idx===String(idx)||(cb.dataset.mergedIdxs||'').split(',').includes(String(idx)));
  const target=cbs.filter(cocok);
  if(!target.length)return[];
  cbs.forEach(cb=>{cb.checked=target.includes(cb);});
  target.forEach(cb=>{const tr=cb.closest('tr');if(tr)tr.style.background='var(--ibg)';});
  const tr=target[0].closest('tr');if(tr)setTimeout(()=>tr.scrollIntoView({block:'center'}),50);
  const found=new Set();target.forEach(cb=>idsOf(cb).forEach(x=>found.add(x)));
  return ids.filter(x=>found.has(x));
}

// Setelah simpan dari modal: segarkan halaman yang SEDANG dibuka, jangan pindah.
// Dulu pakai "if(_currentPoId)showDetail(...)" — _currentPoId tetap terisi setelah
// keluar dari Detail PO, jadi simpan dari list Invoice Vendor/Dapur/Dashboard
// melempar user ke PO yang terakhir dibuka.
function segarkanHalamanAktif(){
  if(_currentPage==='detail-po'){if(_currentPoId)showDetail(_currentPoId);return;}
  if(_currentPage==='po-baru')return; // nav('po-baru') mereset form
  nav(_currentPage);
}
