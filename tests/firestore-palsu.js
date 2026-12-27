// Firestore tiruan di memori + data sintetis untuk uji restore. Tidak ada
// koneksi jaringan dan tidak ada data nyata. Dipakai restore.test.js (Node) dan
// restore-ui.html (browser).
const salinSintetis=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));

// Kait kegagalan:
//   fake.saatSet(id,isi,ke) → 'tolak' | 'gantung' | 'simpan-lalu-tolak' | undefined
//   fake.saatGet(id,isi)    → 'tolak' | {isi} (isi pengganti) | undefined
//   fake.saatTransaksi()    → promise yang ditunggu sebelum transaksi di-commit
//   fake.saatDengar(id)     → 'tolak' supaya onSnapshot memanggil callback galat
function buatFirestorePalsu(awal){
  const dok=new Map(Object.entries(salinSintetis(awal||{}))),versi=new Map();
  const jurnal=[],pendengar=[],hitung={};
  const galat=()=>Object.assign(new Error('ditolak server tiruan'),{code:'permission-denied'});
  const snap=(id,isi)=>({exists:isi!==undefined,data:()=>salinSintetis(isi),metadata:{hasPendingWrites:false,fromCache:false},id});
  const siar=id=>pendengar.filter(p=>p.id===id).forEach(p=>Promise.resolve().then(()=>{if(!p.mati)p.cb(snap(id,dok.get(id)));}));
  const peta=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
  const gabung=(lama,v,dalam)=>{
    // merge:true menggabungkan map sampai ke dalam; mergeFields menimpa utuh
    if(dalam&&peta(v)&&!v.__union&&peta(lama)){const o={...lama};Object.keys(v).forEach(k=>{o[k]=gabung(lama[k],v[k],true);});return o;}
    if(!v||!v.__union)return salinSintetis(v);
    const out=[...(Array.isArray(lama)?lama:[])],ada=new Set(out.map(x=>JSON.stringify(x)));
    v.__union.forEach(x=>{const s=JSON.stringify(x);if(!ada.has(s)){ada.add(s);out.push(salinSintetis(x));}});
    return out;
  };
  const terapkan=(id,isi,opsi)=>{
    const lama=dok.get(id)||{},baru=opsi?{...lama}:{};
    (opsi&&opsi.mergeFields||Object.keys(isi)).forEach(k=>{baru[k]=gabung(lama[k],isi[k],!!(opsi&&opsi.merge));});
    dok.set(id,baru);versi.set(id,(versi.get(id)||0)+1);siar(id);
  };
  // Optimistis seperti Firestore: diulang kalau dokumen yang dibaca sudah berubah
  const runTransaction=async fn=>{
    for(let i=0;i<5;i++){
      const baca=new Map(),aksi=[];
      const hasil=await fn({
        async get(ref){jurnal.push({op:'get',id:ref.id,sumber:'transaksi'});baca.set(ref.id,versi.get(ref.id)||0);return snap(ref.id,dok.get(ref.id));},
        set(ref,isi,opsi){aksi.push([ref.id,salinSintetis(isi),opsi]);}
      });
      if(fake.saatTransaksi)await fake.saatTransaksi();
      if([...baca].some(([id,v])=>(versi.get(id)||0)!==v))continue;
      for(const [id,isi,opsi] of aksi){
        hitung[id]=(hitung[id]||0)+1;
        const h=fake.saatSet&&fake.saatSet(id,isi,hitung[id]);
        jurnal.push({op:'set',id,hasil:h||'ok',transaksi:true});
        if(h==='tolak')throw galat();
        if(h==='gantung')return new Promise(()=>{});
        terapkan(id,isi,opsi);
        if(h==='simpan-lalu-tolak')throw galat();
      }
      return hasil;
    }
    throw galat();
  };
  const fake={dok,jurnal,saatSet:null,saatGet:null,saatTransaksi:null,saatDengar:null,
    // Dokumen koleksi selain "sims" dikenali sebagai "koleksi/id" di dok, jurnal, dan kait
    db:{runTransaction,collection:kol=>({
      listDocuments:async()=>[...dok.keys()].map(k=>k.includes('/')?k.split('/'):['sims',k]).filter(x=>x[0]===kol).map(x=>({id:x[1]})),
      doc:(nama,id=kol==='sims'?nama:kol+'/'+nama)=>({id,
      async get(opsi){
        jurnal.push({op:'get',id,sumber:opsi&&opsi.source});
        const h=fake.saatGet&&fake.saatGet(id,salinSintetis(dok.get(id)));
        if(h==='tolak')throw galat();
        return snap(id,h&&h.isi?h.isi:dok.get(id));
      },
      async set(isi,opsi){
        hitung[id]=(hitung[id]||0)+1;
        const h=fake.saatSet&&fake.saatSet(id,isi,hitung[id]);
        jurnal.push({op:'set',id,hasil:h||'ok'});
        if(h==='tolak')throw galat();
        if(h==='gantung')return new Promise(()=>{});
        terapkan(id,isi,opsi);
        if(h==='simpan-lalu-tolak')throw galat();
      },
      onSnapshot(_opsi,cb,gagal){
        if(fake.saatDengar&&fake.saatDengar(id)==='tolak'){Promise.resolve().then(()=>gagal(galat()));return()=>{};}
        const p={id,cb,mati:false};pendengar.push(p);Promise.resolve().then(()=>{if(!p.mati)cb(snap(id,dok.get(id)));});return()=>{p.mati=true;};}
    })})},
    firebase:{firestore:{FieldValue:{arrayUnion:(...a)=>({__union:a})}}}
  };
  return fake;
}

