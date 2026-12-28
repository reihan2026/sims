// Disisipkan oleh buat-pratinjau.js. ?auto=1 menjalankan alur bayar vendor di
// browser sungguhan lewat tombol yang tampil, lalu menulis LULUS/GAGAL per langkah
// (juga ke document.title). &henti=N berhenti setelah langkah N untuk tangkapan layar.
window.pratinjauAuto=async function(db,q){
  const $=id=>document.getElementById(id);
  const panel=document.createElement('div');
  panel.style.cssText='position:fixed;left:8px;top:8px;z-index:10000;pointer-events:none;background:#fff;border:1px solid #999;padding:6px 10px;font-size:11px;max-width:32vw';
  panel.innerHTML='<b id="auto-akhir">BERJALAN</b><ol id="auto-hasil" style="margin:4px 0 0;padding-left:20px"></ol>';
  document.body.appendChild(panel);

  // Benar-benar dirender: punya kotak, tidak disembunyikan, dan tidak kosong ukurannya
  const tampak=el=>{
    if(!el)return false;
    const r=el.getBoundingClientRect(),s=getComputedStyle(el);
    return r.width>0&&r.height>0&&s.visibility==='visible'&&+s.opacity>0;
  };
  const spasi=s=>s.replace(/[\u00a0\u202f]/g,' ');
  async function tunggu(f,label){
    const batas=Date.now()+15000;
    while(Date.now()<batas){const v=f();if(v)return v;await new Promise(r=>setTimeout(r,25));}
    throw new Error('Waktu habis menunggu: '+label);
  }
  let langkah=0;
  async function periksa(label,ok){
    const li=document.createElement('li');li.textContent=(ok?'LULUS':'GAGAL')+' - '+label;
    li.style.color=ok?'green':'red';$('auto-hasil').appendChild(li);
    if(!ok)throw new Error(label);
    if(++langkah===+q.get('henti')){$('auto-akhir').textContent=document.title='BERHENTI di langkah '+langkah;await new Promise(()=>{});}
  }
  const pemicu=id=>[...document.querySelectorAll('#page-inv-vendor button')].find(b=>(b.getAttribute('onclick')||'')==="openBayarInvV('"+id+"')"&&tampak(b));
  const simpan=()=>$('bayar-invv-save'),status=()=>$('bayar-invv-status');
  const isi=o=>Object.entries(o).forEach(([k,v])=>{const el=$('bayar-invv-'+k);el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));});
  const isianSama=o=>Object.entries(o).every(([k,v])=>tampak($('bayar-invv-'+k))&&$('bayar-invv-'+k).value===v);
  const terbuka=()=>tampak($('modal-bayar-invv'));
  const tenang=()=>!_saving&&_dirty.size===0;
  const inv=id=>db.isi('sims/data').invv.find(v=>v.id===id);
  const jumlah=id=>inv(id).payments.reduce((s,p)=>s+p.jumlah,0);
  const audit=id=>db.isi('sims/data').log.filter(l=>l.action==='bayar_invv'&&l.ref_id===id).length;

  // Pengguna lain melunasi invoice langsung di db tiruan
  const penggunaLain=id=>db.runTransaction(async tx=>{
    const ref=db.collection('sims').doc('data'),d=(await tx.get(ref)).data(),v=d.invv.find(x=>x.id===id);
    v.payments.push({id:'LAIN_'+id,jumlah:v.total,tgl:today(),rek_id:'R1',catatan:'pengguna lain'});v.bayar_status='lunas';
    tx.set(ref,{invv:d.invv,simpan_rev:(d.simpan_rev||0)+1},{mergeFields:['invv','simpan_rev']});
  });

  try{
    await tunggu(()=>pemicu('V1'),'tombol Rekam bayar');
    await periksa('tombol pemicu "Rekam bayar" tampil di kartu invoice',pemicu('V1').textContent.trim()==='Rekam bayar');
    pemicu('V1').click();await tunggu(terbuka,'modal bayar');
    const LABEL={jml:'Jumlah bayar (Rp)',tgl:'Tanggal bayar',rek:'Sumber rekening / dana',cat:'Catatan'};
    await periksa('empat field dan labelnya tampil, tombol simpan aktif',tampak(simpan())&&!simpan().disabled
      &&Object.entries(LABEL).every(([k,l])=>{const f=$('bayar-invv-'+k),lb=f.closest('.fg').querySelector('.lbl');return tampak(f)&&tampak(lb)&&lb.textContent.trim()===l;}));

    // Commit masuk, jawabannya hilang
    const A={jml:'40000',tgl:today(),rek:'R1',cat:'cicilan uji'};
    isi(A);await tunggu(tenang,'simpanan latar selesai');
    db.gagal='sesudah';db.sisa=1;simpan().click();
    await periksa('status "Menyimpan" tampil, tombol simpan terkunci',tampak(status())&&/Menyimpan pembayaran/.test(status().textContent)&&simpan().disabled);
    await tunggu(()=>/Belum terkonfirmasi/.test(status().textContent),'status gagal');
    await periksa('gagal: status tampil di form, semua isian bertahan, tombol "Coba simpan lagi" aktif',terbuka()&&tampak(status())&&isianSama(A)&&!simpan().disabled&&simpan().textContent==='Coba simpan lagi');
    simpan().click();await tunggu(()=>!terbuka(),'form tertutup setelah retry');
    await periksa('retry sukses: form tertutup, satu pembayaran dan satu audit',inv('V1').payments.length===1&&jumlah('V1')===40000&&audit('V1')===1);

    // Pengguna lain melunasi saat form terbuka
    (await tunggu(()=>pemicu('V2'),'tombol V2')).click();await tunggu(terbuka,'modal V2');
    const B={jml:'250000',tgl:today(),rek:'R1',cat:'pelunasan uji'};
    isi(B);await tunggu(tenang,'simpanan latar selesai');await penggunaLain('V2');
    for(const ke of['pertama','ulang tanpa mengubah isian']){
      simpan().click();await tunggu(()=>!simpan().disabled,'jawaban penolakan');
      await periksa('bayar '+ke+' ditolak: alasan tampil, isian bertahan, tidak ganda',tampak(status())&&/Tidak disimpan/.test(status().textContent)&&isianSama(B)
        &&inv('V2').payments.length===1&&jumlah('V2')===250000&&audit('V2')===0);
    }
    [...document.querySelectorAll('#modal-bayar-invv button')].find(b=>b.textContent==='Batal').click();
    await tunggu(tenang,'simpanan latar selesai');

    nav('cashflow');
    const met=l=>{const m=[...document.querySelectorAll('#cf-met .met')].find(x=>x.querySelector('.ml').textContent===l);return tampak(m)&&spasi(m.querySelector('.mv').textContent);};
    await periksa('Cashflow: utang Rp 130.000, sudah bayar Rp 290.000',met('Utang vendor')==='Rp 130.000'&&met('Sudah bayar')==='Rp 290.000');
    nav('rekening');
    const pakai=document.querySelector('#rek-tbody td.num.a .rek-val');
    await periksa('Rekening: pemakaian Rp 290.000',tampak(pakai)&&spasi(pakai.textContent)==='Rp 290.000');
    $('auto-akhir').textContent=document.title='LULUS';
  }catch(e){$('auto-akhir').textContent='GAGAL: '+e.message;document.title='GAGAL';}
};
