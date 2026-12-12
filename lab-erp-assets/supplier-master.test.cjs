'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'supplier-master.js'), 'utf8');
const window = {};
vm.runInNewContext(source, { window, Number, String, Object, Array, Date, RegExp, Intl });
const api = window.CSKSupplierMaster;
assert.ok(api, 'Supplier Master module must expose its public API');

const validCandidate = {
  id: 'QA-LAB-SUP-TEST-001',
  legalName: 'PT Pemasok Contoh',
  displayName: 'Pemasok Contoh',
  category: 'material',
  productService: 'PVC Board',
  verificationStatus: 'candidate',
  currency: 'IDR'
};
assert.equal(api.testUtils.validateSupplier(validCandidate).ok, true);

assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, {
    verificationStatus: 'verified'
  })).ok,
  false,
  'Verified status must require evidence and verification date'
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, {
    verificationStatus: 'verified',
    evidenceReference: 'Quotation Q-001',
    lastVerifiedAt: '2026-12-10'
  })).ok,
  true
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, {
    quotedPrice: 125000,
    quoteUnit: 'lembar',
    quoteDate: '2026-12-10'
  })).ok,
  false,
  'A quoted price must include currency and evidence reference'
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, {
    quotedPrice: 125000,
    quoteUnit: 'lembar',
    currency: 'IDR',
    quoteDate: '2026-12-10',
    evidenceReference: 'Quotation Q-001'
  })).ok,
  true
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, {
    email: 'not-an-email'
  })).ok,
  false
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, {
    currency: 'IDRR'
  })).ok,
  false,
  'Currency must use a three-letter ISO-style code'
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, {
    quotedPrice: -1
  })).ok,
  false
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, {
    quoteDate: '2026-02-30'
  })).ok,
  false
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, {
    quoteDate: '2026-12-12',
    quoteValidUntil: '2026-12-10'
  })).ok,
  false
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, {
    legalName: '=IMPORTXML(A1)'
  })).ok,
  false,
  'Spreadsheet formula injection must be rejected'
);
assert.equal(
  api.testUtils.validDate('2026-12-13'),
  true
);
assert.equal(
  api.testUtils.dateOnly('2026-12-10T00:00:00.000Z'),
  '2026-12-10',
  'Server ISO timestamps must be normalized for date inputs and Safe Sync'
);
assert.equal(
  api.testUtils.normalizeSupplier({ quoteDate: '2026-12-10T00:00:00.000Z' }).quoteDate,
  '2026-12-10'
);
assert.equal(
  api.testUtils.validDate('2026-02-30'),
  false
);
assert.equal(
  api.testUtils.escapeHtml('<script>"&\''),
  '&lt;script&gt;&quot;&amp;&#39;'
);
assert.match(source, /if\(!b\|\|!b\.isOwner\(\)\)/, 'Supplier Master mutations must be Owner-only');
assert.match(source, /SUPPLIER Master|Supplier Master/);
assert.doesNotMatch(source, /localStorage\.(?:getItem|setItem|removeItem)\(/);
console.log('CSK Supplier Master UI validation tests passed.');
