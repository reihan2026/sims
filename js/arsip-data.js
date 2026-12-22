// ===== ARSIP DATA — pembangun ringkasan =====
// Fungsi murni: tidak menyentuh _cache, tidak menulis Firestore.
// Semua agregat yang dibutuhkan laporan setelah PO dipindah ke sims_arsip/{periode}.

// Aturan arsip (sejak 2026-12-07): per PO, bukan per bulan. PO layak diarsip
// begitu TUTUP PENUH (lihat poTutupPenuh) dan tanggal PO-nya sudah lebih dari
// ARSIP_HARI hari lalu. Tetap dikelompokkan per bulan (sims_arsip/{YYYY-MM});
// satu bulan boleh diarsip bertahap — jalankanArsip menggabungkan ke dokumen
// arsip yang sudah ada dan menghitung ulang ringkasannya, dan semua laporan
// menjumlahkan ringkasan arsip + data hidup, jadi bulan setengah-terarsip aman.
// Riwayat: 3 bulan → 2 bulan (2026-08-28) → per PO 21 hari (2026-12-07), karena
// sejak PO harian (Nov 2026) satu minggu PO ≈ 100 KB dan ambang 2 bulan
// menahan ±12 minggu data — melewati batas 1 MB dokumen sims/data.
const ARSIP_HARI=21;
// Batas aman satu dokumen sims_arsip/{periode} (batas Firestore 1024 KB).
const ARSIP_DOC_MAKS_KB=950;

// Tanggal batas: PO dengan date < tanggal ini (YYYY-MM-DD) boleh diarsip.
function arsipBatasTanggal(hariIni){
  const d=new Date((hariIni||today())+'T00:00:00Z');
  d.setUTCDate(d.getUTCDate()-ARSIP_HARI);
  return d.toISOString().substring(0,10);
}

// PO tutup penuh = semua item diterima, semua invV lunas, semua invD lunas.
// Hanya PO tutup yang boleh diarsip — yang masih berjalan tetap butuh diedit.
function poTutupPenuh(po,invvs,invds){
  // Item yang dibatalkan dikecualikan — kalau tidak, item batal yang
  // status_kirim-nya bukan 'diterima' akan memblokir arsip PO ini selamanya.
  const items=aktifItems(po);
  if(!items.length)return false;
  if(!items.every(i=>i.status_kirim==='diterima'))return false;
  const vs=invvs.filter(v=>v.po_id===po.id);
  const ds=invds.filter(d=>d.po_id===po.id);
  if(!vs.every(v=>v.bayar_status==='lunas'))return false;
  if(!ds.every(d=>d.terima_status==='lunas'))return false;
  return true;
}

// Kelompokkan PO yang layak arsip per periode 'YYYY-MM' (berdasarkan po.date).
function periodeLayakArsip(pos,invvs,invds,hariIni){
  const batas=arsipBatasTanggal(hariIni);
  const per={};
  (pos||[]).forEach(po=>{
    const periode=(po.date||'').substring(0,7);
    if(!periode||!(po.date<batas))return;
    if(po.tahan_arsip)return; // baru dikembalikan dari arsip — tunggu "Izinkan diarsip lagi"
    if(!poTutupPenuh(po,invvs,invds))return;
    if(!per[periode])per[periode]={periode,pos:[],invvs:[],invds:[]};
    per[periode].pos.push(po);
  });
  Object.values(per).forEach(g=>{
    const ids=new Set(g.pos.map(p=>p.id));
    g.invvs=(invvs||[]).filter(v=>ids.has(v.po_id));
    g.invds=(invds||[]).filter(d=>ids.has(d.po_id));
  });
  return Object.values(per).sort((a,b)=>a.periode.localeCompare(b.periode));
}

// Ringkasan padat satu periode. Bentuknya mengikuti apa yang dibaca laporan:
// _lkBuildData (js/laporan.js), _getKonsumsiRows, renderCashflow, renderRekening.
function buildRingkasan(pos,invvs,invds){
  // tp/tv/margin memakai basis poTotals (nilai PO vs harga vendor) — beda dari
  // revenue/modal yang berbasis total invoice. Rekap Bulanan dashboard pakai yang ini.
  const r={revenue:0,modal:0,ongkir:0,cashback:0,profit:0,po_cnt:0,
    tp:0,tv:0,margin:0,
    byVendor:{},byDapur:{},po:[],konsumsi:[],bayar:{},rek:{},dapurs:[],vendors:[]};
  const konsMap=new Map();
  const dapurSet=new Set(),vendorSet=new Set();

  (pos||[]).forEach(po=>{
    const ivs=(invvs||[]).filter(v=>v.po_id===po.id);
    const ids=(invds||[]).filter(d=>d.po_id===po.id);
    const revenue=ids.reduce((s,d)=>s+(d.total||0),0);
    const modal=modalPO(po,ivs).modal; // − retur − stok dialihkan + stok masuk
    const ongkir=ivs.reduce((s,v)=>s+(v.ongkir||0),0);
    const cashback=ivs.reduce((s,v)=>s+(v.cashbacks||[]).reduce((sc,c)=>sc+c.jumlah,0),0);
    // modal (v.total) SUDAH termasuk ongkir — jangan dikurangkan lagi di sini,
    // itu bug lama (profit under-stated sebesar ongkir). Sama seperti
    // js/laporan.js — dua tempat ini dulu punya formula identik yang salah.
    const profit=revenue-modal+cashback;
    r.revenue+=revenue;r.modal+=modal;r.ongkir+=ongkir;r.cashback+=cashback;r.profit+=profit;r.po_cnt++;
    // Basis Rekap Bulanan — dihitung ulang di sini agar tidak bergantung pada
    // cache render (_rc) yang isinya hanya data hidup.
    let tp=0,tvFilled=0,tpFilled=0;
    aktifItems(po).forEach(i=>{
      tp+=(i.qty||0)*(i.harga_po||0);
      if(i.harga_vendor>0){tpFilled+=(i.qty||0)*(i.harga_po||0);tvFilled+=(i.qty||0)*(i.harga_vendor||0);}
    });
    r.tp+=tp;r.tv+=tvFilled;r.margin+=tpFilled-tvFilled-ongkir;
    if(po.dapur)dapurSet.add(po.dapur);
    r.po.push({id:po.id,no:po.no,date:po.date,dapur:po.dapur||'',
      revenue,modal,ongkir,cashback,profit,n_item:aktifItems(po).length});

    ivs.forEach(iv=>{
      const v=iv.vendor||'(tanpa vendor)';
      vendorSet.add(v);
      if(!r.byVendor[v])r.byVendor[v]={modal:0,ongkir:0,cashback:0};
      r.byVendor[v].modal+=(iv.total||0)-(iv.returs||[]).reduce((sr,x)=>sr+(x.val||0),0);
      r.byVendor[v].ongkir+=iv.ongkir||0;
      r.byVendor[v].cashback+=(iv.cashbacks||[]).reduce((sc,c)=>sc+c.jumlah,0);
    });
    ids.forEach(d=>{
      const dp=d.dapur||po.dapur||'(tanpa dapur)';
      if(!r.byDapur[dp])r.byDapur[dp]={revenue:0,cnt:0};
      r.byDapur[dp].revenue+=d.total||0;r.byDapur[dp].cnt++;
    });

    // Konsumsi bahan baku — tiru _getKonsumsiRows (js/laporan.js:458) lalu gabung
    // baris dengan kunci yang sama supaya ringkas.
    aktifItems(po).forEach(item=>{
      if(item.status_kirim!=='diterima')return;
      const tgl=item.tgl_diterima||po.date||'';
      const bulan=tgl.substring(0,7);
      const satuan=item.satuan||'pcs';
      const qty=Math.max(0,(item.qty||0)-(item.retur?.qty||0));
      const harga=(item.harga_vendor>0?item.harga_vendor:(item.harga_po||0));
      const nama=(item.nama||'').trim();
      const kat=item.kat||'Lainnya';
      const vendor=item.vendor||'—';
      const k=[nama,kat,satuan,vendor,po.dapur||'',bulan].join('||');
      if(!konsMap.has(k))konsMap.set(k,{nama,kat,satuan,vendor,dapur:po.dapur||'',bulan,qty:0,nilai:0});
      const row=konsMap.get(k);
      row.qty+=qty;row.nilai+=harga*qty;
    });
  });

  // Pembayaran dikelompokkan per bulan TRANSAKSI (bisa beda dari periode PO)
  // dan per rekening — dipakai Cashflow & halaman Rekening.
  const catat=(payments,arah)=>{
    (payments||[]).forEach(p=>{
      const bl=(p.tgl||'').substring(0,7);
      if(bl){
        if(!r.bayar[bl])r.bayar[bl]={keluar:0,masuk:0};
        r.bayar[bl][arah]+=p.jumlah||0;
      }
      if(p.rek_id){
        if(!r.rek[p.rek_id])r.rek[p.rek_id]={keluar:0,masuk:0};
        r.rek[p.rek_id][arah]+=p.jumlah||0;
      }
    });
  };
  (invvs||[]).forEach(iv=>catat(iv.payments,'keluar'));
  (invds||[]).forEach(d=>catat(d.payments,'masuk'));

  r.konsumsi=[...konsMap.values()];
  r.dapurs=[...dapurSet].sort();
  r.vendors=[...vendorSet].sort();
  return r;
}

