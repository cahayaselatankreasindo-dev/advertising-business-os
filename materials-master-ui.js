/* CSK Materials Master UI. Injects domain core and data callbacks; no storage/network. */
(function(root){
'use strict';
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function money(v){return 'Rp '+Number(v||0).toLocaleString('id-ID',{maximumFractionDigits:2});}
function filterMaterials(items,query,status){
 const q=String(query||'').trim().toLowerCase();
 return (Array.isArray(items)?items:[]).filter(x=>{
  const match=!q||[x.code,x.name,x.grade,x.dimensions,x.supplierName].some(v=>String(v||'').toLowerCase().includes(q));
  return match&&(status==='all'||String(x.status||'active')===status);
 }).sort((a,b)=>String(a.code||'').localeCompare(String(b.code||''),'id'));
}
function supplierLabel(s){return String((s&&s.displayName)|| (s&&s.legalName)||'').trim();}
function eligibleSuppliers(items){return (Array.isArray(items)?items:[]).filter(s=>s&&s.verificationStatus!=='rejected');}
function createDraft(){return {code:'',name:'',grade:'',thickness:'',dimensions:'',unit:'lembar',yieldQty:1,yieldUnit:'lembar',wastePercent:0,supplierId:'',supplierName:'',vendorCost:0,priceSource:'',priceDate:'',priceValidUntil:'',notes:'',status:'active'};}
function mount(panel,core,options={}){
 if(!panel||!core||typeof core.validateMaterial!=='function')throw Error('Materials UI membutuhkan panel dan CSKMaterials core.');
 if(panel.dataset.materialsMounted==='1')return;
 panel.dataset.materialsMounted='1';
 let selected=null,query='',status='active',message='';
 const suppliers=()=>Array.isArray(options.suppliers)?options.suppliers:[];
 const materials=()=>typeof options.getMaterials==='function'?options.getMaterials():(Array.isArray(options.materials)?options.materials:[]);
 const notify=(text,bad=false)=>{message=text;const el=panel.querySelector('[data-m-message]');if(el){el.textContent=text;el.dataset.error=bad?'1':'0';}};
 const supplierOptions=()=>'<option value="">Tanpa supplier</option>'+eligibleSuppliers(suppliers()).map(s=>'<option value="'+esc(s.id)+'">'+esc(supplierLabel(s))+' · '+esc(s.verificationStatus||'pending')+'</option>').join('');
 function draw(){
  const rows=filterMaterials(materials(),query,status);
  panel.innerHTML='<section class="mat-ui">'+
   '<header class="mat-head"><div><small>CSK BUSINESS OS · PROCUREMENT</small><h2>Materials Master</h2><p>Katalog bahan, spesifikasi, harga vendor, dan riwayat perubahan harga.</p></div><button type="button" data-m-new>+ Material</button></header>'+
   '<div class="mat-notice">Katalog ini belum tersambung ke cloud. Perubahan hanya dikirim melalui callback aplikasi, bukan disimpan otomatis di perangkat.</div>'+
   '<div class="mat-toolbar"><input data-m-search type="search" placeholder="Cari kode, nama, ukuran, supplier..." value="'+esc(query)+'"><select data-m-status><option value="active" '+(status==='active'?'selected':'')+'>Aktif</option><option value="archived" '+(status==='archived'?'selected':'')+'>Arsip</option><option value="all" '+(status==='all'?'selected':'')+'>Semua</option></select></div>'+
   '<div class="mat-layout"><div class="mat-list"><div class="mat-count">'+rows.length+' material</div>'+
   (rows.length?rows.map(x=>'<button type="button" class="mat-row '+(selected===x.id?'selected':'')+'" data-m-open="'+esc(x.id)+'"><strong>'+esc(x.code)+'</strong><span>'+esc(x.name)+'</span><small>'+esc(x.grade||x.dimensions||x.thickness||'Spesifikasi belum diisi')+' · '+esc(x.supplierName||'Supplier belum ditautkan')+'</small><b>'+money(x.vendorCost)+' / '+esc(x.unit)+'</b></button>').join(''):'<p class="mat-empty">Belum ada material untuk filter ini.</p>')+
   '</div><div class="mat-editor" data-m-editor>'+editorHtml(selected?materials().find(x=>x.id===selected):null)+'</div></div>'+
   '<p data-m-message role="status" aria-live="polite">'+esc(message)+'</p></section>';
  bind();
 }
 function editorHtml(item){
  const x=item||createDraft();
  return '<form data-m-form><div class="mat-editor-head"><div><small>'+(item?'EDIT MATERIAL':'MATERIAL BARU')+'</small><h3>'+(item?esc(x.code):'Data material')+'</h3></div><span>'+esc(x.status||'active')+'</span></div>'+
   '<div class="mat-fields">'+field('Kode material','code',x.code,'H-H 3*3')+field('Nama material','name',x.name,'Hollow hitam 3x3')+
   field('Grade','grade',x.grade,'T 1.2 / clear / PE')+field('Ketebalan','thickness',x.thickness,'1.2 mm')+field('Dimensi','dimensions',x.dimensions,'122 x 244 cm')+
   '<label>Satuan<select name="unit">'+core.UNITS.map(u=>'<option '+(u===x.unit?'selected':'')+'>'+esc(u)+'</option>').join('')+'</select></label>'+
   field('Yield','yieldQty',x.yieldQty,'1','number')+field('Satuan yield','yieldUnit',x.yieldUnit||x.unit,'lembar')+field('Waste (%)','wastePercent',x.wastePercent,'0','number')+
   '<label>Supplier<select name="supplierId">'+supplierOptions().replace('value="'+esc(x.supplierId||'')+'"','value="'+esc(x.supplierId||'')+'" selected')+'</select></label>'+
   field('Harga vendor (Rp)','vendorCost',x.vendorCost,'0','number')+field('Sumber harga','priceSource',x.priceSource,'Quotation / invoice / chat')+
   field('Tanggal harga','priceDate',x.priceDate||'','YYYY-MM-DD','date')+field('Berlaku sampai','priceValidUntil',x.priceValidUntil||'','YYYY-MM-DD','date')+
   '<label class="mat-wide">Catatan<textarea name="notes" maxlength="1000">'+esc(x.notes)+'</textarea></label></div>'+
   '<div class="mat-actions"><button type="submit">Simpan material</button>'+(item?'<button type="button" data-m-archive="'+esc(x.id)+'">Arsipkan</button>':'')+'</div></form>'+
   (item?historyHtml(x):'');
 }
 function field(label,name,value,placeholder,type='text'){return '<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" placeholder="'+esc(placeholder)+'" '+(type==='number'?'min="0" step="any"':'')+'></label>';}
 function historyHtml(x){
  const history=Array.isArray(x.priceHistory)?x.priceHistory:[];
  return '<section class="mat-history"><h3>Riwayat harga vendor</h3><p>Riwayat bersifat append-only. Harga lama tidak ditimpa.</p>'+
   (history.length?'<div class="mat-table"><table><thead><tr><th>Tanggal</th><th>Harga</th><th>Supplier</th><th>Sumber</th></tr></thead><tbody>'+history.slice().reverse().map(h=>'<tr><td>'+esc(h.date)+'</td><td>'+money(h.amount)+'</td><td>'+esc(supplierLabel(suppliers().find(s=>s.id===h.supplierId))||x.supplierName||'-')+'</td><td>'+esc(h.source)+'</td></tr>').join('')+'</tbody></table></div>':'<p class="mat-empty">Belum ada riwayat harga.</p>')+
   '<form data-m-price><div class="mat-fields">'+field('Harga baru (Rp)','amount','','0','number')+field('Tanggal harga','date','','YYYY-MM-DD','date')+field('Sumber bukti','source','','Quotation / invoice')+field('Berlaku sampai','validUntil','','YYYY-MM-DD','date')+'</div><button type="submit">Tambah riwayat harga</button></form></section>';
 }
 function bind(){
  const search=panel.querySelector('[data-m-search]');search.addEventListener('input',e=>{query=e.target.value;const pos=e.target.selectionStart;draw();const next=panel.querySelector('[data-m-search]');next.focus();next.setSelectionRange(pos,pos);});
  panel.querySelector('[data-m-status]').addEventListener('change',e=>{status=e.target.value;draw();});
  panel.querySelector('[data-m-new]').addEventListener('click',()=>{selected=null;draw();});
  panel.querySelectorAll('[data-m-open]').forEach(b=>b.addEventListener('click',()=>{selected=b.dataset.mOpen;draw();}));
  const form=panel.querySelector('[data-m-form]');
  form.addEventListener('submit',e=>{e.preventDefault();try{
   const data=Object.fromEntries(new FormData(form).entries());
   const supplier=suppliers().find(s=>s.id===data.supplierId);
   if(data.supplierId&&(!supplier||supplier.verificationStatus==='rejected'))throw Error('Supplier tidak tersedia atau ditolak.');
   data.supplierName=supplier?supplierLabel(supplier):'';
   data.id=selected||undefined;
   const clean=core.validateMaterial(data,{suppliers:suppliers()});
   if(typeof options.onSave!=='function')throw Error('Callback penyimpanan belum dipasang.');
   options.onSave(clean,{isNew:!selected});selected=clean.id;draw();notify('Material berhasil dikirim ke proses penyimpanan aplikasi.');
  }catch(err){notify(err.message,true);}
  });
  const archive=panel.querySelector('[data-m-archive]');
  if(archive)archive.addEventListener('click',()=>{if(typeof options.onArchive!=='function')return notify('Callback arsip belum dipasang.',true);options.onArchive(archive.dataset.mArchive);notify('Permintaan arsip dikirim.');});
  const price=panel.querySelector('[data-m-price]');
  if(price)price.addEventListener('submit',e=>{e.preventDefault();try{
   const entry=Object.fromEntries(new FormData(price).entries());entry.supplierId=(materials().find(x=>x.id===selected)||{}).supplierId;
   const current=materials().find(x=>x.id===selected);if(!current)throw Error('Material tidak ditemukan.');
   const next=core.recordMaterialPrice(current,entry,{suppliers:suppliers()});if(typeof options.onSave!=='function')throw Error('Callback penyimpanan belum dipasang.');
   options.onSave(next,{isNew:false,priceHistoryAppend:true});draw();notify('Riwayat harga baru dikirim tanpa menghapus histori lama.');
  }catch(err){notify(err.message,true);}
  });
 }
 draw();
}
const api={mount,filterMaterials,createDraft,money,supplierLabel,eligibleSuppliers};
root.CSKMaterialsUI=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
