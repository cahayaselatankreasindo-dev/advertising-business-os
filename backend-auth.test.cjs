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
  assert.match(source, /mergeFinanceSafely_\(ss, payload\.finance, true\)/, path + ': generic sync uses protected Finance merging under the shared sync lock');
  assert.match(source, /function assertCommercialRecordDeletionAllowed_\(/, path + ': payment-linked records cannot be deleted generically');
  assert.match(source, /assertCommercialRecordDeletionAllowed_\(ss, sheetName, delId\)/, path + ': delete endpoint enforces payment-ledger integrity');
  assert.ok(source.includes('LockService.getScriptLock()'), path + ': payment writes use a script lock');
  assert.match(source, /if \(action === "delete" && role !== "owner"\) throw new Error\("FORBIDDEN_DELETE"\)/, path + ': Team cannot delete shared records through the API');
  assert.match(source, /function cskFilterDataForRole_\(/, path + ': GET data is filtered by role');
  assert.match(source, /projectActualCosts: identity\.role === \"owner\" \? readSheetData\(ss, \"Project_Actual_Costs\"\) : \[\]/, path + ': actual project costs are Owner-only on GET');
  assert.match(source, /if \(!identity \|\| identity\.role !== \"owner\"\) throw new Error\(\"FORBIDDEN_PROJECT_ACTUAL_COSTS\"\)/, path + ': actual project cost writes require Owner role');
  assert.match(source, /var teamCollections = \[\"leads\",\"clients\",\"projects\"\]/, path + ': Team sync is limited to operational CRM collections');
  assert.doesNotMatch(source.match(/function cskFilterDataForRole_\([\s\S]*?\n\}/)[0], /projectActualCosts/, path + ': Team GET excludes project actual costs');
  assert.match(source, /CacheService\.getScriptCache\(\)/, path + ': sessions and login throttling use server cache');
  assert.match(source, /CSK_LOGIN_MAX_FAILURES_\s*=\s*5/, path + ': failed logins are rate-limited');
  assert.match(source, /CSK_SESSION_TTL_SECONDS_\s*=\s*1800/, path + ': sessions have a bounded lifetime');
  assert.match(source, /CSK_PIN_HASH_ROUNDS_\s*=\s*3000/, path + ': PIN hash uses repeated SHA-256');
  assert.match(source, /setProperties\([\s\S]*?,\s*false\)/, path + ': PIN setup preserves unrelated Script Properties');
  assert.doesNotMatch(source, /setProperties\([\s\S]*?,\s*true\)/, path + ': PIN setup never clears all Script Properties');
  assert.doesNotMatch(source, /function getApiToken|function isAuthorized|API_TOKEN/, path + ': shared API token is not used');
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
const onOpenSource = canonicalBackend.match(/function onOpen\(e\)[\s\S]*?\n\}/);
assert.ok(onOpenSource, 'backend: spreadsheet onOpen menu handler exists');
assert.match(onOpenSource[0], /createMenu\("CSK Security"\)[\s\S]*?addItem\("Setup PIN Owner & Tim",\s*"setupCSKPinCredentialsFromPrompt"\)[\s\S]*?addItem\("Rotasi PIN Owner & Tim",\s*"rotateCSKPinCredentialsFromPrompt"\)/, 'backend: CSK Security contains only PIN setup and rotation');
assert.doesNotMatch(onOpenSource[0].match(/createMenu\("CSK Security"\)[\s\S]*?\.addToUi\(\)/)[0], /Import Lead Website/, 'backend: website import is not placed in CSK Security');
assert.match(onOpenSource[0], /createMenu\("CSK CRM"\)[\s\S]*?addItem\("Import Lead Website",\s*"importWebsiteLeadsToCRM"\)/, 'backend: separate CSK CRM menu exposes website import');

assert.match(canonicalBackend, /function importWebsiteLeadsToCRM\(\)/, 'website import: Owner import function exists');
assert.match(canonicalBackend, /CSK_WEBSITE_INTAKE_SPREADSHEET_ID/, 'website import: source spreadsheet ID is saved once');
assert.match(canonicalBackend, /function cskRequireWebsiteOwner_\(\)/, 'website import: Owner-only execution guard exists');
assert.match(canonicalBackend, /\.addItem\("Import Lead Website",\s*"importWebsiteLeadsToCRM"\)/, 'website import: Google Sheets menu exposes the import action');
const websiteImporter = canonicalBackend.match(/function importWebsiteLeadsToCRM\(\)[\s\S]*?\n\}/);
assert.ok(websiteImporter, 'website import: importer implementation exists');
assert.doesNotMatch(websiteImporter[0], /deleteRow|clearContent|overwriteSheet|autoTriggerPillars/, 'website import: does not delete or alter other CRM data');
assert.match(websiteImporter[0], /existingIds\[id\] \|\| seenIds\[id\]/, 'website import: source IDs are deduplicated');
assert.match(websiteImporter[0], /mergeSheet\(crmSpreadsheet,\s*"Leads",\s*newLeads\)/, 'website import: writes only to Leads');
assert.match(canonicalBackend, /function cskWebsiteFindColumn_\(/, 'website import: header-based mapping helper exists');
assert.match(canonicalBackend, /cskWebsiteExtractLine_\(message,\s*"Email"\)/, 'website import: email can be recovered from form message');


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
    Leads: {}, Clients: {}, Projects: {}, Invoices: {}, Suppliers: {}, Project_Actual_Costs: {},
    Commercial_Quotations: {}, Finance: {}, Invoice_Payments: {}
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
  action: 'sync_all', quotations: [], invoices: []
}), true, 'Owner may sync commercial quotations and invoices');
assert.equal(roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'sync_all', sessionId: 'session_test_1234567890123456789012345678901234567890', suppliers: []
}), true, 'Owner may sync supplier master records with session metadata');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'sync_all', leads: [{ id: 'L-VALID' }, null], clients: []
}), /INVALID_RECORD:leads:1/, 'malformed records are rejected during preflight before any collection merge');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'sync_all', leads: ['not-a-record']
}), /INVALID_RECORD:leads:0/, 'primitive collection entries are rejected during preflight');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'sync_all', suppliers: [[{ id: 'SUP-NESTED' }]]
}), /INVALID_RECORD:suppliers:0/, 'nested arrays cannot masquerade as supplier records');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'sync_all', leads: [], supplierz: []
}), /UNKNOWN_COLLECTION:supplierz/, 'Owner typo in collection name is rejected instead of silently succeeding');
assert.throws(() => roleSandbox.authorizePayload({ role: 'team' }, {
  action: 'sync_all', suppliers: []
}), /FORBIDDEN_COLLECTION:suppliers/, 'Team cannot write supplier master records');
assert.equal(roleSandbox.authorizePayload({ role: 'team' }, {
  action: 'sync_all', leads: [], clients: [], projects: []
}), true, 'Team retains operational CRM sync access');
assert.equal(roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'sync_all', projectActualCosts: []
}), true, 'Owner may write Project Actual Costs');
assert.throws(() => roleSandbox.authorizePayload({ role: 'team' }, {
  action: 'sync_all', projectActualCosts: []
}), /FORBIDDEN_COLLECTION:projectActualCosts/, 'Team cannot sync actual project costs');
assert.throws(() => roleSandbox.authorizePayload({ role: 'team' }, {
  action: 'sync_all', suppliers: []
}), /FORBIDDEN_COLLECTION:suppliers/, 'Team cannot write supplier master records');
assert.throws(() => roleSandbox.authorizePayload({ role: 'team' }, {
  action: 'sync_all', invoices: []
}), /FORBIDDEN_COLLECTION:invoices/, 'Team cannot write invoices through generic sync');
assert.throws(() => roleSandbox.authorizePayload({ role: 'team' }, {
  action: 'sync_all', quotations: []
}), /FORBIDDEN_COLLECTION:quotations/, 'Team cannot write quotations through generic sync');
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
  action: 'insert', sheet: 'Invoices', data: { id: 'INV-DIRECT' }
}), /COMMERCIAL_DOCUMENT_REQUIRES_SYNC/, 'Owner must use guarded sync for invoice creation');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'insert', sheet: 'Commercial_Quotations', data: { id: 'QUO-DIRECT' }
}), /COMMERCIAL_DOCUMENT_REQUIRES_SYNC/, 'Owner must use guarded sync for quotation creation');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'insert', sheet: 'Finance', data: { id: 'FIN-PAY-FORGED' }
}), /PAYMENT_FINANCE_SERVER_ONLY/, 'payment Finance rows cannot be forged through generic insert');
assert.equal(roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'insert', sheet: 'Finance', data: { id: 'FIN-EXP-001' }
}), true, 'Owner may still add ordinary Finance records');
assert.throws(() => roleSandbox.authorizePayload({ role: 'owner' }, {
  action: 'sync_all', invoicePayments: []
}), /PAYMENT_LEDGER_SERVER_ONLY/, 'payment ledger cannot be overwritten by generic sync');
const roleData = {
  leads: [1], clients: [2], projects: [3], projectActualCosts: [8],
  suppliers: [9], quotations: [4], invoices: [5], invoicePayments: [6], finance: [7]
};
const teamData = roleSandbox.filterData(roleData, 'team');
assert.deepEqual(Object.keys(teamData).sort(), ['clients', 'lastSynced', 'leads', 'projects']);
assert.equal(teamData.projectActualCosts, undefined, 'Team cannot read actual project costs');
assert.equal(teamData.suppliers, undefined, 'Team does not receive Supplier Master data');
assert.equal(teamData.invoices, undefined, 'Team does not receive commercial invoices');
assert.equal(teamData.quotations, undefined, 'Team does not receive commercial quotations');
assert.equal(teamData.invoicePayments, undefined, 'Team does not receive payment ledger');
assert.equal(roleSandbox.filterData(roleData, 'owner'), roleData, 'Owner receives the full authorized dataset');