// ===== Akses ringkasan yang sudah tersimpan =====
function getArsipRingkas(){return _cache.arsip_ringkas||{};}
function getArsipIdx(){return _cache.arsip_idx||[];}

// ===== KONSUMSI ARSIP — dokumen terpisah sims/akons_{periode} =====
// Sejak 2026-12-22 baris konsumsi bahan baku periode terarsip TIDAK lagi ikut
// arsip_ringkas di dokumen utama (±100 KB untuk 8 bulan, tumbuh tiap bulan
// diarsip, padahal hanya dipakai halaman Konsumsi). Disimpan di
// sims/akons_{periode} = {periode, ver, rows, n, prev:{ver,rows}}, dan
// arsip_ringkas[periode] cukup menyimpan kons_ver + kons_n.
// Pembaca memakai rows yang ver-nya sama dengan kons_ver; kalau dokumen utama
// belum sempat tertulis (gagal di tengah), kons_ver masih versi lama dan
// prev yang dipakai — baris tidak pernah dobel atau hilang diam-diam.
// Ringkasan lama yang masih membawa r.konsumsi tetap dibaca langsung sampai
// dipindah lewat pindahKonsumsiArsip().
const _akons={};
let _akonsJanji=null;
function _akonsRef(p){return db.collection('sims').doc('akons_'+p);}
// Baris konsumsi satu periode; null = belum dimuat / tidak sinkron.
function _akonsRows(p,r){
  if(r.kons_ver){
    const d=_akons[p];if(!d)return null;
    if(d.ver===r.kons_ver)return d.rows||[];
    if(d.prev&&d.prev.ver===r.kons_ver)return d.prev.rows||[];
    return null;
  }
  return Array.isArray(r.konsumsi)?r.konsumsi:[];
}
// Semua baris konsumsi dari seluruh periode terarsip yang sudah tersedia.
function arsipKonsumsiRows(){
  const out=[];
  Object.entries(getArsipRingkas()).forEach(([p,r])=>{(_akonsRows(p,r)||[]).forEach(x=>out.push(x));});
  return out;
}
function arsipKonsumsiKurang(){
  return Object.entries(getArsipRingkas()).filter(([p,r])=>_akonsRows(p,r)===null).map(([p])=>p).sort();
}
async function muatKonsumsiArsip(){
  if(_akonsJanji)return _akonsJanji;
  const butuh=arsipKonsumsiKurang();
  if(!butuh.length)return;
  _akonsJanji=Promise.all(butuh.map(async p=>{
    const s=await _akonsRef(p).get();
    _akons[p]=s.exists?s.data():{ver:null,rows:[]};
  })).finally(()=>{_akonsJanji=null;});
  return _akonsJanji;
}
// Tulis baris konsumsi `ringkas` ke sims/akons_{periode} (diverifikasi), lalu
// kembalikan salinan ringkas tanpa konsumsi + kons_ver/kons_n untuk dokumen
// utama. Panggil SEBELUM dokumen utama ditulis.
async function _simpanKonsPeriode(periode,ringkas){
  const rows=ringkas.konsumsi||[];
  const ver=Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  const ref=_akonsRef(periode);
  const lamaR=getArsipRingkas()[periode];
  const doc={periode,ver,rows,n:rows.length,updated:new Date().toISOString()};
  if(lamaR&&lamaR.kons_ver){
    const s=await ref.get();const ld=s.exists?s.data():null;
    const pr=!ld?null:ld.ver===lamaR.kons_ver?ld.rows:(ld.prev&&ld.prev.ver===lamaR.kons_ver?ld.prev.rows:null);
    if(pr)doc.prev={ver:lamaR.kons_ver,rows:pr};
  }
  await ref.set(stripUndefined(doc));
  const c=(await ref.get()).data()||{};
  if(c.ver!==ver||(c.rows||[]).length!==rows.length)throw new Error('Verifikasi dokumen konsumsi arsip '+periode+' gagal. Tidak ada data yang dipindah.');
  _akons[periode]=doc;
  const r={...ringkas};delete r.konsumsi;
  r.kons_ver=ver;r.kons_n=rows.length;
  return r;
}
function _ringkasTanpaKons(r){const x={...r};delete x.konsumsi;return x;}

// Migrasi sekali jalan: pindahkan r.konsumsi semua periode lama ke sims/akons_*.
// Dokumen konsumsi ditulis + diverifikasi dulu, baru dokumen utama.
function konsumsiArsipLamaKB(){
  return _arsipKB(Object.values(getArsipRingkas()).filter(r=>Array.isArray(r.konsumsi)).map(r=>r.konsumsi));
}
async function pindahKonsumsiArsip(){
  const lama=Object.entries(getArsipRingkas()).filter(([,r])=>Array.isArray(r.konsumsi));
  if(!lama.length){showToast('Tidak ada konsumsi arsip yang perlu dipindah');return;}
  const kb=konsumsiArsipLamaKB();
  if(!confirm('Pindahkan data konsumsi '+lama.length+' periode arsip (±'+kb+' KB) ke dokumen terpisah?\n\nLaporan tidak berubah; data konsumsi arsip baru dimuat saat halaman Konsumsi dibuka.'))return;
  const simpan=_cache.arsip_ringkas;
  try{
    await flushNow();
    const baru={...getArsipRingkas()};
    for(const [p,r] of lama)baru[p]=await _simpanKonsPeriode(p,r);
    _cache.arsip_ringkas=baru;
    _ignoreNextSnapshot=true;
    await db.collection('sims').doc('data').set({arsip_ringkas:stripUndefined(baru)},{mergeFields:['arsip_ringkas']});
    const cek=((await db.collection('sims').doc('data').get()).data()||{}).arsip_ringkas||{};
    if(lama.some(([p])=>!cek[p]||cek[p].konsumsi||cek[p].kons_ver!==baru[p].kons_ver))throw new Error('Verifikasi dokumen utama gagal.');
    addLog('pindah_kons_arsip','Pindahkan konsumsi arsip','sistem','','',lama.map(([p])=>p).join(', ')+' · ±'+kb+' KB');
    _rc.invalidate();
    showToast('Konsumsi arsip dipindah · hemat ±'+kb+' KB');
    renderArsipPeriode();
  }catch(e){
    console.error('Pindah konsumsi arsip gagal:',e);
    _cache.arsip_ringkas=simpan;
    showToast('Gagal memindahkan: '+e.message,true);
  }
}

