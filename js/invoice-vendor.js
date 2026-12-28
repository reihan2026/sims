// ===== INVOICE VENDOR =====
function openNewInvV(poId){openNewInvVForVendor(poId,'');}
function openNewInvVForVendor(poId,vendor,itemId,itemIdx){
  window._selInvPending=false; // diset ulang oleh selBuatInvoice() kalau dibuka dari mode pilih
  document.getElementById('invv-no').value=nextInvNo('v');
  document.getElementById('invv-tgl').value=today();document.getElementById('invv-vendor').value=vendor||'';
  document.getElementById('invv-jatuh').value='';document.getElementById('invv-cat').value='';document.getElementById('invv-file').value='';document.getElementById('invv-total').value='';
  const ongkirEl=document.getElementById('invv-ongkir');if(ongkirEl)ongkirEl.value='';
  // Always reset save button state when modal opens
  const saveBtn=document.getElementById('invv-save-btn');
  if(saveBtn){saveBtn.disabled=false;saveBtn.textContent='Simpan invoice';}
  document.getElementById('invv-item-boxes').innerHTML='';document.getElementById('invv-items-info').textContent='Pilih PO dan vendor dulu';
  const sb=document.getElementById('srch-invv-item');if(sb){sb.style.display='none';sb.value='';}
  const katF=document.getElementById('kat-invv-filter');if(katF){katF.style.display='none';katF.value='';}
  const pos=getPOs();document.getElementById('invv-po').innerHTML='<option value="">— Pilih PO —</option>'+pos.map(p=>`<option value="${p.id}" ${p.id===poId?'selected':''}>${p.no} — ${p.dapur}</option>`).join('');
  updateDL();if(poId){loadInvVItems();fokusItemInvoice('.invv-cb',itemId,itemIdx);calcInvVTotal();}openModal('modal-invv');
}

// ===== EDIT QTY/SATUAN INVOICE VENDOR =====
function toggleInvVEdit(idx, satPO){
  const panel=document.getElementById('invv-ep-'+idx);
  if(!panel)return;
  const isOpen=panel.classList.contains('open');
  panel.classList.toggle('open');
  if(isOpen){
    // Closing: if satuan unchanged, clear konv to avoid accidental conversion
    const cb=document.querySelector('.invv-cb[data-idx="'+idx+'"]');
    if(cb&&(cb.dataset.sat||'').toLowerCase()===(cb.dataset.satOrig||'').toLowerCase()){cb.dataset.konv='';}
  }
  // If opening: refresh the satuan label in konv field
  if(!isOpen){
    const esLbl=document.getElementById('invv-es-lbl-'+idx);
    const esEl=document.getElementById('invv-es-'+idx);
    if(esLbl&&esEl)esLbl.textContent=esEl.value||satPO;
    onInvVEditChange(idx,satPO);
  }
}

function onInvVEditChange(idx, satPO){
  const eqEl=document.getElementById('invv-eq-'+idx);
  const esEl=document.getElementById('invv-es-'+idx);
  const ekEl=document.getElementById('invv-ek-'+idx);
  const kiEl=document.getElementById('invv-ki-'+idx);
  const swEl=document.getElementById('invv-sw-'+idx);
  const displayEl=document.getElementById('invv-qty-display-'+idx);
  const esLblEl=document.getElementById('invv-es-lbl-'+idx);
  const cb=document.querySelector('.invv-cb[data-idx="'+idx+'"]');
  if(!eqEl||!esEl||!cb)return;

  const qtyInv=parseFloat(eqEl.value)||0;
  const satInv=esEl.value.trim()||satPO;
  const konv=parseFloat(ekEl?.value)||0;
  const qtyOrig=parseFloat(cb.dataset.qtyOrig)||qtyInv;

  // Update satuan label in konv field
  if(esLblEl)esLblEl.textContent=satInv;

  const satChanged=satInv.toLowerCase()!==satPO.toLowerCase();

  // Update cb data-qty and data-sat (used for subtotal calc)
  cb.dataset.qty=qtyInv;
  cb.dataset.sat=satInv;

  // Konversi info
  if(konv>0&&satChanged){
    const hv=parseFloat(document.querySelector('.invv-hv[data-idx="'+idx+'"]')?.value)||0;
    const hvPerPO=hv/konv;
    if(kiEl)kiEl.innerHTML='✓ Konversi: 1 '+satInv+' = '+konv+' '+satPO+' → harga per '+satPO+' PO = <strong>'+fmtF(hvPerPO)+'</strong>';
    cb.dataset.konv=konv;
    if(swEl)swEl.textContent='';
  } else if(satChanged){
    if(kiEl)kiEl.innerHTML='';
    cb.dataset.konv='';
    if(swEl)swEl.textContent='⚠ Satuan berbeda dari PO ('+satPO+'). Isi konversi agar margin akurat.';
  } else {
    if(kiEl)kiEl.innerHTML='';
    cb.dataset.konv='';
    if(swEl)swEl.textContent='';
  }

  // Update qty display label above the panel
  if(displayEl){
    if(satChanged||qtyInv!==qtyOrig){
      displayEl.innerHTML='PO: '+qtyOrig+' '+satPO+' → Invoice: <strong>'+qtyInv+' '+satInv+'</strong>'+(satChanged&&!konv?' <span style="color:var(--wt)">⚠</span>':satChanged&&konv?' <span style="color:var(--ac)">✓</span>':'');
    } else {
      displayEl.textContent=qtyOrig+' '+satPO;
    }
  }

  // Update subtotal
  const hv=parseFloat(document.querySelector('.invv-hv[data-idx="'+idx+'"]')?.value)||0;
  const sub=qtyInv*hv;
  const subEl=document.getElementById('invv-sub-'+idx);
  if(subEl)subEl.textContent=hv>0&&qtyInv>0?fmtF(sub):'—';
  calcInvVTotal();

  // Qty invoice < qty PO (satuan sama, bukan konversi) → tawarkan split otomatis
  // saat disimpan, supaya sisa yang belum ada invoice tidak diam-diam dianggap
  // "sudah tertagih penuh" (lihat splitSisa di saveInvV).
  const splitWrap=document.getElementById('invv-split-wrap-'+idx);
  const splitCb=document.getElementById('invv-split-'+idx);
  if(splitWrap&&splitCb&&!cb.dataset.sisaSudah){
    const sisa=qtyOrig-qtyInv;
    if(!satChanged&&qtyInv>0&&sisa>0){
      document.getElementById('invv-split-lbl-'+idx).textContent='Sisa '+sisa+' '+satPO+' belum ada invoice — split jadi baris baru di PO?';
      splitWrap.style.display='block';
    } else {
      splitWrap.style.display='none';
      splitCb.checked=false;
    }
  }
}

// ===== AUTO-SUGGEST HARGA VENDOR DARI HISTORI =====
function getHistoriHargaVendor(nama,vendor){
  // Returns most recent invoice price for this item+vendor combo
  const invs=getInvV();
  let best=null;
  invs.forEach(iv=>{
    if(vendor&&iv.vendor&&iv.vendor.toLowerCase()!==vendor.toLowerCase())return;
    (iv.items||[]).forEach(it=>{
      if((it.nama||'').toLowerCase()===nama.toLowerCase()&&it.harga_vendor>0){
        if(!best||iv.tgl>best.tgl){best={harga:it.harga_vendor,tgl:iv.tgl,no:iv.no,vendor:iv.vendor};}
      }
    });
  });
  return best;
}

function loadInvVItems(){
  const poId=document.getElementById('invv-po').value;const vendor=document.getElementById('invv-vendor').value.trim();
  const po=getPOs().find(p=>p.id===poId);
  const wrap=document.getElementById('invv-item-boxes');const info=document.getElementById('invv-items-info');
  if(!po){wrap.innerHTML='';info.style.display='block';info.textContent='Pilih PO dulu';return;}
  info.style.display='none';

  // Item yang sudah masuk invoice vendor mana pun tidak boleh ditawarkan lagi.
  // Sumber kebenarannya satu: buildLookup — dulu penutupan di sini punya logika
  // pencocokan sendiri, lalu menyimpang dari buildLookup dan meloloskan item yang
  // sebenarnya sudah diinvoice (risiko invoice ganda) begitu idx PO bergeser.
  const {itemInvV:coveredBy}=buildLookup(poId);
  const available=po.items.map((item,idx)=>({...item,_idx:idx})).filter(item=>!item.batal&&!item.stok&&!coveredBy[item._idx]); // stok: dipenuhi dari PO lain, bukan dibeli
  // Item yang sudah diinvoice tapi qty PO-nya kemudian dinaikkan (mis. 2kg →
  // 4kg) → tawarkan SISA-nya. Saat disimpan, baris PO di-split (lihat
  // sisa_sudah di saveInvV): baris asli = qty yang sudah diinvoice (tetap
  // tertaut ke invoice lama), baris baru = sisa → tertaut ke invoice ini.
  // Item invoice berkonversi satuan dilewati: qty-nya tidak bisa dibandingkan
  // langsung dengan qty PO.
  po.items.forEach((item,idx)=>{
    const iv=coveredBy[idx];if(item.batal||!iv)return;
    const its=(iv.items||[]).filter(i=>findPoItem(po,i)===item);
    if(!its.length||its.some(i=>i.konv||(i.satuan||'').toLowerCase()!==(item.satuan||'').toLowerCase()))return;
    const sudah=its.reduce((s,i)=>s+(parseFloat(i.qty)||0),0);
    const sisa=Math.round(((item.qty||0)-sudah)*1000)/1000;
    if(sudah>0&&sisa>0)available.push({...item,qty:sisa,_idx:idx,_sudah:sudah,_covNo:iv.no});
  });

  if(!available.length){
    wrap.innerHTML=`<div style="padding:10px 0;font-size:12px;color:var(--t3)">Semua item PO sudah masuk ke invoice vendor. Gunakan <strong>Edit qty/harga</strong> pada invoice yang sudah ada jika perlu mengubah qty atau harga.</div>`;
    calcInvVTotal();return;
  }

  const byHari={};available.forEach(i=>{const k=i.hari||'—';if(!byHari[k])byHari[k]=[];byHari[k].push(i);});
  let html='<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12px">';
  html+='<thead><tr style="background:var(--s2)"><th style="padding:6px 8px;width:30px;border-bottom:1px solid var(--bd)"><input type="checkbox" id="invv-all" onchange="document.querySelectorAll(\'.invv-cb\').forEach(c=>c.checked=this.checked);calcInvVTotal()"></th><th style="padding:6px 8px;text-align:left;border-bottom:1px solid var(--bd);font-size:10px;font-weight:600;color:var(--t3)">Nama item</th><th style="padding:6px 8px;border-bottom:1px solid var(--bd);font-size:10px;font-weight:600;color:var(--t3)">Qty (PO)</th><th style="padding:6px 8px;text-align:right;border-bottom:1px solid var(--bd);font-size:10px;font-weight:600;color:var(--t3)">Harga vendor (Rp/sat)</th><th style="padding:6px 8px;text-align:right;border-bottom:1px solid var(--bd);font-size:10px;font-weight:600;color:var(--t3)">Subtotal</th><th style="padding:6px 8px;width:28px;border-bottom:1px solid var(--bd)"></th></tr></thead><tbody>';

  Object.entries(byHari).forEach(([hari,items])=>{
    if(Object.keys(byHari).length>1)html+=`<tr><td colspan="5" style="padding:3px 8px;background:var(--bg);font-size:10px;font-weight:600;color:var(--t3);text-transform:uppercase">${hari}</td></tr>`;
    items.forEach(item=>{
      const hv=item.harga_vendor||0;
      const shouldCheck=false; // default unchecked — user harus pilih manual
      const useHarga=hv||item.harga_po||0;
      // History shown as reference only — does not affect default value
      const _histH=getHistoriHargaVendor(item.nama,vendor);
      const suggestBadge=_histH?`<div title="Pakai harga histori" style="font-size:9px;color:var(--t3);cursor:pointer;margin-top:2px" onclick="this.closest('tr').querySelector('.invv-hv').value=${_histH.harga};updateInvVHarga(this.closest('tr').querySelector('.invv-hv'),${item._idx})">Histori: ${fmtF(_histH.harga)} — ${_histH.vendor}</div>`:'';
      html+=`<tr id="invv-tr-${item._idx}" data-kat="${item.kat||''}">
        <td style="padding:7px 8px;text-align:center"><input type="checkbox" class="invv-cb" data-idx="${item._idx}" data-item-id="${item.id||''}" data-nama="${item.nama}" data-hari="${item.hari||''}" data-deadline="${item.deadline||''}" data-qty="${item.qty}" data-sat="${item.satuan}" data-hv="${useHarga}" data-hpo="${item.harga_po||0}" data-qty-orig="${item.qty}" data-sat-orig="${item.satuan}" data-konv="" ${item._sudah?`data-sisa-sudah="${item._sudah}"`:''} ${shouldCheck?'checked':''} onchange="calcInvVTotal()"></td>
        <td style="padding:7px 8px" colspan="2">
          <div style="font-weight:500">${item.nama}</div>
          ${item.spek?`<div style="font-size:10px;color:var(--t3)">${item.spek}</div>`:''}
          <div id="invv-qty-display-${item._idx}" style="font-size:11px;font-family:var(--mn);color:var(--t2);margin-top:2px">${item.qty} ${item.satuan}</div>
          ${item._sudah?`<div style="font-size:10px;color:var(--it);margin-top:2px">Sisa — ${item._sudah} ${item.satuan} sudah di ${item._covNo}</div>`:''}
          <div class="invv-edit-panel" id="invv-ep-${item._idx}">
            <div class="invv-edit-row">
              <div class="fg"><label>Qty invoice</label><input type="number" id="invv-eq-${item._idx}" value="${item.qty}" min="0" step="any" style="font-size:12px;padding:4px 6px;width:100%;font-family:var(--mn)" oninput="onInvVEditChange(${item._idx},'${item.satuan}')"></div>
              <div class="fg"><label>Satuan invoice</label><input type="text" id="invv-es-${item._idx}" value="${item.satuan}" style="font-size:12px;padding:4px 6px;width:100%" oninput="onInvVEditChange(${item._idx},'${item.satuan}')"></div>
              <div class="fg" style="min-width:140px"><label>1 <span id="invv-es-lbl-${item._idx}">${item.satuan}</span> invoice = <span style="color:var(--ac);font-weight:600">? ${item.satuan}</span> PO</label><input type="number" id="invv-ek-${item._idx}" placeholder="cth: 21.67" min="0" step="any" style="font-size:12px;padding:4px 6px;width:100%;font-family:var(--mn)" oninput="onInvVEditChange(${item._idx},'${item.satuan}')"></div>
            </div>
            <div id="invv-ki-${item._idx}" class="invv-konv-info"></div>
            <div id="invv-sw-${item._idx}" class="invv-sat-warn"></div>
            <div id="invv-split-wrap-${item._idx}" style="display:none;margin-top:5px;padding:6px 8px;background:var(--ibg);border:1px solid var(--ib);border-radius:var(--r)">
              <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:11px;color:var(--it)">
                <input type="checkbox" id="invv-split-${item._idx}">
                <span id="invv-split-lbl-${item._idx}"></span>
              </label>
            </div>
          </div>
        </td>
        <td style="padding:7px 8px;text-align:right"><input type="number" class="invv-hv" data-idx="${item._idx}" value="${useHarga||''}" placeholder="0" min="0" style="width:110px;text-align:right;font-family:var(--mn);font-size:12px;padding:3px 6px" oninput="updateInvVHarga(this,${item._idx})">${suggestBadge}</td>
        <td style="padding:7px 8px;text-align:right;font-family:var(--mn);white-space:nowrap" id="invv-sub-${item._idx}">${useHarga>0?fmtF((item.qty||0)*useHarga):'—'}</td>
        <td style="padding:7px 8px;text-align:center"><button title="Edit qty/satuan invoice" style="background:none;border:1px solid var(--bd);border-radius:4px;cursor:pointer;padding:3px 6px;font-size:12px;color:var(--t3);line-height:1;transition:all .15s" onmouseenter="this.style.background='var(--s2)'" onmouseleave="this.style.background='none'" onclick="toggleInvVEdit(${item._idx},'${item.satuan}')">✏</button></td>
      </tr>`;
    });
  });
  html+='</tbody></table></div><div id="invv-nota-sum" style="display:none;margin-top:10px;padding:8px 10px;background:var(--bg);border:1px solid var(--bd);border-radius:var(--r)"></div>';wrap.innerHTML=html;
  const srchBar=document.getElementById('srch-invv-item');
  if(srchBar){srchBar.style.display='';srchBar.value='';}
  const katFilter=document.getElementById('kat-invv-filter');
  if(katFilter){
    const kats=[...new Set(available.map(i=>i.kat).filter(Boolean))].sort();
    katFilter.innerHTML='<option value="">Semua kategori</option>'+kats.map(k=>`<option value="${k}">${k}</option>`).join('');
    katFilter.style.display=kats.length>1?'':'none';
    katFilter.value='';
  }
  calcInvVTotal();
}

