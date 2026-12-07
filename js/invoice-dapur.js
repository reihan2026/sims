// ===== INVOICE DAPUR =====
let invDRows=0;
// Penggabungan baris di form invoice dapur: _invDMerges = daftar grup pilihan
// user, tiap grup = array _idx (index baris PO) dengan nama+satuan sama.
// _invDPick = picker yang sedang terbuka {key, sel:Set(_idx)}.
let _invDMerges=[];let _invDNameGroups={};let _invDPick=null;
let _invdAppendTarget=null;
function openNewInvD(poId,itemId,itemIdx){
  // Selalu mulai dari mode "buat baru" — kalau sebelumnya modal ini dipakai
  // untuk Tambah Item (lihat openTambahItemInvD), pastikan field yang
  // disembunyikan/dikunci di sana dikembalikan dulu di sini.
  _invdAppendTarget=null;
  window._selInvPending=false; // diset ulang oleh selBuatInvoice() kalau dibuka dari mode pilih
  document.getElementById('invd-modal-title').textContent='Buat Invoice ke Dapur';
  document.getElementById('invd-append-info').style.display='none';
  document.getElementById('invd-vendor-wrap').style.display='';
  document.getElementById('invd-meta-wrap').style.display='';
  document.getElementById('invd-type-wrap').style.display='';
  document.getElementById('invd-footer-wrap').style.display='';
  const _saveBtn=document.getElementById('invd-save-btn');
  _saveBtn.textContent='Simpan invoice';_saveBtn.onclick=saveInvD;
  document.getElementById('invd-po').disabled=false;
  document.getElementById('invd-no').value=nextInvNo('d');
  document.getElementById('invd-tgl').value=today();document.getElementById('invd-dapur').value='';document.getElementById('invd-jatuh').value='';document.getElementById('invd-cat').value='';document.getElementById('invd-total').value='';
  document.querySelector('input[name="invd-type"][value="markup"]').checked=true;document.getElementById('invd-pt-wrap').style.display='none';document.getElementById('invd-items-wrap').style.display='block';
  invDRows=0;
  const invdBoxes=document.getElementById('invd-item-boxes');
  if(invdBoxes)invdBoxes.innerHTML='';
  const invdInfo=document.getElementById('invd-items-info');
  if(invdInfo)invdInfo.textContent='';
  const katF=document.getElementById('kat-invd-filter');if(katF){katF.style.display='none';katF.value='';}
  const srchI=document.getElementById('srch-invd-item');if(srchI){srchI.style.display='none';srchI.value='';}
  _invDMerges=[];_invDPick=null;_invDNameGroups={};const mergeBtn=document.getElementById('invd-merge-btn');if(mergeBtn)mergeBtn.style.display='none';
  const pos=getPOs();document.getElementById('invd-po').innerHTML='<option value="">— Pilih PO —</option>'+pos.map(p=>`<option value="${p.id}" ${p.id===poId?'selected':''}>${p.no} — ${p.dapur}</option>`).join('');
  // PT dropdown: only unpaid invV that don't already have a linked pass-through invD
  const ptUsedIds=new Set(getInvD().filter(d=>d.type==='passthrough'&&d.pt_inv_id).map(d=>d.pt_inv_id));
  const availablePTInvV=getInvV().filter(iv=>iv.bayar_status!=='lunas'&&!ptUsedIds.has(iv.id));
  document.getElementById('invd-pt-inv').innerHTML='<option value="">— Pilih invoice vendor —</option>'+availablePTInvV.map(iv=>`<option value="${iv.id}">${iv.no} — ${iv.vendor} (${fmtF(iv.total)})</option>`).join('')+(availablePTInvV.length===0?'<option disabled>Tidak ada invoice vendor yang tersedia</option>':'');
  // Populate vendor saya dropdown
  const vsEl=document.getElementById('invd-vendor-saya');
  if(vsEl){const vs=getVendorSaya();vsEl.innerHTML='<option value="">— Tanpa kop (internal) —</option>'+vs.map(v=>`<option value="${v.id}">${v.nama}</option>`).join('');}
  updateDL();if(poId){loadInvDItems();fokusItemInvoice('.invd-cb',itemId,itemIdx);const _all=document.getElementById('invd-all');if(_all&&itemId!==undefined)_all.checked=[...document.querySelectorAll('.invd-cb')].every(c=>c.checked);calcInvDTotal();}openModal('modal-invd');
}
function toggleInvDType(){
  const pt=document.querySelector('input[name="invd-type"]:checked').value==='passthrough';
  document.getElementById('invd-pt-wrap').style.display=pt?'block':'none';
  document.getElementById('invd-items-wrap').style.display=pt?'none':'block';
  if(pt){document.getElementById('invd-total').value='';}
  else{calcInvDTotal();}
}
function loadPTInv(){const invId=document.getElementById('invd-pt-inv').value;const inv=getInvV().find(v=>v.id===invId);if(inv)document.getElementById('invd-total').value=inv.total;}
function loadInvDItems(){
  const poId=document.getElementById('invd-po').value;const po=getPOs().find(p=>p.id===poId);if(!po)return;
  document.getElementById('invd-dapur').value=document.getElementById('invd-dapur').value||po.dapur;
  const isPT=document.querySelector('input[name="invd-type"]:checked')?.value==='passthrough';
  if(isPT){document.getElementById('invd-total').value='';document.getElementById('invd-pt-inv').value='';return;}

  const boxes=document.getElementById('invd-item-boxes');
  const info=document.getElementById('invd-items-info');
  // Simpan isian (centang, harga, catatan) supaya tidak hilang saat tabel
  // dirender ulang karena gabung/pisah baris. Kunci = id item PO (atau gabungan id).
  const _isian=new Map();
  if(boxes)boxes.querySelectorAll('.invd-cb').forEach(cb=>{
    const k=cb.dataset.itemId?'i:'+cb.dataset.itemId:(cb.dataset.mergedItemIds?'m:'+cb.dataset.mergedItemIds:'');if(!k)return;
    const rid=cb.id.replace('cb-','');
    _isian.set(k,{c:cb.checked,h:document.getElementById('h-'+rid)?.value,t:document.getElementById('icat-'+rid)?.value});
  });
  if(boxes)boxes.innerHTML='';if(info)info.textContent='';

  // Build set of already-covered items from ALL existing invD for this PO
  const existingInvD=getInvD().filter(d=>d.po_id===poId);

  // Count how many times each key is covered by existing invD
  // Count-based (not Set) to correctly handle multiple PO items sharing the same nama+hari+deadline
  const coveredCount=new Map();

  existingInvD.forEach(d=>{
    let invItems=[];
    if(d.type==='passthrough'&&d.pt_inv_id){
      // Pass-through: derive items from the linked invV
      const linkedInvV=getInvV().find(iv=>iv.id===d.pt_inv_id);
      if(linkedInvV)invItems=(linkedInvV.items||[]).map(i=>{
        // Enrich with PO item data to get hari/deadline
        const poItem=findPoItem(po,i);
        return{nama:i.nama,hari:poItem?.hari||'',deadline:poItem?.deadline||''};
      });
    } else {
      invItems=(d.items||[]).flatMap(i=>{
        const nama=(i.nama||'').split('\n')[0].replace(/[⚠✕].*/,'').trim();
        if(i._src_items&&i._src_items.length)return i._src_items.map(s=>({nama,hari:s.hari||'',deadline:s.deadline||''}));
        return[{nama,hari:i.hari||'',deadline:i.deadline||''}];
      });
    }
    invItems.forEach(i=>{const k=itemKey(i);coveredCount.set(k,(coveredCount.get(k)||0)+1);});
  });

  // Build source items from po.items by index — preserves ALL items including those with duplicate nama+hari+deadline
  const{itemInvV:_dItemInvV}=buildLookup(poId);
  const sourceItems=po.items.map((item,pidx)=>{
    if(item.batal||item.alih)return null; // alih: ditagih di PO lain
    const linkedInvV=_dItemInvV[pidx];
    let invVItem=null;
    if(linkedInvV){
      // idx tersimpan bisa basi kalau ada item lain di PO yang dihapus/ditambah
      // setelah invoice ini dibuat (idx bergeser). Fallback nama-only lama akan
      // mengambil baris PERTAMA yang cocok nama di array — berbahaya kalau
      // vendor ini punya beberapa baris item sama nama di hari berbeda (mis.
      // ayam fillet dikirim Senin dan Kamis dengan qty beda): qty baris yang
      // salah bisa ikut tertagih ke dapur. Coba kunci penuh (nama+hari+deadline)
      // lalu kunci longgar (nama+hari) dulu sebelum jatuh ke nama saja.
      // Kode permanen dulu (kalau item PO ini sudah punya id — lihat backfill
      // di data.js), baru rantai lama sebagai fallback untuk invoice yang
      // dibuat sebelum kode ini ada.
      invVItem=(item.id&&(linkedInvV.items||[]).find(i=>i.poItemId&&i.poItemId===item.id))
        ||(linkedInvV.items||[]).find(i=>typeof i.idx==='number'&&i.idx===pidx&&i.nama===item.nama)
        ||(linkedInvV.items||[]).find(i=>itemKey(i)===itemKey(item))
        ||(linkedInvV.items||[]).find(i=>itemKeyLoose(i)===itemKeyLoose(item))
        ||(linkedInvV.items||[]).find(i=>i.nama===item.nama);
    }
    // Kalau vendor invoice-nya pakai satuan konversi (mis. 22 dus @ 1 dus=6kg),
    // invVItem.qty/satuan tersimpan dalam satuan INVOICE (22, dus) — bukan
    // satuan PO (132, kg). Dapur harus tetap ditagih dalam satuan PO, jadi
    // qty/satuan di sini WAJIB dikonversi balik kalau konv ada; kalau tidak,
    // qty(22) × harga_po per-kg(56000) kepakai apa adanya dan dapur under-charge
    // 6× lipat tanpa ada yang sadar — ini insiden nyata yang ditemukan di data
    // produksi (Anggur Ungu, PO-BB-KLU-280826) sebelum tambalan ini ada.
    const qtyInvV=invVItem?(invVItem.konv?invVItem.qty*invVItem.konv:invVItem.qty):item.qty;
    const satuanPO=invVItem?(invVItem.konv?(invVItem.satuan_po||invVItem.satuan):invVItem.satuan):item.satuan;
    // Dapur ditagih sesuai pesanannya: kalau invoice vendor LEBIH BESAR dari
    // qty PO (pembulatan karung, atau PO direvisi turun & selisihnya dicatat
    // sebagai retur di nota lain), pakai qty PO. Vendor kirim kurang → tetap
    // qty invoice vendor. Satuan beda tanpa konversi → tidak dibandingkan.
    const capped=!!invVItem&&(satuanPO||'').toLowerCase()===(item.satuan||'').toLowerCase()&&(parseFloat(item.qty)||0)>0&&(parseFloat(item.qty)||0)<qtyInvV;
    const qtyPO=capped?parseFloat(item.qty):qtyInvV;
    const hargaRefPO=invVItem?(invVItem.harga_vendor_po!=null?invVItem.harga_vendor_po:invVItem.harga_vendor):(item.harga_vendor||0);
    return{
      id:item.id||null,_idx:pidx,nama:item.nama,kat:item.kat||'',
      qty:qtyPO,satuan:satuanPO,_qtyInvV:capped?Math.round(qtyInvV*1000)/1000:null,
      harga_ref:hargaRefPO,harga:item.harga_po||0,
      hari:item.hari||'',deadline:item.deadline||'',
      invv_id:linkedInvV?.id||null,_noInvV:!linkedInvV
    };
  }).filter(Boolean); // item yang dibatalkan (batal) dikeluarkan di atas

  // Filter: count-based — each existing invD item "consumes" one slot per key; remaining slots are shown
  const remaining=new Map(coveredCount);
  const available=sourceItems.filter(i=>{
    const k=itemKey(i);
    const r=remaining.get(k)||0;
    if(r>0){remaining.set(k,r-1);return false;}
    return true;
  });

  if(!available.length){
    if(boxes)boxes.innerHTML=`<div class="empty" style="padding:10px">Semua item PO sudah diinvoice ke dapur</div>`;
    calcInvDTotal();return;
  }

  // Penggabungan: kandidat = baris dengan nama+satuan sama. User memilih baris
  // mana yang digabung (picker; baris hari yang sama tercentang otomatis).
  // "Gabung semua" di atas tabel = gabung seluruh baris tiap nama+satuan.
  _invDNameGroups={};
  available.forEach(i=>{const k=i.nama+'||'+i.satuan;if(!_invDNameGroups[k])_invDNameGroups[k]=[];_invDNameGroups[k].push(i);});
  const availIdx=new Map(available.map(i=>[i._idx,i]));
  // Buang grup yang tidak valid lagi (baris sudah tertagih / hilang)
  _invDMerges=_invDMerges.map(m=>m.filter(x=>availIdx.has(x))).filter(m=>m.length>1);
  if(_invDPick&&!(_invDNameGroups[_invDPick.key]||[]).length)_invDPick=null;
  const mergedOf=new Map();_invDMerges.forEach((m,mi)=>m.forEach(x=>mergedOf.set(x,mi)));
  const mergeableKeys=Object.keys(_invDNameGroups).filter(k=>_invDNameGroups[k].length>1);
  const hasMergeable=mergeableKeys.length>0;
  const anyMerged=_invDMerges.length>0;
  const allMerged=hasMergeable&&mergeableKeys.every(k=>_invDNameGroups[k].every(i=>mergedOf.has(i._idx)));
  const mergeBtn=document.getElementById('invd-merge-btn');
  if(mergeBtn){
    mergeBtn.style.display=hasMergeable?'':'none';
    if(hasMergeable){
      mergeBtn.textContent=allMerged?'Pisah semua':'Gabung semua';
      mergeBtn.style.background=anyMerged?'var(--ac)':'var(--bg)';
      mergeBtn.style.color=anyMerged?'#fff':'var(--t2)';
      mergeBtn.style.borderColor=anyMerged?'var(--ac)':'var(--bd)';
    }
  }
  const displayItems=[];const doneMerge=new Set();
  available.forEach(item=>{
    const k=item.nama+'||'+item.satuan;
    const mi=mergedOf.get(item._idx);
    if(mi!=null){
      if(doneMerge.has(mi))return;doneMerge.add(mi);
      const grp=_invDMerges[mi].map(x=>availIdx.get(x));
      const refs=grp.map(i=>i.harga_ref).filter(Boolean);
      const refMin=refs.length?Math.min(...refs):0;const refMax=refs.length?Math.max(...refs):0;
      const hariSama=grp.every(i=>(i.hari||'')===(grp[0].hari||''));
      displayItems.push({...grp[0],qty:Math.round(grp.reduce((s,i)=>s+(i.qty||0),0)*1000)/1000,harga_ref:refMax,
        _refRange:refMin!==refMax,_refMin:refMin,_merged:true,_srcItems:grp,_noInvV:grp.some(i=>i._noInvV),_mergeIdx:mi,_hariSama:hariSama});
      return;
    }
    const kandidat=(_invDNameGroups[k]||[]).filter(i=>!mergedOf.has(i._idx));
    // Tombol Gabung… hanya di baris yang punya kembaran di hari yang sama, dan
    // di baris pertama grupnya (untuk gabung lintas hari) — tidak di semua baris.
    const kembarHari=kandidat.filter(i=>(i.hari||'')===(item.hari||'')).length>1;
    const pertama=kandidat[0]&&kandidat[0]._idx===item._idx;
    displayItems.push({...item,_dupKey:kandidat.length>1&&(kembarHari||pertama)?k:null,_dupCount:kandidat.length});
  });

  // Group by hari — gabungan dalam satu hari tetap di bawah harinya
  const byHari={};displayItems.forEach(i=>{const k=i._merged&&!i._hariSama?'—':i.hari||'—';if(!byHari[k])byHari[k]=[];byHari[k].push(i);});

  const noInvVCount=displayItems.filter(i=>i._noInvV).length;
  let html=noInvVCount?`<div style="margin-bottom:8px;padding:8px 10px;background:var(--wbg);border:1px solid var(--wb);border-radius:var(--r);font-size:12px;color:var(--wt)">⚠ ${noInvVCount} item belum memiliki invoice vendor — pastikan sudah diinput sebelum menagih ke dapur.</div>`:'';
  html+='<table style="width:100%;border-collapse:collapse;font-size:12px">';
  html+=`<thead><tr style="background:var(--s2)">
    <th style="padding:6px 8px;width:30px;border-bottom:1px solid var(--bd)"><input type="checkbox" id="invd-all" checked onchange="document.querySelectorAll(\'.invd-cb\').forEach(c=>c.checked=this.checked);calcInvDTotal()"></th>
    <th style="padding:6px 8px;text-align:left;border-bottom:1px solid var(--bd);font-size:10px;font-weight:600;color:var(--t3)">Nama item</th>
    <th style="padding:6px 8px;border-bottom:1px solid var(--bd);font-size:10px;font-weight:600;color:var(--t3)">Qty</th>
    <th style="padding:6px 8px;border-bottom:1px solid var(--bd);font-size:10px;font-weight:600;color:var(--t3)">Hrg vendor (ref)</th>
    <th style="padding:6px 8px;border-bottom:1px solid var(--bd);font-size:10px;font-weight:600;color:var(--t3)">Harga ke dapur (Rp)</th>
    <th style="padding:6px 8px;border-bottom:1px solid var(--bd);font-size:10px;font-weight:600;color:var(--t3)">+%</th>
    <th style="padding:6px 8px;border-bottom:1px solid var(--bd);font-size:10px;font-weight:600;color:var(--t3);text-align:right">Subtotal</th>
  </tr></thead><tbody>`;

  Object.entries(byHari).forEach(([hari,items])=>{
    if(Object.keys(byHari).length>1)html+=`<tr><td colspan="7" style="padding:3px 8px;background:var(--bg);font-size:10px;font-weight:600;color:var(--t3);text-transform:uppercase">${hari}</td></tr>`;
    items.forEach((item,ri)=>{
      const rid='invd-'+Date.now()+'-'+ri+'-'+hari.replace(/[^a-z0-9]/gi,'_');
      const pct=item.harga_ref>0&&item.harga>item.harga_ref?(((item.harga-item.harga_ref)/item.harga_ref)*100).toFixed(1):null;
      const sub=(item.qty||0)*(item.harga||0);
      const mergedIdxsAttr=item._merged?`data-merged-idxs="${item._srcItems.map(s=>s._idx).join(',')}"`:'';
      const mergedInvvidsAttr=item._merged?`data-merged-invvids="${item._srcItems.map(s=>s.invv_id||'').join(',')}"`:'';
      const mergedItemIdsAttr=item._merged?`data-merged-item-ids="${item._srcItems.map(s=>s.id||'').join(',')}"`:'';
      const itemIdAttr=!item._merged?`data-item-id="${item.id||''}"`:'';
      const refDisplay=item._merged&&item._refRange?`${fmtF(item._refMin)}–${fmtF(item.harga_ref)}`:(item.harga_ref?fmtF(item.harga_ref):'—');
      html+=`<tr style="border-bottom:1px solid var(--bd)" data-kat="${item.kat||''}">
        <td style="padding:7px 8px;text-align:center"><input type="checkbox" class="invd-cb" id="cb-${rid}"
          data-nama="${(item.nama||'').replace(/"/g,'&quot;')}"
          data-qty="${item.qty||0}" data-sat="${item.satuan||''}"
          data-hv="${item.harga_ref||0}" data-hari="${item.hari||''}" data-deadline="${item.deadline||''}" data-invv-id="${item.invv_id||''}" ${itemIdAttr}
          ${mergedIdxsAttr} ${mergedInvvidsAttr} ${mergedItemIdsAttr} checked onchange="calcInvDTotal()"></td>
        <td style="padding:7px 8px;font-weight:500">${item.nama}${!item._merged&&item.deadline?'<div style="font-size:10px;color:var(--t3)">Deadline: '+item.deadline+'</div>':''}${item._merged?`<div style="font-size:10px;color:var(--t3);margin-top:1px">Gabungan ${item._srcItems.length} baris (${item._srcItems.map(s=>(item._hariSama?'':(s.hari||'').split(',')[0]+' ')+s.qty).join(' + ')} ${item.satuan}) · <button type="button" onclick="pisahInvDMerge(${item._mergeIdx})" style="font-size:10px;padding:0 5px;border:1px solid var(--bd);border-radius:var(--r);background:var(--bg);color:var(--t2);cursor:pointer;line-height:1.6">Pisah</button></div>`:''}${item._dupKey&&!_invDPick?`<div style="margin-top:2px"><button type="button" onclick="bukaInvDPick(${item._idx})" style="font-size:10px;padding:0 5px;border:1px solid var(--ac);border-radius:var(--r);background:var(--bg);color:var(--ac);cursor:pointer;line-height:1.6">Gabung…</button></div>`:''}${item._noInvV?'<div style="font-size:10px;color:var(--wt);margin-top:2px">⚠ Belum ada invoice vendor</div>':''}<input type="text" id="icat-${rid}" placeholder="Catatan item (opsional)…" style="display:block;margin-top:4px;width:100%;font-size:11px;font-weight:normal;padding:2px 5px;border:1px solid var(--bd);border-radius:var(--r);background:var(--bg);color:var(--t1)"></td>
        <td style="padding:7px 8px;text-align:center;font-family:var(--mn);white-space:nowrap">${item.qty} ${item.satuan}${!item._merged&&item._qtyInvV!=null?`<div style="font-size:10px;color:var(--t3)" title="Qty dibatasi ke qty PO">Inv. vendor: ${item._qtyInvV} ${item.satuan}</div>`:''}</td>
        <td style="padding:7px 8px;font-family:var(--mn);font-size:11px;color:var(--t3)">${refDisplay}</td>
        <td style="padding:7px 8px"><input type="number" class="invd-h" id="h-${rid}" value="${item.harga||''}" min="0"
          style="width:110px;text-align:right;font-family:var(--mn);font-size:12px;padding:3px 6px"
          data-rid="${rid}" oninput="updateInvDHarga(this)"></td>
        <td style="padding:7px 8px;font-size:11px;font-family:var(--mn);color:var(--t3)" id="pct-${rid}">${pct!==null?'+'+pct+'%':'—'}</td>
        <td style="padding:7px 8px;text-align:right;font-family:var(--mn)" id="sub-${rid}">${sub>0?fmtF(sub):'—'}</td>
      </tr>`;
      if(_invDPick&&!item._merged&&item._idx===_invDPick.anchor)html+=_invDPickHtml();
    });
  });
  html+='</tbody></table>';
  if(boxes)boxes.innerHTML=html;
  if(boxes&&_isian.size)boxes.querySelectorAll('.invd-cb').forEach(cb=>{
    const k=cb.dataset.itemId?'i:'+cb.dataset.itemId:(cb.dataset.mergedItemIds?'m:'+cb.dataset.mergedItemIds:'');
    const v=_isian.get(k);if(!v)return;
    const rid=cb.id.replace('cb-','');
    cb.checked=v.c;
    const h=document.getElementById('h-'+rid);if(h&&v.h!=null&&v.h!==h.value){h.value=v.h;updateInvDHarga(h);}
    const t=document.getElementById('icat-'+rid);if(t&&v.t)t.value=v.t;
  });
  const katFilter=document.getElementById('kat-invd-filter');
  const srchBar=document.getElementById('srch-invd-item');
  if(katFilter){
    const kats=[...new Set(available.map(i=>i.kat).filter(Boolean))].sort();
    katFilter.innerHTML='<option value="">Semua kategori</option>'+kats.map(k=>`<option value="${k}">${k}</option>`).join('');
    katFilter.style.display=kats.length>1?'':'none';
    katFilter.value='';
  }
  if(srchBar){srchBar.style.display='';srchBar.value='';}
  calcInvDTotal();
}

