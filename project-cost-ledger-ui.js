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
function money(v){return 'Rp '+Number(v||0).toLocaleString('id-ID',{maximumFractionDigits:2});}
function validDate(v){
 const s=text(v);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
 const d=new Date(s+'T00:00:00.000Z');
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
}
function validateDraft(input,projects){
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
 const vendor=text(x.vendor);
 if(vendor.length>160||(source==='vendor'&&!vendor))throw Error('Nama vendor wajib diisi untuk sumber vendor (maksimal 160 karakter).');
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
  id:text(x.id),projectId,date:text(x.date),category,source,description,vendor,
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
  const amount=Number(x.amount);
  if(!Number.isSafeInteger(amount)||amount<0||!Number.isSafeInteger(actualCost+amount)){invalidCount++;return;}
  actualCost+=amount;entryCount++;
 });
 actualCost=round(actualCost);
 return Object.freeze({
  projectId:id,projectName:text(project&&project.title)||'Proyek tidak ditemukan',
  contractValue:Number.isSafeInteger(Number(project&&project.value))?Number(project.value):null,
  hppTotal,actualCost,variance:hppTotal===null?null:round(actualCost-hppTotal),
  remainingHpp:hppTotal===null?null:round(hppTotal-actualCost),
  entryCount,invalidCount,duplicateCount:duplicates.size
 });
}
function render(options){
 const o=options||{};
 if(o.canManage!==true)return '<section class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Project Cost Ledger hanya tersedia untuk Owner.</section>';
 const projects=Array.isArray(o.projects)?o.projects:[];
 const costs=Array.isArray(o.costs)?o.costs:[];
 const selected=text(o.selectedProjectId)||text(projects[0]&&projects[0].id);
 const summary=summarize(selected,projects,o.costSheets,costs);
 const projectOptions=projects.map(p=>'<option value="'+esc(p.id)+'"'+(String(p.id)===selected?' selected':'')+'>'+esc(p.title||p.name||p.id)+'</option>').join('');
 const rows=costs.filter(x=>String(x.projectId||'')===selected).slice().sort((a,b)=>text(b.date).localeCompare(text(a.date))||text(b.id).localeCompare(text(a.id)));
 const list=rows.length?rows.map(x=>'<article class="flex flex-col gap-2 border-b border-slate-100 p-3 sm:flex-row sm:items-center sm:justify-between"><div class="min-w-0"><div class="font-semibold text-sm text-slate-800">'+esc(x.description)+'</div><div class="text-xs text-slate-500">'+esc(x.date)+' · '+esc(x.category)+' · '+esc(x.source==='vendor'?x.vendor:'Internal')+'</div><div class="text-xs text-slate-500">Qty '+esc(x.qty)+' × '+esc(money(x.unitPrice))+' · '+esc(x.paymentStatus||'unpaid')+'</div></div><div class="flex items-center justify-between gap-3"><strong class="text-sm tabular-nums">'+esc(money(x.amount))+'</strong><div class="flex gap-1"><button type="button" data-edit-id="'+esc(x.id)+'" class="rounded border px-3 py-2 text-xs">Edit</button><button type="button" data-delete-id="'+esc(x.id)+'" class="rounded border border-red-200 px-3 py-2 text-xs text-red-700">Hapus</button></div></div></article>').join(''):'<p class="p-5 text-center text-sm text-slate-500">Belum ada biaya aktual untuk proyek ini.</p>';
 return '<section class="space-y-4" data-project-cost-ledger>'+
 '<header class="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between"><div><span class="text-xs font-semibold uppercase tracking-wide text-amber-700">Produksi · Biaya Aktual</span><h2 class="mt-1 text-xl font-bold text-slate-900">Project Cost Ledger</h2><p class="text-sm text-slate-500">Catat biaya yang timbul. Status pembayaran tidak otomatis mengubah jurnal kas.</p></div><label class="text-xs font-semibold">Pilih proyek<select name="projectFilter" class="mt-1 block w-full rounded-lg border p-2 text-sm">'+projectOptions+'</select></label></header>'+
 '<div class="grid grid-cols-2 gap-2 lg:grid-cols-4"><article class="rounded-xl border bg-white p-3"><small class="text-xs text-slate-500">HPP Tersimpan</small><div class="mt-1 font-bold">'+esc(summary.hppTotal===null?'Belum tersedia':money(summary.hppTotal))+'</div></article><article class="rounded-xl border bg-white p-3"><small class="text-xs text-slate-500">Biaya Aktual</small><div class="mt-1 font-bold">'+esc(money(summary.actualCost))+'</div></article><article class="rounded-xl border bg-white p-3"><small class="text-xs text-slate-500">Varians vs HPP</small><div class="mt-1 font-bold">'+esc(summary.variance===null?'Belum tersedia':money(summary.variance))+'</div></article><article class="rounded-xl border bg-white p-3"><small class="text-xs text-slate-500">Entri Biaya</small><div class="mt-1 font-bold">'+summary.entryCount+'</div></article></div>'+
 '<form data-cost-form class="grid grid-cols-1 gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">'+
 '<input type="hidden" name="id"><label class="text-xs font-semibold">Tanggal<input name="date" type="date" required class="mt-1 block w-full rounded-lg border p-2 text-sm"></label>'+
 '<label class="text-xs font-semibold">Kategori<select name="category" class="mt-1 block w-full rounded-lg border p-2 text-sm">'+CATEGORIES.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('')+'</select></label>'+
 '<label class="text-xs font-semibold">Sumber<select name="source" class="mt-1 block w-full rounded-lg border p-2 text-sm"><option value="internal">Internal</option><option value="vendor">Vendor</option></select></label>'+
 '<label class="text-xs font-semibold">Vendor<input name="vendor" maxlength="160" class="mt-1 block w-full rounded-lg border p-2 text-sm" placeholder="Wajib jika sumber vendor"></label>'+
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
function buildRecord(input,projects,existing,now,id){
 const clean=validateDraft(input,projects);
 const prior=existing&&existing.find(x=>String(x.id)===String(clean.id));
 const stamp=now||new Date().toISOString();
 return Object.freeze(Object.assign({},clean,{
  id:clean.id||id||('PCOST-'+stamp.replace(/\D/g,'').slice(0,17)),
  createdAt:prior?text(prior.createdAt):text(clean.createdAt)||stamp,
  updatedAt:stamp
 }));
}
const API={CATEGORIES,SOURCES,PAYMENT_STATUSES,validDate,validateDraft,buildRecord,summarize,render,escapeHTML:esc};
root.CSKProjectCostLedgerUI=API;
if(typeof module!=='undefined'&&module.exports)module.exports=API;
})(typeof window!=='undefined'?window:globalThis);