function filterInvVItems(){
  const q=(document.getElementById('srch-invv-item')?.value||'').toLowerCase().trim();
  const kat=document.getElementById('kat-invv-filter')?.value||'';
  document.querySelectorAll('#invv-item-boxes tbody tr').forEach(tr=>{
    if(tr.children[0]?.colSpan>1){return;}
    const nama=tr.querySelector('td:nth-child(2)')?.textContent.toLowerCase()||'';
    const trKat=tr.dataset.kat||'';
    tr.style.display=(!q||nama.includes(q))&&(!kat||trKat===kat)?'':'none';
  });
  document.querySelectorAll('#invv-item-boxes tbody tr').forEach(tr=>{
    if(!(tr.children[0]?.colSpan>1))return;
    let next=tr.nextElementSibling;let anyVisible=false;
    while(next&&!(next.children[0]?.colSpan>1)){
      if(next.style.display!=='none')anyVisible=true;
      next=next.nextElementSibling;
    }
    tr.style.display=anyVisible||(!q&&!kat)?'':'none';
  });
}
function updateInvVHarga(input,idx){
  const hv=parseFloat(input.value)||0;const cb=document.querySelector(`.invv-cb[data-idx="${idx}"]`);
  const setRow=(c,h)=>{c.dataset.hv=h;const sub=(parseFloat(c.dataset.qty)||0)*h;const el=document.getElementById('invv-sub-'+c.dataset.idx);if(el)el.textContent=h>0?fmtF(sub):'—';};
  if(cb){
    const lama=cb.dataset.hv;setRow(cb,hv);
    // Item yang sama di hari lain (nama+satuan sama, tanpa konversi) ikut harga
    // baru — nota vendor biasanya satu harga untuk semua. Hanya baris yang
    // harganya masih sama dengan harga LAMA baris ini, supaya harga yang sengaja
    // dibedakan per hari tidak tertimpa.
    if(!cb.dataset.konv)document.querySelectorAll('.invv-cb').forEach(c=>{
      if(c===cb||c.dataset.konv||c.dataset.nama!==cb.dataset.nama||(c.dataset.sat||'').toLowerCase()!==(cb.dataset.sat||'').toLowerCase()||c.dataset.hv!==lama)return;
      const hEl=document.querySelector(`.invv-hv[data-idx="${c.dataset.idx}"]`);if(hEl)hEl.value=input.value;setRow(c,hv);
    });
  }
  calcInvVTotal();
}
function calcInvVTotal(){
  let total=0;document.querySelectorAll('.invv-cb:checked').forEach(cb=>{const hvEl=document.querySelector(`.invv-hv[data-idx="${cb.dataset.idx}"]`);const hv=hvEl?parseFloat(hvEl.value)||0:parseFloat(cb.dataset.hv)||0;total+=(parseFloat(cb.dataset.qty)||0)*hv;});
  const ongkir=parseFloat(document.getElementById('invv-ongkir')?.value)||0;
  document.getElementById('invv-total').value=Math.round(total+ongkir);
  // Ringkasan sesuai nota: baris PO harian digabung (lihat groupInvVItems)
  // supaya bisa langsung dicocokkan dengan nota vendor.
  const sumEl=document.getElementById('invv-nota-sum');
  if(sumEl){
    const sel=[...document.querySelectorAll('.invv-cb:checked')].map(cb=>{const hvEl=document.querySelector(`.invv-hv[data-idx="${cb.dataset.idx}"]`);return{nama:cb.dataset.nama,satuan:cb.dataset.sat,qty:parseFloat(cb.dataset.qty)||0,harga_vendor:hvEl?parseFloat(hvEl.value)||0:parseFloat(cb.dataset.hv)||0,konv:cb.dataset.konv||'',hari:cb.dataset.hari};});
    const g=groupInvVItems(sel);
    if(g.some(x=>x._n>1)){
      sumEl.innerHTML='<div style="font-size:10px;font-weight:600;color:var(--t3);text-transform:uppercase;margin-bottom:4px">Ringkasan sesuai nota</div>'+g.map(x=>`<div style="display:flex;justify-content:space-between;gap:8px;padding:3px 0;border-bottom:1px solid var(--bd);font-size:12px"><span>${x.nama} — <span style="font-family:var(--mn)">${x.qty} ${x.satuan} × ${fmtF(x.harga_vendor)}</span>${x._n>1?` <span style="font-size:10px;color:var(--t3)">(${invVGrpLbl(x)})</span>`:''}</span><span style="font-family:var(--mn);white-space:nowrap">${fmtF(x.qty*x.harga_vendor)}</span></div>`).join('');
      sumEl.style.display='block';
    }else{sumEl.style.display='none';sumEl.innerHTML='';}
  }
}
function saveInvV(){
  const saveBtn=document.getElementById('invv-save-btn');
  if(saveBtn&&saveBtn.disabled)return;
  const resetBtn=()=>{if(saveBtn){saveBtn.disabled=false;saveBtn.textContent='Simpan invoice';}};
  try{
  // Validate first BEFORE disabling button
  const no=document.getElementById('invv-no').value.trim();const tgl=document.getElementById('invv-tgl').value;const vendor=document.getElementById('invv-vendor').value.trim();const poId=document.getElementById('invv-po').value;
  if(!no||!vendor||!poId){showToast('Isi no. invoice, vendor, dan PO!',true);return;}
  if(!tgl){showToast('Isi tanggal invoice!',true);return;}
  const items=[];document.querySelectorAll('.invv-cb:checked').forEach(cb=>{
    const idx=parseInt(cb.dataset.idx);const hvEl=document.querySelector(`.invv-hv[data-idx="${idx}"]`);const hv=hvEl?parseFloat(hvEl.value)||0:parseFloat(cb.dataset.hv)||0;
    const qtyInv=parseFloat(cb.dataset.qty)||parseFloat(cb.dataset.qtyOrig)||0;
    const satOrig=cb.dataset.satOrig||'';
    const satInv=cb.dataset.sat||satOrig;
    const konv=parseFloat(cb.dataset.konv)||0;
    // satChanged only if BOTH values known and truly different
    const satChanged=satOrig&&satInv&&satOrig.toLowerCase()!==satInv.toLowerCase();
    // harga_vendor saved to PO: only apply konv when satuan genuinely changed AND konv>0
    const hvForPO=satChanged&&konv>0?hv/konv:hv;
    // poItemId — kode permanen item PO (lihat js/data.js backfill). Item lama
    // (dibuat sebelum backfill) tidak punya ini; findPoItem tetap jatuh ke
    // idx/nama+hari seperti sebelumnya untuk kasus itu.
    items.push({idx,poItemId:cb.dataset.itemId||null,nama:cb.dataset.nama,hari:cb.dataset.hari||'',deadline:cb.dataset.deadline||'',qty:qtyInv,satuan:satInv,satuan_po:satOrig||satInv,harga_vendor:hv,harga_vendor_po:hvForPO,konv:satChanged&&konv>0?konv:null,sat_changed:satChanged||false,sisa_sudah:parseFloat(cb.dataset.sisaSudah)||0});
  });
  if(!items.length){showToast('Pilih minimal 1 item!',true);return;}
  // All valid — now disable button
  if(saveBtn){saveBtn.disabled=true;saveBtn.textContent='Menyimpan...';}
  // 10 second failsafe
  const failsafe=setTimeout(()=>{resetBtn();},10000);
  try{
  const total=parseFloat(document.getElementById('invv-total').value)||0;
  const pos=getPOs();const po=pos.find(p=>p.id===poId);
  // Baris "sisa" (qty PO dinaikkan setelah diinvoice, lihat loadInvVItems):
  // split dulu baris PO-nya, lalu item invoice ini ditautkan ke baris baru.
  // Kalau kondisi sudah berubah (qty PO tidak lagi > yang sudah diinvoice),
  // item dibuang dari invoice — jangan sampai tertaut ke baris lama = dobel.
  let sisaGagal=0;
  if(po)for(let k=items.length-1;k>=0;k--){
    const i=items[k];const sudah=i.sisa_sudah;delete i.sisa_sudah;if(!sudah)continue;
    const asal=po.items[i.idx];
    if(!asal||asal.nama!==i.nama||!(asal.qty>sudah)){items.splice(k,1);sisaGagal++;continue;}
    const oldQty=asal.qty;const sisa=Math.round((oldQty-sudah)*1000)/1000;
    const itemBaru={...asal,qty:sisa,id:_newItemId(),retur:null,status_kirim:'belum',tgl_kirim:'',tgl_diterima:'',nota_key:asal.nota_key||null};
    delete itemBaru.auto_terima;
    asal.qty=sudah;po.items.push(itemBaru);
    i.idx=po.items.length-1;i.poItemId=itemBaru.id;
    if(!po.revisions)po.revisions=[];
    po.revisions.push({tgl:today(),changes:[
      {nama:asal.nama,qty_lama:oldQty,qty_baru:sudah,harga_lama:asal.harga_po,harga_baru:asal.harga_po,alasan:'Split otomatis — sisa qty ditagih di invoice baru'},
      {nama:asal.nama,qty_lama:0,qty_baru:sisa,harga_lama:asal.harga_po,harga_baru:asal.harga_po,alasan:'Split otomatis — sisa qty ditagih di invoice baru (baris baru)'}
    ]});
    addLog('split_item','Split item (sisa qty)','item',poId,po.no,asal.nama+': '+oldQty+' → '+sudah+' + '+sisa+' '+asal.satuan);
  }
  if(sisaGagal)showToast(sisaGagal+' item sisa dilewati — qty PO sudah berubah. Buka ulang form invoice.',true);
  if(!items.length){resetBtn();return;}
  if(po){items.forEach(i=>{
    // Find correct PO item by idx+nama (or fallback to nama-only if idx stale)
    let poItem=null;const idxMatch=typeof i.idx==='number'&&po.items[i.idx]&&po.items[i.idx].nama===i.nama;
    if(idxMatch)poItem=po.items[i.idx];
    else poItem=po.items.find(pi=>pi.nama===i.nama)||null;
    if(poItem&&i.harga_vendor>0){poItem.harga_vendor=(i.harga_vendor_po!=null?i.harga_vendor_po:i.harga_vendor);if(vendor)poItem.vendor=vendor;if(i.konv)poItem.satuan_konv={inv:i.satuan,po:i.satuan_po,konv:i.konv};}
    // Split otomatis: qty invoice < qty PO dan user centang tawaran split (lihat
    // onInvVEditChange). Hanya jalan lewat idx+nama exact match — jangan pernah
    // lewat fallback nama-only, supaya tidak salah split item bernama kembar
    // (mis. "Minyak Goreng" dua satuan berbeda dalam satu PO). Baris baru selalu
    // di-push ke akhir array (pola sama seperti Split Item manual di po.js) jadi
    // idx item lain di PO ini tidak pernah bergeser, walau ada beberapa item
    // di-split sekaligus dalam satu invoice ini.
    if(idxMatch&&poItem&&document.getElementById('invv-split-'+i.idx)?.checked){
      const oldQty=poItem.qty;
      if(i.qty>0&&i.qty<oldQty){
        const sisa=oldQty-i.qty;
        const itemBaru={...poItem,qty:sisa,id:_newItemId(),retur:null,nota_key:poItem.nota_key||null};
        poItem.qty=i.qty;
        po.items.push(itemBaru);
        if(!po.revisions)po.revisions=[];
        po.revisions.push({tgl:today(),changes:[
          {nama:poItem.nama,qty_lama:oldQty,qty_baru:i.qty,harga_lama:poItem.harga_po,harga_baru:poItem.harga_po,alasan:'Split otomatis saat buat invoice vendor'},
          {nama:poItem.nama,qty_lama:0,qty_baru:sisa,harga_lama:poItem.harga_po,harga_baru:poItem.harga_po,alasan:'Split otomatis saat buat invoice vendor — baris baru'}
        ]});
        addLog('split_item','Split item (otomatis dari invoice)','item',poId,po?.no,poItem.nama+': '+oldQty+' → '+i.qty+' + '+sisa+' '+poItem.satuan);
      }
    }
  });}
  const ongkir=parseFloat(document.getElementById('invv-ongkir')?.value)||0;
  const inv={id:uid(),no,tgl,vendor,po_id:poId,items,total,ongkir:ongkir||0,jatuh:document.getElementById('invv-jatuh').value,catatan:document.getElementById('invv-cat').value,bayar_status:'belum',payments:[],returs:[],cashbacks:[],edits:[],created_by:getUserProfile().nama||(_currentUser?.email||''),created:new Date().toISOString()};
  autoMaster('',vendor?[vendor]:[]);
  const done=()=>{
    clearTimeout(failsafe);
    const invs=getInvV();
    // Re-check number at save time — auto-fix if another concurrent save already used this number
    if(invs.some(iv=>iv.no===inv.no)){
      const maxN=invs.reduce((mx,iv)=>{const m=(iv.no||'').match(/INV-V-(\d+)/);return m?Math.max(mx,parseInt(m[1])):mx;},_cache.ctr_invv||0);
      _cache.ctr_invv=maxN+1;
      inv.no='INV-V-'+String(_cache.ctr_invv).padStart(3,'0');
    }
    invs.push(inv);
    // Single batch write: PO + invV + counter in one Firebase round trip
    setBatch({po:getPOs(),invv:invs,ctr_invv:_cache.ctr_invv});
    if(poId)invalidatePO(poId);
    closeModal('modal-invv');
    resetBtn();
    selAfterInvoiceSaved(); // dibuka dari mode pilih Detail PO
    showToast('Invoice vendor disimpan!');
    addLog('buat_invv','Buat invoice vendor','invv',inv.id,inv.no,inv.vendor+' · '+fmtF(inv.total));
    try{
      segarkanHalamanAktif();
    }catch(e){console.error('render after saveInvV:',e);}
  };
  const file=document.getElementById('invv-file').files[0];
  if(file){
    const nk='invv_'+inv.id;const r=new FileReader();
    r.onload=async e=>{try{const data=await compressImageForStore(e.target.result);await saveFile(nk,data);inv.file_key=nk;}catch(e2){console.error('file save error:',e2);showToast('Invoice tersimpan, tapi lampiran gagal: '+e2.message,true);}done();};
    r.onerror=()=>{console.error('FileReader error');done();};
    r.readAsDataURL(file);
  }else done();
  }catch(e){
    console.error('saveInvV error:',e);
    clearTimeout(failsafe);
    resetBtn();
    showToast('Gagal: '+e.message,true);
  }
  }catch(e){
    console.error('saveInvV outer error:',e);
    resetBtn();
  }
}

