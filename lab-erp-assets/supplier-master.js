(function(w){
'use strict';

var rootId='supplier-master-app';
var modalId='csk-supplier-master-editor';
var bound=false;
var query='';
var statusFilter='all';
var categoryFilter='all';

function el(id){return w.document.getElementById(id);}
function bridge(){return w.CSKSupplierMasterBridge||null;}
function currentIdentity(){var b=bridge();return b&&typeof b.getIdentity==='function'?b.getIdentity():null;}
function todayLocal(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function validPhone(value){var phone=String(value||'');var digits=phone.match(/\\d/g)||[];return !phone||(phone===phone.trim()&&/^\\+?[0-9](?:[0-9 ().-]*[0-9])?$/.test(phone)&&digits.length>=7&&digits.length<=15);}
function validEmail(value){var email=String(value||'');return !email||(email===email.trim()&&/^[A-Za-z0-9](?:[A-Za-z0-9._%+-]*[A-Za-z0-9])?@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(email));}
function esc(value){
  return String(value==null?'':value).replace(/[&<>"']/g,function(ch){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch];
  });
}
function numberValue(value){
  if(value===undefined||value===null||String(value).trim()==='')return 0;
  var parsed=Number(value);
  return Number.isFinite(parsed)?parsed:NaN;
}
function dateOnly(value){
  if(value===undefined||value===null||String(value).trim()==='')return '';
  if(value instanceof Date&&!isNaN(value.getTime()))return value.toISOString().slice(0,10);
  var text=String(value).trim();
  if(/^\d{4}-\d{2}-\d{2}T/.test(text))return text.slice(0,10);
  return text;
}
function validDate(value){
  if(value===undefined||value===null||String(value).trim()==='')return true;
  var text=dateOnly(value);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(text))return false;
  var parsed=new Date(text+'T00:00:00Z');
  return !isNaN(parsed.getTime())&&parsed.toISOString().slice(0,10)===text;
}
function validateSupplier(record){
  var row=record||{};
  var errors=[];
  var status=String(row.verificationStatus||'candidate').trim().toLowerCase();
  var allowed=['candidate','contacted','quote_received','verified','inactive'];
  if(!String(row.legalName||'').trim())errors.push('Nama badan usaha wajib diisi.');
  if(String(row.legalName||'').length>180)errors.push('Nama badan usaha maksimal 180 karakter.');
  if(!String(row.category||'').trim())errors.push('Kategori supplier wajib diisi.');
  if(String(row.category||'').length>80)errors.push('Kategori maksimal 80 karakter.');
  if(!String(row.productService||'').trim())errors.push('Produk atau jasa yang disediakan wajib diisi.');
  if(String(row.productService||'').length>240)errors.push('Produk atau jasa maksimal 240 karakter.');
  if(allowed.indexOf(status)<0)errors.push('Status verifikasi tidak dikenal.');
  if(row.id&&!/^QA-LAB-SUP-[A-Z0-9][A-Z0-9_-]{0,80}$/.test(String(row.id)))errors.push('ID supplier LAB tidak valid.');
  if(!validPhone(row.phone))errors.push('Nomor telepon harus berisi 7–15 digit dan hanya memakai +, spasi, titik, tanda kurung, atau tanda hubung.');
  if(!validEmail(row.email))errors.push('Format email tidak valid atau diawali karakter yang tidak diizinkan.');
  var textFields=['legalName','displayName','category','productService','technicalSpec','contactPerson','contactSource','location','deliveryCoverage','quoteUnit','paymentTerms','freightTerms','qualityNotes','defectHistory','projectReference','internalOwner','verificationSource','verifiedBy','evidenceReference','notes'];
  textFields.forEach(function(field){
    var value=String(row[field]==null?'':row[field]);
    var max=['notes','qualityNotes','defectHistory'].indexOf(field)>=0?2000:500;
    if(value.length>max)errors.push(field+' melebihi batas karakter.');
    if(/^\s*[=+\-@]/.test(value))errors.push(field+' tidak boleh diawali karakter formula spreadsheet.');
  });
  var email=String(row.email||'').trim();
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))errors.push('Format email tidak valid.');
  var currency=String(row.currency||'').trim().toUpperCase();
  if(currency&&!/^[A-Z]{3}$/.test(currency))errors.push('Mata uang harus memakai kode tiga huruf, misalnya IDR atau USD.');
  ['quoteDate','quoteValidUntil','lastOrderDate','lastVerifiedAt','nextReviewDate'].forEach(function(field){
    if(!validDate(row[field]))errors.push('Tanggal '+field+' tidak valid. Gunakan YYYY-MM-DD.');
  });
  ['quotedPrice','moq','leadTimeDays','freightCost','installationCost'].forEach(function(field){
    var raw=row[field];
    if(raw===undefined||raw===null||String(raw).trim()==='')return;
    var value=numberValue(raw);
    if(!Number.isFinite(value)||value<0||value>1000000000000)errors.push(field+' harus berupa angka nol atau lebih.');
  });
  var price=numberValue(row.quotedPrice);
  if(Number.isFinite(price)&&price>0){
    if(!String(row.quoteUnit||'').trim())errors.push('Satuan harga wajib diisi jika ada harga penawaran.');
    if(!String(row.currency||'').trim())errors.push('Mata uang wajib diisi jika ada harga penawaran.');
    if(!String(row.quoteDate||'').trim())errors.push('Tanggal penawaran wajib diisi jika ada harga.');
    if(!String(row.evidenceReference||'').trim())errors.push('Referensi bukti harga wajib diisi.');
  }
  if(status==='verified'&&(!String(row.verificationSource||'').trim()||!String(row.verifiedBy||'').trim()||!String(row.evidenceReference||'').trim()||!String(row.lastVerifiedAt||'').trim())){
    errors.push('Status Verified membutuhkan sumber verifikasi, identitas Owner, referensi bukti, dan tanggal verifikasi.');
  }
  if(row.quoteDate&&row.quoteValidUntil&&String(row.quoteValidUntil)<String(row.quoteDate)){
    errors.push('Masa berlaku penawaran tidak boleh lebih awal dari tanggal penawaran.');
  }
  return {ok:errors.length===0,errors:errors};
}
function normalizeSupplier(row,existing){
  var base=existing||{};
  var next=Object.assign({},base,row||{});
  next.legalName=String(next.legalName||'').trim();
  next.displayName=String(next.displayName||'').trim();
  next.category=String(next.category||'').trim();
  next.productService=String(next.productService||'').trim();
  next.technicalSpec=String(next.technicalSpec||'').trim();
  next.contactPerson=String(next.contactPerson||'').trim();
  next.phone=String(next.phone||'').trim();
  next.email=String(next.email||'').trim();
  next.contactSource=String(next.contactSource||'').trim();
  next.location=String(next.location||'').trim();
  next.deliveryCoverage=String(next.deliveryCoverage||'').trim();
  next.freightTerms=String(next.freightTerms||'').trim();
  next.verificationSource=String(next.verificationSource||'').trim();
  next.verifiedBy=String(next.verifiedBy||'').trim().toLowerCase();
  next.quoteUnit=String(next.quoteUnit||'').trim();
  next.currency=String(next.currency||'IDR').trim().toUpperCase();
  next.paymentTerms=String(next.paymentTerms||'').trim();
  next.qualityNotes=String(next.qualityNotes||'').trim();
  next.defectHistory=String(next.defectHistory||'').trim();
  next.projectReference=String(next.projectReference||'').trim();
  next.internalOwner=String(next.internalOwner||'').trim();
  next.evidenceReference=String(next.evidenceReference||'').trim();
  next.notes=String(next.notes||'').trim();
  ['quotedPrice','moq','leadTimeDays','freightCost','installationCost'].forEach(function(field){
    next[field]=String(next[field]==null?'':next[field]).trim()===''?'':Number(next[field]);
  });
  ['quoteDate','quoteValidUntil','lastOrderDate','lastVerifiedAt','nextReviewDate'].forEach(function(field){
    next[field]=dateOnly(next[field]);
  });
  next.verificationStatus=String(next.verificationStatus||'candidate').trim().toLowerCase();
  return next;
}
function getRows(){
  var b=bridge();
  if(!b)throw new Error('Koneksi Supplier Master belum siap.');
  var data=b.getData()||{};
  return Array.isArray(data.suppliers)?data.suppliers:[];
}
function notify(message,isError){
  var b=bridge();
  if(b&&b.toast)b.toast(message,!!isError);
}
function saveRows(nextRows){
  var b=bridge();
  if(!b)throw new Error('Koneksi Supplier Master belum siap.');
  // Keep Safe Sync's durable pending queue intact if the network is unavailable.
  b.replaceSuppliers((nextRows||[]).map(function(row){return normalizeSupplier(row);}));
  return Promise.resolve(b.save());
}
function supplierId(name){
  var slug=String(name||'supplier').toUpperCase().replace(/[^A-Z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,36)||'SUPPLIER';
  return 'QA-LAB-SUP-'+slug+'-'+Date.now();
}
function rupiah(value,currency){
  var amount=numberValue(value);
  if(!Number.isFinite(amount)||amount<=0)return 'Belum ada penawaran';
  var code=String(currency||'IDR').toUpperCase();
  try{return new Intl.NumberFormat('id-ID',{style:'currency',currency:code,maximumFractionDigits:2}).format(amount);}
  catch(_){return code+' '+amount.toLocaleString('id-ID');}
}
function statusLabel(value){
  return ({candidate:'Candidate',contacted:'Contacted',quote_received:'Quote Received',verified:'Verified',inactive:'Inactive'})[String(value||'candidate')]||'Candidate';
}
function statusClass(value){
  return ({candidate:'bg-slate-100 text-slate-700',contacted:'bg-blue-50 text-blue-700',quote_received:'bg-amber-50 text-amber-800',verified:'bg-emerald-50 text-emerald-700',inactive:'bg-rose-50 text-rose-700'})[String(value||'candidate')]||'bg-slate-100 text-slate-700';
}
function ensureModal(){
  if(el(modalId))return;
  var style=w.document.createElement('style');
  style.textContent='#'+modalId+'{position:fixed;inset:0;z-index:100110;background:rgba(15,23,42,.72);display:flex;align-items:center;justify-content:center;padding:12px}#'+modalId+'.hidden{display:none}#'+modalId+' .sm-shell{width:100%;max-width:980px;max-height:94vh;overflow:auto;background:#fff;border-radius:18px;box-shadow:0 25px 70px rgba(0,0,0,.3)}#'+modalId+' .sm-label{display:block;font-size:11px;font-weight:700;color:#475569}#'+modalId+' .sm-input{display:block;width:100%;margin-top:5px;padding:9px 10px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;font-size:12px;color:#0f172a;min-height:38px}#'+modalId+' .sm-input:focus{outline:2px solid rgba(249,115,22,.2);border-color:#f97316}';
  w.document.head.appendChild(style);
  var modal=w.document.createElement('div');
  modal.id=modalId;
  modal.className='hidden';
  modal.innerHTML='<div class="sm-shell"><header class="sticky top-0 z-10 bg-slate-950 text-white p-4 flex items-center justify-between gap-3"><div><div id="sm-title" class="font-bold text-sm">Supplier CSK</div><div class="text-[10px] text-slate-300 mt-1">Master supplier dan bukti komersial</div></div><button type="button" data-sm-action="close" class="px-3 py-2 rounded-lg bg-slate-700 text-xs font-bold">Tutup</button></header><form id="sm-form" class="p-4 sm:p-5 space-y-4"><input type="hidden" id="sm-id"><section class="space-y-3"><h3 class="text-xs font-extrabold uppercase tracking-wide text-slate-500">Identitas usaha dan produk</h3><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="sm-label">Nama badan usaha *<input id="sm-legalName" required maxlength="180" class="sm-input"></label><label class="sm-label">Nama tampilan<input id="sm-displayName" maxlength="180" class="sm-input"></label><label class="sm-label">Kategori supplier *<input id="sm-category" required maxlength="80" class="sm-input" placeholder="Material, printing, finishing, jasa, logistik"></label><label class="sm-label">Produk / jasa *<input id="sm-productService" required maxlength="240" class="sm-input" placeholder="Jenis produk atau layanan yang disediakan"></label><label class="sm-label sm:col-span-2">Spesifikasi teknis<textarea id="sm-technicalSpec" rows="2" maxlength="500" class="sm-input"></textarea></label></div></section><section class="border-t pt-4 space-y-3"><h3 class="text-xs font-extrabold uppercase tracking-wide text-slate-500">Kontak dan cakupan layanan</h3><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="sm-label">Nama PIC supplier<input id="sm-contactPerson" maxlength="180" class="sm-input"></label><label class="sm-label">Nomor telepon / WhatsApp<input id="sm-phone" type="tel" maxlength="40" class="sm-input"></label><label class="sm-label">Email<input id="sm-email" type="email" maxlength="180" class="sm-input"></label><label class="sm-label">Sumber kontak<input id="sm-contactSource" maxlength="240" class="sm-input" placeholder="Referensi, website, kunjungan, dokumen"></label><label class="sm-label">Lokasi supplier<input id="sm-location" maxlength="240" class="sm-input"></label><label class="sm-label">Cakupan pengiriman<input id="sm-deliveryCoverage" maxlength="240" class="sm-input" placeholder="Wilayah layanan yang sudah dikonfirmasi"></label></div></section><section class="border-t pt-4 space-y-3"><h3 class="text-xs font-extrabold uppercase tracking-wide text-slate-500">Penawaran dan pengadaan</h3><div class="grid grid-cols-1 sm:grid-cols-3 gap-3"><label class="sm-label">Harga penawaran<input id="sm-quotedPrice" type="number" min="0" step="any" class="sm-input"></label><label class="sm-label">Satuan harga<input id="sm-quoteUnit" maxlength="80" class="sm-input" placeholder="lembar, batang, m², pcs"></label><label class="sm-label">Mata uang<input id="sm-currency" maxlength="3" value="IDR" class="sm-input"></label><label class="sm-label">Tanggal penawaran<input id="sm-quoteDate" type="date" class="sm-input"></label><label class="sm-label">Berlaku sampai<input id="sm-quoteValidUntil" type="date" class="sm-input"></label><label class="sm-label">MOQ / minimum order<input id="sm-moq" type="number" min="0" step="any" class="sm-input"></label><label class="sm-label">Lead time (hari)<input id="sm-leadTimeDays" type="number" min="0" step="any" class="sm-input"></label><label class="sm-label">Biaya pengiriman<input id="sm-freightCost" type="number" min="0" step="any" class="sm-input"></label><label class="sm-label">Biaya instalasi<input id="sm-installationCost" type="number" min="0" step="any" class="sm-input"></label><label class="sm-label sm:col-span-3">Syarat pembayaran<input id="sm-paymentTerms" maxlength="500" class="sm-input" placeholder="Contoh: tunai, tempo, termin. Isi berdasarkan dokumen."></label><label class="sm-label sm:col-span-3">Syarat pengiriman<input id="sm-freightTerms" maxlength="500" class="sm-input" placeholder="Jadwal, area, minimum pengiriman, dan ketentuan ongkir."></label></div></section><section class="border-t pt-4 space-y-3"><h3 class="text-xs font-extrabold uppercase tracking-wide text-slate-500">Kualitas dan relasi proyek</h3><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="sm-label">Catatan kualitas<textarea id="sm-qualityNotes" rows="2" maxlength="2000" class="sm-input"></textarea></label><label class="sm-label">Riwayat cacat / rework<textarea id="sm-defectHistory" rows="2" maxlength="2000" class="sm-input"></textarea></label><label class="sm-label">Tanggal order terakhir<input id="sm-lastOrderDate" type="date" class="sm-input"></label><label class="sm-label">Referensi proyek<input id="sm-projectReference" maxlength="240" class="sm-input"></label><label class="sm-label">PIC internal CSK<input id="sm-internalOwner" maxlength="180" class="sm-input"></label></div></section><section class="border-t pt-4 space-y-3"><h3 class="text-xs font-extrabold uppercase tracking-wide text-slate-500">Verifikasi dan bukti</h3><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="sm-label">Status supplier<select id="sm-verificationStatus" class="sm-input"><option value="candidate">Candidate</option><option value="contacted">Contacted</option><option value="quote_received">Quote Received</option><option value="verified">Verified</option><option value="inactive">Inactive</option></select></label><label class="sm-label">Sumber verifikasi<input id="sm-verificationSource" maxlength="500" class="sm-input" placeholder="Website resmi, quotation, invoice, kunjungan, referensi."></label><label class="sm-label">Verifikator (akun Owner)<input id="sm-verifiedBy" readonly class="sm-input bg-slate-50" placeholder="Terisi otomatis saat status Verified."></label><label class="sm-label">Tanggal verifikasi<input id="sm-lastVerifiedAt" type="date" class="sm-input"></label><label class="sm-label">Tinjauan berikutnya<input id="sm-nextReviewDate" type="date" class="sm-input"></label><label class="sm-label">Referensi bukti<input id="sm-evidenceReference" maxlength="500" class="sm-input" placeholder="Nomor quotation, invoice, URL, atau nama dokumen"></label><label class="sm-label sm:col-span-2">Catatan tambahan<textarea id="sm-notes" rows="3" maxlength="2000" class="sm-input"></textarea></label></div><p class="rounded-lg bg-amber-50 border border-amber-100 p-3 text-[10px] leading-relaxed text-amber-900">Status Verified wajib memiliki sumber verifikasi, identitas akun Owner, referensi bukti, dan tanggal verifikasi. Harga penawaran hanya dianggap memiliki sumber jika satuan, mata uang, tanggal, dan referensi dokumennya lengkap.</p></section><div id="sm-errors" class="hidden rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800" role="alert"></div><div class="flex flex-wrap justify-between items-center gap-2 border-t pt-3"><span class="text-[10px] text-slate-500">Supplier tidak dihapus. Gunakan status Inactive untuk mengarsipkan.</span><div class="flex gap-2"><button type="button" data-sm-action="close" class="px-4 py-2 rounded-lg border text-xs font-bold">Batal</button><button type="submit" class="px-4 py-2 rounded-lg bg-slate-950 text-white text-xs font-bold">Simpan Supplier</button></div></div></form></div>';
  modal.addEventListener('click',function(event){
    var button=event.target.closest('[data-sm-action]');
    if(button&&button.dataset.smAction==='close')modal.classList.add('hidden');
  });
  modal.addEventListener('change',function(event){
    if(event.target.id==='sm-verificationStatus'&&event.target.value==='verified'){
      var identity=currentIdentity();var verifier=el('sm-verifiedBy');var verifiedAt=el('sm-lastVerifiedAt');
      if(verifier)verifier.value=String(identity&&identity.email||'').trim().toLowerCase();
      if(verifiedAt&&!verifiedAt.value)verifiedAt.value=todayLocal();
    }
  });
  modal.addEventListener('submit',function(event){event.preventDefault();saveForm();});
  w.document.body.appendChild(modal);
}
function fieldValues(){
  var names=['legalName','displayName','category','productService','technicalSpec','contactPerson','phone','email','contactSource','location','deliveryCoverage','quotedPrice','quoteUnit','currency','quoteDate','quoteValidUntil','moq','leadTimeDays','paymentTerms','freightTerms','freightCost','installationCost','verificationSource','verifiedBy','qualityNotes','defectHistory','lastOrderDate','projectReference','internalOwner','verificationStatus','lastVerifiedAt','nextReviewDate','evidenceReference','notes'];
  var result={};
  names.forEach(function(name){
    var node=el('sm-'+name);
    result[name]=node?node.value:'';
  });
  return result;
}
function openEditor(id){
  var b=bridge();
  if(!b||!b.isOwner())return notify('Supplier Master hanya dapat diakses Owner.',true);
  var rows=getRows();
  var existing=id?rows.find(function(row){return String(row.id)===String(id);}):null;
  ensureModal();
  var modal=el(modalId);
  modal.classList.remove('hidden');
  el('sm-title').textContent=existing?'Edit Supplier':'Tambah Supplier';
  var fields=['legalName','displayName','category','productService','technicalSpec','contactPerson','phone','email','contactSource','location','deliveryCoverage','quotedPrice','quoteUnit','currency','quoteDate','quoteValidUntil','moq','leadTimeDays','paymentTerms','freightTerms','freightCost','installationCost','verificationSource','verifiedBy','qualityNotes','defectHistory','lastOrderDate','projectReference','internalOwner','verificationStatus','lastVerifiedAt','nextReviewDate','evidenceReference','notes'];
  el('sm-id').value=existing?existing.id:'';
  fields.forEach(function(name){
    var node=el('sm-'+name);
    if(node)node.value=existing&&existing[name]!==undefined&&existing[name]!==null?(['quoteDate','quoteValidUntil','lastOrderDate','lastVerifiedAt','nextReviewDate'].indexOf(name)>=0?dateOnly(existing[name]):existing[name]):(name==='currency'?'IDR':name==='verificationStatus'?'candidate':'');
  });
  var errorBox=el('sm-errors');
  errorBox.classList.add('hidden');
  errorBox.textContent='';
}
function saveForm(){
  var b=bridge();
  if(!b||!b.isOwner())return notify('Supplier Master hanya dapat diubah oleh Owner.',true);
  var id=el('sm-id').value;
  var current=getRows();
  var existing=id?current.find(function(row){return String(row.id)===String(id);}):null;
  var row=normalizeSupplier(fieldValues(),existing);
  if(row.verificationStatus==='verified'){
    if(!row.lastVerifiedAt)row.lastVerifiedAt=todayLocal();
    var priorVerified=existing&&String(existing.verificationStatus||'').toLowerCase()==='verified'&&String(existing.lastVerifiedAt||'')===String(row.lastVerifiedAt||'')&&String(existing.verifiedBy||'').trim();
    var identity=currentIdentity();
    row.verifiedBy=priorVerified?String(existing.verifiedBy):String(identity&&identity.email||'').trim().toLowerCase();
  }else{
    row.verifiedBy=existing?String(existing.verifiedBy||''):'';
  }
  var validation=validateSupplier(row);
  var errorBox=el('sm-errors');
  if(!validation.ok){
    errorBox.innerHTML='<b>Periksa data supplier:</b><ul class="list-disc pl-5 mt-2">'+validation.errors.map(function(message){return'<li>'+esc(message)+'</li>';}).join('')+'</ul>';
    errorBox.classList.remove('hidden');
    return;
  }
  var now=new Date().toISOString();
  row.id=existing?existing.id:supplierId(row.legalName);
  row.createdAt=existing&&existing.createdAt?existing.createdAt:now;
  row.updatedAt=now;
  var next=current.slice();
  var index=next.findIndex(function(item){return String(item.id)===String(row.id);});
  if(index>=0)next[index]=row;else next.push(row);
  saveRows(next).then(function(){
    el(modalId).classList.add('hidden');
    render();
    notify(existing?'Supplier berhasil diperbarui dan diverifikasi ulang.':'Supplier berhasil ditambahkan ke Master Supplier.');
  }).catch(function(error){
    render();
    notify('Supplier belum terverifikasi di Google Sheets. Perubahan tetap berada di antrean Safe Sync: '+String(error&&error.message||error),true);
  });
}
function archiveSupplier(id){
  var b=bridge();
  if(!b||!b.isOwner())return notify('Perubahan status supplier hanya dapat dilakukan Owner.',true);
  var rows=getRows().map(function(row){return normalizeSupplier(row);});
  var supplier=rows.find(function(row){return String(row.id)===String(id);});
  if(!supplier)return;
  var nextStatus=supplier.verificationStatus==='inactive'?'candidate':'inactive';
  if(!w.confirm((nextStatus==='inactive'?'Arsipkan ':'Aktifkan kembali ')+(supplier.displayName||supplier.legalName)+'? Data dan riwayat tetap disimpan.'))return;
  supplier.verificationStatus=nextStatus;
  supplier.updatedAt=new Date().toISOString();
  saveRows(rows).then(function(){
    render();
    notify(nextStatus==='inactive'?'Supplier diarsipkan.':'Supplier dikembalikan ke Candidate.');
  }).catch(function(error){
    render();
    notify('Perubahan status belum terverifikasi di Google Sheets. Perubahan tetap berada di antrean Safe Sync: '+String(error&&error.message||error),true);
  });
}
function render(){
  var root=el(rootId);
  if(!root)return;
  var b=bridge();
  if(!b||!b.isOwner()){
    root.innerHTML='<div class="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800"><b>Akses Owner diperlukan.</b><p class="mt-1 text-xs">Data supplier hanya tersedia untuk Owner CSK.</p></div>';
    return;
  }
  var rows=getRows();
  var q=query.toLowerCase();
  var categories=Array.from(new Set(rows.map(function(row){return String(row.category||'Lainnya');}))).sort();
  var filtered=rows.filter(function(row){
    var hay=[row.legalName,row.displayName,row.category,row.productService,row.location,row.contactPerson].join(' ').toLowerCase();
    return (!q||hay.indexOf(q)>=0)&&(categoryFilter==='all'||String(row.category||'')===categoryFilter)&&(statusFilter==='all'||String(row.verificationStatus||'candidate')===statusFilter);
  }).sort(function(a,b){return String(a.legalName||'').localeCompare(String(b.legalName||''));});
  var verified=rows.filter(function(row){return row.verificationStatus==='verified';}).length;
  var quoteReceived=rows.filter(function(row){return row.verificationStatus==='quote_received';}).length;
  var candidates=rows.filter(function(row){return ['candidate','contacted'].indexOf(row.verificationStatus||'candidate')>=0;}).length;
  var invalidQuotes=rows.filter(function(row){return numberValue(row.quotedPrice)>0&&(!row.quoteDate||!row.quoteUnit||!row.evidenceReference);}).length;
  root.innerHTML='<div class="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden"><div class="bg-gradient-to-r from-slate-950 via-slate-900 to-stone-800 text-white p-4 sm:p-5"><div class="flex flex-wrap items-start justify-between gap-3"><div><span class="inline-flex px-2 py-1 rounded-full bg-white/10 text-orange-200 text-[10px] font-bold uppercase tracking-wide">Procurement Master Data</span><h2 class="text-lg font-bold mt-2">Supplier Master CSK</h2><p class="text-xs text-slate-300 mt-1 max-w-2xl">Satu direktori untuk data pemasok, penawaran, kualitas, dan bukti verifikasi. Harga tidak otomatis mengaktifkan material HPP.</p></div><button data-sm-action="add" class="px-3 py-2 rounded-lg bg-orange-400 text-slate-950 text-xs font-bold">+ Tambah Supplier</button></div><div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4"><div class="rounded-xl bg-white/10 p-3"><div class="text-[10px] text-slate-300">Total supplier</div><b class="text-xl">'+rows.length+'</b></div><div class="rounded-xl bg-white/10 p-3"><div class="text-[10px] text-slate-300">Verified</div><b class="text-xl text-emerald-300">'+verified+'</b></div><div class="rounded-xl bg-white/10 p-3"><div class="text-[10px] text-slate-300">Quote received</div><b class="text-xl text-amber-300">'+quoteReceived+'</b></div><div class="rounded-xl bg-white/10 p-3"><div class="text-[10px] text-slate-300">Perlu bukti harga</div><b class="text-xl">'+invalidQuotes+'</b></div></div></div><div class="p-3 sm:p-4 space-y-3"><div class="grid grid-cols-1 sm:grid-cols-3 gap-2"><input id="sm-search" value="'+esc(query)+'" class="w-full border border-slate-200 rounded-lg p-2.5 text-xs" placeholder="Cari nama, produk, kategori, lokasi..."><select id="sm-category-filter" class="w-full border border-slate-200 rounded-lg p-2.5 text-xs"><option value="all">Semua kategori</option>'+categories.map(function(value){return'<option value="'+esc(value)+'" '+(categoryFilter===value?'selected':'')+'>'+esc(value)+'</option>';}).join('')+'</select><select id="sm-status-filter" class="w-full border border-slate-200 rounded-lg p-2.5 text-xs"><option value="all">Semua status</option><option value="candidate" '+(statusFilter==='candidate'?'selected':'')+'>Candidate</option><option value="contacted" '+(statusFilter==='contacted'?'selected':'')+'>Contacted</option><option value="quote_received" '+(statusFilter==='quote_received'?'selected':'')+'>Quote Received</option><option value="verified" '+(statusFilter==='verified'?'selected':'')+'>Verified</option><option value="inactive" '+(statusFilter==='inactive'?'selected':'')+'>Inactive</option></select></div><div class="flex flex-wrap items-center justify-between gap-2"><span class="text-[10px] text-slate-500">Menampilkan '+filtered.length+' dari '+rows.length+' supplier</span><span class="text-[10px] text-slate-400">'+candidates+' prospek supplier belum terverifikasi</span></div><div class="overflow-x-auto"><table class="w-full min-w-[820px] text-xs"><thead class="bg-slate-50 text-slate-500"><tr><th class="text-left p-3">Supplier</th><th class="text-left p-3">Produk / kategori</th><th class="text-left p-3">Kontak / lokasi</th><th class="text-right p-3">Penawaran terakhir</th><th class="text-center p-3">Status</th><th class="text-right p-3">Aksi</th></tr></thead><tbody>'+(filtered.length?filtered.map(function(row){var price=numberValue(row.quotedPrice);return'<tr class="border-t border-slate-100 hover:bg-slate-50/70"><td class="p-3"><b class="text-slate-900">'+esc(row.displayName||row.legalName)+'</b><div class="text-[10px] text-slate-400 mt-1">'+esc(row.legalName)+'</div><div class="text-[10px] text-slate-400 mt-1">'+esc(row.contactPerson||'PIC belum diisi')+'</div></td><td class="p-3"><div>'+esc(row.productService||'-')+'</div><div class="text-[10px] text-slate-400 mt-1">'+esc(row.category||'-')+'</div></td><td class="p-3"><div>'+esc(row.phone||row.email||'Kontak belum diisi')+'</div><div class="text-[10px] text-slate-400 mt-1">'+esc(row.location||'Lokasi belum diisi')+'</div></td><td class="p-3 text-right">'+(Number.isFinite(price)&&price>0?'<b>'+esc(rupiah(price,row.currency))+'</b><div class="text-[10px] text-slate-400">'+esc(row.quoteUnit||'')+' · '+esc(row.quoteDate||'Tanggal tidak ada')+'</div>':'<span class="text-slate-400">Belum ada</span>')+'</td><td class="p-3 text-center"><span class="inline-flex px-2 py-1 rounded-full text-[10px] font-bold '+statusClass(row.verificationStatus)+'">'+statusLabel(row.verificationStatus)+'</span></td><td class="p-3 text-right whitespace-nowrap"><button data-sm-action="edit" data-id="'+esc(row.id)+'" class="px-2.5 py-1.5 rounded-lg border text-[10px] font-bold">Edit</button> <button data-sm-action="archive" data-id="'+esc(row.id)+'" class="px-2.5 py-1.5 rounded-lg '+(row.verificationStatus==='inactive'?'bg-emerald-50 text-emerald-700':'bg-rose-50 text-rose-700')+' text-[10px] font-bold">'+(row.verificationStatus==='inactive'?'Aktifkan':'Arsipkan')+'</button></td></tr>';}).join(''):'<tr><td colspan="6" class="p-8 text-center text-xs text-slate-500">Belum ada data supplier. Tambahkan pemasok berdasarkan dokumen atau kontak yang benar-benar sudah diperoleh CSK.</td></tr>')+'</tbody></table></div><div class="rounded-xl bg-amber-50 border border-amber-100 p-3 text-[10px] leading-relaxed text-amber-900"><b>Kontrol data:</b> status Verified membutuhkan bukti dan tanggal verifikasi. Penawaran memiliki masa berlaku tersendiri. Supplier yang tidak aktif diarsipkan, bukan dihapus. Direktori ini belum otomatis mengubah harga Master Material atau Purchase Order.</div></div></div>';
  bind(root);
}
function bind(root){
  if(bound)return;
  root.addEventListener('click',function(event){
    var button=event.target.closest('[data-sm-action]');
    if(!button)return;
    var action=button.dataset.smAction;
    if(action==='add')openEditor('');
    if(action==='edit')openEditor(button.dataset.id);
    if(action==='archive')archiveSupplier(button.dataset.id);
  });
  root.addEventListener('input',function(event){
    if(event.target.id==='sm-search'){
      query=event.target.value;
      var cursor=event.target.selectionStart;
      render();
      var input=el('sm-search');
      if(input){input.focus();if(input.setSelectionRange)input.setSelectionRange(cursor,cursor);}
    }
  });
  root.addEventListener('change',function(event){
    if(event.target.id==='sm-category-filter'){categoryFilter=event.target.value;render();}
    if(event.target.id==='sm-status-filter'){statusFilter=event.target.value;render();}
  });
  bound=true;
}
function init(){render();}
w.CSKSupplierMaster={
  render:init,
  openEditor:openEditor,
  archive:archiveSupplier,
  testUtils:{validateSupplier:validateSupplier,normalizeSupplier:normalizeSupplier,validDate:validDate,dateOnly:dateOnly,validPhone:validPhone,validEmail:validEmail,escapeHtml:esc}
};
})(typeof window!=='undefined'?window:null);
