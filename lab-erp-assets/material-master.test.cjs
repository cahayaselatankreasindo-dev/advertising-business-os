'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'material-master.js'), 'utf8');
const window = {};
vm.runInNewContext(source, { window, Number, String, Object, Array, Date, RegExp, Intl });
const api = window.CSKMaterialMaster;
assert.ok(api, 'Material Master module must expose its public API');
assert.match(source, /id="mm-supplier-id"/, 'Material editor must select a Supplier Master record');
assert.match(source, /supplierId:supplierId/, 'Material saves must persist the selected supplier ID');
assert.match(source, /function getSuppliers\(\)/, 'Material editor must read Supplier Master rows from its bridge');
assert.match(source, /verificationStatus\|\|'candidate'\)\.toLowerCase\(\)==='verified'/,
  'New material links must select Verified suppliers only');

const material = {
  id: 'QA-LAB-MAT-PRICE-001',
  sku: 'PVC-PRICE-001',
  name: 'PVC Board Nulite 5 mm',
  status: 'draft',
  unit: 'sheet',
  purchaseUnit: 'sheet',
  conversionFactor: 1,
  wasteRate: 0,
  purchasePrice: 0,
  unitPrice: 0,
  supplierId: '',
  supplierName: '',
  priceSource: '',
  priceDate: ''
};
const supplier = {
  id: 'QA-LAB-SUP-PRICE-001',
  legalName: 'PT Supplier Bahan',
  displayName: 'Supplier Bahan',
  verificationStatus: 'verified'
};
const csv = [
  'sku;name;purchase_unit;usage_unit;conversion_factor;purchase_price;supplier_id;supplier_name;price_source;price_date;waste_rate',
  'PVC-PRICE-001;PVC Board Nulite 5 mm;sheet;sheet;1;175000;QA-LAB-SUP-PRICE-001;Nama Palsu;Quotation Q-001;2026-12-13;0'
].join('\n');

const validated = api.testUtils.validatePriceImport(csv, [material], [supplier]);
assert.equal(validated.validRows.length, 1);
assert.equal(validated.errors.length, 0);
assert.equal(validated.validRows[0].supplierId, supplier.id);
assert.equal(validated.validRows[0].supplierName, 'Supplier Bahan',
  'CSV import must derive supplier name from Supplier Master');

const applied = api.testUtils.applyPriceImport(
  [material], validated.validRows, '2026-12-13T00:00:00.000Z', [supplier]
);
assert.equal(applied[0].supplierId, supplier.id);
assert.equal(applied[0].supplierName, 'Supplier Bahan');
assert.equal(applied[0].purchasePrice, 175000);
assert.equal(applied[0].unitPrice, 175000);
assert.equal(applied[0].status, 'draft',
  'Importing a price must not automatically activate a Draft SKU');

const unknownSupplierCsv = csv.replace('QA-LAB-SUP-PRICE-001', 'QA-LAB-SUP-UNKNOWN');
const unknownSupplier = api.testUtils.validatePriceImport(unknownSupplierCsv, [material], [supplier]);
assert.equal(unknownSupplier.validRows.length, 0);
assert.match(unknownSupplier.errors[0].reason, /Supplier ID tidak ditemukan/);

const candidateSupplier = Object.assign({}, supplier, { verificationStatus: 'candidate' });
const candidateResult = api.testUtils.validatePriceImport(csv, [material], [candidateSupplier]);
assert.equal(candidateResult.validRows.length, 0);
assert.match(candidateResult.errors[0].reason, /Verified/);

const inactiveSupplier = Object.assign({}, supplier, { verificationStatus: 'inactive' });
const inactiveResult = api.testUtils.validatePriceImport(csv, [material], [inactiveSupplier]);
assert.equal(inactiveResult.validRows.length, 0);
assert.match(inactiveResult.errors[0].reason, /Verified/);
assert.throws(
  () => api.testUtils.applyPriceImport([material], validated.validRows, '2026-12-13T00:00:00.000Z', [inactiveSupplier]),
  /MATERIAL_IMPORT_SUPPLIER_NOT_VERIFIED/
);

const alreadyLinked = Object.assign({}, material, { supplierId: supplier.id, supplierName: supplier.displayName });
const changedLinkCsv = csv.replace('QA-LAB-SUP-PRICE-001', 'QA-LAB-SUP-OTHER-002');
const changedLink = api.testUtils.validatePriceImport(changedLinkCsv, [alreadyLinked], [supplier]);
assert.equal(changedLink.validRows.length, 0);
assert.match(changedLink.errors[0].reason, /tidak dapat diganti/);

const legacyCsv = [
  'sku;name;purchase_unit;usage_unit;conversion_factor;purchase_price;supplier_name;price_source;price_date;waste_rate',
  'PVC-PRICE-001;PVC Board Nulite 5 mm;sheet;sheet;1;175000;Supplier Legacy;Quotation Legacy;2026-12-13;0'
].join('\n');
const legacyResult = api.testUtils.validatePriceImport(legacyCsv, [material], []);
assert.equal(legacyResult.validRows.length, 1,
  'Legacy CSV without supplier_id remains compatible');
assert.equal(legacyResult.validRows[0].supplierId, '');
assert.equal(legacyResult.validRows[0].supplierName, 'Supplier Legacy');

const template = api.testUtils.buildPriceTemplateCsv([Object.assign({}, material, {
  supplierId: supplier.id,
  supplierName: supplier.displayName
})]);
assert.match(template, /supplier_id/);
assert.match(template, /QA-LAB-SUP-PRICE-001/);

console.log('CSK Material Master Supplier linkage and price-import tests passed.');
