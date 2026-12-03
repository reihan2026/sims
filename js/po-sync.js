// ===== UPDATE PO DARI SPREADSHEET DAPUR =====
// Dapur sering mengubah PO di spreadsheet di tengah minggu tanpa kabar. Tombol
// "Update PO" di Detail PO membaca tab "PO Bahan Baku" spreadsheet milik PO itu
// (lewat Apps Script Kopra, aksi read_po — sheet tetap privat), membandingkan
// per hari + nama + satuan, lalu hanya menerapkan baris yang dicentang.
//
// Aturan:
// - Item yang sudah punya invoice vendor/dapur tampil dengan peringatan dan
//   TIDAK dicentang otomatis. Invoice tidak pernah ikut diubah.
// - Item yang hilang dari sheet: tanpa invoice → dihapus; dengan invoice →
//   ditandai batal (item.batal), sama seperti "Pilih item → Batalkan".
// - Qty dibandingkan sebagai JUMLAH semua baris SIMS dengan kunci sama (hasil
//   Split Item, stok dari PO lain, dsb.), selisihnya diterapkan ke baris utama
//   (baris terakhir tanpa stok/alih). Baris stok/alih tidak pernah diubah.
// - Link sheet disimpan di po.sheet {url,id,gid}; clonePO tidak menyalinnya.