// Cocokkan arsip_ringkas & arsip_idx dengan dokumen sims_arsip/* yang benar-
// benar ada. Ringkasan tanpa dokumen arsip dibuang (kalau tidak, laporan
// menghitung PO-nya dua kali); dokumen arsip yang hilang dari indeks
// ditambahkan lagi. kering=true hanya melaporkan.
async function rapikanArsip(kering){
  await flushNow();
  const R=getArsipRingkas(),I=getArsipIdx();
  const periodes=[...new Set([...Object.keys(R),...I.map(a=>a.periode)])].sort();
  const buang=[],tambahIdx=[],hasil=[];
  for(const p of periodes){
    const s=await db.collection('sims_arsip').doc(p).get();
    if(!s.exists){buang.push(p);hasil.push([p,'tanpa dokumen arsip → dibuang']);continue;}
    if(!I.some(a=>a.periode===p)){
      const d=s.data();
      tambahIdx.push({periode:p,po_cnt:(d.po||[]).length,invv_cnt:(d.invv||[]).length,invd_cnt:(d.invd||[]).length,kb:_arsipKB(d),arsip_at:(d.arsip_at||'').substring(0,10)});
      hasil.push([p,'tidak ada di indeks → ditambahkan']);
    }
  }
  if(kering||(!buang.length&&!tambahIdx.length))return hasil;
  const ringkas={...R};buang.forEach(p=>delete ringkas[p]);
  const idx=[...I.filter(a=>!buang.includes(a.periode)),...tambahIdx];
  const simpan={arsip_ringkas:_cache.arsip_ringkas,arsip_idx:_cache.arsip_idx};
  try{
    _cache.arsip_ringkas=ringkas;_cache.arsip_idx=idx;
    _ignoreNextSnapshot=true;
    await db.collection('sims').doc('data').set({arsip_ringkas:stripUndefined(ringkas),arsip_idx:stripUndefined(idx)},{mergeFields:['arsip_ringkas','arsip_idx']});
    const c=(await db.collection('sims').doc('data').get()).data()||{};
    if(buang.some(p=>(c.arsip_ringkas||{})[p])||tambahIdx.some(t=>!(c.arsip_idx||[]).some(a=>a.periode===t.periode)))throw new Error('Verifikasi gagal');
  }catch(e){Object.assign(_cache,simpan);throw e;}
  buang.forEach(p=>{delete _akons[p];_akonsRef(p).delete().catch(()=>{});});
  _rc.invalidate();
  addLog('rapikan_arsip','Rapikan indeks arsip','sistem','','',hasil.map(h=>h[0]+': '+h[1]).join(' · '));
  if(typeof renderArsipPeriode==='function')renderArsipPeriode();
  return hasil;
}

// ===== PRATINJAU & EKSEKUSI ARSIP =====

function _arsipKB(o){return Math.round(JSON.stringify(o).length/1024);}

function renderArsipPeriode(){
  const el=document.getElementById('arsip-periode-list');
  if(!el)return;
  const sudah=getArsipIdx();
  const grup=periodeLayakArsip(getPOs(),getInvV(),getInvD());
  let html='';

  if(sudah.length){
    html+='<div style="font-size:11px;color:var(--t3);margin-bottom:5px">Sudah diarsipkan</div>';
    html+=sudah.slice().sort((a,b)=>b.periode.localeCompare(a.periode)).map(a=>
      `<div style="display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border:1px solid var(--bd);border-radius:var(--r);margin-bottom:5px;gap:8px;flex-wrap:wrap">
        <div><strong style="font-size:13px">${a.periode}</strong>
          <span style="font-size:11px;color:var(--t3);margin-left:7px">${a.po_cnt} PO · ${a.invv_cnt} invV · ${a.invd_cnt} invD · ${a.kb} KB dihemat</span></div>
        <button class="btn bxs" onclick="bukaArsipPeriode('${a.periode}')">Lihat isi</button>
      </div>`).join('');
  }

  const konsLama=Object.values(getArsipRingkas()).filter(r=>Array.isArray(r.konsumsi)).length;
  if(konsLama)html+=`<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 10px;border:1px dashed var(--bd);border-radius:var(--r);margin:6px 0">
      <span style="font-size:11px;color:var(--t2)">Data konsumsi ${konsLama} periode arsip masih di dokumen utama (±${konsumsiArsipLamaKB()} KB).</span>
      <button class="btn bxs" onclick="pindahKonsumsiArsip()">Pindahkan ke dokumen terpisah</button></div>`;
  const aturan=`<div style="font-size:11px;color:var(--t3);margin:8px 0 4px">PO layak diarsip kalau sudah tutup penuh (semua item diterima, semua invoice lunas) dan tanggal PO lebih dari ${ARSIP_HARI} hari lalu (sebelum ${arsipBatasTanggal()}). PO yang diarsip menjadi read-only.</div>`;
  html+=aturan;
  if(!grup.length){
    html+=`<div class="empty" style="padding:12px">Tidak ada PO yang layak diarsip saat ini</div>`;
    el.innerHTML=html;return;
  }

  html+='<div style="font-size:11px;color:var(--t3);margin:10px 0 5px">Layak diarsipkan</div>';
  html+=grup.map(g=>{
    const kb=_arsipKB({po:g.pos,invv:g.invvs,invd:g.invds});
    const rk=_arsipKB(_ringkasTanpaKons(buildRingkasan(g.pos,g.invvs,g.invds)));
    return`<div style="display:flex;align-items:center;justify-content:space-between;padding:9px 11px;border:1px solid var(--wb);background:var(--wbg);border-radius:var(--r);margin-bottom:6px;gap:8px;flex-wrap:wrap">
      <div>
        <strong style="font-size:13px">${g.periode}</strong>
        <span style="font-size:11px;color:var(--t2);margin-left:7px">${g.pos.length} PO · ${g.invvs.length} invoice vendor · ${g.invds.length} invoice dapur</span>
        <div style="font-size:11px;color:var(--t2);margin-top:2px">${g.pos.map(p=>p.no).join(', ')}</div>
        <div style="font-size:11px;color:var(--t3);font-family:var(--mn);margin-top:2px">${kb} KB → ringkasan ${rk} KB · hemat ${kb-rk} KB</div>
      </div>
      <button class="btn bsm bw" onclick="pratinjauArsip('${g.periode}')">Pratinjau & arsipkan</button>
    </div>`;
  }).join('');
  el.innerHTML=html;
}

