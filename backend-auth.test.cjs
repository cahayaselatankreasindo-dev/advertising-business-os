'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

for (const path of ['google_apps_script.js', 'apps-script/Code.gs']) {
  const source = fs.readFileSync(path, 'utf8');
  assert.match(source, /function cskLoginWithPin_\(/, path + ': PIN login handler exists');
  assert.match(source, /function cskRequireSession_\(/, path + ': session is required for protected requests');
  assert.match(source, /function cskAssertPayloadAllowed_\(/, path + ': server-side role authorization exists');
  assert.ok(source.includes('record_invoice_payment'), path + ': payment endpoint is registered');
  assert.match(source, /function recordInvoicePayment_\(/, path + ': payment writes use server-side ledger handler');
  assert.ok(source.includes('FORBIDDEN_PAYMENT_WRITE'), path + ': payment recording is Owner-only');
  assert.ok(source.includes('PAYMENT_LEDGER_SERVER_ONLY'), path + ': payment ledger cannot use generic CRUD');
  assert.match(source, /function assertPaidInvoiceChangesAllowed_\(/, path + ': paid invoice totals are protected server-side');
  assert.ok(source.includes('PAID_INVOICE_DOCUMENT_IMMUTABLE'), path + ': paid invoice identity, line items, and terms are immutable');
  assert.match(source, /function mergeInvoicesSafely_\(/, path + ': invoice updates are serialized with payment writes');
  assert.match(source, /function mergeFinanceSafely_\(/, path + ': payment-linked Finance rows are validated against the ledger');
  assert.match(source, /mergeFinanceSafely_\(ss, payload\.finance\)/, path + ': generic sync uses protected Finance merging');
  assert.match(source, /function assertCommercialRecordDeletionAllowed_\(/, path + ': payment-linked records cannot be deleted generically');
  assert.match(source, /assertCommercialRecordDeletionAllowed_\(ss, sheetName, delId\)/, path + ': delete endpoint enforces payment-ledger integrity');
  assert.ok(source.includes('LockService.getScriptLock()'), path + ': payment writes use a script lock');
  assert.match(source, /if \(action === "delete" && role !== "owner"\) throw new Error\("FORBIDDEN_DELETE"\)/, path + ': Team cannot delete shared records through the API');
  assert.match(source, /function cskFilterDataForRole_\(/, path + ': GET data is filtered by role');
  assert.match(source, /CacheService\.getScriptCache\(\)/, path + ': sessions and login throttling use server cache');
  assert.match(source, /CSK_LOGIN_MAX_FAILURES_\s*=\s*5/, path + ': failed logins are rate-limited');
  assert.match(source, /CSK_LOGIN_LOCK_SECONDS_\s*=\s*900/, path + ': login lock lasts 15 minutes');
  assert.match(source, /function cskLoginStateKey_\(/, path + ': login lock state uses a hashed account key');
  assert.match(source, /function cskCheckLoginLock_\(/, path + ': persistent lock is checked before credential verification');
  assert.match(source, /function cskRecordLoginFailure_\(/, path + ': failed attempts are persisted');
  assert.match(source, /function cskClearLoginFailures_\(/, path + ': successful login clears failed attempts');
  assert.match(source, /CSK_OWNER_PIN_LENGTH:\s*String\(ownerPin\.length\)/, path + ': Owner PIN length metadata matches the new PIN length');
  assert.match(source, /CSK_TEAM_PIN_LENGTH:\s*String\(teamPin\.length\)/, path + ': Team PIN length metadata matches the new PIN length');
  assert.match(source, /PIN Owner dan Tim harus terdiri dari 8–12 digit/, path + ': setup and rotation require 8–12 digit PINs');
  assert.doesNotMatch(source, /configuredPinLength === "4"/, path + ': PIN length metadata does not invalidate an existing credential hash');
  assert.match(source, /stored salted hash is authoritative/, path + ': existing PIN length is verified against its stored hash');
  assert.match(source, /CSK_SESSION_TTL_SECONDS_\s*=\s*1800/, path + ': sessions have a bounded lifetime');
  assert.match(source, /CSK_PIN_HASH_ROUNDS_\s*=\s*3000/, path + ': PIN hash uses repeated SHA-256');
  assert.match(source, /function cskLoginWithPin_\([\s\S]*?\^\(\?:\\d\{4\}\|\\d\{8,12\}\)\$/, path + ': login accepts four-digit PINs and legacy PINs during transition');
  const pinStoreStart = source.indexOf('function cskStorePinCredentials_(');
  const pinStoreEnd = source.indexOf('function cskLoginWithPin_', pinStoreStart);
  const pinStoreFunction = pinStoreStart >= 0 && pinStoreEnd > pinStoreStart
    ? source.slice(pinStoreStart, pinStoreEnd)
    : '';
  assert.ok(pinStoreFunction, path + ': credential storage helper exists');
  assert.ok(pinStoreFunction.includes('props.setProperties({'), path + ': PIN setup uses Script Properties');
  assert.ok(pinStoreFunction.includes('}, false);'), path + ': PIN setup preserves unrelated Script Properties');
  assert.equal(pinStoreFunction.includes('}, true);'), false, path + ': PIN setup never clears all Script Properties');
  assert.doesNotMatch(source, /function getApiToken|function isAuthorized|API_TOKEN/, path + ': shared API token is not used');
  assert.ok(source.includes("function cskJsonResponse_(obj, callback)"), path + ': GET supports JSONP for cross-origin browser reads');
  assert.match(source, /MimeType\.JAVASCRIPT/, path + ': JSONP responses use JavaScript MIME type');
  assert.ok(source.includes('callback + "(" + JSON.stringify(obj) + ");'), path + ': JSONP response serializes data safely');
  assert.match(source, /function beginCSKPinRotationMobile\(\)/, path + ': mobile Owner and Team PIN rotation can be initiated from Apps Script editor');
  assert.match(source, /CSK_PIN_ROTATION_TOKEN_EXPIRES: String\(Date\.now\(\) \+ 10 \* 60 \* 1000\)/, path + ': mobile rotation token expires after ten minutes');
  assert.match(source, /function cskValidatePinRotationToken_\(token\)/, path + ': mobile rotation uses a one-time token validator');
  assert.match(source, /function cskRotatePinsFromMobile_\(payload\)[\s\S]*?cskValidatePinRotationToken_\(token\)[\s\S]*?cskStorePinCredentials_\(ownerPin, teamPin, true\)/, path + ': mobile rotation validates token before changing credentials');
  assert.ok(source.includes('if (action === "rotate_pins") return cskRotatePinsFromMobile_(payload);'), path + ': mobile PIN rotation is routed through the Web App POST handler');
  const mobileBeginStart = source.indexOf('function beginCSKPinRotationMobile()');
  const mobileBeginEnd = source.indexOf('function cskPinRotationPage_', mobileBeginStart);
  const mobileBegin = mobileBeginStart >= 0 && mobileBeginEnd > mobileBeginStart
    ? source.slice(mobileBeginStart, mobileBeginEnd)
    : '';
  assert.ok(mobileBegin, path + ': mobile rotation token generator exists');
  assert.equal(mobileBegin.includes('CSK_OWNER_PIN_HASH:'), false, path + ': creating a rotation link does not replace the Owner PIN');
  assert.equal(mobileBegin.includes('CSK_TEAM_PIN_HASH:'), false, path + ': creating a rotation link does not replace the Team PIN');
  assert.equal(mobileBegin.includes('cskStorePinCredentials_('), false, path + ': existing PINs remain unchanged until the rotation form is submitted');
  assert.ok(source.includes('props.deleteProperty("CSK_PIN_ROTATION_TOKEN_HASH")'), path + ': successful rotation consumes the one-time token');

  assert.match(source, /function parseRequestPayload_\(e\)[\s\S]*?JSON\.parse\(raw\)[\s\S]*?e\.parameter/, path + ': POST accepts form-encoded login payloads for Safari');

  assert.match(source, /if \(identity\.role === "team"\) cskAssertTeamLeadTransitions_/, path + ': team cannot promote a lead to won');
  assert.match(source, /if \(identity\.role === "owner"\) autoTriggerPillars\(ss\)/, path + ': automated project-queue trigger is owner-controlled');
  const autoTrigger = source.match(/function autoTriggerPillars\(ss, forceLeadId\)[\s\S]*?\n\}/);
  assert.ok(autoTrigger, path + ': Deal Won automation exists');
  assert.doesNotMatch(autoTrigger[0], /insertRecord\(ss,\s*"Finance"/, path + ': Deal Won never records Finance income');
  assert.match(autoTrigger[0], /insertRecord\(ss,\s*"Projects"/, path + ': Deal Won only creates a project queue');

  const dedupe = source.match(/function dedupeHeaders[\s\S]*?\n\}/);
  assert.ok(dedupe, path + ': header validation function exists');
  assert.match(dedupe[0], /issues\.push/, path + ': ambiguous headers stop setup');
  assert.doesNotMatch(dedupe[0], /sheet\.clear\(|deleteColumn|deleteColumns/, path + ': header validation is non-destructive');

  const cron = source.match(/function cronDailyOutreach\(\)[\s\S]*?\n\}/);
  assert.ok(cron, path + ': scheduled outreach function exists');
  assert.match(cron[0], /dinonaktifkan/i, path + ': scheduled outreach is disabled');
  assert.doesNotMatch(cron[0], /GmailApp\.sendEmail/, path + ': cron cannot send mail');

  const installer = source.match(/function installDailyOutreachTrigger\(\)[\s\S]*?\n\}/);
  assert.ok(installer, path + ': outreach trigger installer exists');
  assert.match(installer[0], /throw new Error/i, path + ': outreach trigger installation is blocked');

  const sendCase = source.match(/case "send_cold_email"[\s\S]*?\n\s*default:/);
  assert.ok(sendCase, path + ': manual cold email action exists');
  assert.match(sendCase[0], /COLD_EMAIL_DISABLED/, path + ': manual cold email is disabled');
}

const canonicalBackend = fs.readFileSync('google_apps_script.js', 'utf8').trimEnd();
const claspBackend = fs.readFileSync('apps-script/Code.gs', 'utf8').trimEnd();
assert.equal(canonicalBackend, claspBackend, 'backend: canonical source and Apps Script upload copy stay identical');
assert.match(canonicalBackend, /function onOpen\(e\)[\s\S]*?createMenu\("CSK Security"\)[\s\S]*?addToUi\(\)/, 'backend: spreadsheet menu exposes PIN setup and rotation');

const guard = fs.readFileSync('security/guard.js', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');
const appScript = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)]
  .map(match => match[2])
  .find(source => source.includes("const DB_KEY"));
assert.ok(appScript, 'frontend: main application script exists');
assert.doesNotThrow(() => new Function(appScript), 'frontend: main application JavaScript parses without syntax errors');
assert.doesNotMatch(appScript, /function\s+addService\(\)\s+function\s+addService\(/, 'frontend: no duplicate addService declaration');
assert.match(appScript, /function getAuthenticatedRole\(\)[\s\S]*?window\.CSKAuth\.getIdentity\(\)/, 'frontend: displayed role comes from authenticated server identity');
assert.match(appScript, /if \(!requireOwnerForDelete\(\)/, 'frontend: shared record delete handlers require Owner');
assert.match(appScript, /isOwnerSession\(\) \? '<button onclick="deleteLead/, 'frontend: Team does not see the Leads delete button');
assert.match(appScript, /isOwnerSession\(\)\?'<button onclick="deleteClient/, 'frontend: Team does not see the Clients delete button');
assert.match(appScript, /isOwnerSession\(\) \? '<button onclick="deleteProject/, 'frontend: Team does not see the Projects delete button');

assert.match(guard, /PIN \(4 digit atau 8–12 digit\)/, 'frontend: login clearly requests supported legacy and current PIN lengths');
assert.match(guard, /maxlength="12"/, 'frontend: login keeps room for a legacy PIN during credential rotation');
assert.match(guard, /PIN 4 digit dan PIN lama 8–12 digit tetap didukung/, 'frontend: login explains supported legacy and current PIN lengths');
assert.match(guard, /if \(!\/\^\(\?:\\d\{4\}\|\\d\{8,12\}\)\$\/.test\(pin\)\)/, 'frontend: login preserves four-digit and 8–12 digit credential compatibility');
assert.match(guard, /legacyOwnerCache/, 'frontend: legacy Owner migration uses a temporary recovery cache');
assert.doesNotMatch(guard, /safeLocalSet\(OWNER_KEY/, 'frontend: Owner database is not written to a persistent Owner cache');
const ownerSave = guard.match(/function saveScoped\(\)[\s\S]*?\n  }/);
assert.ok(ownerSave, 'frontend: scoped save handler exists');
assert.doesNotMatch(ownerSave[0], /removeItem\(DB_KEY|removeItem\(OWNER_KEY/, 'frontend: legacy data is not deleted during local save');
const migration = guard.match(/function migrateLegacyStorage\(\)[\s\S]*?\n  }/);
assert.ok(migration, 'frontend: legacy migration handler exists');
assert.doesNotMatch(migration[0], /removeItem\(DB_KEY|removeItem\(OWNER_KEY/, 'frontend: migration preserves the original copy until cloud verification');
const sync = guard.match(/async function syncNow\(silent\)[\s\S]*?\n  }/);
assert.ok(sync, 'frontend: cloud sync handler exists');
assert.match(sync[0], /legacyOwnerCache = null;[\s\S]*?localStorage\.removeItem\(DB_KEY\)/, 'frontend: legacy data is removed only after verified cloud sync');
assert.match(guard, /beforeunload/, 'frontend: pending Owner changes warn before leaving');
assert.match(guard, /safeLocalSet\(TEAM_KEY/, 'frontend: Team operational cache remains separately scoped');
assert.match(guard, /window\.deleteOnCloud = async function \(sheet, id\)[\s\S]*?identity\.role !== 'owner'[\s\S]*?return false/, 'frontend: Team cloud deletion is blocked before sending a request');
assert.match(guard, /if \(!Array\.isArray\(rows\)\) throw new Error\('Data penghapusan tidak dapat diverifikasi\.'\)/, 'frontend: deletion requires a valid cloud read-back');
assert.match(guard, /return true;[\s\S]*?return false;/, 'frontend: deletion result is explicit for the caller');
assert.match(guard, /normalizeSyncValue/, 'frontend: cloud sync verification compares field values');
assert.match(guard, /function get\(action\)[\s\S]*?document\.createElement\('script'\)/, 'frontend: authenticated GET uses JSONP to avoid Apps Script CORS restrictions');
assert.match(guard, /target\.searchParams\.set\('callback', callbackName\)/, 'frontend: JSONP callback name is passed to the backend');
assert.match(guard, /function submitLoginForm\(url, payload\)[\s\S]*?form\.enctype = 'application\/x-www-form-urlencoded'[\s\S]*?form\.submit\(\)/, 'frontend: login uses a form POST compatible with Safari and Apps Script');
assert.match(guard, /await submitLoginForm\(url, \{ action: 'login'/, 'frontend: PIN login uses the Safari-compatible form transport');

assert.match(guard, /mismatches\.join/, 'frontend: sync reports field-level mismatches');
assert.match(html, /security\/guard\.js/, 'frontend: authentication guard is loaded');
assert.doesNotMatch(html, /getApiToken|setting-api-token|API token|\?token=/i, 'frontend: no shared API token flow remains');


const backendForRoleTests = fs.readFileSync('apps-script/Code.gs', 'utf8');
function extractBackendFunction(name) {
  const match = backendForRoleTests.match(new RegExp('function ' + name + '\\([\\s\\S]*?\\n\\}'));
  assert.ok(match, 'backend role helper exists: ' + name);
  return match[0];
}
const roleSandbox = {
  FIELD_MAP: {
    Leads: {}, Clients: {}, Projects: {}, Invoices: {},
    Commercial_Quotations: {}, Finance: {}, Invoice_Payments: {}, Sales_Orders: {}, Inventory_Transactions: {}, Inventory_Reservations: {}
  }
};
vm.runInNewContext(
  extractBackendFunction('cskAssertPayloadAllowed_') +
  '\nthis.authorizePayload = cskAssertPayloadAllowed_;',
  roleSandbox
);
vm.runInNewContext(
  extractBackendFunction('cskFilterDataForRole_') +
  '\nthis.filterData = cskFilterDataForRole_;',
  roleSandbox
);

assert.equal(roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'sync_all', quotations: [], invoices: [], salesOrders: [], inventoryTransactions: []
}), true, 'Owner may sync commercial quotations and invoices');
assert.equal(roleSandbox.authorizePayload({ role: 'team' }, {
  action: 'sync_all', leads: [], clients: [], projects: []
}), true, 'Team retains operational CRM sync access');
assert.throws(() => roleSandbox.authorizePayload({ role: 'team' }, {
  action: 'sync_all', invoices: []
}), /FORBIDDEN_COLLECTION:invoices/, 'Team cannot write invoices through generic sync');
assert.throws(() => roleSandbox.authorizePayload({ role: 'team' }, {
  action: 'sync_all', quotations: []
}), /FORBIDDEN_COLLECTION:quotations/, 'Team cannot write quotations through generic sync');
assert.throws(() => roleSandbox.authorizePayload({ role: 'team' }, {
  action: 'sync_all', salesOrders: []
}), /FORBIDDEN_COLLECTION:salesOrders/, 'Team cannot write Sales Orders through generic sync');
assert.throws(() => roleSandbox.authorizePayload({ role: 'team' }, {
  action: 'sync_all', inventoryTransactions: []
}), /FORBIDDEN_COLLECTION:inventoryTransactions/, 'Team cannot write inventory ledger through generic sync');
assert.throws(() => roleSandbox.authorizePayload({ role: 'team' }, {
  action: 'record_invoice_payment', payment: { id: 'PAY-TEST-0001' }
}), /FORBIDDEN_PAYMENT_WRITE/, 'Team cannot record invoice payments');
assert.equal(roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'record_invoice_payment', payment: { id: 'PAY-TEST-0001' }
}), true, 'Owner may record invoice payments');
assert.throws(() => roleSandbox.authorizePayload({ role: 'team' }, {
  action: 'insert', sheet: 'Invoices'
}), /FORBIDDEN_SHEET/, 'Team cannot bypass RBAC with direct invoice insert');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'insert', sheet: 'Inventory_Transactions', data: { id: 'ITX-DIRECT-0001' }
}), /INVENTORY_LEDGER_SERVER_ONLY/, 'Inventory movements cannot bypass append-only ledger validation');
assert.equal(roleSandbox.authorizePayload({ role: 'owner' }, { action: 'reserve_sales_order_stock', salesOrderId: 'SO-INV-00000001' }), true, 'Owner may request guarded Sales Order stock reservation');
assert.throws(() => roleSandbox.authorizePayload({ role: 'team' }, { action: 'reserve_sales_order_stock', salesOrderId: 'SO-INV-00000001' }), /FORBIDDEN_STOCK_RESERVATION/, 'Team cannot reserve stock');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, { action: 'release_sales_order_reservation' }), /SALES_ORDER_ID_REQUIRED/, 'reservation release requires a Sales Order ID');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, { action: 'release_sales_order_reservation', salesOrderId: 'SO-INV-00000001' }), /RESERVATION_RELEASE_REASON_REQUIRED/, 'reservation release requires an audit reason');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, { action: 'insert', sheet: 'Inventory_Reservations', data: { id: 'RSV-FORGED-0001' } }), /INVENTORY_RESERVATIONS_SERVER_ONLY/, 'reservation ledger cannot be forged through generic insert');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, { action: 'sync_all', inventoryReservations: [] }), /INVENTORY_RESERVATIONS_SERVER_ONLY/, 'reservation ledger cannot be overwritten through generic sync');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, { action: 'delete', sheet: 'Inventory_Reservations', id: 'RSV-TEST-0001' }), /INVENTORY_RESERVATIONS_SERVER_ONLY/, 'reservation ledger cannot be deleted through generic actions');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'delete', sheet: 'Inventory_Transactions', id: 'ITX-TEST-0001'
}), /INVENTORY_LEDGER_SERVER_ONLY/, 'Inventory ledger rows cannot be deleted');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'update', sheet: 'Inventory_Transactions', id: 'ITX-TEST-0001', data: { qty: 99 }
}), /INVENTORY_LEDGER_SERVER_ONLY/, 'Inventory ledger rows cannot be updated directly');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'insert', sheet: 'Invoices', data: { id: 'INV-DIRECT' }
}), /COMMERCIAL_DOCUMENT_REQUIRES_SYNC/, 'Owner must use guarded sync for invoice creation');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'insert', sheet: 'Commercial_Quotations', data: { id: 'QUO-DIRECT' }
}), /COMMERCIAL_DOCUMENT_REQUIRES_SYNC/, 'Owner must use guarded sync for quotation creation');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'insert', sheet: 'Finance', data: { id: 'FIN-PAY-FORGED' }
}), /FINANCE_WRITE_ENDPOINT_REQUIRED/, 'payment Finance rows cannot be forged through generic insert');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'insert', sheet: 'Finance', data: { id: 'FIN-EXP-001' }
}), /FINANCE_WRITE_ENDPOINT_REQUIRED/, 'all manual Finance rows must use the validated Finance write endpoint');
assert.equal(roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'record_finance_transaction', transaction: { id: 'FIN-MANUAL-TEST-0001' }
}), true, 'Owner may add manual Finance rows through the dedicated validated endpoint');
assert.throws(() => roleSandbox.authorizePayload({ role: 'team' }, {
  action: 'record_finance_transaction', transaction: { id: 'FIN-MANUAL-TEST-0001' }
}), /FORBIDDEN_FINANCE_WRITE/, 'Team cannot create Finance transactions through the dedicated endpoint');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'sync_all', invoicePayments: []
}), /PAYMENT_LEDGER_SERVER_ONLY/, 'payment ledger cannot be overwritten by generic sync');
const roleData = {
  leads: [1], clients: [2], projects: [3],
  quotations: [4], invoices: [5], invoicePayments: [6], salesOrders: [8], inventoryTransactions: [9], inventoryReservations: [10], finance: [7]
};
const teamData = roleSandbox.filterData(roleData, 'team');
assert.deepEqual(Object.keys(teamData).sort(), ['clients', 'lastSynced', 'leads', 'projects']);
assert.equal(teamData.invoices, undefined, 'Team does not receive commercial invoices');
assert.equal(teamData.quotations, undefined, 'Team does not receive commercial quotations');
assert.equal(teamData.invoicePayments, undefined, 'Team does not receive payment ledger');
assert.equal(teamData.salesOrders, undefined, 'Team does not receive Sales Orders');
assert.equal(teamData.inventoryTransactions, undefined, 'Team does not receive Inventory Transactions');
assert.equal(teamData.inventoryReservations, undefined, 'Team does not receive stock reservations');
assert.equal(roleSandbox.filterData(roleData, 'owner'), roleData, 'Owner receives the full authorized dataset');