function filterInvDItems(){
  const q=(document.getElementById('srch-invd-item')?.value||'').toLowerCase().trim();
  const kat=document.getElementById('kat-invd-filter')?.value||'';
  document.querySelectorAll('#invd-item-boxes tbody tr').forEach(tr=>{
    if(tr.children[0]?.colSpan>1){return;}
    const nama=tr.querySelector('td:nth-child(2)')?.textContent.toLowerCase()||'';
    const trKat=tr.dataset.kat||'';
    tr.style.display=(!q||nama.includes(q))&&(!kat||trKat===kat)?'':'none';
  });
  document.querySelectorAll('#invd-item-boxes tbody tr').forEach(tr=>{
    if(!(tr.children[0]?.colSpan>1))return;
    let next=tr.nextElementSibling;let anyVisible=false;
    while(next&&!(next.children[0]?.colSpan>1)){
      if(next.style.display!=='none')anyVisible=true;
      next=next.nextElementSibling;
    }
    tr.style.display=anyVisible||(!q&&!kat)?'':'none';
  });
}
function toggleInvDMerge(){
  const mergeableKeys=Object.keys(_invDNameGroups).filter(k=>_invDNameGroups[k].length>1);
  const inMerge=new Set(_invDMerges.flat());
  const allMerged=mergeableKeys.length>0&&mergeableKeys.every(k=>_invDNameGroups[k].every(i=>inMerge.has(i._idx)));
  _invDPick=null;
  _invDMerges=allMerged?[]:mergeableKeys.map(k=>_invDNameGroups[k].map(i=>i._idx));
  loadInvDItems();
}
function pisahInvDMerge(mi){_invDMerges.splice(mi,1);loadInvDItems();}
// Picker gabung: semua baris nama+satuan sama yang belum tergabung; baris di
// hari yang sama dengan baris yang diklik tercentang otomatis.
function bukaInvDPick(idx){
  const k=Object.keys(_invDNameGroups).find(k=>_invDNameGroups[k].some(i=>i._idx===idx));if(!k)return;
  const inMerge=new Set(_invDMerges.flat());
  const anchor=_invDNameGroups[k].find(i=>i._idx===idx);
  const sel=new Set(_invDNameGroups[k].filter(i=>!inMerge.has(i._idx)&&(i.hari||'')===(anchor.hari||'')).map(i=>i._idx));
  _invDPick={key:k,anchor:idx,sel};
  loadInvDItems();
}
function _invDPickHtml(){
  const P=_invDPick;const inMerge=new Set(_invDMerges.flat());
  const rows=(_invDNameGroups[P.key]||[]).filter(i=>!inMerge.has(i._idx));
  const tot=rows.filter(i=>P.sel.has(i._idx)).reduce((s,i)=>s+(i.qty||0),0);
  return`<tr id="invd-pick-row"><td colspan="7" style="padding:8px 10px;background:var(--abg);border:1px solid var(--ab)">
    <div style="font-size:11px;font-weight:600;margin-bottom:4px">Pilih baris ${rows[0]?.nama||''} yang digabung jadi satu baris invoice:</div>
    ${rows.map(i=>`<label style="display:flex;gap:6px;align-items:center;font-size:12px;margin:2px 0;cursor:pointer"><input type="checkbox" ${P.sel.has(i._idx)?'checked':''} onchange="pilihInvDPick(${i._idx},this.checked)"> ${i.hari||'(tanpa hari)'} — <span style="font-family:var(--mn)">${i.qty} ${i.satuan}</span>${i._noInvV?' <span style="color:var(--wt);font-size:10px">belum ada inv vendor</span>':''}</label>`).join('')}
    <div style="display:flex;gap:6px;align-items:center;margin-top:6px">
      <button type="button" class="btn bsm bp" ${P.sel.size<2?'disabled':''} onclick="simpanInvDPick()">Gabung ${P.sel.size} baris${P.sel.size>1?' = '+(Math.round(tot*1000)/1000)+' '+(rows[0]?.satuan||''):''}</button>
      <button type="button" class="btn bsm" onclick="_invDPick=null;loadInvDItems()">Batal</button>
    </div></td></tr>`;
}
function pilihInvDPick(idx,on){
  if(!_invDPick)return;if(on)_invDPick.sel.add(idx);else _invDPick.sel.delete(idx);
  // Render ulang baris picker saja — harga/catatan yang sudah diketik di baris lain tidak hilang
  const tr=document.getElementById('invd-pick-row');if(tr)tr.outerHTML=_invDPickHtml();else loadInvDItems();
}
function simpanInvDPick(){
  if(!_invDPick||_invDPick.sel.size<2)return;
  // Urutkan sesuai urutan baris di PO supaya baris pertama (acuan hari/harga) stabil
  _invDMerges.push([..._invDPick.sel].sort((a,b)=>a-b));
  _invDPick=null;loadInvDItems();
}

