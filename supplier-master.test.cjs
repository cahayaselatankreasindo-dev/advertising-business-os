'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const suppliers = require('./supplier-master.js');

test('supplier master stores vendor-level identity and excludes item prices', () => {
  const item = suppliers.normalizeSupplier({ id:'SUP-1', legalName:' PT Vendor A ', category:'material', productService:'Akrilik', leadTimeDays:'7', verificationStatus:'verified', unitPrice:12345, costPrice:10000 });
  assert.equal(item.legalName, 'PT Vendor A');
  assert.equal(item.leadTimeDays, '7');
  assert.equal(item.verificationStatus, 'verified');
  assert.equal(Object.hasOwn(item, 'unitPrice'), false);
  assert.equal(Object.hasOwn(item, 'costPrice'), false);
});

test('supplier master validates required fields, email and dates', () => {
  assert.match(suppliers.validateSupplier({}), /Nama badan usaha/);
  assert.match(suppliers.validateSupplier({ legalName:'PT A' }), /Kategori/);
  assert.match(suppliers.validateSupplier({ legalName:'PT A', category:'material' }), /Produk atau jasa/);
  assert.match(suppliers.validateSupplier({ legalName:'PT A', category:'material', productService:'PVC board', email:'bad' }), /email/);
  assert.match(suppliers.validateSupplier({ legalName:'PT A', category:'material', productService:'PVC board', nextReviewDate:'13-12-2026' }), /Tanggal tinjauan/);
  assert.equal(suppliers.validateSupplier({ legalName:'PT A', category:'material', productService:'PVC board', email:'vendor@example.com', leadTimeDays:'5', nextReviewDate:'2027-01-13' }), '');
  assert.match(suppliers.validateSupplier({ legalName:'PT A', category:'material', productService:'PVC board', verificationStatus:'verified' }), /referensi bukti/);
  assert.equal(suppliers.validateSupplier({ legalName:'PT A', category:'material', productService:'PVC board', verificationStatus:'verified', verificationSource:'Invoice vendor' }), '');
});

test('supplier master rejects impossible calendar dates and accepts leap days', () => {
  const valid = { legalName:'PT A', category:'material', productService:'PVC board' };
  assert.match(suppliers.validateSupplier({ ...valid, lastOrderDate:'2026-02-31' }), /Tanggal order terakhir/);
  assert.match(suppliers.validateSupplier({ ...valid, nextReviewDate:'2026-02-29' }), /Tanggal tinjauan berikutnya/);
  assert.match(suppliers.validateSupplier({ ...valid, nextReviewDate:'2027-13-01' }), /Tanggal tinjauan berikutnya/);
  assert.equal(suppliers.validateSupplier({ ...valid, lastOrderDate:'2024-02-29', nextReviewDate:'2028-02-29' }), '');
});

test('supplier master search and status filters are deterministic', () => {
  const rows = [
    { legalName:'PT Akrilik Jaya', category:'material', productService:'Akrilik', location:'Tangerang', verificationStatus:'verified' },
    { legalName:'CV Laser', category:'jasa', productService:'Laser cutting', location:'Jakarta', verificationStatus:'pending' }
  ];
  assert.equal(suppliers.filterSuppliers(rows, 'tangerang', 'all').length, 1);
  assert.equal(suppliers.filterSuppliers(rows, '', 'verified').length, 1);
  assert.equal(suppliers.filterSuppliers(rows, 'laser', 'pending')[0].legalName, 'CV Laser');
});

test('supplier master escapes unsafe content before inserting it into the UI', () => {
  assert.equal(suppliers.escapeHtml('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(suppliers.STATUS.verified, 'Terverifikasi');
});

test('supplier master protects Owner-only cloud write and requires verified read-back', () => {
  const fs = require('node:fs');
  const source = fs.readFileSync('./supplier-master.js', 'utf8');
  assert.match(source, /page === 'suppliers' && !isOwner\(\)/);
  assert.match(source, /await root\.CSKAuth\.sync\(false\)/);
  assert.match(source, /Supplier terverifikasi wajib memiliki sumber verifikasi/);
});

test('supplier master is wired into the app shell and PWA cache', () => {
  const fs = require('node:fs');
  const shell = fs.readFileSync('./index.html', 'utf8');
  const worker = fs.readFileSync('./sw.js', 'utf8');
  assert.match(shell, /<script src=\"\.\/supplier-master\.js\"><\/script>/);
  assert.match(shell, /suppliers: \[\]/);
  assert.match(worker, /\.\/supplier-master\.js/);
});
