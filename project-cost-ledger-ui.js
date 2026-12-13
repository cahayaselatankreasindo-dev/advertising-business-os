/* CSK Project Cost Ledger UI
 * Owner-only presentation/controller. Persistence is injected and MUST return verified read-back.
 * No legacy Project_Costs writes and no Finance/Invoice_Payments side effects.
 */
(function(root){
'use strict';
const CATEGORIES=Object.freeze(['Material','Jasa produksi','Finishing','Subkon / Vendor','Instalasi','Transport','Operasional','Lainnya']);
const SOURCES=Object.freeze(['internal','vendor']);
const PAYMENT_STATUSES=Object.freeze(['unpaid','partial','paid']);
function text(v){return String(v===undefined||v===null?'':v).trim();}
function esc(v){return String(v===undefined||v===null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function round(v){return Math.round((v+Number.EPSILON)*100)/100;}
let idCounter=0;
function createId(stamp){
 const source=root.crypto;
 const prefix='PCOST-'+String(stamp||new Date().toISOString()).replace(/\D/g,'').slice(0,17)+'-';
 if(source&&typeof source.getRandomValues==='function'){
  const bytes=new Uint8Array(12);source.getRandomValues(bytes);
  const random=Array.from(bytes).map(x=>x.toString(16).padStart(2,'0')).join('');
  return prefix+random;
 }
 idCounter+=1;
 return prefix+idCounter.toString(36);
}
function money(v){return 'Rp '+Number(v||0).toLocaleString('id-ID',{maximumFractionDigits:2});}
function validDate(v){
 const s=text(v);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
 const d=new Date(s+'T00:00:00.000Z');
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
}
function validateDraft(input,projects,suppliers){
 const x=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
 const projectId=text(x.projectId);
 const projectRows=Array.isArray(projects)?projects:[];
 if(!projectId||!projectRows.some(p=>String(p&&p.id||'')===projectId))throw Error('Pilih proyek yang tersedia.');
 if(!validDate(x.date))throw Error('Tanggal biaya tidak valid.');
 const category=text(x.category);
 if(!CATEGORIES.includes(category))throw Error('Kategori biaya tidak dikenal.');
 const source=text(x.source);
 if(!SOURCES.includes(source))throw Error('Sumber biaya tidak dikenal.');
 const description=text(x.description);
 if(!description||description.length>240)throw Error('Deskripsi wajib diisi dan maksimal 240 karakter.');
 const supplierId=text(x.supplierId);
 const supplierRows=Array.isArray(suppliers)?suppliers:[];
 let vendor=text(x.vendor);
 if(source==='vendor'){
  const supplier=supplierRows.find(row=>String(row&&row.id||'')===supplierId&&String(row&&row.verificationStatus||'')==='verified');
  if(!supplier)throw Error('Pilih supplier terverifikasi dari Supplier Master.');
  vendor=vendor||text(supplier.displayName)||text(supplier.legalName);
  if(!vendor||vendor.length>160)throw Error('Nama supplier tidak valid.');
 }else{
  if(supplierId)throw Error('Biaya internal tidak boleh memiliki supplier.');
  vendor='';
 }
 if(x.qty===undefined||x.qty===null||x.qty===''||x.unitPrice===undefined||x.unitPrice===null||x.unitPrice==='')throw Error('Kuantitas dan harga satuan wajib diisi.');
 const qty=Number(x.qty),unitPrice=Number(x.unitPrice);
 if(typeof x.qty==='boolean'||!Number.isFinite(qty)||qty<=0||qty>1e9)throw Error('Kuantitas harus lebih besar dari nol.');
 if(typeof x.unitPrice==='boolean'||!Number.isFinite(unitPrice)||unitPrice<0||unitPrice>1e12)throw Error('Harga satuan tidak valid.');
 const amount=round(qty*unitPrice);
 if(!Number.isFinite(amount)||amount>1e12)throw Error('Total biaya melewati batas.');
 const paymentStatus=text(x.paymentStatus||'unpaid');
 if(!PAYMENT_STATUSES.includes(paymentStatus))throw Error('Status pembayaran tidak dikenal.');
 const reference=text(x.reference),notes=text(x.notes);
 if(reference.length>120||notes.length>1000)throw Error('Referensi atau catatan terlalu panjang.');
 return Object.freeze({
  id:text(x.id),projectId,date:text(x.date),category,source,description,vendor,supplierId:source==='vendor'?supplierId:'',
  qty,unitPrice,amount,paymentStatus,reference,notes,
  createdAt:text(x.createdAt),updatedAt:text(x.updatedAt)
 });
}
function summarize(projectId,projects,costSheets,costs){
 const id=text(projectId);
 const project=(Array.isArray(projects)?projects:[]).find(p=>String(p&&p.id||'')===id)||null;
 const hpps=(Array.isArray(costSheets)?costSheets:[]).filter(x=>x&&String(x.projectId||'')===id).slice().sort((a,b)=>text(a.updatedAt||a.createdAt).localeCompare(text(b.updatedAt||b.createdAt))||text(a.id).localeCompare(text(b.id)));
 const latest=hpps.length?hpps[hpps.length-1]:null;
 const rawHpp=latest&&latest.total!==''&&latest.total!==null&&latest.total!==undefined?Number(latest.total):null;
 const hppTotal=rawHpp!==null&&Number.isSafeInteger(rawHpp)&&rawHpp>=0?rawHpp:null;
 const rows=(Array.isArray(costs)?costs:[]).filter(x=>x&&String(x.projectId||'')===id);
 const ids=new Set(),duplicates=new Set();
 rows.forEach(x=>{const k=text(x.id);if(k){if(ids.has(k))duplicates.add(k);ids.add(k);}});
 let actualCost=0,entryCount=0,invalidCount=0;
 rows.forEach(x=>{
  const key=text(x.id);if(!key||duplicates.has(key)){invalidCount++;return;}
  if(x.amount===null||x.amount===undefined||x.amount===''){invalidCount++;return;}
  const amount=Number(x.amount);
  if(!Number.isFinite(amount)||amount<0||!Number.isFinite(actualCost+amount)||actualCost+amount>Number.MAX_SAFE_INTEGER){invalidCount++;return;}
  actualCost=round(actualCost+amount);entryCount++;
 });
 actualCost=round(actualCost);
 return Object.freeze({
  projectId:id,projectName:text(project&&project.title)||'Proyek tidak ditemukan',
  contractValue:project&&project.value!==''&&project.value!==null&&project.value!==undefined&&Number.isSafeInteger(Number(project.value))?Number(project.value):null,
  hppTotal,actualCost,variance:hppTotal===null?null:round(actualCost-hppTotal),
  remainingHpp:hppTotal===null?null:round(hppTotal-actualCost),
  entryCount,invalidCount,duplicateCount:duplicates.size
 });
}
function render(options){
 const o=options||{};
 const canManage=o.canManage===true;
 const canEdit=canManage;
 const canDelete=canManage;
 if(!canManage)return '<section class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Akses Project Cost Ledger tidak tersedia untuk akun ini.</section>';
 const projects=Array.isArray(o.projects)?o.projects:[];
 const costs=Array.isArray(o.costs)?o.costs:[];
 const suppliers=Array.isArray(o.suppliers)?o.suppliers:[];
 const selected=text(o.selectedProjectId)||text(projects[0]&&projects[0].id);
 const summary=summarize(selected,projects,o.costSheets,costs);
 const projectOptions=projects.map(p=>'<option value="'+esc(p.id)+'"'+(String(p.id)===selected?' selected':'')+'>'+esc(p.title||p.name||p.id)+'</option>').join('');
 const supplierOptions='<option value="">Pilih supplier terverifikasi</option>'+suppliers.filter(x=>x&&x.verificationStatus==='verified').map(x=>'<option value="'+esc(x.id)+'">'+esc(x.displayName||x.legalName||x.id)+'</option>').join('');
 const rows=costs.filter(x=>String(x.projectId||'')===selected).slice().sort((a,b)=>text(b.date).localeCompare(text(a.date))||text(b.id).localeCompare(text(a.id)));
 const list=rows.length?rows.map(x=>'<article class="flex flex-col gap-2 border-b border-slate-100 p-3 sm:flex-row sm:items-center sm:justify-between"><div class="min-w-0"><div class="font-semibold text-sm text-slate-800">'+esc(x.description)+'</div><div class="text-xs text-slate-500">'+esc(x.date)+' · '+esc(x.category)+' · '+esc(x.source==='vendor'?x.vendor:'Internal')+'</div><div class="text-xs text-slate-500">Qty '+esc(x.qty)+' × '+esc(money(x.unitPrice))+' · '+esc(x.paymentStatus||'unpaid')+'</div></div><div class="flex items-center justify-between gap-3"><strong class="text-sm tabular-nums">'+esc(money(x.amount))+'</strong><div class="flex gap-1">'+(canEdit?'<button type="button" data-edit-id="'+esc(x.id)+'" class="rounded border px-3 py-2 text-xs">Edit</button>':'')+(canDelete?'<button type="button" data-delete-id="'+esc(x.id)+'" class="rounded border border-red-200 px-3 py-2 text-xs text-red-700">Hapus</button>':'')+'</div></div></article>').join(''):'<p class="p-5 text-center text-sm text-slate-500">Belum ada biaya aktual untuk proyek ini.</p>';
 return '<section class="space-y-4" data-project-cost-ledger>'+
 '<header class="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between"><div><span class="text-xs font-semibold uppercase tracking-wide text-amber-700">Produksi · Biaya Aktual</span><h2 class="mt-1 text-xl font-bold text-slate-900">Project Cost Ledger</h2><p class="text-sm text-slate-500">Catat biaya yang timbul. Status pembayaran tidak otomatis mengubah jurnal kas.</p></div><label class="text-xs font-semibold">Pilih proyek<select name="projectFilter" class="mt-1 block w-full rounded-lg border p-2 text-sm">'+projectOptions+'</select></label></header>'+
 '<div class="grid grid-cols-2 gap-2 lg:grid-cols-4"><article class="rounded-xl border bg-white p-3"><small class="text-xs text-slate-500">HPP Tersimpan</small><div class="mt-1 font-bold">'+esc(summary.hppTotal===null?'Belum tersedia':money(summary.hppTotal))+'</div></article><article class="rounded-xl border bg-white p-3"><small class="text-xs text-slate-500">Biaya Aktual</small><div class="mt-1 font-bold">'+esc(money(summary.actualCost))+'</div></article><article class="rounded-xl border bg-white p-3"><small class="text-xs text-slate-500">Varians vs HPP</small><div class="mt-1 font-bold">'+esc(summary.variance===null?'Belum tersedia':money(summary.variance))+'</div></article><article class="rounded-xl border bg-white p-3"><small class="text-xs text-slate-500">Entri Biaya</small><div class="mt-1 font-bold">'+summary.entryCount+'</div></article></div>'+
 '<form data-cost-form class="grid grid-cols-1 gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">'+
 '<input type="hidden" name="id"><label class="text-xs font-semibold">Tanggal<input name="date" type="date" required class="mt-1 block w-full rounded-lg border p-2 text-sm"></label>'+
 '<label class="text-xs font-semibold">Kategori<select name="category" class="mt-1 block w-full rounded-lg border p-2 text-sm">'+CATEGORIES.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('')+'</select></label>'+
 '<label class="text-xs font-semibold">Sumber<select name="source" class="mt-1 block w-full rounded-lg border p-2 text-sm"><option value="internal">Internal</option><option value="vendor">Vendor</option></select></label>'+
 '<label class="text-xs font-semibold">Supplier<select name="supplierId" class="mt-1 block w-full rounded-lg border p-2 text-sm">'+supplierOptions+'</select><span class="mt-1 block text-[10px] font-normal text-slate-500">Wajib untuk biaya dari vendor; harus terverifikasi.</span></label>'+
 '<label class="text-xs font-semibold sm:col-span-2">Deskripsi<input name="description" maxlength="240" required class="mt-1 block w-full rounded-lg border p-2 text-sm" placeholder="Contoh: material acrylic 5 mm"></label>'+
 '<label class="text-xs font-semibold">Kuantitas<input name="qty" type="number" min="0.01" step="0.01" value="1" required class="mt-1 block w-full rounded-lg border p-2 text-sm"></label>'+
 '<label class="text-xs font-semibold">Harga Satuan (Rp)<input name="unitPrice" type="number" min="0" step="1" value="0" required class="mt-1 block w-full rounded-lg border p-2 text-sm"></label>'+
 '<label class="text-xs font-semibold">Status Pembayaran<select name="paymentStatus" class="mt-1 block w-full rounded-lg border p-2 text-sm"><option value="unpaid">Belum dibayar</option><option value="partial">Dibayar sebagian</option><option value="paid">Lunas</option></select></label>'+
 '<label class="text-xs font-semibold">Referensi<input name="reference" maxlength="120" class="mt-1 block w-full rounded-lg border p-2 text-sm"></label>'+
 '<label class="text-xs font-semibold sm:col-span-2 lg:col-span-4">Catatan<textarea name="notes" maxlength="1000" rows="2" class="mt-1 block w-full rounded-lg border p-2 text-sm"></textarea></label>'+
 '<div class="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4"><button type="submit" class="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Simpan Biaya</button><button type="reset" data-reset-form class="rounded-lg border px-4 py-2 text-sm">Kosongkan</button><span data-ledger-status role="status" aria-live="polite" class="self-center text-xs text-slate-500"></span></div></form>'+
 '<div class="overflow-hidden rounded-xl border bg-white"><div class="border-b p-3"><h3 class="font-semibold text-sm">Riwayat Biaya Aktual</h3><p class="text-xs text-slate-500">Data hanya dianggap tersimpan setelah server mengonfirmasi read-back.</p></div>'+list+'</div>'+
 '<p class="text-xs text-slate-500">Catatan: biaya aktual dihitung terpisah dari pembayaran kas. Entri dengan status lunas tidak membuat transaksi Finance atau Invoice_Payments.</p></section>';
}
function buildRecord(input,projects,existing,now,id,suppliers){
 const clean=validateDraft(input,projects,suppliers);
 const prior=existing&&existing.find(x=>String(x.id)===String(clean.id));
 const stamp=now||new Date().toISOString();
 return Object.freeze(Object.assign({},clean,{
  id:clean.id||id||createId(stamp),
  createdAt:prior?text(prior.createdAt):text(clean.createdAt)||stamp,
  updatedAt:stamp
 }));
}
function mount(container,options){
 const o=options||{};
 if(!container)throw Error('Root Project Cost Ledger tidak tersedia.');
 const getState=typeof o.getState==='function'?o.getState:()=>({projects:o.projects||[],costSheets:o.costSheets||[],costs:o.costs||[],suppliers:o.suppliers||[]});
 const save=typeof o.save==='function'?o.save:null;
 const remove=typeof o.remove==='function'?o.remove:null;
 if(typeof save!=='function'||typeof remove!=='function')throw Error('Adapter simpan dan hapus terverifikasi wajib tersedia.');
 let selected=text(o.selectedProjectId),destroyed=false;
 function state(){const x=getState()||{};return {projects:Array.isArray(x.projects)?x.projects:[],costSheets:Array.isArray(x.costSheets)?x.costSheets:[],costs:Array.isArray(x.costs)?x.costs:[],suppliers:Array.isArray(x.suppliers)?x.suppliers:[]};}
 function paint(){if(destroyed)return;const x=state();if(!selected&&x.projects[0])selected=String(x.projects[0].id);container.innerHTML=render({canManage:o.canManage===true,projects:x.projects,costSheets:x.costSheets,costs:x.costs,suppliers:x.suppliers,selectedProjectId:selected});}
 function status(message,isError){const node=container.querySelector('[data-ledger-status]');if(node){node.textContent=message;node.className='self-center text-xs '+(isError?'text-red-700':'text-slate-500');}}
 function field(form,name){const el=form.elements.namedItem(name);return el?el.value:'';}
 function setField(form,name,value){const el=form.elements.namedItem(name);if(el)el.value=value===undefined||value===null?'':String(value);}
 function resetForm(){const form=container.querySelector('[data-cost-form]');if(form){form.reset();setField(form,'id','');}}
 async function onSubmit(event){
  const form=event.target&&event.target.closest?event.target.closest('[data-cost-form]'):null;
  if(!form)return;
  event.preventDefault();
  if(o.canManage!==true){status('Akses Owner diperlukan.',true);return;}
  try{
   const x=state(),id=field(form,'id');
   const existing=x.costs.find(row=>String(row.id)===String(id));
   const source=field(form,'source');
   const input={id,projectId:selected||field(form,'projectId'),date:field(form,'date'),category:field(form,'category'),source,description:field(form,'description'),supplierId:source==='vendor'?field(form,'supplierId'):'',vendor:'',qty:field(form,'qty'),unitPrice:field(form,'unitPrice'),paymentStatus:field(form,'paymentStatus'),reference:field(form,'reference'),notes:field(form,'notes'),createdAt:existing&&existing.createdAt||''};
   const record=buildRecord(input,x.projects,x.costs,new Date().toISOString(),o.makeId&&o.makeId(),x.suppliers);
   status('Menyimpan dan memverifikasi data…');
   const result=await save(record,{isUpdate:!!existing});
   if(!result||result.verified!==true)throw Error('Simpan belum terverifikasi dari server. Data tidak boleh dinyatakan berhasil.');
   resetForm();paint();status('Biaya tersimpan dan terverifikasi.');
   if(typeof o.onSaved==='function')o.onSaved(record,result);
  }catch(error){status(String(error&&error.message||error),true);if(typeof o.onError==='function')o.onError(error);}
 }
 async function onClick(event){
  const edit=event.target&&event.target.closest?event.target.closest('[data-edit-id]'):null;
  const del=event.target&&event.target.closest?event.target.closest('[data-delete-id]'):null;
  const reset=event.target&&event.target.closest?event.target.closest('[data-reset-form]'):null;
  if(reset){resetForm();return;}
  if(edit){
   const row=state().costs.find(x=>String(x.id)===String(edit.getAttribute('data-edit-id')));
   const form=container.querySelector('[data-cost-form]');
   if(!row||!form)return;
   selected=String(row.projectId||selected);
   paint();
   const target=container.querySelector('[data-cost-form]');
   ['id','date','category','source','supplierId','description','qty','unitPrice','paymentStatus','reference','notes'].forEach(k=>setField(target,k,row[k]));
   status('Mode edit: '+row.id);
   return;
  }
  if(del){
   if(o.canManage!==true){status('Penghapusan hanya dapat dilakukan Owner.',true);return;}
   const id=del.getAttribute('data-delete-id');
   const confirmDelete=typeof o.confirmDelete==='function'?o.confirmDelete:(message=>typeof root.confirm==='function'?root.confirm(message):false);
   if(!confirmDelete('Hapus catatan biaya '+id+'?'))return;
   try{
    status('Menghapus dan memverifikasi data…');
    const result=await remove(id);
    if(!(result===true||(result&&result.verified===true)))throw Error('Penghapusan belum terverifikasi dari server.');
    paint();status('Biaya berhasil dihapus dan terverifikasi.');
    if(typeof o.onDeleted==='function')o.onDeleted(id,result);
   }catch(error){status(String(error&&error.message||error),true);if(typeof o.onError==='function')o.onError(error);}
  }
 }
 function onChange(event){if(event.target&&event.target.name==='projectFilter'){selected=event.target.value;paint();}}
 if(o.canManage!==true){paint();return {render:paint,destroy(){destroyed=true;container.innerHTML='';}};}
 container.addEventListener('submit',onSubmit);
 container.addEventListener('click',onClick);
 container.addEventListener('change',onChange);
 paint();
 return {render:paint,destroy(){
  if(destroyed)return;destroyed=true;
  container.removeEventListener('submit',onSubmit);
  container.removeEventListener('click',onClick);
  container.removeEventListener('change',onChange);
  container.innerHTML='';
 }};
}
const API={CATEGORIES,SOURCES,PAYMENT_STATUSES,validDate,validateDraft,buildRecord,summarize,render,mount,escapeHTML:esc};
root.CSKProjectCostLedgerUI=API;
if(typeof module!=='undefined'&&module.exports)module.exports=API;
})(typeof window!=='undefined'?window:globalThis);
