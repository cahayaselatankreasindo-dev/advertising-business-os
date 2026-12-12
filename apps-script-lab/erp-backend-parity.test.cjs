'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = __dirname;
const backendPath = path.join(root, 'ErpBackend.gs');
const backend = fs.readFileSync(backendPath, 'utf8');
const labCode = fs.readFileSync(path.join(root, 'Code.gs'), 'utf8');
const labSelfTest = fs.readFileSync(path.join(root, 'LabSelfTest.gs'), 'utf8');
const labBridge = fs.readFileSync(path.join(root, 'AppsScriptBridge.html'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'appsscript.json'), 'utf8'));
const labGuard = fs.readFileSync(path.join(root, 'LabRequestGuard.gs'), 'utf8');

const erpIndex = fs.readFileSync(path.join(root, 'ErpIndex.html'), 'utf8');
const bridge = fs.readFileSync(path.join(root, 'AppsScriptBridge.html'), 'utf8');
const safeSync = fs.readFileSync(path.join(root, '..', 'sync-safe-erp.js'), 'utf8');

assert.match(erpIndex, /function cskScopedStorage\(prefix\)/);
assert.match(erpIndex, /getItem: key => localStorage\.getItem\(prefix \+ key\)/);
assert.match(erpIndex, /setItem: \(key, value\) => localStorage\.setItem\(prefix \+ key, value\)/);
assert.doesNotMatch(erpIndex, /localStorage\.setItem\(DB_KEY/);
assert.doesNotMatch(erpIndex, /localStorage\.getItem\(DB_KEY/);
assert.match(erpIndex, /cskStorage\.setItem\(DB_KEY, JSON\.stringify\(db\)\)/);
assert.match(erpIndex, /window\.CSKSafeSync\.createEngine\(cskStorage, window\.CSKAppsScriptTransport\.createTransport\(\)\)/);
assert.match(erpIndex, /safeSync\.flush\(window\.CSK_GAS_API_URL, cskErpGetToken\(\)\)/);
assert.match(erpIndex, /safeSync\.readCloud\(window\.CSK_GAS_API_URL, cskErpGetToken\(\)\)/);
assert.match(
  erpIndex,
  /function renderAll\(\) \{[\s\S]*?renderPurchasing\(\);[\s\S]*?window\.renderSalesOrders[\s\S]*?renderFinance\(\);/,
  'Purchasing and Sales Orders must refresh after cloud reads and syncs'
);
assert.match(
  erpIndex,
  /async function cskErpSync\(isSilent\) \{[\s\S]*?result\.status === 'verified' \|\| result\.status === 'clean'[\s\S]*?renderAll\(\);/,
  'all ERP modules must refresh after a verified cloud sync'
);
assert.match(bridge, /function createTransport\(\)/);
assert.match(bridge, /return async function \(_url, init\)/);
assert.match(bridge, /type: 'basic'/);
assert.match(bridge, /json: function \(\) \{ return Promise\.resolve\(result\); \}/);
assert.match(safeSync, /async function readCloud\(url, token\)/);
assert.match(safeSync, /Number\(json\.protocolVersion\) !== PROTOCOL_VERSION/);
assert.match(safeSync, /async function flush\(url, token\)/);


new Function(backend);

const context = {
  JSON, String, Number, Boolean, Object, Array, Math, Date, RegExp, Error,
  cskLabOpenDummySpreadsheet_: () => ({ getId: () => 'LAB_TEST_ONLY' }),
  cskLabRequireDummySheet_: () => ({ getId: () => 'LAB_TEST_ONLY' }),
  cskLabLogin_: (email, pin, sessionId) => ({
    status: 'success', identity: { email, role: 'owner' }, sessionId
  }),
  cskLabRequireSession_: sessionId => {
    if (!sessionId) throw new Error('SESSION_EXPIRED');
    return { email: 'owner@example.test', role: 'owner' };
  },
  cskLabLogout_: () => ({ status: 'success' }),
  erpJsonResponse_: data => ({ getContent: () => JSON.stringify(data) }),
  erpDoGet_: () => ({ getContent: () => JSON.stringify({
    status: 'success', identity: { email: 'owner@example.test', role: 'owner' },
    data: { leads: [], invoices: [], invoicePayments: [], inventoryReservations: [] }
  }) }),
  erpDoPost_: event => {
    const payload = JSON.parse(event.postData.contents);
    return { getContent: () => JSON.stringify({ status: 'success', action: payload.action }) };
  }
};
vm.createContext(context);
vm.runInContext(backend, context, { filename: 'ErpBackend.gs' });
const backendErpDoPost = context.erpDoPost_; // Preserve real dispatcher before the transport stub is rebound.
const backendInventoryValidator = context.erpValidateInventoryTransactionsBeforeMerge_; // Keep the real validator before installing preflight spies.
const backendServiceValidator = context.erpValidateServicesBeforeMerge_; // Keep the real service provenance validator before installing preflight spies.

// Backend function declarations replace same-named context stubs during vm evaluation.
// Rebind the two transport handlers afterward so this contract test exercises the
// private LAB bridge without invoking Apps Script Spreadsheet services.
context.erpDoGet_ = () => ({ getContent: () => JSON.stringify({
  status: 'success', identity: { email: 'owner@example.test', role: 'owner' },
  data: { leads: [], invoices: [], invoicePayments: [], inventoryReservations: [] }
}) });
context.erpDoPost_ = event => {
  const payload = JSON.parse(event.postData.contents);
  return { getContent: () => JSON.stringify({ status: 'success', action: payload.action }) };
};

assert.equal(context.ERP_INVENTORY_TRANSACTION_ID_PATTERN_.test('QA-LAB-ITX-12345678'), true, 'Inventory Engine QA-LAB IDs must pass the LAB backend contract');
assert.equal(context.ERP_INVENTORY_TRANSACTION_ID_PATTERN_.test('TEST-ITX-12345678'), true, 'TEST-prefixed inventory IDs remain supported');
assert.equal(context.ERP_INVENTORY_TRANSACTION_ID_PATTERN_.test('ITX-12345678'), false, 'Unscoped inventory IDs must be rejected');
assert.equal(context.ERP_INVENTORY_TRANSACTION_ID_PATTERN_.test('QA-LAB-ITX-1'), false, 'Inventory transaction IDs must meet the minimum suffix length');

const expectedSheets = [
  'Leads','Clients','Projects','Finance','Memory','Marketing_Spend','Materials',
  'Cost_Sheets','Services','Suppliers','Purchase_Orders','Sales_Orders','Inventory_Transactions',
  'Inventory_Reservations','Quotations','Commercial_Quotations','Invoices','Invoice_Payments'
];
assert.deepEqual(
  Object.keys(context.ERP_FIELD_MAP).sort(),
  expectedSheets.slice().sort(),
  'ERP backend must map all 18 business/ledger tabs'
);

const expectedClientAreas = [
  'leads','clients','projects','finance','memory','marketingSpend','materials',
  'costSheets','services','suppliers','purchaseOrders','quotationSnapshots','quotations',
  'invoices','salesOrders','inventoryTransactions'
];
assert.deepEqual(
  Object.keys(context.ERP_SYNC_PAYLOAD_AREAS_).sort(),
  expectedClientAreas.slice().sort(),
  'client sync must expose the 16 supported writable ERP collections'
);
assert.equal(Object.values(context.ERP_SYNC_PAYLOAD_AREAS_).includes('Invoice_Payments'), false);
assert.equal(Object.values(context.ERP_SYNC_PAYLOAD_AREAS_).includes('Inventory_Reservations'), false);

const serviceFields = Array.from(context.ERP_FIELD_MAP.Services.fields);
const serviceHeaders = Array.from(context.ERP_FIELD_MAP.Services.headers);
assert.equal(serviceFields.includes('supplierId'), true);
assert.equal(serviceFields.includes('supplierName'), true);
assert.equal(serviceFields.includes('priceSource'), true);
assert.equal(serviceFields.includes('priceDate'), true);
assert.equal(serviceFields.length, serviceHeaders.length, 'Services headers and fields must align');
const serviceRoundTrip = context.erpRowToRecord_(
  'Services',
  context.erpRecordToRow_('Services', {
    id: 'QA-LAB-SVC-ROUNDTRIP-001',
    basePrice: 250000,
    costPrice: 150000,
    supplierId: 'QA-LAB-SUP-SVC-001',
    supplierName: 'Supplier Services',
    priceSource: 'Quotation QT-SVC-001',
    priceDate: '2026-12-10'
  }),
  serviceHeaders
);
assert.equal(serviceRoundTrip.basePrice, 250000);
assert.equal(serviceRoundTrip.costPrice, 150000);
assert.equal(serviceRoundTrip.supplierId, 'QA-LAB-SUP-SVC-001');
assert.equal(serviceRoundTrip.supplierName, 'Supplier Services');
assert.equal(serviceRoundTrip.priceSource, 'Quotation QT-SVC-001');
assert.equal(serviceRoundTrip.priceDate, '2026-12-10');
assert.deepEqual(serviceFields.slice(0, 15), [
  'id','name','category','spec','basePrice','updatedAt','sku','unit',
  'costingMethod','costPrice','supplierId','supplierName','status','notes','recordType'
], 'Existing Services column order must remain unchanged');
assert.match(erpIndex, /id="svc-supplier"/);
assert.match(erpIndex, /id="svc-price-source"/);
assert.match(erpIndex, /id="svc-price-date"/);
assert.match(erpIndex, /select\.disabled=!owner/);
assert.match(erpIndex, /source\.disabled=!owner/);
assert.match(erpIndex, /date\.disabled=!owner/);
assert.match(erpIndex, /costInput\.disabled=!isOwnerSession\(\)&&!!\(item\.supplierId\|\|item\.supplierName\)/);
assert.match(erpIndex, /Number\(service\.costPrice\)>0/);
assert.match(erpIndex, /serviceSnapshot:\{supplierId:service\.supplierId\|\|''/);
assert.match(erpIndex, /catalogBasePrice:Number\(service\.basePrice\)\|\|0/);
assert.match(erpIndex, /catalogCostPrice:Number\(service\.costPrice\)\|\|0/);
assert.match(erpIndex, /unitCostUsed:unitPrice/);
assert.match(erpIndex, /item\.serviceSnapshot\.unitCostUsed=number/);
assert.match(erpIndex, /JSON\.parse\(JSON\.stringify\(x\)\)/);
assert.match(backend, /SERVICE_SUPPLIER_FIELDS_OWNER_ONLY/);
assert.match(backend, /erpValidateServicesBeforeMerge_\(ss, payload\.services, payload\.suppliers \|\| \[\], identity\)/);
assert.match(erpIndex, /basePrice,costPrice/);
assert.match(backend, /if \(payload\.services\) erpValidateServicesBeforeMerge_\(/);

assert.equal(manifest.webapp.access, 'MYSELF');
assert.equal(manifest.webapp.executeAs, 'USER_DEPLOYING');
assert.match(labSelfTest, /function cskLabOpenDummySpreadsheet_\(\)/);
assert.match(labSelfTest, /TEST ONLY - CSK BUSINESS OS/);
assert.match(labSelfTest, /QA-LAB-/);
assert.doesNotMatch(backend, /SpreadsheetApp\.getActiveSpreadsheet\(/);
assert.match(backend, /SpreadsheetApp\.openById|cskLabRequireDummySheet_/);
assert.match(backend, /function erpInstallAutoTrigger_\(\) \{ throw new Error\('LAB_AUTO_TRIGGER_DISABLED'\); \}/);
assert.match(backend, /function erpHandleAutoTrigger_\(e\) \{ throw new Error\('LAB_AUTO_TRIGGER_DISABLED'\); \}/);
assert.doesNotMatch(
  backend,
  /if\s*\(identity\.role\s*===\s*["']owner["']\s*&&\s*\(statusSheetName[\s\S]{0,180}?erpAutoTriggerPillars_\(/
);
assert.match(labCode, /payload\.clientMode === ["']erp["']/);
assert.match(labCode, /delete clean\.clientMode/);
assert.match(labBridge, /root\.CSK_ERP_MODE === true \? ['"]erp['"] : ['"]legacy['"]/);

const owner = { email: 'owner@example.test', role: 'owner' };
const team = { email: 'team@example.test', role: 'team' };
const goodBatch = {
  action: 'sync_all',
  expectedRecords: { Materials: { 'QA-LAB-MAT-001': null }, Suppliers: { 'QA-LAB-SUP-001': null } },
  materials: [{ id: 'QA-LAB-MAT-001', sku: 'PVC-001', status: 'draft' }],
  suppliers: [{ id: 'QA-LAB-SUP-001', legalName: 'Supplier Test', category: 'material', productService: 'PVC Board', verificationStatus: 'candidate' }]
};
assert.equal(context.cskLabGuardErpPost_(goodBatch, owner), true);
assert.throws(
  () => context.cskLabGuardErpPost_({
    action: 'sync_all', expectedRecords: { Materials: { 'MAT-001': null } },
    materials: [{ id: 'MAT-001', status: 'draft' }]
  }, owner),
  /synthetic TEST- \/ QA-LAB- IDs/
);
assert.throws(
  () => context.erpCskAssertPayloadAllowed_(team, {
    action: 'sync_all', expectedRecords: { Materials: { 'QA-LAB-MAT-001': null } },
    materials: [{ id: 'QA-LAB-MAT-001' }]
  }),
  /FORBIDDEN_COLLECTION:materials/
);
assert.equal(context.erpCskFilterDataForRole_({
  leads: [], clients: [], projects: [], suppliers: [{ id: 'QA-LAB-SUP-PRIVATE' }]
}, 'team').suppliers.length, 0, 'Team sessions must never receive supplier data');
assert.throws(
  () => context.erpCskAssertPayloadAllowed_(team, {
    action: 'sync_all', expectedRecords: { Suppliers: { 'QA-LAB-SUP-001': null } },
    suppliers: [{ id: 'QA-LAB-SUP-001' }]
  }),
  /FORBIDDEN_COLLECTION:suppliers/
);
assert.equal(context.erpCskAssertPayloadAllowed_(owner, {
  action: 'sync_all', expectedRecords: { Suppliers: { 'QA-LAB-SUP-001': null } },
  suppliers: [{ id: 'QA-LAB-SUP-001' }]
}), true, 'Owner may sync supplier records through the validated path');
assert.throws(
  () => context.erpCskAssertPayloadAllowed_(owner, {
    action: 'sync_all', expectedRecords: {}, invoicePayments: []
  }),
  /PAYMENT_LEDGER_SERVER_ONLY/
);
assert.throws(
  () => context.erpCskAssertPayloadAllowed_(owner, {
    action: 'sync_all', expectedRecords: {}, inventoryReservations: []
  }),
  /INVENTORY_RESERVATIONS_SERVER_ONLY/
);
assert.throws(
  () => context.cskLabGuardErpPost_({
    action: 'sync_all', expectedRecords: { Leads: { 'QA-LAB-LEAD-1': null } },
    leads: [{ id: 'QA-LAB-LEAD-1', status: 'won' }]
  }, owner),
  /won lead cannot trigger project automation/
);
assert.throws(
  () => context.cskLabGuardErpPost_({
    action: 'sync_all', expectedRecords: { Materials: Object.fromEntries(
      Array.from({length: 41}, (_, index) => ['QA-LAB-MAT-' + index, null])
    ) },
    materials: Array.from({length: 41}, (_, index) => ({ id: 'QA-LAB-MAT-' + index }))
  }, owner),
  /1-40 synthetic records/
);

let currentRows = [];
context.erpReadComparableRows_ = (_ss, sheet) => sheet === 'Materials' ? currentRows : [];
const record = { id: 'QA-LAB-MAT-002', sku: 'PVC-002', unitPrice: 58800 };
const fingerprint = context.erpStableRecordFingerprint_(record);
assert.equal(context.erpValidateExpectedRecords_({}, {
  expectedRecords: { Materials: { 'QA-LAB-MAT-002': null } },
  materials: [record]
}).ok, true, 'null baseline accepts an insert when the ID is absent');
currentRows = [record];
assert.equal(context.erpValidateExpectedRecords_({}, {
  expectedRecords: { Materials: { 'QA-LAB-MAT-002': fingerprint } },
  materials: [record]
}).ok, true, 'matching fingerprint accepts an update');
currentRows = [{ ...record, unitPrice: 59000 }];
const conflict = context.erpValidateExpectedRecords_({}, {
  expectedRecords: { Materials: { 'QA-LAB-MAT-002': fingerprint } },
  materials: [record]
});
assert.equal(conflict.code, 'SYNC_CONFLICT');
assert.deepEqual(Array.from(conflict.conflicts), ['Materials/QA-LAB-MAT-002']);

// Reference-integrity regression coverage for generic Owner deletes.
const referenceRows = Object.create(null);
context.erpReadSheetData_ = (_ss, sheetName) => referenceRows[sheetName] || [];
const assertDeleteBlocked = (sheet, id, code) => {
  assert.throws(
    () => context.erpAssertCommercialRecordDeletionAllowed_({}, sheet, id),
    new RegExp(code),
    sheet + " delete must be blocked by " + code
  );
};
assertDeleteBlocked('Suppliers', 'QA-LAB-SUP-001', 'SUPPLIER_ARCHIVE_ONLY');

assert.equal(
  context.erpAssertCommercialRecordDeletionAllowed_({}, 'Materials', 'QA-LAB-MAT-REF-001'),
  true,
  'an unreferenced material can be deleted'
);
referenceRows.Inventory_Transactions = [
  { id: 'QA-LAB-ITX-REF-0001', materialId: 'QA-LAB-MAT-REF-001', movement: 'receipt' }
];
assertDeleteBlocked('Materials', 'QA-LAB-MAT-REF-001', 'MATERIAL_HAS_INVENTORY_HISTORY');
referenceRows.Inventory_Transactions = [];
referenceRows.Inventory_Reservations = [
  { id: 'QA-LAB-RES-REF-0001', materialId: 'QA-LAB-MAT-REF-001', status: 'released' }
];
assertDeleteBlocked('Materials', 'QA-LAB-MAT-REF-001', 'MATERIAL_HAS_INVENTORY_HISTORY');
referenceRows.Inventory_Reservations = [];
referenceRows.Purchase_Orders = [
  { id: 'QA-LAB-PO-REF-0001', itemsJson: JSON.stringify([{ materialId: 'QA-LAB-MAT-REF-001' }]) }
];
assertDeleteBlocked('Materials', 'QA-LAB-MAT-REF-001', 'MATERIAL_REFERENCED_BY_COSTING_OR_DOCUMENT');

referenceRows.Cost_Sheets = [
  { id: 'QA-LAB-HPP-REF-0001', itemsJson: JSON.stringify([{ serviceId: 'QA-LAB-SVC-REF-001' }]) }
];
assertDeleteBlocked('Services', 'QA-LAB-SVC-REF-001', 'SERVICE_REFERENCED_BY_COSTING_OR_DOCUMENT');
referenceRows.Cost_Sheets = [];
referenceRows.Invoices = [
  { id: 'QA-LAB-INV-REF-0001', linesJson: JSON.stringify([{ serviceId: 'QA-LAB-SVC-REF-001' }]) }
];
assertDeleteBlocked('Services', 'QA-LAB-SVC-REF-001', 'SERVICE_REFERENCED_BY_COSTING_OR_DOCUMENT');
referenceRows.Invoices = [];

referenceRows.Inventory_Reservations = [
  { id: 'QA-LAB-RES-REF-0002', salesOrderId: 'SO-QA-LAB-REF-0001', status: 'released' }
];
assertDeleteBlocked('Sales_Orders', 'SO-QA-LAB-REF-0001', 'SALES_ORDER_HAS_STOCK_RESERVATION_HISTORY');
referenceRows.Inventory_Reservations = [];
referenceRows.Inventory_Transactions = [
  { id: 'QA-LAB-ITX-REF-0002', salesOrderId: 'SO-QA-LAB-REF-0001', movement: 'issue' }
];
assertDeleteBlocked('Sales_Orders', 'SO-QA-LAB-REF-0001', 'SALES_ORDER_HAS_INVENTORY_HISTORY');
referenceRows.Inventory_Transactions = [];
referenceRows.Sales_Orders = [
  { id: 'SO-QA-LAB-REF-0001', quotationId: 'QA-LAB-QUO-REF-0001' }
];
referenceRows.Invoices = [
  { id: 'QA-LAB-INV-REF-0002', sourceQuotationId: 'QA-LAB-QUO-REF-0001' }
];
assertDeleteBlocked('Sales_Orders', 'SO-QA-LAB-REF-0001', 'SALES_ORDER_HAS_INVOICE');
assertDeleteBlocked('Commercial_Quotations', 'QA-LAB-QUO-REF-0001', 'QUOTATION_HAS_INVOICE');
referenceRows.Invoices = [];
assertDeleteBlocked('Commercial_Quotations', 'QA-LAB-QUO-REF-0001', 'QUOTATION_HAS_SALES_ORDER');
referenceRows.Sales_Orders = [];

referenceRows.Inventory_Transactions = [
  { id: 'QA-LAB-ITX-REF-0003', purchaseOrderId: 'QA-LAB-PO-REF-0002', movement: 'receipt' }
];
assertDeleteBlocked('Purchase_Orders', 'QA-LAB-PO-REF-0002', 'PURCHASE_ORDER_HAS_INVENTORY_HISTORY');
referenceRows.Inventory_Transactions = [];

for (const sheet of ['Materials', 'Cost_Sheets', 'Services', 'Suppliers', 'Purchase_Orders', 'Quotations', 'Sales_Orders']) {
  assert.throws(
    () => context.erpCskAssertPayloadAllowed_(owner, {
      action: 'insert', sheet, data: { id: 'QA-LAB-INSERT-0001' }
    }),
    /ERP_COLLECTION_REQUIRES_SYNC/,
    sheet + ' inserts must use the validated Safe Sync path'
  );
}

const deleteCase = backend.slice(backend.indexOf('case "delete":'), backend.indexOf('case "insert":'));
assert.ok(
  deleteCase.indexOf('deletionLock.waitLock(30000)') < deleteCase.indexOf('erpValidateExpectedDelete_'),
  'deletes must acquire the global mutation lock before checking fingerprints or references'
);
const syncCase = backend.slice(backend.indexOf('case "sync_all":'), backend.indexOf('case "reserve_sales_order_stock":'));
assert.ok(
  syncCase.indexOf('syncLock.waitLock(30000)') < syncCase.indexOf('erpValidateExpectedRecords_') &&
  syncCase.indexOf('erpMergeInvoicesSafely_') < syncCase.indexOf('syncLock.releaseLock()'),
  'Safe Sync must lock before snapshot validation and keep all linked ERP merges under the same lock'
);


/*
 * Whole-batch preflight regression: invalid late-area payloads must reject before
 * any Leads/Finance/other collection writes. A valid multi-area request must
 * complete every domain validation before the first merge mutation.
 */
let preflightFailure = '';
let writesBeforeFailure = [];
const spyOwner = { email: 'owner@example.test', role: 'owner' };
function setBackendGlobal(name, value) {
  context.__backendTestValue = value;
  vm.runInContext(name + " = __backendTestValue; delete __backendTestValue;", context);
}
setBackendGlobal('erpCskRequireSession_', () => spyOwner);
setBackendGlobal('erpCskAssertPayloadAllowed_', () => true);
setBackendGlobal('cskLabRequireDummySpreadsheet_', () => ({ getId: () => 'LAB_TEST_ONLY' }));
setBackendGlobal('cskLabRequireDummySheet_', () => ({}));
setBackendGlobal('erpAssertSyncSchemaReady_', () => true);
setBackendGlobal('erpValidateExpectedRecords_', () => ({ ok: true }));
setBackendGlobal('erpJsonResponse_', value => ({ getContent: () => JSON.stringify(value) }));
setBackendGlobal('erpMergeSheet_', (_ss, sheetName, rows) => {
  writesBeforeFailure.push(sheetName);
  return { total: Array.isArray(rows) ? rows.length : 0 };
});
const validateSuppliers = context.erpValidateSuppliersBeforeMerge_;
const validateSupplierDate = context.erpSupplierIsValidDate_;

setBackendGlobal('erpValidateFinanceBeforeMerge_', () => {
  if (preflightFailure === 'finance') throw new Error('PREFLIGHT_FINANCE');
});
setBackendGlobal('erpValidateMaterialsBeforeMerge_', () => {
  if (preflightFailure === 'materials') throw new Error('PREFLIGHT_MATERIALS');
});
setBackendGlobal('erpValidateSuppliersBeforeMerge_', () => {
  if (preflightFailure === 'suppliers') throw new Error('PREFLIGHT_SUPPLIERS');
});
setBackendGlobal('erpValidatePurchaseOrderReceiptStatuses_', () => {
  if (preflightFailure === 'purchaseOrders') throw new Error('PREFLIGHT_PURCHASE_ORDERS');
});
setBackendGlobal('erpValidateInventoryTransactionsBeforeMerge_', () => {
  if (preflightFailure === 'inventoryTransactions') throw new Error('PREFLIGHT_INVENTORY');
});
setBackendGlobal('erpValidateSalesOrdersBeforeMerge_', () => {
  if (preflightFailure === 'salesOrders') throw new Error('PREFLIGHT_SALES_ORDERS');
});
setBackendGlobal('erpValidateCommercialDocumentsBeforeMerge_', (_ss, sheetName) => {
  const area = sheetName === 'Invoices' ? 'invoices' : 'quotations';
  if (preflightFailure === area) throw new Error('PREFLIGHT_' + area.toUpperCase());
});
setBackendGlobal('erpAssertUniqueCommercialDocumentNumbers_', () => {});
setBackendGlobal('erpAssertUniqueInvoiceQuotationSources_', () => {});
setBackendGlobal('erpAssertPaidInvoiceChangesAllowed_', () => {});
setBackendGlobal('erpReconcileConsumedReservations_', () => 0);
setBackendGlobal('erpReleaseTerminalSalesOrderReservations_', () => 0);
setBackendGlobal('LockService', {
  getScriptLock: () => ({ waitLock() {}, releaseLock() {} })
});

function runPreflightFailure(area, row) {
  writesBeforeFailure = [];
  preflightFailure = area;
  const payload = {
    action: 'sync_all', sessionId: 'session-test', expectedRecords: {},
    leads: [{ id: 'QA-LAB-LEAD-PREFLIGHT' }],
    [area]: [row]
  };
  return JSON.parse(backendErpDoPost({
    postData: { contents: JSON.stringify(payload) }
  }).getContent());
}
for (const [area, row] of [
  ['finance', { id: 'QA-LAB-FIN-PREFLIGHT' }],
  ['materials', { id: 'QA-LAB-MAT-PREFLIGHT' }],
  ['suppliers', { id: 'QA-LAB-SUP-PREFLIGHT', legalName: 'Supplier Test', category: 'material', productService: 'PVC Board' }],
  ['purchaseOrders', { id: 'QA-LAB-PO-PREFLIGHT' }],
  ['inventoryTransactions', { id: 'QA-LAB-ITX-PREFLIGHT' }],
  ['salesOrders', { id: 'SO-QA-LAB-PREFLIGHT-01' }],
  ['quotations', { id: 'QA-LAB-QUO-PREFLIGHT' }],
  ['invoices', { id: 'QA-LAB-INV-PREFLIGHT' }]
]) {
  const rejected = runPreflightFailure(area, row);
  assert.equal(rejected.status, 'error', area + ' validator must reject invalid payload');
  assert.match(rejected.code, /PREFLIGHT_/);
  assert.deepEqual(writesBeforeFailure, [], area + ' validation must happen before any sync write');
}

const eventOrder = [];
preflightFailure = '';
setBackendGlobal('erpValidateFinanceBeforeMerge_', () => eventOrder.push('validate:finance'));
setBackendGlobal('erpValidateMaterialsBeforeMerge_', () => eventOrder.push('validate:materials'));
setBackendGlobal('erpValidateSuppliersBeforeMerge_', () => eventOrder.push('validate:suppliers'));
let validatedServiceBatch = null;
setBackendGlobal('erpValidateServicesBeforeMerge_', (...args) => {
  eventOrder.push('validate:services');
  const result = backendServiceValidator(...args);
  validatedServiceBatch = args[1].map(service => Object.assign({}, service));
  return result;
});
setBackendGlobal('erpValidatePurchaseOrderReceiptStatuses_', () => eventOrder.push('validate:purchaseOrders'));
setBackendGlobal('erpValidateInventoryTransactionsBeforeMerge_', () => eventOrder.push('validate:inventoryTransactions'));
setBackendGlobal('erpValidateSalesOrdersBeforeMerge_', () => eventOrder.push('validate:salesOrders'));
setBackendGlobal('erpValidateCommercialDocumentsBeforeMerge_', (_ss, sheetName) =>
  eventOrder.push('validate:' + (sheetName === 'Invoices' ? 'invoices' : 'quotations'))
);
setBackendGlobal('erpAssertUniqueCommercialDocumentNumbers_', (_ss, sheetName) =>
  eventOrder.push('validate:unique:' + sheetName)
);
setBackendGlobal('erpAssertUniqueInvoiceQuotationSources_', () => eventOrder.push('validate:invoiceSources'));
setBackendGlobal('erpAssertPaidInvoiceChangesAllowed_', () => eventOrder.push('validate:paidInvoices'));
let capturedCostSheet = null;
setBackendGlobal('erpMergeSheet_', (_ss, sheetName, rows) => {
  eventOrder.push('write:' + sheetName);
  if (sheetName === 'Cost_Sheets' && Array.isArray(rows) && rows.length) capturedCostSheet = rows[0];
  return { total: Array.isArray(rows) ? rows.length : 0 };
});
let syncLockCount = 0;
setBackendGlobal('LockService', {
  getScriptLock: () => {
    syncLockCount++;
    return { waitLock() {}, releaseLock() {} };
  }
});

const fullSyncPayload = {
  action: 'sync_all', sessionId: 'session-test', expectedRecords: {},
  leads: [{ id: 'QA-LAB-LEAD-COMMIT' }],
  clients: [{ id: 'QA-LAB-CLIENT-COMMIT' }],
  projects: [{ id: 'QA-LAB-PROJECT-COMMIT' }],
  finance: [{ id: 'QA-LAB-FIN-COMMIT' }],
  memory: [{ id: 'QA-LAB-MEM-COMMIT' }],
  marketingSpend: [{ id: 'QA-LAB-MKT-COMMIT' }],
  materials: [{ id: 'QA-LAB-MAT-COMMIT' }],
  costSheets: [{
    id: 'QA-LAB-COST-COMMIT',
    projectId: 'QA-LAB-PROJECT-COMMIT',
    items: [{
      itemType: 'service',
      serviceId: 'QA-LAB-SVC-COMMIT',
      unitPrice: 75000,
      serviceSnapshot: {
        supplierId: 'QA-LAB-SUP-COMMIT',
        supplierName: 'Verified Supplier Test',
        priceSource: 'Quotation Q-SVC-001',
        priceDate: '2026-12-13',
        catalogBasePrice: 150000,
        catalogCostPrice: 75000,
        unitCostUsed: 75000
      }
    }]
  }],
  services: [{
    id: 'QA-LAB-SVC-COMMIT', name: 'Service Test', category: 'Jasa',
    basePrice: 150000, costPrice: 75000, unit: 'job', recordType: 'service',
    status: 'active', supplierId: 'QA-LAB-SUP-COMMIT',
    supplierName: 'Forged client label', priceSource: 'Quotation Q-SVC-001',
    priceDate: '2026-12-13'
  }],
  suppliers: [{
    id: 'QA-LAB-SUP-COMMIT', legalName: 'Supplier Test',
    displayName: 'Verified Supplier Test', category: 'fabrication',
    productService: 'Printing', verificationStatus: 'verified'
  }],
  purchaseOrders: [{ id: 'QA-LAB-PO-COMMIT' }],
  salesOrders: [{ id: 'SO-QA-LAB-COMMIT-01' }],
  inventoryTransactions: [{ id: 'QA-LAB-ITX-COMMIT' }],
  quotationSnapshots: [{ id: 'QA-LAB-QS-COMMIT' }],
  quotations: [{ id: 'QA-LAB-QUO-COMMIT' }],
  invoices: [{ id: 'QA-LAB-INV-COMMIT' }]
};
const fullSyncResult = JSON.parse(backendErpDoPost({
  postData: { contents: JSON.stringify(fullSyncPayload) }
}).getContent());
assert.equal(fullSyncResult.status, 'success');
assert.equal(validatedServiceBatch.length, 1);
assert.equal(validatedServiceBatch[0].supplierName, 'Verified Supplier Test',
  'Safe Sync must resolve supplier name from the same incoming Supplier Master batch');
assert.equal(validatedServiceBatch[0].priceSource, 'Quotation Q-SVC-001');
assert.equal(validatedServiceBatch[0].priceDate, '2026-12-13');
assert.equal(validatedServiceBatch[0].basePrice, 150000);
assert.equal(validatedServiceBatch[0].costPrice, 75000);
assert.ok(capturedCostSheet && typeof capturedCostSheet.itemsJson === 'string',
  'Cost_Sheets sync must serialize nested HPP items into ItemsJSON');
const persistedServiceSnapshot = JSON.parse(capturedCostSheet.itemsJson)[0].serviceSnapshot;
assert.equal(persistedServiceSnapshot.supplierId, 'QA-LAB-SUP-COMMIT');
assert.equal(persistedServiceSnapshot.priceSource, 'Quotation Q-SVC-001');
assert.equal(persistedServiceSnapshot.priceDate, '2026-12-13');
assert.equal(persistedServiceSnapshot.catalogBasePrice, 150000);
assert.equal(persistedServiceSnapshot.catalogCostPrice, 75000);
assert.equal(persistedServiceSnapshot.unitCostUsed, 75000);
const firstWrite = eventOrder.findIndex(item => item.startsWith('write:'));
assert.ok(firstWrite > 0);
assert.ok(
  eventOrder.slice(0, firstWrite).every(item => item.startsWith('validate:')),
  'all finance, materials, supplier, service, PO, inventory, sales order and commercial validators must pass before writes begin'
);
assert.equal(
  syncLockCount, 1,
  'Safe Sync acquires the ScriptLock once; prevalidated merge helpers must not reacquire it'
);


/*
 * A newly-created material and its opening stock may legitimately appear in one
 * Safe Sync batch; validation must use the in-memory incoming material snapshot.
 */
setBackendGlobal('erpEnsureSheet_', () => {});
setBackendGlobal('erpEnsureAllHeaders_', () => {});
setBackendGlobal('erpReadSheetData_', () => []);
const sameBatchMaterial = {
  id: 'QA-LAB-MAT-OPENING-001', sku: 'OPENING-001',
  name: 'Synthetic opening stock material', unit: 'sheet', status: 'active'
};
const sameBatchOpening = {
  id: 'QA-LAB-ITX-OPENING-0001', transactionNo: 'STK-CSK-2026-00001',
  materialId: sameBatchMaterial.id, materialName: sameBatchMaterial.name,
  movement: 'opening', qty: 10, unit: 'sheet', date: '2026-12-08',
  createdAt: '2026-12-08T00:00:00.000Z'
};
assert.equal(
  backendInventoryValidator(
    {}, [sameBatchOpening], [], [], [sameBatchMaterial]
  ),
  true,
  'an opening stock movement must validate against a new material in the same batch'
);
assert.throws(
  () => backendInventoryValidator({}, [sameBatchOpening], [], [], []),
  /INVENTORY_MATERIAL_NOT_FOUND/,
  'an opening stock movement must not accept an unknown material'
);

const supplierFields = context.ERP_FIELD_MAP.Suppliers.fields;
for (const field of ['quotedPrice','quoteUnit','currency','quoteDate','quoteValidUntil','freightCost','installationCost']) {
  assert.equal(supplierFields.includes(field), false, field + ' must not be stored in Supplier Master');
}
for (const field of ['freightTerms','verificationSource','verifiedBy','lastVerifiedAt','evidenceReference']) {
  assert.equal(supplierFields.includes(field), true, field + ' must be part of Supplier Master');
}

const ownerIdentity = { email: 'owner@example.test', role: 'owner' };
const validSupplier = {
  id: 'QA-LAB-SUP-VALID-001', legalName: 'PT Supplier Test', category: 'material',
  productService: 'PVC Board', phone: '+62 812-3456-7890',
  email: 'owner+supplier@example.test', verificationStatus: 'candidate'
};
assert.equal(validateSuppliers([validSupplier], ownerIdentity, []), true);

referenceRows.Suppliers = [{
  id: 'QA-LAB-SUP-SVC-001',
  legalName: 'PT Supplier Services',
  displayName: 'Supplier Services',
  verificationStatus: 'verified'
}];
referenceRows.Services = [];
context.erpReadSheetData_ = (_ss, sheetName) => referenceRows[sheetName] || [];
const validService = {
  id: 'QA-LAB-SVC-PRICE-001',
  name: 'Fabrication',
  category: 'Fabrikasi',
  basePrice: 250000,
  costPrice: 150000,
  supplierId: 'QA-LAB-SUP-SVC-001',
  supplierName: 'Forged Supplier Name',
  priceSource: 'Quotation QT-SVC-001',
  priceDate: '2026-12-10',
  recordType: 'service',
  status: 'active'
};
const validateService = (rows, suppliers, identity) =>
  backendServiceValidator({}, rows, suppliers || [], identity || ownerIdentity);
assert.equal(validateService([validService], []), true);
assert.equal(validService.supplierName, 'Supplier Services', 'Supplier name must be derived from Supplier Master');
assert.equal(validService.basePrice, 250000, 'basePrice must remain CSK selling price');
assert.equal(validService.costPrice, 150000, 'costPrice must remain HPP cost');

assert.equal(validateService([{
  id: 'QA-LAB-SVC-NO-COST-001',
  name: 'Internal service',
  category: 'Internal',
  basePrice: 100000,
  costPrice: 0,
  supplierId: 'QA-LAB-SUP-SVC-001',
  supplierName: 'Supplier Services',
  priceSource: '',
  priceDate: '',
  status: 'active'
}], []), true, 'A linked supplier with no recorded cost may have blank provenance');

assert.equal(validateService([{
  id: 'QA-LAB-SVC-INTERNAL-001',
  name: 'Internal labor',
  category: 'Internal',
  basePrice: 100000,
  costPrice: 50000,
  supplierId: '',
  supplierName: '',
  priceSource: '',
  priceDate: '',
  status: 'active'
}], [], { email: 'team@example.test', role: 'team' }), true, 'Internal non-supplier costs do not require supplier provenance');

assert.throws(
  () => validateService([{
    id: 'QA-LAB-SVC-INTERNAL-INCOMPLETE',
    name: 'Internal cost with partial source',
    category: 'Internal',
    basePrice: 100000,
    costPrice: 50000,
    supplierId: '',
    supplierName: '',
    priceSource: 'Internal estimate',
    priceDate: '',
    status: 'active'
  }], []),
  /SERVICE_PRICE_PROVENANCE_INCOMPLETE/
);
assert.equal(validateService([{
  id: 'QA-LAB-SVC-LEGACY-NAME-001',
  name: 'Legacy supplier service',
  category: 'Fabrikasi',
  basePrice: 180000,
  costPrice: 120000,
  supplierId: '',
  supplierName: 'Supplier lama yang belum dimigrasikan',
  priceSource: 'Quotation lama QT-001',
  priceDate: '2026-12-01',
  status: 'active'
}], []), true, 'Legacy name-only supplier links remain supported with complete provenance');

assert.equal(validateService([{
  id: 'QA-LAB-SVC-SAME-BATCH-001',
  name: 'Same batch service',
  category: 'Fabrikasi',
  basePrice: 100000,
  costPrice: 50000,
  supplierId: 'QA-LAB-SUP-SAME-BATCH',
  priceSource: 'Quotation QT-SAME-BATCH',
  priceDate: '2026-12-10',
  status: 'active'
}], [{
  id: 'QA-LAB-SUP-SAME-BATCH',
  legalName: 'PT Same Batch',
  displayName: 'Same Batch',
  verificationStatus: 'verified'
}]), true, 'A service may reference a supplier created in the same Safe Sync batch');

assert.throws(
  () => validateService([Object.assign({}, validService, { id: 'QA-LAB-SVC-BAD-REF', supplierId: 'QA-LAB-SUP-MISSING' })], []),
  /SERVICE_SUPPLIER_REFERENCE_INVALID/
);
assert.throws(
  () => validateService([Object.assign({}, validService, { id: 'QA-LAB-SVC-NO-SOURCE', priceSource: '' })], []),
  /SERVICE_PRICE_SOURCE_REQUIRED/
);
assert.throws(
  () => validateService([Object.assign({}, validService, { id: 'QA-LAB-SVC-NO-DATE', priceDate: '' })], []),
  /SERVICE_PRICE_DATE_REQUIRED/
);
assert.throws(
  () => validateService([Object.assign({}, validService, { id: 'QA-LAB-SVC-BAD-DATE', priceDate: '2026-02-30' })], []),
  /SERVICE_PRICE_DATE_INVALID/
);
assert.throws(
  () => validateService([Object.assign({}, validService, { id: 'QA-LAB-SVC-FORMULA-SOURCE', priceSource: '=IMPORTXML(A1)' })], []),
  /SERVICE_FORMULA_TEXT_INVALID:priceSource/
);
assert.throws(
  () => validateService([Object.assign({}, validService, { id: 'QA-LAB-SVC-FORMULA-NAME', name: '=IMPORTXML(A1)' })], []),
  /SERVICE_FORMULA_TEXT_INVALID:name/
);
assert.throws(
  () => validateService([Object.assign({}, validService, { id: 'QA-LAB-SVC-BAD-STATUS', status: 'archived' })], []),
  /SERVICE_STATUS_INVALID/
);
assert.throws(
  () => validateService([Object.assign({}, validService, { id: 'QA-LAB-SVC-DUPLICATE' }), Object.assign({}, validService, { id: 'QA-LAB-SVC-DUPLICATE' })], []),
  /SERVICE_DUPLICATE_ID/
);

referenceRows.Suppliers = [{
  id: 'QA-LAB-SUP-SVC-INACTIVE',
  legalName: 'Inactive Supplier',
  verificationStatus: 'inactive'
}];
assert.throws(
  () => validateService([Object.assign({}, validService, {
    id: 'QA-LAB-SVC-INACTIVE-REF',
    supplierId: 'QA-LAB-SUP-SVC-INACTIVE'
  })], []),
  /SERVICE_SUPPLIER_INACTIVE/
);
referenceRows.Services = [{
  id: 'QA-LAB-SVC-HISTORICAL-001',
  supplierId: 'QA-LAB-SUP-SVC-INACTIVE',
  supplierName: 'Inactive Supplier',
  costPrice: 150000,
  priceSource: 'Legacy quotation',
  priceDate: '2026-12-01'
}];
assert.equal(validateService([{
  id: 'QA-LAB-SVC-HISTORICAL-001',
  name: 'Historical service',
  category: 'Fabrikasi',
  basePrice: 200000,
  costPrice: 150000,
  supplierId: 'QA-LAB-SUP-SVC-INACTIVE',
  supplierName: 'Inactive Supplier',
  priceSource: 'Legacy quotation',
  priceDate: '2026-12-01',
  status: 'active'
}], []), true, 'Existing inactive supplier links remain valid for historical records');

referenceRows.Suppliers = [{
  id: 'QA-LAB-SUP-SVC-001',
  legalName: 'PT Supplier Services',
  displayName: 'Supplier Services',
  verificationStatus: 'verified'
}];
referenceRows.Services = [{
  id: 'QA-LAB-SVC-TEAM-001',
  supplierId: 'QA-LAB-SUP-SVC-001',
  supplierName: 'Supplier Services',
  costPrice: 150000,
  priceSource: 'Quotation QT-SVC-001',
  priceDate: '2026-12-10'
}];
assert.equal(validateService([{
  id: 'QA-LAB-SVC-TEAM-001',
  name: 'Team update',
  category: 'Fabrikasi',
  basePrice: 260000,
  costPrice: 150000,
  supplierId: 'QA-LAB-SUP-SVC-001',
  supplierName: 'Supplier Services',
  priceSource: 'Quotation QT-SVC-001',
  priceDate: '2026-12-10',
  status: 'active'
}], [], { email: 'team@example.test', role: 'team' }), true, 'Team may update unrelated service fields without changing supplier provenance');
assert.throws(
  () => validateService([{
    id: 'QA-LAB-SVC-TEAM-NEW-LINK',
    name: 'Team linked service',
    category: 'Fabrikasi',
    basePrice: 260000,
    costPrice: 150000,
    supplierId: 'QA-LAB-SUP-SVC-001',
    supplierName: 'Supplier Services',
    priceSource: 'Quotation QT-SVC-001',
    priceDate: '2026-12-10',
    status: 'active'
  }], [], { email: 'team@example.test', role: 'team' }),
  /SERVICE_SUPPLIER_FIELDS_OWNER_ONLY/
);
assert.throws(
  () => validateService([{
    id: 'QA-LAB-SVC-TEAM-001',
    name: 'Team source change',
    category: 'Fabrikasi',
    basePrice: 260000,
    costPrice: 150000,
    supplierId: 'QA-LAB-SUP-SVC-001',
    supplierName: 'Supplier Services',
    priceSource: 'Different quotation',
    priceDate: '2026-12-10',
    status: 'active'
  }], [], { email: 'team@example.test', role: 'team' }),
  /SERVICE_SUPPLIER_FIELDS_OWNER_ONLY/
);
assert.throws(
  () => validateService([{
    id: 'QA-LAB-SVC-TEAM-001',
    name: 'Team price change',
    category: 'Fabrikasi',
    basePrice: 260000,
    costPrice: 160000,
    supplierId: 'QA-LAB-SUP-SVC-001',
    supplierName: 'Supplier Services',
    priceSource: 'Quotation QT-SVC-001',
    priceDate: '2026-12-10',
    status: 'active'
  }], [], { email: 'team@example.test', role: 'team' }),
  /SERVICE_SUPPLIER_FIELDS_OWNER_ONLY/
);
assert.equal(validateSupplierDate('2026-12-10T00:00:00.000Z'), true);
const isoSupplier = Object.assign({}, validSupplier, { lastVerifiedAt: '2026-12-10T00:00:00.000Z' });
assert.equal(validateSuppliers([isoSupplier], ownerIdentity, []), true);
assert.equal(isoSupplier.lastVerifiedAt, '2026-12-10', 'ISO timestamps must be normalized to date-only before merge');

assert.throws(
  () => validateSuppliers([Object.assign({}, validSupplier, { id: '=1+1' })], ownerIdentity, []),
  /SUPPLIER_ID_INVALID/
);
assert.throws(
  () => validateSuppliers([Object.assign({}, validSupplier, { phone: '=1+1' })], ownerIdentity, []),
  /SUPPLIER_PHONE_INVALID/
);
assert.throws(
  () => validateSuppliers([Object.assign({}, validSupplier, { phone: '@SUM(A1:A2)' })], ownerIdentity, []),
  /SUPPLIER_PHONE_INVALID/
);
assert.throws(
  () => validateSuppliers([Object.assign({}, validSupplier, { phone: ' +628123456789' })], ownerIdentity, []),
  /SUPPLIER_PHONE_INVALID/
);
assert.equal(
  validateSuppliers([Object.assign({}, validSupplier, { phone: '+62 812-3456-7890' })], ownerIdentity, []),
  true,
  'Legitimate Indonesian +62 phone numbers must remain valid'
);
assert.throws(
  () => validateSuppliers([Object.assign({}, validSupplier, { email: '=1+1@example.test' })], ownerIdentity, []),
  /SUPPLIER_EMAIL_INVALID/
);
assert.throws(
  () => validateSuppliers([Object.assign({}, validSupplier, { email: '+cmd@example.test' })], ownerIdentity, []),
  /SUPPLIER_EMAIL_INVALID/
);
assert.equal(
  validateSuppliers([Object.assign({}, validSupplier, { email: 'owner+supplier@example.test' })], ownerIdentity, []),
  true,
  'Email plus-addressing must remain valid when the local part starts with a letter'
);
assert.throws(
  () => validateSuppliers([Object.assign({}, validSupplier, { legalName: '=IMPORTXML(A1)' })], ownerIdentity, []),
  /SUPPLIER_FORMULA_TEXT_INVALID:legalName/
);

const verifiedSupplier = Object.assign({}, validSupplier, {
  verificationStatus: 'verified',
  verificationSource: 'Official website and supplier quotation',
  verifiedBy: 'spoofed@example.test',
  evidenceReference: 'DOC-QA-001',
  lastVerifiedAt: '2026-12-10'
});
assert.throws(
  () => validateSuppliers([Object.assign({}, verifiedSupplier, { verificationSource: '' })], ownerIdentity, []),
  /SUPPLIER_VERIFICATION_SOURCE_REQUIRED/
);
assert.throws(
  () => validateSuppliers([Object.assign({}, verifiedSupplier, { evidenceReference: '' })], ownerIdentity, []),
  /SUPPLIER_VERIFICATION_EVIDENCE_REQUIRED/
);
assert.throws(
  () => validateSuppliers([Object.assign({}, verifiedSupplier, { lastVerifiedAt: '' })], ownerIdentity, []),
  /SUPPLIER_VERIFICATION_DATE_REQUIRED/
);
assert.throws(
  () => validateSuppliers([verifiedSupplier], null, []),
  /SUPPLIER_VERIFIER_IDENTITY_REQUIRED/
);
assert.equal(validateSuppliers([verifiedSupplier], ownerIdentity, []), true);
assert.equal(verifiedSupplier.verifiedBy, 'owner@example.test', 'Backend must set verifier from authenticated Owner identity');

const priorVerified = Object.assign({}, verifiedSupplier, {
  verifiedBy: 'previous-owner@example.test',
  lastVerifiedAt: '2026-12-10'
});
const unchangedVerified = Object.assign({}, verifiedSupplier, {
  verifiedBy: 'client-forged@example.test',
  lastVerifiedAt: '2026-12-10'
});
assert.equal(validateSuppliers([unchangedVerified], ownerIdentity, [priorVerified]), true);
assert.equal(unchangedVerified.verifiedBy, 'previous-owner@example.test', 'Existing verifier must remain immutable when the verification date is unchanged');

const reverified = Object.assign({}, verifiedSupplier, { lastVerifiedAt: '2026-12-11' });
assert.equal(validateSuppliers([reverified], ownerIdentity, [priorVerified]), true);
assert.equal(reverified.verifiedBy, 'owner@example.test', 'A new verification date must record the authenticated Owner');

const candidateWithForgedVerifier = Object.assign({}, validSupplier, { verifiedBy: 'spoofed@example.test' });
assert.equal(validateSuppliers([candidateWithForgedVerifier], ownerIdentity, []), true);
assert.equal(candidateWithForgedVerifier.verifiedBy, '', 'Unverified records must not accept a client-supplied verifier');

assert.throws(
  () => validateSuppliers([Object.assign({}, validSupplier, { lastVerifiedAt: '2026-02-30' })], ownerIdentity, []),
  /SUPPLIER_DATE_INVALID:lastVerifiedAt/
);
assert.throws(
  () => validateSuppliers([validSupplier, validSupplier], ownerIdentity, []),
  /SUPPLIER_DUPLICATE_ID/
);

const login = context.cskLabErpApiRequest_({
  clientMode: 'erp', action: 'login', email: 'owner@example.test',
  pin: '8251', sessionId: 'session-test'
});
assert.equal(login.status, 'success');
const read = context.cskLabErpApiRequest_({
  clientMode: 'erp', action: 'read', sessionId: 'session-test'
});
assert.equal(read.status, 'success');
assert.equal(read.identity.role, 'owner');

console.log('CSK ERP LAB backend contract tests passed (18 schemas, 16 sync areas, private session bridge, Owner/Team RBAC, supplier verification, reference-safe deletes, serialized linked writes, server-owned ledgers, concurrency, batch limit, disabled triggers).');
