// preview.html?kasus=alur : alur lintas peran di browser dengan js/bgn.js asli,
// PDF sintetis asli (pdf-lib) dan db memori. &auto=1 menjalankan semua langkah lewat
// tombol yang tampil dan menulis LULUS/GAGAL. Tidak menguji Firestore rules.
(function(){
  if(_kasus!=='alur')return;
  const $=id=>document.getElementById(id);
  const catatan=[],unduhan=[];
  window.db=MEMORI.buat();window.firebase=MEMORI.firebase;

  const panel=document.createElement('div');
  panel.innerHTML='<div class="bg" style="margin:8px 0">'
    +['dapur','tim','pemilik'].map(p=>'<button class="btn bsm" data-peran="'+p+'">Jadi '+p+'</button>').join(' ')
    +' <label style="font-size:12px"><input type="checkbox" id="alur-selisih" checked> dengan selisih</label>'
    +' <button class="btn bsm" id="alur-empat">Unggah 4 PDF sintetis</button>'
    +' <button class="btn bsm" id="alur-lpdh">Unggah ulang LPDH</button></div>'
    +'<b id="alur-peran"></b><ol id="alur-hasil" style="font-size:13px"></ol>';
  $('pilih').after(panel);
  // Di atas modal supaya pesan penolakan ikut terlihat di tangkapan layar
  const kotak=document.createElement('pre');
  kotak.id='alur-catatan';kotak.style.cssText='position:fixed;left:8px;bottom:8px;z-index:300;pointer-events:none;background:#222;color:#fff;padding:6px 10px;margin:0;font-size:11px;max-width:70vw;white-space:pre-wrap';
  document.body.appendChild(kotak);
  function catat(m){catatan.push(String(m));kotak.textContent=catatan.slice(-5).join('\n');}
  window.alert=catat;

  // ----- PDF sintetis: tata letak mengikuti yang dibaca parser di js/bgn.js -----
  async function pdf(jenis,selisih){
    const L=await _bPdfLib(),dok=await L.PDFDocument.create(),font=await dok.embedFont(L.StandardFonts.Helvetica);
    const hal=dok.addPage([842,595]),P=FX.parsed(jenis),rp=n=>n.toLocaleString('id-ID');
    const tulis=(s,x,y)=>hal.drawText(String(s),{x,y,size:10,font});
    const tgl='15 Januari 2030';
    if(jenis==='spm_bb'||jenis==='spm_ops'){
      const r=P.rows[0],kolom=[40,80,160,330,420,530,690];
      const baris=(isi,y)=>isi.forEach((s,i)=>tulis(s,kolom[i],y));
      tulis('SURAT PERINTAH MEMBAYAR',320,540);tulis('Nomor : '+P.nomor,320,520);
      baris(['No.','Tanggal','Uraian','Bank','No.Rekening','Nama Pemilik','Jumlah'],470);
      baris([r.no,r.tanggal,jenis==='spm_bb'?'Bahan baku sintetis':'Operasional sintetis',r.bank,r.rek,r.nama,rp(r.jumlah)],445);
      tulis('Total',530,420);tulis(rp(P.total+(selisih?1:0)),690,420);
      tulis('Jakarta, '+tgl,600,220);
    }else if(jenis==='kuitansi'){
      ['KUITANSI','No : '+P.nomor,'Sudah terima dari : Dapur Sintetis','Uang sejumlah : '+P.terbilang,
        'Untuk Pembayaran : Insentif fasilitas '+tgl+' dengan PM '+P.pm,'Rp '+rp(P.jumlah)+',00','Jakarta, '+tgl]
        .forEach((s,i)=>tulis(s,60,540-i*25));
    }else{
      ['Laporan Penggunaan Dana Harian','ID SPPG : '+P.id_sppg,'Tanggal pelayanan '+tgl,'Penerima manfaat '+rp(P.pm),
        'Belanja bahan baku '+rp(P.bb),'Biaya operasional '+rp(P.ops),'Insentif dihitung '+rp(P.ins_hitung),
        'Insentif dibayarkan '+rp(P.ins_bayar),'Saldo akhir '+rp(P.saldo),'Usulan top up '+rp(P.topup),'Hasil daftar periksa: '+P.periksa]
        .forEach((s,i)=>tulis(s,60,540-i*25));
    }
    tulis(FX.CFG.settings.nama_ttd,600,120);
    return new File([await dok.save()],jenis+'.pdf',{type:'application/pdf'});
  }
  // Lewat input file milik aplikasi, termasuk handler onchange-nya
  async function unggah(daftar,selisih){
    const dt=new DataTransfer();
    for(const j of daftar)dt.items.add(await pdf(j,selisih&&j==='spm_bb'));
    const el=$('bgn-file');el.files=dt.files;el.dispatchEvent(new Event('change'));
  }
  function gambarTtd(){
    const c=document.createElement('canvas');c.width=300;c.height=120;const g=c.getContext('2d');
    g.lineWidth=5;g.strokeStyle='#123a8c';g.beginPath();g.moveTo(15,90);g.bezierCurveTo(90,-40,110,170,170,50);g.lineTo(285,75);g.stroke();
    return{png:c.toDataURL('image/png'),w:300,h:120};
  }
  function jadi(p){
    const m=$('bgn-modal');if(m)m.remove();
    _currentUser=FX.ORANG[p];$('alur-peran').textContent='Peran aktif: '+p;
    Object.keys(_bFileCache).forEach(k=>{delete _bFileCache[k];}); // unduhan harus dari db, bukan sisa pemilik
    Object.assign(_bg,{mode:p==='dapur'?'dapur':'tim',ttd:null,ttdUid:null,preview:null,day:null,dayFor:null,busy:'',err:''});
    return renderBgn();
  }

  // Kopra tidak dimuat di sini: acuan sintetis yang sudah tersimpan dipakai ulang
  bgnSyncAcuan=async tgl=>(await _bRefHari(tgl).get()).data().acuan;
  const unduhAsli=_bUnduhFile;
  _bUnduhFile=(b,nama)=>{unduhan.push({b,nama});catat('Unduh: '+nama+' ('+b.size+' byte)');unduhAsli(b,nama);};
  panel.querySelectorAll('[data-peran]').forEach(b=>{b.onclick=()=>jadi(b.dataset.peran);});
  const gagalUnggah=e=>catat('Gagal: '+e.message);
  $('alur-empat').onclick=()=>unggah(FX.JENIS,$('alur-selisih').checked).catch(gagalUnggah);
  $('alur-lpdh').onclick=()=>unggah(['lpdh'],false).catch(gagalUnggah);

  // ----- Otomatis -----
  const tombol=x=>[...document.querySelectorAll('#bgn-root button,#bgn-modal button')].find(b=>(b.getAttribute('onclick')||'').includes(x)&&b.getClientRects().length);
  const teks=x=>$('bgn-root').innerText.toLowerCase().includes(x.toLowerCase());
  async function tunggu(f,label){
    const batas=Date.now()+30000;
    while(Date.now()<batas){const v=await f();if(v)return v;await new Promise(r=>setTimeout(r,100));}
    throw new Error('Waktu habis menunggu: '+label+'. Catatan terakhir: '+(catatan.at(-1)||'-'));
  }
  function periksa(label,ok){
    const li=document.createElement('li');li.textContent=(ok?'LULUS':'GAGAL')+' - '+label;li.style.color=ok?'green':'red';$('alur-hasil').appendChild(li);
    if(!ok)throw new Error(label);
  }
  const hari=()=>_bg.day||{};
  const tanpaPersetujuan=()=>!tombol('bgnSiapkanTtd')&&!tombol('bgnTolak');
  async function otomatis(){
    window.prompt=()=>'perbaiki LPDH';
    await jadi('dapur');await tunggu(()=>tombol('bgn-file'),'tombol upload dapur');
    await unggah(FX.JENIS,true);
    await tunggu(()=>FX.JENIS.every(j=>hari().docs&&hari().docs[j])&&!_bg.busy,'empat dokumen');
    periksa('dapur: empat PDF terunggah dan dikenali, status Ada selisih',teks('Ada selisih'));
    periksa('dapur: tidak ada tombol persetujuan',tanpaPersetujuan());

    await jadi('tim');await tunggu(()=>hari().docs&&tombol('bgn-file'),'halaman tim');
    periksa('tim: ada upload, tidak ada tombol persetujuan',tanpaPersetujuan());

    await jadi('pemilik');await tunggu(()=>tombol('bgnSiapkanTtd'),'tombol persetujuan pemilik');
    periksa('pemilik: tombol setujui dan tolak tampil',!!tombol('bgnTolak'));
    tombol('bgnSiapkanTtd').click();
    await tunggu(()=>$('bgn-alasan-selisih'),'modal selisih');
    await tunggu(()=>FX.JENIS.every(j=>$('bgn-cv-'+j).width!==300),'empat halaman PDF dirender');
    periksa('pemilik: modal selisih menampilkan kolom alasan dan empat halaman PDF',$('bgn-alasan-selisih').getClientRects().length>0);
    tombol('bgnSimpanTtd').click();
    await tunggu(()=>catatan.some(c=>c.startsWith('Tulis alasan')),'penolakan alasan kosong');
    periksa('pemilik: alasan kosong ditolak, modal tetap terbuka, belum disetujui',!!$('bgn-modal')&&!(await _bRefHari(FX.TGL).get()).data().approved);
    $('bgn-alasan-selisih').value='alasan sintetis';tombol('bgnSimpanTtd').click();
    await tunggu(()=>!$('bgn-modal')&&_bDisetujui(hari()),'persetujuan tersimpan');
    periksa('pemilik: persetujuan dengan alasan tersimpan',hari().approved.selisih.alasan==='alasan sintetis');

    await jadi('dapur');await tunggu(()=>tombol('bgnUnduhSemua'),'tombol unduh dapur');
    periksa('dapur: alasan selisih terlihat, tetap tanpa tombol persetujuan',teks('alasan sintetis')&&tanpaPersetujuan());
    tombol('bgnUnduhSemua').click();await tunggu(()=>unduhan.length===4,'empat unduhan');
    const kepala=await Promise.all(unduhan.map(u=>u.b.slice(0,5).text()));
    periksa('dapur: empat PDF bertanda tangan terunduh',kepala.every(k=>k==='%PDF-')&&unduhan.every(u=>u.nama.endsWith(' - TTD.pdf')));

    await unggah(['lpdh'],false);await tunggu(()=>hari().docs.lpdh.versi===2&&!_bg.busy,'LPDH versi 2');
    periksa('dapur: unggah ulang menggugurkan persetujuan dan unduhan',!tombol('bgnUnduhSemua'));

    await jadi('pemilik');(await tunggu(()=>tombol('bgnTolak'),'tombol tolak')).click();
    await tunggu(()=>_bTolakAktif(hari()),'penolakan');
    await jadi('dapur');await tunggu(()=>hari().docs&&tombol('bgn-file'),'halaman dapur');
    periksa('dapur: catatan penolakan terlihat',teks('perbaiki LPDH'));
  }

  (async()=>{
    await db.collection('sims').doc('bgn_ttd_'+FX.ORANG.pemilik.uid).set(gambarTtd());
    await _bRefHari(FX.TGL).set({tgl:FX.TGL,acuan:FX.acuan()});
    if(_q.get('auto')!=='1'){await jadi(_peran);return;}
    try{await otomatis();document.title='LULUS';}
    catch(e){document.title='GAGAL';catat('GAGAL: '+e.message);}
    const h=document.createElement('p');h.id='alur-akhir';h.innerHTML='<b>'+document.title+'</b>';$('alur-hasil').after(h);
  })();
})();
