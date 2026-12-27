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
  const gabung=(lama,v)=>{
    if(!v||!v.__union)return salinSintetis(v);
    const out=[...(Array.isArray(lama)?lama:[])],ada=new Set(out.map(x=>JSON.stringify(x)));
    v.__union.forEach(x=>{const s=JSON.stringify(x);if(!ada.has(s)){ada.add(s);out.push(salinSintetis(x));}});
    return out;
  };
  const terapkan=(id,isi,opsi)=>{
    const lama=dok.get(id)||{},baru=opsi?{...lama}:{};
    (opsi&&opsi.mergeFields||Object.keys(isi)).forEach(k=>{baru[k]=gabung(lama[k],isi[k]);});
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
    db:{runTransaction,collection:()=>({doc:id=>({id,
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
// Backup sebelum ada nomor versi, log, arsip, periode, dan profil.
function backupLamaSintetis(){
  const b=backupSintetis();
  return{po:b.po,invv:b.invv,invd:b.invd,rek:b.rek,master:b.master,exported:'2025-12-31T03:00:00.000Z'};
}
