// Data sintetis — bukan data produksi.
(function(root){
  const inv=(id,no,total,lain)=>Object.assign({id,no,tgl:'2026-12-01',vendor:'Vendor Uji',po_id:'PO1',
    items:[{idx:0,nama:'Beras Uji',qty:10,satuan:'kg',harga_vendor:total/10}],total,ongkir:0,jatuh:'',catatan:'',
    bayar_status:'belum',payments:[],returs:[],cashbacks:[],edits:[]},lain||{});
  const data=()=>({
    po:[{id:'PO1',no:'PO-UJI-1',dapur:'Dapur Uji',tgl:'2026-12-01',items:[
      {id:'IT1',nama:'Beras Uji',qty:10,satuan:'kg',harga_po:20000,harga_vendor:10000,vendor:'Vendor Uji',status_kirim:'belum',hari:'',deadline:''}]}],
    invv:[inv('V1','INV-V-001',100000),inv('V2','INV-V-002',250000),inv('V3','INV-V-003',70000)],
    invd:[],pov:[],rek:[{id:'R1',nama:'Rekening Uji',pj:'',no:'',pengembalian:[]}],vendor_saya:[],
    master:{dapur:[{kode:'',nama:'Dapur Uji',tlp:''}],vendor:[{nama:'Vendor Uji',kat:'',hp:'',cashback:false,cashback_pct:0}]},
    log:[],ctr_invv:3,ctr_invd:0
  });
  const api={data};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.FIXTURE_BAYAR=api;
})(typeof window!=='undefined'?window:globalThis);
