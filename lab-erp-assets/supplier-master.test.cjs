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
  const incomplete = Object.assign({}, verified, { [field]: value });
  assert.equal(
    api.testUtils.validateSupplier(incomplete).ok,
    false,
    'Verified status must require ' + field
  );
}

assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, { phone: '=1+1' })).ok,
  false,
  'Formula-like phone values must be rejected'
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, { phone: '@SUM(A1:A2)' })).ok,
  false
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, { phone: '-628123456789' })).ok,
  false
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, { phone: ' +628123456789' })).ok,
  false,
  'Phone values must not contain leading whitespace before the optional plus'
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, { email: '=1+1@example.test' })).ok,
  false,
  'Formula-leading email local parts must be rejected'
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, { email: '+cmd@example.test' })).ok,
  false
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, { email: 'not-an-email' })).ok,
  false
);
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
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, { moq: -1 })).ok,
  false
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, { lastOrderDate: '2026-02-30' })).ok,
  false
);
assert.equal(
  api.testUtils.validateSupplier(Object.assign({}, validCandidate, { lastVerifiedAt: '2026-02-30' })).ok,
  false
);

assert.equal(api.testUtils.validDate('2026-12-13'), true);
assert.equal(api.testUtils.dateOnly('2026-12-10T00:00:00.000Z'), '2026-12-10');
assert.equal(
  api.testUtils.normalizeSupplier({ lastVerifiedAt: '2026-12-10T00:00:00.000Z' }).lastVerifiedAt,
  '2026-12-10'
);
assert.equal(
  api.testUtils.normalizeSupplier({ freightTerms: 'Delivery to CSK workshop' }).freightTerms,
  'Delivery to CSK workshop'
);
const legacy = api.testUtils.normalizeSupplier({
  quotedPrice: 125000,
  quoteUnit: 'lembar',
  currency: 'IDR',
  quoteDate: '2026-12-10',
  freightCost: 10000,
  installationCost: 20000
});
for (const field of ['quotedPrice','quoteUnit','currency','quoteDate','quoteValidUntil','freightCost','installationCost']) {
  assert.equal(Object.prototype.hasOwnProperty.call(legacy, field), false, field + ' must not be stored in Supplier Master');
}
assert.doesNotMatch(
  source,
  /id="sm-(?:quotedPrice|quoteUnit|currency|quoteDate|quoteValidUntil|freightCost|installationCost)"/,
  'Supplier Master form must not expose item-price history'
);
assert.match(source, /if\(!b\|\|!b\.isOwner\(\)\)/, 'Supplier Master mutations must be Owner-only');
assert.match(source, /sm-verificationSource/);
assert.match(source, /sm-verifiedBy/);
assert.match(source, /sameVerificationBasis[\s\S]*verificationSource[\s\S]*evidenceReference/, 'changing supplier verification evidence must require fresh verification');
assert.match(source, /if\(!priorVerified&&existing[\s\S]*row\.lastVerifiedAt=todayLocal\(\)/, 'changed verification evidence must refresh the verification date');
assert.match(source, /getIdentity/);
assert.doesNotMatch(source, /localStorage\.(?:getItem|setItem|removeItem)\(/);
console.log('CSK Supplier Master UI validation tests passed.');