function gantiFileInvV(invId){
  if(!confirm('Ganti file lampiran? File lama akan ditimpa.'))return;
  const input=document.createElement('input');
  input.type='file';input.accept='image/*,.pdf';
  input.onchange=e=>{
    const file=e.target.files[0];if(!file)return;
    showToast('Mengunggah file baru...');
    const r=new FileReader();
    r.onload=async ev=>{
      try{
        const nk='invv_'+invId;
        const data=await compressImageForStore(ev.target.result);
        await saveFile(nk,data);
        const invs=getInvV();const iv=invs.find(v=>v.id===invId);
        if(iv){iv.file_key=nk;setInvV(invs);}
        addLog('ganti_file','Ganti file invoice','invv',invId,'','');
        showToast('File berhasil diganti!');
        segarkanHalamanAktif();
      }catch(err){showToast('Gagal upload: '+err.message,true);}
    };
    r.onerror=()=>showToast('Gagal baca file',true);
    r.readAsDataURL(file);
  };
  input.click();
}

// ===== EDIT INVOICE DAPUR =====
function openEditInvD(invId){
  const inv=getInvD().find(d=>d.id===invId);if(!inv)return;
  document.getElementById('edit-invd-no').textContent=inv.no;
  document.getElementById('einvd-id').value=invId;
  document.getElementById('einvd-no').value=inv.no||'';
  document.getElementById('einvd-tgl').value=inv.tgl||'';
  document.getElementById('einvd-jatuh').value=inv.jatuh||'';
  document.getElementById('einvd-cat').value=inv.catatan||'';
  const vsEl=document.getElementById('einvd-vs');
  vsEl.innerHTML='<option value="">— Tidak ada —</option>'+getVendorSaya().map(v=>`<option value="${v.id}" ${v.id===inv.vendor_saya_id?'selected':''}>${v.nama}</option>`).join('');
  openModal('modal-edit-invd');
}
function saveEditInvD(){
  const invId=document.getElementById('einvd-id').value;
  const no=document.getElementById('einvd-no').value.trim();
  if(!no){showToast('No. invoice tidak boleh kosong!',true);return;}
  const invs=getInvD();const inv=invs.find(d=>d.id===invId);if(!inv)return;
  inv.no=no;
  inv.tgl=document.getElementById('einvd-tgl').value||inv.tgl;
  inv.jatuh=document.getElementById('einvd-jatuh').value||'';
  inv.catatan=document.getElementById('einvd-cat').value||'';
  inv.vendor_saya_id=document.getElementById('einvd-vs').value||'';
  setInvD(invs);
  addLog('edit_invd','Edit invoice dapur','invd',invId,no,'');
  closeModal('modal-edit-invd');showToast('Invoice dapur diperbarui!');
  segarkanHalamanAktif();
}

// ===== REVISI INVOICE VENDOR =====
function openEditInvV(invId){
  const inv=getInvV().find(v=>v.id===invId);if(!inv)return;
  if(inv.bayar_status==='lunas'&&!confirm(`Invoice ${inv.no} sudah LUNAS.\nRevisi qty/harga dapat menyebabkan inkonsistensi laporan.\n\nYakin tetap revisi?`))return;
  document.getElementById('edit-invv-no').textContent=inv.no;
  document.getElementById('einvv-id').value=invId;
  document.getElementById('einvv-jatuh').value=inv.jatuh||'';
  document.getElementById('einvv-cat-rev').value='';
  const _ePO=getPOs().find(p=>p.id===inv.po_id);
  document.getElementById('einvv-items-body').innerHTML=(inv.items||[]).map((item,i)=>{
    let poQty=null;
    if(_ePO){const pi=findPoItem(_ePO,item);if(pi!=null)poQty=pi.qty;}
    const qtyMismatch=poQty!=null&&poQty!==item.qty;
    const poRef=poQty!=null?`<div style="font-size:10px;margin-top:2px;color:${qtyMismatch?'var(--wt)':'var(--t3)'}">PO: ${poQty} ${item.satuan_po||item.satuan||''}${qtyMismatch?' ⚠':''}</div>`:'';
    // Konversi bisa diisi/diperbaiki di sini. Dulu kolom ini cuma ada di form
    // invoice baru, jadi konversi yang telanjur kosong tidak bisa dibetulkan sama
    // sekali — harga per satuan invoice terlanjur tercatat sebagai harga per
    // satuan PO dan laporan per item ikut salah tanpa jalan perbaikan.
    const satPO=item.satuan_po||item.satuan||'';
    const satBeda=(item.satuan||'').toLowerCase()!==satPO.toLowerCase();
    // Saran konversi dari rasio qty PO : qty invoice — mis. 16 kg PO vs 8 pcs = 2
    const konvSaran=(poQty>0&&item.qty>0)?Math.round((poQty/item.qty)*10000)/10000:'';
    return `<tr>
    <td style="font-weight:500">${item.nama}</td>
    <td><input type="text" id="einvv-sat-${i}" data-sat-po="${satPO}" value="${item.satuan||''}" oninput="onEditSatChange(${i})" style="width:70px;font-size:12px;padding:4px 6px">
      <div id="einvv-konv-wrap-${i}" style="display:${satBeda?'block':'none'};margin-top:4px">
        <label style="font-size:9px;color:var(--t3);display:block;line-height:1.3">1 <span id="einvv-konv-lbl-${i}">${item.satuan||''}</span> = ? ${satPO} PO</label>
        <input type="number" id="einvv-konv-${i}" value="${item.konv||''}" placeholder="${konvSaran?'saran '+konvSaran:'cth: 2'}" min="0" step="any" style="width:70px;font-size:12px;padding:3px 6px;font-family:var(--mn)">
        ${konvSaran&&!item.konv?`<div onclick="document.getElementById('einvv-konv-${i}').value=${konvSaran}" style="font-size:9px;color:var(--ac);cursor:pointer;margin-top:2px;text-decoration:underline;text-underline-offset:2px">Pakai saran ${konvSaran}</div>`:''}
      </div></td>
    <td><input type="number" id="einvv-qty-${i}" value="${item.qty||0}" min="0" step="any" style="width:75px;font-size:12px;font-family:var(--mn);text-align:right" oninput="calcEditInvVTotal()">${poRef}</td>
    <td class="num">${fmtF(item.harga_vendor||0)}</td>
    <td><input type="number" id="einvv-hv-${i}" value="${item.harga_vendor||''}" min="0" style="width:110px;font-size:12px;font-family:var(--mn)" oninput="calcEditInvVTotal()"></td>
    <td class="num" id="einvv-sub-${i}">${fmtF((item.qty||0)*(item.harga_vendor||0))}</td>
  </tr>`;}).join('');
  calcEditInvVTotal();
  openModal('modal-edit-invv');
}
// Kolom konversi hanya relevan kalau satuan invoice beda dari satuan PO —
// ikut berubah saat satuannya diketik ulang, bukan cuma saat modal dibuka.
function onEditSatChange(i){
  const el=document.getElementById('einvv-sat-'+i);if(!el)return;
  const satPO=el.dataset.satPo||'';
  const beda=el.value.trim().toLowerCase()!==satPO.toLowerCase();
  const wrap=document.getElementById('einvv-konv-wrap-'+i);
  if(wrap)wrap.style.display=beda?'block':'none';
  const lbl=document.getElementById('einvv-konv-lbl-'+i);
  if(lbl)lbl.textContent=el.value.trim()||satPO;
}
function calcEditInvVTotal(){
  const inv=getInvV().find(v=>v.id===document.getElementById('einvv-id').value);if(!inv)return;
  let total=0;(inv.items||[]).forEach((item,i)=>{const hv=parseFloat(document.getElementById('einvv-hv-'+i)?.value)||0;const qty=parseFloat(document.getElementById('einvv-qty-'+i)?.value)||0;const sub=qty*hv;total+=sub;const el=document.getElementById('einvv-sub-'+i);if(el)el.textContent=fmtF(sub);});
  document.getElementById('einvv-total-new').textContent=fmtF(total);
}
function saveEditInvV(){
  const invId=document.getElementById('einvv-id').value;const catRev=document.getElementById('einvv-cat-rev').value.trim();
  const invs=getInvV();const inv=invs.find(v=>v.id===invId);if(!inv)return;
  // Satuan invoice beda dari satuan PO tapi konversinya kosong adalah kombinasi
  // yang diam-diam merusak laporan: harga per satuan invoice tersimpan sebagai
  // harga per satuan PO, lalu dikalikan qty PO. Jangan sampai lolos tanpa sadar.
  const tanpaKonv=(inv.items||[]).map((item,i)=>{
    const satBaru=(document.getElementById('einvv-sat-'+i)?.value.trim())||item.satuan||'';
    const satPO=item.satuan_po||item.satuan||'';
    const konvVal=parseFloat(document.getElementById('einvv-konv-'+i)?.value)||0;
    return(satBaru.toLowerCase()!==satPO.toLowerCase()&&!(konvVal>0))?`· ${item.nama} — invoice "${satBaru}" vs PO "${satPO}"`:null;
  }).filter(Boolean);
  if(tanpaKonv.length&&!confirm('Satuan invoice beda dari satuan PO, tapi konversinya belum diisi:\n\n'+tanpaKonv.join('\n')+'\n\nTanpa konversi, harga per satuan invoice akan dianggap harga per satuan PO — margin dan tabel selisih di laporan jadi salah.\n\nTetap simpan?'))return;
  const oldTotal=inv.total;let newTotal=0;
  const pos=getPOs();const po=pos.find(p=>p.id===inv.po_id);
  (inv.items||[]).forEach((item,i)=>{
    const hv=parseFloat(document.getElementById('einvv-hv-'+i)?.value)||item.harga_vendor||0;
    const qtyInput=document.getElementById('einvv-qty-'+i);
    const qty=qtyInput?parseFloat(qtyInput.value)||0:item.qty||0;
    // Satuan — perlu diproses sebelum harga_vendor_po karena bisa membatalkan konversi
    const satInput=document.getElementById('einvv-sat-'+i);
    const satBaru=(satInput?satInput.value.trim():'')||item.satuan||'';
    const satLama=item.satuan||'';
    const satPO=item.satuan_po||satLama;
    const sejajarSebelumnya=satLama.toLowerCase()===satPO.toLowerCase();
    item.satuan=satBaru;
    if(satBaru.toLowerCase()===satPO.toLowerCase()){
      // Satuan invoice kembali sama dengan PO — konversi tidak berlaku lagi
      if(item.konv){delete item.konv;delete item.sat_changed;
        const pi=po&&po.items[item.idx];if(pi&&pi.satuan_konv)delete pi.satuan_konv;}
      item.satuan_po=satPO;
    } else if(sejajarSebelumnya){
      // Satuan invoice & PO tadinya sejajar → ini koreksi data, bukan konversi
      item.satuan_po=satBaru;
    }
    // Konversi dari form — dipakai di bawah untuk menurunkan harga per satuan PO
    const konvVal=parseFloat(document.getElementById('einvv-konv-'+i)?.value)||0;
    if(item.satuan.toLowerCase()!==(item.satuan_po||'').toLowerCase()&&konvVal>0){
      item.konv=konvVal;item.sat_changed=true;
      const pi=po&&findPoItem(po,item);
      if(pi)pi.satuan_konv={inv:item.satuan,po:item.satuan_po,konv:konvVal};
    }
    item.harga_vendor=hv;
    item.harga_vendor_po=item.konv?hv/item.konv:hv;
    item.qty=qty;
    newTotal+=qty*hv;
  });
  inv.total=newTotal;inv.jatuh=document.getElementById('einvv-jatuh').value;
  // Total berubah → status bayar lama bisa tidak valid lagi. Tanpa hitung ulang,
  // invoice yang tagihannya naik tetap berlabel "Lunas", tombol Rekam bayar
  // tidak muncul, dan kekurangannya hilang dari utang vendor.
  const _netBaru=invVNet_compute(inv);
  const _statusLama=inv.bayar_status;
  inv.bayar_status=(_netBaru.netTotal>0&&_netBaru.paid>=_netBaru.netTotal)?'lunas':'belum';
  if(!inv.edits)inv.edits=[];
  inv.edits.push({tgl:today(),total_lama:oldTotal,total_baru:newTotal,catatan:catRev||'Revisi harga vendor'});
  // Sync harga_vendor_po back ke PO items (consistent with saveInvV).
  // Lewat findPoItem, bukan po.items[i.idx] langsung — idx bisa basi kalau ada
  // item PO yang dihapus, dan menulis harga ke baris yang salah jauh lebih buruk
  // daripada tidak menulis sama sekali.
  if(po)(inv.items||[]).forEach(i=>{const pi=findPoItem(po,i);if(pi)pi.harga_vendor=(i.harga_vendor_po!=null?i.harga_vendor_po:i.harga_vendor);});
  const invds=getInvD();const ptInvD=invds.find(d=>d.type==='passthrough'&&d.pt_inv_id===invId);
  if(ptInvD)ptInvD.total=newTotal;
  addLog('edit_invv','Revisi invoice vendor','invv',inv.id,inv.no,
    oldTotal!==newTotal?fmtF(oldTotal)+' → '+fmtF(newTotal):'');
  setBatch({po:pos,invv:invs,...(ptInvD?{invd:invds}:{})});closeModal('modal-edit-invv');
  // Status turun dari lunas → beri tahu kekurangannya, jangan cuma "direvisi!"
  if(_statusLama==='lunas'&&inv.bayar_status!=='lunas')
    showToast('Invoice direvisi. Tagihan naik '+fmtF(_netBaru.sisa)+' dari yang sudah dibayar — statusnya kembali BELUM LUNAS, rekam sisa pembayarannya.',true);
  else showToast('Invoice vendor direvisi!');
  segarkanHalamanAktif();
}