// 8–12 digit credential storage and persistent login throttling are exercised
// with isolated Apps Script service doubles; no live credentials are accessed.
const pinStore = new Map();
const pinProperties = {
  getProperty(key) { return pinStore.has(key) ? pinStore.get(key) : null; },
  setProperty(key, value) { pinStore.set(key, String(value)); },
  deleteProperty(key) { pinStore.delete(key); },
  setProperties(values) { Object.keys(values).forEach(key => pinStore.set(key, String(values[key]))); }
};
let pinUuid = 0;
const pinSetupSandbox = {
  PropertiesService: { getScriptProperties: () => pinProperties },
  Utilities: { getUuid: () => 'test-uuid-' + (++pinUuid) },
  cskHashPin_: (pin, salt) => 'HASH:' + salt + ':' + String(pin).length + ':opaque'
};
vm.runInNewContext(
  extractBackendFunction('cskStorePinCredentials_') +
  '\nthis.storePinCredentials = cskStorePinCredentials_;',
  pinSetupSandbox
);
pinSetupSandbox.storePinCredentials('13572468', '86429753', false);
assert.equal(pinProperties.getProperty('CSK_OWNER_PIN_LENGTH'), '8');
assert.equal(pinProperties.getProperty('CSK_TEAM_PIN_LENGTH'), '8');
assert.match(pinProperties.getProperty('CSK_OWNER_PIN_HASH'), /^HASH:/);
assert.doesNotMatch(pinProperties.getProperty('CSK_OWNER_PIN_HASH'), /13572468/, 'PIN is not stored as plaintext');
assert.throws(() => pinSetupSandbox.storePinCredentials('123', '12345678', true), /8–12 digit/);
assert.throws(() => pinSetupSandbox.storePinCredentials('1234567890123', '12345678', true), /8–12 digit/);
assert.throws(() => pinSetupSandbox.storePinCredentials('13572468', '13572468', true), /harus berbeda/);
assert.throws(() => pinSetupSandbox.storePinCredentials('24681357', '97531975', false), /PIN sudah pernah disetel/);