console.log('CSK PIN authentication, server-side RBAC, safe migration, and outbound-email safety checks passed.');

const rootBackendForRoleTests = fs.readFileSync('google_apps_script.js', 'utf8');
const rootRoleSandbox = { FIELD_MAP: roleSandbox.FIELD_MAP };
const rootAuthorize = rootBackendForRoleTests.match(/function cskAssertPayloadAllowed_\([\s\S]*?\n\}/);
const rootFilter = rootBackendForRoleTests.match(/function cskFilterDataForRole_\([\s\S]*?\n\}/);
assert.ok(rootAuthorize && rootFilter, 'root deployment copy exposes both role guards');
vm.runInNewContext(rootAuthorize[0] + '\nthis.authorizePayload = cskAssertPayloadAllowed_;', rootRoleSandbox);
vm.runInNewContext(rootFilter[0] + '\nthis.filterData = cskFilterDataForRole_;', rootRoleSandbox);
assert.equal(rootRoleSandbox.authorizePayload({ role: 'owner' }, { action: 'sync_all', projectActualCosts: [] }), true);
assert.throws(() => rootRoleSandbox.authorizePayload({ role: 'team' }, { action: 'sync_all', projectActualCosts: [] }), /FORBIDDEN_COLLECTION:projectActualCosts/);
const rootTeamData = rootRoleSandbox.filterData({ leads: [1], clients: [2], projects: [3], projectActualCosts: [8] }, 'team');
assert.deepEqual(Object.keys(rootTeamData).sort(), ['clients', 'lastSynced', 'leads', 'projects']);
assert.equal(rootTeamData.projectActualCosts, undefined);