// ===== BAYAR INVOICE VENDOR =====
// Pembayaran ditulis lewat transaksi (_tulisServer di js/data.js), bukan lewat
// _cache + saveData. Tiap percobaan punya ID operasi yang sekaligus menjadi
// payments[].id dan log[].id: mengulang operasi yang sebenarnya sudah masuk
// (koneksi putus sebelum jawaban datang) dikenali dan tidak dicatat dua kali.
const _opId=()=>'OP'+Date.now().toString(36)+Math.random().toString(36).slice(2,10)+Math.random().toString(36).slice(2,6);

// Percobaan yang belum terkonfirmasi disimpan di browser, supaya menutup form
// atau memuat ulang halaman tidak menghasilkan ID baru untuk pembayaran yang sama.
const _BAYAR_TUNDA='sims_bayar_tunda';
function _bacaBayarTunda(){try{return JSON.parse(localStorage.getItem(_BAYAR_TUNDA)||'{}')||{};}catch(e){return{};}}
function _setBayarTunda(invId,p){
  const m=_bacaBayarTunda();if(p)m[invId]=p;else delete m[invId];
  try{localStorage.setItem(_BAYAR_TUNDA,JSON.stringify(m));}catch(e){console.warn('[SIMS] simpan percobaan bayar:',e);}
}

// Status simpan di dalam form. jenis: '' (sembunyikan) | proses | gagal | info
function _statusForm(id,pesan,jenis){
  const el=document.getElementById(id);if(!el)return;
  const w={proses:['--wbg','--wt'],gagal:['--dbg','--dt'],info:['--ibg','--it']}[jenis];
  el.style.display=pesan?'block':'none';el.textContent=pesan||'';
  if(w){el.style.background='var('+w[0]+')';el.style.color='var('+w[1]+')';}
}
function _tombolSimpan(id,sibuk,label){const b=document.getElementById(id);if(b){b.disabled=sibuk;b.textContent=sibuk?'Menyimpan...':label;}}
function _pesanGagal(e){
  return e.tolak?'Tidak disimpan: '+e.message
    :'Belum terkonfirmasi ('+e.message+'). Isian tetap ada — tekan tombol simpan lagi untuk memastikan; tidak akan tercatat dua kali.';
}
function _kunciBayar(iv){return(iv.payments||[]).map(p=>p.id||p.tgl+'|'+p.jumlah).sort().join(',');}
function _setelahBayar(){
  _rc.invalidate();_cekPindahLog();_statusTersimpan();
  if(typeof kopraCekMenungguNanti==='function')kopraCekMenungguNanti();
}

// ----- Mutasi draf (dipanggil di dalam transaksi, boleh dijalankan ulang) -----
function _terapkanBayar(d,p){
  const inv=(d.invv||[]).find(v=>v.id===p.invId);
  const ada=inv&&(inv.payments||[]).find(x=>x.id===p.op);
  if(ada)return{sudah:true,no:inv.no,jumlah:ada.jumlah};
  if(!inv)throw _tolak('invoice ini sudah dihapus atau diarsipkan pengguna lain.');
  if((d.invd||[]).some(x=>x.type==='passthrough'&&x.pt_inv_id===inv.id))throw _tolak('invoice ini sudah pass-through (dibayar dapur).');
  if(!(d.rek||[]).some(r=>r.id===p.rekId))throw _tolak('rekening yang dipilih sudah tidak ada.');
  const n=invVNet_compute(inv);
  // Bayar lebih dari sisa ditahan kalau tagihannya berubah sejak form DIBUKA.
  // Setelah ditolak patokannya tetap, jadi menekan simpan lagi tanpa mengubah
  // nominal ditolak lagi — bukan tercatat sebagai pembayaran kedua.
  if((n.paid!==p.lihatPaid||n.netTotal!==p.lihatNet)&&p.jumlah>n.sisa)
    throw _tolak('tagihan '+inv.no+' berubah oleh pengguna lain, sisa sekarang '+fmtF(n.sisa)+'. Periksa jumlahnya.');
  if(!inv.payments)inv.payments=[];
  inv.payments.push({id:p.op,jumlah:p.jumlah,tgl:p.tgl,rek_id:p.rekId,catatan:p.catatan});
  if(n.paid+p.jumlah>=n.netTotal)inv.bayar_status='lunas';
  if(p.cb>0){if(!inv.cashbacks)inv.cashbacks=[];inv.cashbacks.push({id:p.op+'_cb',jumlah:p.cb,tgl:p.cbTgl,rek_id:p.rekId,catatan:'Cashback saat bayar'});}
  _logDraf(d,p.op,'bayar_invv','Bayar vendor','invv',inv.id,inv.no,fmtF(p.jumlah)+' ke '+inv.vendor);
  return{no:inv.no,jumlah:p.jumlah};
}
// p.sisa = {invId: sisa yang dilihat pengguna}. Semua tercatat atau tidak sama sekali.
function _terapkanBulkBayar(d,p){
  const pid=id=>p.op+'_'+id;
  const lama=[];
  (d.invv||[]).forEach(v=>(v.payments||[]).forEach(x=>{if(x.id===pid(v.id))lama.push(x);}));
  if(lama.length||(d.log||[]).some(l=>l.id===p.op))return{sudah:true,n:lama.length,sum:lama.reduce((s,x)=>s+x.jumlah,0)};
  if(!(d.rek||[]).some(r=>r.id===p.rekId))throw _tolak('rekening yang dipilih sudah tidak ada.');
  const pt=new Set((d.invd||[]).filter(x=>x.type==='passthrough').map(x=>x.pt_inv_id));
  const pasang=Object.keys(p.sisa).map(id=>({id,inv:(d.invv||[]).find(v=>v.id===id)}));
  const beda=pasang.filter(({id,inv})=>!inv||inv.bayar_status==='lunas'||pt.has(id)||invVNet_compute(inv).sisa!==p.sisa[id]);
  if(beda.length)throw _tolak((beda.map(x=>x.inv&&x.inv.no).filter(Boolean).join(', ')||beda.length+' invoice')+' berubah oleh pengguna lain. Daftar sudah diperbarui — periksa lalu simpan lagi.');
  let n=0,sum=0;
  pasang.forEach(({id,inv})=>{
    const sisa=p.sisa[id];inv.bayar_status='lunas';if(sisa<=0)return;
    if(!inv.payments)inv.payments=[];
    inv.payments.push({id:pid(id),jumlah:sisa,tgl:p.tgl,rek_id:p.rekId,catatan:'Bulk rekam bayar'});
    n++;sum+=sisa;
  });
  _logDraf(d,p.op,'bayar_invv','Bulk bayar vendor','invv','','',n+' invoice · '+fmtF(sum));
  return{n,sum};
}

// {invId,op,lihatPaid,lihatNet,sibuk} milik form yang terbuka. lihatPaid/lihatNet
// = keadaan saat form dibuka; jangan disegarkan selama form terbuka (lihat _terapkanBayar).
let _bayarAktif=null;
function _isiInfoBayar(inv){
  const n=invVNet(inv);
  document.getElementById('bayar-invv-info').innerHTML=`<strong>${inv.no}</strong> — ${inv.vendor}<br>Total: <span class="num">${fmtF(inv.total)}</span>${n.retur>0?` · Net: ${fmtF(n.netTotal)}`:''} · Sisa: <span class="num r">${fmtF(n.sisa)}</span>`;
}
function openBayarInvV(invId){
  const inv=getInvV().find(v=>v.id===invId);if(!inv)return;
  const n=invVNet(inv);const vObj=getVendorObj(inv.vendor);
  let tunda=_bacaBayarTunda()[invId]||null;
  if(tunda&&(inv.payments||[]).some(p=>p.id===tunda.op)){_setBayarTunda(invId,null);tunda=null;}
  _bayarAktif={invId,op:tunda?tunda.op:_opId(),lihatPaid:n.paid,lihatNet:n.netTotal,sibuk:false};
  document.getElementById('bayar-invv-id').value=invId;document.getElementById('bayar-invv-jml').value=Math.max(0,n.sisa);document.getElementById('bayar-invv-tgl').value=today();document.getElementById('bayar-invv-cat').value='';
  _isiInfoBayar(inv);
  _statusForm('bayar-invv-status','','');_tombolSimpan('bayar-invv-save',false,'Rekam pembayaran');
  populateRek('bayar-invv-rek','bayar-invv-rek-empty');
  // Show cashback section if: vendor marked as cashback in master, OR vendor has cashback history in any invoice
  const hasCBHistory=getInvV().some(iv=>iv.vendor===inv.vendor&&(iv.cashbacks||[]).length>0);
  const showCB=!!(vObj?.cashback||hasCBHistory);
  document.getElementById('cb-wrap').style.display=showCB?'block':'none';
  document.getElementById('bayar-cb-jml').value='';document.getElementById('bayar-cb-tgl').value=today();
  // Konversi pass-through hanya relevan selama invoice belum jadi pass-through
  const kb=document.getElementById('bayar-konv-pt');
  if(kb)kb.style.display=isPassthrough(invId)?'none':'';
  if(tunda){
    document.getElementById('bayar-invv-jml').value=tunda.jumlah;document.getElementById('bayar-invv-tgl').value=tunda.tgl;
    document.getElementById('bayar-invv-rek').value=tunda.rekId;document.getElementById('bayar-invv-cat').value=tunda.catatan||'';
    if(tunda.cb>0){document.getElementById('bayar-cb-jml').value=tunda.cb;document.getElementById('bayar-cb-tgl').value=tunda.cbTgl;}
    _bayarAktif.lihatPaid=tunda.lihatPaid;_bayarAktif.lihatNet=tunda.lihatNet;
    _statusForm('bayar-invv-status','Percobaan sebelumnya belum terkonfirmasi. Isiannya dipulihkan — tekan Rekam pembayaran untuk memastikan; tidak akan tercatat dua kali.','info');
  }
  openModal('modal-bayar-invv');
}

