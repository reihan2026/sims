// ===== DAFTAR PO =====
function renderDaftar(){
  const pos=getPOs();
  const srch=(document.getElementById('srch')?.value||'').toLowerCase();
  const fS=document.getElementById('f-stat')?.value||'';const fB=document.getElementById('f-bln')?.value||'';const fD=document.getElementById('f-dapur')?.value||'';
  const bSet=new Set(pos.map(p=>p.date.substring(0,7)));
  const fBE=document.getElementById('f-bln');const cbv=fBE.value;
  populateMonthFilter(fBE,bSet,cbv);
  const dSet=new Set(pos.map(p=>fmtDapurKode(p.dapur)));const fDE=document.getElementById('f-dapur');const cdv=fDE.value;
  fDE.innerHTML='<option value="">Semua dapur</option>'+[...dSet].sort().map(d=>`<option value="${d}" ${d===cdv?'selected':''}>${d}</option>`).join('');
  const invV=getInvV();const invD=getInvD();
  let filtered=pos.filter(po=>{
    if(srch&&!po.no.toLowerCase().includes(srch)&&!po.dapur.toLowerCase().includes(srch)&&!po.items.some(i=>(i.vendor||'').toLowerCase().includes(srch)))return false;
    if(fB&&!po.date.startsWith(fB))return false;if(fD&&fmtDapurKode(po.dapur)!==fD)return false;
    const myV=invV.filter(v=>v.po_id===po.id);const myD=invD.filter(d=>d.po_id===po.id);
    const allKirim=aktifItems(po).every(i=>i.status_kirim==='diterima');
    const done=allKirim&&myV.every(v=>v.bayar_status==='lunas')&&myD.every(d=>d.terima_status==='lunas');
    if(fS==='aktif'&&done)return false;if(fS==='selesai'&&!done)return false;
    return true;
  }).sort((a,b)=>b.date.localeCompare(a.date));
  document.getElementById('daftar-hdr').textContent=filtered.length+' PO';
  const el=document.getElementById('daftar-list');
  if(!filtered.length){el.innerHTML='<div class="empty">Tidak ada PO</div>';return;}
  const _dHash=[srch,fS,fB,fD].join('|');if(_dHash!==_pgHash.daftar){_pg.daftar=0;_pgHash.daftar=_dHash;}
  const _dPg=_pg.daftar;const _dPgTotal=Math.ceil(filtered.length/PG_SIZE);
  const pagedDaftar=filtered.slice(_dPg*PG_SIZE,(_dPg+1)*PG_SIZE);
  el.innerHTML=pagedDaftar.map(po=>{
    const t=poTotals(po);
    const myV=invV.filter(v=>v.po_id===po.id);const myD=invD.filter(d=>d.po_id===po.id);
    const tInvD=myD.reduce((s,d)=>s+d.total,0);
    // modalPO: invV.total sudah termasuk ongkir, dikurangi retur & stok dialihkan
    const tModal=modalPO(po,myV).modal;
    const tCB=myV.reduce((s,iv)=>s+(iv.cashbacks||[]).reduce((a,c)=>a+c.jumlah,0),0);
    const m=tInvD>0?tInvD-tModal+tCB:t.margin;
    const mc=m>0?'mpos':m<0?'mneg':'mzero';
    const kirimOk=aktifItems(po).filter(i=>i.status_kirim==='diterima').length;
    const pct=t.total>0?Math.round(t.wv/t.total*100):0;
    const vendorNames=[...new Set(aktifItems(po).map(i=>i.vendor).filter(Boolean))];
    const allVendorHaveInv=vendorNames.length>0&&vendorNames.every(v=>myV.some(iv=>iv.vendor===v));
    const blmV=myV.filter(v=>v.bayar_status!=='lunas').length;
    const blmD=myD.filter(d=>d.terima_status!=='lunas').length;
    const vendorStatus=!myV.length?'<span class="tag tno">Belum ada inv vendor</span>':!allVendorHaveInv?`<span class="tag twn">Baru ${myV.length} vendor diinvoice</span>`:blmV?`<span class="tag tno">${blmV} inv vendor blm bayar</span>`:'<span class="tag tok">Semua vendor lunas</span>';
    return`<div class="po-card" style="background:var(--sf);border:1px solid var(--bd);border-radius:var(--rl);padding:11px 14px;margin-bottom:8px">
      <div class="po-card-hdr" style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <div>
          <span style="font-weight:600;font-size:13px">${po.no}</span>
          ${jenisBadge(po.jenis)}
          ${po.revisions?.length?`<span class="tag tpu" style="margin-left:5px">Rev ${po.revisions.length}</span>`:''}
          <span style="margin-left:7px;color:var(--t2);font-size:12px">${fmtDapurKode(po.dapur)}</span>
          <div style="font-size:11px;color:var(--t3);font-family:var(--mn);margin:2px 0 5px">${po.date} · ${t.total} item · harga vendor ${pct}% terisi · kirim ${kirimOk}/${t.total}</div>
        </div>
        <div class="bg po-card-act"><button class="btn bsm" onclick="showDetail('${po.id}')">Detail</button><button class="btn bsm" onclick="openLaporanPO('${po.id}')">Laporan</button><button class="btn bsm bt" onclick="clonePO('${po.id}')">Clone</button><button class="btn bsm bd-" onclick="delPO('${po.id}')">Hapus</button></div>
      </div>
      <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:11px;font-family:var(--mn);padding-top:5px;border-top:1px solid var(--bd)">
        <span>PO: <strong>${fmtF(t.tp)}</strong></span>
        ${t.wv>0?`<span>Modal: <strong>${fmtF(t.tv)}</strong></span><span>Margin: <span class="${mc}">${fmtF(m)}</span></span>`:''}
      </div>
      <div style="margin-top:5px;display:flex;gap:4px;flex-wrap:wrap">
        ${vendorStatus}
        ${!myD.length?'<span class="tag tno">Belum ada inv dapur</span>':blmD?`<span class="tag twn">${blmD} inv dapur blm terima</span>`:'<span class="tag tok">Dapur lunas</span>'}
      </div>
    </div>`;
  }).join('')+_pgBar('daftar','pgDaftar',_dPg,_dPgTotal,filtered.length);
}
function clonePO(poId){
  const pos=getPOs();const po=pos.find(p=>p.id===poId);if(!po)return;
  const newDate=prompt('Tanggal PO baru (YYYY-MM-DD):',today());
  if(!newDate)return;
  // Generate new PO no — append copy suffix
  const newNo=po.no+'-COPY';
  // Clone items — reset all vendor/kirim info, keep structure
  const newItems=aktifItems(po).map(item=>({
    ...item,
    id:_newItemId(),
    harga_vendor:0,vendor:'',nota_key:null,
    status_kirim:'belum',tgl_kirim:'',tgl_diterima:'',retur:null
  }));
  const newPO={
    ...po,
    id:uid(),
    no:newNo,
    date:newDate,
    items:newItems,
    revisions:[{tgl:today(),changes:[{nama:'Clone dari '+po.no,qty_lama:0,qty_baru:newItems.length,harga_lama:0,harga_baru:0,alasan:'Duplikat dari PO '+po.no}]}],
    created:new Date().toISOString()
  };
  delete newPO.sheet;delete newPO.sheet_sync; // PO minggu lain = spreadsheet lain (Update PO)
  pos.push(newPO);setPOs(pos);
  addLog('clone_po','Clone PO','po',newPO.id,newPO.no,'Dari '+po.no+' · '+newItems.length+' item');
  showToast(`PO di-clone! Membuka ${newNo}...`);
  setTimeout(()=>showDetail(newPO.id),300);
}
function delPO(id){
  const linkedInvV=getInvV().filter(iv=>iv.po_id===id);
  const linkedInvD=getInvD().filter(d=>d.po_id===id);
  if(linkedInvV.length||linkedInvD.length){
    const parts=[];
    if(linkedInvV.length)parts.push('Invoice Vendor: '+linkedInvV.map(iv=>iv.no).join(', '));
    if(linkedInvD.length)parts.push('Invoice Dapur: '+linkedInvD.map(d=>d.no).join(', '));
    showToast('Tidak bisa hapus — PO masih punya:\n'+parts.join('\n'),true);return;
  }
  const _delPO=getPOs().find(p=>p.id===id);if(!confirm('Yakin hapus PO ini?'))return;addLog('hapus_po','Hapus PO','po',id,_delPO?.no,'');setPOs(getPOs().filter(p=>p.id!==id));if(getLastPO()===id)clearLastPO();renderPOShortcut();renderDaftar();showToast('PO dihapus');
}

// ===== PINTASAN PO TERAKHIR DIBUKA =====
const LAST_PO_KEY='sims_last_po';
function setLastPO(id){try{localStorage.setItem(LAST_PO_KEY,id);}catch(e){}}
function getLastPO(){try{return localStorage.getItem(LAST_PO_KEY)||'';}catch(e){return '';}}
function clearLastPO(){try{localStorage.removeItem(LAST_PO_KEY);}catch(e){}}

function renderPOShortcut(){
  const el=document.getElementById('po-shortcut');
  if(!el)return;
  const id=getLastPO();
  const po=id?getPOs().find(p=>p.id===id):null;
  // PO hilang (dihapus di sini atau oleh user lain) — buang pintasannya
  if(!po){if(id)clearLastPO();el.innerHTML='';return;}
  const isOpen=_currentPage==='detail-po'&&_currentPoId===po.id;
  el.innerHTML=`<div class="nsec">Terakhir dibuka</div>
    <button class="posc${isOpen?' active':''}" onclick="showDetail('${po.id}')" title="Buka detail ${po.no}">
      <div class="posc-no"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M13 2L3 14h8l-1 8 10-12h-8z"/></svg>${po.no}</div>
      <div class="posc-sub">${fmtDapurKode(po.dapur)}</div>
    </button>`;
}

// Helper: unique key for a PO item — handles duplicate names across different days
function itemKey(item){
  return `${(item.nama||'').trim()}||${item.hari||''}||${item.deadline||''}`;
}
// Kunci longgar — tanpa deadline. Deadline itu metadata operasional yang wajar
// diedit di PO setelah invoice dibuat; kalau ikut jadi identitas, item kehilangan
// jaring pengamannya begitu idx bergeser (mis. ada item lain dihapus dari PO).
// hari sudah cukup membedakan item bernama sama dalam satu PO.
function itemKeyLoose(item){
  return `${(item.nama||'').trim()}||${item.hari||''}`;
}
function findPoItem(po,i){
  // Kode permanen (poItemId) — kalau ada, ini satu-satunya sumber kebenaran:
  // tidak peduli item lain di PO dihapus/ditambah/diurutkan ulang, kode ini
  // selalu menunjuk ke baris yang sama. Item invoice lama (dibuat sebelum
  // kode ini ada) tidak punya poItemId, jadi jatuh ke rantai lama di bawah —
  // itu tetap seperti sebelumnya, tidak ada yang berubah untuk invoice lama.
  if(i.poItemId){const m=po.items.find(pi=>pi.id===i.poItemId);if(m)return m;}
  if(typeof i.idx==='number'&&po.items[i.idx]&&po.items[i.idx].nama===i.nama)return po.items[i.idx];
  if(i.hari||i.deadline){const k=itemKey(i);const m=po.items.find(pi=>itemKey(pi)===k);if(m)return m;}
  // Abaikan deadline sebelum jatuh ke nama saja — kalau hari-nya cocok, itu jauh
  // lebih tepat daripada mengambil item bernama sama dari hari yang berbeda.
  if(i.hari){const lk=itemKeyLoose(i);const m=po.items.find(pi=>itemKeyLoose(pi)===lk);if(m)return m;}
  return po.items.find(pi=>pi.nama===i.nama)||null;
}

// ===== DETAIL PO =====
// Build item→invoice lookup for a PO
// buildLookup cache — keyed by poId, invalidated with render cache
const _lookupCache=new Map();
const _origInvalidate=_rc.invalidate.bind(_rc);
_rc.invalidate=function(){_origInvalidate();_lookupCache.clear();};

// Invalidate lookup for a specific PO only (faster than full invalidate)
function invalidatePO(poId){_lookupCache.delete(poId);_rc.invalidate();}

