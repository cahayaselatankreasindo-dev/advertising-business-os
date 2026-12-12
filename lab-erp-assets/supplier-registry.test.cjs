'use strict';

const assert = require('node:assert/strict');
const SupplierRegistry = require('./supplier-registry.js').CSKSupplierRegistry;

assert.ok(SupplierRegistry, 'supplier registry module exports its API');
assert.deepEqual(
  Object.keys(SupplierRegistry.STATUS_LABELS).sort(),
  ['candidate', 'contacted', 'inactive', 'quote_received', 'verified'].sort()
);

const candidate = SupplierRegistry.buildRecord(null, {
  id: 'QA-LAB-SUP-00000001',
  name: 'Supplier Uji',
  category: 'material',
  productsServices: 'Bahan lembaran',
  specification: 'Spesifikasi berdasarkan dokumen penawaran',
  contactPerson: 'PIC Uji',
  phone: '+62 800 0000 0000',
  email: 'SUPPLIER@example.test',
  sourceOfContact: 'Kartu nama yang diterima Owner',
  location: 'Jakarta',
  deliveryCoverage: 'Jabodetabek',
  minimumOrder: '10',
  leadTimeDays: '5',
  paymentTerms: 'DP sesuai penawaran',
  freightTerms: 'Ongkir sesuai alamat',
  qualityNotes: 'Belum ada riwayat evaluasi',
  reliabilityNotes: 'Belum ada riwayat pesanan',
  verificationStatus: 'candidate',
  verificationSource: '',
  verifiedBy: '',
  lastVerifiedAt: '',
  nextReviewAt: '2027-01-15',
  notes: 'Data sintetis untuk pengujian'
}, '2026-12-13T08:00:00.000Z');

assert.equal(candidate.valid, true);
assert.equal(candidate.record.email, 'supplier@example.test');
assert.equal(candidate.record.phone, '+62 800 0000 0000');
assert.equal(candidate.record.minimumOrder, 10);
assert.equal(candidate.record.leadTimeDays, 5);
assert.equal(candidate.record.createdAt, '2026-12-13T08:00:00.000Z');
assert.equal(candidate.record.updatedAt, '2026-12-13T08:00:00.000Z');
assert.equal(Object.prototype.hasOwnProperty.call(candidate.record, 'price'), false);
assert.equal(Object.prototype.hasOwnProperty.call(candidate.record, 'priceHistory'), false);

const missingEvidence = SupplierRegistry.buildRecord(null, {
  id: 'QA-LAB-SUP-00000002',
  name: 'Supplier Belum Terverifikasi',
  category: 'printing',
  verificationStatus: 'verified'
}, '2026-12-13T08:00:00.000Z');
assert.equal(missingEvidence.valid, false);
assert.match(missingEvidence.errors.join(' '), /Sumber verifikasi wajib diisi/);
assert.match(missingEvidence.errors.join(' '), /Nama verifier wajib diisi/);
assert.match(missingEvidence.errors.join(' '), /Tanggal verifikasi terakhir yang valid wajib diisi/);

const verified = SupplierRegistry.buildRecord(null, {
  id: 'QA-LAB-SUP-00000003',
  name: 'Supplier Terverifikasi',
  category: 'fabrication',
  verificationStatus: 'verified',
  verificationSource: 'Quotation Q-TEST-001 tanggal 2026-12-10',
  verifiedBy: 'owner@example.test',
  lastVerifiedAt: '2026-12-10',
  nextReviewAt: '2027-03-10'
}, '2026-12-13T08:00:00.000Z');
assert.equal(verified.valid, true);

const invalidDate = SupplierRegistry.buildRecord(null, {
  id: 'QA-LAB-SUP-00000004',
  name: 'Supplier Tanggal Salah',
  category: 'transport',
  verificationStatus: 'verified',
  verificationSource: 'Dokumen uji',
  verifiedBy: 'owner@example.test',
  lastVerifiedAt: '2026-02-30'
}, '2026-12-13T08:00:00.000Z');
assert.equal(invalidDate.valid, false);
assert.match(invalidDate.errors.join(' '), /Tanggal verifikasi terakhir/);

const invalidEmail = SupplierRegistry.buildRecord(null, {
  id: 'QA-LAB-SUP-00000005',
  name: 'Supplier Email Salah',
  category: 'other',
  email: 'bukan-email',
  verificationStatus: 'contacted'
}, '2026-12-13T08:00:00.000Z');
assert.equal(invalidEmail.valid, false);
assert.match(invalidEmail.errors.join(' '), /Format email usaha tidak valid/);

