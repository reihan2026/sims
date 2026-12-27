// ===== DATA LAYER =====
// arsip_ringkas, arsip_idx, users HARUS terdaftar di sini walau nilai awalnya
// kosong — sinkronisasi dari server di loadAllData cuma mengisi ulang key yang
// SUDAH ADA di objek ini (lihat Object.keys(_cache).forEach di bawah). Ketiga
// field ini dulu tidak terdaftar: datanya aman di server, tapi hilang dari
// tampilan di setiap sesi/tab baru kecuali sesi itu sendiri baru saja menulis
// ke salah satunya (yang mengisi _cache secara lokal, menutupi bug-nya).
const _cache={po:[],invv:[],invd:[],pov:[],rek:[],vendor_saya:[],master:{dapur:[],vendor:[]},log:[],periode:[],user:{nama:'',initial:''},arsip_ringkas:{},arsip_idx:[],users:{},ctr_invv:0,ctr_invd:0,ctr_pov:0};
// Ukuran dokumen sims/data yang SESUNGGUHNYA tersimpan di server — wajib
// kecualikan file_* karena key itu tidak pernah ditulis ke dokumen ini
// (saveFile menyimpannya ke collection sims_files terpisah, justru supaya
// tidak kena limit 1MB dokumen ini — lihat saveFile di bawah). Kalau file_*
// ikut dihitung, sekadar membuka satu lampiran invoice ("Lihat nota") bisa
// membuat indikator ini melompat ratusan KB dan memicu peringatan palsu,
// padahal dokumen aslinya di server sama sekali tidak berubah.
function _docSizeKB(){
  const o={};
  for(const k in _cache){if(!k.startsWith('file_'))o[k]=_cache[k];}
  return Math.round(JSON.stringify(o).length/1024);
}
// true setelah isi sims/data dari server (atau cache offline lengkap) masuk ke
// _cache. Sebelum itu _cache masih kosong — menyimpan apa pun saat itu menimpa
// data di server dengan array kosong. Kejadian nyata 26 Nov 2026: addLog dari
// halaman Export Kopra di tab yang datanya belum termuat menimpa seluruh log
// aktivitas menjadi 1 entri. saveData & _flushSave menolak menulis sampai true.
let _dataLoaded=false;
// true sejak data server pertama kali masuk dan tidak pernah kembali false.
// loadAllData dipanggil lagi setelah restore gagal: _dataLoaded sementara false,
// tetapi _cache dan _dirty sudah berisi data nyata yang tidak boleh dibuang.
let _pernahMuat=false;
function loadAllData(){
  _dataLoaded=false;
  return new Promise((resolve)=>{
    // Unsubscribe any existing listener first
    if(_snapshotUnsub){_snapshotUnsub();_snapshotUnsub=null;}

    let resolved=false;
    _revAkhir=0;_snapTunda=null;
    const terima=snap=>{
        // Muat ulang setelah restore gagal: buang edit yang ditolak, buka kunci,
        // lalu gabungkan snapshot ini — semuanya sinkron, tanpa celah untuk edit.
        if(_restoreLock==='muat')_rsSelesaiMuat();
        if(_restoreLock)return; // data dimuat ulang utuh setelah restore selesai/gagal
        // Transaksi sedang berjalan: tunda. Hasil transaksi masuk ke _cache lebih
        // dulu, baru snapshot ini — kalau dibalik, perubahan lokal yang sedang
        // dikirim bisa terbaca sebagai perubahan pengguna lain.
        if(_saving&&resolved){_snapTunda=()=>terima(snap);return;}

        // Perubahan server DIGABUNG ke _cache (lihat js/gabung.js), jadi edit
        // lokal yang belum tersimpan dan pembayaran baru sama-sama bertahan.
        // null = snapshot lebih tua dari hasil simpan terakhir tab ini.
        const berubah=snap.exists?_terapkanServer(snap.data()):false;
        if(berubah===null)return;
        // Gema simpanan sendiri: isinya sudah ada di _cache, tidak perlu render ulang
        if(resolved&&!berubah){_hideOfflineBanner();return;}
        _dataLoaded=true;_pernahMuat=true;

        // Auto-fix counter from existing data
        const fixCtr=(invArr,key,prefix)=>{
          const maxN=(invArr||[]).reduce((mx,iv)=>{
            const m=iv.no?.match(new RegExp(prefix+'(\\d+)'));
            return m?Math.max(mx,parseInt(m[1])):mx;
          },0);
          if(maxN>(_cache[key]||0))_cache[key]=maxN;
        };
        fixCtr(_cache.invv,'ctr_invv','INV-V-');
        fixCtr(_cache.invd,'ctr_invd','INV-D-');

        // Auto-fix invoices stuck in 'belum' despite being fully paid
        let statusFixed=0;
        (_cache.invv||[]).forEach(iv=>{
          const paid=(iv.payments||[]).reduce((s,p)=>s+p.jumlah,0);
          const retur=(iv.returs||[]).reduce((s,r)=>s+r.val,0);
          const netTotal=Math.max(0,(iv.total||0)-retur);
          if(iv.bayar_status!=='lunas'){
            if(paid>=netTotal&&netTotal>0){iv.bayar_status='lunas';statusFixed++;}
          }else if(paid<netTotal&&netTotal>0){
            // Arah sebaliknya: tagihan direvisi naik setelah dibayar. Tanpa ini
            // invoice tetap "lunas", tombol Rekam bayar tidak muncul, dan
            // kekurangannya hilang dari utang vendor. Passthrough dikecualikan —
            // syncPassthroughInvV memang menandainya lunas tanpa pembayaran.
            const isPT=(_cache.invd||[]).some(d=>d.type==='passthrough'&&d.pt_inv_id===iv.id);
            if(!isPT){iv.bayar_status='belum';statusFixed++;}
          }
        });
        (_cache.invd||[]).forEach(id=>{
          if(id.terima_status!=='lunas'){
            const recv=(id.payments||[]).reduce((s,p)=>s+p.jumlah,0);
            if(recv>=(id.total||0)&&id.total>0){id.terima_status='lunas';statusFixed++;}
          }
        });
        if(statusFixed>0){saveData(['invv','invd']);console.log(`[SIMS] Auto-fixed ${statusFixed} invoice statuses`);}

        // Backfill kode permanen (item.id) untuk item PO yang belum punya.
        // Ini LANGKAH 1 dari perbaikan idx-basi — murni menambah field baru,
        // TIDAK mengubah field apa pun yang sudah ada, dan belum mengubah
        // logika pencocokan invoice mana pun. Item yang sudah punya id tidak
        // disentuh. Tujuannya: begitu langkah berikutnya (pencocokan via id)
        // dikerjakan, semua item lama sudah siap dipakai — tidak perlu migrasi
        // dadakan saat itu.
        let itemIdBackfilled=0;
        (_cache.po||[]).forEach(po=>{
          (po.items||[]).forEach(item=>{
            if(!item.id){item.id=_newItemId();itemIdBackfilled++;}
          });
        });
        if(itemIdBackfilled>0){saveData(['po']);console.log(`[SIMS] Backfilled ${itemIdBackfilled} item.id (kode permanen item PO)`);}

        // Dedup vendor_saya by nama (keep first occurrence per name)
        if((_cache.vendor_saya||[]).length>0){
          const seen=new Set();const before=_cache.vendor_saya.length;
          _cache.vendor_saya=_cache.vendor_saya.filter(v=>{if(seen.has(v.nama))return false;seen.add(v.nama);return true;});
          if(_cache.vendor_saya.length<before){saveData(['vendor_saya']);console.log(`[SIMS] Deduped vendor_saya: ${before}→${_cache.vendor_saya.length}`);}
        }

        _rc.invalidate();
        if(typeof applyKirimMode==='function')applyKirimMode();

        // Save to localStorage for offline fallback
        try{localStorage.setItem('sims_cache',JSON.stringify({data:{po:_cache.po,invv:_cache.invv,invd:_cache.invd,rek:_cache.rek,master:_cache.master},saved:new Date().toISOString()}));}catch(e){}

        // Detect concurrent edit from another user
        if(_dirty.size>0&&resolved){_showConcurrentWarning();}

        // Cek ukuran begitu data dimuat — jangan tunggu sampai ada yang
        // mencoba menyimpan baru ketahuan dokumennya sudah penuh.
        const sizeKB=_docSizeKB();
        if(sizeKB>900)_showSizeWarning(sizeKB);else _hideSizeWarning();

        _hideOfflineBanner();

        if(!resolved){
          // First snapshot — resolve the promise (used by initial login flow)
          resolved=true;
          resolve();
        } else {
          // Subsequent snapshots — re-render active page if not in middle of editing
          _reRenderActivePage();
        }
    };
    _snapshotUnsub=db.collection('sims').doc('data').onSnapshot(
      {includeMetadataChanges:false},
      terima,
      err=>{
        console.error('[SIMS] onSnapshot error:',err);
        // Try to load from localStorage as read-only fallback
        try{
          const cached=localStorage.getItem('sims_cache');
          if(cached){
            const{data,saved}=JSON.parse(cached);
            // Tanpa cadangan, kunci restore tetap terpasang: datanya memang belum termuat
            if(_restoreLock==='muat')_rsSelesaiMuat();
            // Hanya kalau server belum sempat termuat: menimpa _cache yang sudah
            // berisi data server dengan salinan lama akan terbaca sebagai edit.
            // _dasar ikut diisi supaya yang terkirim nanti cuma perubahan nyata.
            if(!_pernahMuat)Object.keys(data).forEach(k=>{if(data[k]===undefined)return;_cache[k]=data[k];_dasar[k]=stripUndefined(data[k]);});
            _showOfflineBanner(saved);_dataLoaded=true;
          }
        }catch(e){}
        if(!resolved){resolved=true;resolve();}
      }
    );
  });
}