function buildLookup(poId){
  if(_lookupCache.has(poId))return _lookupCache.get(poId);
  const invV=getInvV().filter(v=>v.po_id===poId);
  const invD=getInvD().filter(d=>d.po_id===poId);
  const po=getPOs().find(p=>p.id===poId);

  const itemInvV={};
  if(po){
    // Item invoice yang sudah dapat slot PO — supaya pass berikutnya tahu mana
    // yang masih perlu dicarikan, tanpa menebak dari idx yang mungkin sudah basi.
    const placed=new Set();
    // Pass 0: kode permanen (poItemId) — kalau ada dan itemnya masih ada di PO,
    // ini final, tidak perlu pass lain. Item invoice lama (dibuat sebelum kode
    // ini ada) tidak punya poItemId, otomatis lanjut ke Pass 1 dst di bawah —
    // tidak ada yang berubah untuk invoice lama.
    invV.forEach(iv=>(iv.items||[]).forEach(i=>{
      if(!i.poItemId)return;
      const pidx=po.items.findIndex(pi=>pi.id===i.poItemId);
      if(pidx>=0&&!(pidx in itemInvV)){itemInvV[pidx]=iv;placed.add(i);}
    }));
    // Pass 1: exact idx+nama match (skip if item at idx has different name — stale idx)
    invV.forEach(iv=>(iv.items||[]).forEach(i=>{
      const directIdx=typeof i.idx==='number'?i.idx:-1;
      if(directIdx>=0&&po.items[directIdx]&&po.items[directIdx].nama===i.nama&&!(directIdx in itemInvV)){
        itemInvV[directIdx]=iv;placed.add(i);
      }
    }));
    // Pass 2: composite key match — for items whose stored idx wasn't successfully assigned in Pass 1
    invV.forEach(iv=>(iv.items||[]).forEach(i=>{
      if(placed.has(i))return;
      const iKey=itemKey(i);
      po.items.forEach((pi,pidx)=>{
        if(!(pidx in itemInvV)&&itemKey(pi)===iKey){itemInvV[pidx]=iv;placed.add(i);}
      });
    }));
    // Pass 2b: kunci longgar (nama+hari, abaikan deadline) — menolong item yang
    // deadline-nya diedit di PO setelah invoice dibuat, lalu idx-nya ikut bergeser.
    // Aturan aman sama seperti Pass 3: hanya tautkan kalau kandidatnya tunggal.
    invV.forEach(iv=>(iv.items||[]).forEach(i=>{
      if(placed.has(i))return;
      const lKey=itemKeyLoose(i);
      const cands=po.items.reduce((a,pi,pidx)=>{if(!(pidx in itemInvV)&&itemKeyLoose(pi)===lKey)a.push(pidx);return a;},[]);
      if(cands.length===1){itemInvV[cands[0]]=iv;placed.add(i);}
    }));
    // Pass 3: nama-only fallback — only when unambiguous (exactly one unlinked candidate)
    invV.forEach(iv=>(iv.items||[]).forEach(i=>{
      if(placed.has(i))return;
      const cands=po.items.reduce((a,pi,pidx)=>{if(!(pidx in itemInvV)&&pi.nama===i.nama)a.push(pidx);return a;},[]);
      if(cands.length===1){itemInvV[cands[0]]=iv;placed.add(i);}
      // if cands.length > 1: ambiguous, leave unlinked — safer than wrong link
    }));
  }

  // itemInvD[pidx] = invoice dapur covering that PO item
  const itemInvD={};
  if(po){
    invD.forEach(id2=>{
      if(id2.type==='passthrough'&&id2.pt_inv_id){
        // Pass-through: all PO items already linked to this invV (via itemInvV) are covered by this invD
        po.items.forEach((pi,pidx)=>{
          if(!(pidx in itemInvD)&&itemInvV[pidx]?.id===id2.pt_inv_id)itemInvD[pidx]=id2;
        });
      } else {
        // Normal markup invoice: match by item nama/hari/deadline
        (id2.items||[]).forEach(i=>{
          const storedNama=(i.nama||'').split('\n')[0].replace(/[⚠✕].*/,'').trim();
          // Merged item: match each _src_item to its own PO slot
          if(i._src_items&&i._src_items.length){
            const srcLonggar=new Set();
            const diklaim=[];
            const longgar=(nama,hari)=>`${(nama||'').toLowerCase().trim()}||${hari||''}`;
            i._src_items.forEach(si=>{
              const siKey=`${storedNama.toLowerCase().trim()}||${si.hari||''}||${si.deadline||''}`;
              const siLonggar=longgar(storedNama,si.hari);
              srcLonggar.add(siLonggar);
              let matched=false;
              // Pass 0: kode permanen per sumber — final kalau ada dan valid.
              if(si.poItemId){
                const pidx=po.items.findIndex(pi=>pi.id===si.poItemId);
                if(pidx>=0&&!(pidx in itemInvD)){itemInvD[pidx]=id2;diklaim.push(pidx);matched=true;}
              }
              if(!matched)po.items.forEach((pi,pidx)=>{
                if(matched)return;
                const piKey=`${pi.nama.toLowerCase().trim()}||${pi.hari||''}||${pi.deadline||''}`;
                if(!(pidx in itemInvD)&&piKey===siKey){itemInvD[pidx]=id2;diklaim.push(pidx);matched=true;}
              });
              // Deadline di PO sering diedit setelah invoice dibuat, jadi kunci
              // penuh gampang meleset. Coba nama+hari dulu sebelum jatuh ke nama
              // saja — fallback nama saja mengambil baris bebas pertama dan bisa
              // nyasar ke hari yang salah kalau item yang sama datang beberapa kali.
              if(!matched){
                po.items.forEach((pi,pidx)=>{
                  if(matched)return;
                  if(!(pidx in itemInvD)&&longgar(pi.nama,pi.hari)===siLonggar){itemInvD[pidx]=id2;diklaim.push(pidx);matched=true;}
                });
              }
              if(!matched){
                po.items.forEach((pi,pidx)=>{
                  if(matched)return;
                  if(!(pidx in itemInvD)&&pi.nama.toLowerCase()===storedNama.toLowerCase()){itemInvD[pidx]=id2;diklaim.push(pidx);matched=true;}
                });
              }
            });
            // Satu sumber gabungan bisa bersesuaian dengan lebih dari satu baris PO
            // — mis. item yang sama dibeli dari dua vendor lalu barisnya dipecah.
            // Loop di atas berhenti di baris pertama, jadi sisanya tampak belum
            // ditagih padahal ikut tercakup. Klaim sisanya hanya selama qty yang
            // tertutup belum melewati qty yang benar-benar ditagih di baris ini;
            // begitu pas, berhenti — baris yang memang belum ditagih tidak ikut
            // tertandai lunas. Satuan harus sama, kalau tidak qty-nya tak sebanding.
            const target=i.qty||0;
            let tertutup=diklaim.reduce((s,px)=>s+(po.items[px]?.qty||0),0);
            const satInv=(i.satuan||'').toLowerCase().trim();
            if(target>tertutup){
              po.items.forEach((pi,pidx)=>{
                if(pidx in itemInvD)return;
                if((pi.satuan||'').toLowerCase().trim()!==satInv)return;
                if(!srcLonggar.has(longgar(pi.nama,pi.hari)))return;
                const q=pi.qty||0;
                if(q>0&&tertutup+q<=target){itemInvD[pidx]=id2;tertutup+=q;}
              });
            }
            return;
          }
          const iKey=`${storedNama.toLowerCase().trim()}||${i.hari||''}||${i.deadline||''}`;
          let matched=false;
          // Pass 0: kode permanen — final kalau ada dan itemnya masih ada di PO.
          if(i.poItemId){
            const pidx=po.items.findIndex(pi=>pi.id===i.poItemId);
            if(pidx>=0&&!(pidx in itemInvD)){itemInvD[pidx]=id2;matched=true;}
          }
          // Pass 1: composite key match (nama+hari+deadline)
          if(!matched)po.items.forEach((pi,pidx)=>{
            const piKey=`${pi.nama.toLowerCase().trim()}||${pi.hari||''}||${pi.deadline||''}`;
            if(!(pidx in itemInvD)&&piKey===iKey){itemInvD[pidx]=id2;matched=true;}
          });
          // Pass 2: nama-only if invoice item has no hari/deadline
          if(!i.hari&&!i.deadline){
            po.items.forEach((pi,pidx)=>{
              if(!(pidx in itemInvD)&&pi.nama.toLowerCase()===storedNama.toLowerCase()){itemInvD[pidx]=id2;matched=true;}
            });
          }
          // Pass 3: nama-only fallback jika Pass 1+2 gagal (hari/deadline berubah di PO setelah invoice dibuat)
          if(!matched){
            po.items.forEach((pi,pidx)=>{
              if(!(pidx in itemInvD)&&pi.nama.toLowerCase()===storedNama.toLowerCase())itemInvD[pidx]=id2;
            });
          }
        });
      }
    });
  }

  // itemPassthrough: set of PO item idx where invV is paid via pass-through (no invD needed)
  // Detected by: invV is lunas AND payment catatan contains 'Pass-through' AND no invD covers this item
  const itemPassthrough=new Set();
  if(po){
    invV.forEach(iv=>{
      if(iv.bayar_status!=='lunas')return;
      const isPTPayment=(iv.payments||[]).some(p=>(p.catatan||'').toLowerCase().includes('pass-through'));
      if(!isPTPayment)return;
      // Mark all PO items linked to this invV as pass-through covered
      po.items.forEach((pi,pidx)=>{
        if(itemInvV[pidx]?.id===iv.id&&!(pidx in itemInvD))itemPassthrough.add(pidx);
      });
    });
  }

  const result={invV,invD,itemInvV,itemInvD,itemPassthrough};
  _lookupCache.set(poId,result);
  return result;
}

let _currentPoId=null;
window._spekVisible=false; // default: spek tersembunyi
// ===== DETAIL PO — split into sub-functions for partial re-render =====

function detMetrics(po,t,invVs,invDs){
  const _tInvD=(invDs||[]).reduce((s,d)=>s+d.total,0);
  // modalPO: invV.total sudah termasuk ongkir (dulu dikurangkan 2x di sini),
  // dikurangi retur vendor & biaya item yang ditagih di PO lain.
  const _mp=modalPO(po,invVs);
  const _tInvV=_mp.bruto;
  const _tCB=(invVs||[]).reduce((s,iv)=>s+(iv.cashbacks||[]).reduce((a,c)=>a+c.jumlah,0),0);
  const mBersih=_tInvD>0?_tInvD-_mp.modal+_tCB:(t.wv>0?t.margin+_tCB:null);
  const modalVal=_tInvV>0?_mp.modal:(t.wv>0?t.tv:null);
  const _mpRinci=[_mp.retur?'retur −'+fmt(_mp.retur):'',_mp.alihKeluar?'dialihkan −'+fmt(_mp.alihKeluar):'',_mp.alihMasuk?'dari PO lain +'+fmt(_mp.alihMasuk):''].filter(Boolean).join(' · ');
  const marginSub=_tInvD>0?'dari invoice dapur':t.wv>0?'estimasi':'—';
  return`<div class="mg">
    <div class="met"><div class="ml">Nilai PO</div><div class="mv num">${fmt(t.tp)}</div></div>
    <div class="met"><div class="ml">Modal vendor</div><div class="mv num ${!_tInvV&&t.wv<t.total?'a':''}">${modalVal!==null?fmt(modalVal):'—'}</div><div class="ms">${_tInvV>0?(invVs||[]).length+' inv'+(_mpRinci?' · '+_mpRinci:''):t.wv+'/'+t.total+' terisi'}</div></div>
    <div class="met"><div class="ml">Margin bersih</div><div class="mv num ${mBersih===null?'':mBersih>=0?'g':'r'}">${mBersih!==null?fmt(mBersih):'—'}</div><div class="ms">${marginSub}</div></div>
    <div class="met kirim-ui"><div class="ml">Progres kirim</div><div class="mv">${aktifItems(po).filter(i=>i.status_kirim==='diterima').length}/${t.total}</div><div class="ms">item diterima</div></div>
  </div>${(po.alih_masuk||[]).length?`<div style="padding:8px 11px;background:var(--ibg);border:1px solid var(--ib);border-radius:var(--r);font-size:12px;color:var(--it);margin:-4px 0 12px">
    <b>Stok dari PO lain</b> — ditagih ke dapur di PO ini, biayanya ikut dihitung di modal PO ini:
    ${po.alih_masuk.map(a=>`<div style="font-family:var(--mn);margin-top:3px">${a.dari_no} · ${a.nama} ${a.qty} ${a.satuan}${a.hari?' ('+a.hari+')':''} · ${fmtF(a.biaya)}</div>`).join('')}</div>`:''}`;
}

function detNextSteps(id,po,invV,invD){
  const vendors=[...new Set(aktifItems(po).map(i=>i.vendor).filter(Boolean))];
  const {itemInvV}=buildLookup(id);
  const noVendorItems=po.items.filter((i,idx)=>!i.batal&&!i.stok&&(!i.vendor||!i.harga_vendor)&&!itemInvV[idx]);
  const anyInvVUnpaid=invV.filter(iv=>iv.bayar_status!=='lunas'&&!isPassthrough(iv.id));
  const notKirim=aktifItems(po).filter(i=>i.status_kirim!=='diterima');
  const hasInvD=invD.length>0;
  const anyInvDUnpaid=invD.filter(d=>d.terima_status!=='lunas');

  let rows=[];
  if(noVendorItems.length)rows.push({label:`${noVendorItems.length} item belum ada vendor/harga: ${noVendorItems.slice(0,3).map(i=>i.nama).join(', ')}${noVendorItems.length>3?' +lainnya':''}`,action:`<button class="btn bxs bt" onclick="openNewInvV('${id}')">+ Buat invoice vendor</button>`});
  vendors.filter(v=>!invV.some(iv=>iv.vendor===v)).forEach(v=>rows.push({label:`Vendor "${v}" belum ada invoice`,action:`<button class="btn bxs bt" onclick="openNewInvVForVendor('${id}','${v}')">+ Invoice untuk ${v}</button>`}));
  anyInvVUnpaid.forEach(iv=>rows.push({label:`${iv.no} (${iv.vendor}) belum dibayar — sisa ${fmtF(invVNet(iv).sisa)}`,action:!isPassthrough(iv.id)?`<button class="btn bxs bp" onclick="openBayarInvV('${iv.id}')">Bayar ${iv.no}</button>`:null}));
  if(notKirim.length&&lacakKirim()){
    const urgent=notKirim.filter(i=>i.deadline&&diffDays(i.deadline)<=0);
    rows.push(urgent.length
      ?{urgent:true,label:`${urgent.length} item terlambat/deadline hari ini: ${urgent.map(i=>i.nama).join(', ')}`,action:`<button class="btn bxs bt" onclick="document.querySelector('#det-body .tbl')?.scrollIntoView({behavior:'smooth'})">Lihat tabel ↓</button>`}
      :{label:`${notKirim.length} item belum diterima dapur`,action:`<button class="btn bxs bt" onclick="document.querySelector('#det-body .tbl')?.scrollIntoView({behavior:'smooth'})">Lihat tabel ↓</button>`});
  }
  if(!hasInvD)rows.push({label:'Belum ada invoice ke dapur',action:`<button class="btn bxs bpu" onclick="openNewInvD('${id}')">+ Invoice dapur</button>`});
  anyInvDUnpaid.forEach(d=>rows.push({label:`${d.no} ke ${d.dapur} belum diterima — sisa ${fmtF(d.total-(d.payments||[]).reduce((a,p)=>a+p.jumlah,0))}`,action:`<button class="btn bxs bp" onclick="openTerima('${d.id}')">Rekam terima</button>`}));

  const html=rows.length
    ?rows.map(s=>`<div style="display:flex;align-items:center;gap:10px;padding:7px 10px;background:${s.urgent?'var(--dbg)':'var(--wbg)'};border:1px solid ${s.urgent?'var(--dbd)':'var(--wb)'};border-radius:var(--r);margin-bottom:5px;flex-wrap:wrap;gap:8px">
      <div style="width:14px;height:14px;border-radius:50%;background:${s.urgent?'var(--dn)':'var(--wn)'};flex-shrink:0;display:flex;align-items:center;justify-content:center"><span style="color:#fff;font-size:8px;font-weight:700">!</span></div>
      <span style="flex:1;font-size:12px;min-width:120px">${s.label}</span>
      <div>${s.action||''}</div>
    </div>`).join('')
    :'<div style="padding:8px 10px;background:var(--abg);border:1px solid var(--ab);border-radius:var(--r);font-size:12px;color:var(--at)">✓ Semua tahap selesai untuk PO ini</div>';
  return`<div class="card"><div class="ct">Langkah selanjutnya</div>${html}</div>`;
}