const _logSintetis=(id,tgl)=>({id,tgl,time:'08:00:00',user:'Penguji',action:'uji',label:'Uji '+id});
function serverSintetis(){
  return{
    data:{
      po:[{id:'P9',no:'PO-UJI-9',date:'2026-02-01',dapur:'Dapur Contoh',items:[{id:'I9',nama:'Contoh C',qty:1}]}],
      invv:[],invd:[],pov:[],rek:[{id:'R1',nama:'Kas Contoh'}],vendor_saya:[],
      master:{dapur:[{nama:'Dapur Contoh'}],vendor:[{nama:'Vendor Contoh'}]},
      log:[_logSintetis('S1','2026-02-01')],periode:[],users:{},
      arsip_ringkas:{'2026-01':{po:[{id:'PX',no:'PO-UJI-X',date:'2026-01-02',dapur:'Dapur Contoh'}],kons_ver:'kv-server',kons_n:1}},
      arsip_idx:[{periode:'2026-01',po_cnt:1}],ctr_invv:0,ctr_invd:0,ctr_pov:0
    },
    'akons_2026-01':{periode:'2026-01',ver:'kv-server',rows:[{nama:'Baris server',qty:1}],n:1},
    'log_2026-01':{bulan:'2026-01',entries:[_logSintetis('LA1','2026-01-05')]},
    log_idx:{bulan:['2026-01']}
  };
}
function backupSintetis(){
  return{
    ver:'8',exported:'2026-01-31T03:00:00.000Z',
    po:[{id:'P1',no:'PO-UJI-1',date:'2026-01-20',dapur:'Dapur Contoh',items:[{id:'I1',nama:'Contoh A',qty:2,harga_po:700}]},
      {id:'P2',no:'PO-UJI-2',date:'2026-01-25',dapur:'Dapur Contoh',items:[]}],
    invv:[{id:'V1',no:'INV-V-001',po_id:'P1',vendor:'Vendor Contoh',tgl:'2026-01-21',total:1000,bayar_status:'lunas',items:[{nama:'Contoh A',idx:0}],payments:[{jumlah:1000,rek_id:'R1',tgl:'2026-01-21'}],returs:[],cashbacks:[]}],
    invd:[{id:'D1',no:'INV-D-001',po_id:'P1',dapur:'Dapur Contoh',type:'markup',tgl:'2026-01-22',total:1400,terima_status:'belum',items:[{nama:'Contoh A',invv_id:'V1'}],payments:[]}],
    pov:[],rek:[{id:'R1',nama:'Kas Contoh'}],vendor_saya:[],
    master:{dapur:[{nama:'Dapur Contoh'}],vendor:[{nama:'Vendor Contoh'}]},
    log:[_logSintetis('L1','2026-01-30')],periode:[{id:'T1',nama:'Periode Uji',po_ids:['P1']}],users:{},
    arsip_ringkas:{'2026-01':{po:[{id:'PX',no:'PO-UJI-X',date:'2026-01-02',dapur:'Dapur Contoh'}],kons_ver:'kv-backup',kons_n:2}},
    arsip_idx:[{periode:'2026-01',po_cnt:1}],ctr_invv:1,ctr_invd:1,ctr_pov:0,
    akons:{'2026-01':{periode:'2026-01',ver:'kv-backup',rows:[{nama:'Baris backup 1',qty:1},{nama:'Baris backup 2',qty:2}],n:2}},
    log_lama:{'2026-01':[_logSintetis('LA1','2026-01-05'),_logSintetis('LA2','2026-01-06')],'2025-12':[_logSintetis('LB1','2025-12-10')]}
  };
}
// Server lengkap: satu PO aktif, satu PO arsip + nota, satu batch Kopra, satu hari
// BGN. Isi PDF tiruan "abc" (dua potong) dan "hello world" (bertanda tangan)
// dipakai karena SHA-256-nya vektor uji yang umum. Teks RAHASIA dan TTD-PRIBADI
// menandai isi yang tidak boleh muncul di backup biasa.
const BGN_JENIS_UJI=['spm_bb','spm_ops','kuitansi','lpdh'];
function serverLengkapSintetis(){
  const s=serverSintetis(),b=backupSintetis(),d=s.data,akhiran='ba7816bf8f01';
  Object.assign(d,{po:[{id:'P1',no:'PO-UJI-1',date:'2026-01-20',dapur:'Dapur Contoh',items:[{id:'I1',nama:'Contoh A',qty:2,harga_po:700,nota_key:'nota_I1'}]}],
    invv:[{...b.invv[0],bayar_status:'belum',payments:[{id:'B1',jumlah:400,rek_id:'R1',tgl:'2026-01-21'}],file_key:'invv_V1'}],invd:b.invd,periode:b.periode,
    vendor_saya:[{id:'M1',nama:'Mitra Contoh',paraf_ada:true}],ctr_invv:2,ctr_invd:2,
    arsip_idx:[{periode:'2026-01',po_cnt:1,invv_cnt:1,invd_cnt:1}]});
  s['sims_arsip/2026-01']={periode:'2026-01',arsip_at:'2026-01-30T00:00:00.000Z',
    po:[{id:'PX',no:'PO-UJI-X',date:'2026-01-02',dapur:'Dapur Contoh',items:[{id:'IX',nama:'Contoh X',qty:1}]}],
    invv:[{id:'VX',no:'INV-V-002',po_id:'PX',vendor:'Vendor Contoh',tgl:'2026-01-03',total:5000,bayar_status:'lunas',items:[],payments:[{id:'BX',jumlah:5000,rek_id:'R1',tgl:'2026-01-04'}],file_key:'invv_VX'}],
    invd:[{id:'DX',no:'INV-D-002',po_id:'PX',dapur:'Dapur Contoh',tgl:'2026-01-03',total:7000,terima_status:'lunas',items:[],payments:[{id:'TX',jumlah:7000,rek_id:'R1',tgl:'2026-01-05'}]}]};
  s['sims_files/nota_I1']={data:'data:image/png;base64,Tk9UQQ=='};
  s['sims_files/invv_V1']={data:'data:image/png;base64,QUtUSUY='};
  s['sims_files/invv_VX']={data:'data:application/pdf;base64,QVJTSVA='};
  s['sims_files/kop_M1']={data:'data:image/png;base64,S09Q'};
  s['sims_files/paraf_M1']={data:'data:image/png;base64,TTD-PRIBADI'};
  s.config={anthropic_key:'RAHASIA-ai'};
  s.kopra={owner_uid:'uji',owner_email:'RAHASIA@example.test',settings:{gas_url:'RAHASIA-url',gas_token:'RAHASIA-token',tab:'Monitoring VA'},remarks:[{k:'Contoh',r:'C'}],
    batches_idx:[{id:'KB1',tgl:'2026-01-05',file:'uji.txt',rows:[1,2],n:2,total:3000,status:'Terverifikasi'}]};
  s.kopra_b_KB1={id:'KB1',tgl:'2026-01-05',file:'uji.txt',txt:'isi uji',total:3000,n:2,status:'Terverifikasi',rows:[{row:1,ref:'R1',nama:'Vendor Contoh',nominal:1000},{row:2,ref:'R2',nama:'Vendor Contoh',nominal:2000}]};
  const docs={},signed={},versi={};
  BGN_JENIS_UJI.forEach(j=>{
    const key='20260105_'+j+'_v1_'+akhiran,kt='20260105_'+j+'_v1_ttd';
    docs[j]={key,n:2,nama:j+'.pdf',versi:1,sha:'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'};versi[j]=1;
    signed[j]={key:kt,n:1,sha:'b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9'};
    s['sims_files/bgn_'+key+'_0']={d:'YW',i:0,n:2};s['sims_files/bgn_'+key+'_1']={d:'Jj',i:1,n:2};
    s['sims_files/bgn_'+kt+'_0']={d:'aGVsbG8gd29ybGQ=',i:0,n:1};
  });
  s.bgn_h_20260105={tgl:'2026-01-05',status:'Disetujui',nx:0,docs,signed,approved:{by:'pemilik@example.test',at:'2026-01-05T08:00:00.000Z',versi},histori:[]};
  s.bgn_idx={hari:{'2026-01-05':{status:'Disetujui',nx:0,n:4,ada:true}},last:'2026-01-05'};
  s.bgn_cfg={owner_uid:'uji',owner_email:'RAHASIA@example.test',dapur_emails:['RAHASIA@example.test'],settings:{nama_ttd:'Pemilik Uji',notify_url:'RAHASIA-url',notify_token:'RAHASIA-token'}};
  s.bgn_ttd_uji={png:'data:image/png;base64,TTD-PRIBADI',w:1,h:1};
  return s;
}
// Backup versi 9 siap pakai untuk uji tampilan (butuh js/cadangan.js).
function backupVersi9Sintetis(){
  const s=serverLengkapSintetis(),c={...backupSintetis(),ver:'9'};
  c.arsip={'2026-01':s['sims_arsip/2026-01']};c.berkas={invv_VX:s['sims_files/invv_VX']};
  c.manifest=_cdManifest(c);
  return c;
}
// Backup sebelum ada nomor versi, log, arsip, periode, dan profil.
function backupLamaSintetis(){
  const b=backupSintetis();
  return{po:b.po,invv:b.invv,invd:b.invd,rek:b.rek,master:b.master,exported:'2025-12-31T03:00:00.000Z'};
}