function updateInvDHarga(input){
  const rid=input.dataset.rid;
  const cb=document.getElementById('cb-'+rid);
  if(!cb)return;
  const qty=parseFloat(cb.dataset.qty)||0;
  const hv=parseFloat(cb.dataset.hv)||0;
  const h=parseFloat(input.value)||0;
  const sub=qty*h;
  const pct=hv>0&&h>hv?(((h-hv)/hv)*100).toFixed(1):null;
  const subEl=document.getElementById('sub-'+rid);
  const pctEl=document.getElementById('pct-'+rid);
  if(subEl)subEl.textContent=sub>0?fmtF(sub):'—';
  if(pctEl)pctEl.textContent=pct!==null?'+'+pct+'%':'—';
  calcInvDTotal();
}

function calcInvDTotal(){
  let total=0;
  document.querySelectorAll('.invd-cb:checked').forEach(cb=>{
    const rid=cb.id.replace('cb-','');
    const h=parseFloat(document.getElementById('h-'+rid)?.value)||0;
    total+=(parseFloat(cb.dataset.qty)||0)*h;
  });
  const el=document.getElementById('invd-total');
  if(el)el.value=total>0?Math.round(total):'';
  if(_invdAppendTarget){
    const inv=getInvD().find(d=>d.id===_invdAppendTarget);
    const infoEl=document.getElementById('invd-append-info');
    if(inv&&infoEl){
      const recv=(inv.payments||[]).reduce((s,p)=>s+p.jumlah,0);
      infoEl.textContent=inv.no+' — '+inv.dapur+' · Total saat ini: '+fmtF(inv.total)+(recv>0?' · Sudah diterima: '+fmtF(recv):'')+(total>0?' · Akan jadi: '+fmtF(inv.total+total):'');
    }
  }
}
function saveInvD(){
  const saveInvDBtn=document.querySelector('#modal-invd .btn.bp');
  if(saveInvDBtn&&saveInvDBtn.disabled)return;
  // Validate BEFORE disabling
  const no=document.getElementById('invd-no').value.trim();const tgl=document.getElementById('invd-tgl').value;const dapur=document.getElementById('invd-dapur').value.trim();const poId=document.getElementById('invd-po').value;
  if(!no||!dapur){showToast('Isi no. invoice dan dapur!',true);return;}
  const isPT=document.querySelector('input[name="invd-type"]:checked').value==='passthrough';
  let items=[];let total=0;let ptId='';
  if(isPT){
    ptId=document.getElementById('invd-pt-inv').value;
    const ptInv=getInvV().find(v=>v.id===ptId);
    if(!ptInv){showToast('Pilih invoice vendor untuk pass-through!',true);return;}
    const existingPT=getInvD().find(d=>d.type==='passthrough'&&d.pt_inv_id===ptId);
    if(existingPT){showToast('Invoice vendor ini sudah diklaim pass-through oleh invoice lain!',true);return;}
    total=ptInv.total;
  }else{
    document.querySelectorAll('.invd-cb:checked').forEach(cb=>{
      const rid=cb.id.replace('cb-','');
      const nama=(cb.dataset.nama||'').trim();
      if(!nama)return;
      const qty=parseFloat(cb.dataset.qty)||0;
      const satuan=cb.dataset.sat||'';
      const harga_dapur=parseFloat(document.getElementById('h-'+rid)?.value)||0;
      const hari=cb.dataset.hari||'';
      const deadline=cb.dataset.deadline||'';
      const invv_id=cb.dataset.invvId||'';
      const poItemId=cb.dataset.itemId||null;
      const catatan_item=document.getElementById('icat-'+rid)?.value.trim()||'';
      const mergedIdxs=cb.dataset.mergedIdxs;
      const mergedInvvids=(cb.dataset.mergedInvvids||'').split(',');
      const mergedItemIds=(cb.dataset.mergedItemIds||'').split(',');
      let srcItems=null;
      // poItemId per sumber (kode permanen) dicatat berdampingan dengan
      // hari/deadline yang sudah ada — buildLookup coba id dulu, baru jatuh
      // ke hari/deadline kalau item ini dari sebelum kode ini ada.
      if(mergedIdxs&&poId){const po=getPOs().find(p=>p.id===poId);if(po)srcItems=mergedIdxs.split(',').map(Number).map((idx,i)=>{const pi=po.items[idx];return pi?{hari:pi.hari||'',deadline:pi.deadline||'',invv_id:mergedInvvids[i]||'',poItemId:mergedItemIds[i]||pi.id||null}:null;}).filter(Boolean);}
      items.push({nama,qty,satuan,harga_dapur,hari,deadline,invv_id,poItemId,catatan_item,...(srcItems?{_src_items:srcItems}:{})});
    });
    if(!items.length){showToast('Pilih minimal 1 item!',true);return;}
    total=items.reduce((s,i)=>s+(i.qty||0)*(i.harga_dapur||0),0);
  }
  const vendor_saya_id=document.getElementById('invd-vendor-saya')?.value||'';
  const inv={id:uid(),no,tgl,dapur,po_id:poId,type:isPT?'passthrough':'markup',pt_inv_id:ptId,items,total,jatuh:document.getElementById('invd-jatuh').value,catatan:document.getElementById('invd-cat').value,vendor_saya_id,terima_status:'belum',payments:[],created_by:getUserProfile().nama||(_currentUser?.email||''),created:new Date().toISOString()};
  const invs=getInvD();
  // Re-check number at save time — auto-fix if another concurrent save already used this number
  if(invs.some(id=>id.no===inv.no)){
    const maxN=invs.reduce((mx,id)=>{const m=(id.no||'').match(/INV-D-(\d+)/);return m?Math.max(mx,parseInt(m[1])):mx;},_cache.ctr_invd||0);
    _cache.ctr_invd=maxN+1;
    inv.no='INV-D-'+String(_cache.ctr_invd).padStart(3,'0');
  }
  invs.push(inv);
  // Batch write invD + counter in one round trip
  setBatch({invd:invs,ctr_invd:_cache.ctr_invd});
  if(poId)invalidatePO(poId);
  autoMaster(dapur,[]);
  addLog('buat_invd','Buat invoice dapur','invd',inv.id,inv.no,dapur+' · '+fmtF(inv.total));closeModal('modal-invd');
  selAfterInvoiceSaved(); // dibuka dari mode pilih Detail PO
  showToast('Invoice ke dapur disimpan!');segarkanHalamanAktif();
}