// ----- Parser & pembanding (murni, bisa diuji di node) -----
const _PS_HARI=/^(senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu)\b/i;
function _psNorm(s){return String(s==null?'':s).replace(/\s+/g,' ').trim().toLowerCase();}
function _psNormHari(s){return _psNorm(s).replace(/jum'at/,'jumat').replace(/\b0(\d)\b/g,'$1');}
function _psKey(hari,nama,satuan){return _psNormHari(hari)+'|'+_psNorm(nama)+'|'+_psNorm(satuan);}
function _psQty(v){
  let s=String(v==null?'':v).replace(/\s/g,'');
  if(!s)return NaN;
  if(s.includes('.')&&s.includes(','))s=s.replace(/\./g,'').replace(',','.');
  else if(s.includes(','))s=s.replace(',','.');
  else if(/^\d{1,3}(\.\d{3})+$/.test(s))s=s.replace(/\./g,'');
  if(!/^-?\d+(\.\d+)?$/.test(s))return NaN;
  return parseFloat(s);
}
function _psHarga(v){
  const s=String(v==null?'':v).replace(/,\d{1,2}$/,'').replace(/[^0-9]/g,'');
  return s?parseInt(s,10):0;
}
function _psSheetId(url){
  const m=String(url||'').match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/);
  if(!m)return null;
  const g=String(url).match(/[#?&]gid=(\d+)/);
  return{url:String(url).trim(),id:m[1],gid:g?g[1]:''};
}

// values: array 2D nilai tampil sheet. cats: daftar kategori SIMS.
function _psParse(values,cats){
  const rows=values||[];
  let h=-1;
  for(let i=0;i<Math.min(rows.length,60);i++){
    if((rows[i]||[]).some(c=>/bahan\s*makanan|nama\s*bahan/i.test(String(c)))){h=i;break;}
  }
  if(h<0)throw new Error('Baris judul kolom ("Bahan Makanan") tidak ditemukan — pastikan tab yang dibaca adalah PO Bahan Baku.');
  const hdr=rows[h].map(c=>_psNorm(c));
  const find=(re,from)=>{for(let j=from||0;j<hdr.length;j++)if(re.test(hdr[j]))return j;return -1;};
  const cNama=find(/bahan\s*makanan|nama\s*bahan/);
  let cHari=find(/^hari/);
  const cQty=(()=>{const j=find(/kebutu|qty|jumlah/);return j>=0?j:cNama+1;})();
  const cSat=(()=>{const j=find(/^satuan/);return j>=0?j:cNama+2;})();
  const cHarga=(()=>{const j=find(/harga\s*(per|satuan)|^harga$/);return j>=0?j:cNama+3;})();
  const cKet=(()=>{const j=find(/keterangan|spek/);return j>=0?j:cNama+5;})();
  const cDl=(()=>{const j=find(/deadline|diterima/);return j>=0?j:cNama+6;})();
  if(cHari<0)cHari=Math.max(0,cNama-2);
  const cKat=cNama-1>cHari?cNama-1:-1;
  const catMap=new Map((cats||[]).map(c=>[c.toLowerCase(),c]));

  // Metadata di atas header: "No : 7/PO/KLU3/XI/2026", "Ket : Po untuk ..."
  let no='',ket='',waktu='',dari='';
  for(let i=0;i<h;i++)(rows[i]||[]).forEach(c=>{
    const t=String(c).trim();
    let m=t.match(/^no\s*[:.]\s*(.+)$/i);if(m&&!no)no=m[1].trim();
    m=t.match(/^ket\s*[:.]\s*(.+)$/i);if(m&&!ket)ket=m[1].replace(/\s+/g,' ').trim();
    m=t.match(/^waktu\s*[:.]\s*(.+)$/i);if(m&&!waktu)waktu=m[1].trim();
    m=t.match(/^dari\s*[:.]\s*(.+)$/i);if(m&&!dari)dari=m[1].trim();
  });

  const items=[],lewat=[];
  let hari='',kat='',dl='';
  for(let i=h+1;i<rows.length;i++){
    const r=rows[i]||[];
    const cell=j=>j>=0?String(r[j]==null?'':r[j]).trim():'';
    const hv=cell(cHari);
    if(hv&&_PS_HARI.test(hv)&&hv.length<60){
      if(_psNormHari(hv)!==_psNormHari(hari)){kat='';dl='';}
      hari=hv.replace(/\s+/g,' ');
    }
    const nama=cell(cNama).replace(/\s+/g,' ');
    const kv=cell(cKat);if(kv)kat=kv;
    const dv=cell(cDl);if(dv)dl=dv.replace(/\s+/g,' ');
    if(!nama)continue;
    const qty=_psQty(cell(cQty)),satuan=cell(cSat);
    if(_PS_HARI.test(nama)||isNaN(qty)||!satuan){
      // Baris bukan item (blok menu, total, catatan). Catat yang mirip item
      // supaya user tahu ada yang dilewati.
      if(!_PS_HARI.test(nama)&&cell(cQty)&&isNaN(qty))lewat.push({baris:i+1,nama,qty:cell(cQty)});
      continue;
    }
    if(!hari){lewat.push({baris:i+1,nama,qty:cell(cQty),alasan:'tanpa hari'});continue;}
    if(qty<=0)continue; // qty 0 = tidak dipesan
    items.push({baris:i+1,hari,kat:catMap.get(kat.toLowerCase())||kat,nama,qty,satuan,harga:_psHarga(cell(cHarga)),spek:cell(cKet)||'-',deadline:dl});
  }
  return{no,ket,waktu,dari,items,lewat};
}

// po: objek PO; sheetItems: hasil _psParse().items; refsFn(item,idx) → {invV:[],invD:[]}
// Hasil: daftar baris diff per kunci, urut seperti sheet lalu sisa SIMS.
function _psDiff(po,sheetItems,refsFn){
  const groups=new Map(); // key → {rows:[{item,idx}], sheet:[]}
  const order=[];
  const g=k=>{if(!groups.has(k)){groups.set(k,{rows:[],sheet:[]});order.push(k);}return groups.get(k);};
  sheetItems.forEach(s=>g(_psKey(s.hari,s.nama,s.satuan)).sheet.push(s));
  (po.items||[]).forEach((item,idx)=>{
    if(item.batal)return;
    g(_psKey(item.hari,item.nama,item.satuan)).rows.push({item,idx});
  });
  const out=[];
  order.forEach(k=>{
    const grp=groups.get(k);
    const rows=grp.rows,sh=grp.sheet;
    const refs=rows.map(r=>({...r,refs:refsFn(r.item,r.idx)}));
    const inv=[...new Set(refs.flatMap(r=>[...r.refs.invV.map(v=>v.no),...r.refs.invD.map(d=>d.no)]))];
    const editable=refs.filter(r=>!r.item.stok&&!r.item.alih);
    if(!rows.length){
      sh.forEach(s=>out.push({jenis:'tambah',key:k,hari:s.hari,nama:s.nama,satuan:s.satuan,sheet:s,rows:[],inv:[],berat:false,pilih:true}));
      return;
    }
    if(!sh.length){
      // Hilang dari sheet. Baris stok/alih hanya info.
      refs.forEach(r=>{
        const b=r.refs.invV.length||r.refs.invD.length;
        const khusus=!!(r.item.stok||r.item.alih);
        out.push({jenis:'hilang',key:k,hari:r.item.hari,nama:r.item.nama,satuan:r.item.satuan,sheet:null,rows:[r],
          inv:[...r.refs.invV.map(v=>v.no),...r.refs.invD.map(d=>d.no)],berat:!!b,
          manual:khusus?(r.item.stok?'baris stok dari PO lain — ubah lewat menu item':'item dialihkan ke PO lain — ubah lewat menu item'):'',
          pilih:!b&&!khusus});
      });
      return;
    }
    const s0=sh[0];
    const qtySheet=sh.reduce((a,s)=>a+s.qty,0);
    const qtySims=rows.reduce((a,r)=>a+(parseFloat(r.item.qty)||0),0);
    const beda=[];
    const main=editable.length?editable[editable.length-1]:null;
    let manual='';
    const dq=Math.round((qtySheet-qtySims)*1000)/1000;
    let qtyBaru=null;
    if(dq!==0){
      beda.push('qty');
      if(!main)manual='semua baris berasal dari stok/alih — sesuaikan manual';
      else{qtyBaru=Math.round(((parseFloat(main.item.qty)||0)+dq)*1000)/1000;if(qtyBaru<=0)manual='qty baru ≤ 0 di baris utama — sesuaikan manual (mis. Pilih item → Batalkan)';}
    }
    if(sh.length>1&&new Set(sh.map(s=>s.harga)).size>1)manual=manual||'sheet punya beberapa baris harga berbeda — sesuaikan manual';
    const cek=(f,sv,norm)=>{if(editable.some(r=>norm(r.item[f])!==norm(sv)))beda.push(f);};
    cek('harga_po',s0.harga,v=>Math.round(parseFloat(v)||0));
    cek('spek',s0.spek,v=>_psNorm(v)||'-');
    cek('deadline',s0.deadline,_psNorm);
    cek('kat',s0.kat,_psNorm);
    if(!beda.length){out.push({jenis:'sama',key:k,hari:s0.hari,nama:s0.nama,satuan:s0.satuan,sheet:s0,rows:refs,inv,berat:!!inv.length,qtySheet,qtySims,pilih:false});return;}
    const berat=!!inv.length&&(beda.includes('qty')||beda.includes('harga_po'));
    out.push({jenis:'ubah',key:k,hari:s0.hari,nama:s0.nama,satuan:s0.satuan,sheet:s0,rows:refs,inv,berat,beda,qtySheet,qtySims,qtyBaru,
      mainId:main?main.item.id:null,manual,pilih:!berat&&!manual});
  });
  return out;
}

if(typeof module!=='undefined')module.exports={_psParse,_psDiff,_psQty,_psHarga,_psSheetId,_psKey};

// ----- UI -----
let _psState=null; // {poId, link, title, tab, no, ket, diff, lewat, showSama}

function _psE(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}

function openUpdatePO(poId){
  const po=getPOs().find(p=>p.id===poId);if(!po)return;
  _psState={poId,link:po.sheet?.url||'',diff:null,showSama:false};
  document.getElementById('ps-info').innerHTML=`<strong>${_psE(po.no)}</strong> — ${_psE(po.dapur)}${po.catatan?' · '+_psE(po.catatan):''}${po.sheet_sync?`<div style="font-size:11px;color:var(--t3);margin-top:2px">Terakhir disamakan ${_psE(po.sheet_sync.tgl)} oleh ${_psE(po.sheet_sync.by||'-')}</div>`:''}`;
  document.getElementById('ps-link').value=po.sheet?.url||'';
  document.getElementById('ps-hasil').innerHTML=po.sheet?'<div style="font-size:12px;color:var(--t3)">Membaca spreadsheet…</div>':'<div style="font-size:12px;color:var(--t3)">Tempel link spreadsheet PO dapur (tab PO Bahan Baku), lalu klik Baca.</div>';
  _psSaveBtn();
  openModal('modal-update-po');
  if(po.sheet)psBaca();
}

// Invoice yang merujuk item: hasil buildLookup (tahan idx basi) + rujukan
// poItemId langsung. Sengaja TIDAK memakai fallback nama-saja dari
// invoicesForItem — itu menandai item hari lain bernama sama (mis. Telur Jumat
// dianggap ber-invoice karena Telur Senin sudah ditagih).
function _psRefsFn(po){
  const {itemInvV,itemInvD}=buildLookup(po.id);
  const byId=new Map();
  const add=(id,inv,k)=>{if(!byId.has(id))byId.set(id,{invV:new Map(),invD:new Map()});byId.get(id)[k].set(inv.id,inv);};
  getInvV().filter(v=>v.po_id===po.id).forEach(v=>(v.items||[]).forEach(i=>{if(i.poItemId)add(i.poItemId,v,'invV');}));
  getInvD().filter(d=>d.po_id===po.id).forEach(d=>(d.items||[]).forEach(i=>{if(i.poItemId)add(i.poItemId,d,'invD');}));
  return(item,idx)=>{
    const r=byId.get(item.id)||{invV:new Map(),invD:new Map()};
    const v=new Map(r.invV),d=new Map(r.invD);
    if(itemInvV[idx])v.set(itemInvV[idx].id,itemInvV[idx]);
    if(itemInvD[idx])d.set(itemInvD[idx].id,itemInvD[idx]);
    return{invV:[...v.values()],invD:[...d.values()]};
  };
}

async function _psGas(payload){
  if(typeof _kp==='undefined'||typeof _kGas!=='function')throw new Error('Modul Export Kopra tidak termuat.');
  if(!_kp.doc){
    try{await _kLoadDoc();}catch(e){throw new Error('Tidak bisa membaca setting Apps Script (sims/kopra): '+e.message);}
  }
  return _kGas(payload);
}

async function psBaca(){
  if(!_psState)return;
  const po=getPOs().find(p=>p.id===_psState.poId);if(!po)return;
  const link=document.getElementById('ps-link').value.trim();
  const sid=_psSheetId(link);
  const box=document.getElementById('ps-hasil');
  if(!sid){box.innerHTML='<div style="color:var(--dn);font-size:12px">Link tidak dikenali. Contoh: https://docs.google.com/spreadsheets/d/…/edit?gid=…</div>';return;}
  const btn=document.getElementById('ps-baca-btn');btn.disabled=true;btn.textContent='Membaca…';
  box.innerHTML='<div style="font-size:12px;color:var(--t3)">Membaca spreadsheet…</div>';
  try{
    const j=await _psGas({action:'read_po',sheet_id:sid.id,gid:sid.gid,po_tab:'PO Bahan Baku'});
    if(!j||!j.ok){
      const msg=(j&&j.error)||'Gagal membaca.';
      throw new Error(/Aksi tidak dikenal/.test(msg)?'Apps Script belum diperbarui dengan aksi read_po — tempel kode terbaru (apps-script/kopra-monitoring.gs) lalu deploy versi baru.':msg);
    }
    const parsed=_psParse(j.values,getCats());
    if(!parsed.items.length)throw new Error('Tidak ada item terbaca di tab "'+j.tab+'".');
    const diff=_psDiff(po,parsed.items,_psRefsFn(po));
    Object.assign(_psState,{link:sid.url,sid,title:j.title,tab:j.tab,no:parsed.no,ket:parsed.ket,diff,lewat:parsed.lewat});
    psRender();
  }catch(e){
    box.innerHTML=`<div style="color:var(--dn);font-size:12px">${_psE(e.message)}</div>`;
    _psState.diff=null;_psSaveBtn();
  }finally{btn.disabled=false;btn.textContent='Baca';}
}

const _PS_WARNA={tambah:['var(--abg)','var(--ab)','Tambah'],ubah:['var(--wbg)','var(--wb)','Ubah'],hilang:['var(--dbg)','var(--dbd)','Tidak ada di sheet'],sama:['transparent','var(--bd)','Sama']};

function psRender(){
  const S=_psState;if(!S||!S.diff)return;
  const po=getPOs().find(p=>p.id===S.poId);
  const cnt={tambah:0,ubah:0,hilang:0,sama:0};S.diff.forEach(d=>cnt[d.jenis]++);
  const sheetHari=[...new Set(S.diff.filter(d=>d.sheet).map(d=>d.hari))];
  const fq=n=>(Math.round((n||0)*1000)/1000).toLocaleString('id-ID');
  const perHari=new Map();
  S.diff.forEach((d,i)=>{if(d.jenis==='sama'&&!S.showSama)return;const k=d.hari||'(tanpa hari)';if(!perHari.has(k))perHari.set(k,[]);perHari.get(k).push([d,i]);});
  const sel=(d,f)=>{
    if(f==='qty'){const a=d.jenis==='tambah'?'—':fq(d.qtySims??d.rows.reduce((s,r)=>s+(+r.item.qty||0),0));const b=d.sheet?fq(d.qtySheet??d.sheet.qty):'—';return{a,b,beda:d.jenis!=='ubah'||d.beda.includes('qty')};}
    const it=d.rows[0]?.item;
    if(f==='harga'){return{a:it?fmtF(it.harga_po):'—',b:d.sheet?fmtF(d.sheet.harga):'—',beda:d.jenis==='ubah'&&d.beda.includes('harga_po')};}
  };
  const baris=([d,i])=>{
    const [bg,bd,lbl]=_PS_WARNA[d.jenis];
    const q=sel(d,'qty'),h=sel(d,'harga');
    const lain=d.jenis==='ubah'?d.beda.filter(f=>!['qty','harga_po'].includes(f)).map(f=>{
      const it=d.rows.find(r=>!r.item.stok&&!r.item.alih)?.item||d.rows[0].item;
      const nm={spek:'Spek',deadline:'Deadline',kat:'Kategori'}[f];
      return `<div style="font-size:10px;color:var(--t3)">${nm}: <s>${_psE(it[f]||'—')}</s> → ${_psE(d.sheet[f]||'—')}</div>`;}).join(''):'';
    const catatan=[];
    if(d.inv.length)catatan.push(`<span style="color:var(--wt)">sudah ada ${_psE(d.inv.join(', '))} — invoice tidak ikut berubah${d.jenis==='ubah'&&d.beda.includes('harga_po')?'; harga PO berubah → margin berubah':''}</span>`);
    if(d.jenis==='hilang'&&!d.manual)catatan.push(d.berat?'akan ditandai batal':'akan dihapus dari PO');
    if(d.jenis==='ubah'&&d.qtyBaru!=null&&d.rows.length>1)catatan.push(`${d.rows.length} baris di SIMS (split/stok) — selisih ${fq(d.qtySheet-d.qtySims)} dikenakan ke baris terakhir`);
    if(d.manual)catatan.push(`<span style="color:var(--dn)">${_psE(d.manual)}</span>`);
    const bisa=d.jenis!=='sama'&&!d.manual;
    return`<tr style="background:${bg}">
      <td style="width:26px">${bisa?`<input type="checkbox" ${d.pilih?'checked':''} onchange="psPilih(${i},this.checked)">`:''}</td>
      <td><span class="tag" style="border:1px solid ${bd};font-size:10px">${lbl}</span></td>
      <td><div style="font-weight:600;font-size:12px">${_psE(d.nama)}</div>${lain}${catatan.length?`<div style="font-size:10px;margin-top:2px">${catatan.join(' · ')}</div>`:''}</td>
      <td style="font-family:var(--mn);font-size:11px;white-space:nowrap">${_psE(d.satuan)}</td>
      <td style="font-family:var(--mn);font-size:11px;text-align:right;white-space:nowrap">${q.beda&&d.jenis==='ubah'?`<s style="color:var(--t3)">${q.a}</s> → <strong>${q.b}</strong>`:d.jenis==='hilang'?q.a:q.b}</td>
      <td style="font-family:var(--mn);font-size:11px;text-align:right;white-space:nowrap">${h.beda?`<s style="color:var(--t3)">${h.a}</s> → <strong>${h.b}</strong>`:d.jenis==='hilang'?h.a:h.b}</td>
    </tr>`;
  };
  let html=`<div style="font-size:12px;margin-bottom:8px;padding:6px 9px;background:var(--s2);border-radius:var(--r)">
    Sheet: <strong>${_psE(S.title)}</strong> · tab ${_psE(S.tab)}${S.no?` · No ${_psE(S.no)}`:''}${S.ket?`<div style="color:var(--t3);font-size:11px">${_psE(S.ket)}</div>`:''}
    ${po&&S.no&&po.catatan&&!po.catatan.includes(S.no.split('/')[0]+'/')?`<div style="color:var(--dn);font-size:11px;margin-top:3px">⚠ Nomor di sheet (${_psE(S.no)}) tidak terlihat di catatan PO ini — pastikan link sheet benar.</div>`:''}
  </div>
  <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:12px;margin-bottom:8px;align-items:center">
    <span>+${cnt.tambah} baru</span><span>${cnt.ubah} berubah</span><span>${cnt.hilang} tidak ada di sheet</span><span style="color:var(--t3)">${cnt.sama} sama</span>
    <label style="margin-left:auto;font-size:11px;display:flex;gap:4px;align-items:center"><input type="checkbox" ${S.showSama?'checked':''} onchange="_psState.showSama=this.checked;psRender()"> tampilkan yang sama</label>
  </div>`;
  if(!cnt.tambah&&!cnt.ubah&&!cnt.hilang)html+=`<div style="padding:10px;font-size:13px;color:var(--ac)">✓ PO di SIMS sudah sama dengan spreadsheet (${S.diff.length} item, ${sheetHari.length} hari).</div>`;
  const tglHari=h=>(typeof parseDeadline==='function'&&parseDeadline(h))||'9999'+h;
  [...perHari.entries()].sort((a,b)=>tglHari(a[0]).localeCompare(tglHari(b[0]))).forEach(([hari,list])=>{
    html+=`<div style="font-size:11px;font-weight:600;margin:10px 0 4px;color:var(--t2)">${_psE(hari)}</div>
    <div style="overflow-x:auto"><table class="tbl" style="width:100%;table-layout:fixed;min-width:560px"><colgroup><col style="width:30px"><col style="width:150px"><col><col style="width:60px"><col style="width:100px"><col style="width:150px"></colgroup><thead><tr><th></th><th></th><th>Item</th><th>Sat</th><th style="text-align:right">Qty</th><th style="text-align:right">Harga</th></tr></thead><tbody>${list.map(baris).join('')}</tbody></table></div>`;
  });
  if(S.lewat&&S.lewat.length)html+=`<details style="margin-top:8px;font-size:11px;color:var(--t3)"><summary>${S.lewat.length} baris sheet dilewati (bukan item)</summary>${S.lewat.slice(0,30).map(l=>`<div>Baris ${l.baris}: ${_psE(l.nama)} — ${_psE(l.qty)}${l.alasan?' ('+_psE(l.alasan)+')':''}</div>`).join('')}</details>`;
  document.getElementById('ps-hasil').innerHTML=html;
  _psSaveBtn();
}

function psPilih(i,v){if(_psState&&_psState.diff&&_psState.diff[i]){_psState.diff[i].pilih=v;_psSaveBtn();}}

function _psSaveBtn(){
  const b=document.getElementById('ps-save-btn');if(!b)return;
  const n=_psState&&_psState.diff?_psState.diff.filter(d=>d.pilih&&d.jenis!=='sama'&&!d.manual).length:0;
  b.disabled=!n;b.textContent=n?`Terapkan ${n} perubahan`:'Terapkan';
}

function savePoSync(){
  const S=_psState;if(!S||!S.diff)return;
  if(typeof _dataLoaded!=='undefined'&&!_dataLoaded){showToast('Data SIMS belum selesai dimuat — tunggu sebentar.',true);return;}
  const pilih=S.diff.filter(d=>d.pilih&&d.jenis!=='sama'&&!d.manual);
  if(!pilih.length){showToast('Tidak ada perubahan yang dicentang.',true);return;}
  const pos=getPOs();const po=pos.find(p=>p.id===S.poId);if(!po)return;
  const tgl=today(),by=getUserProfile().nama;
  const alasan='Disamakan dengan spreadsheet'+(S.no?' '+S.no:'');
  const changes=[],hapusIds=new Set();
  const byId=new Map(po.items.map(it=>[it.id,it]));
  let nT=0,nU=0,nH=0,nB=0;
  pilih.forEach(d=>{
    if(d.jenis==='tambah'){
      const s=d.sheet;
      const it={id:_newItemId(),hari:s.hari,kat:s.kat,nama:s.nama,satuan:s.satuan,qty:s.qty,harga_po:s.harga,spek:s.spek,deadline:s.deadline,
        tipe_kirim:'fresh',harga_vendor:0,vendor:'',nota_key:null,status_kirim:'belum',tgl_kirim:'',tgl_diterima:'',retur:null};
      po.items.push(it);nT++;
      changes.push({nama:s.nama,qty_lama:0,qty_baru:s.qty,harga_lama:0,harga_baru:s.harga,alasan:alasan+' — item baru ('+s.hari+')'});
    }else if(d.jenis==='ubah'){
      const s=d.sheet;
      const rows=d.rows.map(r=>byId.get(r.item.id)).filter(Boolean);
      const edit=rows.filter(it=>!it.stok&&!it.alih);
      const main=byId.get(d.mainId);
      const hargaLama=main?main.harga_po:(edit[0]||{}).harga_po;
      const qtyLama=d.qtySims;
      if(d.beda.includes('qty')&&main)main.qty=d.qtyBaru;
      edit.forEach(it=>{
        if(d.beda.includes('harga_po'))it.harga_po=s.harga;
        if(d.beda.includes('spek'))it.spek=s.spek;
        if(d.beda.includes('deadline'))it.deadline=s.deadline;
        if(d.beda.includes('kat'))it.kat=s.kat;
      });
      nU++;
      const lain=d.beda.filter(f=>!['qty','harga_po'].includes(f)).map(f=>({spek:'spek',deadline:'deadline',kat:'kategori'}[f]));
      changes.push({nama:d.nama,qty_lama:qtyLama,qty_baru:d.beda.includes('qty')?d.qtySheet:qtyLama,harga_lama:hargaLama,harga_baru:d.beda.includes('harga_po')?s.harga:hargaLama,
        alasan:alasan+' ('+d.hari+(lain.length?'; '+lain.join(', ')+' diperbarui':'')+')'});
    }else if(d.jenis==='hilang'){
      d.rows.forEach(r=>{
        const it=byId.get(r.item.id);if(!it||it.stok||it.alih)return;
        if(d.berat){it.batal={tgl,alasan,by};nB++;
          changes.push({nama:it.nama,qty_lama:it.qty,qty_baru:it.qty,harga_lama:it.harga_po,harga_baru:it.harga_po,alasan:'Item dibatalkan: '+alasan+' ('+it.hari+')'});}
        else{hapusIds.add(it.id);nH++;
          changes.push({nama:it.nama,qty_lama:it.qty,qty_baru:0,harga_lama:it.harga_po,harga_baru:0,alasan:'Item dihapus: '+alasan+' ('+it.hari+')'});}
      });
    }
  });
  if(hapusIds.size)po.items=po.items.filter(i=>!hapusIds.has(i.id));
  if(!po.revisions)po.revisions=[];
  po.revisions.push({tgl,changes});
  po.sheet={url:S.sid.url,id:S.sid.id,gid:S.sid.gid};
  po.sheet_sync={tgl,by,no:S.no||''};
  setPOs(pos);
  invalidatePO(po.id);
  const ring=[nT&&nT+' baru',nU&&nU+' diubah',nH&&nH+' dihapus',nB&&nB+' dibatalkan'].filter(Boolean).join(', ');
  addLog('sync_po_sheet','Update PO dari spreadsheet','po',po.id,po.no,ring+(S.no?' · '+S.no:''));
  _psState=null;
  closeModal('modal-update-po');
  showToast('PO disamakan: '+ring);
  showDetail(po.id);
}

// ===== PO BARU DARI SPREADSHEET (Input PO Baru → tab "Dari spreadsheet") =====
// Mengisi importedItems (dipakai savePO untuk tab non-manual) + No. PO,
// tanggal, dapur, catatan, link sheet. Konvensi mengikuti PO yang sudah ada:
// No = prefix PO bahan baku terakhir (mis. PO-BB-KLU-) + DDMMYY dari "Waktu :",
// catatan = "<No sheet> — PO untuk <rentang dari Ket>", dapur = dapur PO terakhir.
function _psPoBaruMeta(parsed,pos){
  const bb=(pos||[]).filter(p=>(p.jenis||'bahan_baku')==='bahan_baku').sort((a,b)=>String(a.created||a.date).localeCompare(String(b.created||b.date)));
  const last=bb[bb.length-1];
  const tgl=(typeof parseDeadline==='function'&&parseDeadline(parsed.waktu))||'';
  let no='';
  if(tgl&&last&&/\d{6}$/.test(last.no))no=last.no.replace(/\d{6}$/,'')+tgl.slice(8,10)+tgl.slice(5,7)+tgl.slice(2,4);
  const rentang=(parsed.ket||'').replace(/^po\s*untuk\s*(tgl|tanggal)?\.?\s*/i,'').replace(/\s*-\s*/g,' – ').replace(/\s+/g,' ').trim();
  const catatan=[parsed.no,rentang?'PO untuk '+rentang:''].filter(Boolean).join(' — ');
  return{no,tgl,dapur:last?last.dapur:'',catatan};
}

async function psBacaBaru(){
  const box=document.getElementById('psb-prev');
  const sid=_psSheetId(document.getElementById('psb-link').value.trim());
  if(!sid){box.innerHTML='<p style="color:var(--dn);font-size:12px">Link tidak dikenali. Contoh: https://docs.google.com/spreadsheets/d/…/edit?gid=…</p>';return;}
  const btn=document.getElementById('psb-btn');btn.disabled=true;btn.textContent='Membaca…';
  box.innerHTML='<p style="font-size:12px;color:var(--t3)">Membaca spreadsheet…</p>';
  importedItems=[];document.getElementById('merged-wrap').style.display='none';document.getElementById('total-prev').style.display='none';
  try{
    const j=await _psGas({action:'read_po',sheet_id:sid.id,gid:sid.gid,po_tab:'PO Bahan Baku'});
    if(!j||!j.ok)throw new Error((j&&j.error)||'Gagal membaca.');
    const parsed=_psParse(j.values,getCats());
    if(!parsed.items.length)throw new Error('Tidak ada item terbaca di tab "'+j.tab+'".');
    const pos=getPOs();
    const meta=_psPoBaruMeta(parsed,pos);
    const set=(id,v)=>{const el=document.getElementById(id);if(el&&v)el.value=v;};
    set('in-no',meta.no);set('in-date',meta.tgl);set('in-dapur',meta.dapur);set('in-cat-po',meta.catatan);set('in-sheet-po',sid.url);
    const jenisEl=document.getElementById('in-jenis');if(jenisEl)jenisEl.value='bahan_baku';
    importedItems=parsed.items.map(s=>({hari:s.hari,kat:s.kat,nama:s.nama,satuan:s.satuan,qty:s.qty,harga_po:s.harga,spek:s.spek,deadline:s.deadline,
      tipe_kirim:'fresh',harga_vendor:0,vendor:'',nota_key:null,status_kirim:'belum',tgl_kirim:'',tgl_diterima:'',retur:null}));
    renderMerged(importedItems);
    const perHari={};parsed.items.forEach(i=>perHari[i.hari]=(perHari[i.hari]||0)+1);
    const dup=pos.filter(p=>(meta.no&&p.no===meta.no)||(p.sheet&&p.sheet.id===sid.id&&String(p.sheet.gid||'')===String(sid.gid||'')));
    const tanpaKat=parsed.items.filter(i=>!getCats().some(c=>c.toLowerCase()===String(i.kat).toLowerCase())).length;
    box.innerHTML=`<div style="font-size:12px;padding:7px 9px;background:var(--s2);border-radius:var(--r)">
      <div><strong>${_psE(j.title)}</strong> · tab ${_psE(j.tab)}${parsed.no?' · No '+_psE(parsed.no):''}</div>
      <div style="color:var(--ac);font-family:var(--mn);margin-top:3px">${parsed.items.length} item · ${Object.keys(perHari).length} hari (${Object.entries(perHari).map(([h,n])=>_psE(h.split(',')[0])+' '+n).join(', ')})</div>
      ${!meta.no?'<div style="color:var(--wt);margin-top:3px">No. PO belum bisa dibuat otomatis (baris "Waktu :" tidak terbaca) — isi manual.</div>':''}
      ${parsed.dari?`<div style="color:var(--t3);margin-top:3px">Dari sheet: ${_psE(parsed.dari)} → dapur diisi "${_psE(meta.dapur||'-')}" (dapur PO terakhir) — ubah kalau beda.</div>`:''}
      ${tanpaKat?`<div style="color:var(--wt);margin-top:3px">${tanpaKat} item kategorinya tidak ada di master — pilih di tabel bawah.</div>`:''}
      ${parsed.lewat.length?`<div style="color:var(--t3);margin-top:3px">${parsed.lewat.length} baris bukan item dilewati.</div>`:''}
      ${dup.length?`<div style="color:var(--dn);margin-top:5px;font-weight:600">⚠ Sudah ada: ${dup.map(p=>`<a href="#" onclick="showDetail('${p.id}');return false">${_psE(p.no)}</a>`).join(', ')} — kemungkinan PO ini sudah pernah diinput. Untuk perubahan, pakai ⟳ Update PO di PO itu.</div>`:''}
    </div>`;
  }catch(e){
    box.innerHTML=`<p style="color:var(--dn);font-size:12px">${_psE(e.message)}</p>`;
  }finally{btn.disabled=false;btn.textContent='Baca';}
}