// Dari modal rekam bayar: ternyata dapur yang membayar langsung ke vendor,
// jadi invoice ini pass-through — bukan pembayaran dari rekening kita.
// openKonversiPT sendiri yang memverifikasi & memperingatkan soal pembayaran
// manual yang akan dihapus.
function konversiPTdariBayar(){
  const id=document.getElementById('bayar-invv-id')?.value;
  if(!id)return;
  closeModal('modal-bayar-invv');
  openKonversiPT(id);
}
async function saveBayarInvV(){
  const akt=_bayarAktif;if(!akt||akt.sibuk)return;
  const jml=parseFloat(document.getElementById('bayar-invv-jml').value)||0;
  if(jml<=0){showToast('Jumlah bayar harus lebih dari 0!',true);return;}
  const rekId=document.getElementById('bayar-invv-rek').value;if(!rekId){showToast('Pilih rekening!',true);return;}
  const tgl=document.getElementById('bayar-invv-tgl').value;if(!tgl){showToast('Isi tanggal bayar!',true);return;}
  const p={op:akt.op,invId:akt.invId,jumlah:jml,tgl,rekId,catatan:document.getElementById('bayar-invv-cat').value,
    cb:parseFloat(document.getElementById('bayar-cb-jml').value)||0,cbTgl:document.getElementById('bayar-cb-tgl').value,
    lihatPaid:akt.lihatPaid,lihatNet:akt.lihatNet};
  akt.sibuk=true;_setBayarTunda(p.invId,p);
  _tombolSimpan('bayar-invv-save',true);_statusForm('bayar-invv-status','Menyimpan pembayaran ke server...','proses');
  try{
    const h=await _batasWaktu(_tulisServer(['invv','invd','rek','log'],d=>_terapkanBayar(d,p)));
    _setBayarTunda(p.invId,null);_setelahBayar();
    // Form bisa sudah ditutup & dibuka untuk invoice lain selama menunggu
    if(_bayarAktif===akt){closeModal('modal-bayar-invv');_bayarAktif=null;}
    showToast(h.sudah?'Pembayaran '+h.no+' '+fmtF(h.jumlah)+' ternyata sudah tersimpan — tidak dicatat ulang.':'Pembayaran tersimpan!');
    if(_currentPage==='inv-vendor')renderInvV();else segarkanHalamanAktif();
  }catch(e){
    console.error('[SIMS] bayar vendor:',e);
    if(e.tolak)_setBayarTunda(p.invId,null);
    akt.sibuk=false;
    if(_bayarAktif!==akt){showToast(_pesanGagal(e),true);return;}
    _tombolSimpan('bayar-invv-save',false,e.tolak?'Rekam pembayaran':'Coba simpan lagi');
    _statusForm('bayar-invv-status',_pesanGagal(e),'gagal');
    const inv=getInvV().find(v=>v.id===akt.invId);
    if(e.tolak&&inv)_isiInfoBayar(inv);
  }
}

function uploadInvVFile(invId){
  const input=document.createElement('input');
  input.type='file';input.accept='image/*,.pdf';
  input.onchange=e=>{
    const file=e.target.files[0];if(!file)return;
    showToast('Mengunggah file...');
    const r=new FileReader();
    r.onload=async ev=>{
      try{
        const nk='invv_'+invId;
        const data=await compressImageForStore(ev.target.result);
        await saveFile(nk,data);
        const invs=getInvV();const iv=invs.find(v=>v.id===invId);
        if(iv){iv.file_key=nk;setInvV(invs);}
        showToast('File berhasil diupload!');
        segarkanHalamanAktif();
      }catch(err){showToast('Gagal upload: '+err.message,true);}
    };
    r.onerror=()=>showToast('Gagal baca file',true);
    r.readAsDataURL(file);
  };
  input.click();
}

function openOngkir(invId){
  const inv=getInvV().find(v=>v.id===invId);if(!inv)return;
  const cur=inv.ongkir||0;
  const val=prompt(`Ongkos kirim untuk ${inv.no} — ${inv.vendor}\nSaat ini: ${cur?fmtF(cur):'belum ada'}\n\nMasukkan nominal ongkir (Rp):`,cur||'');
  if(val===null)return;
  const ongkir=parseFloat(val)||0;
  const invVs=getInvV();const iv=invVs.find(v=>v.id===invId);if(!iv)return;
  iv.ongkir=ongkir||0;
  setInvV(invVs);
  addLog('catat_ongkir','Catat ongkir','invv',invId,iv.no,ongkir?fmtF(ongkir):'dihapus');
  showToast(ongkir?`Ongkir ${fmtF(ongkir)} disimpan — mengurangi margin`:'Ongkir dihapus');
  segarkanHalamanAktif();
}

function openCashback(invId,fromDetail){
  const inv=getInvV().find(v=>v.id===invId);if(!inv)return;
  document.getElementById('cb-invv-id').value=invId;
  document.getElementById('cb-edit-id').value='';
  document.getElementById('cb-from-detail').value=fromDetail?'1':'';
  document.getElementById('cb-modal-title').textContent='Catat Cashback dari Vendor';
  document.getElementById('cb-tgl').value=today();document.getElementById('cb-cat').value='';
  const vObj=getVendorObj(inv.vendor);
  const estInfo=inv.is_pt_cashback&&inv.pt_cashback_est
    ?` · Est. cashback: ${fmtF(inv.pt_cashback_est)}${inv.pt_cashback_pct?' (~'+inv.pt_cashback_pct+'%)':''}`:'';
  document.getElementById('cb-info').textContent=inv.no+' — '+inv.vendor+estInfo+(vObj?.cashback_pct&&!inv.is_pt_cashback?' (patokan ~'+vObj.cashback_pct+'%)':'');
  document.getElementById('cb-jml').value=inv.is_pt_cashback&&inv.pt_cashback_est?inv.pt_cashback_est:'';
  populateRek('cb-rek');openModal('modal-cashback');
}
function editCashback(invId,cbId){
  const inv=getInvV().find(v=>v.id===invId);if(!inv)return;
  const cb=(inv.cashbacks||[]).find(c=>c.id===cbId);if(!cb)return;
  document.getElementById('cb-invv-id').value=invId;
  document.getElementById('cb-edit-id').value=cbId;
  document.getElementById('cb-from-detail').value='1';
  document.getElementById('cb-modal-title').textContent='Edit Cashback';
  document.getElementById('cb-info').textContent=inv.no+' — '+inv.vendor;
  document.getElementById('cb-jml').value=cb.jumlah;
  document.getElementById('cb-tgl').value=cb.tgl;
  document.getElementById('cb-cat').value=cb.catatan||'';
  populateRek('cb-rek');
  document.getElementById('cb-rek').value=cb.rek_id||'';
  openModal('modal-cashback');
}
function delCashback(invId,cbId){
  if(!confirm('Hapus cashback ini?'))return;
  const invs=getInvV();const inv=invs.find(v=>v.id===invId);if(!inv)return;
  inv.cashbacks=(inv.cashbacks||[]).filter(c=>c.id!==cbId);
  addLog('hapus_cashback','Hapus cashback','invv',inv.id,inv.no,'');
  setInvV(invs);showToast('Cashback dihapus');showInvVDetail(invId);
}
function saveCashback(){
  const invId=document.getElementById('cb-invv-id').value;
  const cbId=document.getElementById('cb-edit-id').value;
  const fromDetail=document.getElementById('cb-from-detail').value==='1';
  const jml=parseFloat(document.getElementById('cb-jml').value)||0;
  if(!jml){showToast('Isi jumlah!',true);return;}
  const invs=getInvV();const inv=invs.find(v=>v.id===invId);if(!inv)return;
  if(!inv.cashbacks)inv.cashbacks=[];
  if(cbId){
    const cb=inv.cashbacks.find(c=>c.id===cbId);
    if(cb){cb.jumlah=jml;cb.tgl=document.getElementById('cb-tgl').value;cb.rek_id=document.getElementById('cb-rek').value;cb.catatan=document.getElementById('cb-cat').value;}
    addLog('edit_cashback','Edit cashback','invv',inv.id,inv.no,fmtF(jml)+' dari '+inv.vendor);
  } else {
    inv.cashbacks.push({id:uid(),jumlah:jml,tgl:document.getElementById('cb-tgl').value,rek_id:document.getElementById('cb-rek').value,catatan:document.getElementById('cb-cat').value});
    addLog('catat_cashback','Catat cashback','invv',inv.id,inv.no,fmtF(jml)+' dari '+inv.vendor);
  }
  setInvV(invs);closeModal('modal-cashback');showToast(cbId?'Cashback diperbarui!':'Cashback dicatat!');
  segarkanHalamanAktif();if(fromDetail)showInvVDetail(invId);
}

// ===== RETUR =====
function openRetur(invId){
  const inv=getInvV().find(v=>v.id===invId);if(!inv)return;
  document.getElementById('retur-invv-id').value=invId;document.getElementById('retur-val').value='';document.getElementById('retur-tgl').value=today();document.getElementById('retur-ket').value='';
  document.getElementById('retur-info').textContent=inv.no+' — '+inv.vendor+' | Total: '+fmtF(inv.total);
  openModal('modal-retur');
}
function saveRetur(){
  const invId=document.getElementById('retur-invv-id').value;const val=parseFloat(document.getElementById('retur-val').value)||0;
  if(!val){showToast('Isi nilai retur!',true);return;}
  const invs=getInvV();const inv=invs.find(v=>v.id===invId);if(!inv)return;
  if(!inv.returs)inv.returs=[];
  const ket=document.getElementById('retur-ket').value;
  inv.returs.push({id:uid(),val,tgl:document.getElementById('retur-tgl').value,ket});
  const n=invVNet(inv);if(n.paid>=n.netTotal&&n.netTotal>0)inv.bayar_status='lunas';
  addLog('catat_retur','Catat retur','invv',inv.id,inv.no,fmtF(val)+' · '+ket);setInvV(invs);closeModal('modal-retur');showToast('Retur dicatat — tagihan berkurang '+fmtF(val));segarkanHalamanAktif();
}

// ===== KONVERSI INVOICE VENDOR KE PASS-THROUGH =====
// Baris invoice dapur markup yang sumbernya invoice vendor ini. Kalau ada, item
// itu sudah pernah ditagihkan ke dapur — mengkonversi jadi pass-through berarti
// menagih barang yang sama untuk kedua kalinya. Arah sebaliknya sudah dijaga di
// loadInvDItems (js/invoice-dapur.js), arah ini dulu tidak.
function _ptSudahDitagihMarkup(invVId,invDs){
  const out=[];
  (invDs||getInvD()).forEach(d=>{
    if((d.type||'markup')==='passthrough')return;
    (d.items||[]).forEach(i=>{
      if(i.invv_id!==invVId)return;
      out.push({invD:d.no,nama:i.nama,qty:i.qty,satuan:i.satuan||'',
        nilai:(i.qty||0)*(i.harga_dapur||0),terima:d.terima_status});
    });
  });
  return out;
}

function openKonversiPT(invVId){
  const inv=getInvV().find(v=>v.id===invVId);if(!inv)return;
  if(isPassthrough(invVId)){showToast('Invoice vendor ini sudah punya invoice dapur pass-through.',true);return;}
  const bentrok=_ptSudahDitagihMarkup(invVId);
  if(bentrok.length){
    const nilai=bentrok.reduce((s,x)=>s+x.nilai,0);
    showToast('Tidak bisa dikonversi — '+bentrok.length+' item dari '+inv.no+' sudah ditagihkan ke dapur lewat '+
      [...new Set(bentrok.map(x=>x.invD))].join(', ')+' senilai '+fmtF(nilai)+
      '. Pass-through akan menagih barang yang sama dua kali.',true);
    return;
  }
  const payments=inv.payments||[];
  document.getElementById('konv-invv-id').value=invVId;
  document.getElementById('konv-alasan').value='Pembayaran langsung dari dapur ke vendor';
  document.getElementById('konv-ada-cashback').checked=!!inv.pt_cashback_pct;
  document.getElementById('konv-cb-wrap').style.display=inv.pt_cashback_pct?'block':'none';
  document.getElementById('konv-cb-pct').value=inv.pt_cashback_pct||'';
  document.getElementById('konv-cb-nominal').value=inv.pt_cashback_pct?Math.round(inv.total*(inv.pt_cashback_pct/100)):'';
  document.getElementById('konv-info').innerHTML=`
    <strong>${inv.no}</strong> — ${inv.vendor}<br>
    <span style="font-size:12px;color:var(--t2)">Total: ${fmtF(inv.total)}</span>
    ${payments.length
      ?`<br><span style="font-size:11px;color:var(--dn)">${payments.length} pembayaran manual akan dihapus: ${payments.map(p=>fmtF(p.jumlah)).join(', ')}</span>`
      :'<br><span style="font-size:11px;color:var(--t3)">Belum ada pembayaran manual yang perlu dihapus</span>'}`;
  _konvAktif={invId:invVId,op:_opId(),lihatBayar:_kunciBayar(inv),lihatTotal:inv.total,sibuk:false};
  _statusForm('konv-status','','');_tombolSimpan('konv-save',false,'Tandai lunas (pass-through)');
  openModal('modal-konversi-pt');
}
let _konvAktif=null;