// ===== TAMBAH ITEM KE INVOICE DAPUR YANG SUDAH ADA =====
// Dipakai kalau ada item PO yang belum sempat ikut ke-invoice ke dapur, dan
// invoice yang sudah ada belum diterima/lunas — daripada bikin nomor invoice
// baru cuma untuk 1-2 item. Beda dari "Merge Invoice Dapur" (execMergeInvD),
// yang menggabungkan invoice yang SUDAH ADA; ini untuk item yang BELUM PERNAH
// diinvoice sama sekali. Murni menambah ke array invd.items yang sudah ada —
// tidak menyentuh po.items sama sekali, jadi tidak ada risiko idx bergeser.
function openTambahItemInvD(invdId){
  const inv=getInvD().find(d=>d.id===invdId);if(!inv)return;
  if(inv.type==='passthrough'){showToast('Invoice pass-through tidak punya daftar item terpisah — tidak bisa ditambah item.',true);return;}
  if(inv.terima_status==='lunas'){showToast('Invoice sudah lunas — tidak bisa ditambah item lagi.',true);return;}
  const recv=(inv.payments||[]).reduce((s,p)=>s+p.jumlah,0);
  if(recv>0&&!confirm('Invoice ini sudah ada penerimaan sebagian ('+fmtF(recv)+'). Menambah item akan menambah total tagihan ke dapur. Lanjut?'))return;

  _invdAppendTarget=invdId;
  document.getElementById('invd-modal-title').textContent='Tambah Item — '+inv.no;
  document.getElementById('invd-append-info').style.display='block';
  document.getElementById('invd-append-info').textContent=inv.no+' — '+inv.dapur+' · Total saat ini: '+fmtF(inv.total)+(recv>0?' · Sudah diterima: '+fmtF(recv):'');
  document.getElementById('invd-vendor-wrap').style.display='none';
  document.getElementById('invd-meta-wrap').style.display='none';
  document.getElementById('invd-type-wrap').style.display='none';
  document.getElementById('invd-footer-wrap').style.display='none';
  document.getElementById('invd-pt-wrap').style.display='none';
  document.getElementById('invd-items-wrap').style.display='block';
  document.querySelector('input[name="invd-type"][value="markup"]').checked=true;
  const _saveBtn=document.getElementById('invd-save-btn');
  _saveBtn.textContent='Tambahkan item';_saveBtn.onclick=saveTambahItemInvD;

  // invd-po dipakai loadInvDItems untuk tahu PO & item yang sudah tertagih
  // (termasuk oleh invoice ini sendiri) — dikunci supaya tidak sengaja diubah.
  const poSel=document.getElementById('invd-po');
  poSel.innerHTML=`<option value="${inv.po_id}" selected></option>`;
  poSel.value=inv.po_id;poSel.disabled=true;

  invDRows=0;_invDMerges=[];_invDPick=null;_invDNameGroups={};
  const mergeBtn=document.getElementById('invd-merge-btn');if(mergeBtn)mergeBtn.style.display='none';
  const _bx=document.getElementById('invd-item-boxes');if(_bx)_bx.innerHTML=''; // jangan bawa isian form sebelumnya
  loadInvDItems();
  // loadInvDItems mencentang semua item tersedia secara default (cocok untuk
  // alur "buat invoice baru" — biasanya memang mau ambil semua sisa). Di mode
  // tambah item, itu berisiko: user bisa tidak sadar menambahkan semua item
  // sekaligus padahal cuma mau nambah 1-2. Kosongkan dulu, biar dipilih manual.
  document.querySelectorAll('.invd-cb:checked').forEach(cb=>cb.checked=false);
  const allCb=document.getElementById('invd-all');if(allCb)allCb.checked=false;
  calcInvDTotal();
  openModal('modal-invd');
}
function saveTambahItemInvD(){
  const saveBtn=document.getElementById('invd-save-btn');
  if(saveBtn.disabled)return;
  const invdId=_invdAppendTarget;
  const invs=getInvD();const inv=invs.find(d=>d.id===invdId);
  if(!inv){showToast('Invoice tidak ditemukan',true);return;}
  const poId=inv.po_id;

  // Baca item terpilih — sama persis seperti pembacaan item di saveInvD,
  // supaya format item baru identik dengan yang dibuat lewat alur normal.
  const newItems=[];
  document.querySelectorAll('.invd-cb:checked').forEach(cb=>{
    const rid=cb.id.replace('cb-','');
    const nama=(cb.dataset.nama||'').trim();
    if(!nama)return;
    const qty=parseFloat(cb.dataset.qty)||0;
    const satuan=cb.dataset.sat||'';
    const harga_dapur=parseFloat(document.getElementById('h-'+rid)?.value)||0;
    const hari=cb.dataset.hari||'';
    const deadline=cb.dataset.deadline||'';
    const invv_id=cb.dataset.invvId||'';
    const poItemId=cb.dataset.itemId||null;
    const catatan_item=document.getElementById('icat-'+rid)?.value.trim()||'';
    const mergedIdxs=cb.dataset.mergedIdxs;
    const mergedInvvids=(cb.dataset.mergedInvvids||'').split(',');
    const mergedItemIds=(cb.dataset.mergedItemIds||'').split(',');
    let srcItems=null;
    if(mergedIdxs&&poId){const po=getPOs().find(p=>p.id===poId);if(po)srcItems=mergedIdxs.split(',').map(Number).map((idx,i)=>{const pi=po.items[idx];return pi?{hari:pi.hari||'',deadline:pi.deadline||'',invv_id:mergedInvvids[i]||'',poItemId:mergedItemIds[i]||pi.id||null}:null;}).filter(Boolean);}
    newItems.push({nama,qty,satuan,harga_dapur,hari,deadline,invv_id,poItemId,catatan_item,...(srcItems?{_src_items:srcItems}:{})});
  });
  if(!newItems.length){showToast('Pilih minimal 1 item!',true);return;}

  saveBtn.disabled=true;saveBtn.textContent='Menyimpan...';
  const failsafe=setTimeout(()=>{saveBtn.disabled=false;saveBtn.textContent='Tambahkan item';},10000);
  try{
    const addedTotal=newItems.reduce((s,i)=>s+(i.qty||0)*(i.harga_dapur||0),0);
    const updatedInv={...inv,items:[...(inv.items||[]),...newItems],total:inv.total+addedTotal};
    const newInvds=invs.map(d=>d.id===invdId?updatedInv:d);
    addLog('tambah_item_invd','Tambah item ke invoice dapur','invd',inv.id,inv.no,newItems.length+' item ditambahkan, +'+fmtF(addedTotal));
    setInvD(newInvds);
    clearTimeout(failsafe);
    closeModal('modal-invd');
    showToast(newItems.length+' item ditambahkan ke '+inv.no+'!');
    _invdAppendTarget=null;
    segarkanHalamanAktif();
  }catch(e){
    clearTimeout(failsafe);
    console.error('saveTambahItemInvD error:',e);
    saveBtn.disabled=false;saveBtn.textContent='Tambahkan item';
    showToast('Gagal: '+e.message,true);
  }
}