const loginStateStore = new Map();
const loginStateProperties = {
  getProperty(key) { return loginStateStore.has(key) ? loginStateStore.get(key) : null; },
  setProperty(key, value) { loginStateStore.set(key, String(value)); },
  deleteProperty(key) { loginStateStore.delete(key); }
};
let authClock = 1700000000000;
const scriptLock = { waitLock() {}, releaseLock() {} };
const throttleSandbox = {
  CSK_LOGIN_MAX_FAILURES_: 5,
  CSK_LOGIN_LOCK_SECONDS_: 900,
  PropertiesService: { getScriptProperties: () => loginStateProperties },
  LockService: { getScriptLock: () => scriptLock },
  Utilities: { DigestAlgorithm: { SHA_256: 'SHA_256' }, Charset: { UTF_8: 'UTF_8' }, computeDigest: () => [1, 2, 3, 4] },
  Date: { now: () => authClock }
};
vm.runInNewContext(
  extractBackendFunction('cskHex_') + '\n' +
  extractBackendFunction('cskLoginStateKey_') + '\n' +
  extractBackendFunction('cskReadLoginState_') + '\n' +
  extractBackendFunction('cskCheckLoginLock_') + '\n' +
  extractBackendFunction('cskRecordLoginFailure_') + '\n' +
  extractBackendFunction('cskClearLoginFailures_') +
  '\nthis.checkLoginLock = cskCheckLoginLock_;' +
  '\nthis.recordLoginFailure = cskRecordLoginFailure_;' +
  '\nthis.clearLoginFailures = cskClearLoginFailures_;',
  throttleSandbox
);
for (let attempt = 1; attempt <= 4; attempt++) {
  assert.equal(throttleSandbox.recordLoginFailure('owner@example.com'), false, 'attempt ' + attempt + ' is below lock threshold');
}
assert.equal(throttleSandbox.recordLoginFailure('owner@example.com'), true, 'fifth failure activates the lock');
assert.throws(() => throttleSandbox.checkLoginLock('owner@example.com'), /LOGIN_LOCKED_15_MIN/);
authClock += 900001;
assert.doesNotThrow(() => throttleSandbox.checkLoginLock('owner@example.com'), 'lock expires after 15 minutes');
assert.equal(throttleSandbox.recordLoginFailure('owner@example.com'), false, 'failure counter resets after the lock window');
throttleSandbox.clearLoginFailures('owner@example.com');
assert.equal(loginStateStore.size, 0, 'successful login clears persistent failure state');

console.log('CSK PIN authentication, server-side RBAC, safe migration, and outbound-email safety checks passed.');