function hitungKonvCB(){
  const inv=getInvV().find(v=>v.id===document.getElementById('konv-invv-id').value);
  const total=inv?.total||0;
  const pctEl=document.getElementById('konv-cb-pct');
  const nomEl=document.getElementById('konv-cb-nominal');
  if(document.activeElement===pctEl){
    const pct=Math.min(100,Math.max(0,parseFloat(pctEl.value)||0));
    pctEl.value=pct||'';
    nomEl.value=pct>0&&total>0?Math.round(total*pct/100):'';
  } else {
    const nom=parseFloat(nomEl.value)||0;
    const clampedNom=total>0?Math.min(nom,total):nom;
    if(clampedNom!==nom)nomEl.value=clampedNom||'';
    pctEl.value=clampedNom>0&&total>0?(clampedNom/total*100).toFixed(2):'';
  }
}

async function saveKonversiPT(){
  const akt=_konvAktif;if(!akt||akt.sibuk)return;
  const alasan=document.getElementById('konv-alasan').value.trim()||'Pembayaran langsung dari dapur ke vendor';
  const adaCB=document.getElementById('konv-ada-cashback').checked;
  const cbPct=adaCB?parseFloat(document.getElementById('konv-cb-pct').value)||0:0;
  const cbNominal=adaCB?parseFloat(document.getElementById('konv-cb-nominal').value)||0:0;
  akt.sibuk=true;_tombolSimpan('konv-save',true);_statusForm('konv-status','Menyimpan konversi ke server...','proses');
  try{
    const h=await _batasWaktu(_konversiPTSimpan({op:akt.op,invId:akt.invId,alasan,tgl:today(),adaCB,cbPct,cbNominal,lihatBayar:akt.lihatBayar,lihatTotal:akt.lihatTotal}));
    _setBayarTunda(akt.invId,null);
    if(_konvAktif===akt){closeModal('modal-konversi-pt');_konvAktif=null;}
    showToast(h.sudah?'Konversi '+h.no+' ternyata sudah tersimpan — tidak dicatat ulang.'
      :`Invoice dikonversi ke pass-through${h.hapusCount?' — '+h.hapusCount+' pembayaran lama dihapus':''}.`);
    segarkanHalamanAktif();
  }catch(e){
    console.error('[SIMS] konversi pass-through:',e);
    akt.sibuk=false;
    if(_konvAktif!==akt){showToast(_pesanGagal(e),true);return;}
    _tombolSimpan('konv-save',false,e.tolak?'Tandai lunas (pass-through)':'Coba simpan lagi');
    _statusForm('konv-status',_pesanGagal(e),'gagal');
  }
}

// Konversi pass-through tanpa UI — dipakai modal Konversi dan rekonsiliasi
// Export Kopra (js/kopra.js), yang butuh tanggal = tanggal transfer, bukan hari ini.
// Invoice vendor, invoice dapur, nomor, dan log ditulis dalam satu transaksi.
async function _konversiPTSimpan(p){
  const h=await _tulisServer(['po','invv','invd','ctr_invd','log'],d=>_terapkanKonversiPT(d,p));
  _setelahBayar();
  if(!h.sudah&&h.dapur)autoMaster(h.dapur,[]);
  return h;
}
function _terapkanKonversiPT(d,{op,invId,alasan,tgl,adaCB=false,cbPct=0,cbNominal=0,lihatBayar='',lihatTotal,label}){
  const iv=(d.invv||[]).find(v=>v.id===invId);
  if(!d.invd)d.invd=[];
  if(iv&&(iv.payments||[]).some(p=>p.id===op))return{sudah:true,no:iv.no,id:iv.id,po_id:iv.po_id,hapusCount:0};
  if(!iv)throw _tolak('invoice ini sudah dihapus atau diarsipkan pengguna lain.');
  if(d.invd.some(x=>x.type==='passthrough'&&x.pt_inv_id===invId))throw _tolak(iv.no+' sudah punya invoice dapur pass-through.');
  const bentrok=_ptSudahDitagihMarkup(invId,d.invd);
  if(bentrok.length)throw _tolak('item dari '+iv.no+' sudah ditagihkan lewat '+[...new Set(bentrok.map(x=>x.invD))].join(', ')+'. Hapus baris itu dulu sebelum dikonversi.');
  // Konversi menghapus pembayaran manual — jangan hapus yang belum dilihat pengguna
  if(_kunciBayar(iv)!==lihatBayar||(lihatTotal!==undefined&&iv.total!==lihatTotal))
    throw _tolak('pembayaran atau total '+iv.no+' berubah oleh pengguna lain. Tutup form ini dan periksa invoicenya dulu.');
  const hapusCount=(iv.payments||[]).length;

  iv.payments=[{id:op,jumlah:iv.total,tgl,rek_id:'',catatan:`Pass-through: ${alasan}`}];
  iv.bayar_status='lunas';
  // Save cashback flag
  iv.is_pt_cashback=adaCB;
  iv.pt_cashback_pct=cbPct||null;
  iv.pt_cashback_est=cbNominal||null;
  if(!iv.edits)iv.edits=[];
  iv.edits.push({tgl,total_lama:iv.total,total_baru:iv.total,catatan:`Pass-through — ${alasan}${adaCB?' · Ada cashback est '+cbPct+'%':''}${hapusCount?' ('+hapusCount+' pembayaran manual dihapus)':''}`});

  // 2. Invoice dapur pass-through. Nomor dihitung dari isi server di transaksi ini;
  // id tetap supaya syncMissingPTInvD di tab lain tidak membuat yang kedua.
  const dapur=(d.po||[]).find(p=>p.id===iv.po_id)?.dapur||'';
  d.ctr_invd=d.invd.reduce((mx,x)=>{const m=(x.no||'').match(/INV-D-(\d+)/);return m?Math.max(mx,parseInt(m[1])):mx;},d.ctr_invd||0)+1;
  d.invd.push({
    id:'PTD_'+iv.id,no:'INV-D-'+String(d.ctr_invd).padStart(3,'0'),tgl,dapur,po_id:iv.po_id,
    type:'passthrough',pt_inv_id:invId,
    items:[],total:iv.total,
    jatuh:'',catatan:`Pass-through otomatis dari konversi ${iv.no}`,
    terima_status:'lunas',// langsung lunas karena dapur sudah bayar ke vendor
    payments:[{id:op+'_d',jumlah:iv.total,tgl,rek_id:'',catatan:`Pass-through: ${alasan}`}],
    created:new Date().toISOString()
  });
  _logDraf(d,op,'konversi_pt',label||'Konversi pass-through','invv',invId,iv.no,alasan+(hapusCount?' · '+hapusCount+' bayar dihapus':''));
  return{no:iv.no,id:iv.id,po_id:iv.po_id,hapusCount,dapur};
}


// When month changes, reset PO filter then re-render
function filterInvVBln(){
  const poSel=document.getElementById('f-invv-po');
  if(poSel)poSel.value='';
  renderInvV();
}
function filterInvDBln(){
  const poSel=document.getElementById('f-invd-po');
  if(poSel)poSel.value='';
  renderInvD();
}