// ===== TERIMA DARI DAPUR =====
function openTerima(invId){
  const inv=getInvD().find(d=>d.id===invId);if(!inv)return;
  const recv=(inv.payments||[]).reduce((s,p)=>s+p.jumlah,0);
  const isPT=inv.type==='passthrough';
  document.getElementById('terima-id').value=invId;
  document.getElementById('terima-jml').value=Math.max(0,inv.total-recv);
  document.getElementById('terima-tgl').value=today();
  document.getElementById('terima-cat').value='';
  document.getElementById('terima-cb-jml').value='';
  document.getElementById('terima-info').innerHTML=`<strong>${inv.no}</strong>${isPT?` <span class="tag tpu">Pass-through</span>`:''} — ${inv.dapur}<br>Total: <span class="num">${fmtF(inv.total)}</span> · Sisa: <span class="num a">${fmtF(inv.total-recv)}</span>${isPT?`<br><span style="font-size:11px;color:var(--pu)">Invoice pass-through — pembayaran langsung ke vendor, tidak masuk rekening kamu.</span>`:''}`;
  // For passthrough, hide rekening selector
  const rekWrap=document.getElementById('terima-rek-wrap');
  if(rekWrap)rekWrap.style.display=isPT?'none':'block';
  if(!isPT)populateRek('terima-rek','terima-rek-empty');
  // Cashback section: show if any invoice vendor for this PO has cashback vendor
  const poInvV=getInvV().filter(v=>v.po_id===inv.po_id);
  const cbInvV=poInvV.filter(iv=>{const vObj=getVendorObj(iv.vendor);return vObj?.cashback&&iv.bayar_status==='lunas'&&!(iv.cashbacks||[]).length;});
  const cbWrap=document.getElementById('terima-cb-wrap');
  if(cbWrap){
    cbWrap.style.display=cbInvV.length?'block':'none';
    if(cbInvV.length){
      document.getElementById('terima-cb-invv').innerHTML='<option value="">— Pilih invoice vendor —</option>'+cbInvV.map(iv=>`<option value="${iv.id}">${iv.no} — ${iv.vendor}</option>`).join('');
      populateRek('terima-cb-rek');
    }
  }
  openModal('modal-terima');
}
function saveTerima(){
  const invId=document.getElementById('terima-id').value;const jml=parseFloat(document.getElementById('terima-jml').value)||0;
  if(jml<=0){showToast('Jumlah terima harus lebih dari 0!',true);return;}
  const invs=getInvD();const inv=invs.find(d=>d.id===invId);if(!inv)return;
  if(!inv.payments)inv.payments=[];
  const isPT=inv.type==='passthrough';
  const rekId=isPT?'':(document.getElementById('terima-rek').value||'');
  const tgl=document.getElementById('terima-tgl').value;
  inv.payments.push({id:uid(),jumlah:jml,tgl,rek_id:rekId,catatan:document.getElementById('terima-cat').value});
  const recv=inv.payments.reduce((s,p)=>s+p.jumlah,0);
  if(recv>=inv.total)inv.terima_status='lunas';
  setInvD(invs);

  // For passthrough: when invD is fully paid, auto-mark the linked invV as lunas
  if(isPT&&inv.terima_status==='lunas'&&inv.pt_inv_id){
    const invVs=getInvV();const ivObj=invVs.find(v=>v.id===inv.pt_inv_id);
    if(ivObj&&ivObj.bayar_status!=='lunas'){
      if(!ivObj.payments)ivObj.payments=[];
      ivObj.payments.push({id:uid(),jumlah:ivObj.total,tgl,rek_id:'',catatan:'Otomatis — dibayar dapur (pass-through)'});
      ivObj.bayar_status='lunas';
      setInvV(invVs);
      showToast('Penerimaan direkam & invoice vendor otomatis lunas!');
    } else showToast('Penerimaan direkam!');
  } else {
    // Record cashback from vendor if filled
    const cbJml=parseFloat(document.getElementById('terima-cb-jml')?.value)||0;
    const cbInvVId=document.getElementById('terima-cb-invv')?.value;
    const cbRekId=document.getElementById('terima-cb-rek')?.value;
    if(cbJml>0&&cbInvVId){
      const invVs=getInvV();const ivObj=invVs.find(v=>v.id===cbInvVId);
      if(ivObj){if(!ivObj.cashbacks)ivObj.cashbacks=[];ivObj.cashbacks.push({id:uid(),jumlah:cbJml,tgl,rek_id:cbRekId,catatan:'Cashback setelah dapur bayar'});setInvV(invVs);showToast('Penerimaan & cashback direkam!');}
    } else showToast('Penerimaan direkam!');
  }
  addLog('terima_invd','Terima dari dapur','invd',inv.id,inv.no,fmtF(jml)+' dari '+inv.dapur);
  closeModal('modal-terima');segarkanHalamanAktif();
}

