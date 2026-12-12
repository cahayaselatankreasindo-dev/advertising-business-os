/* CSK private ERP LAB — Owner-only supplier register helpers.
 * No supplier or price data is seeded by this module.
 */
(function (root) {
  'use strict';

  const STATUS_LABELS = Object.freeze({
    candidate: 'Kandidat',
    contacted: 'Sudah dihubungi',
    quote_received: 'Penawaran diterima',
    verified: 'Terverifikasi',
    inactive: 'Tidak aktif'
  });
  const STATUS_TONES = Object.freeze({
    candidate: 'bg-slate-100 text-slate-700',
    contacted: 'bg-sky-50 text-sky-700',
    quote_received: 'bg-amber-50 text-amber-800',
    verified: 'bg-emerald-50 text-emerald-700',
    inactive: 'bg-stone-100 text-stone-500'
  });
  const CATEGORIES = Object.freeze([
    { value: 'material', label: 'Bahan baku / material' },
    { value: 'fabrication', label: 'Fabrikasi / maklon' },
    { value: 'printing', label: 'Printing' },
    { value: 'transport', label: 'Transportasi / logistik' },
    { value: 'installation', label: 'Instalasi' },
    { value: 'other', label: 'Lainnya' }
  ]);
  const CATEGORY_VALUES = new Set(CATEGORIES.map(function (item) { return item.value; }));
  const STATUS_VALUES = new Set(Object.keys(STATUS_LABELS));

  function text(value) {
    return String(value == null ? '' : value).trim();
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char];
    });
  }

  function validIsoDate(value) {
    const dateText = text(value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) return false;
    const parsed = new Date(dateText + 'T00:00:00Z');
    return !isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === dateText;
  }

  function validateRecord(record) {
    const item = record && typeof record === 'object' ? record : {};
    const errors = [];
    const id = text(item.id);
    const status = text(item.verificationStatus).toLowerCase();
    if (!/^(QA-LAB-|TEST-)[A-Za-z0-9_-]{1,120}$/.test(id)) errors.push('ID supplier harus memakai prefix QA-LAB- atau TEST-.');
    if (!text(item.name)) errors.push('Nama usaha supplier wajib diisi.');
    if (!CATEGORY_VALUES.has(text(item.category))) errors.push('Kategori supplier belum valid.');
    if (!STATUS_VALUES.has(status)) errors.push('Status verifikasi supplier belum valid.');

    if (item.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text(item.email))) errors.push('Format email usaha tidak valid.');
    if (item.lastVerifiedAt && !validIsoDate(item.lastVerifiedAt)) errors.push('Tanggal verifikasi terakhir harus memakai tanggal yang valid.');
    if (item.nextReviewAt && !validIsoDate(item.nextReviewAt)) errors.push('Tanggal review berikutnya harus memakai tanggal yang valid.');

    if (item.minimumOrder !== '' && item.minimumOrder !== null && item.minimumOrder !== undefined) {
      const minimumOrder = Number(item.minimumOrder);
      if (!Number.isFinite(minimumOrder) || minimumOrder < 0) errors.push('MOQ harus berupa angka nol atau lebih.');
    }
    if (item.leadTimeDays !== '' && item.leadTimeDays !== null && item.leadTimeDays !== undefined) {
      const leadTimeDays = Number(item.leadTimeDays);
      if (!Number.isInteger(leadTimeDays) || leadTimeDays < 0) errors.push('Lead time harus berupa jumlah hari bulat nol atau lebih.');
    }

    if (status === 'verified') {
      if (!text(item.verificationSource)) errors.push('Sumber verifikasi wajib diisi sebelum supplier ditandai terverifikasi.');
      if (!text(item.verifiedBy)) errors.push('Nama verifier wajib diisi sebelum supplier ditandai terverifikasi.');
      if (!validIsoDate(item.lastVerifiedAt)) errors.push('Tanggal verifikasi terakhir yang valid wajib diisi untuk status terverifikasi.');
    }

    const limits = {
      name: 160, category: 40, productsServices: 500, specification: 500,
      contactPerson: 120, phone: 60, email: 160, sourceOfContact: 240,
      location: 240, deliveryCoverage: 240, paymentTerms: 240, freightTerms: 240,
      qualityNotes: 500, reliabilityNotes: 500, verificationSource: 400,
      verifiedBy: 120, notes: 1000
    };
    Object.keys(limits).forEach(function (key) {
      const value = text(item[key]);
      if (value.length > limits[key]) errors.push(key + ' melebihi batas ' + limits[key] + ' karakter.');
      if (/^\s*=/.test(value)) errors.push(key + ' tidak boleh berisi formula spreadsheet.');
    });
    [
      ['name', item.name], ['category', item.category], ['productsServices', item.productsServices],
      ['specification', item.specification], ['contactPerson', item.contactPerson],
      ['phone', item.phone], ['email', item.email], ['sourceOfContact', item.sourceOfContact],
      ['location', item.location], ['deliveryCoverage', item.deliveryCoverage],
      ['paymentTerms', item.paymentTerms], ['freightTerms', item.freightTerms],
      ['qualityNotes', item.qualityNotes], ['reliabilityNotes', item.reliabilityNotes],
      ['verificationSource', item.verificationSource], ['verifiedBy', item.verifiedBy],
      ['notes', item.notes]
    ].forEach(function (pair) {
      if (/^\s*=/.test(text(pair[1]))) errors.push(pair[0] + ' tidak boleh berisi formula spreadsheet.');
    });
    return { valid: errors.length === 0, errors: errors };
  }

  function optionalNumber(value, integerOnly) {
    const raw = text(value);
    if (!raw) return '';
    const number = Number(raw);
    if (!Number.isFinite(number) || number < 0 || (integerOnly && !Number.isInteger(number))) return raw;
    return number;
  }

  function buildRecord(existing, input, nowValue) {
    const old = existing && typeof existing === 'object' ? existing : {};
    const source = input && typeof input === 'object' ? input : {};
    const now = nowValue ? new Date(nowValue).toISOString() : new Date().toISOString();
    const record = {
      id: text(old.id || source.id),
      name: text(source.name),
      category: text(source.category),
      productsServices: text(source.productsServices),
      specification: text(source.specification),
      contactPerson: text(source.contactPerson),
      phone: text(source.phone),
      email: text(source.email).toLowerCase(),
      sourceOfContact: text(source.sourceOfContact),
      location: text(source.location),
      deliveryCoverage: text(source.deliveryCoverage),
      minimumOrder: optionalNumber(source.minimumOrder, false),
      leadTimeDays: optionalNumber(source.leadTimeDays, true),
      paymentTerms: text(source.paymentTerms),
      freightTerms: text(source.freightTerms),
      qualityNotes: text(source.qualityNotes),
      reliabilityNotes: text(source.reliabilityNotes),
      verificationStatus: text(source.verificationStatus || old.verificationStatus || 'candidate').toLowerCase(),
      verificationSource: text(source.verificationSource),
      verifiedBy: text(source.verifiedBy),
      lastVerifiedAt: text(source.lastVerifiedAt),
      nextReviewAt: text(source.nextReviewAt),
      notes: text(source.notes),
      createdAt: text(old.createdAt) || now,
      updatedAt: now
    };
    const validation = validateRecord(record);
    return { record: record, valid: validation.valid, errors: validation.errors };
  }

  function renderList(records, options) {
    const opts = options || {};
    const search = text(opts.search).toLowerCase();
    const statusFilter = text(opts.status);
    const rows = (Array.isArray(records) ? records : []).filter(function (item) {
      if (!item || typeof item !== 'object') return false;
      if (statusFilter && text(item.verificationStatus) !== statusFilter) return false;
      const haystack = [
        item.name, item.category, item.productsServices, item.specification,
        item.contactPerson, item.phone, item.email, item.location, item.deliveryCoverage
      ].join(' ').toLowerCase();
      return !search || haystack.indexOf(search) >= 0;
    }).slice().sort(function (a, b) {
      return text(a.name).localeCompare(text(b.name), 'id');
    });

    if (!rows.length) {
      return '<div class="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">Belum ada supplier pada filter ini. Tambahkan data dari dokumen atau kontak supplier yang benar-benar sudah diterima CSK.</div>';
    }

    return rows.map(function (item) {
      const id = escapeHtml(item.id);
      const status = text(item.verificationStatus);
      const label = STATUS_LABELS[status] || 'Status tidak dikenal';
      const tone = STATUS_TONES[status] || 'bg-rose-50 text-rose-700';
      const contact = [text(item.contactPerson), text(item.phone), text(item.email)].filter(Boolean).join(' · ');
      const commercial = [];
      if (item.minimumOrder !== '' && item.minimumOrder !== null && item.minimumOrder !== undefined) commercial.push('MOQ ' + text(item.minimumOrder));
      if (item.leadTimeDays !== '' && item.leadTimeDays !== null && item.leadTimeDays !== undefined) commercial.push('Lead time ' + text(item.leadTimeDays) + ' hari');
      const verification = status === 'verified'
        ? '<p class="mt-2 text-[11px] text-emerald-700">Diverifikasi oleh ' + escapeHtml(item.verifiedBy) + ' · ' + escapeHtml(item.lastVerifiedAt) + '</p>'
        : '';
      const review = item.nextReviewAt
        ? '<p class="mt-1 text-[11px] text-slate-500">Review berikutnya: ' + escapeHtml(item.nextReviewAt) + '</p>'
        : '<p class="mt-1 text-[11px] text-amber-700">Tanggal review belum ditentukan.</p>';
      const deactivate = status === 'inactive' ? '' :
        '<button type="button" data-supplier-inactivate="' + id + '" class="min-h-9 rounded-lg border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-800">Nonaktifkan</button>';
      return '<article class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm min-w-0">' +
        '<div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">' +
          '<div class="min-w-0"><div class="flex flex-wrap items-center gap-2"><h3 class="font-bold text-sm text-slate-900 break-words">' + escapeHtml(item.name) + '</h3><span class="rounded-full px-2 py-1 text-[10px] font-bold ' + tone + '">' + escapeHtml(label) + '</span></div>' +
          '<p class="mt-1 text-[10px] text-slate-400">' + id + ' · ' + escapeHtml(CATEGORIES.find(function (c) { return c.value === item.category; })?.label || item.category || '-') + '</p>' +
          (item.productsServices ? '<p class="mt-2 text-xs text-slate-700 break-words">' + escapeHtml(item.productsServices) + '</p>' : '') +
          (item.specification ? '<p class="mt-1 text-[11px] text-slate-500 break-words">Spesifikasi: ' + escapeHtml(item.specification) + '</p>' : '') +
          (contact ? '<p class="mt-2 text-[11px] text-slate-600 break-words">' + escapeHtml(contact) + '</p>' : '<p class="mt-2 text-[11px] text-slate-400">Kontak belum dicatat.</p>') +
          (item.location || item.deliveryCoverage ? '<p class="mt-1 text-[11px] text-slate-500 break-words">' + escapeHtml([item.location, item.deliveryCoverage].filter(Boolean).join(' · ')) + '</p>' : '') +
          (commercial.length ? '<p class="mt-1 text-[11px] text-slate-600">' + escapeHtml(commercial.join(' · ')) + '</p>' : '') +
          (item.qualityNotes || item.reliabilityNotes ? '<p class="mt-1 text-[11px] text-slate-500 break-words">' + escapeHtml([item.qualityNotes, item.reliabilityNotes].filter(Boolean).join(' · ')) + '</p>' : '') +
          verification + review + '</div>' +
          '<div class="flex sm:flex-col gap-2 shrink-0"><button type="button" data-supplier-edit="' + id + '" class="min-h-9 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white">Edit</button>' + deactivate + '</div>' +
        '</div></article>';
    }).join('');
  }

  root.CSKSupplierRegistry = Object.freeze({
    STATUS_LABELS: STATUS_LABELS,
    CATEGORIES: CATEGORIES,
    validIsoDate: validIsoDate,
    escapeHtml: escapeHtml,
    validateRecord: validateRecord,
    buildRecord: buildRecord,
    renderList: renderList
  });
})(typeof window !== 'undefined' ? window : this);