function detItems(id,po,itemInvV,itemInvD,itemPassthrough){
  const _adaStok=(po.alih_masuk||[]).some(a=>stokSisa(a)>0); // menu "Pakai stok dari PO lain"
  const spekVisible=window._spekVisible===true;
  const selMode=window._selMode===true;
  const byHari={};po.items.forEach((item,idx)=>{const k=item.hari||'—';if(!byHari[k])byHari[k]=[];byHari[k].push({...item,_idx:idx});});
  let html=`<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:9px;flex-wrap:wrap;gap:6px">
    <div style="font-size:11px;color:var(--t3);display:flex;align-items:center;gap:7px">
      ${statusIcon(true,false)} Selesai &nbsp; ${statusIcon(false,true)} Perlu aksi &nbsp; ${statusIcon(false,false)} Belum
    </div>
    <button class="btn bxs" onclick="window._spekVisible=!window._spekVisible;showDetail('${id}')">${spekVisible?'Hide spek':'Show spek'}</button>
  </div>`;
  if(selMode)html+=`<div id="sel-actionbar" data-po="${id}" style="position:sticky;top:0;z-index:5;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:7px 10px;margin-bottom:9px;background:var(--wbg);border:1px solid var(--wb);border-radius:var(--r)">
    <div style="font-size:12px;color:var(--wt);min-width:0">
      <div><strong id="sel-count">0</strong> item dipilih<span id="sel-total"></span></div>
      <div id="sel-status" style="font-size:11px;color:var(--t3)"></div>
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button class="btn bxs bt" id="sel-invv-btn" onclick="selBuatInvoice('${id}','v')" disabled>Buat Invoice Vendor</button>
      <button class="btn bxs bpu" id="sel-invd-btn" onclick="selBuatInvoice('${id}','d')" disabled>Buat Invoice Dapur</button>
      <button class="btn bxs" onclick="clearSelItems()">Bersihkan pilihan</button>
      <button class="btn bxs bd-" id="sel-batal-btn" onclick="openBatalkanMassal('${id}')" disabled>Batalkan terpilih</button>
    </div>
  </div>`;
  Object.entries(byHari).forEach(([hari,items])=>{
    const hariId='hari-sec-'+hari.replace(/[^a-z0-9]/gi,'_');
    const dls=items.filter(i=>i.deadline).map(i=>i.deadline).sort();
    const dl=dls[0]||'';const diff=dl?diffDays(dl):null;
    const dlCls=diff===null?'':diff<0?'r':diff===0?'r':diff<=1?'a':'g';
    const _isItemDone=i=>{const idx=i._idx;const ivObj=ivAtauStok(itemInvV[idx],i);const idObj=itemInvD[idx];const isPT=itemPassthrough.has(idx)||!!i.alih;const s3=i.status_kirim==='diterima';return isPT?(!!ivObj&&ivObj.bayar_status==='lunas'&&s3):(!!ivObj&&ivObj.bayar_status==='lunas'&&s3&&!!idObj&&idObj.terima_status==='lunas');};
    const _aktifHari=items.filter(i=>!i.batal);
    const hariDone=_aktifHari.length>0&&_aktifHari.every(_isItemDone);
    const hariBelum=hariDone?0:_aktifHari.filter(i=>!_isItemDone(i)).length;
    html+=`<div style="background:${hariDone?'var(--gbg, #f0fdf4)':'var(--s2)'};padding:5px 10px;border-radius:var(--r);margin:9px 0 4px;display:flex;align-items:center;justify-content:space-between;cursor:pointer;user-select:none" onclick="toggleHariSec('${hariId}')">
      <span style="font-size:12px;font-weight:600;color:${hariDone?'var(--ac)':'var(--t2)'}">
        ${hariDone?'✓ ':''}${hari}
      </span>
      <div style="display:flex;align-items:center;gap:10px">
        ${dl?`<span style="font-size:11px;font-family:var(--mn)" class="${dlCls}">Deadline: ${dl}${diff!==null?' ('+(diff===0?'Hari ini':diff<0?Math.abs(diff)+'h lalu':diff+'h lagi')+')':''}</span>`:''}
        ${hariDone?'<span class="tag tok" style="font-size:10px">Selesai</span>':`<span style="font-size:11px;color:var(--t3)">${hariBelum} item belum selesai</span>`}
        <span id="${hariId}-arrow" style="font-size:11px;color:var(--t3)">▲</span>
      </div>
    </div>
    <div id="${hariId}" style="overflow:hidden;transition:max-height .35s ease;max-height:99999px">`;
    html+=`<div class="det-tbl-wrap" style="margin-bottom:4px"><table class="tbl" style="width:100%"><thead><tr>
      ${selMode?`<th style="width:26px"><input type="checkbox" title="Pilih semua di ${hari}" onchange="toggleSelHari(this,'${hariId}')"></th>`:''}
      <th>Nama</th><th>Kat</th><th style="white-space:nowrap">Tipe</th><th style="white-space:nowrap">Sat</th><th style="white-space:nowrap">Qty</th><th style="white-space:nowrap">Hrg PO</th>
      ${spekVisible?'<th>Spesifikasi</th>':''}
      <th class="col-vendor">Vendor</th><th style="white-space:nowrap">Hrg Vendor</th><th class="col-margin" style="white-space:nowrap">Margin</th>
      <th style="white-space:nowrap" title="Klik untuk detail status">Status</th><th>Aksi</th>
    </tr></thead><tbody>`;
    items.forEach(item=>{
      const idx=item._idx;
      const ip=(item.qty||0)*(item.harga_po||0);
      const nk=item.nota_key?getFile(item.nota_key):null;
      const ivObj=ivAtauStok(itemInvV[idx],item);const idObj=itemInvD[idx];
      const ivItemMatch=ivObj?.items?.find(i=>i.nama===item.nama);
      const displayVendor=item.vendor||(item.stok?'Stok '+item.stok.dari_no:'')||ivObj?.vendor||'';
      const displayHargaV=item.harga_vendor||(ivItemMatch?(ivItemMatch.harga_vendor_po!=null?ivItemMatch.harga_vendor_po:ivItemMatch.harga_vendor):0);
      const iv2=displayHargaV?(item.qty||0)*displayHargaV:null;
      const im=iv2!==null?ip-iv2:null;
      const mc=im===null?'mzero':im>0?'mpos':'mneg';
      const isPT=itemPassthrough.has(idx)||!!item.alih; // alih: ditagih ke dapur di PO lain
      const s2w=ivObj&&ivObj.bayar_status!=='lunas';
      const s3=item.status_kirim==='diterima';const s3w=item.status_kirim==='dikirim';
      const s5w=idObj&&idObj.terima_status!=='lunas';
      const allDone=isPT?(!!ivObj&&ivObj.bayar_status==='lunas'&&s3):(!!ivObj&&ivObj.bayar_status==='lunas'&&s3&&!!idObj&&idObj.terima_status==='lunas');
      const hasWarn=!isPT&&(s2w||s5w||(!ivObj)||(!s3&&!s3w&&item.deadline&&diffDays(item.deadline)<=0))||isPT&&(s2w||(!ivObj)||(!s3&&!s3w&&item.deadline&&diffDays(item.deadline)<=0));
      const rowStatus=allDone?'done':hasWarn?'todo':'running';
      html+=`<tr data-status="${rowStatus}" data-kat="${item.kat||''}" data-vendor="${displayVendor.toLowerCase()}" data-nama="${item.nama.toLowerCase()}"${item.batal?' style="opacity:.5"':''}>
        ${selMode?`<td style="text-align:center">${item.batal||!item.id?'':`<input type="checkbox" class="item-sel-cb" data-hari="${hariId}" value="${item.id}" onchange="onSelCbChange(this)">`}</td>`:''}
        <td style="font-weight:500;min-width:110px">${item.batal?`<s>${item.nama}</s> <span class="tag tno" style="font-size:9px" title="${(item.batal.alasan||'').replace(/"/g,'')} · ${item.batal.tgl||''}">Dibatalkan</span>`:item.nama}${item.alih?`<br><span class="tag tin" style="font-size:9px" title="${(item.alih.catatan||'').replace(/"/g,'')}">→ ditagih di ${item.alih.ke_no}</span>`:''}${item.stok?`<br><span class="tag tin" style="font-size:9px">← stok ${item.stok.dari_no}</span>`:''}${item.catatan_terima?`<br><span class="tag tno" style="font-size:9px;cursor:help" title="${(item.catatan_terima.teks||'').replace(/"/g,'')} · ${item.catatan_terima.by||''} ${item.catatan_terima.tgl||''}">⚠ tanpa nota</span>`:''}${item.retur?`<br><span style="font-size:9px;color:var(--dn)">Retur: ${fmtF(item.retur.val)}</span>`:''}</td>
        <td><select onchange="setItemKat('${id}',${idx},this.value)" style="font-size:10px;padding:2px 4px;width:74px;background:var(--bg);border:1px solid var(--bd);border-radius:3px;color:var(--tx)"><option value="">—</option>${getCats().map(c=>`<option value="${c}" ${item.kat===c?'selected':''}>${c}</option>`).join('')}</select></td>
        <td>${tipeTag(item.tipe_kirim)}</td>
        <td style="white-space:nowrap">${item.satuan}</td>
        <td class="num" style="white-space:nowrap">${item.qty}</td>
        <td class="num" style="white-space:nowrap">${fmtF(item.harga_po)}</td>
        ${spekVisible?`<td style="font-size:11px;color:var(--t2);max-width:150px;word-break:break-word">${item.spek||'—'}</td>`:''}
        <td class="col-vendor" style="font-size:12px">${displayVendor||`<button class="btn bxs bt" onclick="openNewInvVForVendor('${id}','','${item.id||''}',${idx})">+ Isi via invoice</button>`}</td>
        <td style="white-space:nowrap">${displayHargaV?`<span class="num">${fmtF(displayHargaV)}</span>`:`<button class="btn bxs bt" onclick="openNewInvVForVendor('${id}','${displayVendor||''}','${item.id||''}',${idx})">+ Isi via invoice</button>`}</td>
        <td class="col-margin ${mc}" style="white-space:nowrap">${im!==null?fmtF(im):'—'}</td>
        <td style="text-align:center">
          ${item.batal?`<span style="font-size:10px;font-family:var(--mn);color:var(--t3)">Dibatalkan</span>`:`
          <button class="stat-btn" data-stat-trigger onclick="showStatPopup(event,'${id}',${idx})" title="Lihat detail status & aksi">${statusIcon(allDone,hasWarn)}</button>
          <div style="margin-top:2px"><button class="stat-btn" data-stat-trigger onclick="showStatPopup(event,'${id}',${idx})" style="width:auto;height:auto;border-radius:3px;padding:1px 5px;font-size:9px;font-family:var(--mn);color:${allDone?'var(--ac)':hasWarn?'var(--wn)':'var(--t3)'};text-decoration:underline;text-underline-offset:2px">${allDone?'✓ Selesai':hasWarn?'! Perlu aksi':'· Berjalan'}</button></div>
          ${nk?`<div style="margin-top:2px"><span class="tag tin" style="cursor:pointer;font-size:9px" onclick="viewNota('${item.nota_key}','${item.nama}')">📎</span></div>`:''}`}
        </td>
        <td>
          <div style="display:flex;align-items:center;gap:4px">
            ${item.batal?'':`<button class="btn bxs bt kirim-ui" onclick="openKirim('${id}',${idx})">Kirim</button>`}
            <div class="kbb">
              <button class="kbb-btn" onclick="openKbb('kbb-item-${id}-${idx}',event)">⋯</button>
              <div class="kbb-menu" id="kbb-item-${id}-${idx}">
                <button onclick="openItemEdit('${id}',${idx});document.getElementById('kbb-item-${id}-${idx}').classList.remove('open')">Edit</button>
                <button onclick="openSplitItem('${id}',${idx});document.getElementById('kbb-item-${id}-${idx}').classList.remove('open')">Split item</button>
                <button onclick="openGantiItem('${id}',${idx});document.getElementById('kbb-item-${id}-${idx}').classList.remove('open')">Ganti item</button>
                ${item.batal||item.stok?'':item.alih?`<button onclick="batalAlihItem('${id}','${item.id}');document.getElementById('kbb-item-${id}-${idx}').classList.remove('open')">Batalkan tagih di PO lain</button>`:`<button onclick="openAlihItem('${id}','${item.id}');document.getElementById('kbb-item-${id}-${idx}').classList.remove('open')">Tagih di PO lain…</button>`}
                ${item.stok?`<button onclick="lepasStokItem('${id}','${item.id}');document.getElementById('kbb-item-${id}-${idx}').classList.remove('open')">Lepas stok dari PO lain</button>`:(!item.batal&&!item.alih&&!itemInvV[idx]&&_adaStok)?`<button onclick="openStokItem('${id}','${item.id}');document.getElementById('kbb-item-${id}-${idx}').classList.remove('open')">Pakai stok dari PO lain…</button>`:''}
                <div class="kbb-div"></div>
                ${item.batal
                  ?`<button onclick="batalkanUndo('${id}','${item.id}');document.getElementById('kbb-item-${id}-${idx}').classList.remove('open')">Aktifkan lagi</button>`
                  :`<button class="kd" onclick="hapusItem('${id}',${idx});document.getElementById('kbb-item-${id}-${idx}').classList.remove('open')">Hapus</button>`}
              </div>
            </div>
          </div>
        </td>
      </tr>`;
    });
    html+='</tbody></table></div>';
    // Mobile cards
    html+=`<div class="det-item-cards" style="display:none">`;
    items.forEach(item=>{
      const idx=item._idx;
      const ip=(item.qty||0)*(item.harga_po||0);
      const iv2=item.harga_vendor?(item.qty||0)*(item.harga_vendor||0):null;
      const im=iv2!==null?ip-iv2:null;
      const ivObj2=ivAtauStok(itemInvV[idx],item);const isPT2=itemPassthrough.has(idx)||!!item.alih;
      const allDone2=isPT2?(!!ivObj2&&ivObj2.bayar_status==='lunas'&&item.status_kirim==='diterima'):(!!ivObj2&&ivObj2.bayar_status==='lunas'&&item.status_kirim==='diterima'&&!!itemInvD[idx]&&itemInvD[idx].terima_status==='lunas');
      const hasWarn2=!allDone2&&((!ivObj2)||(ivObj2&&ivObj2.bayar_status!=='lunas')||(item.deadline&&diffDays(item.deadline)<=0));
      const statusLabel=allDone2?'✓ Selesai':hasWarn2?'! Perlu aksi':'· Berjalan';
      const statusColor=allDone2?'var(--ac)':hasWarn2?'var(--wn)':'var(--t3)';
      const statusBg=allDone2?'var(--abg)':hasWarn2?'var(--wbg)':'var(--s2)';
      html+=`<div data-status="${allDone2?'done':hasWarn2?'todo':'running'}" data-kat="${item.kat||''}" data-vendor="${(item.vendor||'').toLowerCase()}" data-nama="${item.nama.toLowerCase()}" style="padding:10px 0;border-bottom:1px solid var(--bd)${item.batal?';opacity:.5':''}">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:4px">
          ${selMode&&!item.batal&&item.id?`<input type="checkbox" class="item-sel-cb" data-hari="${hariId}" value="${item.id}" onchange="onSelCbChange(this)" style="margin-top:2px;flex-shrink:0">`:''}
          <div style="font-weight:500;font-size:13px;flex:1">${item.batal?`<s>${item.nama}</s> <span class="tag tno" style="font-size:9px">Dibatalkan</span>`:item.nama}${item.alih?` <span class="tag tin" style="font-size:9px">→ ${item.alih.ke_no}</span>`:''}${item.stok?` <span class="tag tin" style="font-size:9px">← stok ${item.stok.dari_no}</span>`:''}</div>
          ${item.batal?`<span style="flex-shrink:0;padding:2px 7px;font-size:10px;color:var(--t3)">Dibatalkan</span>`:`<button class="stat-btn" data-stat-trigger onclick="showStatPopup(event,'${id}',${idx})" style="flex-shrink:0;padding:2px 7px;font-size:10px;border-radius:9px;background:${statusBg};color:${statusColor};border:none;cursor:pointer">${statusLabel}</button>`}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:4px">
          <span style="font-size:11px;color:var(--t3);font-family:var(--mn)">${item.qty} ${item.satuan}</span>
          <span style="font-size:11px;color:var(--in)">${item.tipe_kirim==='fresh'?'Fresh':'Bulk'}</span>
          ${item.vendor?`<span style="font-size:11px;color:var(--t2)">${item.vendor}</span>`:'<span style="font-size:11px;color:var(--t3)">Belum ada vendor</span>'}
          ${item.deadline?`<span style="font-size:11px;color:var(--t3);font-family:var(--mn)">Jt: ${item.deadline}</span>`:''}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">
          <span style="font-size:11px;color:var(--t2)">PO: ${fmtF(item.harga_po)}${item.harga_vendor?' · Vendor: '+fmtF(item.harga_vendor):''}</span>
          <span style="font-size:11px;font-family:var(--mn);font-weight:500;color:${im===null?'var(--t3)':im>=0?'var(--ac)':'var(--dn)'}">${im===null?'—':fmtF(im)}</span>
        </div>
        <div style="display:flex;gap:5px">
          ${item.batal?'':`<button class="btn bxs bt kirim-ui" onclick="openKirim('${id}',${idx})" style="font-size:11px;padding:4px 8px">Kirim</button>`}
          <div class="kbb"><button class="kbb-btn" onclick="openKbb('kbb-mob-${id}-${idx}',event)" style="font-size:11px;padding:4px 8px">⋯</button>
            <div class="kbb-menu" id="kbb-mob-${id}-${idx}">
              <button onclick="openItemEdit('${id}',${idx})">Edit</button>
              <button onclick="openSplitItem('${id}',${idx})">Split item</button>
              <button onclick="openGantiItem('${id}',${idx})">Ganti item</button>
              ${item.batal||item.stok?'':item.alih?`<button onclick="batalAlihItem('${id}','${item.id}')">Batalkan tagih di PO lain</button>`:`<button onclick="openAlihItem('${id}','${item.id}')">Tagih di PO lain…</button>`}
              ${item.stok?`<button onclick="lepasStokItem('${id}','${item.id}')">Lepas stok dari PO lain</button>`:(!item.batal&&!item.alih&&!itemInvV[idx]&&_adaStok)?`<button onclick="openStokItem('${id}','${item.id}')">Pakai stok dari PO lain…</button>`:''}
              <button onclick="showStatPopup(event,'${id}',${idx})">Lihat status</button>
              <div class="kbb-div"></div>
              ${item.batal
                ?`<button onclick="batalkanUndo('${id}','${item.id}')">Aktifkan lagi</button>`
                :`<button class="kd" onclick="hapusItem('${id}',${idx})">Hapus</button>`}
            </div>
          </div>
        </div>
      </div>`;
    });
    html+=`</div></div>`;
  });
  return html;
}

function detVendorSummary(id,po,invV,invD){
  // Build invDItemMap to resolve harga_dapur per item (same logic as buildLaporanData)
  const invDItemMap={};
  const passThroughInvVIds=new Set();
  const _cleanNama=n=>(n||'').split('\n')[0].replace(/[⚠✕].*/,'').trim();
  (invD||[]).forEach(d=>{
    if(d.type==='passthrough'){if(d.pt_inv_id)passThroughInvVIds.add(d.pt_inv_id);return;}
    (d.items||[]).forEach(i=>{
      const iNama=_cleanNama(i.nama);
      const key=`${iNama}||${i.hari||''}`;
      if(!(key in invDItemMap))invDItemMap[key]=i.harga_dapur;
      const fallback=`${iNama}||__any__`;
      if(!(fallback in invDItemMap))invDItemMap[fallback]=i.harga_dapur;
    });
  });

  const byVendor={};po.items.forEach((item,idx)=>{if(item.batal)return;const v=item.vendor||'(Belum)';if(!byVendor[v])byVendor[v]=[];byVendor[v].push({...item,_idx:idx});});
  let html='';
  Object.entries(byVendor).forEach(([vname,vitems])=>{
    const vInvV=invV.filter(iv=>iv.vendor===vname);
    const totalV=vitems.reduce((s,i)=>s+(i.qty||0)*(i.harga_vendor||0),0);
    // Compute margin: use harga_dapur (actual) where available, harga_po (estimasi) otherwise
    let totalRevenue=0;let hasEstimate=false;
    vitems.forEach(i=>{
      const nm=(i.nama||'').trim();
      const diKey=`${nm}||${i.hari||''}`;
      const bestIv=vInvV.find(iv=>(iv.items||[]).some(ii=>(ii.nama||'').trim()===nm&&(ii.hari||'')===(i.hari||'')));
      let hd=null;
      if(invDItemMap[diKey]!=null)hd=invDItemMap[diKey];
      else if(invDItemMap[`${nm}||__any__`]!=null)hd=invDItemMap[`${nm}||__any__`];
      else if(passThroughInvVIds.has(bestIv?.id))hd=i.harga_vendor;
      if(hd!=null){totalRevenue+=(i.qty||0)*hd;}
      else{totalRevenue+=(i.qty||0)*(i.harga_po||0);if(i.harga_vendor>0)hasEstimate=true;}
    });
    const margin=totalRevenue-totalV;const vObj=getVendorObj(vname);
    const allBayar=vInvV.length>0&&vInvV.every(iv=>iv.bayar_status==='lunas');
    html+=`<div class="vblock"><div class="vblock-hdr">
      <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap">
        <span style="font-weight:600;font-size:13px">${vname}</span>
        ${vObj?.cashback?'<span class="tag tpu">Cashback</span>':''}
        ${vObj?.hp?`<span style="font-size:11px;font-family:var(--mn);color:var(--t3)">${vObj.hp}</span>`:''}
        ${totalV>0?`<span class="num" style="font-size:12px;color:var(--t2)">Modal: ${fmtF(totalV)}</span><span class="num" style="font-size:12px;${margin>=0?'color:var(--ac)':'color:var(--dn)'}">Margin: ${fmtF(margin)}${hasEstimate?'<span style="font-size:10px;color:var(--t3);font-weight:400"> estimasi</span>':''}</span>`:'<span style="font-size:11px;color:var(--t3)">Harga belum diisi</span>'}
      </div>
      <div class="bg">
        ${vInvV.map(iv=>`<span class="tag ${iv.bayar_status==='lunas'?'tok':'tno'}">${iv.no} ${iv.bayar_status==='lunas'?'✓':'Blm bayar'}</span>`).join('')}
        ${!allBayar&&vname!=='(Belum)'?`<button class="btn bsm bt" onclick="openNewInvVForVendor('${id}','${vname}')">+ Invoice</button>`:''}
        ${vname!=='(Belum)'&&vInvV.length?`<button class="btn bsm bi" onclick="openRekapVendor('${id}','${encodeURIComponent(vname)}')">Rekap →</button>`:''}
      </div>
    </div></div>`;
  });
  return`<div class="card"><div class="ct">Ringkasan per vendor</div>${html}</div>`;
}

function detInvV(id,invV){
  if(!invV.length)return'';
  return'<div class="card"><div class="ct">Invoice Vendor</div>'+invV.map(iv=>{
    const n=invVNet(iv);const vObj=getVendorObj(iv.vendor);const cbTotal=(iv.cashbacks||[]).reduce((s,c)=>s+c.jumlah,0);
    return`<div class="inv-card"><div class="inv-hdr">
      <div>
        <span style="font-weight:600;font-size:13px">${iv.no}</span>
        <span class="tag ${iv.bayar_status==='lunas'?'tok':'tno'}" style="margin-left:4px">${iv.bayar_status==='lunas'?'Lunas':'Blm dibayar'}</span>
        ${(vObj?.cashback||hasCashback(iv.vendor))?'<span class="tag tpu" style="margin-left:3px">Cashback</span>':''}
        <div style="font-size:11px;color:var(--t3);font-family:var(--mn);margin:2px 0">${iv.vendor} · ${iv.tgl}${iv.jatuh?' · Jt: '+iv.jatuh:''}</div>
        <div style="font-size:12px;display:flex;gap:10px;flex-wrap:wrap;margin-top:3px">
          <span>Total: <strong class="num">${fmtF(iv.total)}</strong></span>
          ${n.retur>0?`<span style="color:var(--dn)">Retur: -${fmtF(n.retur)}</span><span>Net: <strong class="num">${fmtF(n.netTotal)}</strong></span>`:''}
          <span class="${n.sisa>0?'r':'g'}">Sisa: ${fmtF(n.sisa)}</span>
          ${cbTotal>0?`<span style="color:var(--pu)">CB: +${fmtF(cbTotal)}</span>`:''}
        </div>
        <div style="font-size:10px;color:var(--t3);margin-top:3px">Item: ${groupInvVItems(iv.items).map(i=>`${i.nama} (${i.qty} ${i.satuan})`).join(', ')}</div>
      </div>
      <div class="bg">
        ${iv.bayar_status!=='lunas'&&!isPassthrough(iv.id)?`<button class="btn bsm bp" onclick="openBayarInvV('${iv.id}')">Rekam bayar</button>`:iv.bayar_status!=='lunas'?'<span class="tag ttl" style="font-size:10px">Pass-through</span>':''}
        <button class="btn bsm bw" onclick="openEditInvV('${iv.id}')">Edit qty/harga</button>
        ${!isPassthrough(iv.id)?`<button class="btn bsm bw" onclick="openKonversiPT('${iv.id}')">Konversi PT</button>`:''}
        ${(vObj?.cashback||hasCashback(iv.vendor))&&!cbTotal?`<button class="btn bsm bpu" onclick="openCashback('${iv.id}')">+ Cashback</button>`:''}
        <button class="btn bsm bw" onclick="openRetur('${iv.id}')">+ Retur</button>
        <button class="btn bsm" onclick="printInvV('${iv.id}')">🖨</button>
      </div>
    </div>
    ${(iv.edits||[]).length?`<div style="margin-top:5px;padding:5px 8px;background:var(--wbg);border-radius:var(--r);font-size:10px;color:var(--wt)">Histori revisi: ${iv.edits.map(e=>`${e.tgl} — ${e.catatan||'Revisi harga'}`).join(' · ')}</div>`:''}
    ${(iv.returs||[]).length?`<div style="margin-top:4px;padding:5px 8px;background:var(--dbg);border-radius:var(--r)">${iv.returs.map(r=>`<div style="font-size:10px;color:var(--dt)">${r.tgl}: Retur ${fmtF(r.val)} — ${r.ket}</div>`).join('')}</div>`:''}
    ${(iv.payments||[]).length?`<div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--bd)">${iv.payments.map(p=>`<div class="pay-row"><span>${p.tgl} · <strong>${getRekNama(p.rek_id)}</strong></span><span class="num r">-${fmtF(p.jumlah)}</span>${p.catatan?`<span style="color:var(--t3);font-size:10px">${p.catatan}</span>`:''}</div>`).join('')}</div>`:''}
    ${(iv.cashbacks||[]).length?`<div style="margin-top:4px;padding:4px 8px;background:var(--pbg);border-radius:var(--r)">${iv.cashbacks.map(c=>`<div style="font-size:10px;color:var(--pt)">${c.tgl}: CB ${fmtF(c.jumlah)} — ${getRekNama(c.rek_id)}</div>`).join('')}</div>`:''}
    </div>`;
  }).join('')+'</div>';
}

function detInvD(id,invD){
  if(!invD.length)return'';
  return'<div class="card"><div class="ct">Invoice ke Dapur</div>'+invD.map(id2=>{
    const recv=(id2.payments||[]).reduce((s,p)=>s+p.jumlah,0);const sisa=id2.total-recv;
    return`<div class="inv-card"><div class="inv-hdr">
      <div>
        <span style="font-weight:600;font-size:13px">${id2.no}</span>
        ${id2.type==='passthrough'?'<span class="tag tpu" style="margin-left:3px">Pass-through</span>':''}
        <span class="tag ${id2.terima_status==='lunas'?'tok':'tno'}" style="margin-left:3px">${id2.terima_status==='lunas'?'Lunas':'Blm diterima'}</span>
        <div style="font-size:11px;color:var(--t3);font-family:var(--mn);margin:2px 0">${id2.dapur} · ${id2.tgl}${id2.jatuh?' · Jt: '+id2.jatuh:''}</div>
        <div style="font-size:12px;display:flex;gap:10px;flex-wrap:wrap;margin-top:3px">
          <span>Total: <strong class="num">${fmtF(id2.total)}</strong></span>
          <span class="${sisa>0?'a':'g'}">Sisa: ${fmtF(sisa)}</span>
        </div>
      </div>
      <div class="bg">
        ${id2.terima_status!=='lunas'?`<button class="btn bsm bp" onclick="openTerima('${id2.id}')">Rekam terima</button>`:''}
        ${id2.type==='passthrough'&&id2.pt_inv_id?`<button class="btn bsm bt" onclick="showInvVDetail('${id2.pt_inv_id}')">Lihat inv vendor</button>`:''}
        ${id2.type==='passthrough'&&id2.terima_status==='lunas'&&id2.pt_inv_id&&(()=>{const ptV=getInvV().find(v=>v.id===id2.pt_inv_id);return ptV&&ptV.bayar_status!=='lunas';})()
          ?`<button class="btn bsm bt" onclick="sinkronPTdenganPesan('Invoice vendor diupdate!','Invoice vendor sudah lunas')">Sync vendor lunas</button>`:''}
        <button class="btn bsm" onclick="printInvD('${id2.id}')">🖨</button>
      </div>
    </div>
    ${(id2.payments||[]).length?`<div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--bd)">${id2.payments.map(p=>`<div class="pay-row"><span>${p.tgl} · <strong>${getRekNama(p.rek_id)}</strong></span><span class="num g">+${fmtF(p.jumlah)}</span></div>`).join('')}</div>`:''}
    </div>`;
  }).join('')+'</div>';
}

function detRevisions(po){
  if(!po.revisions?.length)return'';
  return'<div class="card"><div class="ct">Histori revisi PO</div>'+po.revisions.map((rev,ri)=>`<div style="padding:6px 0;border-bottom:1px solid var(--bd)"><div style="font-size:10px;font-family:var(--mn);color:var(--t3);margin-bottom:2px">Revisi #${ri+1} — ${rev.tgl}</div>${rev.changes.map(c=>`<div style="font-size:12px;margin:1px 0"><strong>${c.nama}</strong>: ${c.qty_lama!==c.qty_baru?`Qty ${c.qty_lama}→${c.qty_baru} `:''}${c.harga_lama!==c.harga_baru?`Hrg ${fmtF(c.harga_lama)}→${fmtF(c.harga_baru)} `:''}${c.alasan?`<span style="color:var(--t3)">(${c.alasan})</span>`:''}</div>`).join('')}</div>`).join('')+'</div>';
}

function showDetail(id){
  if(_currentPoId!==id)window._selMode=false; // mode pilih tidak ikut pindah PO
  _currentPoId=id;
  const po=getPOs().find(p=>p.id===id);if(!po)return;
  setLastPO(id); // pintasan sidebar — nav() di akhir fungsi ini yang merender ulang
  const t=poTotals(po);
  const {invV,invD,itemInvV,itemInvD,itemPassthrough}=buildLookup(id);

  // Header
  document.getElementById('det-t').textContent=po.no+' — '+fmtDapurKode(po.dapur);
  document.getElementById('det-s').innerHTML=po.date+' · '+t.total+' item'+(po.catatan?' · '+po.catatan:'')+' '+jenisBadge(po.jenis)+
    (po.tahan_arsip?` <span class="tag tin" style="font-size:9px" title="Tidak masuk antrean arsip">↩ dari arsip ${po.tahan_arsip.tgl||''}</span> <button class="btn bxs" onclick="izinkanArsipLagi('${id}')">Izinkan diarsip lagi</button>`:'');
  document.getElementById('det-act').innerHTML=`
    <button class="btn bsm bp" onclick="openBuatPOV('${id}')">📤 PO ke Vendor</button>
    <button class="btn bsm bt" onclick="openNewInvV('${id}')">+ Invoice Vendor</button>
    <button class="btn bsm bpu" onclick="openNewInvD('${id}')">+ Invoice Dapur</button>
    <button class="btn bsm bi" onclick="openTambahItem('${id}')">+ Tambah Item</button>
    <button class="btn bsm" onclick="openUpdatePO('${id}')" title="Samakan PO dengan spreadsheet dapur">⟳ Update PO</button>
    <button class="btn bsm ${window._selMode?'bd-':''}" onclick="toggleSelMode('${id}')">${window._selMode?'✕ Selesai pilih':'☑ Pilih item'}</button>
    <button class="btn bsm" onclick="clonePO('${id}')">Clone PO</button>
    <button class="btn bsm" onclick="openLaporanPO('${id}')">📄 Laporan</button>`;

  // Filter bar + items section with sub-function calls
  const filterBar=`<div class="card"><div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:9px;flex-wrap:wrap;gap:8px">
    <div class="ct" style="margin:0">Detail item per hari</div>
    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
      <select id="det-f-stat" onchange="filterDetItems()" style="font-size:11px;padding:3px 6px;width:auto"><option value="">Semua status</option><option value="todo">Perlu aksi</option><option value="done">Selesai</option><option value="running">Berjalan</option></select>
      <select id="det-f-kat" onchange="filterDetItems()" style="font-size:11px;padding:3px 6px;width:auto"><option value="">Semua kategori</option>${getCats().map(c=>`<option value="${c}">${c}</option>`).join('')}</select>
      <select id="det-f-vendor" onchange="filterDetItems()" style="font-size:11px;padding:3px 6px;width:auto"><option value="">Semua vendor</option>${[...new Set(aktifItems(po).map(i=>i.vendor).filter(Boolean))].map(v=>`<option value="${v}">${v}</option>`).join('')}</select>
      <div style="display:flex;align-items:center;gap:5px">
        <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" style="opacity:.4;flex-shrink:0"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input type="text" id="det-srch" placeholder="Cari item..." style="font-size:11px;padding:4px 7px;width:130px" oninput="filterDetItems()">
      </div>
      <span id="det-srch-cnt" style="font-size:10px;color:var(--t3);font-family:var(--mn);white-space:nowrap"></span>
    </div>
  </div>${detItems(id,po,itemInvV,itemInvD,itemPassthrough)}</div>`;

  // Preserve hari section collapse state before re-render
  const _collapsedHari=new Set();
  document.querySelectorAll('[id^="hari-sec-"]').forEach(el=>{
    if(el.style.maxHeight==='0px')_collapsedHari.add(el.id);
  });

  document.getElementById('det-body').innerHTML=
    detMetrics(po,t,invV,invD)+
    detNextSteps(id,po,invV,invD)+
    filterBar+
    detVendorSummary(id,po,invV,invD)+
    detInvV(id,invV)+
    detInvD(id,invD)+
    detRevisions(po);

  // Sisa pilihan setelah invoice dari mode pilih disimpan (vendor campur)
  if(window._selMode&&window._selRestore&&window._selRestore.poId===id){
    const keep=new Set(window._selRestore.ids);
    document.querySelectorAll('.item-sel-cb').forEach(c=>{c.checked=keep.has(c.value);});
    updSelCount();
  }
  window._selRestore=null;

  // Restore collapsed state after render
  if(_collapsedHari.size>0){
    _collapsedHari.forEach(hariId=>{
      const el=document.getElementById(hariId);
      const arrow=document.getElementById(hariId+'-arrow');
      if(el){el.style.maxHeight='0px';}
      if(arrow)arrow.textContent='▼';
    });
  }

  nav('detail-po');
}


function setItemKat(poId,idx,kat){const pos=getPOs();const po=pos.find(p=>p.id===poId);if(!po||!po.items[idx])return;po.items[idx].kat=kat;setPOs(pos);showToast('Kategori disimpan');}

// ===== EDIT ITEM PO =====
function escHtmlIE(v){return String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function escAttrIE(v){return escHtmlIE(v).replace(/"/g,'&quot;');}
function openItemEdit(poId,idx){
  const po=getPOs().find(p=>p.id===poId);if(!po)return;const item=po.items[idx];if(!item)return;
  document.getElementById('ie-po-id').value=poId;document.getElementById('ie-idx').value=idx;
  document.getElementById('item-edit-info').textContent=item.nama+(item.hari?' · '+item.hari:'');
  document.getElementById('ie-qty').value=item.qty||'';
  document.getElementById('ie-satuan').value=item.satuan||'';
  document.getElementById('ie-harga-po').value=item.harga_po||'';
  // Kategori: isi dari master (getCats) + kategori item sendiri kalau tidak ada di
  // daftar, supaya simpan lewat dialog ini tidak pernah mengosongkan kategori.
  const katSel=document.getElementById('ie-kat');
  const kats=[...getCats()];if(item.kat&&!kats.includes(item.kat))kats.push(item.kat);
  katSel.innerHTML='<option value="">—</option>'+kats.map(k=>`<option value="${escAttrIE(k)}">${escHtmlIE(k)}</option>`).join('');
  katSel.value=item.kat||'';
  document.getElementById('ie-tipe').value=item.tipe_kirim||'fresh';
  // Deadline: input type=date hanya bisa menampilkan YYYY-MM-DD. Deadline teks
  // (mis. "Minggu, 15 November 2026 MAX pukul 19.00 WIB") ditampilkan sebagai
  // catatan dan TIDAK diubah saat simpan kecuali user memilih tanggal baru.
  const dlIn=document.getElementById('ie-deadline');const dlNote=document.getElementById('ie-deadline-note');
  const dl=item.deadline||'';const dlIsDate=/^\d{4}-\d{2}-\d{2}$/.test(dl);
  dlIn.value=dlIsDate?dl:'';dlIn.dataset.orig=dlIn.value;
  if(dl&&!dlIsDate){dlNote.textContent='Tersimpan: '+dl+' (tidak berubah kecuali dipilih tanggal baru)';dlNote.style.display='block';}
  else{dlNote.textContent='';dlNote.style.display='none';}
  document.getElementById('ie-spek').value=item.spek||'';
  document.getElementById('ie-harga-vendor').value=item.harga_vendor||'';
  document.getElementById('ie-alasan').value='';
  // Warning jika item sudah punya invV atau invD
  const warnEl=document.getElementById('item-edit-warn');
  const {itemInvV,itemInvD}=buildLookup(poId);
  const hasInvV=!!itemInvV[idx];const hasInvD=!!itemInvD[idx];
  if(hasInvV||hasInvD){
    const parts=[];
    if(hasInvV)parts.push('invoice vendor ('+itemInvV[idx].no+')');
    if(hasInvD)parts.push('invoice dapur ('+itemInvD[idx].no+')');
    warnEl.innerHTML='⚠ Item ini sudah punya '+parts.join(' dan ')+'. Mengubah <strong>satuan</strong> akan ditawarkan untuk disinkronkan ke invoice saat disimpan. Tapi <strong>qty dan harga di sini tidak mengubah invoice</strong> — perbarui invoice secara terpisah jika keduanya berubah.';
    warnEl.dataset.invvNo=hasInvV?itemInvV[idx].no:'';
    warnEl.style.display='block';
  } else {
    warnEl.dataset.invvNo='';
    warnEl.style.display='none';
  }
  openModal('modal-item');
}
function saveItemEdit(){
  const poId=document.getElementById('ie-po-id').value;const idx=parseInt(document.getElementById('ie-idx').value);
  const pos=getPOs();const po=pos.find(p=>p.id===poId);if(!po)return;const item=po.items[idx];if(!item)return;
  const oldQty=item.qty;const oldHP=item.harga_po;const oldSat=item.satuan;
  item.qty=parseFloat(document.getElementById('ie-qty').value)||item.qty;
  item.satuan=document.getElementById('ie-satuan').value.trim()||item.satuan;
  item.harga_po=parseFloat(document.getElementById('ie-harga-po').value)||item.harga_po;
  const newHV=parseFloat(document.getElementById('ie-harga-vendor').value);
  if(newHV>0){item.harga_vendor=newHV;if(item.satuan_konv)delete item.satuan_konv;}
  item.kat=document.getElementById('ie-kat').value;
  item.tipe_kirim=document.getElementById('ie-tipe').value;
  // Deadline hanya ditimpa kalau user benar-benar mengubah tanggal di dialog.
  // Penting: deadline ikut jadi kunci pencocokan item↔invoice (itemKey).
  const dlIn=document.getElementById('ie-deadline');
  if(dlIn.value!==(dlIn.dataset.orig||''))item.deadline=dlIn.value;
  const oldSpek=item.spek||'';const newSpek=document.getElementById('ie-spek').value.trim();
  if(newSpek!==oldSpek)item.spek=newSpek;
  const alasan=document.getElementById('ie-alasan').value.trim();
  const changes=[];
  if(item.qty!==oldQty||item.harga_po!==oldHP){
    changes.push({nama:item.nama,qty_lama:oldQty,qty_baru:item.qty,harga_lama:oldHP,harga_baru:item.harga_po,alasan:alasan||'Edit item'});
  }
  if(newSpek!==oldSpek){
    changes.push({nama:item.nama,qty_lama:item.qty,qty_baru:item.qty,harga_lama:item.harga_po,harga_baru:item.harga_po,alasan:'Spesifikasi: "'+(oldSpek||'—')+'" → "'+(newSpek||'—')+'"'+(alasan?' — '+alasan:'')});
  }
  if(changes.length){
    if(!po.revisions)po.revisions=[];
    po.revisions.push({tgl:today(),changes});
  }
  addLog('edit_item','Edit item','item',poId,po?.no,item?.nama||'');
  const satSynced=item.satuan!==oldSat?syncSatuanKeInvoice(po,item,oldSat):false;
  if(!satSynced)setPOs(pos);
  closeModal('modal-item');
  const _invvNo=document.getElementById('item-edit-warn').dataset.invvNo||'';
  if(item.qty>oldQty&&_invvNo)showToast('Qty PO naik. Tambahan '+(Math.round((item.qty-oldQty)*1000)/1000)+' '+item.satuan+' bisa ditagih lewat invoice vendor baru — item muncul sebagai "Sisa".');
  else if(item.qty!==oldQty&&_invvNo)showToast('Qty PO diperbarui. Jangan lupa update qty di invoice vendor '+_invvNo+' juga.',true);
  else showToast('Item diperbarui!');
  showDetail(poId);
}

// ===== SPLIT ITEM PO (satu item dipenuhi >1 vendor/invoice) =====
// Baris asli dikurangi qty-nya di tempat (idx tidak berubah), baris baru
// SELALU ditambahkan di akhir array via push (pola sama seperti saveTambahItem)
// dan dapat kode permanen baru lewat _newItemId(). Ini penting: menyisipkan di
// tengah akan menggeser idx item-item sesudahnya dan berisiko memutus tautan
// invoice lama yang belum punya poItemId (riwayat bug idx-basi di PO ini panjang
// — lihat itemKeyLoose/Pass 2b). Push di akhir + qty diedit di tempat = 0 idx lain berubah.
function openSplitItem(poId,idx){
  const po=getPOs().find(p=>p.id===poId);if(!po)return;const item=po.items[idx];if(!item)return;
  document.getElementById('si-po-id').value=poId;document.getElementById('si-idx').value=idx;
  document.getElementById('si-item-info').textContent=item.nama+' — '+item.qty+' '+item.satuan+(item.hari?' · '+item.hari:'');
  document.getElementById('si-qty').value=item.qty;
  document.getElementById('si-qty').max=item.qty;
  document.getElementById('si-alasan').value='';
  onSplitQtyInput();
  const warnEl=document.getElementById('si-warn');
  const {itemInvV,itemInvD}=buildLookup(poId);
  const hasInvV=!!itemInvV[idx];const hasInvD=!!itemInvD[idx];
  if(hasInvV||hasInvD){
    const parts=[];
    if(hasInvV)parts.push('invoice vendor ('+itemInvV[idx].no+')');
    if(hasInvD)parts.push('invoice dapur ('+itemInvD[idx].no+')');
    warnEl.innerHTML='⚠ Item ini sudah punya '+parts.join(' dan ')+'. Baris asli (qty dikurangi) tetap tertaut ke invoice tsb — kalau qty di invoice itu juga perlu dikurangi, update manual di sana setelah split ini.';
    warnEl.style.display='block';
  } else { warnEl.style.display='none'; }
  openModal('modal-split-item');
}
function onSplitQtyInput(){
  const poId=document.getElementById('si-po-id').value;const idx=parseInt(document.getElementById('si-idx').value);
  const po=getPOs().find(p=>p.id===poId);if(!po)return;const item=po.items[idx];if(!item)return;
  const q=parseFloat(document.getElementById('si-qty').value);
  const sisaEl=document.getElementById('si-sisa');
  if(q>0&&q<item.qty)sisaEl.textContent='Baris baru (belum ada vendor/invoice): '+(item.qty-q)+' '+item.satuan;
  else sisaEl.textContent='';
}
function saveSplitItem(){
  const poId=document.getElementById('si-po-id').value;const idx=parseInt(document.getElementById('si-idx').value);
  const pos=getPOs();const po=pos.find(p=>p.id===poId);if(!po)return;const item=po.items[idx];if(!item)return;
  const qtyBaris1=parseFloat(document.getElementById('si-qty').value);
  if(!(qtyBaris1>0)||qtyBaris1>=item.qty){showToast('Qty baris pertama harus lebih dari 0 dan kurang dari qty asli ('+item.qty+' '+item.satuan+')',true);return;}
  const oldQty=item.qty;const sisa=oldQty-qtyBaris1;
  const alasan=document.getElementById('si-alasan').value.trim()||'Split item';

  item.qty=qtyBaris1;
  const itemBaru={...item,qty:sisa,id:_newItemId(),retur:null,nota_key:item.nota_key||null};
  po.items.push(itemBaru);

  if(!po.revisions)po.revisions=[];
  po.revisions.push({tgl:today(),changes:[
    {nama:item.nama,qty_lama:oldQty,qty_baru:qtyBaris1,harga_lama:item.harga_po,harga_baru:item.harga_po,alasan},
    {nama:item.nama,qty_lama:0,qty_baru:sisa,harga_lama:item.harga_po,harga_baru:item.harga_po,alasan:alasan+' — baris baru'}
  ]});
  addLog('split_item','Split item','item',poId,po?.no,item.nama+': '+oldQty+' → '+qtyBaris1+' + '+sisa+' '+item.satuan);
  setPOs(pos);
  closeModal('modal-split-item');
  const {itemInvV}=buildLookup(poId);
  if(itemInvV[idx])showToast('Item di-split. Cek lagi qty di invoice vendor '+itemInvV[idx].no+' — mungkin perlu disesuaikan juga.',true);
  else showToast('Item di-split jadi 2 baris — baris baru siap diisi vendor/invoice.');
  showDetail(poId);
}

// Koreksi satuan di PO → tawarkan sinkronisasi ke invV & invD terkait.
// Item konversi PT (punya `konv`) selalu dilewati — satuannya memang sengaja beda dari PO.
// Return true jika data sudah ditulis (caller tidak perlu setPOs lagi).
function syncSatuanKeInvoice(po,item,oldSat){
  const nama=item.nama;const satBaru=item.satuan;
  const invs=getInvV();const invds=getInvD();
  const targetV=[],targetD=[];let dilewati=0;
  invs.forEach(iv=>{
    if(iv.po_id!==po.id)return;
    (iv.items||[]).forEach(i=>{
      if(baseNama(i.nama)!==nama)return;
      if(i.konv){dilewati++;return;}
      targetV.push({inv:iv,item:i});
    });
  });
  invds.forEach(d=>{
    // InvD passthrough menurunkan item dari invV saat render — tidak perlu disentuh
    if(d.po_id!==po.id||d.type==='passthrough')return;
    (d.items||[]).forEach(i=>{if(baseNama(i.nama)===nama)targetD.push({inv:d,item:i});});
  });
  if(!targetV.length&&!targetD.length){
    // Semua yang cocok ternyata item konversi — jelaskan kenapa tidak ikut berubah
    if(dilewati)alert('Satuan di PO sudah diperbarui, tapi invoice terkait TIDAK diubah karena item-nya memakai konversi satuan '+
      '(satuan invoice memang sengaja beda dari PO).\n\nKalau konversi itu keliru, perbaiki lewat Revisi Invoice Vendor.');
    return false;
  }

  const ringkas=(arr,label)=>{
    const byNo=new Map();
    arr.forEach(t=>byNo.set(t.inv.no,(byNo.get(t.inv.no)||0)+1));
    return byNo.size?'\n• '+label+': '+[...byNo].map(([no,n])=>no+' ('+n+' item)').join(', '):'';
  };
  const pesan='Satuan "'+nama+'" diubah '+oldSat+' → '+satBaru+'.\n'+
    'Ikut perbarui satuan di invoice terkait?'+
    ringkas(targetV,'Invoice vendor')+ringkas(targetD,'Invoice dapur')+
    '\n\nInvoice dapur yang sudah dicetak/dikirim akan ikut berubah.'+
    (dilewati?'\n\nItem dengan konversi satuan dilewati ('+dilewati+' item).':'');
  if(!confirm(pesan))return false;

  targetV.forEach(t=>{t.item.satuan=satBaru;t.item.satuan_po=satBaru;});
  targetD.forEach(t=>{t.item.satuan=satBaru;});
  addLog('sync_satuan','Sinkron satuan ke invoice','item',po.id,po.no,nama+': '+oldSat+' → '+satBaru);
  setBatch({po:getPOs(),invv:invs,invd:invds});
  invalidatePO(po.id);
  return true;
}
function openGantiItem(poId,idx){
  const po=getPOs().find(p=>p.id===poId);if(!po)return;
  const item=po.items[idx];if(!item)return;
  document.getElementById('gi-po-id').value=poId;
  document.getElementById('gi-idx').value=idx;
  // Info item lama
  document.getElementById('gi-info').innerHTML=
    `Mengganti: <strong>${item.nama}</strong> ${item.qty} ${item.satuan}${item.hari?' · '+item.hari:''}<br>`+
    `<span style="font-size:11px;color:var(--t3)">Harga PO: ${fmtF(item.harga_po)} · Kat: ${item.kat||'—'}</span>`;
  // Warning kalau item sudah punya invoice vendor
  const invVForItem=getInvV().filter(iv=>iv.po_id===poId&&(iv.items||[]).some(i=>
    (typeof i.idx==='number'?i.idx===idx:i.nama===item.nama)
  ));
  const warnEl=document.getElementById('gi-warn');
  if(invVForItem.length){
    warnEl.style.display='block';
    warnEl.innerHTML=`⚠ Item ini sudah ada di invoice vendor: <strong>${invVForItem.map(iv=>iv.no).join(', ')}</strong>. `+
      `Setelah diganti, invoice vendor tersebut perlu direvisi atau dihapus secara manual.`;
  } else {
    warnEl.style.display='none';
  }
  // Pre-fill pengganti dengan data lama (kecuali nama)
  document.getElementById('gi-nama').value='';
  document.getElementById('gi-kat').value=item.kat||'';
  document.getElementById('gi-qty').value=item.qty||'';
  document.getElementById('gi-satuan').value=item.satuan||'';
  document.getElementById('gi-harga-po').value=item.harga_po||'';
  document.getElementById('gi-tipe').value=item.tipe_kirim||'fresh';
  document.getElementById('gi-deadline').value=item.deadline||'';
  document.getElementById('gi-alasan').value='';
  openModal('modal-ganti-item');
}
function saveGantiItem(){
  const poId=document.getElementById('gi-po-id').value;
  const idx=parseInt(document.getElementById('gi-idx').value);
  const namaInput=document.getElementById('gi-nama').value.trim();
  const alasan=document.getElementById('gi-alasan').value.trim()||'Edit item';
  const pos=getPOs();const po=pos.find(p=>p.id===poId);if(!po)return;
  const itemLama={...po.items[idx]};if(!itemLama)return;
  const namaGanti=namaInput||itemLama.nama;// kosong = pertahankan nama lama
  const namaDiganti=namaGanti!==itemLama.nama;
  const qtyBaru=parseFloat(document.getElementById('gi-qty').value)||itemLama.qty;
  const hargaBaru=parseFloat(document.getElementById('gi-harga-po').value)||itemLama.harga_po;
  po.items[idx]={
    ...itemLama,
    nama:namaGanti,
    kat:document.getElementById('gi-kat').value||itemLama.kat,
    qty:qtyBaru,
    satuan:document.getElementById('gi-satuan').value.trim()||itemLama.satuan,
    harga_po:hargaBaru,
    tipe_kirim:document.getElementById('gi-tipe').value||itemLama.tipe_kirim,
    deadline:document.getElementById('gi-deadline').value||itemLama.deadline,
    // Reset vendor info hanya jika nama item diganti
    ...(namaDiganti?{harga_vendor:0,vendor:'',nota_key:null,status_kirim:'belum',tgl_kirim:'',tgl_diterima:'',retur:null}:{}),
  };
  // Catat di revisions
  if(!po.revisions)po.revisions=[];
  const label=namaDiganti?`${itemLama.nama} → ${namaGanti}`:itemLama.nama;
  po.revisions.push({tgl:today(),changes:[{
    nama:label,
    qty_lama:itemLama.qty,qty_baru:qtyBaru,
    harga_lama:itemLama.harga_po,harga_baru:hargaBaru,
    alasan
  }]});
  setPOs(pos);
  addLog(namaDiganti?'ganti_item':'edit_item',namaDiganti?'Ganti item':'Edit item','item',poId,po?.no,(namaDiganti?itemLama.nama+' → '+namaGanti:namaGanti)+' · '+alasan);
  closeModal('modal-ganti-item');
  showToast(namaDiganti?`Item diganti: ${itemLama.nama} → ${namaGanti}`:'Item diperbarui!');
  showDetail(poId);
}

// ===== BATALKAN ITEM MASSAL (mode pilih di Detail PO) =====
// Seleksi disimpan lewat item.id (kode permanen), BUKAN idx: menghapus beberapa
// item sekaligus menggeser idx semua item sesudahnya — persis kelas bug idx-basi
// yang sudah diperbaiki. Penghapusan dilakukan sekali lewat filter, bukan splice
// berulang.
function toggleSelMode(poId){
  window._selMode=!window._selMode;
  showDetail(poId);
}
// Tabel desktop dan kartu mobile sama-sama dirender (salah satu disembunyikan
// lewat CSS), jadi tiap item punya DUA checkbox dengan value sama — selalu
// dedup, dan sinkronkan pasangannya setiap kali salah satu diubah.
function selectedItemIds(){
  return [...new Set([...document.querySelectorAll('.item-sel-cb:checked')].map(c=>c.value))];
}
function onSelCbChange(cb){
  document.querySelectorAll(`.item-sel-cb[value="${cb.value}"]`).forEach(c=>{c.checked=cb.checked;});
  updSelCount();
}
function updSelCount(){
  const n=selectedItemIds().length;
  const el=document.getElementById('sel-count');if(el)el.textContent=n;
  ['sel-batal-btn','sel-invv-btn','sel-invd-btn'].forEach(b=>{const btn=document.getElementById(b);if(btn)btn.disabled=n===0;});
  const bar=document.getElementById('sel-actionbar');
  const tEl=document.getElementById('sel-total'),sEl=document.getElementById('sel-status');
  if(!bar||!tEl||!sEl)return;
  if(!n){tEl.textContent='';sEl.textContent='';return;}
  const info=selItemInfo(bar.dataset.po);
  const nilaiPO=info.reduce((a,x)=>a+(x.item.qty||0)*(x.item.harga_po||0),0);
  const adaHv=info.filter(x=>x.hv>0);
  const nilaiV=adaHv.reduce((a,x)=>a+(x.item.qty||0)*x.hv,0);
  const tanpaHv=info.length-adaHv.length;
  tEl.innerHTML=` · Nilai PO <strong class="num">${fmtF(nilaiPO)}</strong> · Nilai vendor <strong class="num">${adaHv.length?fmtF(nilaiV):'—'}</strong>${tanpaHv?` <span style="color:var(--t3)">(${tanpaHv} item belum ada harga vendor)</span>`:''}`;
  const sudahV=info.filter(x=>x.invV).length,sudahD=info.filter(x=>x.invD).length;
  const st=[];
  if(sudahV)st.push(sudahV+' sudah ada inv. vendor');
  if(sudahD)st.push(sudahD+' sudah ada inv. dapur');
  sEl.textContent=st.join(' · ');
}
// Data item terpilih untuk bar ringkasan & tombol buat invoice. Vendor & harga
// vendor mengikuti logika kolom tabel (item.vendor, lalu invoice vendor-nya).
function selItemInfo(poId){
  const po=getPOs().find(p=>p.id===poId);if(!po)return[];
  const ids=new Set(selectedItemIds());
  const {itemInvV,itemInvD}=buildLookup(poId);
  const out=[];
  po.items.forEach((item,idx)=>{
    if(!ids.has(item.id)||item.batal)return;
    const iv=itemInvV[idx]||null;
    const ivIt=iv?.items?.find(i=>(i.poItemId&&i.poItemId===item.id))||iv?.items?.find(i=>i.nama===item.nama);
    const hv=item.harga_vendor||(ivIt?(ivIt.harga_vendor_po!=null?ivIt.harga_vendor_po:ivIt.harga_vendor):0)||0;
    out.push({item,idx,vendor:item.vendor||iv?.vendor||'',hv,invV:iv,invD:itemInvD[idx]||null});
  });
  return out;
}

// ===== BUAT INVOICE DARI MODE PILIH =====
// Dipanggil saveInvV/saveInvD tepat sebelum halaman dirender ulang.
function selAfterInvoiceSaved(){
  const p=window._selInvPending;window._selInvPending=false;
  if(!p)return;
  if(p.sisa&&p.sisa.length)window._selRestore={poId:p.poId,ids:p.sisa};
  else window._selMode=false;
}
// Memakai form invoice yang sudah ada (openNewInvVForVendor / openNewInvD) dan
// mencentang item terpilih lewat fokusItemInvoice. Form sendiri yang menyaring
// item yang sudah diinvoice — di sini hanya dilaporkan mana yang terlewat.
function selBuatInvoice(poId,jenis){
  const info=selItemInfo(poId);
  if(!info.length){showToast('Pilih minimal 1 item aktif!',true);return;}
  if(jenis==='d'){selBukaInvoice(poId,'d','',info);return;}
  const byV=new Map();
  info.forEach(x=>{const k=x.vendor||'';if(!byV.has(k))byV.set(k,[]);byV.get(k).push(x);});
  if(byV.size===1){const [v,xs]=[...byV.entries()][0];selBukaInvoice(poId,'v',v,xs);return;}
  // Vendor campur: satu invoice per vendor — user pilih vendor yang dikerjakan dulu
  window._selVendorGroups={poId,groups:[...byV.entries()]};
  document.getElementById('selv-list').innerHTML=window._selVendorGroups.groups.map(([v,xs],gi)=>{
    const nilai=xs.reduce((a,x)=>a+(x.item.qty||0)*(x.hv||0),0);
    const sudah=xs.filter(x=>x.invV).length;
    return`<button class="btn" style="display:flex;justify-content:space-between;align-items:center;width:100%;margin-bottom:6px;text-align:left;gap:8px" onclick="selPilihVendor(${gi})">
      <span><strong>${v||'Belum ada vendor'}</strong> <span style="color:var(--t3)">(${xs.length} item${sudah?', '+sudah+' sudah ada invoice':''})</span></span>
      <span class="num" style="color:var(--t2)">${nilai?fmtF(nilai):'—'}</span></button>`;
  }).join('');
  openModal('modal-sel-vendor');
}
function selPilihVendor(gi){
  const g=window._selVendorGroups;if(!g)return;
  const [v,xs]=g.groups[gi];
  closeModal('modal-sel-vendor');
  selBukaInvoice(g.poId,'v',v,xs);
}
function selBukaInvoice(poId,jenis,vendor,xs){
  const sudahKey=jenis==='v'?'invV':'invD';
  // Item yang sudah ada invoice-nya tetap dikirim ke form: kalau qty PO dinaikkan
  // setelah diinvoice, form menawarkan SISA-nya dan baris itu ikut tercentang.
  const ids=xs.map(x=>x.item.id);
  if(jenis==='v')openNewInvVForVendor(poId,vendor,ids);
  else openNewInvD(poId,ids);
  const cbSel=jenis==='v'?'.invv-cb':'.invd-cb';
  const found=new Set();
  document.querySelectorAll(cbSel+':checked').forEach(cb=>[cb.dataset.itemId,...(cb.dataset.mergedItemIds||'').split(',')].filter(Boolean).forEach(x=>found.add(x)));
  const lewat=xs.filter(x=>!found.has(x.item.id));
  if(lewat.length===xs.length){
    closeModal(jenis==='v'?'modal-invv':'modal-invd');
    const nos=[...new Set(lewat.map(x=>x[sudahKey]?.no).filter(Boolean))];
    showToast(`Semua item terpilih sudah ada invoice ${jenis==='v'?'vendor':'dapur'}${nos.length?' ('+nos.join(', ')+')':''}`,true);
    return;
  }
  // Setelah invoice disimpan: item yang tidak masuk form ini (vendor lain /
  // sudah diinvoice) tetap tercentang; kalau tidak ada sisa, mode pilih ditutup.
  const sisa=selectedItemIds().filter(x=>!found.has(x)&&!lewat.some(l=>l.item.id===x));
  window._selInvPending={poId,sisa};
  if(lewat.length){
    const nos=[...new Set(lewat.map(x=>x[sudahKey]?.no).filter(Boolean))];
    showToast(`${lewat.length} item dilewati: sudah ada invoice${nos.length?' ('+nos.join(', ')+')':''}`);
  }
}
function toggleSelHari(cb,hariId){
  document.querySelectorAll(`.item-sel-cb[data-hari="${hariId}"]`).forEach(c=>{c.checked=cb.checked;});
  updSelCount();
}
function clearSelItems(){
  document.querySelectorAll('.item-sel-cb').forEach(c=>{c.checked=false;});
  document.querySelectorAll('#det-body thead input[type=checkbox]').forEach(c=>{c.checked=false;});
  updSelCount();
}

// Cari invoice vendor/dapur yang merujuk satu item PO. Pass 0 lewat item.id
// (buildLookup), lalu jatuh ke pencocokan nama seperti hapusItem untuk invoice
// lama yang belum punya poItemId.
function invoicesForItem(poId,item,idx){
  const {itemInvV,itemInvD}=buildLookup(poId);
  const vs=new Map(),ds=new Map();
  if(itemInvV[idx])vs.set(itemInvV[idx].id,itemInvV[idx]);
  if(itemInvD[idx])ds.set(itemInvD[idx].id,itemInvD[idx]);
  getInvV().filter(iv=>iv.po_id===poId&&(iv.items||[]).some(i=>
    (i.poItemId&&item.id&&i.poItemId===item.id)||(typeof i.idx==='number'?i.idx===idx:i.nama===item.nama)
  )).forEach(iv=>vs.set(iv.id,iv));
  getInvD().filter(d=>d.po_id===poId&&(d.items||[]).some(i=>
    (i.poItemId&&item.id&&i.poItemId===item.id)||i.nama===item.nama
  )).forEach(d=>ds.set(d.id,d));
  return{invV:[...vs.values()],invD:[...ds.values()]};
}

let _bmPlan=null; // {poId, hapus:[{item,idx}], batal:[{item,idx,refs}]}
function openBatalkanMassal(poId){
  const ids=selectedItemIds();
  if(!ids.length){showToast('Pilih minimal 1 item!',true);return;}
  const po=getPOs().find(p=>p.id===poId);if(!po)return;
  const idSet=new Set(ids);
  const hapus=[],batal=[];
  po.items.forEach((item,idx)=>{
    if(!idSet.has(item.id)||item.batal)return;
    const refs=invoicesForItem(poId,item,idx);
    if(refs.invV.length||refs.invD.length)batal.push({item,idx,refs});
    else hapus.push({item,idx});
  });
  if(!hapus.length&&!batal.length){showToast('Tidak ada item aktif yang terpilih!',true);return;}
  _bmPlan={poId,hapus,batal};

  const li=x=>`<div style="font-size:12px;margin:2px 0 2px 12px">• ${x.item.nama} <span style="color:var(--t3);font-family:var(--mn)">${x.item.qty} ${x.item.satuan}</span>${x.refs?` <span style="color:var(--t3)">— ${[...x.refs.invV.map(v=>v.no),...x.refs.invD.map(d=>d.no)].join(', ')}</span>`:''}</div>`;
  let prev='';
  if(hapus.length)prev+=`<div style="padding:8px 10px;background:var(--dbg);border:1px solid var(--dbd);border-radius:var(--r);margin-bottom:8px">
    <div style="font-size:12px;font-weight:600;color:var(--dn);margin-bottom:3px">Dihapus permanen (${hapus.length} item)</div>
    <div style="font-size:11px;color:var(--t3);margin-bottom:4px">Belum tersentuh invoice mana pun.</div>
    ${hapus.map(li).join('')}</div>`;
  if(batal.length)prev+=`<div style="padding:8px 10px;background:var(--wbg);border:1px solid var(--wb);border-radius:var(--r);margin-bottom:8px">
    <div style="font-size:12px;font-weight:600;color:var(--wt);margin-bottom:3px">Ditandai dibatalkan (${batal.length} item)</div>
    <div style="font-size:11px;color:var(--t3);margin-bottom:4px">Sudah ada invoice — item tetap tersimpan supaya invoice tidak menggantung. Isi &amp; total invoice TIDAK berubah.</div>
    ${batal.map(li).join('')}</div>`;
  document.getElementById('bm-preview').innerHTML=prev;
  document.getElementById('bm-alasan').value='';
  document.getElementById('bm-save-btn').textContent=`Batalkan ${hapus.length+batal.length} item`;
  openModal('modal-batal-massal');
}

function saveBatalkanMassal(){
  if(!_bmPlan)return;
  const alasan=document.getElementById('bm-alasan').value.trim();
  if(!alasan){showToast('Isi alasan pembatalan!',true);return;}
  const {poId,hapus,batal}=_bmPlan;
  const pos=getPOs();const po=pos.find(p=>p.id===poId);if(!po)return;
  const by=getUserProfile().nama;
  const tgl=today();
  const changes=[];
  // Tandai batal — pakai id, bukan idx, karena idx bergeser setelah filter di bawah
  const batalIds=new Set(batal.map(x=>x.item.id));
  po.items.forEach(it=>{
    if(!batalIds.has(it.id))return;
    it.batal={tgl,alasan,by};
    changes.push({nama:it.nama,qty_lama:it.qty,qty_baru:it.qty,harga_lama:it.harga_po,harga_baru:it.harga_po,alasan:'Item dibatalkan: '+alasan});
  });
  // Hapus permanen
  const hapusIds=new Set(hapus.map(x=>x.item.id));
  hapus.forEach(x=>changes.push({nama:x.item.nama,qty_lama:x.item.qty,qty_baru:0,harga_lama:x.item.harga_po,harga_baru:0,alasan:'Item dihapus: '+alasan}));
  if(hapusIds.size)po.items=po.items.filter(i=>!hapusIds.has(i.id));

  if(!po.revisions)po.revisions=[];
  po.revisions.push({tgl,changes});
  setPOs(pos);
  invalidatePO(poId);
  addLog('batal_item','Batalkan item','po',poId,po.no,
    `${hapus.length} dihapus, ${batal.length} ditandai batal · ${alasan}`);
  _bmPlan=null;
  window._selMode=false;
  closeModal('modal-batal-massal');
  showToast(`${hapus.length+batal.length} item dibatalkan`);
  showDetail(poId);
}

function batalkanUndo(poId,itemId){
  const pos=getPOs();const po=pos.find(p=>p.id===poId);if(!po)return;
  const item=po.items.find(i=>i.id===itemId);if(!item||!item.batal)return;
  if(!confirm(`Aktifkan lagi item "${item.nama}"? Item akan kembali dihitung di nilai PO, progres kirim, dan laporan.`))return;
  const alasanLama=item.batal.alasan||'';
  delete item.batal;
  if(!po.revisions)po.revisions=[];
  po.revisions.push({tgl:today(),changes:[{nama:item.nama,qty_lama:item.qty,qty_baru:item.qty,harga_lama:item.harga_po,harga_baru:item.harga_po,alasan:'Pembatalan dibatalkan (sebelumnya: '+alasanLama+')'}]});
  setPOs(pos);
  invalidatePO(poId);
  addLog('batal_item','Aktifkan lagi item','item',poId,po.no,item.nama);
  showToast(`Item "${item.nama}" aktif lagi`);
  showDetail(poId);
}

// ===== TAGIH DI PO LAIN (item.alih) =====
// Item yang sudah dibeli (punya invoice vendor) tapi ditagih ke dapur di PO
// berikutnya, mis. beras dibawa ke minggu depan. Biaya item ikut pindah ke PO
// tujuan lewat modalPO (js/utils.js) supaya margin kedua PO benar.
// Snapshot disimpan di dua sisi: item.alih (PO asal) & po.alih_masuk (PO tujuan),
// sehingga tetap benar walau salah satu PO sudah diarsipkan.
let _alihPlan=null;
function openAlihItem(poId,itemId){
  const po=getPOs().find(p=>p.id===poId);if(!po)return;
  const idx=po.items.findIndex(i=>i.id===itemId);const item=po.items[idx];
  if(!item){showToast('Item belum punya kode permanen — muat ulang halaman',true);return;}
  const {itemInvV,itemInvD}=buildLookup(poId);
  if(!itemInvV[idx]){showToast('Item belum punya invoice vendor — tidak ada biaya yang bisa dialihkan',true);return;}
  if(itemInvD[idx]){showToast('Item sudah ditagih ke dapur di '+itemInvD[idx].no,true);return;}
  const ivLine=(itemInvV[idx].items||[]).find(x=>x.poItemId===item.id)||(itemInvV[idx].items||[]).find(x=>x.idx===idx);
  const hv=item.harga_vendor||(ivLine?(ivLine.harga_vendor_po!=null?ivLine.harga_vendor_po:ivLine.harga_vendor):0)||0;
  const biaya=Math.round((item.qty||0)*hv);
  const tujuan=getPOs().filter(p=>p.id!==poId&&(p.dapur||'')===(po.dapur||'')&&(p.date||'')>=(po.date||''))
    .sort((a,b)=>a.date.localeCompare(b.date));
  if(!tujuan.length){showToast('Belum ada PO lain untuk dapur ini dengan tanggal yang sama atau lebih baru',true);return;}
  _alihPlan={poId,itemId,biaya};
  document.getElementById('alih-info').innerHTML=`<b>${item.nama}</b> — ${item.qty} ${item.satuan}${item.hari?' · '+item.hari:''}<div style="font-size:12px;font-weight:400;color:var(--t2);margin-top:3px">Invoice vendor ${itemInvV[idx].no} · biaya ${fmtF(biaya)} (${item.qty} × ${fmtF(hv)})</div>`;
  document.getElementById('alih-ke').innerHTML=tujuan.map(p=>`<option value="${p.id}">${p.no} · ${p.date}</option>`).join('');
  document.getElementById('alih-catatan').value='';
  openModal('modal-alih-item');
}
function saveAlihItem(){
  if(!_alihPlan)return;
  const {poId,itemId,biaya}=_alihPlan;
  const keId=document.getElementById('alih-ke').value;
  const catatan=document.getElementById('alih-catatan').value.trim();
  const pos=getPOs();const po=pos.find(p=>p.id===poId);const ke=pos.find(p=>p.id===keId);
  if(!po||!ke){showToast('PO tidak ditemukan',true);return;}
  const item=po.items.find(i=>i.id===itemId);if(!item||item.alih)return;
  const tgl=today();const by=getUserProfile().nama;
  item.alih={ke:ke.id,ke_no:ke.no,tgl,by,catatan,biaya,qty:item.qty,satuan:item.satuan};
  if(!ke.alih_masuk)ke.alih_masuk=[];
  ke.alih_masuk.push({dari:po.id,dari_no:po.no,itemId,nama:item.nama,qty:item.qty,satuan:item.satuan,hari:item.hari||'',biaya,tgl,by,catatan});
  setPOs(pos);invalidatePO(poId);invalidatePO(keId);
  addLog('alih_item','Tagih di PO lain','po',poId,po.no,`${item.nama} ${item.qty} ${item.satuan} → ${ke.no} · biaya ${fmtF(biaya)}${catatan?' · '+catatan:''}`);
  _alihPlan=null;closeModal('modal-alih-item');
  showToast(`${item.nama} ditagih di ${ke.no}`);
  showDetail(poId);
}
function batalAlihItem(poId,itemId){
  const pos=getPOs();const po=pos.find(p=>p.id===poId);if(!po)return;
  const item=po.items.find(i=>i.id===itemId);if(!item||!item.alih)return;
  const ke=pos.find(p=>p.id===item.alih.ke);
  if(!ke){showToast(`${item.alih.ke_no} sudah diarsipkan — pengalihan tidak bisa dibatalkan`,true);return;}
  const ent=(ke.alih_masuk||[]).find(a=>a.dari===poId&&a.itemId===itemId);
  if(ent&&(ent.dipakai||[]).length){showToast(`Stok ini sudah dipakai di baris item ${ke.no} — lepas dulu di sana`,true);return;}
  if(!confirm(`Batalkan "ditagih di ${item.alih.ke_no}" untuk ${item.nama}? Biaya ${fmtF(item.alih.biaya)} kembali dihitung di PO ini dan item perlu ditagih ke dapur di sini.`))return;
  ke.alih_masuk=(ke.alih_masuk||[]).filter(a=>!(a.dari===poId&&a.itemId===itemId));
  if(!ke.alih_masuk.length)delete ke.alih_masuk;
  const keNo=item.alih.ke_no;delete item.alih;
  setPOs(pos);invalidatePO(poId);invalidatePO(ke.id);
  addLog('alih_item','Batalkan tagih di PO lain','po',poId,po.no,`${item.nama} (tadinya → ${keNo})`);
  showToast('Pengalihan dibatalkan');
  showDetail(poId);
}

// ===== PAKAI STOK DARI PO LAIN (item.stok) =====
let _stokPlan=null;
function openStokItem(poId,itemId){
  const po=getPOs().find(p=>p.id===poId);if(!po)return;
  const idx=po.items.findIndex(i=>i.id===itemId);const item=po.items[idx];if(!item)return;
  const {itemInvV,itemInvD}=buildLookup(poId);
  if(itemInvV[idx]){showToast('Item sudah punya invoice vendor '+itemInvV[idx].no,true);return;}
  const nm=(item.nama||'').toLowerCase().trim(),sat=(item.satuan||'').toLowerCase().trim();
  const stok=(po.alih_masuk||[]).map((a,k)=>({a,k,sisa:stokSisa(a)})).filter(x=>x.sisa>0);
  if(!stok.length){showToast('Tidak ada stok dari PO lain yang tersisa',true);return;}
  // Urutkan: yang namanya & satuannya sama di atas
  stok.sort((x,y)=>((y.a.nama||'').toLowerCase().trim()===nm&&(y.a.satuan||'').toLowerCase().trim()===sat)-((x.a.nama||'').toLowerCase().trim()===nm&&(x.a.satuan||'').toLowerCase().trim()===sat));
  _stokPlan={poId,itemId,hasInvD:!!itemInvD[idx],invDNo:itemInvD[idx]?.no||''};
  document.getElementById('stok-info').innerHTML=`<b>${item.nama}</b> — ${item.qty} ${item.satuan}${item.hari?' · '+item.hari:''}`;
  document.getElementById('stok-dari').innerHTML=stok.map(x=>`<option value="${x.k}">${x.a.dari_no} · ${x.a.nama} · sisa ${x.sisa} ${x.a.satuan} · ${fmtF(Math.round(x.a.biaya/(x.a.qty||1)))}/${x.a.satuan}</option>`).join('');
  onStokPilih();
  openModal('modal-stok-item');
}
function onStokPilih(){
  if(!_stokPlan)return;
  const po=getPOs().find(p=>p.id===_stokPlan.poId);const item=po.items.find(i=>i.id===_stokPlan.itemId);
  const a=(po.alih_masuk||[])[parseInt(document.getElementById('stok-dari').value)];if(!a)return;
  document.getElementById('stok-qty').value=Math.min(item.qty||0,stokSisa(a));
  onStokQty();
}
function onStokQty(){
  if(!_stokPlan)return;
  const po=getPOs().find(p=>p.id===_stokPlan.poId);const item=po.items.find(i=>i.id===_stokPlan.itemId);
  const a=(po.alih_masuk||[])[parseInt(document.getElementById('stok-dari').value)];if(!a)return;
  const q=parseFloat(document.getElementById('stok-qty').value)||0;
  const warn=[];
  if(a.satuan!==item.satuan)warn.push(`Satuan stok (${a.satuan}) beda dengan item (${item.satuan}).`);
  if(q>stokSisa(a))warn.push(`Melebihi sisa stok (${stokSisa(a)} ${a.satuan}).`);
  if(q>item.qty)warn.push(`Melebihi qty item (${item.qty}).`);
  if(q>0&&q<item.qty)warn.push(_stokPlan.hasInvD?`Item sudah ditagih ke dapur (${_stokPlan.invDNo}) — pakai stok sebagian tidak bisa, split item dulu.`:`Baris akan dipecah: ${q} ${item.satuan} dari stok, ${item.qty-q} ${item.satuan} tetap dibeli ke vendor.`);
  const el=document.getElementById('stok-warn');
  el.innerHTML=warn.join('<br>');el.style.display=warn.length?'block':'none';
}
function saveStokItem(){
  if(!_stokPlan)return;
  const pos=getPOs();const po=pos.find(p=>p.id===_stokPlan.poId);if(!po)return;
  const item=po.items.find(i=>i.id===_stokPlan.itemId);if(!item||item.stok)return;
  const k=parseInt(document.getElementById('stok-dari').value);const a=(po.alih_masuk||[])[k];if(!a)return;
  const q=parseFloat(document.getElementById('stok-qty').value)||0;
  if(!(q>0)){showToast('Isi qty!',true);return;}
  if(q>stokSisa(a)+1e-9){showToast('Melebihi sisa stok',true);return;}
  if(q>item.qty+1e-9){showToast('Melebihi qty item',true);return;}
  if(a.satuan!==item.satuan&&!confirm(`Satuan stok (${a.satuan}) beda dengan item (${item.satuan}). Tetap lanjut?`))return;
  if(q<item.qty&&_stokPlan.hasInvD){showToast('Item sudah ditagih ke dapur — split item dulu',true);return;}
  const tgl=today();const by=getUserProfile().nama;
  const harga=Math.round((a.biaya||0)/(a.qty||1));
  let target=item;
  if(q<item.qty){
    // Pecah seperti Split Item: baris baru selalu di AKHIR array, idx lain tidak bergeser
    const sisaQty=Math.round((item.qty-q)*1000)/1000;
    target={...item,id:_newItemId(),qty:q};
    ['nota_key','retur','auto_terima','tgl_diterima','tgl_kirim'].forEach(f=>delete target[f]);
    target.status_kirim='belum';
    item.qty=sisaQty;
    po.items.push(target);
  }
  target.stok={dari:a.dari,dari_no:a.dari_no,alihItemId:a.itemId,qty:q,harga,hv_lama:target.harga_vendor??null,tgl,by};
  target.harga_vendor=harga;
  if(!a.dipakai)a.dipakai=[];
  a.dipakai.push({itemId:target.id,qty:q,tgl});
  if(!po.revisions)po.revisions=[];
  po.revisions.push({tgl,changes:[{nama:target.nama,qty_lama:target===item?item.qty:item.qty+q,qty_baru:q,harga_lama:target.harga_po,harga_baru:target.harga_po,alasan:`Pakai stok dari ${a.dari_no}`+(target!==item?` (dipecah, sisa ${item.qty} ${item.satuan} tetap ke vendor)`:'')}]});
  setPOs(pos);invalidatePO(po.id);
  addLog('stok_item','Pakai stok dari PO lain','po',po.id,po.no,`${target.nama} ${q} ${target.satuan} ← ${a.dari_no}`);
  _stokPlan=null;closeModal('modal-stok-item');
  showToast(`${q} ${target.satuan} ${target.nama} dari stok ${a.dari_no}`);
  showDetail(po.id);
}
function lepasStokItem(poId,itemId){
  const pos=getPOs();const po=pos.find(p=>p.id===poId);if(!po)return;
  const item=po.items.find(i=>i.id===itemId);if(!item||!item.stok)return;
  if(!confirm(`Lepas stok ${item.stok.dari_no} dari ${item.nama} ${item.qty} ${item.satuan}? Baris ini kembali perlu invoice vendor. (Kalau tadinya dipecah, barisnya tetap terpisah.)`))return;
  const s=item.stok;
  const a=(po.alih_masuk||[]).find(x=>x.dari===s.dari&&x.itemId===s.alihItemId);
  if(a)a.dipakai=(a.dipakai||[]).filter(d=>d.itemId!==itemId);
  if(s.hv_lama!=null)item.harga_vendor=s.hv_lama;else delete item.harga_vendor;
  delete item.stok;
  setPOs(pos);invalidatePO(poId);
  addLog('stok_item','Lepas stok dari PO lain','po',poId,po.no,`${item.nama} ${item.qty} ${item.satuan} (tadinya ← ${s.dari_no})`);
  showToast('Stok dilepas');
  showDetail(poId);
}

function hapusItem(poId,idx){
  const pos=getPOs();const po=pos.find(p=>p.id===poId);if(!po)return;
  const item=po.items[idx];if(!item)return;
  // Check if item has invoice vendor or invoice dapur
  const invVForItem=getInvV().filter(iv=>iv.po_id===poId&&(iv.items||[]).some(i=>
    typeof i.idx==='number'?i.idx===idx:i.nama===item.nama
  ));
  const invDForItem=getInvD().filter(d=>d.po_id===poId&&(d.items||[]).some(i=>i.nama===item.nama));
  const warnParts=[];
  if(invVForItem.length)warnParts.push('Invoice Vendor: '+invVForItem.map(iv=>iv.no).join(', '));
  if(invDForItem.length)warnParts.push('Invoice Dapur: '+invDForItem.map(d=>d.no).join(', '));
  const warn=warnParts.length?'\n\n⚠ Item ini sudah ada di:\n'+warnParts.join('\n')+'\nInvoice tersebut tidak otomatis terhapus.':'';
  if(!confirm(`Hapus item "${item.nama}" (${item.qty} ${item.satuan})?${warn}`))return;
  // Record in revisions
  if(!po.revisions)po.revisions=[];
  po.revisions.push({tgl:today(),changes:[{nama:item.nama,qty_lama:item.qty,qty_baru:0,harga_lama:item.harga_po,harga_baru:0,alasan:'Item dihapus'}]});
  addLog('hapus_item','Hapus item','item',poId,po?.no,item.nama+' '+item.qty+' '+item.satuan);
  po.items.splice(idx,1);
  setPOs(pos);
  showToast(`Item "${item.nama}" dihapus`);
  showDetail(poId);
}
let taiId=0;
function openTambahItem(poId){
  const po=getPOs().find(p=>p.id===poId);if(!po)return;
  document.getElementById('tai-po-id').value=poId;
  document.getElementById('tai-info').innerHTML=`<strong>${po.no}</strong> — ${po.dapur} · ${po.items.length} item saat ini`;
  taiId=0;document.getElementById('tai-tbody').innerHTML='';
  addTaiRow();
  openModal('modal-tambah-item');
}
function addTaiRow(d){taiId++;createItemRow('tai-'+taiId,'tai-tbody',d);}
function saveTambahItem(){
  const poId=document.getElementById('tai-po-id').value;
  const pos=getPOs();const po=pos.find(p=>p.id===poId);if(!po)return;
  const newItems=readItemRows('tai-tbody');
  if(!newItems.length){showToast('Isi minimal 1 item!',true);return;}
  newItems.forEach(it=>{if(!it.id)it.id=_newItemId();});
  po.items.push(...newItems);
  // Catat di revisions
  if(!po.revisions)po.revisions=[];
  po.revisions.push({tgl:today(),changes:newItems.map(i=>({nama:i.nama,qty_lama:0,qty_baru:i.qty,harga_lama:0,harga_baru:i.harga_po,alasan:'Item baru ditambahkan'}))});
  setPOs(pos);
  closeModal('modal-tambah-item');
  addLog('tambah_item','Tambah item ke PO','po',poId,po?.no,newItems.length+' item: '+newItems.map(i=>i.nama).join(', '));
  showToast(`${newItems.length} item ditambahkan ke PO!`);
  showDetail(poId);
}

// ===== STATUS KIRIM PER ITEM =====
// Pelacakan kirim dimatikan → item yang SUDAH punya invoice vendor (lunas
// atau belum — sebagian vendor kirim sebelum dibayar) dianggap diterima
// begitu deadline-nya terlewati; tanggal diterima = deadline (YYYY-MM-DD). Item tanpa
// deadline memakai tanggal invoice. Dipanggil dari saveData (setiap simpan
// invv/po) dan sekali setelah data dimuat (firebase.js), karena pemicunya
// waktu, bukan aksi pengguna. Tidak pernah membalik ke "belum" — koreksi
// manual tetap lewat popup status item.
function syncTerimaOtomatis(){
  if(lacakKirim())return 0;
  _lookupCache.clear();let n=0;const tdy=today();
  getPOs().forEach(po=>{
    const {itemInvV}=buildLookup(po.id);
    po.items.forEach((item,idx)=>{
      if(item.batal||item.status_kirim==='diterima')return;
      const iv=itemInvV[idx]||(item.stok?{tgl:item.stok.tgl}:null);if(!iv)return; // stok dari PO lain = sudah 'dibeli'
      // Deadline PO umumnya teks ("Selasa, 27 Oktober 2026") — WAJIB lewat
      // parseDeadline, perbandingan string mentah dengan YYYY-MM-DD selalu salah.
      const tgl=parseDeadline(item.deadline)||parseDeadline(iv.tgl);if(!tgl||tgl>=tdy)return;
      item.status_kirim='diterima';item.tgl_kirim=item.tgl_kirim||tgl;item.tgl_diterima=tgl;item.auto_terima=true;n++;
    });
  });
  if(n){_lookupCache.clear();_rc.invalidate();}
  return n;
}
function openKirim(poId,idx){
  const po=getPOs().find(p=>p.id===poId);if(!po)return;const item=po.items[idx];if(!item)return;
  document.getElementById('ki-po-id').value=poId;document.getElementById('ki-idx').value=idx;
  document.getElementById('ki-info').innerHTML=`<strong>${item.nama}</strong> — ${item.qty} ${item.satuan} ${catBadge(item.kat)}<br><span style="font-size:11px;color:var(--t3)">${item.tipe_kirim==='fresh'?'Fresh — kirim sesuai deadline':'Bulk — boleh digabung'}${item.deadline?' · Deadline: '+item.deadline:''}</span>`;
  document.getElementById('ki-stat').value=item.status_kirim||'belum';
  document.getElementById('ki-tgl').value=item.tgl_kirim||'';
  document.getElementById('ki-cat').value='';
  document.getElementById('ki-retur-wrap').style.display=item.status_kirim==='diterima'?'block':'none';
  document.getElementById('ki-rqty').value='';document.getElementById('ki-rval').value='';document.getElementById('ki-rket').value='';
  openModal('modal-kirim');
}
function saveKirim(){
  const poId=document.getElementById('ki-po-id').value;const idx=parseInt(document.getElementById('ki-idx').value);
  const pos=getPOs();const po=pos.find(p=>p.id===poId);if(!po)return;
  const stat=document.getElementById('ki-stat').value;
  const tgl=document.getElementById('ki-tgl').value;
  const rv=parseFloat(document.getElementById('ki-rval').value)||0;
  // Check if bulk update (from invoice vendor)
  const allIdxsEl=document.getElementById('ki-all-idxs');
  const idxs=allIdxsEl?.value?allIdxsEl.value.split(',').map(Number):[idx];
  idxs.forEach(i=>{
    const item=po.items[i];if(!item)return;
    item.status_kirim=stat;
    item.tgl_kirim=tgl;
    if(stat==='diterima'&&!item.tgl_diterima)item.tgl_diterima=tgl;
    if(rv>0)item.retur={qty:parseFloat(document.getElementById('ki-rqty').value)||0,val:rv,ket:document.getElementById('ki-rket').value,tgl};
  });
  setPOs(pos);closeModal('modal-kirim');
  addLog('update_kirim','Update kirim','po',poId,'',stat+' · '+idxs.length+' item');showToast(idxs.length>1?`${idxs.length} item diperbarui!`:'Status kirim diperbarui!');
  if(_currentPage==='inv-vendor')renderInvV();else showDetail(poId);
}

// Bulk kirim update from invoice vendor list
function openKirimInvV(invId){
  const inv=getInvV().find(v=>v.id===invId);if(!inv)return;
  const po=getPOs().find(p=>p.id===inv.po_id);if(!po)return;
  const itemIdxs=[];
  (inv.items||[]).forEach(i=>{
    let pidx=-1;
    // Pass 1: exact idx
    if(typeof i.idx==='number'&&po.items[i.idx]&&po.items[i.idx].nama===i.nama)pidx=i.idx;
    // Pass 2: composite key (nama+hari+deadline)
    if(pidx<0&&(i.hari||i.deadline)){
      const k=itemKey(i);
      pidx=po.items.findIndex(pi=>itemKey(pi)===k);
    }
    // Pass 3: nama only (legacy)
    if(pidx<0)pidx=po.items.findIndex(pi=>pi.nama===i.nama&&!itemIdxs.includes(po.items.indexOf(pi)));
    if(pidx>=0&&!itemIdxs.includes(pidx))itemIdxs.push(pidx);
  });
  if(!itemIdxs.length){showToast('Tidak ada item ditemukan',true);return;}
  const firstPending=itemIdxs.find(idx=>po.items[idx].status_kirim!=='diterima')??itemIdxs[0];
  const firstItem=po.items[firstPending];
  document.getElementById('ki-po-id').value=inv.po_id;
  document.getElementById('ki-idx').value=firstPending;
  document.getElementById('ki-info').innerHTML=`
    <strong>${inv.no}</strong> — ${inv.vendor}<br>
    <span style="font-size:11px;color:var(--t2)">Update status kirim untuk semua item dalam invoice ini:</span>
    <div style="margin-top:5px;display:flex;flex-wrap:wrap;gap:4px">
      ${itemIdxs.map(idx=>{const it=po.items[idx];return`<span class="tag ${it.status_kirim==='diterima'?'tok':it.status_kirim==='dikirim'?'ttl':'tgr'}">${it.nama}${it.hari?' ('+it.hari+')':''}</span>`;}).join('')}
    </div>
    <input type="hidden" id="ki-all-idxs" value="${itemIdxs.join(',')}">`;
  document.getElementById('ki-stat').value=firstItem.status_kirim||'belum';
  document.getElementById('ki-tgl').value=firstItem.tgl_kirim||today();
  document.getElementById('ki-cat').value='';
  document.getElementById('ki-retur-wrap').style.display='none';
  document.getElementById('ki-rqty').value='';document.getElementById('ki-rval').value='';document.getElementById('ki-rket').value='';
  openModal('modal-kirim');
}

// ===== STATUS POPUP =====
function showStatPopup(event,poId,idx){
  event.stopPropagation();
  const po=getPOs().find(p=>p.id===poId);if(!po)return;const item=po.items[idx];if(!item)return;
  const {invV,invD,itemInvV,itemInvD,itemPassthrough}=buildLookup(poId);
  const ivObj=ivAtauStok(itemInvV[idx],item);const idObj=itemInvD[idx];
  const isAlih=!!item.alih&&!item.batal; // ditagih ke dapur di PO lain
  const isPT=itemPassthrough.has(idx)||isAlih;// vendor paid directly by dapur, no invD needed
  const s1=!!ivObj;
  const s2=ivObj&&ivObj.bayar_status==='lunas';const s2w=ivObj&&!s2;
  const s3=item.status_kirim==='diterima';const s3w=item.status_kirim==='dikirim';
  // For pass-through: s4 and s5 are auto-true (no invoice dapur needed)
  const s4=isPT?true:!!idObj;
  const s5=isPT?true:(idObj&&idObj.terima_status==='lunas');const s5w=!isPT&&idObj&&!s5;

  // Determine which steps are blocking
  const prevDone={s1,s2,s3,s4}; // each step may depend on prior

  function sRow(ok,warn,label,detail,actionHtml,blocker,navHtml){
    const dcls=ok?'sdot-ok':warn?'sdot-warn':'sdot-gray';
    const badge=ok
      ?`<span style="font-size:10px;font-weight:600;color:var(--ac)">✓ Selesai</span>`
      :warn
        ?`<span style="font-size:10px;font-weight:600;color:var(--wn)">! Perlu aksi</span>`
        :`<span style="font-size:10px;color:var(--t3)">Belum</span>`;
    const blockerNote=blocker&&!ok?`<div style="font-size:10px;color:var(--t3);font-style:italic;padding:1px 0 0 16px">${blocker}</div>`:'';
    // Show action buttons if step not done, show nav button always if provided
    const actionRow=(!ok&&actionHtml)||(navHtml)?`<div style="padding:5px 0 2px 16px;display:flex;gap:5px;flex-wrap:wrap">${!ok&&actionHtml?actionHtml:''}${navHtml||''}</div>`:'';
    return`<div class="stat-srow">
      <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
        <span class="sdot ${dcls}" style="flex-shrink:0"></span>
        <span style="flex:1;font-size:12px;font-weight:600;min-width:80px">${label}</span>
        ${badge}
      </div>
      ${detail?`<div style="font-size:11px;color:${ok?'var(--t2)':warn?'var(--wt)':'var(--t3)'};padding:3px 0 0 16px;line-height:1.5">${detail}</div>`:''}
      ${blockerNote}
      ${actionRow}
    </div>`;
  }

  // Build detail text that explains what's missing
  const d1=s1
    ?`${ivObj.no} · ${ivObj.vendor}${ivObj.jatuh?' · Jt: '+ivObj.jatuh:''}`
    :item.vendor
      ?`Vendor "${item.vendor}" belum dibuatkan invoice`
      :'Belum ada vendor & harga untuk item ini';

  const d2=!s1?'Tunggu invoice vendor dibuat dulu'
    :s2?`Lunas · ${ivObj.vendor}`
    :`Sisa tagihan: ${fmtF(invVNet(ivObj).sisa)} ke ${ivObj.vendor}${ivObj.jatuh?' · Jt: '+ivObj.jatuh:''}`;

  const d3=s3?`Diterima dapur${item.tgl_diterima?' · '+item.tgl_diterima:''}`
    :s3w?`Sedang dalam pengiriman${item.tgl_kirim?' sejak '+item.tgl_kirim:''}`
    :`Belum dikirim${item.deadline?' · Deadline: '+item.deadline:''}`;

  const d4=isAlih
    ?`Ditagih ke dapur di ${item.alih.ke_no} — tidak perlu invoice dapur di PO ini`
    :isPT
    ?'Pass-through — dapur bayar langsung ke vendor, tidak perlu invoice dapur'
    :s4?`${idObj.no} · ${idObj.dapur}`
    :'Belum ada invoice ke dapur untuk item ini';

  const d5=isAlih
    ?`Ikut penagihan ${item.alih.ke_no}`
    :isPT
    ?'Pass-through — selesai otomatis'
    :!s4?'Tunggu invoice dapur dibuat dulu'
    :s5?'Lunas'
    :`Sisa piutang: ${fmtF(idObj.total-(idObj.payments||[]).reduce((a,p)=>a+p.jumlah,0))} dari ${idObj.dapur}${idObj.jatuh?' · Jt: '+idObj.jatuh:''}`;

  document.getElementById('stat-popup-title').innerHTML=`<span style="font-weight:700">${item.nama}</span> <span style="font-size:10px;font-weight:400;color:var(--t3)">${item.qty} ${item.satuan}</span>`;
  const navInvV=s1&&ivObj.id?`<button class="btn bxs bi" onclick="closeStatPopup();showInvVDetail('${ivObj.id}')">Lihat invoice →</button>`:'';
  const navInvD=!isPT&&s4?`<button class="btn bxs bi" onclick="closeStatPopup();showInvDDetail('${idObj.id}')">Lihat invoice →</button>`:'';
  document.getElementById('stat-popup-body').innerHTML=
    sRow(s1,false,'1. Invoice vendor',d1,
      `<button class="btn bxs bt" onclick="closeStatPopup();openNewInvVForVendor('${poId}','${item.vendor||''}','${item.id||''}',${idx})">+ Buat invoice vendor</button>`,
      '',navInvV)
   +sRow(s2,s2w,'2. Bayar vendor',d2,
      s1&&!isPT&&!isPassthrough(ivObj.id)
        ?`<button class="btn bxs bp" onclick="closeStatPopup();openBayarInvV('${ivObj.id}')">Rekam bayar</button>`
        :s1?`<span style="font-size:11px;color:var(--tl)">Pass-through — dibayar via dapur</span>`:'',
      !s1?'Selesaikan langkah 1 dulu':'',navInvV)
   +sRow(s3,s3w,lacakKirim()?'3. Kirim ke dapur':'3. Diterima dapur (otomatis setelah deadline)',d3,
      `<button class="btn bxs bt" onclick="closeStatPopup();openKirim('${poId}',${idx})">Update status kirim</button>`)
   +sRow(s4,false,'4. Invoice dapur',d4,
      isPT?''
        :s4?''
        :s1?`<button class="btn bxs bpu" onclick="closeStatPopup();openNewInvD('${poId}','${item.id||''}',${idx})">+ Buat invoice dapur</button>`:'',
      '',navInvD)
   +sRow(s5,s5w,'5. Terima dari dapur',d5,
      isPT?''
        :s4?`<button class="btn bxs bp" onclick="closeStatPopup();openTerima('${idObj.id}')">Rekam pembayaran</button>`:'',
      !isPT&&!s4?'Selesaikan langkah 4 dulu':'',navInvD)
   +(item.retur?`<div style="margin-top:6px;padding:5px 8px;background:var(--dbg);border-radius:var(--r);font-size:11px;color:var(--dt)">⚠ Retur: ${fmtF(item.retur.val)} — ${item.retur.ket}</div>`:'');

  // Activity log timeline
  const logs=[];
  // PO created
  const poObj=getPOs().find(p=>p.id===poId);
  if(poObj)logs.push({tgl:poObj.date||poObj.created?.split('T')[0]||'—',ev:'Item masuk PO',detail:poObj.no+' · '+poObj.dapur});
  // Invoice vendor
  if(ivObj){
    logs.push({tgl:ivObj.tgl,ev:'Invoice vendor dibuat',detail:ivObj.no+' · '+ivObj.vendor+' · '+fmtF(ivObj.total)});
    (ivObj.edits||[]).forEach(e=>logs.push({tgl:e.tgl,ev:'Invoice vendor direvisi',detail:e.catatan+' · '+fmtF(e.total_lama)+'→'+fmtF(e.total_baru)}));
    (ivObj.payments||[]).forEach(p=>logs.push({tgl:p.tgl,ev:'Bayar ke vendor',detail:fmtF(p.jumlah)+' · '+getRekNama(p.rek_id)}));
    (ivObj.returs||[]).forEach(r=>logs.push({tgl:r.tgl,ev:'Retur vendor',detail:fmtF(r.val)+' · '+r.ket}));
    (ivObj.cashbacks||[]).forEach(c=>logs.push({tgl:c.tgl,ev:'Cashback diterima',detail:fmtF(c.jumlah)+' · '+getRekNama(c.rek_id)}));
  }
  // Kirim
  if(item.tgl_kirim)logs.push({tgl:item.tgl_kirim,ev:item.status_kirim==='diterima'?'Diterima dapur':'Sedang dikirim',detail:item.status_kirim==='diterima'&&item.tgl_diterima?'Tgl terima: '+item.tgl_diterima:''});
  if(item.retur)logs.push({tgl:item.retur.tgl||'—',ev:'Retur barang',detail:fmtF(item.retur.val)+' · '+item.retur.ket});
  // Invoice dapur
  if(idObj){
    logs.push({tgl:idObj.tgl,ev:'Invoice dapur dibuat',detail:idObj.no+' · '+idObj.dapur+' · '+fmtF(idObj.total)});
    (idObj.payments||[]).forEach(p=>logs.push({tgl:p.tgl,ev:'Terima dari dapur',detail:fmtF(p.jumlah)+' · '+getRekNama(p.rek_id)}));
  }
  // PO revisions affecting this item
  (poObj?.revisions||[]).forEach(rev=>{
    rev.changes.filter(c=>c.nama===item.nama).forEach(c=>logs.push({tgl:rev.tgl,ev:'Revisi PO',detail:`Qty: ${c.qty_lama}→${c.qty_baru} · Hrg: ${fmtF(c.harga_lama)}→${fmtF(c.harga_baru)}${c.alasan?' ('+c.alasan+')':''}`}));
  });
  logs.sort((a,b)=>a.tgl.localeCompare(b.tgl));

  const logHtml=logs.length?`<div style="margin-top:10px;padding-top:8px;border-top:2px solid var(--bd)">
    <div style="font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:var(--t3);margin-bottom:6px">Riwayat aktivitas</div>
    ${logs.map((l,i)=>`<div style="display:flex;gap:8px;padding:4px 0;${i<logs.length-1?'border-bottom:1px solid var(--bd)':''}">
      <div style="flex-shrink:0;text-align:right;min-width:58px;font-size:10px;font-family:var(--mn);color:var(--t3);padding-top:1px">${l.tgl}</div>
      <div style="width:1px;background:var(--bd);flex-shrink:0;margin:2px 0"></div>
      <div>
        <div style="font-size:11px;font-weight:500;color:var(--tx)">${l.ev}</div>
        ${l.detail?`<div style="font-size:10px;color:var(--t3);font-family:var(--mn)">${l.detail}</div>`:''}
      </div>
    </div>`).join('')}
  </div>`:'';

  document.getElementById('stat-popup-body').innerHTML+=logHtml;

  // Position and show popup — synchronous, no rAF needed
  const popup=document.getElementById('stat-popup');
  // Show off-screen first to measure
  popup.style.visibility='hidden';
  popup.style.top='0px';
  popup.style.left='0px';
  popup.classList.add('open');

  const btnRect=event.currentTarget.getBoundingClientRect();
  const pw=popup.offsetWidth||300;
  const ph=popup.offsetHeight||400;
  const mg=10;const vw=window.innerWidth;const vh=window.innerHeight;
  let top=btnRect.bottom+6;
  if(top+ph>vh-mg)top=Math.max(mg,btnRect.top-ph-6);
  let left=btnRect.left;
  if(left+pw>vw-mg)left=vw-pw-mg;
  if(left<mg)left=mg;
  popup.style.top=top+'px';
  popup.style.left=left+'px';
  popup.style.visibility='visible';
}
function closeStatPopup(){document.getElementById('stat-popup').classList.remove('open');}
document.addEventListener('click',e=>{
  const p=document.getElementById('stat-popup');
  if(!p||!p.classList.contains('open'))return;
  // Don't close if click was on a trigger button or inside the popup
  if(e.target.closest('[data-stat-trigger]')||p.contains(e.target))return;
  p.classList.remove('open');
});

// ===== VIEW NOTA =====
// Ubah data URL (base64) → Blob. Browser memblokir navigasi ke URL data:,
// jadi PDF harus dibuka lewat blob URL, bukan href="data:...".
function dataUrlToBlob(dataUrl){
  const c=dataUrl.indexOf(',');
  const head=dataUrl.slice(0,c),b64=dataUrl.slice(c+1);
  const mime=(head.match(/data:([^;]+)/)||[])[1]||'application/octet-stream';
  const bin=atob(b64);const arr=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
  return new Blob([arr],{type:mime});
}
let _notaBlobUrl=null;
function _revokeNotaBlob(){if(_notaBlobUrl){URL.revokeObjectURL(_notaBlobUrl);_notaBlobUrl=null;}}

async function viewNota(key,nama){
  document.getElementById('nota-title').textContent='Nota: '+nama;
  const b=document.getElementById('nota-body');
  b.innerHTML=`<div style="padding:20px;text-align:center;color:var(--t3)">Memuat file...</div>`;
  openModal('modal-nota');
  _revokeNotaBlob();
  let data=getFile(key);
  if(!data)data=await loadFile(key);
  if(!data){b.innerHTML=`<p style="color:var(--dn);padding:10px">File tidak ditemukan.</p>`;return;}
  if(data.startsWith('data:image')){b.innerHTML=`<img src="${data}" style="max-width:100%;max-height:340px;border-radius:var(--r);display:block;margin:0 auto">`;return;}
  // PDF / lainnya: buka via blob URL (href="data:" diblokir browser)
  try{
    _notaBlobUrl=URL.createObjectURL(dataUrlToBlob(data));
    b.innerHTML=`<iframe src="${_notaBlobUrl}" style="width:100%;height:70vh;border:1px solid var(--bd);border-radius:var(--r);background:#fff"></iframe>
      <div style="margin-top:8px;text-align:center"><a href="${_notaBlobUrl}" target="_blank" rel="noopener" class="btn bp bsm">Buka di tab baru</a></div>`;
  }catch(e){b.innerHTML=`<p style="color:var(--dn);padding:10px">Gagal memuat file: ${e.message}</p>`;}
}

