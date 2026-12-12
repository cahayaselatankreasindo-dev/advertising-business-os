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
  phone: '+62 812-3456-7890',
  email: 'owner+supplier@example.test',
  verificationStatus: 'candidate'
};
assert.equal(api.testUtils.validateSupplier(validCandidate).ok, true);

const verified = Object.assign({}, validCandidate, {
  verificationStatus: 'verified',
  verificationSource: 'Website resmi dan quotation pemasok',
  verifiedBy: 'owner@example.test',
  evidenceReference: 'DOC-QA-001',
  lastVerifiedAt: '2026-12-10'
});
assert.equal(api.testUtils.validateSupplier(verified).ok, true);

for (const [field, value] of [
  ['verificationSource', ''],
  ['verifiedBy', ''],
  ['evidenceReference', ''],
  ['lastVerifiedAt', '']
]) {
  assert.equal(
    api.testUtils.validateSupplier(Object.assign({}, verified, { [field]: value })).ok,
    false,
    'Verified status must require ' + field
  );
}

for (const phone of ['=1+1', '@SUM(A1:A2)', '-628123456789', ' +628123456789', '12345', '6281234567890123456']) {
  assert.equal(
    api.testUtils.validateSupplier(Object.assign({}, validCandidate, { phone })).ok,
    false,
    'Invalid or formula-like phone must be rejected: ' + phone
  );
}
assert.equal(api.testUtils.validPhone('+62 812-3456-7890'), true);
assert.equal(api.testUtils.validPhone('0812 3456 7890'), true);

for (const email of ['=1+1@example.test', '+cmd@example.test', 'not-an-email', ' owner@example.test']) {
  assert.equal(
    api.testUtils.validateSupplier(Object.assign({}, validCandidate, { email })).ok,
    false,
    'Invalid or formula-like email must be rejected: ' + email
  );
}
assert.equal(api.testUtils.validEmail('owner+supplier@example.test'), true);

assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, { id: '=1+1' })).ok,
  false,
  'Supplier IDs must use the synthetic LAB ID allowlist'
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, { legalName: '=IMPORTXML(A1)' })).ok,
  false,
  'Spreadsheet formula injection must be rejected in text fields'
);
assert.equal(api.testUtils.validateSupplier(Object.assign({}, validCandidate, { moq: -1 })).ok, false);
assert.equal(api.testUtils.validateSupplier(Object.assign({}, validCandidate, { lastOrderDate: '2026-02-30' })).ok, false);
assert.equal(api.testUtils.validateSupplier(Object.assign({}, validCandidate, { lastVerifiedAt: '2026-02-30' })).ok, false);

assert.equal(api.testUtils.validDate('2026-12-13'), true);
assert.equal(api.testUtils.dateOnly('2026-12-10T00:00:00.000Z'), '2026-12-10');

const quotation = {
  quotedPrice: 125000,
  quoteUnit: 'lembar',
  currency: 'IDR',
  quoteDate: '2026-12-10',
  quoteValidUntil: '2026-12-31',
  freightCost: 10000,
  installationCost: 20000
};
const normalized = api.testUtils.normalizeSupplier(Object.assign({}, validCandidate, quotation, {
  freightTerms: 'Delivery to CSK workshop',
  verificationSource: 'Official supplier quotation',
  verifiedBy: 'owner@example.test'
}));
for (const [field, value] of Object.entries(quotation)) {
  assert.equal(normalized[field], value, field + ' must be retained by normalization');
}
assert.equal(normalized.freightTerms, 'Delivery to CSK workshop');
assert.equal(normalized.verificationSource, 'Official supplier quotation');
assert.equal(normalized.verifiedBy, 'owner@example.test');

assert.match(source, /id="sm-quotedPrice"/, 'Supplier quotation price input must remain available');
assert.match(source, /id="sm-quoteUnit"/);
assert.match(source, /id="sm-currency"/);
assert.match(source, /id="sm-quoteDate"/);
assert.match(source, /id="sm-freightCost"/);
assert.match(source, /id="sm-installationCost"/);
assert.match(source, /id="sm-verificationSource"/);
assert.match(source, /id="sm-verifiedBy"/);
assert.match(source, /getIdentity/);
assert.match(source, /if\(!b\|\|!b\.isOwner\(\)\)/, 'Supplier Master mutations must be Owner-only');
assert.doesNotMatch(source, /localStorage\.(?:getItem|setItem|removeItem)\(/);
console.log('CSK Supplier Master UI validation tests passed.');