let _invvRekapBase=null;
function renderInvV(){
  const invs=getInvV();/* summary computed after filter */
  const srch=(document.getElementById('srch-invv')?.value||'').toLowerCase();
  const fS=document.getElementById('f-invv-stat')?.value||'';
  const fK=lacakKirim()?(document.getElementById('f-invv-kirim')?.value||''):'';
  const fB=document.getElementById('f-invv-bln')?.value||'';
  const fP=document.getElementById('f-invv-po')?.value||'';
  const pos=getPOs();
  // Populate month filter - guard against missing tgl
  const bSet=new Set(invs.filter(v=>v.tgl&&v.tgl.length>=7).map(v=>v.tgl.substring(0,7)));
  const fBE=document.getElementById('f-invv-bln');const cbv=fBE.value;
  populateMonthFilter(fBE,bSet,cbv);
  // Populate PO filter — filtered by selected month
  const poSel=document.getElementById('f-invv-po');const curPo=poSel?.value||'';
  const posInMonth=pos.filter(p=>!fB||invs.some(iv=>iv.po_id===p.id&&iv.tgl.startsWith(fB)));
  if(poSel)poSel.innerHTML='<option value="">Semua PO</option>'+posInMonth.map(p=>`<option value="${p.id}" ${p.id===curPo?'selected':''}>${p.no} — ${p.dapur}</option>`).join('');

  // Compute kirim status per invoice using composite key matching
  const getKirimStatus=(iv)=>{
    const po=pos.find(p=>p.id===iv.po_id);if(!po)return'unknown';
    const poItems=(iv.items||[]).map(i=>findPoItem(po,i)).filter(Boolean);
    if(!poItems.length)return'unknown';
    if(poItems.every(i=>i.status_kirim==='diterima'))return'semua';
    if(poItems.some(i=>i.status_kirim==='dikirim'||i.status_kirim==='diterima'))return'sebagian';
    return'belum';
  };

  // _invvRekapBase: hasil semua filter KECUALI status bayar — dipakai openRekapInvV
  // supaya rekap belum dibayar tetap mengikuti filter bulan/PO/cari/kirim.
  _invvRekapBase=invs.filter(iv=>{
    if(srch&&!iv.no.toLowerCase().includes(srch)&&!iv.vendor.toLowerCase().includes(srch)&&!(iv.items||[]).some(i=>(i.nama||'').toLowerCase().includes(srch)))return false;
    if(fB&&!iv.tgl.startsWith(fB))return false;
    if(fP&&iv.po_id!==fP)return false;
    if(fK){const ks=getKirimStatus(iv);if(ks!==fK)return false;}
    return true;
  });
  let filtered=_invvRekapBase.filter(iv=>!fS||iv.bayar_status===fS).sort((a,b)=>(b.tgl||'').localeCompare(a.tgl||''));

  // Hitung summary dari hasil filter
  {let _bB=0,_ln=0,_tt=0;
  filtered.forEach(iv=>{const n=invVNet(iv);_tt+=n.netTotal;if(iv.bayar_status==='lunas')_ln+=n.netTotal;else if(!isPassthrough(iv.id))_bB+=n.sisa;});
  const _me=document.getElementById('invv-met');if(_me)_me.innerHTML=`<div class="met"><div class="ml">Total tagihan vendor</div><div class="mv num">${fmt(_tt)}</div></div><div class="met"><div class="ml">Belum dibayar</div><div class="mv num r">${fmt(_bB)}</div></div><div class="met"><div class="ml">Sudah lunas</div><div class="mv num g">${fmt(_ln)}</div></div><div class="met"><div class="ml">Jumlah invoice</div><div class="mv">${filtered.length}</div></div>`;}

  const el=document.getElementById('invv-list');
  if(!filtered.length){el.innerHTML='<div class="empty">Tidak ada invoice vendor</div>';_invvSelPageIds=[];updateInvVSelBar();return;}
  const _vHash=[srch,fS,fK,fB,fP].join('|');if(_vHash!==_pgHash.invv){_pg.invv=0;_pgHash.invv=_vHash;}
  const _vPg=_pg.invv;const _vPgTotal=Math.ceil(filtered.length/PG_SIZE);
  const pagedInvV=filtered.slice(_vPg*PG_SIZE,(_vPg+1)*PG_SIZE);

  el.innerHTML=pagedInvV.map(iv=>{
    try{
    const n=invVNet(iv);const po=pos.find(p=>p.id===iv.po_id);
    const vObj=getVendorObj(iv.vendor);const cbTotal=(iv.cashbacks||[]).reduce((s,c)=>s+c.jumlah,0);

    // Build per-item kirim status
    const ks=getKirimStatus(iv);
    const ksTag=ks==='semua'
      ?'<span class="tag tok kirim-ui" style="margin-left:3px">Semua diterima</span>'
      :ks==='sebagian'
        ?'<span class="tag twn kirim-ui" style="margin-left:3px">Sebagian dikirim</span>'
        :ks==='belum'
          ?'<span class="tag tgr kirim-ui" style="margin-left:3px">Belum dikirim</span>'
          :'';

    // Per-item kirim detail
    const invItems=iv.items||[];
    let kirimDetail='';
    if(po&&invItems.length){
      kirimDetail='<div class="kirim-ui" style="margin-top:5px;display:flex;flex-wrap:wrap;gap:4px">';
      invItems.forEach(i=>{
        const poItem=findPoItem(po,i);
        const sk=poItem?.status_kirim||'belum';
        const skCls=sk==='diterima'?'tok':sk==='dikirim'?'ttl':'tgr';
        const skLabel=sk==='diterima'?'✓':sk==='dikirim'?'→':'○';
        const hari=poItem?.hari||i.hari||'';
        kirimDetail+=`<span class="tag ${skCls}" style="font-size:9px" title="${i.nama}${hari?' ('+hari+')':''}: ${sk}">${skLabel} ${i.nama}${hari?' ('+hari.split(/[\s,]+/)[0]+')':''}</span>`;
      });
      kirimDetail+='</div>';
    }

    // PT cashback status
    const isPTCB=iv.is_pt_cashback&&isPassthrough(iv.id);
    const ptCBDone=isPTCB&&cbTotal>0;
    const ptCBReady=isPTCB&&!ptCBDone&&iv.bayar_status==='lunas'&&ks==='semua';// selesai semua → bisa catat cashback

    const _sel=_invvSel.has(iv.id);
    return`<div class="inv-card${_invvSelMode?' selmode'+(_sel?' selon':''):''}">${_invvSelMode?`<input type="checkbox" class="invv-sel-cb" data-id="${iv.id}" ${_sel?'checked':''} onclick="toggleInvVSel('${iv.id}',this)">`:''}<div class="invv-cbody"><div class="inv-hdr">
      <div>
        <span style="font-weight:600;font-size:13px">${iv.no}</span>
        <span class="tag ${iv.bayar_status==='lunas'?'tok':'tno'}" style="margin-left:4px">${iv.bayar_status==='lunas'?'Lunas':'Belum dibayar'}</span>
        ${ksTag}
        ${isPTCB?`<span class="tag tpu" style="margin-left:3px">${ptCBDone?'✓ CB diterima':'CB pending'}</span>`:(vObj?.cashback||hasCashback(iv.vendor))?'<span class="tag tpu" style="margin-left:3px">Cashback</span>':''}
        ${(iv.edits||[]).length?`<span class="tag twn" style="margin-left:3px">Rev ${iv.edits.length}</span>`:''}
        <div style="font-size:11px;color:var(--t3);font-family:var(--mn);margin:2px 0">${iv.vendor} · ${iv.tgl}${iv.jatuh?' · Jt: '+iv.jatuh:''}</div>
        ${po?`<div style="font-size:11px;color:var(--t2)">PO: ${po.no} — ${po.dapur}</div>`:''}
        <div style="font-size:12px;display:flex;gap:10px;flex-wrap:wrap;margin-top:3px">
          <span>Total: <strong>${fmtF(iv.total)}</strong></span>
          ${n.ongkir>0?`<span style="color:var(--dn)">Ongkir: ${fmtF(n.ongkir)}</span>`:''}
          ${n.retur>0?`<span style="color:var(--dn)">Retur: -${fmtF(n.retur)}</span>`:''}
          <span class="${n.sisa>0?'r':'g'}">Sisa: ${fmtF(n.sisa)}</span>
          ${cbTotal>0?`<span style="color:var(--pu)">CB: +${fmtF(cbTotal)}</span>`:''}
          ${isPTCB&&!ptCBDone&&iv.pt_cashback_est?`<span style="color:var(--pu);opacity:.7">Est. CB: ${fmtF(iv.pt_cashback_est)}${iv.pt_cashback_pct?' (~'+iv.pt_cashback_pct+'%)':''}</span>`:''}
        </div>
        ${kirimDetail}
        ${ptCBReady?`<div style="margin-top:5px;padding:5px 8px;background:var(--pbg);border-radius:var(--r);font-size:11px;color:var(--pt)">✦ Semua selesai — siap catat cashback dari vendor</div>`:''}
        ${isPTCB&&!ptCBReady&&!ptCBDone?`<div style="margin-top:4px;font-size:10px;color:var(--t3)">Cashback bisa dicatat setelah semua barang diterima dapur</div>`:''}
      </div>
      <div class="bg">
        ${iv.bayar_status!=='lunas'&&!isPassthrough(iv.id)?`<button class="btn bsm bp" onclick="openBayarInvV('${iv.id}')">Rekam bayar</button>`:iv.bayar_status!=='lunas'?'<span class="tag ttl" style="font-size:10px">Pass-through</span>':''}
        ${ptCBReady?`<button class="btn bsm bpu" onclick="openCashback('${iv.id}')">💰 Cashback</button>`:''}
        <button class="btn bsm bi" onclick="showInvVDetail('${iv.id}')">Detail</button>
        <div class="kbb">
          <button class="kbb-btn" aria-label="Aksi lain ${iv.no}" onclick="openKbb('kbb-invv-${iv.id}',event)">⋯</button>
          <div class="kbb-menu" id="kbb-invv-${iv.id}">
            <button class="kirim-ui" onclick="openKirimInvV('${iv.id}')">Update kirim</button>
            <button onclick="openEditInvV('${iv.id}')">Edit qty/harga</button>
            ${!n.ongkir?`<button onclick="openOngkir('${iv.id}')">+ Ongkos kirim</button>`:''}
            ${!isPTCB&&(vObj?.cashback||hasCashback(iv.vendor))&&!cbTotal?`<button onclick="openCashback('${iv.id}')">+ Cashback</button>`:''}
            <button onclick="openRetur('${iv.id}')">+ Retur</button>
            ${!isPassthrough(iv.id)?`<button onclick="openKonversiPT('${iv.id}')">Konversi PT</button>`:''}
            ${iv.file_key?`<button onclick="viewNota('${iv.file_key}','${iv.no}')">📎 Lihat file</button>`:`<button onclick="uploadInvVFile('${iv.id}')">📎 Upload file</button>`}
            ${po?`<button onclick="showDetail('${po.id}')">Lihat PO</button>`:''}
            <button onclick="printInvV('${iv.id}')">🖨 Cetak</button>
            <div class="kbb-div"></div>
            <button class="kd" onclick="delInvV('${iv.id}')">Hapus</button>
          </div>
        </div>
      </div>
    </div>
    ${(iv.edits||[]).length?`<div style="margin-top:4px;padding:4px 8px;background:var(--wbg);border-radius:var(--r);font-size:10px;color:var(--wt)">Revisi: ${iv.edits.map(e=>`${e.tgl} — ${e.catatan}`).join(' · ')}</div>`:''}
    ${(iv.payments||[]).length?`<div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--bd)">${iv.payments.map(p=>`<div class="pay-row"><span>${p.tgl} · <strong>${getRekNama(p.rek_id)}</strong></span><span class="num r">-${fmtF(p.jumlah)}</span></div>`).join('')}</div>`:''}
    </div></div>`;
    }catch(e){console.error('renderInvV card error:',iv?.id,e);return`<div class="inv-card" style="color:var(--dn);font-size:12px;padding:10px">⚠ Error render invoice ${iv?.no||iv?.id||'?'} — coba hapus dan buat ulang</div>`;}
  }).join('')+_pgBar('invv','pgInvV',_vPg,_vPgTotal,filtered.length);

  // Mode pilih: baris "pilih semua" (halaman ini) di atas daftar + segarkan bar aksi
  if(_invvSelMode){
    const pageIds=pagedInvV.map(iv=>iv.id);
    const allChecked=pageIds.length>0&&pageIds.every(id=>_invvSel.has(id));
    el.insertAdjacentHTML('afterbegin',`<label class="invv-selall"><input type="checkbox" class="invv-sel-cb" ${allChecked?'checked':''} onclick="invVSelAllPage(this)" style="width:16px;height:16px"> Pilih semua di halaman ini (${pageIds.length})</label>`);
    _invvSelPageIds=pageIds;
  }
  updateInvVSelBar();
}

// ===== MODE PILIH / BULK ACTIONS INVOICE VENDOR =====
let _invvSelMode=false;
const _invvSel=new Set();
let _invvSelPageIds=[];

function toggleInvVSelMode(){
  _invvSelMode=!_invvSelMode;
  if(!_invvSelMode)_invvSel.clear();
  const btn=document.getElementById('invv-pilih-btn');
  if(btn){btn.classList.toggle('bp',_invvSelMode);btn.textContent=_invvSelMode?'✕ Batal pilih':'☑ Pilih';}
  renderInvV();
}
function toggleInvVSel(id,cb){
  if(cb.checked)_invvSel.add(id);else _invvSel.delete(id);
  cb.closest('.inv-card')?.classList.toggle('selon',cb.checked);
  updateInvVSelBar();
}
function invVSelAllPage(cb){
  _invvSelPageIds.forEach(id=>{if(cb.checked)_invvSel.add(id);else _invvSel.delete(id);});
  renderInvV();
}
function updateInvVSelBar(){
  const bar=document.getElementById('invv-sel-bar');if(!bar)return;
  bar.style.display=_invvSelMode?'flex':'none';
  const c=document.getElementById('invv-sel-count');
  if(c)c.textContent=_invvSel.size+' dipilih';
}
function _selectedInvV(){return getInvV().filter(iv=>_invvSel.has(iv.id));}

// ----- Bulk rekam bayar -----
function openBulkBayarInvV(){
  const sel=_selectedInvV();
  if(!sel.length){showToast('Belum ada invoice dipilih',true);return;}
  // Hanya invoice yang belum lunas & bukan pass-through yang bisa dibayar
  const payable=sel.filter(iv=>iv.bayar_status!=='lunas'&&!isPassthrough(iv.id));
  if(!payable.length){showToast('Tidak ada invoice yang bisa dibayar (semua sudah lunas / pass-through)',true);return;}
  populateRek('bulk-bayar-invv-rek','bulk-bayar-invv-rek-empty');
  document.getElementById('bulk-bayar-invv-tgl').value=today();
  // Percobaan bulk tidak perlu disimpan di browser seperti bayar satuan: bulk
  // selalu melunasi sisa penuh, jadi begitu masuk, percobaan ulang dengan ID baru
  // ditolak karena sisanya sudah tidak sama.
  _bulkBayar={op:_opId(),ids:sel.map(iv=>iv.id),sisa:{},sibuk:false};
  _isiBulkBayar();
  _statusForm('bulk-bayar-invv-status','','');_tombolSimpan('bulk-bayar-invv-save',false,'Rekam bayar');
  openModal('modal-bulk-bayar-invv');
}
let _bulkBayar=null;
function _isiBulkBayar(){
  const sel=getInvV().filter(iv=>_bulkBayar.ids.includes(iv.id));
  const payable=sel.filter(iv=>iv.bayar_status!=='lunas'&&!isPassthrough(iv.id));
  const skipLunas=sel.filter(iv=>iv.bayar_status==='lunas').length;
  const skipPT=sel.length-payable.length-skipLunas;
  _bulkBayar.sisa={};payable.forEach(iv=>{_bulkBayar.sisa[iv.id]=invVNet(iv).sisa;});
  let total=0;
  const rows=payable.map(iv=>{const n=invVNet(iv);total+=Math.max(0,n.sisa);return`<div class="pay-row"><span>${iv.no} · ${iv.vendor}</span><span class="num r">${fmtF(Math.max(0,n.sisa))}</span></div>`;}).join('');
  const skips=[];if(skipLunas)skips.push(skipLunas+' sudah lunas');if(skipPT)skips.push(skipPT+' pass-through');
  document.getElementById('bulk-bayar-invv-info').innerHTML=
    `<div style="margin-bottom:4px;color:var(--t2)">Akan dicatat lunas (${payable.length} invoice):</div>`+
    `<div style="max-height:180px;overflow-y:auto;padding:2px 0;border-top:1px solid var(--bd);border-bottom:1px solid var(--bd)">${rows}</div>`+
    `<div class="pay-row" style="font-weight:600;margin-top:5px"><span>Total</span><span class="num r">${fmtF(total)}</span></div>`+
    (skips.length?`<div style="margin-top:6px;font-size:11px;color:var(--t3)">${skips.join(' · ')} dilewati.</div>`:'');
}
async function saveBulkBayarInvV(){
  const akt=_bulkBayar;if(!akt||akt.sibuk)return;
  const rekId=document.getElementById('bulk-bayar-invv-rek').value;
  if(!rekId){showToast('Pilih rekening!',true);return;}
  if(!Object.keys(akt.sisa).length){_statusForm('bulk-bayar-invv-status','Tidak ada lagi invoice yang perlu dibayar.','info');return;}
  const p={op:akt.op,rekId,tgl:document.getElementById('bulk-bayar-invv-tgl').value||today(),sisa:{...akt.sisa}};
  akt.sibuk=true;_tombolSimpan('bulk-bayar-invv-save',true);_statusForm('bulk-bayar-invv-status','Menyimpan pembayaran ke server...','proses');
  try{
    const h=await _batasWaktu(_tulisServer(['invv','invd','rek','log'],d=>_terapkanBulkBayar(d,p)));
    _setelahBayar();
    if(_bulkBayar===akt){closeModal('modal-bulk-bayar-invv');_bulkBayar=null;}
    showToast(h.sudah?'Pembayaran ini ternyata sudah tersimpan — tidak dicatat ulang.':h.n+' invoice dicatat lunas ('+fmtF(h.sum)+')');
    if(_invvSelMode)toggleInvVSelMode();else renderInvV();
  }catch(e){
    console.error('[SIMS] bulk bayar vendor:',e);
    akt.sibuk=false;
    if(_bulkBayar!==akt){showToast(_pesanGagal(e),true);return;}
    if(e.tolak)_isiBulkBayar();
    _tombolSimpan('bulk-bayar-invv-save',false,e.tolak?'Rekam bayar':'Coba simpan lagi');
    _statusForm('bulk-bayar-invv-status',_pesanGagal(e),'gagal');
  }
}

// ----- Bulk update status kirim -----
function openBulkKirimInvV(){
  const sel=_selectedInvV();
  if(!sel.length){showToast('Belum ada invoice dipilih',true);return;}
  document.getElementById('bulk-kirim-invv-stat').value='diterima';
  document.getElementById('bulk-kirim-invv-tgl').value=today();
  const pos=getPOs();
  let totalItem=0;
  const rows=sel.map(iv=>{
    const po=pos.find(p=>p.id===iv.po_id);
    const cnt=po?(iv.items||[]).map(i=>findPoItem(po,i)).filter(Boolean).length:0;
    totalItem+=cnt;
    return`<div class="pay-row"><span>${iv.no} · ${iv.vendor}</span><span style="color:var(--t3)">${cnt} item</span></div>`;
  }).join('');
  document.getElementById('bulk-kirim-invv-info').innerHTML=
    `<div style="margin-bottom:4px;color:var(--t2)">Status kirim akan diubah untuk ${totalItem} item PO di ${sel.length} invoice:</div>`+
    `<div style="max-height:180px;overflow-y:auto;padding:2px 0;border-top:1px solid var(--bd);border-bottom:1px solid var(--bd)">${rows}</div>`;
  document.getElementById('bulk-kirim-invv-save').dataset.ids=sel.map(iv=>iv.id).join(',');
  openModal('modal-bulk-kirim-invv');
}
function saveBulkKirimInvV(){
  const stat=document.getElementById('bulk-kirim-invv-stat').value;
  const tgl=document.getElementById('bulk-kirim-invv-tgl').value||today();
  const ids=(document.getElementById('bulk-kirim-invv-save').dataset.ids||'').split(',').filter(Boolean);
  const pos=getPOs();const invs=getInvV();
  const touched=new Set();let nItem=0;
  ids.forEach(id=>{
    const inv=invs.find(v=>v.id===id);if(!inv)return;
    const po=pos.find(p=>p.id===inv.po_id);if(!po)return;
    (inv.items||[]).forEach(i=>{
      const item=findPoItem(po,i);if(!item||touched.has(item))return;
      touched.add(item);
      item.status_kirim=stat;item.tgl_kirim=tgl;
      if(stat==='diterima'&&!item.tgl_diterima)item.tgl_diterima=tgl;
      nItem++;
    });
  });
  addLog('update_kirim','Bulk update kirim','invv','','',stat+' · '+nItem+' item · '+ids.length+' invoice');
  setPOs(pos);closeModal('modal-bulk-kirim-invv');
  showToast(nItem+' item diperbarui ke "'+stat+'"');
  toggleInvVSelMode();
}
async function delInvV(id){
  const _chkInvV=getInvV().find(v=>v.id===id);if(!_chkInvV)return;
  const op=_opId(),lihatBayar=_kunciBayar(_chkInvV);
  if(_chkInvV?.bayar_status==='lunas'&&!confirm(`Invoice ${_chkInvV.no} sudah LUNAS.\nMenghapus invoice lunas dapat menyebabkan inkonsistensi cashflow.\n\nYakin tetap hapus?`))return;
  if(!confirm('Hapus invoice vendor? Harga vendor pada item PO terkait akan direset (kecuali jika masih dicakup invoice lain).'))return;
  showToast('Menghapus invoice...');
  try{
    await _batasWaktu(_tulisServer(['po','invv','invd','log'],d=>_terapkanHapusInvV(d,{op,id,lihatBayar})));
    _setBayarTunda(id,null);_setelahBayar();
    segarkanHalamanAktif();
    showToast('Invoice dihapus — harga vendor direset');
  }catch(e){
    console.error('[SIMS] hapus invoice vendor:',e);
    segarkanHalamanAktif();
    showToast(e.tolak?'Tidak dihapus: '+e.message:'Penghapusan belum terkonfirmasi ('+e.message+') — periksa daftar lalu ulangi bila invoice masih ada.',true);
  }
}
function _terapkanHapusInvV(d,{op,id,lihatBayar}){
  const inv=(d.invv||[]).find(v=>v.id===id);
  if(!inv)throw _tolak('invoice ini sudah dihapus atau diarsipkan.');
  if(_kunciBayar(inv)!==lihatBayar)throw _tolak('pembayaran '+inv.no+' berubah oleh pengguna lain. Periksa invoicenya dulu.');
  {
    const po=(d.po||[]).find(p=>p.id===inv.po_id);
    if(po){
      // Only reset item if no other invV for this PO covers the same item
      const remainingInvV=d.invv.filter(v=>v.id!==id&&v.po_id===inv.po_id);
      (inv.items||[]).forEach(i=>{
        const poItem=(typeof i.idx==='number'&&po.items[i.idx]?.nama===i.nama)
          ?po.items[i.idx]
          :po.items.find(pi=>pi.nama===i.nama);
        if(!poItem||poItem.status_kirim==='diterima')return;
        const coveringIv=remainingInvV.find(ov=>(ov.items||[]).some(oi=>oi.nama===poItem.nama));
        if(coveringIv){
          // Update with the covering invV's data instead of resetting
          const oi=(coveringIv.items||[]).find(x=>x.nama===poItem.nama);
          if(oi&&oi.harga_vendor>0){
            poItem.harga_vendor=oi.harga_vendor_po!=null?oi.harga_vendor_po:oi.harga_vendor;
            poItem.vendor=coveringIv.vendor;
          }
        } else {
          poItem.harga_vendor=0;poItem.vendor='';
          if(poItem.satuan_konv)delete poItem.satuan_konv;
        }
      });
    }
  }
  const dibayar=(inv.payments||[]).reduce((s,p)=>s+p.jumlah,0);
  _logDraf(d,op,'hapus_invv','Hapus invoice vendor','invv',id,inv.no||id,(inv.vendor||'')+(inv.total?' · '+fmtF(inv.total):'')+(dibayar?' · pembayaran '+fmtF(dibayar)+' ikut terhapus':''));
  d.invv=d.invv.filter(v=>v.id!==id);
  d.invd=(d.invd||[]).filter(x=>!(x.type==='passthrough'&&x.pt_inv_id===id));
}


// ===== REKAP INVOICE VENDOR BELUM DIBAYAR =====
// Hanya membaca data. Mengikuti filter halaman (cari, kirim, bulan, PO);
// filter status bayar diabaikan. Pass-through tidak ikut (dibayar dapur).
let _rekapInvVTeks='';
function _rekapInvVData(){
  if(!_invvRekapBase)renderInvV();
  const pos=getPOs();
  const list=(_invvRekapBase||[]).filter(iv=>iv.bayar_status!=='lunas'&&!isPassthrough(iv.id)&&invVNet(iv).sisa>0);
  const byV=new Map();
  list.forEach(iv=>{const k=iv.vendor||'(tanpa vendor)';if(!byV.has(k))byV.set(k,[]);byV.get(k).push(iv);});
  const vendors=[...byV.entries()].map(([vendor,invs])=>{
    invs.sort((a,b)=>((a.jatuh||'9999')+a.tgl).localeCompare((b.jatuh||'9999')+b.tgl));
    return{vendor,invs:invs.map(iv=>({iv,n:invVNet(iv),po:pos.find(p=>p.id===iv.po_id),items:groupInvVItems(iv.items)})),
      sisa:invs.reduce((s,iv)=>s+invVNet(iv).sisa,0)};
  }).sort((a,b)=>b.sisa-a.sisa);
  return{vendors,total:vendors.reduce((s,v)=>s+v.sisa,0),count:list.length};
}
function _rekapInvVFilterLbl(){
  const parts=[];
  const b=document.getElementById('f-invv-bln');if(b&&b.value)parts.push(b.options[b.selectedIndex].text);
  const p=document.getElementById('f-invv-po');if(p&&p.value)parts.push(p.options[p.selectedIndex].text.split(' — ')[0]);
  const k=document.getElementById('f-invv-kirim');if(lacakKirim()&&k&&k.value)parts.push(k.options[k.selectedIndex].text);
  const q=(document.getElementById('srch-invv')?.value||'').trim();if(q)parts.push('cari "'+q+'"');
  return parts.join(' · ');
}
function _rp(n){return Math.round(n||0).toLocaleString('id-ID');}
function _tglPendek(t){return t?t.slice(8,10)+'/'+t.slice(5,7):'';}
function openRekapInvV(){
  const d=_rekapInvVData();const tdy=today();const fl=_rekapInvVFilterLbl();
  const tglLbl=new Date().toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'});
  document.getElementById('rekap-invv-sub').textContent=`Per ${tglLbl}${fl?' · '+fl:''} · tanpa pass-through`;
  const body=document.getElementById('rekap-invv-body');
  if(!d.count){
    body.innerHTML='<div class="empty" style="padding:14px">Tidak ada invoice vendor yang belum dibayar'+(fl?' untuk filter ini':'')+'.</div>';
    _rekapInvVTeks='';document.getElementById('rekap-invv-copy').disabled=true;document.getElementById('rekap-invv-print').disabled=true;
    openModal('modal-rekap-invv');return;
  }
  document.getElementById('rekap-invv-copy').disabled=false;document.getElementById('rekap-invv-print').disabled=false;
  let h=`<div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:10px 12px;background:var(--s2);border-radius:var(--r);margin-bottom:12px"><span style="font-size:12px;color:var(--t2)">${d.count} invoice · ${d.vendors.length} vendor</span><span style="font-family:var(--mn);font-weight:700;font-size:15px">${fmtF(d.total)}</span></div>`;
  let t=`*REKAP INVOICE VENDOR BELUM DIBAYAR*\nPer ${tglLbl}${fl?'\nFilter: '+fl:''}\nTotal: *Rp ${_rp(d.total)}* (${d.count} invoice, ${d.vendors.length} vendor)\n`;
  d.vendors.forEach((v,vi)=>{
    h+=`<div style="margin-bottom:14px"><div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:2px solid var(--tx);font-weight:700"><span>${v.vendor}</span><span style="font-family:var(--mn)">${fmtF(v.sisa)}</span></div>`;
    t+=`\n*${vi+1}. ${v.vendor}* — Rp ${_rp(v.sisa)}\n`;
    v.invs.forEach(({iv,n,po,items})=>{
      const lewat=iv.jatuh&&iv.jatuh<tdy;
      h+=`<div style="padding:8px 0;border-bottom:1px solid var(--bd)">
        <div style="display:flex;flex-wrap:wrap;gap:4px 8px;align-items:baseline;font-size:12px"><strong>${iv.no}</strong><span style="color:var(--t3);font-family:var(--mn);font-size:11px">${iv.tgl}${iv.jatuh?' · Jt '+iv.jatuh:''}</span>${lewat?'<span class="tag tno" style="font-size:9px">Lewat jatuh tempo</span>':''}${po?`<span style="color:var(--t2);font-size:11px">${po.no}</span>`:''}</div>
        <table style="width:100%;border-collapse:collapse;font-size:11px;margin-top:4px">${items.map(i=>`<tr><td style="padding:2px 0">${i.nama}${i._n>1?` <span style="color:var(--t3);font-size:10px">(${invVGrpLbl(i)})</span>`:''}</td><td style="padding:2px 6px;text-align:right;font-family:var(--mn);white-space:nowrap">${i.qty} ${i.satuan} × ${_rp(i.harga_vendor)}</td><td style="padding:2px 0;text-align:right;font-family:var(--mn);white-space:nowrap">${_rp(i.qty*i.harga_vendor)}</td></tr>`).join('')}</table>
        <div style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:4px 12px;font-size:11px;margin-top:4px;font-family:var(--mn)"><span>Total ${_rp(iv.total)}</span>${n.retur>0?`<span style="color:var(--dn)">Retur −${_rp(n.retur)}</span>`:''}${n.paid>0?`<span>Dibayar −${_rp(n.paid)}</span>`:''}<strong class="r">Sisa ${_rp(n.sisa)}</strong></div>
      </div>`;
      t+=`• ${iv.no} · ${_tglPendek(iv.tgl)}${iv.jatuh?' · Jt '+_tglPendek(iv.jatuh):''}${lewat?' ⚠️ lewat jatuh tempo':''}\n${po?'  '+po.no+'\n':''}`;
      items.forEach(i=>{t+=`  - ${i.nama}${i._n>1?' ('+invVGrpLbl(i)+')':''} ${i.qty} ${i.satuan} × ${_rp(i.harga_vendor)} = ${_rp(i.qty*i.harga_vendor)}\n`;});
      const adj=[];if(n.retur>0)adj.push('Retur −'+_rp(n.retur));if(n.paid>0)adj.push('Dibayar −'+_rp(n.paid));
      t+=`  ${adj.length?'Total '+_rp(iv.total)+' · '+adj.join(' · ')+' · ':''}*Sisa Rp ${_rp(n.sisa)}*\n`;
    });
    h+='</div>';
  });
  body.innerHTML=h;_rekapInvVTeks=t.trim();
  openModal('modal-rekap-invv');
}
function salinRekapInvV(){
  if(!_rekapInvVTeks)return;
  const ok=()=>showToast('Rekap disalin — tempel di WhatsApp');
  const fallback=()=>{const ta=document.createElement('textarea');ta.value=_rekapInvVTeks;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();
    try{document.execCommand('copy');ok();}catch(e){showToast('Gagal menyalin',true);}ta.remove();};
  if(navigator.clipboard&&window.isSecureContext)navigator.clipboard.writeText(_rekapInvVTeks).then(ok,fallback);else fallback();
}
function printRekapInvV(){
  const sub=document.getElementById('rekap-invv-sub').textContent;
  const body=`<div class="w"><div class="h"><div><div class="t">REKAP INVOICE VENDOR BELUM DIBAYAR</div><div class="m">${sub}</div></div><div style="text-align:right"><div style="font-weight:600;font-size:14px">SIMS</div></div></div>${document.getElementById('rekap-invv-body').innerHTML}</div>`;
  const css=PRINT_CSS+':root{--s2:#F2F2F0;--bd:#DDD;--tx:#111;--t2:#555;--t3:#888;--dn:#8B2020;--mn:monospace;--r:4px}.tag{display:inline-block;padding:1px 5px;border:1px solid #8B2020;color:#8B2020;border-radius:3px}.r{color:#8B2020}';
  const w=window.open('','_blank','width=820,height=720');w.document.write(`<!DOCTYPE html><html><head><title>Rekap invoice vendor belum dibayar</title><style>${css}</style></head><body>${body}<script>window.print();<\/script></body></html>`);w.document.close();
}
