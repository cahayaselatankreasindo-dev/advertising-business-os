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
  businessName: 'Supplier Uji',
  category: 'material',
  productsServices: 'Bahan lembaran',
  technicalSpec: 'Spesifikasi berdasarkan dokumen penawaran',
  contactPerson: 'PIC Uji',
  businessPhone: '+62 800 0000 0000',
  businessEmail: 'SUPPLIER@example.test',
  contactSource: 'Kartu nama yang diterima Owner',
  location: 'Jakarta',
  deliveryCoverage: 'Jabodetabek',
  moq: '10 unit',
  leadTime: '3-5 hari kerja',
  paymentTerms: 'DP sesuai penawaran',
  freightTerms: 'Ongkir sesuai alamat',
  qualityNotes: 'Belum ada riwayat evaluasi',
  verificationStatus: 'candidate',
  verificationSource: '',
  verifiedBy: '',
  lastVerifiedAt: '',
  nextReviewDate: '2027-01-15',
  notes: 'Data sintetis untuk pengujian'
}, '2026-12-13T08:00:00.000Z');

assert.equal(candidate.valid, true);
assert.equal(candidate.record.businessEmail, 'supplier@example.test');
assert.equal(candidate.record.createdAt, '2026-12-13T08:00:00.000Z');
assert.equal(candidate.record.updatedAt, '2026-12-13T08:00:00.000Z');
assert.equal(Object.prototype.hasOwnProperty.call(candidate.record, 'price'), false);
assert.equal(Object.prototype.hasOwnProperty.call(candidate.record, 'priceHistory'), false);

const missingEvidence = SupplierRegistry.buildRecord(null, {
  id: 'QA-LAB-SUP-00000002',
  businessName: 'Supplier Belum Terverifikasi',
  category: 'printing',
  verificationStatus: 'verified'
}, '2026-12-13T08:00:00.000Z');
assert.equal(missingEvidence.valid, false);
assert.match(missingEvidence.errors.join(' '), /Sumber verifikasi wajib diisi/);
assert.match(missingEvidence.errors.join(' '), /Nama verifier wajib diisi/);
assert.match(missingEvidence.errors.join(' '), /Tanggal verifikasi terakhir yang valid wajib diisi/);

const verified = SupplierRegistry.buildRecord(null, {
  id: 'QA-LAB-SUP-00000003',
  businessName: 'Supplier Terverifikasi',
  category: 'fabrication',
  verificationStatus: 'verified',
  verificationSource: 'Quotation Q-TEST-001 tanggal 2026-12-10',
  verifiedBy: 'owner@example.test',
  lastVerifiedAt: '2026-12-10',
  nextReviewDate: '2027-03-10'
}, '2026-12-13T08:00:00.000Z');
assert.equal(verified.valid, true);

const invalidDate = SupplierRegistry.buildRecord(null, {
  id: 'QA-LAB-SUP-00000004',
  businessName: 'Supplier Tanggal Salah',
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
  businessName: 'Supplier Email Salah',
  category: 'other',
  businessEmail: 'bukan-email',
  verificationStatus: 'contacted'
}, '2026-12-13T08:00:00.000Z');
assert.equal(invalidEmail.valid, false);
assert.match(invalidEmail.errors.join(' '), /Format email usaha tidak valid/);

const invalidStatus = SupplierRegistry.buildRecord(null, {
  id: 'QA-LAB-SUP-00000006',
  businessName: 'Supplier Status Salah',
  category: 'other',
  verificationStatus: 'approved'
}, '2026-12-13T08:00:00.000Z');
assert.equal(invalidStatus.valid, false);
assert.match(invalidStatus.errors.join(' '), /Status verifikasi supplier belum valid/);

const invalidId = SupplierRegistry.buildRecord(null, {
  id: 'SUP-REAL-001',
  businessName: 'Supplier ID Tidak Diizinkan',
  category: 'other',
  verificationStatus: 'candidate'
}, '2026-12-13T08:00:00.000Z');
assert.equal(invalidId.valid, false);
assert.match(invalidId.errors.join(' '), /prefix QA-LAB- atau TEST-/);

const existing = Object.assign({}, candidate.record);
const edited = SupplierRegistry.buildRecord(existing, {
  businessName: 'Supplier Uji Diperbarui',
  category: 'material',
  verificationStatus: 'contacted'
}, '2026-12-14T08:00:00.000Z');
assert.equal(edited.valid, true);
assert.equal(edited.record.id, existing.id);
assert.equal(edited.record.createdAt, existing.createdAt);
assert.equal(edited.record.updatedAt, '2026-12-14T08:00:00.000Z');

const html = SupplierRegistry.renderList([
  Object.assign({}, candidate.record, {
    businessName: '<img src=x onerror=alert(1)>',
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

const filtered = SupplierRegistry.renderList([candidate.record, verified.record], {
  search: '',
  status: 'verified'
});
assert.ok(filtered.includes('Supplier Terverifikasi'));
assert.ok(!filtered.includes('Supplier Uji'));

assert.equal(SupplierRegistry.validIsoDate('2026-12-13'), true);
assert.equal(SupplierRegistry.validIsoDate('2026-02-30'), false);
assert.equal(SupplierRegistry.validIsoDate('13-12-2026'), false);

console.log('CSK ERP LAB supplier registry tests passed (synthetic IDs, statuses, verification evidence, valid dates, email validation, edit identity, XSS-safe rendering, filtering, non-destructive inactive state).');
