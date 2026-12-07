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
  'Cost_Sheets','Services','Purchase_Orders','Sales_Orders','Inventory_Transactions',
  'Inventory_Reservations','Quotations','Commercial_Quotations','Invoices','Invoice_Payments'
];
assert.deepEqual(
  Object.keys(context.ERP_FIELD_MAP).sort(),
  expectedSheets.slice().sort(),
  'ERP backend must map all 17 business/ledger tabs'
);

const expectedClientAreas = [
  'leads','clients','projects','finance','memory','marketingSpend','materials',
  'costSheets','services','purchaseOrders','quotationSnapshots','quotations',
  'invoices','salesOrders','inventoryTransactions'
];
assert.deepEqual(
  Object.keys(context.ERP_SYNC_PAYLOAD_AREAS_).sort(),
  expectedClientAreas.slice().sort(),
  'client sync must expose the 15 supported writable ERP collections'
);
assert.equal(Object.values(context.ERP_SYNC_PAYLOAD_AREAS_).includes('Invoice_Payments'), false);
assert.equal(Object.values(context.ERP_SYNC_PAYLOAD_AREAS_).includes('Inventory_Reservations'), false);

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
  expectedRecords: { Materials: { 'QA-LAB-MAT-001': null } },
  materials: [{ id: 'QA-LAB-MAT-001', sku: 'PVC-001', status: 'draft' }]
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

console.log('CSK ERP LAB backend contract tests passed (17 schemas, 15 sync areas, private session bridge, synthetic IDs, Owner/Team RBAC, server-owned ledgers, concurrency, batch limit, disabled triggers).');