function delPaymentInvD(invId,payRef){
  if(!confirm('Hapus catatan pembayaran ini?'))return;
  const invs=getInvD();const inv=invs.find(d=>d.id===invId);if(!inv)return;
  const before=inv.payments.length;
  inv.payments=inv.payments.filter((p,i)=>p.id?p.id!==payRef:String(i)!==String(payRef));
  if(inv.payments.length===before){showToast('Pembayaran tidak ditemukan',true);return;}
  const recv=inv.payments.reduce((s,p)=>s+p.jumlah,0);
  if(recv<inv.total)inv.terima_status='belum';
  setInvD(invs);
  addLog('hapus_payment_invd','Hapus pembayaran','invd',invId,inv.no,fmtF(inv.total-recv)+' sisa');
  segarkanHalamanAktif();
}

// ===== RENDER INVOICE DAPUR =====
function renderInvD(){
  const invs=getInvD();/* summary computed after filter */
  const srch=(document.getElementById('srch-invd')?.value||'').toLowerCase();const fS=document.getElementById('f-invd-stat')?.value||'';const fB=document.getElementById('f-invd-bln')?.value||'';const fP=document.getElementById('f-invd-po')?.value||'';const fVS=document.getElementById('f-invd-vs')?.value||'';
  const pos=getPOs();
  const bSet=new Set(invs.filter(v=>v.tgl&&v.tgl.length>=7).map(v=>v.tgl.substring(0,7)));
  const fBE=document.getElementById('f-invd-bln');const cbv=fBE?.value||'';
  if(fBE)populateMonthFilter(fBE,bSet,cbv);
  // PO filter by month
  const poSel=document.getElementById('f-invd-po');const curPo=poSel?.value||'';
  const posInMonth=pos.filter(p=>!fB||invs.some(iv=>iv.po_id===p.id&&iv.tgl.startsWith(fB)));
  if(poSel)poSel.innerHTML='<option value="">Semua PO</option>'+posInMonth.map(p=>`<option value="${p.id}" ${p.id===curPo?'selected':''}>${p.no} — ${p.dapur}</option>`).join('');
  // Vendor mitra filter
  const vsSel=document.getElementById('f-invd-vs');const curVS=vsSel?.value||'';
  const vsAll=getVendorSaya();
  const vsInList=new Set(invs.map(iv=>iv.vendor_saya_id).filter(Boolean));
  if(vsSel)vsSel.innerHTML='<option value="">Semua vendor mitra</option>'+vsAll.filter(v=>vsInList.has(v.id)).map(v=>`<option value="${v.id}" ${v.id===curVS?'selected':''}>${v.nama}</option>`).join('');
  let filtered=invs.filter(iv=>{if(srch&&!iv.no.toLowerCase().includes(srch)&&!iv.dapur.toLowerCase().includes(srch)&&!(iv.items||[]).some(i=>(i.nama||'').toLowerCase().includes(srch)))return false;if(fS&&iv.terima_status!==fS)return false;if(fB&&!(iv.tgl||'').startsWith(fB))return false;if(fP&&iv.po_id!==fP)return false;if(fVS&&iv.vendor_saya_id!==fVS)return false;return true;}).sort((a,b)=>(b.tgl||'').localeCompare(a.tgl||''));
  // Hitung summary dari hasil filter
  {let _bT=0,_ln=0,_tt=0;
  filtered.forEach(iv=>{_tt+=iv.total;const r=(iv.payments||[]).reduce((s,p)=>s+p.jumlah,0);if(iv.terima_status==='lunas')_ln+=iv.total;else _bT+=iv.total-r;});
  const _me=document.getElementById('invd-met');if(_me)_me.innerHTML=`<div class="met"><div class="ml">Total invoice dapur</div><div class="mv num">${fmt(_tt)}</div></div><div class="met"><div class="ml">Belum diterima</div><div class="mv num a">${fmt(_bT)}</div></div><div class="met"><div class="ml">Sudah diterima</div><div class="mv num g">${fmt(_ln)}</div></div><div class="met"><div class="ml">Jumlah invoice</div><div class="mv">${filtered.length}</div></div>`;}
  const el=document.getElementById('invd-list');if(!filtered.length){el.innerHTML='<div class="empty">Tidak ada invoice ke dapur</div>';return;}
  const _dIHash=[srch,fS,fB,fP,fVS].join('|');if(_dIHash!==_pgHash.invd){_pg.invd=0;_pgHash.invd=_dIHash;}
  const _dIPg=_pg.invd;const _dIPgTotal=Math.ceil(filtered.length/PG_SIZE);
  const pagedInvD=filtered.slice(_dIPg*PG_SIZE,(_dIPg+1)*PG_SIZE);
  el.innerHTML=pagedInvD.map(iv=>{
    const recv=(iv.payments||[]).reduce((s,p)=>s+p.jumlah,0);const sisa=iv.total-recv;const po=pos.find(p=>p.id===iv.po_id);
    return`<div class="inv-card"><div class="inv-hdr">
      <div>
        <span style="font-weight:600;font-size:13px">${iv.no}</span>
        ${iv.type==='passthrough'?'<span class="tag tpu" style="margin-left:3px">Pass-through</span>':''}
        <span class="tag ${iv.terima_status==='lunas'?'tok':'tno'}" style="margin-left:3px">${iv.terima_status==='lunas'?'Lunas':'Blm diterima'}</span>
        <div style="font-size:11px;color:var(--t3);font-family:var(--mn);margin:2px 0">${iv.dapur} · ${iv.tgl}${iv.jatuh?' · Jt: '+iv.jatuh:''}</div>
        ${po?`<div style="font-size:11px;color:var(--t2)">PO: ${po.no}</div>`:''}
        ${iv.vendor_saya_id?(()=>{const vs=getVendorSaya().find(v=>v.id===iv.vendor_saya_id);return vs?`<div style="font-size:11px;color:var(--ac);margin-top:2px">🏢 ${vs.nama}</div>`:''})():''}
        <div style="font-size:12px;display:flex;gap:10px;flex-wrap:wrap;margin-top:3px">
          <span>Total: <strong>${fmtF(iv.total)}</strong></span><span class="${sisa>0?'a':'g'}">Sisa: ${fmtF(sisa)}</span>
        </div>
      </div>
      <div class="bg">
        ${iv.terima_status!=='lunas'?`<button class="btn bsm bp" onclick="openTerima('${iv.id}')">Rekam terima</button>`:''}
        ${iv.type==='passthrough'&&iv.terima_status==='lunas'&&iv.pt_inv_id&&(()=>{const ptV=getInvV().find(v=>v.id===iv.pt_inv_id);return ptV&&ptV.bayar_status!=='lunas';})()
          ?`<button class="btn bsm bt" onclick="syncPassthroughInvV();renderInvD();showToast('Invoice vendor diupdate!')">Sync vendor</button>`:''}
        ${iv.vendor_saya_id?`<button class="btn bsm bp" onclick="cetakInvDFormal('${iv.id}')">🖨 Cetak Invoice</button>`:''}
        <button class="btn bsm bi" onclick="showInvDDetail('${iv.id}')">Detail</button>
        <div class="kbb">
          <button class="kbb-btn" onclick="openKbb('kbb-invd-${iv.id}',event)">⋯</button>
          <div class="kbb-menu" id="kbb-invd-${iv.id}">
            ${iv.type==='passthrough'&&iv.pt_inv_id?`<button onclick="showInvVDetail('${iv.pt_inv_id}')">Lihat inv vendor</button>`:''}
            ${po?`<button onclick="showDetail('${po.id}')">Lihat PO</button>`:''}
            <button onclick="openEditInvD('${iv.id}')">Edit header</button>
            ${iv.vendor_saya_id?`<button onclick="cetakInvDFormal('${iv.id}')">🖨 Cetak invoice formal</button>`:''}
            <button onclick="printInvD('${iv.id}')">🖨 Cetak internal</button>
            <div class="kbb-div"></div>
            <button class="kd" onclick="delInvD('${iv.id}')">Hapus</button>
          </div>
        </div>
      </div>
    </div>
    ${(iv.payments||[]).length?`<div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--bd)">${iv.payments.map((p,pi)=>`<div class="pay-row"><span>${p.tgl} · <strong>${getRekNama(p.rek_id)}</strong>${p.catatan?' · '+p.catatan:''}</span><span style="display:flex;align-items:center;gap:8px"><span class="num g">+${fmtF(p.jumlah)}</span>${iv.terima_status!=='lunas'?`<button class="btn bxs bd-" style="padding:1px 6px;font-size:10px" onclick="delPaymentInvD('${iv.id}','${p.id||pi}')">✕</button>`:''}</span></div>`).join('')}</div>`:''}
    </div>`;
  }).join('')+_pgBar('invd','pgInvD',_dIPg,_dIPgTotal,filtered.length);
}
// ===== MERGE INVOICE DAPUR =====
function openMergeInvD(){
  const invds=getInvD().filter(d=>d.type!=='passthrough');
  const poCount={};
  invds.forEach(d=>{poCount[d.po_id]=(poCount[d.po_id]||0)+1;});
  const eligiblePOs=getPOs().filter(p=>(poCount[p.id]||0)>=2);
  const poSel=document.getElementById('merge-invd-po');
  poSel.innerHTML='<option value="">— Pilih PO —</option>'+eligiblePOs.map(p=>`<option value="${p.id}">${p.no} — ${p.dapur}</option>`).join('');
  document.getElementById('merge-invd-list').innerHTML='';
  document.getElementById('merge-invd-summary').innerHTML='';
  openModal('modal-merge-invd');
}

function loadMergeInvDList(){
  const poId=document.getElementById('merge-invd-po').value;
  const listEl=document.getElementById('merge-invd-list');
  if(!poId){listEl.innerHTML='';return;}
  const invds=getInvD()
    .filter(d=>d.po_id===poId&&d.type!=='passthrough')
    .sort((a,b)=>(a.tgl||'').localeCompare(b.tgl||'')||(a.created||'').localeCompare(b.created||''));
  if(invds.length<2){listEl.innerHTML='<div style="font-size:12px;color:var(--t3);padding:8px 0">Tidak ada cukup invoice untuk di-merge (min. 2).</div>';document.getElementById('merge-invd-summary').innerHTML='';return;}
  listEl.innerHTML=invds.map((iv,i)=>{
    const recv=(iv.payments||[]).reduce((s,p)=>s+p.jumlah,0);const sisa=iv.total-recv;
    const vs=iv.vendor_saya_id?getVendorSaya().find(v=>v.id===iv.vendor_saya_id):null;
    return`<label style="display:flex;align-items:flex-start;gap:10px;padding:8px 10px;border:1px solid var(--bd);border-radius:var(--r);margin-bottom:6px;cursor:pointer">
      <input type="checkbox" class="merge-invd-cb" data-id="${iv.id}" data-total="${iv.total}" data-tgl="${iv.tgl||''}" data-created="${iv.created||''}" data-no="${iv.no}" data-vsid="${iv.vendor_saya_id||''}" data-vsname="${vs?vs.nama:''}" onchange="_recalcMergeSummary()" ${i<2?'checked':''} style="margin-top:3px;flex-shrink:0">
      <div style="flex:1;min-width:0">
        <div style="font-weight:600;font-size:13px">${iv.no}</div>
        <div style="font-size:11px;color:var(--t3)">${iv.tgl} · ${iv.dapur}${vs?` · <span style="color:var(--ac)">${vs.nama}</span>`:' · <span style="color:var(--t3)">(tanpa vendor mitra)</span>'}</div>
        <div style="font-size:12px;display:flex;gap:12px;flex-wrap:wrap;margin-top:2px">
          <span>Total: <strong>${fmtF(iv.total)}</strong></span>
          ${recv>0?`<span style="color:var(--ac)">Dibayar: ${fmtF(recv)}</span>`:''}
          <span class="${sisa>0?'a':'g'}">Sisa: ${fmtF(sisa)}</span>
        </div>
        ${(iv.payments||[]).length?`<div style="font-size:10px;color:var(--t3);margin-top:2px">${iv.payments.length} pembayaran akan dipindahkan</div>`:''}
      </div>
    </label>`;
  }).join('');
  _recalcMergeSummary();
}

function _recalcMergeSummary(){
  const checked=[...document.querySelectorAll('.merge-invd-cb:checked')];
  const el=document.getElementById('merge-invd-summary');
  if(checked.length<2){el.innerHTML='<span style="color:var(--dn);font-size:12px">Pilih minimal 2 invoice</span>';return;}
  const total=checked.reduce((s,cb)=>s+(parseFloat(cb.dataset.total)||0),0);
  // oldest selected = base
  const sorted=[...checked].sort((a,b)=>(a.dataset.tgl||'').localeCompare(b.dataset.tgl||'')||(a.dataset.created||'').localeCompare(b.dataset.created||''));
  const baseNo=sorted[0].dataset.no;
  const vsIds=new Set(checked.map(cb=>cb.dataset.vsid));
  const vendorOk=vsIds.size===1;
  const vsNames=[...new Set(checked.map(cb=>cb.dataset.vsname).filter(Boolean))];
  el.innerHTML=`${checked.length} invoice · Total gabungan: <strong style="font-family:var(--mn)">${fmtF(total)}</strong> · Nomor hasil merge: <strong>${baseNo}</strong>`
    +(!vendorOk?`<div style="color:var(--dn);font-size:11px;margin-top:4px">⚠ Invoice yang dipilih berasal dari vendor berbeda (${vsNames.join(', ')||'ada yang tanpa vendor'}) — harus dari vendor yang sama</div>`:'');
}

function execMergeInvD(){
  const checked=[...document.querySelectorAll('.merge-invd-cb:checked')];
  if(checked.length<2){showToast('Pilih minimal 2 invoice!',true);return;}
  const selectedIds=checked.map(cb=>cb.dataset.id);
  const invds=getInvD();
  const selected=selectedIds.map(id=>invds.find(d=>d.id===id)).filter(Boolean);
  // Validasi vendor sama
  const vsIds=new Set(selected.map(d=>d.vendor_saya_id||''));
  if(vsIds.size>1){showToast('Invoice yang dipilih harus dari vendor mitra yang sama!',true);return;}
  // Sort oldest first → base
  selected.sort((a,b)=>(a.tgl||'').localeCompare(b.tgl||'')||(a.created||'').localeCompare(b.created||''));
  const base=selected[0];const rest=selected.slice(1);
  const mergedItems=selected.flatMap(d=>d.items||[]);
  const mergedPayments=selected.flatMap(d=>d.payments||[]);
  const mergedTotal=selected.reduce((s,d)=>s+(d.total||0),0);
  const mergedCatatan=selected.map(d=>d.catatan).filter(Boolean).join(' | ');
  const totalRecv=mergedPayments.reduce((s,p)=>s+p.jumlah,0);
  const updatedBase={...base,items:mergedItems,payments:mergedPayments,total:mergedTotal,catatan:mergedCatatan||'',terima_status:totalRecv>=mergedTotal&&mergedTotal>0?'lunas':'belum',merged_from:rest.map(d=>d.no),merged_at:new Date().toISOString()};
  const restIds=new Set(rest.map(d=>d.id));
  const newInvds=invds.filter(d=>!restIds.has(d.id)).map(d=>d.id===base.id?updatedBase:d);
  const mergedNos=selected.map(d=>d.no).join(', ');
  addLog('merge_invd','Merge invoice dapur','invd',base.id,base.no,mergedNos+' → '+base.no);
  setInvD(newInvds);
  closeModal('modal-merge-invd');
  showToast(`${selected.length} invoice berhasil di-merge → ${base.no}`);
  segarkanHalamanAktif();
}

function delInvD(id){
  const _delInvD=getInvD().find(d=>d.id===id);
  if(_delInvD?.terima_status==='lunas'&&!confirm(`Invoice ${_delInvD.no} sudah LUNAS.\nMenghapus invoice lunas dapat menyebabkan inkonsistensi laporan.\n\nYakin tetap hapus?`))return;
  if(!confirm('Hapus invoice dapur?'))return;
  addLog('hapus_invd','Hapus invoice dapur','invd',id,_delInvD?.no||id,(_delInvD?.dapur||'')+(_delInvD?.total?' · '+fmtF(_delInvD.total):''));
  setInvD(getInvD().filter(d=>d.id!==id));renderInvD();showToast('Invoice dihapus');
}