const actualCostRows = [{
  id: 'AC-EXISTING', projectId: 'P-1', date: '2026-12-13', category: 'Material',
  source: 'internal', description: 'Acrylic', vendor: '', qty: 1, unitPrice: 10,
  amount: 10, paymentStatus: 'unpaid', reference: '', notes: '',
  createdAt: '2026-12-12T00:00:00.000Z', updatedAt: '2026-12-12T00:00:00.000Z'
}];
const actualCostState = { rows: actualCostRows, written: null };
const actualCostSandbox = {
  LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
  readSheetData: (_ss, sheet) => sheet === 'Projects' ? [{ id: 'P-1' }] : actualCostState.rows,
  mergeSheet: (_ss, _sheet, rows) => { actualCostState.written = rows; rows.forEach(row => { const index = actualCostState.rows.findIndex(existing => String(existing.id) === String(row.id)); if (index >= 0) actualCostState.rows[index] = row; else actualCostState.rows.push(row); }); return rows; }
};
vm.runInNewContext(
  extractBackendFunction('mergeProjectActualCostsSafely_') +
  '\nthis.mergeActualCosts = mergeProjectActualCostsSafely_;',
  actualCostSandbox
);
const existingCost = actualCostState.rows[0];
assert.throws(() => actualCostSandbox.mergeActualCosts({}, [{
  ...existingCost, description: 'Tampered by Team'
}], { role: 'team' }), /FORBIDDEN_PROJECT_ACTUAL_COSTS/, 'Team cannot write any actual-cost record');
const newOwnerCost = actualCostSandbox.mergeActualCosts({}, [{
  id: 'AC-OWNER-NEW', projectId: 'P-1', date: '2026-12-13', category: 'Material',
  source: 'internal', description: 'Owner entry', vendor: '', qty: 2, unitPrice: 15,
  amount: 30, paymentStatus: 'unpaid', reference: '', notes: '',
  createdAt: '1999-01-01T00:00:00.000Z'
}], { role: 'owner' });
assert.equal(newOwnerCost[0].createdAt === '1999-01-01T00:00:00.000Z', false, 'new createdAt is server-managed');
const beforeCreatedAt = actualCostState.rows[0].createdAt;
const updatedOwnerCost = actualCostSandbox.mergeActualCosts({}, [{
  ...existingCost, description: 'Owner update', createdAt: '1999-01-01T00:00:00.000Z'
}], { role: 'owner' });
assert.equal(updatedOwnerCost[0].createdAt, beforeCreatedAt, 'existing createdAt is immutable');
for (const projectId of ['constructor', 'toString', '__proto__']) {
  assert.throws(() => actualCostSandbox.mergeActualCosts({}, [{
    id: 'AC-RESERVED-' + projectId, projectId, date: '2026-12-13', category: 'Material',
    source: 'internal', description: 'Reserved key', vendor: '', qty: 1, unitPrice: 1,
    amount: 1, paymentStatus: 'unpaid', reference: '', notes: ''
  }], { role: 'owner' }), /PROJECT_NOT_FOUND/, 'prototype-bearing project IDs are rejected: ' + projectId);
}
console.log('Project Actual Costs Owner-only, server timestamps, and safe project ID checks passed.');


