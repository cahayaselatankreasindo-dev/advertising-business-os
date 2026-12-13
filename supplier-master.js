/* CSK Supplier Master — Owner-only vendor identity and procurement terms. */
(function (root) {
  'use strict';
  const STATUS = Object.freeze({ pending: 'Menunggu verifikasi', verified: 'Terverifikasi', rejected: 'Ditolak' });
  const FIELDS = ['legalName','displayName','category','productService','technicalSpec','contactPerson','phone','email','contactSource','location','deliveryCoverage','moq','leadTimeDays','paymentTerms','freightTerms','qualityNotes','defectHistory','lastOrderDate','projectReference','internalOwner','verificationStatus','verificationSource','nextReviewDate','evidenceReference','notes'];
  function text(value) { return String(value == null ? '' : value).trim(); }
  function escapeHtml(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function normalizeSupplier(input) {
    const source = input && typeof input === 'object' ? input : {};
    const out = {};
    FIELDS.forEach(field => { out[field] = text(source[field]); });
    out.id = text(source.id);
    out.leadTimeDays = out.leadTimeDays;
    out.verificationStatus = Object.prototype.hasOwnProperty.call(STATUS, out.verificationStatus) ? out.verificationStatus : 'pending';
    out.verifiedBy = text(source.verifiedBy);
    out.lastVerifiedAt = text(source.lastVerifiedAt);
    out.updatedAt = text(source.updatedAt);
    return out;
  }
  function isValidDateKey(value) {
    const raw = text(value);
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(raw)) return false;
    const date = new Date(raw + 'T00:00:00.000Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === raw;
  }
  function validateSupplier(input) {
    const item = normalizeSupplier(input);
    if (!item.legalName) return 'Nama badan usaha wajib diisi.';
    if (!item.category) return 'Kategori supplier wajib dipilih.';
    if (!item.productService) return 'Produk atau jasa yang disuplai wajib diisi.';
    if (item.verificationStatus === 'verified' && !item.verificationSource && !item.evidenceReference) return 'Supplier terverifikasi wajib memiliki sumber verifikasi atau referensi bukti.';
    if (item.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.email)) return 'Format email supplier tidak valid.';
    if (item.leadTimeDays && !/^\d+$/.test(item.leadTimeDays)) return 'Lead time harus berupa angka nol atau lebih.';
    if (item.lastOrderDate && !isValidDateKey(item.lastOrderDate)) return 'Tanggal order terakhir tidak valid.';
    if (item.nextReviewDate && !isValidDateKey(item.nextReviewDate)) return 'Tanggal tinjauan berikutnya tidak valid.';
    return '';
  }
  function filterSuppliers(items, query, status) {
    const q = text(query).toLowerCase();
    return (Array.isArray(items) ? items : []).filter(item => {
      const haystack = [item.legalName,item.displayName,item.category,item.productService,item.contactPerson,item.phone,item.email,item.location].join(' ').toLowerCase();
      return (!q || haystack.includes(q)) && (!status || status === 'all' || item.verificationStatus === status);
    });
  }
  function makeId() {
    const suffix = root.crypto && typeof root.crypto.randomUUID === 'function' ? root.crypto.randomUUID().replace(/-/g,'').slice(0,12).toUpperCase() : Date.now().toString(36).toUpperCase();
    return 'SUP-' + suffix;
  }
  function appDb() { return db; }
  function identity() { return root.CSKAuth && typeof root.CSKAuth.getIdentity === 'function' ? root.CSKAuth.getIdentity() : null; }
  function isOwner() { const current = identity(); return !!current && current.role === 'owner'; }
  function toast(message, error) { if (typeof root.showToast === 'function') root.showToast(message, !!error); }
  function ensurePage() {
    let page = root.document.getElementById('page-suppliers');
    if (page) return page;
    const main = root.document.querySelector('main');
    if (!main) return null;
    const markup = `
      <section id="page-suppliers" class="page-content hidden space-y-5" aria-hidden="true" style="display:none">
        <div class="flex flex-wrap items-start justify-between gap-3"><div><span class="inline-flex px-2 py-1 rounded bg-orange-100 text-orange-800 text-[10px] font-bold uppercase">Master Data · Owner</span><h1 class="text-2xl font-bold text-slate-900 mt-2">Supplier Master</h1><p class="text-sm text-slate-500">Database vendor, cakupan suplai, syarat pengadaan, kualitas, dan bukti verifikasi.</p></div><button type="button" id="supplier-new" class="px-4 py-2 rounded-lg bg-orange-600 text-white text-sm font-semibold"><i class="fa fa-plus mr-1"></i> Supplier Baru</button></div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3" id="supplier-stats"></div>
        <div class="bg-white border border-stone-200 rounded-xl p-4 space-y-3"><div class="flex flex-wrap gap-2"><input id="supplier-search" type="search" class="flex-1 min-w-48 p-2 border rounded-lg text-sm" placeholder="Cari nama, kategori, produk, PIC, lokasi"><select id="supplier-filter" class="p-2 border rounded-lg text-sm"><option value="all">Semua status</option><option value="pending">Menunggu verifikasi</option><option value="verified">Terverifikasi</option><option value="rejected">Ditolak</option></select></div><p id="supplier-count" class="text-xs text-slate-500"></p><div id="supplier-list" class="grid grid-cols-1 xl:grid-cols-2 gap-3"></div><div id="supplier-empty" class="hidden rounded-xl border border-dashed border-stone-300 p-8 text-center text-sm text-stone-500">Belum ada supplier. Tambahkan vendor yang datanya sudah tersedia.</div></div>
        <div id="supplier-editor" class="hidden bg-white border border-stone-200 rounded-xl p-4 sm:p-5 space-y-4"><div class="flex items-center justify-between gap-3"><div><h2 id="supplier-editor-title" class="font-bold text-lg">Supplier Baru</h2><p class="text-xs text-slate-500">Harga item dan histori harga tetap dicatat di Materials atau Services.</p></div><button type="button" id="supplier-cancel" class="text-sm text-slate-500">Tutup</button></div>
          <form id="supplier-form" class="space-y-4"><input type="hidden" name="id"><div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label class="text-xs font-semibold text-slate-600">Nama badan usaha *<input required name="legalName" class="mt-1 w-full p-2 border rounded-lg text-sm" maxlength="180"></label>
            <label class="text-xs font-semibold text-slate-600">Nama tampilan<input name="displayName" class="mt-1 w-full p-2 border rounded-lg text-sm" maxlength="180"></label>
            <label class="text-xs font-semibold text-slate-600">Kategori *<select required name="category" class="mt-1 w-full p-2 border rounded-lg text-sm"><option value="">Pilih kategori</option><option value="material">Material</option><option value="jasa">Jasa</option><option value="logistik">Logistik</option><option value="subkontraktor">Subkontraktor</option><option value="lainnya">Lainnya</option></select></label>
            <label class="text-xs font-semibold text-slate-600">Produk / jasa yang disuplai *<input required name="productService" class="mt-1 w-full p-2 border rounded-lg text-sm" maxlength="240"></label>
            <label class="text-xs font-semibold text-slate-600 sm:col-span-2">Spesifikasi teknis<textarea name="technicalSpec" rows="2" class="mt-1 w-full p-2 border rounded-lg text-sm"></textarea></label>
            <label class="text-xs font-semibold text-slate-600">PIC supplier<input name="contactPerson" class="mt-1 w-full p-2 border rounded-lg text-sm"></label><label class="text-xs font-semibold text-slate-600">Telepon / WhatsApp<input name="phone" class="mt-1 w-full p-2 border rounded-lg text-sm" inputmode="tel"></label>
            <label class="text-xs font-semibold text-slate-600">Email<input name="email" type="email" class="mt-1 w-full p-2 border rounded-lg text-sm"></label><label class="text-xs font-semibold text-slate-600">Sumber kontak<input name="contactSource" class="mt-1 w-full p-2 border rounded-lg text-sm" placeholder="Referensi, website, marketplace, dll."></label>
            <label class="text-xs font-semibold text-slate-600">Lokasi<input name="location" class="mt-1 w-full p-2 border rounded-lg text-sm"></label><label class="text-xs font-semibold text-slate-600">Cakupan pengiriman<input name="deliveryCoverage" class="mt-1 w-full p-2 border rounded-lg text-sm"></label>
            <label class="text-xs font-semibold text-slate-600">MOQ<input name="moq" class="mt-1 w-full p-2 border rounded-lg text-sm" placeholder="Contoh: 1 lembar / 10 pcs"></label><label class="text-xs font-semibold text-slate-600">Lead time (hari)<input name="leadTimeDays" type="number" min="0" step="1" class="mt-1 w-full p-2 border rounded-lg text-sm"></label>
            <label class="text-xs font-semibold text-slate-600">Syarat pembayaran<input name="paymentTerms" class="mt-1 w-full p-2 border rounded-lg text-sm"></label><label class="text-xs font-semibold text-slate-600">Syarat pengiriman<input name="freightTerms" class="mt-1 w-full p-2 border rounded-lg text-sm"></label>
            <label class="text-xs font-semibold text-slate-600">PIC internal<input name="internalOwner" class="mt-1 w-full p-2 border rounded-lg text-sm"></label><label class="text-xs font-semibold text-slate-600">Status verifikasi<select name="verificationStatus" class="mt-1 w-full p-2 border rounded-lg text-sm"><option value="pending">Menunggu verifikasi</option><option value="verified">Terverifikasi</option><option value="rejected">Ditolak</option></select></label>
            <label class="text-xs font-semibold text-slate-600">Sumber verifikasi<input name="verificationSource" class="mt-1 w-full p-2 border rounded-lg text-sm" placeholder="Invoice, quotation, website resmi, dll."></label><label class="text-xs font-semibold text-slate-600">Tinjauan berikutnya<input name="nextReviewDate" type="date" class="mt-1 w-full p-2 border rounded-lg text-sm"></label>
            <label class="text-xs font-semibold text-slate-600 sm:col-span-2">Referensi bukti<input name="evidenceReference" class="mt-1 w-full p-2 border rounded-lg text-sm" placeholder="URL atau nomor dokumen bukti"></label>
            <label class="text-xs font-semibold text-slate-600 sm:col-span-2">Catatan kualitas<textarea name="qualityNotes" rows="2" class="mt-1 w-full p-2 border rounded-lg text-sm"></textarea></label><label class="text-xs font-semibold text-slate-600 sm:col-span-2">Riwayat cacat / kendala<textarea name="defectHistory" rows="2" class="mt-1 w-full p-2 border rounded-lg text-sm"></textarea></label>
            <label class="text-xs font-semibold text-slate-600">Tanggal order terakhir<input name="lastOrderDate" type="date" class="mt-1 w-full p-2 border rounded-lg text-sm"></label><label class="text-xs font-semibold text-slate-600">Referensi proyek<input name="projectReference" class="mt-1 w-full p-2 border rounded-lg text-sm"></label>
            <label class="text-xs font-semibold text-slate-600 sm:col-span-2">Catatan tambahan<textarea name="notes" rows="2" class="mt-1 w-full p-2 border rounded-lg text-sm"></textarea></label>
          </div><p class="text-[11px] text-slate-500">Supplier baru tersimpan di cloud setelah sinkronisasi Owner berhasil dibaca kembali. Status Terverifikasi harus didukung sumber bukti yang dapat diperiksa.</p><div class="flex flex-wrap gap-2"><button type="submit" id="supplier-save" class="px-4 py-2 rounded-lg bg-stone-900 text-white text-sm font-semibold">Simpan & Sinkronkan</button><button type="button" id="supplier-reset" class="px-4 py-2 rounded-lg border text-sm">Kosongkan</button></div></form>
        </div>
      </section>`;
    main.insertAdjacentHTML('beforeend', markup);
    return root.document.getElementById('page-suppliers');
  }
  function ensureNavigation() {
    const desktop = root.document.querySelector('aside nav');
    if (desktop && !root.document.getElementById('nav-suppliers')) desktop.insertAdjacentHTML('beforeend', '<button id="nav-suppliers" onclick="nav(\'suppliers\')" class="nav-btn pillar-supplier w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-slate-800 hover:text-white transition"><i class="fa fa-truck w-5 text-orange-400"></i> Supplier Master</button>');
    const mobile = root.document.querySelector('.csk-mobile-more-grid');
    if (mobile && !root.document.getElementById('mobile-nav-suppliers')) mobile.insertAdjacentHTML('beforeend', '<button id="mobile-nav-suppliers" onclick="mobileGo(\'suppliers\')" class="pillar-supplier"><i class="fa fa-truck"></i>Supplier Master</button>');
  }
  function openEditor(item) {
    const page = root.document.getElementById('supplier-editor');
    const form = root.document.getElementById('supplier-form');
    if (!page || !form) return;
    form.reset();
    if (item) Array.prototype.forEach.call(form.elements, element => { if (element.name && Object.prototype.hasOwnProperty.call(item, element.name)) element.value = item[element.name] == null ? '' : item[element.name]; });
    root.document.getElementById('supplier-editor-title').textContent = item ? 'Edit Supplier' : 'Supplier Baru';
    page.classList.remove('hidden');
    page.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function render() {
    const page = root.document.getElementById('page-suppliers');
    if (!page) return;
    if (!isOwner()) { page.style.display = 'none'; page.classList.add('hidden'); page.setAttribute('aria-hidden', 'true'); return; }
    const state = appDb();
    state.suppliers = Array.isArray(state.suppliers) ? state.suppliers : [];
    const query = root.document.getElementById('supplier-search').value || '';
    const status = root.document.getElementById('supplier-filter').value || 'all';
    const rows = filterSuppliers(state.suppliers, query, status);
    const verified = state.suppliers.filter(item => item.verificationStatus === 'verified').length;
    const pending = state.suppliers.filter(item => !item.verificationStatus || item.verificationStatus === 'pending').length;
    root.document.getElementById('supplier-stats').innerHTML = [['Total supplier',state.suppliers.length,'Database vendor'],['Terverifikasi',verified,'Memiliki bukti verifikasi'],['Menunggu verifikasi',pending,'Belum boleh dipakai sebagai supplier terverifikasi']].map(stat => '<article class="bg-white border border-stone-200 rounded-xl p-4"><p class="text-xs text-stone-500">'+escapeHtml(stat[0])+'</p><strong class="block text-2xl mt-2">'+stat[1]+'</strong><p class="text-[11px] text-stone-400 mt-1">'+escapeHtml(stat[2])+'</p></article>').join('');
    root.document.getElementById('supplier-count').textContent = rows.length + ' dari ' + state.suppliers.length + ' supplier';
    root.document.getElementById('supplier-empty').classList.toggle('hidden', rows.length > 0);
    root.document.getElementById('supplier-list').innerHTML = rows.map(item => {
      const statusKey = Object.prototype.hasOwnProperty.call(STATUS, item.verificationStatus) ? item.verificationStatus : 'pending';
      const label = STATUS[statusKey];
      return '<article class="bg-white border border-stone-200 rounded-xl p-4 space-y-3 min-w-0"><div class="flex items-start justify-between gap-3"><div class="min-w-0"><h3 class="font-semibold text-sm text-stone-900 break-words">'+escapeHtml(item.displayName || item.legalName)+'</h3><p class="text-xs text-stone-500 break-words">'+escapeHtml(item.legalName)+'</p></div><span class="shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold '+(statusKey === 'verified' ? 'bg-emerald-50 text-emerald-700' : statusKey === 'rejected' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700')+'">'+escapeHtml(label)+'</span></div><div class="grid grid-cols-2 gap-2 text-xs"><div><span class="text-stone-400">Kategori</span><p class="font-medium text-stone-700">'+escapeHtml(item.category)+'</p></div><div><span class="text-stone-400">Produk / jasa</span><p class="font-medium text-stone-700 break-words">'+escapeHtml(item.productService)+'</p></div><div><span class="text-stone-400">PIC</span><p class="font-medium text-stone-700">'+escapeHtml(item.contactPerson || '-')+'</p></div><div><span class="text-stone-400">Kontak</span><p class="font-medium text-stone-700 break-words">'+escapeHtml(item.phone || item.email || '-')+'</p></div><div><span class="text-stone-400">Lokasi</span><p class="font-medium text-stone-700">'+escapeHtml(item.location || '-')+'</p></div><div><span class="text-stone-400">Lead time</span><p class="font-medium text-stone-700">'+escapeHtml(item.leadTimeDays ? item.leadTimeDays+' hari' : '-')+'</p></div></div>'+(item.qualityNotes ? '<p class="text-xs text-stone-600 border-t pt-2">'+escapeHtml(item.qualityNotes)+'</p>' : '')+'<div class="flex items-center justify-between gap-2 border-t pt-3"><span class="text-[10px] text-stone-400">ID: '+escapeHtml(item.id)+'</span><button type="button" class="px-3 py-2 rounded-lg border text-xs font-semibold" data-edit-id="'+escapeHtml(item.id)+'"><i class="fa fa-pencil mr-1"></i>Edit</button></div></article>';
    }).join('');
  }
  async function save(event) {
    event.preventDefault();
    if (!isOwner()) { toast('Supplier Master hanya dapat diubah oleh Owner.', true); return; }
    if (!root.CSKAuth || !root.CSKAuth.isReady || !root.CSKAuth.isReady()) { toast('Sesi cloud belum siap. Masuk kembali sebelum menyimpan supplier.', true); return; }
    const form = root.document.getElementById('supplier-form');
    const data = {};
    FIELDS.forEach(field => { data[field] = form.elements.namedItem(field).value || ''; });
    const existingId = text(form.elements.namedItem('id').value);
    const previous = appDb().suppliers.find(item => String(item.id) === existingId) || null;
    data.id = existingId || makeId();
    data.updatedAt = new Date().toISOString();
    const currentIdentity = identity();
    data.verifiedBy = data.verificationStatus === 'verified' ? ((currentIdentity && currentIdentity.email) || 'Owner') : (previous ? previous.verifiedBy : '');
    data.lastVerifiedAt = data.verificationStatus === 'verified' ? new Date().toISOString().slice(0,10) : (previous ? previous.lastVerifiedAt : '');
    const item = normalizeSupplier(data);
    const error = validateSupplier(item);
    if (error) { toast(error, true); return; }
    const list = appDb().suppliers;
    if (existingId) {
      const index = list.findIndex(row => String(row.id) === existingId);
      if (index < 0) { toast('Supplier yang diedit tidak ditemukan. Tarik data cloud lalu coba lagi.', true); return; }
      list[index] = item;
    } else list.unshift(item);
    if (typeof root.saveDB === 'function') root.saveDB(true);
    render();
    const button = root.document.getElementById('supplier-save');
    button.disabled = true;
    button.textContent = 'Memverifikasi sinkronisasi…';
    try {
      const ok = await root.CSKAuth.sync(false);
      if (!ok) throw new Error('Sinkronisasi belum terverifikasi. Data tetap berada di sesi ini; jangan tutup aplikasi sebelum status cloud berhasil.');
      toast('Supplier tersimpan dan terverifikasi melalui read-back.');
      root.document.getElementById('supplier-editor').classList.add('hidden');
      form.reset();
      render();
    } catch (error) {
      toast(error.message || 'Sinkronisasi supplier gagal.', true);
    } finally {
      button.disabled = false;
      button.textContent = 'Simpan & Sinkronkan';
    }
  }
  function mount() {
    if (!root.document || !root.document.querySelector('main')) return;
    ensurePage();
    ensureNavigation();
    root.document.getElementById('supplier-search').addEventListener('input', render);
    root.document.getElementById('supplier-filter').addEventListener('change', render);
    root.document.getElementById('supplier-form').addEventListener('submit', save);
    root.document.getElementById('supplier-new').addEventListener('click', () => openEditor(null));
    root.document.getElementById('supplier-cancel').addEventListener('click', () => root.document.getElementById('supplier-editor').classList.add('hidden'));
    root.document.getElementById('supplier-reset').addEventListener('click', () => openEditor(null));
    root.document.getElementById('supplier-list').addEventListener('click', event => {
      const button = event.target.closest('[data-edit-id]');
      if (!button) return;
      const item = appDb().suppliers.find(row => String(row.id) === button.getAttribute('data-edit-id'));
      if (item) openEditor(item);
    });
    const originalNav = root.nav;
    if (typeof originalNav === 'function' && !root.__cskSupplierNavWrapped) {
      root.nav = function (page) {
        if (page === 'suppliers' && !isOwner()) { toast('Supplier Master hanya tersedia untuk Owner.', true); return false; }
        const result = originalNav.apply(this, arguments);
        if (page === 'suppliers') render();
        return result;
      };
      root.__cskSupplierNavWrapped = true;
    }
    const originalRenderAll = root.renderAll;
    if (typeof originalRenderAll === 'function' && !root.__cskSupplierRenderWrapped) {
      root.renderAll = function () { const result = originalRenderAll.apply(this, arguments); if (appDb()) render(); return result; };
      root.__cskSupplierRenderWrapped = true;
    }
    const originalApplyRole = root.applyRoleUI;
    if (typeof originalApplyRole === 'function' && !root.__cskSupplierRoleWrapped) {
      root.applyRoleUI = function () {
        const result = originalApplyRole.apply(this, arguments);
        const visible = isOwner();
        ['nav-suppliers','mobile-nav-suppliers'].forEach(id => { const element = root.document.getElementById(id); if (element) element.style.display = visible ? '' : 'none'; });
        if (!visible) { const page = root.document.getElementById('page-suppliers'); if (page) { page.style.display = 'none'; page.classList.add('hidden'); page.setAttribute('aria-hidden','true'); } }
        return result;
      };
      root.__cskSupplierRoleWrapped = true;
    }
    const originalLoadDB = root.loadDB;
    if (typeof originalLoadDB === 'function' && !root.__cskSupplierLoadWrapped) {
      root.loadDB = function () { const result = originalLoadDB.apply(this, arguments); appDb().suppliers = Array.isArray(appDb().suppliers) ? appDb().suppliers : []; return result; };
      root.__cskSupplierLoadWrapped = true;
    }
    appDb().suppliers = Array.isArray(appDb().suppliers) ? appDb().suppliers : [];
    render();
  }
  const api = Object.freeze({ STATUS, normalizeSupplier, validateSupplier, filterSuppliers, makeId, escapeHtml, mount, render, edit: openEditor });
  root.CSKSupplierMaster = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root.document) {
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', mount, { once: true });
    else mount();
  }
})(typeof window !== 'undefined' ? window : globalThis);
