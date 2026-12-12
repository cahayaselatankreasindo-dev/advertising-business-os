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
const salesOrderEngine = require(path.join(root, '..', 'lab-erp-assets', 'sales-order-engine.js'));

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

/* Sales Order production gate: only unique, valid ledger rows can satisfy DP.
 * Draft invoices remain payable under the existing commercial workflow.
 */
const ledgerQuote = {
  id: 'QA-LAB-QUO-LEDGER-00000001',
  convertedInvoiceId: 'QA-LAB-INV-LEDGER-00000001'
};
const ledgerInvoice = {
  id: ledgerQuote.convertedInvoiceId,
  sourceQuotationId: ledgerQuote.id,
  status: 'draft',
  total: 1000000
};
const validLedgerPayment = {
  id: 'QA-LAB-PAY-LEDGER-00000001',
  invoiceId: ledgerInvoice.id,
  amount: 300000
};
const validLedger = context.erpSummarizeSalesOrderPaymentLedger_(
  ledgerQuote, [ledgerInvoice], [validLedgerPayment]
);
assert.equal(validLedger.ledgerVerified, true, 'a valid draft invoice payment remains payable');
assert.equal(validLedger.paid, 300000);
assert.equal(validLedger.invoiceTotal, 1000000);
const overpaidQuote = { id: ledgerQuote.id, convertedInvoiceId: '' };
const overpaidInvoiceLedger = context.erpSummarizeSalesOrderPaymentLedger_(
  overpaidQuote,
  [
    { ...ledgerInvoice, id: 'QA-LAB-INV-LEDGER-A', total: 500000 },
    { ...ledgerInvoice, id: 'QA-LAB-INV-LEDGER-B', total: 500000 }
  ],
  [
    { id: 'QA-LAB-PAY-LEDGER-A', invoiceId: 'QA-LAB-INV-LEDGER-A', amount: 600000 },
    { id: 'QA-LAB-PAY-LEDGER-B', invoiceId: 'QA-LAB-INV-LEDGER-B', amount: 400000 }
  ]
);
assert.equal(overpaidInvoiceLedger.paid, 1000000);
assert.equal(overpaidInvoiceLedger.invoiceTotal, 1000000);
assert.equal(overpaidInvoiceLedger.overpaidInvoiceCount, 1);
assert.equal(overpaidInvoiceLedger.ledgerVerified, false);
const clientOverpaidInvoiceLedger = salesOrderEngine.summarizePayments(
  overpaidQuote,
  [
    { ...ledgerInvoice, id: 'QA-LAB-INV-LEDGER-A', total: 500000 },
    { ...ledgerInvoice, id: 'QA-LAB-INV-LEDGER-B', total: 500000 }
  ],
  [
    { id: 'QA-LAB-PAY-LEDGER-A', invoiceId: 'QA-LAB-INV-LEDGER-A', amount: 600000 },
    { id: 'QA-LAB-PAY-LEDGER-B', invoiceId: 'QA-LAB-INV-LEDGER-B', amount: 400000 }
  ]
);
assert.equal(clientOverpaidInvoiceLedger.overpaidInvoiceCount, overpaidInvoiceLedger.overpaidInvoiceCount);
assert.equal(clientOverpaidInvoiceLedger.ledgerVerified, overpaidInvoiceLedger.ledgerVerified);
const clientValidLedger = salesOrderEngine.summarizePayments(ledgerQuote, [ledgerInvoice], [validLedgerPayment]);
assert.equal(clientValidLedger.paid, validLedger.paid);
assert.equal(clientValidLedger.invoiceTotal, validLedger.invoiceTotal);
assert.equal(clientValidLedger.ledgerVerified, validLedger.ledgerVerified);

const duplicateLedger = context.erpSummarizeSalesOrderPaymentLedger_(
  ledgerQuote, [ledgerInvoice], [validLedgerPayment, { ...validLedgerPayment }]
);
assert.equal(duplicateLedger.paid, 0, 'duplicate payment IDs must not inflate DP');
assert.equal(duplicateLedger.duplicatePaymentCount, 2);
assert.equal(duplicateLedger.ledgerVerified, false);
const clientDuplicateLedger = salesOrderEngine.summarizePayments(
  ledgerQuote, [ledgerInvoice], [validLedgerPayment, { ...validLedgerPayment }]
);
assert.equal(clientDuplicateLedger.paid, duplicateLedger.paid);
assert.equal(clientDuplicateLedger.duplicatePaymentCount, duplicateLedger.duplicatePaymentCount);
assert.equal(clientDuplicateLedger.ledgerVerified, duplicateLedger.ledgerVerified);