const invalidStatus = SupplierRegistry.buildRecord(null, {
  id: 'QA-LAB-SUP-00000006',
  name: 'Supplier Status Salah',
  category: 'other',
  verificationStatus: 'approved'
}, '2026-12-13T08:00:00.000Z');
assert.equal(invalidStatus.valid, false);
assert.match(invalidStatus.errors.join(' '), /Status verifikasi supplier belum valid/);

const invalidId = SupplierRegistry.buildRecord(null, {
  id: 'SUP-REAL-001',
  name: 'Supplier ID Tidak Diizinkan',
  category: 'other',
  verificationStatus: 'candidate'
}, '2026-12-13T08:00:00.000Z');
assert.equal(invalidId.valid, false);
assert.match(invalidId.errors.join(' '), /prefix QA-LAB- atau TEST-/);

const invalidMoq = SupplierRegistry.buildRecord(null, {
  id: 'QA-LAB-SUP-00000007',
  name: 'Supplier MOQ Salah',
  category: 'material',
  minimumOrder: '-2',
  verificationStatus: 'candidate'
}, '2026-12-13T08:00:00.000Z');
assert.equal(invalidMoq.valid, false);
assert.match(invalidMoq.errors.join(' '), /MOQ harus berupa angka nol atau lebih/);

const formulaName = SupplierRegistry.buildRecord(null, {
  id: 'QA-LAB-SUP-00000008',
  name: '=HYPERLINK("https://example.test")',
  category: 'other',
  verificationStatus: 'candidate'
}, '2026-12-13T08:00:00.000Z');
assert.equal(formulaName.valid, false);
assert.match(formulaName.errors.join(' '), /formula spreadsheet/);

const existing = Object.assign({}, candidate.record);
const edited = SupplierRegistry.buildRecord(existing, {
  name: 'Supplier Uji Diperbarui',
  category: 'material',
  productsServices: existing.productsServices,
  specification: existing.specification,
  contactPerson: existing.contactPerson,
  phone: existing.phone,
  email: existing.email,
  sourceOfContact: existing.sourceOfContact,
  location: existing.location,
  deliveryCoverage: existing.deliveryCoverage,
  minimumOrder: existing.minimumOrder,
  leadTimeDays: existing.leadTimeDays,
  paymentTerms: existing.paymentTerms,
  freightTerms: existing.freightTerms,
  qualityNotes: existing.qualityNotes,
  reliabilityNotes: existing.reliabilityNotes,
  verificationStatus: 'contacted',
  verificationSource: '',
  verifiedBy: '',
  lastVerifiedAt: '',
  nextReviewAt: existing.nextReviewAt,
  notes: existing.notes
}, '2026-12-14T08:00:00.000Z');
assert.equal(edited.valid, true);
assert.equal(edited.record.id, existing.id);
assert.equal(edited.record.createdAt, existing.createdAt);
assert.equal(edited.record.updatedAt, '2026-12-14T08:00:00.000Z');

const html = SupplierRegistry.renderList([
  Object.assign({}, candidate.record, {
    name: '<img src=x onerror=alert(1)>',
    productsServices: '<script>alert(1)</script>'
  }),
  verified.record
], { search: 'supplier', status: '' });
assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
assert.ok(!html.includes('<script>alert(1)</script>'));
assert.ok(html.includes('data-supplier-edit='));
assert.ok(html.includes('data-supplier-inactivate='));
assert.ok(!html.includes('data-supplier-delete='));
assert.ok(html.includes('Terverifikasi'));
assert.ok(html.includes('Sumber kontak: Kartu nama yang diterima Owner'));
assert.ok(html.includes('Sumber verifikasi: Quotation Q-TEST-001 tanggal 2026-12-10'));
assert.ok(html.includes('MOQ 10'));
assert.ok(html.includes('Lead time 5 hari'));

const filtered = SupplierRegistry.renderList([candidate.record, verified.record], {
  search: '',
  status: 'verified'
});
assert.ok(filtered.includes('Supplier Terverifikasi'));
assert.ok(!filtered.includes('Supplier Uji'));

assert.equal(SupplierRegistry.validIsoDate('2026-12-13'), true);
assert.equal(SupplierRegistry.validIsoDate('2026-02-30'), false);
assert.equal(SupplierRegistry.validIsoDate('13-12-2026'), false);

console.log('CSK ERP LAB supplier registry tests passed (synthetic IDs, statuses, verification evidence, valid dates, email/MOQ validation, international phone prefixes, edit identity, XSS-safe rendering, filtering, non-destructive inactive state).');