// Session-authenticated compare-and-set sync contract.
const casBackendSource = fs.readFileSync('apps-script/Code.gs', 'utf8');
function extractCasFunction(name) {
  const match = casBackendSource.match(new RegExp('function ' + name + '\\([\\s\\S]*?\\n\\}'));
  assert.ok(match, 'CAS helper exists: ' + name);
  return match[0];
}
for (const sourcePath of ['apps-script/Code.gs', 'google_apps_script.js']) {
  const code = fs.readFileSync(sourcePath, 'utf8');
  assert.match(code, /case "sync_compare_and_set"/, sourcePath + ': CAS write action is registered');
  assert.match(code, /action === "sync_status"/, sourcePath + ': CAS status is readable through authenticated GET');
  assert.match(code, /revisions: cskBuildSyncRevisions_/, sourcePath + ': GET returns per-collection revisions');
  assert.match(code, /function cskCompareAndSetSync_\(/, sourcePath + ': CAS implementation exists');
  assert.match(code, /SYNC_READBACK_MISMATCH/, sourcePath + ': CAS verifies read-back values before success');
}
const casState = { rows: [{ id: 'L-1', status: 'contacted', name: 'Lead One' }], writes: 0 };
const casCache = new Map();
const casLocks = { acquired: 0, released: 0 };
const casSandbox = {
  FIELD_MAP: {},
  CSK_SYNC_COLLECTION_SHEETS_: {
    leads: 'Leads', clients: 'Clients', projects: 'Projects',
    finance: 'Finance', memory: 'Memory', marketingSpend: 'Marketing_Spend',
    materials: 'Materials', suppliers: 'Suppliers', projectActualCosts: 'Project_Actual_Costs',
    costSheets: 'Cost_Sheets', services: 'Services', purchaseOrders: 'Purchase_Orders',
    quotationSnapshots: 'Quotations', quotations: 'Commercial_Quotations', invoices: 'Invoices'
  },
  Utilities: {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF_8' },
    computeDigest: (_algorithm, value) => Array.from(require('node:crypto').createHash('sha256').update(String(value), 'utf8').digest()).map(byte => byte > 127 ? byte - 256 : byte)
  },
  CacheService: { getScriptCache: () => ({
    get: key => casCache.has(key) ? casCache.get(key) : null,
    put: (key, value) => casCache.set(key, value),
    remove: key => casCache.delete(key)
  }) },
  LockService: { getScriptLock: () => ({
    waitLock: () => { casLocks.acquired++; },
    releaseLock: () => { casLocks.released++; }
  }) },
  cskSessionKey_: sessionId => 'CSK_SESSION_TEST_' + String(sessionId),
  readSheetData: (_ss, sheet) => sheet === 'Leads' ? casState.rows.map(row => ({ ...row })) : [],
  mergeSheet: (_ss, sheet, records) => {
    assert.equal(sheet, 'Leads');
    casState.writes++;
    records.forEach(record => {
      const index = casState.rows.findIndex(row => String(row.id) === String(record.id));
      if (index >= 0) casState.rows[index] = { ...casState.rows[index], ...record };
      else casState.rows.push({ ...record });
    });
    return { total: records.length, writes: 1 };
  },
  cskAssertTeamLeadTransitions_: () => true,
  autoTriggerPillars: () => true,
  assertCommercialRecordDeletionAllowed_: () => true,
  findRowById: (_ss, _sheet, id) => {
    const index = casState.rows.findIndex(row => String(row.id) === String(id));
    return index < 0 ? -1 : index + 2;
  }
};
const casFunctions = [
  'cskSyncCollectionKeysForRole_', 'cskCanonicalSyncValue_', 'cskSyncRevision_',
  'cskBuildSyncRevisions_', 'cskSyncSheetForCollection_', 'cskReadSyncCollection_',
  'cskValidateSyncRecords_', 'cskValidateSyncDeleteIds_', 'cskDeleteSyncRecords_', 'cskVerifySyncDeletes_', 'cskNormalizeSyncValue_', 'cskVerifySyncReadback_',
  'cskMergeSyncCollection_', 'cskSyncCasResultKey_', 'cskGetSyncCasStatus_',
  'cskCompareAndSetSync_', 'cskReadCachedSyncCasResult_', 'cskHex_', 'cskSessionKey_', 'cskAssertPayloadAllowed_'
];
vm.runInNewContext(casFunctions.map(extractCasFunction).join('\n'), casSandbox);
const casSession = 'S'.repeat(40);
const casSpreadsheet = { getSheetByName: () => ({ deleteRow: rowNumber => { casState.rows.splice(rowNumber - 2, 1); } }) };
const originalRevision = casSandbox.cskSyncRevision_(casState.rows);
const operation = 'op-1234567890abcdef';
const request = {
  sessionId: casSession, operationId: operation, collection: 'leads',
  expectedRevision: originalRevision,
  records: [{ id: 'L-1', status: 'qualified', name: 'Lead One' }, { id: 'L-2', status: 'new', name: 'Lead Two' }]
};
const casAuth = { role: 'team' };
const casAuthRequest = { action: 'sync_compare_and_set', ...request };
assert.equal(casSandbox.cskAssertPayloadAllowed_(casAuth, casAuthRequest), true, 'Team may CAS operational CRM collections');
assert.throws(() => casSandbox.cskAssertPayloadAllowed_(casAuth, { ...casAuthRequest, collection: 'materials' }), /FORBIDDEN_COLLECTION:materials/, 'Team cannot CAS Owner-only materials');
assert.throws(() => casSandbox.cskAssertPayloadAllowed_(casAuth, { ...casAuthRequest, deleteIds: ['L-1'] }), /FORBIDDEN_DELETE/, 'Team cannot delete through CAS');
assert.throws(() => casSandbox.cskAssertPayloadAllowed_({ role: 'owner' }, { ...casAuthRequest, collection: 'invoicePayments' }), /PAYMENT_LEDGER_SERVER_ONLY/, 'payment ledger remains server-owned');
assert.throws(() => casSandbox.cskAssertPayloadAllowed_({ role: 'owner' }, { ...casAuthRequest, collection: 'legacyCostings' }), /LEGACY_COST_DATA_READ_ONLY/, 'legacy Costings remains read-only');
assert.throws(() => casSandbox.cskAssertPayloadAllowed_({ role: 'owner' }, { ...casAuthRequest, collection: 'projectCosts' }), /LEGACY_COST_DATA_READ_ONLY/, 'legacy Project_Costs remains read-only');
assert.throws(() => casSandbox.cskAssertPayloadAllowed_(casAuth, { ...casAuthRequest, expectedRevision: 'bad' }), /INVALID_EXPECTED_REVISION/, 'CAS requires a valid revision token');
assert.throws(() => casSandbox.cskValidateSyncRecords_([{ id: 'DUP' }, { id: 'DUP' }], 'leads'), /DUPLICATE_SYNC_RECORD_ID/, 'CAS rejects duplicate IDs before writing');
assert.throws(() => casSandbox.cskValidateSyncRecords_([{ name: 'Missing ID' }], 'leads'), /SYNC_RECORD_ID_REQUIRED/, 'CAS rejects records without IDs');

const teamRevisions = casSandbox.cskBuildSyncRevisions_({
  leads: [], clients: [], projects: [], suppliers: [], invoicePayments: [], legacyCostings: [], projectCosts: []
}, 'team');
assert.deepEqual(Object.keys(teamRevisions).sort(), ['clients', 'leads', 'projects'], 'Team receives revisions only for its writable CRM collections');
const ownerRevisions = casSandbox.cskBuildSyncRevisions_({
  leads: [], clients: [], projects: [], materials: [], suppliers: [], projectActualCosts: [],
  invoicePayments: [], legacyCostings: [], projectCosts: []
}, 'owner');
assert.ok(ownerRevisions.materials && ownerRevisions.suppliers && ownerRevisions.projectActualCosts, 'Owner receives revisions for allowed ERP collections');
assert.equal(ownerRevisions.invoicePayments, undefined, 'Invoice_Payments has no client revision');
assert.equal(ownerRevisions.legacyCostings, undefined, 'legacy Costings has no client revision');
assert.equal(ownerRevisions.projectCosts, undefined, 'legacy Project_Costs has no client revision');

const casSuccess = casSandbox.cskCompareAndSetSync_({}, casAuth, request);
assert.equal(casSuccess.status, 'success', 'matching revision commits the CAS write');
assert.equal(casState.writes, 1, 'CAS performs one merge');
assert.equal(casState.rows.find(row => row.id === 'L-1').status, 'qualified');
assert.equal(casState.rows.find(row => row.id === 'L-2').name, 'Lead Two');
assert.equal(casSuccess.revision, casSandbox.cskSyncRevision_(casState.rows), 'CAS returns the read-back revision');
const casDuplicate = casSandbox.cskCompareAndSetSync_({}, casAuth, request);
assert.equal(casDuplicate.status, 'success', 'retry with the same operation ID is idempotent');
assert.equal(casState.writes, 1, 'idempotent retry does not write twice');
assert.throws(() => casSandbox.cskCompareAndSetSync_({}, casAuth, {
  ...request, records: [{ id: 'L-1', status: 'changed-by-reused-key', name: 'Lead One' }]
}), /SYNC_OPERATION_ID_REUSED/, 'an operation ID cannot be reused with a different payload');
assert.equal(casState.writes, 1, 'reused operation ID with changed payload does not write');
assert.equal(casSandbox.cskGetSyncCasStatus_(casSession, operation).status, 'success', 'authenticated status lookup returns the stored result');
const staleRequest = { ...request, operationId: 'op-abcdef1234567890' };
const casConflict = casSandbox.cskCompareAndSetSync_({}, casAuth, staleRequest);
assert.equal(casConflict.status, 'conflict', 'stale revision returns a conflict');
assert.equal(casState.writes, 1, 'conflict leaves cloud records unchanged');
const deleteRevision = casSandbox.cskSyncRevision_(casState.rows);
const deleteResult = casSandbox.cskCompareAndSetSync_(casSpreadsheet, { role: 'owner' }, {
  sessionId: casSession, operationId: 'op-delete-1234567890', collection: 'leads',
  expectedRevision: deleteRevision, records: [], deleteIds: ['L-2']
});
assert.equal(deleteResult.status, 'success', 'Owner CAS can delete an explicitly queued record');
assert.equal(deleteResult.deleteSummary.deleted, 1, 'CAS reports the verified deletion count');
assert.equal(casState.rows.some(row => row.id === 'L-2'), false, 'deleted record is absent after read-back');
assert.equal(casLocks.acquired, casLocks.released, 'CAS releases its script lock after success, conflict and delete');
console.log('CSK session-authenticated CAS, idempotency, delete recovery, role boundaries, and read-back tests passed.');