async function pratinjauArsip(periode){
  const g=periodeLayakArsip(getPOs(),getInvV(),getInvD()).find(x=>x.periode===periode);
  if(!g){showToast('Periode tidak lagi layak diarsip',true);renderArsipPeriode();return;}
  const r=buildRingkasan(g.pos,g.invvs,g.invds);
  const kb=_arsipKB({po:g.pos,invv:g.invvs,invd:g.invds}),rk=_arsipKB(_ringkasTanpaKons(r));
  const daftarPO=g.pos.map(p=>`<li>${p.no} — ${p.dapur} · ${(p.items||[]).length} item</li>`).join('');
  document.getElementById('arsip-pv-periode').textContent=periode;
  // Cek apakah periode ini sudah pernah diarsipkan sebagian — supaya jelas
  // ini akan DIGABUNG dengan yang lama, bukan menimpanya.
  const existingSnap=await db.collection('sims_arsip').doc(periode).get();
  const sudahAda=existingSnap.exists?existingSnap.data():null;
  const catatanGabung=sudahAda?`<div style="padding:9px 11px;background:var(--ibg);border:1px solid var(--ib);border-radius:var(--r);font-size:12px;color:var(--it);margin-bottom:11px">
      Periode ini sudah punya arsip sebelumnya: <strong>${(sudahAda.po||[]).length} PO</strong> (${(sudahAda.po||[]).map(p=>p.no).join(', ')}). PO baru ini akan <strong>digabung</strong> ke dokumen yang sama, bukan menimpanya.
    </div>`:'';
  document.getElementById('arsip-pv-body').innerHTML=`
    ${catatanGabung}
    <div style="padding:9px 11px;background:var(--wbg);border:1px solid var(--wb);border-radius:var(--r);font-size:12px;color:var(--wt);margin-bottom:11px">
      Data dipindah ke dokumen <strong>sims_arsip/${periode}</strong>. Dokumen ditulis dan diverifikasi lebih dulu, baru data dihapus dari dokumen utama — jadi tidak ada yang hilang kalau gagal di tengah.
    </div>
    <div class="r2" style="margin-bottom:10px">
      <div class="fg"><label class="lbl">Dipindah</label><div style="font-family:var(--mn);font-size:13px">${g.pos.length} PO · ${g.invvs.length} invV · ${g.invds.length} invD</div></div>
      <div class="fg"><label class="lbl">Penghematan</label><div style="font-family:var(--mn);font-size:13px">${kb} KB → ${rk} KB <strong style="color:var(--ac)">(−${kb-rk} KB)</strong></div></div>
    </div>
    <div class="ct" style="margin-top:4px">Ringkasan yang akan disimpan</div>
    <div style="overflow-x:auto"><table class="tbl"><tbody>
      <tr><td>Revenue</td><td class="num" style="text-align:right">${fmtF(r.revenue)}</td></tr>
      <tr><td>Modal vendor</td><td class="num" style="text-align:right">${fmtF(r.modal)}</td></tr>
      <tr><td>Ongkir</td><td class="num" style="text-align:right">${fmtF(r.ongkir)}</td></tr>
      <tr><td>Cashback</td><td class="num" style="text-align:right">${fmtF(r.cashback)}</td></tr>
      <tr><td><strong>Profit bersih</strong></td><td class="num" style="text-align:right"><strong>${fmtF(r.profit)}</strong></td></tr>
      <tr><td>Baris konsumsi bahan baku</td><td class="num" style="text-align:right">${r.konsumsi.length}</td></tr>
      <tr><td>Vendor / dapur tercatat</td><td class="num" style="text-align:right">${r.vendors.length} / ${r.dapurs.length}</td></tr>
    </tbody></table></div>
    <div class="ct" style="margin-top:11px">PO yang dipindah</div>
    <ul style="font-size:12px;margin:0;padding-left:18px;color:var(--t2)">${daftarPO}</ul>`;
  document.getElementById('arsip-pv-id').value=periode;
  openModal('modal-arsip-pv');
}

// Urutan wajib: tulis → baca ulang untuk verifikasi → baru hapus dari _cache.
async function jalankanArsip(){
  const periode=document.getElementById('arsip-pv-id').value;
  const g=periodeLayakArsip(getPOs(),getInvV(),getInvD()).find(x=>x.periode===periode);
  if(!g){showToast('Periode tidak lagi layak diarsip',true);return;}
  const last=localStorage.getItem('sims_last_backup');
  const umur=last?(Date.now()-new Date(last))/86400000:999;
  if(umur>1&&!confirm('Backup terakhir '+(last?Math.round(umur)+' hari lalu':'belum pernah')+'.\n\nSangat disarankan backup dulu sebelum memindahkan data finansial.\n\nTetap lanjut tanpa backup baru?'))return;

  const btn=document.getElementById('arsip-pv-btn');
  if(btn){btn.disabled=true;btn.textContent='Mengarsipkan...';}
  try{
    // Baca dokumen arsip yang sudah ada untuk periode ini (kalau ada) — satu
    // periode bisa diarsipkan lebih dari sekali seiring PO lain baru tutup
    // buku belakangan. Sebelum ini, .set() langsung menimpa dokumen lama —
    // insiden nyata: arsip 2026-04 kedua menghapus PO yang sudah diarsipkan
    // duluan karena tidak pernah membaca isi lama sebelum menulis.
    const existingSnap=await db.collection('sims_arsip').doc(periode).get();
    const existing=existingSnap.exists?existingSnap.data():{po:[],invv:[],invd:[]};
    const gabPo=[...(existing.po||[]),...g.pos];
    const gabInvv=[...(existing.invv||[]),...g.invvs];
    const gabInvd=[...(existing.invd||[]),...g.invds];

    const ringkas=buildRingkasan(gabPo,gabInvv,gabInvd);
    const payload={po:gabPo,invv:gabInvv,invd:gabInvd,periode,arsip_at:new Date().toISOString()};
    const kb=_arsipKB(payload);
    if(kb>ARSIP_DOC_MAKS_KB)throw new Error('Dokumen arsip '+periode+' akan menjadi '+kb+' KB (batas aman '+ARSIP_DOC_MAKS_KB+' KB). Tidak ada data yang dipindah — hubungi developer.');

    await db.collection('sims_arsip').doc(periode).set(payload);
    // Verifikasi terhadap total GABUNGAN (lama + baru) — verifikasi lama
    // cuma mengecek batch baru, jadi tidak akan pernah ketahuan kalau isi
    // lama ikut hilang.
    const cek=await db.collection('sims_arsip').doc(periode).get();
    const d=cek.data();
    if(!cek.exists||(d.po||[]).length!==gabPo.length||(d.invv||[]).length!==gabInvv.length||(d.invd||[]).length!==gabInvd.length)
      throw new Error('Verifikasi gagal — dokumen arsip tidak cocok. Tidak ada data yang dihapus.');
    // Baris konsumsi ke sims/akons_{periode} — dokumen utama hanya menyimpan kons_ver.
    const ringkasUtama=await _simpanKonsPeriode(periode,ringkas);

    const poIds=new Set(g.pos.map(p=>p.id));
    const vIds=new Set(g.invvs.map(v=>v.id));
    const dIds=new Set(g.invds.map(x=>x.id));
    _cache.po=getPOs().filter(p=>!poIds.has(p.id));
    _cache.invv=getInvV().filter(v=>!vIds.has(v.id));
    _cache.invd=getInvD().filter(x=>!dIds.has(x.id));
    _cache.arsip_ringkas={...getArsipRingkas(),[periode]:ringkasUtama};
    _cache.arsip_idx=[...getArsipIdx().filter(a=>a.periode!==periode),
      {periode,po_cnt:gabPo.length,invv_cnt:gabInvv.length,invd_cnt:gabInvd.length,kb,arsip_at:today()}];
    _rc.invalidate();_lookupCache.clear();
    addLog('arsip_periode','Arsipkan periode','sistem','','',periode+' · '+g.pos.length+' PO · '+kb+' KB');
    setBatch({po:_cache.po,invv:_cache.invv,invd:_cache.invd,arsip_ringkas:_cache.arsip_ringkas,arsip_idx:_cache.arsip_idx});
    closeModal('modal-arsip-pv');
    showToast('Periode '+periode+' diarsipkan · '+kb+' KB dipindah');
    renderArsipPeriode();renderDashboard();
  }catch(e){
    console.error('Arsip gagal:',e);
    showToast('Gagal mengarsipkan: '+e.message,true);
  }finally{
    if(btn){btn.disabled=false;btn.textContent='Arsipkan sekarang';}
  }
}