function _showOfflineBanner(saved){
  let b=document.getElementById('offline-banner');
  if(!b){b=document.createElement('div');b.id='offline-banner';b.style.cssText='position:fixed;top:0;left:0;right:0;z-index:9999;background:#c0392b;color:#fff;font-size:12px;font-weight:600;padding:7px 16px;text-align:center;display:flex;align-items:center;justify-content:center;gap:10px';document.body.prepend(b);}
  const tgl=saved?new Date(saved).toLocaleString('id-ID',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'tidak diketahui';
  b.innerHTML=`Koneksi terputus — menampilkan data offline per ${tgl}. Perubahan tidak bisa disimpan. <button onclick="this.closest('#offline-banner').remove()" style="background:rgba(255,255,255,0.25);border:none;color:#fff;padding:2px 8px;border-radius:4px;cursor:pointer;font-size:11px">✕</button>`;
}
function _hideOfflineBanner(){const b=document.getElementById('offline-banner');if(b)b.remove();}
// Dokumen Firestore ini punya batas keras 1024 KB. Indikator kecil di pojok
// kiri bawah gampang terlewat — pernah kejadian dokumen kepenuhan tanpa
// disadari, simpan gagal berulang-ulang, dan satu invoice hilang total karena
// tabnya keburu ditutup sebelum tersimpan. Banner ini tidak bisa dilewatkan.
function _showSizeWarning(sizeKB){
  let b=document.getElementById('size-banner');
  if(!b){b=document.createElement('div');b.id='size-banner';b.style.cssText='position:fixed;top:0;left:0;right:0;z-index:9997;background:#c0392b;color:#fff;font-size:12px;font-weight:600;padding:7px 16px;text-align:center;display:flex;align-items:center;justify-content:center;gap:10px';document.body.prepend(b);}
  b.innerHTML=`⚠ Dokumen data hampir penuh — ~${sizeKB} KB dari batas 1024 KB. Penyimpanan bisa mulai gagal. Hubungi admin untuk arsipkan data lama. <button onclick="this.closest('#size-banner').remove()" style="background:rgba(255,255,255,0.25);border:none;color:#fff;padding:2px 8px;border-radius:4px;cursor:pointer;font-size:11px">✕</button>`;
}
function _hideSizeWarning(){const b=document.getElementById('size-banner');if(b)b.remove();}
// Cegah tab ditutup/reload sementara ada perubahan yang belum sampai ke
// server — penyebab langsung invoice yang hilang tanpa jejak kemarin. Ini
// menjaring semua sebab gagal simpan (dokumen penuh, jaringan putus, dll),
// bukan cuma satu skenario spesifik.
window.addEventListener('beforeunload',e=>{
  if(_restoreLock==='selesai')return; // isi tab ini sudah usang, harus dimuat ulang
  if(_dirty.size>0||_saving||_restoreLock==='jalan'){e.preventDefault();e.returnValue='';}
});
let _concurrentWarnTimer=null;
function _showConcurrentWarning(){
  if(document.getElementById('concurrent-banner'))return;
  const b=document.createElement('div');b.id='concurrent-banner';b.style.cssText='position:fixed;top:0;left:0;right:0;z-index:9998;background:#e67e22;color:#fff;font-size:12px;font-weight:600;padding:7px 16px;text-align:center;display:flex;align-items:center;justify-content:center;gap:10px';
  b.innerHTML='Ada perubahan masuk dari pengguna lain. Tunggu status ✓ Tersimpan sebelum reload. <button onclick="this.closest(\'#concurrent-banner\').remove()" style="background:rgba(255,255,255,0.25);border:none;color:#fff;padding:2px 8px;border-radius:4px;cursor:pointer;font-size:11px">✕</button>';
  document.body.prepend(b);
  if(_concurrentWarnTimer)clearTimeout(_concurrentWarnTimer);
  _concurrentWarnTimer=setTimeout(()=>{const el=document.getElementById('concurrent-banner');if(el)el.remove();},8000);
}

function _reRenderActivePage(){
  // Don't interrupt if a modal is open
  const anyModalOpen=document.querySelector('.modal-bg[style*="flex"]')||document.querySelector('.modal-bg.open');
  if(anyModalOpen)return;
  // Re-render current page silently
  try{
    if(_currentPage==='dash')renderDashboard();
    else if(_currentPage==='daftar-po')renderDaftar();
    else if(_currentPage==='inv-vendor')renderInvV();
    else if(_currentPage==='inv-dapur')renderInvD();
    else if(_currentPage==='cashflow')renderCashflow();
    else if(_currentPage==='rekening')renderRekening();
    // detail PO: re-render only if not in edit state
    else if(_currentPage==='detail-po'&&_currentPoId)showDetail(_currentPoId);
    renderPOShortcut();
  }catch(e){console.error('[SIMS] re-render error:',e);}
}


// Strip undefined values — Firebase rejects them
function stripUndefined(obj){
  if(Array.isArray(obj))return obj.map(stripUndefined);
  if(obj&&typeof obj==='object'){const r={};Object.keys(obj).forEach(k=>{if(obj[k]!==undefined)r[k]=stripUndefined(obj[k]);});return r;}
  return obj;
}

function _pgBar(pgKey,pgFn,pg,pgTotal,total){
  if(pgTotal<=1)return'';
  const start=pg*PG_SIZE+1;const end=Math.min((pg+1)*PG_SIZE,total);
  return`<div style="display:flex;align-items:center;justify-content:center;gap:10px;padding:10px 0;font-size:12px;color:var(--t2)">
    <button class="btn bsm" onclick="${pgFn}(-1)" ${pg===0?'disabled':''}>← Prev</button>
    <span style="font-family:var(--mn)">${start}–${end} dari ${total}</span>
    <button class="btn bsm" onclick="${pgFn}(1)" ${pg>=pgTotal-1?'disabled':''}>Next →</button>
  </div>`;
}
function pgInvV(d){_pg.invv=Math.max(0,_pg.invv+d);renderInvV();}
function pgInvD(d){_pg.invd=Math.max(0,_pg.invd+d);renderInvD();}
function pgDaftar(d){_pg.daftar=Math.max(0,_pg.daftar+d);renderDaftar();}
function _rekonKeys(){try{return new Set(JSON.parse(localStorage.getItem('sims_rekon')||'[]'));}catch(e){return new Set();}}
function _rekonKey(p){return p.id||(p.dir+'|'+p.no+'|'+p.tgl+'|'+p.jumlah);}
function toggleRekon(key){const s=_rekonKeys();if(s.has(key))s.delete(key);else s.add(key);localStorage.setItem('sims_rekon',JSON.stringify([...s]));renderCashflow();}

// ===== BATCH FIREBASE WRITE =====
// Collects all changes within 300ms window, sends as single write
const _dirty=new Set();
let _saveTimer=null;
let _saving=false;
// ''|'jalan'|'muat'|'selesai' — selama terisi, saveData/_flushSave/_tulisServer
// tidak menulis apa pun supaya _cache lama tidak menimpa hasil restore
// (js/restore.js). 'muat' = restore gagal, menunggu data server dimuat ulang.
let _restoreLock='';
// Salinan _cache saat kunci dipasang (js/restore.js) = batas edit yang sah. Edit
// sesudahnya ditolak saveData tetapi sudah mengubah _cache. Isi server yang masuk
// dari transaksi yang masih berjalan digabung ke salinan ini dengan dasar yang
// sama seperti ke _cache, supaya hasilnya tidak terbalik saat salinan dipakai.
let _isiKunci=null;
function _gabungKeKunci(k,dasar,server){
  if(_isiKunci&&_isiKunci[k]!==undefined)_isiKunci[k]=stripUndefined(gabung3(dasar,_isiKunci[k],server,k,[]));
}
// Sengaja tanpa e.tolak: percobaan bayar SEBELUMNYA dengan ID operasi yang sama
// mungkin sudah masuk, jadi form harus tetap menyimpan ID itu untuk diulang.
function _cekRestore(){
  if(_restoreLock==='muat')throw new Error('Data sedang dimuat ulang setelah restore gagal — tidak ada yang ditulis');
  if(_restoreLock)throw new Error('Restore backup sedang berjalan — tidak ada yang ditulis');
}
let _snapshotUnsub=null; // onSnapshot unsubscribe handle
let _snapTunda=null;     // snapshot yang datang saat transaksi berjalan
let _revAkhir=0;         // sims/data.simpan_rev terakhir yang sudah masuk _cache
let _antreanTulis=Promise.resolve(); // satu transaksi pada satu waktu per tab
const _dasar=stripUndefined(_cache); // isi server terakhir yang dikenal, per key
let _currentPage='dash'; // track active page for selective re-render
const _pg={invv:0,invd:0,daftar:0};
const _pgHash={invv:'',invd:'',daftar:''};
const PG_SIZE=20;
let _rekonMode=false;
let _logShowAll=false;

function saveData(keys){
  if(!_currentUser)return;
  if(_restoreLock){
    console.warn('[SIMS] saveData ditolak — restore sedang berjalan:',keys);
    if(typeof showToast==='function')showToast(_restoreLock==='muat'?'Data sedang dimuat ulang setelah restore gagal — perubahan TIDAK disimpan. Tunggu sebentar lalu ulangi.':'Restore sedang berjalan — perubahan TIDAK disimpan.',true);
    return;
  }
  if(!_dataLoaded){
    console.warn('[SIMS] saveData ditolak — data belum termuat dari server:',keys);
    if(typeof showToast==='function')showToast('Data SIMS belum selesai dimuat — perubahan TIDAK disimpan. Tunggu sebentar lalu ulangi.',true);
    return;
  }
  // Pelacakan kirim dimatikan → item ber-invoice vendor yang deadline-nya
  // lewat ikut "diterima". Dijalankan di sini (satu titik) supaya invoice
  // yang dibuat lewat jalur mana pun (form, scan, split, edit) ikut terjaring.
  if(keys&&(keys.includes('invv')||keys.includes('po'))&&typeof syncTerimaOtomatis==='function'&&syncTerimaOtomatis()>0&&!keys.includes('po'))keys=[...keys,'po'];
  // Export Kopra: invoice baru/berubah mungkin pasangan transfer yang menunggu invoice
  if(keys&&(keys.includes('invv')||keys.includes('invd'))&&typeof kopraCekMenungguNanti==='function')kopraCekMenungguNanti();
  // Mark keys as dirty
  (keys||Object.keys(_cache)).forEach(k=>{
    if(k.startsWith('file_'))return;// files handled separately
    _dirty.add(k);
  });
  // Debounce: reset timer on each call, fire after 300ms of silence
  if(_saveTimer)clearTimeout(_saveTimer);
  _saveTimer=setTimeout(_flushSave,300);
}

function _setSaveStatus(msg,color){
  const el=document.getElementById('save-status');
  if(el){el.textContent=msg;el.style.color=color||'var(--t3)';}
}

// Gabungkan isi server ke _cache. false = tidak ada yang baru, null = basi.
function _terapkanServer(d){
  const rev=d.simpan_rev||0;
  if(rev<_revAkhir)return null;
  _revAkhir=rev;
  let berubah=false;
  Object.keys(_cache).forEach(k=>{
    if(k.startsWith('file_')||d[k]===undefined||_samaIsi(d[k],_dasar[k]))return;
    const baru=stripUndefined(d[k]);
    _cache[k]=stripUndefined(gabung3(_dasar[k],_cache[k],baru,k,[]));
    _gabungKeKunci(k,_dasar[k],baru);
    _dasar[k]=baru;berubah=true;
  });
  Object.keys(d).forEach(k=>{if(k.startsWith('file_'))_cache[k]=d[k];});
  if(berubah)_rc.invalidate();
  return berubah;
}

// Penolakan pasti dari dalam mutasi: tidak ada yang tertulis. Error lain
// (jaringan, dll) artinya hasil simpan BELUM PASTI.
function _tolak(pesan){const e=new Error(pesan);e.tolak=true;return e;}

// SATU-SATUNYA jalan menulis sims/data (kecuali restore, js/restore.js, yang
// mengunci jalur ini dan menunggu antreannya habis lebih dulu). Semua key kotor + `kunci` dibaca ulang
// dari server di dalam transaksi, digabung, lalu ditulis bersama. `mutasi(d)`
// (opsional) mengubah draf d dan boleh dijalankan ulang oleh Firestore saat ada
// tabrakan, jadi hanya boleh menyentuh d dan harus aman diulang (id stabil).
function _tulisServer(kunci,mutasi){
  // Ditolak saat diminta, bukan diantrekan sampai restore selesai
  try{_cekRestore();}catch(e){return Promise.reject(e);}
  const p=_antreanTulis.then(()=>_tulisServerInti(kunci||[],mutasi));
  _antreanTulis=p.catch(()=>{});
  return p;
}
async function _tulisServerInti(kunci,mutasi){
  _cekRestore(); // sudah mengantre sebelum restore dimulai; _dirty belum disentuh
  if(!_currentUser)throw _tolak('Sesi berakhir — masuk lagi lalu ulangi.');
  if(!_dataLoaded)throw _tolak('Data SIMS belum selesai dimuat — tunggu sebentar lalu ulangi.');
  const kotor=[..._dirty],semua=[...new Set([...kotor,...kunci])];
  if(!semua.length)return undefined;
  if(_saveTimer){clearTimeout(_saveTimer);_saveTimer=null;}
  _dirty.clear();_saving=true;
  const dasar={},lokal={};
  semua.forEach(k=>{dasar[k]=_dasar[k];lokal[k]=stripUndefined(_cache[k]);});
  let dibaca=null;
  try{
    const ref=db.collection('sims').doc('data');
    const r=await db.runTransaction(async tx=>{
      const snap=await tx.get(ref);
      const server=snap.exists?snap.data():{};
      dibaca=server;
      const d={},konflik=[];
      semua.forEach(k=>{
        const s=server[k];
        d[k]=stripUndefined(s===undefined?lokal[k]:kotor.includes(k)?gabung3(dasar[k],lokal[k],s,k,konflik):s);
      });
      const hasil=mutasi?mutasi(d):undefined;
      const payload={};
      semua.forEach(k=>{if(d[k]!==undefined){d[k]=stripUndefined(d[k]);if(!_samaIsi(d[k],server[k]))payload[k]=d[k];}});
      let rev=server.simpan_rev||0;
      if(Object.keys(payload).length){
        payload.simpan_rev=++rev;
        // mergeFields, BUKAN merge:true. merge:true menggabungkan isi map secara
        // dalam, jadi kunci yang dihapus di lokal (mis. arsip_ringkas['2026-11']
        // setelah PO terakhirnya dikembalikan dari arsip) tidak pernah terhapus di
        // server — insiden 2026-12-21: ringkasan PO 201126 tertinggal dan laporan
        // menghitungnya dua kali. mergeFields menimpa tiap field tingkat atas yang
        // ditulis secara utuh dan tidak menyentuh field lain.
        tx.set(ref,payload,{mergeFields:Object.keys(payload)});
      }
      return{hasil,d,rev,konflik};
    });
    _revAkhir=Math.max(_revAkhir,r.rev);
    let dariLain=false;
    semua.forEach(k=>{
      if(r.d[k]===undefined)return;
      if(!_samaIsi(lokal[k],r.d[k]))dariLain=true;
      // Pengguna mungkin mengedit lagi selama transaksi berjalan — pertahankan
      if(!_samaIsi(_cache[k],r.d[k]))_cache[k]=stripUndefined(gabung3(lokal[k],_cache[k],r.d[k],k,[]));
      _gabungKeKunci(k,lokal[k],r.d[k]);
      _dasar[k]=r.d[k];
    });
    if(dariLain){_rc.invalidate();if(!mutasi)_reRenderActivePage();}
    if(r.konflik.length){
      console.warn('[SIMS] Perubahan bentrok dengan pengguna lain:',r.konflik);
      if(r.konflik.some(x=>x.jenis!=='nilai'))showToast('Data yang Anda ubah/hapus juga diubah pengguna lain — periksa lagi hasilnya.',true);
    }
    return r.hasil;
  }catch(e){
    kotor.forEach(k=>_dirty.add(k));
    if(_dirty.size&&!_saveTimer)_saveTimer=setTimeout(_flushSave,2000);
    // Ditolak karena isi server berbeda → tampilkan isi server itu sekarang
    if(e.tolak&&dibaca)_terapkanServer(dibaca);
    throw e;
  }finally{
    _saving=false;
    const f=_snapTunda;_snapTunda=null;
    if(f)try{f();}catch(e){console.error('[SIMS] snapshot tertunda:',e);}
  }
}
// Batas tunggu untuk form. Transaksinya sendiri tetap berjalan; mengulang dengan
// ID operasi yang sama aman karena antre di belakangnya.
function _batasWaktu(p,ms){
  return Promise.race([p,new Promise((_,tolak)=>setTimeout(()=>tolak(new Error('Server belum menjawab')),ms||30000))]);
}

async function _flushSave(){
  if(_saveTimer){clearTimeout(_saveTimer);_saveTimer=null;}
  if(!_currentUser||_dirty.size===0)return;
  if(_restoreLock)return; // _dirty dipertahankan, dilanjutkan kalau restore gagal
  if(!_dataLoaded){console.warn('[SIMS] _flushSave ditolak — data belum termuat');if(!_pernahMuat)_dirty.clear();return;}
  _setSaveStatus('⟳ Menyimpan...','var(--wn)');
  try{
    await _tulisServer([]);
    _statusTersimpan();
  }catch(e){
    console.error('Firebase save error:',e);
    _setSaveStatus('✕ Gagal simpan','var(--dn)');
  }
}
function _statusTersimpan(){
    // _docSizeKB() mengecualikan file_* — lihat definisinya di atas. Riwayat:
    // indikator ini SEMPAT sengaja dibuat menghitung file_* (2026-08-28) karena
    // saat itu lampiran memang masih ikut tertulis ke dokumen ini dan
    // pengecualian lama membuat indikator salah menunjukkan "933 KB aman"
    // padahal dokumen sungguhan sudah 1.166 KB. Sejak lampiran dipindah ke
    // collection sims_files terpisah (lihat saveFile), file_* TIDAK PERNAH lagi
    // masuk ke payload yang ditulis ke sini — menghitungnya di sini jadi salah
    // arah lagi, kebalikan dari masalah asalnya: false alarm, bukan false safe.
    const sizeKB=_docSizeKB();
    const sizeColor=sizeKB>900?'var(--dn)':sizeKB>700?'var(--wn)':'var(--ac)';
    _setSaveStatus(`✓ Tersimpan · ~${sizeKB} KB / 1024 KB`,sizeColor);
    setTimeout(()=>_setSaveStatus(`✓ Tersimpan · ~${sizeKB} KB`,sizeKB>700?sizeColor:'var(--t3)'),2000);
    if(sizeKB>900)_showSizeWarning(sizeKB);else _hideSizeWarning();
    const cb=document.getElementById('concurrent-banner');if(cb)cb.remove();
}

// Force immediate save — call before critical operations
async function flushNow(){
  _cekRestore(); // pemanggil melanjutkan dengan tulisan lain, jadi jangan diam-diam lolos
  if(_saveTimer){clearTimeout(_saveTimer);_saveTimer=null;}
  await _antreanTulis; // transaksi yang sedang berjalan mungkin membawa perubahan kita
  if(_dirty.size>0)await _flushSave();
}
const ST={g:(k,d)=>_cache[k]!==undefined?_cache[k]:d,s:(k,v)=>{_cache[k]=v;saveData([k]);}};
const getPOs=()=>_cache.po;
const setPOs=d=>{_cache.po=d;_rc.invalidate();saveData(['po']);};
const getMaster=()=>_cache.master;
const setMaster=m=>{_cache.master=m;saveData(['master']);};
const getReks=()=>_cache.rek;
const setReks=d=>{_cache.rek=d;saveData(['rek']);};
const getInvV=()=>_cache.invv;
const setInvV=d=>{_cache.invv=d;_rc.invalidate();saveData(['invv']);};
const getInvD=()=>_cache.invd;
const setInvD=d=>{_cache.invd=d;_rc.invalidate();saveData(['invd']);};
const getPOVs=()=>_cache.pov||[];
const setPOVs=d=>{_cache.pov=d;saveData(['pov']);};
const getVendorSaya=()=>_cache.vendor_saya||[];
const setVendorSaya=d=>{_cache.vendor_saya=d;saveData(['vendor_saya']);};
// Periode laporan — kumpulan PO yang ditutup-buku bersama. Tutup buku di sini
// mengikuti siklus PO (biasanya tiap 4 PO), bukan bulan kalender.
const getPeriode=()=>_cache.periode||[];
const setPeriode=d=>{_cache.periode=d;saveData(['periode']);};
function nextCtrPOV(){_cache.ctr_pov=(_cache.ctr_pov||0)+1;saveData(['ctr_pov']);return String(_cache.ctr_pov).padStart(3,'0');};

// Batch setter — update multiple keys at once, single Firebase write
function setBatch(updates){
  Object.entries(updates).forEach(([k,v])=>{_cache[k]=v;});
  // Invalidate if any key affects render cache
  if(updates.invv||updates.invd||updates.po)_rc.invalidate();
  saveData(Object.keys(updates));
}

function nextInvNo(type){
  const key=type==='v'?'ctr_invv':'ctr_invd';
  const prefix=type==='v'?'INV-V-':'INV-D-';
  const arr=type==='v'?getInvV():getInvD();
  const maxN=arr.reduce((mx,iv)=>{const m=(iv.no||'').match(new RegExp(prefix+'(\\d+)'));return m?Math.max(mx,parseInt(m[1])):mx;},_cache[key]||0);
  _cache[key]=maxN+1;
  saveData([key]);
  return prefix+String(_cache[key]).padStart(3,'0');
}
// Kompres gambar agar muat di 1 dokumen Firestore (<1MB). PDF & non-gambar dibiarkan apa adanya.
// Tidak dipakai untuk logo (kop) yang perlu tetap PNG — hanya untuk lampiran nota.
function compressImageForStore(dataUrl){
  return new Promise(resolve=>{
    if(typeof dataUrl!=='string'||!dataUrl.startsWith('data:image')){resolve(dataUrl);return;}
    const TARGET=950*1024; // sisakan ruang dari batas ~1MB Firestore
    if(dataUrl.length<=TARGET){resolve(dataUrl);return;}
    const img=new Image();
    img.onload=()=>{
      let maxDim=1600;
      const steps=[0.8,0.7,0.6,0.5,0.4];
      for(let a=0;a<steps.length;a++){
        const scale=Math.min(1,maxDim/Math.max(img.width,img.height));
        const w=Math.max(1,Math.round(img.width*scale)),h=Math.max(1,Math.round(img.height*scale));
        const c=document.createElement('canvas');c.width=w;c.height=h;
        c.getContext('2d').drawImage(img,0,0,w,h);
        const out=c.toDataURL('image/jpeg',steps[a]);
        if(out.length<=TARGET||a===steps.length-1){resolve(out);return;}
        maxDim=Math.round(maxDim*0.8);
      }
      resolve(dataUrl);
    };
    img.onerror=()=>resolve(dataUrl);
    img.src=dataUrl;
  });
}

// File storage — separate Firestore collection to avoid 1MB main doc limit.
// Melempar error kalau gagal simpan (mis. file > batas Firestore) — pemanggil WAJIB await + tangani,
// dan jangan set file_key sebelum ini sukses. Cache diisi hanya setelah tersimpan.
const saveFile=async(key,dataUrl)=>{
  if(_currentUser){
    if(typeof dataUrl==='string'&&dataUrl.length>1000*1024)
      throw new Error('File terlalu besar ('+Math.round(dataUrl.length/1024)+' KB, maksimal ~1 MB). Coba foto/scan dengan resolusi lebih kecil.');
    await db.collection('sims_files').doc(key).set({data:dataUrl});
  }
  _cache['file_'+key]=dataUrl;
};
const getFile=k=>_cache['file_'+k]||null;
const loadFile=async(key)=>{
  if(_cache['file_'+key])return _cache['file_'+key];
  try{const s=await db.collection('sims_files').doc(key).get();if(s.exists){_cache['file_'+key]=s.data().data;return _cache['file_'+key];}}
  catch(e){console.error('loadFile:',e);}
  return null;
};
async function backupData(){
  // log & arsip_* wajib ikut: tanpa log jejak audit hilang saat restore, tanpa
  // arsip_ringkas laporan periode terarsip jadi kosong setelah restore.
  // Sejak 2026-12-22 konsumsi arsip (sims/akons_*) dan log lama (sims/log_*)
  // ada di dokumen terpisah — ikut dibaca ke backup sebagai akons & log_lama.
  const akons={},log_lama={};
  try{
    for(const p of Object.keys(_cache.arsip_ringkas||{})){
      if(!(_cache.arsip_ringkas[p]||{}).kons_ver)continue;
      const s=await db.collection('sims').doc('akons_'+p).get();if(s.exists)akons[p]=s.data();
    }
    const si=await db.collection('sims').doc('log_idx').get();
    for(const b of ((si.exists&&si.data().bulan)||[])){
      const s=await db.collection('sims').doc('log_'+b).get();if(s.exists)log_lama[b]=s.data().entries||[];
    }
  }catch(e){
    console.error('backup dokumen tambahan:',e);
    if(!confirm('Konsumsi arsip / log lama gagal dibaca ('+e.message+').\n\nTetap download backup tanpa keduanya?'))return;
  }
  const data={akons,log_lama,po:getPOs(),invv:getInvV(),invd:getInvD(),pov:getPOVs(),rek:getReks(),vendor_saya:getVendorSaya(),master:getMaster(),log:_cache.log||[],arsip_ringkas:_cache.arsip_ringkas||{},arsip_idx:_cache.arsip_idx||[],periode:getPeriode(),users:_cache.users||{},ctr_invv:_cache.ctr_invv,ctr_invd:_cache.ctr_invd,ctr_pov:_cache.ctr_pov,exported:new Date().toISOString(),ver:'8'};
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='SIMS-backup-'+today()+'.json';a.click();localStorage.setItem('sims_last_backup',new Date().toISOString());showToast('Backup berhasil didownload!');
}
// restoreData() ada di js/restore.js