const invalidAmountLedger = context.erpSummarizeSalesOrderPaymentLedger_(
  ledgerQuote, [ledgerInvoice], [
    { id: 'QA-LAB-PAY-LEDGER-DECIMAL', invoiceId: ledgerInvoice.id, amount: 300000.5 }
  ]
);
assert.equal(invalidAmountLedger.paid, 0);
assert.equal(invalidAmountLedger.invalidPaymentCount, 1);
assert.equal(invalidAmountLedger.ledgerVerified, false);

const cancelledLedger = context.erpSummarizeSalesOrderPaymentLedger_(
  ledgerQuote, [{ ...ledgerInvoice, status: 'cancelled' }], [validLedgerPayment]
);
assert.equal(cancelledLedger.paid, 0);
assert.equal(cancelledLedger.nonPayableInvoicePaymentCount, 1);
assert.equal(cancelledLedger.ledgerVerified, false);

const unknownStatusLedger = context.erpSummarizeSalesOrderPaymentLedger_(
  ledgerQuote, [{ ...ledgerInvoice, status: 'approved' }], []
);
assert.equal(unknownStatusLedger.unknownInvoiceStatusCount, 1);
assert.equal(unknownStatusLedger.ledgerVerified, false);

const missingInvoiceLedger = context.erpSummarizeSalesOrderPaymentLedger_(
  { id: ledgerQuote.id, convertedInvoiceId: 'QA-LAB-INV-MISSING' }, [], []
);
assert.equal(missingInvoiceLedger.missingLinkedInvoiceCount, 1);
assert.equal(missingInvoiceLedger.ledgerVerified, false);
const clientMissingLedger = salesOrderEngine.summarizePayments(
  { id: ledgerQuote.id, convertedInvoiceId: 'QA-LAB-INV-MISSING' }, [], []
);
assert.equal(clientMissingLedger.missingLinkedInvoiceCount, missingInvoiceLedger.missingLinkedInvoiceCount);
assert.equal(clientMissingLedger.ledgerVerified, missingInvoiceLedger.ledgerVerified);

const savedPaymentRead = context.erpReadSheetData_;
const savedPaymentEnsure = context.erpEnsureSheet_;
const savedPaymentInsert = context.erpInsertRecord_;
const savedLockService = context.LockService;
try {
  let paymentInvoice = {
    id: 'QA-LAB-INV-PAYMENT-0001',
    docNo: 'INV-CSK-2026-00001',
    status: 'draft',
    total: 1000000
  };
  let paymentRowsForTest = [];
  const insertedPaymentRows = [];
  context.erpReadSheetData_ = (_ss, name) => {
    if (name === 'Invoices') return [paymentInvoice];
    if (name === 'Invoice_Payments') return paymentRowsForTest;
    if (name === 'Finance') return [];
    return [];
  };
  context.erpEnsureSheet_ = () => {};
  context.erpInsertRecord_ = (_ss, name, row) => insertedPaymentRows.push({ name, row });
  context.LockService = {
    getScriptLock: () => ({ waitLock() {}, releaseLock() {} })
  };
  const paymentPayload = {
    id: 'QA-LAB-PAYMENT-00000001',
    invoiceId: paymentInvoice.id,
    paymentDate: '2026-12-13',
    paymentType: 'dp',
    method: 'transfer',
    amount: 300000,
    reference: '',
    notes: ''
  };
  const draftPayment = context.erpRecordInvoicePayment_({}, paymentPayload, { email: 'owner@example.test' });
  assert.equal(draftPayment.duplicate, false, 'confirmed DP against a Draft invoice remains supported');
  assert.equal(insertedPaymentRows.length, 2, 'one payment ledger row and one Finance row are written');

  paymentInvoice = { ...paymentInvoice, status: 'approved' };
  assert.throws(
    () => context.erpRecordInvoicePayment_({}, { ...paymentPayload, id: 'QA-LAB-PAYMENT-00000002' }, { email: 'owner@example.test' }),
    /INVOICE_STATUS_NOT_PAYABLE/,
    'unsupported invoice statuses cannot accept new payments'
  );

  paymentInvoice = { ...paymentInvoice, status: 'draft' };
  paymentRowsForTest = [
    { id: 'QA-LAB-PAYMENT-DUPLICATE', invoiceId: paymentInvoice.id, amount: 100000 },
    { id: 'QA-LAB-PAYMENT-DUPLICATE', invoiceId: paymentInvoice.id, amount: 100000 }
  ];
  assert.throws(
    () => context.erpRecordInvoicePayment_({}, { ...paymentPayload, id: 'QA-LAB-PAYMENT-00000003' }, { email: 'owner@example.test' }),
    /INVOICE_PAYMENT_LEDGER_INVALID/,
    'a malformed existing ledger blocks new payment recording'
  );
} finally {
  context.erpReadSheetData_ = savedPaymentRead;
  context.erpEnsureSheet_ = savedPaymentEnsure;
  context.erpInsertRecord_ = savedPaymentInsert;
  context.LockService = savedLockService;
}