// ===== BACA ISI ARSIP =====
const _arsipDocCache={};
async function muatArsipDoc(periode){
  if(_arsipDocCache[periode])return _arsipDocCache[periode];
  const snap=await db.collection('sims_arsip').doc(periode).get();
  if(!snap.exists)return null;
  _arsipDocCache[periode]=snap.data();
  return _arsipDocCache[periode];
}

// Cari objek di dokumen arsip yang SUDAH dimuat sesi ini (dipakai fungsi cetak
// sebagai cadangan kalau id tidak ada di data hidup). kind: 'po'|'invv'|'invd'.
function _arsipCariMuat(kind,id){
  if(!id)return null;
  for(const d of Object.values(_arsipDocCache)){const x=(d&&d[kind]||[]).find(o=>o.id===id);if(x)return x;}
  return null;
}
function _arsipE(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}

async function bukaArsipPeriode(periode){
  document.getElementById('arsip-view-periode').textContent=periode;
  document.getElementById('arsip-view-body').innerHTML='<div style="padding:20px;text-align:center;color:var(--t3);font-size:12px">Memuat arsip...</div>';
  openModal('modal-arsip-view');
  const d=await muatArsipDoc(periode);
  if(!d){document.getElementById('arsip-view-body').innerHTML='<div class="empty">Dokumen arsip tidak ditemukan</div>';return;}
  const rows=(d.po||[]).map(po=>{
    const ivs=(d.invv||[]).filter(v=>v.po_id===po.id);
    const ids=(d.invd||[]).filter(x=>x.po_id===po.id);
    const rev=ids.reduce((s,x)=>s+(x.total||0),0),mod=ivs.reduce((s,x)=>s+(x.total||0),0);
    return`<tr>
      <td style="font-weight:500">${po.no}</td><td style="font-size:12px">${po.dapur||''}</td>
      <td style="font-family:var(--mn);font-size:11px;color:var(--t3)">${po.date||''}</td>
      <td class="num" style="text-align:right">${(po.items||[]).length}</td>
      <td class="num" style="text-align:right">${fmtF(rev)}</td>
      <td class="num" style="text-align:right">${fmtF(mod)}</td>
      <td><button class="btn bxs" onclick="showDetailArsip('${periode}','${po.id}')">Detail</button></td>
    </tr>`;}).join('');
  document.getElementById('arsip-view-body').innerHTML=`
    <div style="font-size:12px;color:var(--t2);margin-bottom:9px">${(d.po||[]).length} PO · ${(d.invv||[]).length} invoice vendor · ${(d.invd||[]).length} invoice dapur · diarsipkan ${(d.arsip_at||'').substring(0,10)}</div>
    <div style="overflow-x:auto"><table class="tbl"><thead><tr><th>No PO</th><th>Dapur</th><th>Tanggal</th><th style="text-align:right">Item</th><th style="text-align:right">Revenue</th><th style="text-align:right">Modal</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

// Detail PO arsip — read-only. PO lama tidak boleh diedit; kalau perlu diubah,
// periode harus dikembalikan dulu ke dokumen utama.
async function showDetailArsip(periode,poId){
  const d=await muatArsipDoc(periode);
  const po=(d?.po||[]).find(p=>p.id===poId);
  if(!po){showToast('PO tidak ditemukan di arsip',true);return;}
  const ivs=(d.invv||[]).filter(v=>v.po_id===poId);
  const ids=(d.invd||[]).filter(x=>x.po_id===poId);
  document.getElementById('arsip-view-periode').textContent=periode+' — '+po.no;
  document.getElementById('arsip-view-body').innerHTML=`
    <button class="btn bxs" style="margin-bottom:10px" onclick="bukaArsipPeriode('${periode}')">← Kembali ke daftar</button>
    <div style="padding:8px 11px;background:var(--ibg);border:1px solid var(--ib);border-radius:var(--r);font-size:12px;color:var(--it);margin-bottom:11px">
      <strong>${po.no}</strong> — ${po.dapur||''} · ${po.date||''} · ${(po.items||[]).length} item · <em>arsip, tidak bisa diedit</em>
    </div>
    <div style="margin-bottom:11px"><button class="btn bsm bw" onclick="pratinjauKembalikan('${periode}','${po.id}')">↩ Kembalikan ke daftar aktif</button></div>
    <div class="ct">Item</div>
    <div style="overflow-x:auto;max-height:320px;overflow-y:auto"><table class="tbl"><thead><tr><th>Nama</th><th>Kat</th><th style="text-align:right">Qty</th><th>Sat</th><th style="text-align:right">Harga PO</th><th style="text-align:right">Harga vendor</th><th>Vendor</th></tr></thead><tbody>
      ${(po.items||[]).map(i=>`<tr><td>${i.nama||''}</td><td style="font-size:11px">${i.kat||''}</td><td class="num" style="text-align:right">${i.qty||0}</td><td style="font-size:11px">${i.satuan||''}</td><td class="num" style="text-align:right">${fmtF(i.harga_po||0)}</td><td class="num" style="text-align:right">${fmtF(i.harga_vendor||0)}</td><td style="font-size:11px">${i.vendor||''}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="ct" style="margin-top:11px">Invoice vendor (${ivs.length})</div>
    <div style="overflow-x:auto"><table class="tbl"><tbody>${ivs.map(v=>`<tr style="cursor:pointer" onclick="showInvArsip('${periode}','invv','${v.id}')"><td style="font-weight:500">${v.no}</td><td style="font-size:12px">${v.vendor||''}</td><td style="font-family:var(--mn);font-size:11px">${v.tgl||''}</td><td class="num" style="text-align:right">${fmtF(v.total||0)}</td><td><button class="btn bxs">Detail</button></td></tr>`).join('')||'<tr><td>—</td></tr>'}</tbody></table></div>
    <div class="ct" style="margin-top:11px">Invoice dapur (${ids.length})</div>
    <div style="overflow-x:auto"><table class="tbl"><tbody>${ids.map(x=>`<tr style="cursor:pointer" onclick="showInvArsip('${periode}','invd','${x.id}')"><td style="font-weight:500">${x.no}</td><td style="font-size:12px">${x.dapur||''}</td><td style="font-family:var(--mn);font-size:11px">${x.tgl||''}</td><td class="num" style="text-align:right">${fmtF(x.total||0)}</td><td><button class="btn bxs">Detail</button></td></tr>`).join('')||'<tr><td>—</td></tr>'}</tbody></table></div>`;
}

// ===== DETAIL INVOICE ARSIP (read-only + cetak ulang) =====
async function showInvArsip(periode,kind,id){
  openModal('modal-arsip-view');
  const d=await muatArsipDoc(periode);
  const inv=(d&&d[kind]||[]).find(x=>x.id===id);
  const body=document.getElementById('arsip-view-body');
  if(!inv){body.innerHTML='<div class="empty">Invoice tidak ditemukan di arsip</div>';return;}
  const po=(d.po||[]).find(p=>p.id===inv.po_id);
  document.getElementById('arsip-view-periode').textContent=periode+' — '+inv.no;
  const kembali=`<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
    ${po?`<button class="btn bxs" onclick="showDetailArsip('${periode}','${po.id}')">← ${_arsipE(po.no)}</button>`:''}
    <button class="btn bxs" onclick="bukaArsipPeriode('${periode}')">Daftar PO ${periode}</button></div>`;
  const tblItem=(head,rows)=>`<div style="overflow-x:auto;max-height:300px;overflow-y:auto"><table class="tbl"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
  const hariPendek=h=>_arsipE((h||'').split(',').slice(0,2).join(',').replace(/\s+\d{4}$/,''));
  let isi='',cetak='';
  if(kind==='invv'){
    const n=invVNet_compute(inv);
    const cb=(inv.cashbacks||[]);
    isi=`<div style="padding:8px 11px;background:var(--ibg);border:1px solid var(--ib);border-radius:var(--r);font-size:12px;color:var(--it);margin-bottom:11px">
        <strong>${_arsipE(inv.no)}</strong> — invoice vendor · ${_arsipE(inv.vendor||'')} · ${_arsipE(inv.tgl||'')}${po?' · '+_arsipE(po.no):''} · <em>arsip, tidak bisa diedit</em></div>
      <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:12px;margin-bottom:10px">
        <span>Total: <strong class="num">${fmtF(inv.total)}</strong></span>
        ${inv.ongkir?`<span>Ongkir: ${fmtF(inv.ongkir)}</span>`:''}
        ${n.retur>0?`<span style="color:var(--dn)">Retur: −${fmtF(n.retur)}</span><span>Net: <strong class="num">${fmtF(n.netTotal)}</strong></span>`:''}
        <span>Dibayar: ${fmtF(n.paid)}</span>
        <span class="${n.sisa>0?'r':'g'}">${n.sisa>0?'Sisa: '+fmtF(n.sisa):'✓ Lunas'}</span>
        ${cb.length?`<span style="color:var(--pu)">Cashback: +${fmtF(n.cb)}</span>`:''}
      </div>
      <div class="ct">Item (${(inv.items||[]).length})</div>
      ${tblItem('<th>Nama</th><th>Hari</th><th style="text-align:right">Qty</th><th>Sat</th><th style="text-align:right">Harga</th><th style="text-align:right">Subtotal</th>',
        (inv.items||[]).map(i=>`<tr><td>${_arsipE(i.nama)}${i.konv?`<div style="font-size:10px;color:var(--t3)">1 ${_arsipE(i.satuan)} = ${i.konv} ${_arsipE(i.satuan_po||'')}</div>`:''}</td><td style="font-size:11px">${hariPendek(i.hari)}</td><td class="num" style="text-align:right">${i.qty}</td><td style="font-size:11px">${_arsipE(i.satuan||'')}</td><td class="num" style="text-align:right">${fmtF(i.harga_vendor||0)}</td><td class="num" style="text-align:right">${fmtF((i.qty||0)*(i.harga_vendor||0))}</td></tr>`).join(''))}
      ${_arsipPay(inv.payments,'Pembayaran ke vendor','r','−')}
      ${(inv.returs||[]).length?`<div class="ct" style="margin-top:11px">Retur</div>${inv.returs.map(r=>`<div style="font-size:12px">${_arsipE(r.tgl)} · ${fmtF(r.val)} — ${_arsipE(r.ket||'')}</div>`).join('')}`:''}
      ${cb.length?`<div class="ct" style="margin-top:11px">Cashback</div>${cb.map(c=>`<div style="font-size:12px">${_arsipE(c.tgl)} · ${fmtF(c.jumlah)} · ${_arsipE(getRekNama(c.rek_id))}</div>`).join('')}`:''}
      ${(inv.edits||[]).length?`<div class="ct" style="margin-top:11px">Histori revisi</div>${inv.edits.map(e=>`<div style="font-size:12px">${_arsipE(e.tgl)} — ${_arsipE(e.catatan||'Revisi')}</div>`).join('')}`:''}
      ${inv.catatan?`<div style="margin-top:10px;font-size:12px;color:var(--t2)">Catatan: ${_arsipE(inv.catatan)}</div>`:''}`;
    cetak=`<button class="btn bsm" onclick="printInvV('${inv.id}')">🖨 Cetak ulang</button>`;
  }else{
    const recv=(inv.payments||[]).reduce((s,p)=>s+p.jumlah,0);
    const pt=inv.type==='passthrough';
    isi=`<div style="padding:8px 11px;background:var(--ibg);border:1px solid var(--ib);border-radius:var(--r);font-size:12px;color:var(--it);margin-bottom:11px">
        <strong>${_arsipE(inv.no)}</strong> — invoice dapur${pt?' (pass-through)':''} · ${_arsipE(inv.dapur||'')} · ${_arsipE(inv.tgl||'')}${po?' · '+_arsipE(po.no):''} · <em>arsip, tidak bisa diedit</em></div>
      <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:12px;margin-bottom:10px">
        <span>Total: <strong class="num">${fmtF(inv.total)}</strong></span>
        <span>Diterima: ${fmtF(recv)}</span>
        <span class="${inv.total-recv>0?'a':'g'}">${inv.total-recv>0?'Sisa: '+fmtF(inv.total-recv):'✓ Lunas'}</span>
        ${inv.created_by?`<span style="color:var(--t3)">Dibuat: ${_arsipE(inv.created_by)}</span>`:''}
      </div>
      ${pt?`<div style="font-size:12px;color:var(--t2)">Pass-through — isi mengikuti invoice vendor ${(()=>{const v=(d.invv||[]).find(x=>x.id===inv.pt_inv_id);return v?`<a href="#" onclick="showInvArsip('${periode}','invv','${v.id}');return false">${_arsipE(v.no)}</a>`:'(tidak ditemukan)';})()}.</div>`:
      `<div class="ct">Item (${(inv.items||[]).length})</div>
      ${tblItem('<th>Nama</th><th>Hari</th><th style="text-align:right">Qty</th><th>Sat</th><th style="text-align:right">Harga</th><th style="text-align:right">Subtotal</th>',
        (inv.items||[]).map(i=>`<tr><td>${_arsipE(i.nama)}${(i._src_items||[]).length>1?`<div style="font-size:10px;color:var(--t3)">gabungan ${i._src_items.length} baris PO</div>`:''}${i.catatan_item?`<div style="font-size:10px;color:var(--t3);font-style:italic">${_arsipE(i.catatan_item)}</div>`:''}</td><td style="font-size:11px">${hariPendek(i.hari)}</td><td class="num" style="text-align:right">${i.qty}</td><td style="font-size:11px">${_arsipE(i.satuan||'')}</td><td class="num" style="text-align:right">${fmtF(i.harga_dapur||0)}</td><td class="num" style="text-align:right">${fmtF((i.qty||0)*(i.harga_dapur||0))}</td></tr>`).join(''))}`}
      ${_arsipPay(inv.payments,'Pembayaran dari dapur','g','+')}
      ${inv.catatan?`<div style="margin-top:10px;font-size:12px;color:var(--t2)">Catatan: ${_arsipE(inv.catatan)}</div>`:''}`;
    cetak=`<button class="btn bsm" onclick="printInvD('${inv.id}')">🖨 Cetak ulang</button>${inv.vendor_saya_id?` <button class="btn bsm" onclick="cetakInvDFormal('${inv.id}')">🖨 Cetak invoice mitra</button>`:''}`;
  }
  body.innerHTML=kembali+isi+`<div style="margin-top:12px;display:flex;gap:6px;flex-wrap:wrap">${cetak}</div>`;
}
function _arsipPay(pays,judul,cls,tanda){
  if(!(pays||[]).length)return'';
  return`<div class="ct" style="margin-top:11px">${judul}</div>${pays.map(p=>`<div class="pay-row"><span>${_arsipE(p.tgl)} · <strong>${_arsipE(getRekNama(p.rek_id))}</strong></span><span class="num ${cls}">${tanda}${fmtF(p.jumlah)}</span>${p.catatan?`<span style="color:var(--t3);font-size:10px">${_arsipE(p.catatan)}</span>`:''}</div>`).join('')}`;
}

// ===== PENCARIAN DI ARSIP (dipakai doGlobalSearch, js/misc.js) =====
// Dokumen arsip dimuat sekali per sesi saat pertama kali mencari (±1 MB total,
// satu baca per periode), lalu dicari dari memori.
let _arsipCariStatus='belum'; // belum | memuat | siap | gagal
function _arsipDaftarPeriode(){
  return[...new Set([...Object.keys(getArsipRingkas()),...getArsipIdx().map(a=>a.periode)])].sort().reverse();
}
async function muatSemuaArsip(){
  if(_arsipCariStatus==='memuat'||_arsipCariStatus==='siap')return;
  _arsipCariStatus='memuat';
  try{
    await Promise.all(_arsipDaftarPeriode().map(p=>muatArsipDoc(p)));
    _arsipCariStatus='siap';
  }catch(e){console.error('Muat arsip gagal:',e);_arsipCariStatus='gagal';}
  const inp=document.getElementById('gsearch-input');
  if(inp&&inp.value&&document.activeElement===inp)doGlobalSearch(inp.value);
}
function cariDiArsip(srch,maks){
  const hits=[];
  for(const p of _arsipDaftarPeriode()){
    const d=_arsipDocCache[p];if(!d)continue;
    (d.po||[]).forEach(po=>{
      const it=(po.items||[]).find(i=>(i.nama||'').toLowerCase().includes(srch));
      if((po.no||'').toLowerCase().includes(srch)||(po.dapur||'').toLowerCase().includes(srch)||it)
        hits.push({type:'Arsip',label:`${po.no} — ${po.dapur||''}`,sub:`PO · ${p}${it&&!(po.no||'').toLowerCase().includes(srch)?' · Item: '+it.nama:''}`,action:`bukaArsipPO('${p}','${po.id}')`,_prio:(po.no||'').toLowerCase().includes(srch)?0:2});
    });
    (d.invv||[]).forEach(v=>{
      if((v.no||'').toLowerCase().includes(srch)||(v.vendor||'').toLowerCase().includes(srch))
        hits.push({type:'Arsip',label:`${v.no} — ${v.vendor||''}`,sub:`Inv vendor · ${p} · ${fmtF(v.total)}`,action:`showInvArsip('${p}','invv','${v.id}')`,_prio:(v.no||'').toLowerCase().includes(srch)?0:1});
    });
    (d.invd||[]).forEach(x=>{
      if((x.no||'').toLowerCase().includes(srch)||(x.dapur||'').toLowerCase().includes(srch))
        hits.push({type:'Arsip',label:`${x.no} — ${x.dapur||''}`,sub:`Inv dapur · ${p} · ${fmtF(x.total)}`,action:`showInvArsip('${p}','invd','${x.id}')`,_prio:(x.no||'').toLowerCase().includes(srch)?0:1});
    });
  }
  return hits.sort((a,b)=>a._prio-b._prio).slice(0,maks);
}
function bukaArsipPO(periode,poId){openModal('modal-arsip-view');showDetailArsip(periode,poId);}

// ===== KEMBALIKAN PO DARI ARSIP =====
// Kebalikan jalankanArsip, per PO. Urutan wajib: tulis dokumen utama (PO +
// invoice + ringkasan periode tanpa PO ini) → verifikasi → baru buang PO dari
// dokumen arsip → verifikasi. Gagal di tengah hanya menyisakan duplikat di
// dokumen arsip (laporan aman: arsip_ringkas sudah tanpa PO ini), dan menekan
// tombol lagi menyelesaikannya (PO sudah ada di data hidup → langsung langkah 2).
const KEMBALI_MAKS_KB=900;
async function _arsipBacaServer(periode){
  const snap=await db.collection('sims_arsip').doc(periode).get();
  return snap.exists?snap.data():null;
}
async function pratinjauKembalikan(periode,poId){
  const body=document.getElementById('arsip-view-body');
  body.innerHTML='<div style="padding:20px;text-align:center;color:var(--t3);font-size:12px">Memeriksa arsip...</div>';
  let d;
  try{d=await _arsipBacaServer(periode);}catch(e){body.innerHTML='<div class="empty">Gagal membaca arsip: '+_arsipE(e.message)+'</div>';return;}
  const po=(d?.po||[]).find(p=>p.id===poId);
  if(!po){body.innerHTML='<div class="empty">PO tidak ditemukan di arsip '+periode+'</div>';return;}
  const ivs=(d.invv||[]).filter(v=>v.po_id===poId),ids=(d.invd||[]).filter(x=>x.po_id===poId);
  const tambah=_arsipKB({po:[po],invv:ivs,invd:ids});
  const kini=_docSizeKB(),jadi=kini+tambah;
  const sudahHidup=getPOs().some(p=>p.id===poId);
  const sisa=(d.po||[]).length-1;
  const lewat=!sudahHidup&&jadi>KEMBALI_MAKS_KB;
  body.innerHTML=`
    <button class="btn bxs" style="margin-bottom:10px" onclick="showDetailArsip('${periode}','${poId}')">← Batal</button>
    <div class="ct">Kembalikan ${_arsipE(po.no)} ke daftar aktif</div>
    ${sudahHidup?`<div style="padding:9px 11px;background:var(--wbg);border:1px solid var(--wb);border-radius:var(--r);font-size:12px;color:var(--wt);margin-bottom:10px">PO ini sudah ada di data aktif (pengembalian sebelumnya terhenti di tengah). Lanjutkan untuk membuangnya dari dokumen arsip.</div>`:''}
    <div style="overflow-x:auto"><table class="tbl"><tbody>
      <tr><td>Dipindah ke data aktif</td><td class="num" style="text-align:right">1 PO · ${ivs.length} invoice vendor · ${ids.length} invoice dapur</td></tr>
      <tr><td>Ukuran dokumen utama</td><td class="num" style="text-align:right">${kini} KB → <strong style="color:${lewat?'var(--dn)':'var(--ac)'}">${sudahHidup?kini:jadi} KB</strong> (batas aman ${KEMBALI_MAKS_KB} KB)</td></tr>
      <tr><td>Sisa di arsip ${periode}</td><td class="num" style="text-align:right">${sisa?sisa+' PO':'kosong — dokumen arsip dihapus'}</td></tr>
    </tbody></table></div>
    <div style="font-size:11px;color:var(--t3);margin:9px 0">Ringkasan periode ${periode} dihitung ulang dengan formula terbaru, jadi angka profit arsip periode ini bisa sedikit berubah. PO yang dikembalikan tidak akan masuk antrean arsip lagi sampai Anda klik "Izinkan diarsip lagi" di Detail PO.</div>
    ${lewat?`<div style="padding:9px 11px;background:var(--dbg,#fef2f2);border:1px solid var(--dn);border-radius:var(--r);font-size:12px;color:var(--dn)">Dokumen utama akan melewati batas aman. Arsipkan PO lain dulu sebelum mengembalikan PO ini.</div>`:
    `<button class="btn bsm bw" id="kembali-btn" onclick="kembalikanDariArsip('${periode}','${poId}')">↩ Kembalikan sekarang</button>`}`;
}
async function kembalikanDariArsip(periode,poId){
  const last=localStorage.getItem('sims_last_backup');
  const umur=last?(Date.now()-new Date(last))/86400000:999;
  if(umur>1&&!confirm('Backup terakhir '+(last?Math.round(umur)+' hari lalu':'belum pernah')+'.\n\nSangat disarankan backup dulu sebelum memindahkan data finansial.\n\nTetap lanjut tanpa backup baru?'))return;
  const btn=document.getElementById('kembali-btn');
  if(btn){btn.disabled=true;btn.textContent='Mengembalikan...';}
  const simpan={po:_cache.po,invv:_cache.invv,invd:_cache.invd,arsip_ringkas:_cache.arsip_ringkas,arsip_idx:_cache.arsip_idx};
  let langkah1=false;
  try{
    await flushNow(); // perubahan lain yang tertunda jangan ikut tercampur
    const d=await _arsipBacaServer(periode);
    const po=(d?.po||[]).find(p=>p.id===poId);
    if(!po)throw new Error('PO tidak ditemukan di arsip '+periode);
    const ivs=(d.invv||[]).filter(v=>v.po_id===poId),ids=(d.invd||[]).filter(x=>x.po_id===poId);
    const sisa={po:(d.po||[]).filter(p=>p.id!==poId),invv:(d.invv||[]).filter(v=>v.po_id!==poId),invd:(d.invd||[]).filter(x=>x.po_id!==poId)};

    // Ringkasan & indeks periode tanpa PO ini
    const ringkas={...getArsipRingkas()};
    let idx=getArsipIdx().filter(a=>a.periode!==periode);
    if(sisa.po.length){
      ringkas[periode]=await _simpanKonsPeriode(periode,buildRingkasan(sisa.po,sisa.invv,sisa.invd));
      const lama=getArsipIdx().find(a=>a.periode===periode)||{};
      idx=[...idx,{...lama,periode,po_cnt:sisa.po.length,invv_cnt:sisa.invv.length,invd_cnt:sisa.invd.length,kb:_arsipKB({...sisa,periode})}];
    }else delete ringkas[periode];

    // Langkah 1 — dokumen utama (dilewati kalau PO sudah ada di data hidup)
    if(!getPOs().some(p=>p.id===poId)){
      const vAda=new Set(getInvV().map(v=>v.id)),dAda=new Set(getInvD().map(x=>x.id));
      if(ivs.some(v=>vAda.has(v.id))||ids.some(x=>dAda.has(x.id)))throw new Error('Sebagian invoice PO ini sudah ada di data aktif — hentikan dan hubungi developer.');
      if(getPOs().some(p=>p.no===po.no))throw new Error('Nomor '+po.no+' sudah dipakai PO aktif lain.');
      const kb=_docSizeKB()+_arsipKB({po:[po],invv:ivs,invd:ids});
      if(kb>KEMBALI_MAKS_KB)throw new Error('Dokumen utama akan menjadi '+kb+' KB (batas aman '+KEMBALI_MAKS_KB+' KB).');
      const poBaru={...po,tahan_arsip:{tgl:today(),by:getUserProfile().nama||'',dari:periode}};
      _cache.po=[...getPOs(),poBaru];
      _cache.invv=[...getInvV(),...ivs];
      _cache.invd=[...getInvD(),...ids];
    }
    _cache.arsip_ringkas=ringkas;_cache.arsip_idx=idx;
    const payload={};
    ['po','invv','invd','arsip_ringkas','arsip_idx'].forEach(k=>{payload[k]=stripUndefined(_cache[k]);});
    _ignoreNextSnapshot=true;
    await db.collection('sims').doc('data').set(payload,{mergeFields:Object.keys(payload)}); // lihat _flushSave
    const cek=(await db.collection('sims').doc('data').get()).data()||{};
    const vS=new Set((cek.invv||[]).map(v=>v.id)),dS=new Set((cek.invd||[]).map(x=>x.id));
    if(!(cek.po||[]).some(p=>p.id===poId)||!ivs.every(v=>vS.has(v.id))||!ids.every(x=>dS.has(x.id)))
      throw new Error('Verifikasi dokumen utama gagal. Arsip tidak diubah.');
    langkah1=true;

    // Langkah 2 — buang dari dokumen arsip
    const ref=db.collection('sims_arsip').doc(periode);
    if(sisa.po.length){
      await ref.set({...d,po:sisa.po,invv:sisa.invv,invd:sisa.invd});
      const c2=await ref.get();const x=c2.data()||{};
      if((x.po||[]).length!==sisa.po.length||(x.po||[]).some(p=>p.id===poId))throw new Error('Verifikasi dokumen arsip gagal.');
    }else{
      await ref.delete();
      if((await ref.get()).exists)throw new Error('Dokumen arsip gagal dihapus.');
    }
    if(!sisa.po.length){delete _akons[periode];_akonsRef(periode).delete().catch(e=>console.warn('akons delete:',e));}
    delete _arsipDocCache[periode];_arsipCariStatus='belum';
    _rc.invalidate();_lookupCache.clear();
    addLog('kembali_arsip','Kembalikan dari arsip','po',po.id,po.no,periode+' · '+ivs.length+' invV · '+ids.length+' invD');
    closeModal('modal-arsip-view');
    showToast(po.no+' dikembalikan ke daftar aktif');
    renderArsipPeriode();renderDashboard();
    showDetail(poId);
  }catch(e){
    console.error('Kembalikan arsip gagal:',e);
    if(!langkah1)Object.assign(_cache,simpan);
    _rc.invalidate();_lookupCache.clear();
    showToast('Gagal mengembalikan: '+e.message+(langkah1?' — PO sudah aktif; klik Kembalikan lagi untuk menyelesaikan.':''),true);
    if(btn){btn.disabled=false;btn.textContent='↩ Kembalikan sekarang';}
  }
}
function izinkanArsipLagi(poId){
  const po=getPOs().find(p=>p.id===poId);if(!po||!po.tahan_arsip)return;
  if(!confirm('Izinkan '+po.no+' diarsipkan lagi?\n\nPO akan muncul di "Layak diarsipkan" kalau sudah tutup penuh dan lebih dari '+ARSIP_HARI+' hari.'))return;
  delete po.tahan_arsip;
  setPOs(getPOs());
  addLog('izin_arsip','Izinkan diarsip lagi','po',po.id,po.no,'');
  showToast(po.no+' boleh diarsip lagi');
  showDetail(poId);
}