const savedReadSheetData = context.erpReadSheetData_;
const savedEnsureSheet = context.erpEnsureSheet_;
const savedParseSnapshot = context.erpParseCostSheetSnapshotValue_;
const savedSnapshotJson = context.erpCostSheetSnapshotJson_;
const savedSnapshotFromRow = context.erpCostSheetSnapshotFromRow_;
try {
  const quoteItems = [{ id: 'QA-LAB-LINE-00000001', name: 'Booth', qty: 1, unit: 'Lot', unitPrice: 1000000 }];
  const serverQuote = {
    id: ledgerQuote.id, docNo: 'Q-CSK-2026-00001', status: 'approved',
    total: 1000000, dpPercent: 30, projectId: 'QA-LAB-PROJECT-00000001',
    linesJson: JSON.stringify(quoteItems), convertedInvoiceId: ledgerInvoice.id
  };
  const serverProject = { id: serverQuote.projectId };
  const existingOrder = {
    id: 'SO-QA-LAB-LEDGER-00000001', orderNo: 'SO-CSK-2026-00001',
    quotationId: serverQuote.id, projectId: serverProject.id,
    total: 1000000, dpPercent: 30, dpRequiredAmount: 300000,
    orderDate: '2026-12-13', itemsJson: JSON.stringify(quoteItems),
    sourceCostSheetSnapshotJson: '', status: 'awaiting_dp'
  };
  const incomingOrder = {
    ...existingOrder, status: 'ready_production',
    items: quoteItems, sourceCostSheetSnapshot: null
  };
  let serverPayments = [validLedgerPayment];
  const rows = {
    Sales_Orders: [existingOrder],
    Cost_Sheets: [],
    Commercial_Quotations: [serverQuote],
    Invoices: [ledgerInvoice],
    Invoice_Payments: serverPayments,
    Projects: [serverProject]
  };
  context.erpReadSheetData_ = (_ss, name) => rows[name] || [];
  context.erpEnsureSheet_ = () => {};
  context.erpParseCostSheetSnapshotValue_ = () => null;
  context.erpCostSheetSnapshotJson_ = value => JSON.stringify(value || null);
  context.erpCostSheetSnapshotFromRow_ = () => null;

  assert.equal(
    context.erpValidateSalesOrdersBeforeMerge_({}, [incomingOrder], [], [], [], []),
    true,
    'server accepts a unique, valid DP on a draft invoice'
  );
  serverPayments = [validLedgerPayment, { ...validLedgerPayment }];
  rows.Invoice_Payments = serverPayments;
  assert.throws(
    () => context.erpValidateSalesOrdersBeforeMerge_({}, [incomingOrder], [], [], [], []),
    /SALES_ORDER_PAYMENT_LEDGER_INVALID/,
    'server blocks production when duplicate payment IDs make the ledger ambiguous'
  );
} finally {
  context.erpReadSheetData_ = savedReadSheetData;
  context.erpEnsureSheet_ = savedEnsureSheet;
  context.erpParseCostSheetSnapshotValue_ = savedParseSnapshot;
  context.erpCostSheetSnapshotJson_ = savedSnapshotJson;
  context.erpCostSheetSnapshotFromRow_ = savedSnapshotFromRow;
}

assert.match(backend, /DUPLICATE_PAYMENT_ID_IN_LEDGER/);
assert.match(backend, /INVOICE_STATUS_NOT_PAYABLE/);
assert.match(backend, /INVOICE_PAYMENT_LEDGER_INVALID/);
assert.match(backend, /overpaidInvoiceCount/);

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

for (const sheet of ['Materials', 'Cost_Sheets', 'Services', 'Purchase_Orders', 'Quotations', 'Sales_Orders']) {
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
setBackendGlobal('erpValidateFinanceBeforeMerge_', () => {
  if (preflightFailure === 'finance') throw new Error('PREFLIGHT_FINANCE');
});
setBackendGlobal('erpValidateMaterialsBeforeMerge_', () => {
  if (preflightFailure === 'materials') throw new Error('PREFLIGHT_MATERIALS');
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
setBackendGlobal('erpMergeSheet_', (_ss, sheetName, rows) => {
  eventOrder.push('write:' + sheetName);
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
  costSheets: [{ id: 'QA-LAB-COST-COMMIT' }],
  services: [{ id: 'QA-LAB-SVC-COMMIT' }],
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
const firstWrite = eventOrder.findIndex(item => item.startsWith('write:'));
assert.ok(firstWrite > 0);
assert.ok(
  eventOrder.slice(0, firstWrite).every(item => item.startsWith('validate:')),
  'all finance, materials, PO, inventory, sales order and commercial validators must pass before writes begin'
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

console.log('CSK ERP LAB backend contract tests passed (17 schemas, 15 sync areas, private session bridge, Owner/Team RBAC, reference-safe deletes, serialized linked writes, server-owned ledgers, concurrency, batch limit, disabled triggers).');
