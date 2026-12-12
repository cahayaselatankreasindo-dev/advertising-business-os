'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('index.html', 'utf8');
const constants = html.match(/const BUSINESS_OS_BACKUP_AREAS = \[[\s\S]*?const BUSINESS_OS_BACKUP_SERVER_AREAS = \[[\s\S]*?\];/);
assert.ok(constants, 'backup area contracts must be defined');

function extractFunction(name) {
  const match = html.match(new RegExp('function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n    \\}'));
  assert.ok(match, 'index.html must define ' + name);
  return match[0];
}

const sandbox = {
  window: { CSKAuth: { getIdentity: () => ({ email: 'owner@example.test', role: 'owner' }) } }
};
vm.runInNewContext(
  constants[0] +
  extractFunction('createBusinessOsBackup') +
  extractFunction('validateBusinessOsBackup') +
  '\nglobalThis.createBusinessOsBackup = createBusinessOsBackup;' +
  '\nglobalThis.validateBusinessOsBackup = validateBusinessOsBackup;',
  sandbox
);

const paymentId = 'PAY-00000001';
const financeId = 'FIN-PAY-' + paymentId;
const paymentFinance = {
  id: financeId,
  date: '2026-12-01',
  type: 'income',
  category: 'Pembayaran Invoice',
  amount: 100000,
  description: 'Pembayaran invoice INV-1 · DP'
};
const current = {
  leads: [{ id: 'L-1', name: 'Lead' }],
  clients: [],
  projects: [],
  finance: [paymentFinance, { id: 'FIN-1', amount: 25000 }],
  memory: [],
  marketingSpend: [],
  materials: [],
  costSheets: [],
  services: [],
  purchaseOrders: [],
  quotationSnapshots: [],
  quotations: [],
  invoices: [],
  invoicePayments: [{ id: paymentId, financeId }],
  legacyCostings: [{ id: 'LEGACY-1' }],
  projectCosts: [{ id: 'LEGACY-PC-1' }],
  settings: { googleSheetUrl: 'https://script.google.com/macros/s/current/exec', lastSync: 'old' },
  role: 'owner'
};

const backup = sandbox.createBusinessOsBackup(current);
assert.equal(backup.format, 'csk-business-os-backup');
assert.equal(backup.version, 1);
assert.ok(!Object.prototype.hasOwnProperty.call(backup.data, 'settings'));
assert.ok(!Object.prototype.hasOwnProperty.call(backup.data, 'role'));
assert.ok(!Object.prototype.hasOwnProperty.call(backup.data, 'invoicePayments'));
assert.ok(!Object.prototype.hasOwnProperty.call(backup.data, 'legacyCostings'));
assert.ok(!Object.prototype.hasOwnProperty.call(backup.data, 'projectCosts'));
assert.ok(backup.serverManagedAreas.includes('invoicePayments'));

backup.data.settings = { googleSheetUrl: 'https://script.google.com/macros/s/attacker/exec' };
backup.data.role = 'team';
backup.data.invoicePayments = [{ id: 'PAY-ATTACK' }];
backup.data.legacyCostings = [{ id: 'LEGACY-ATTACK' }];
backup.data.projectCosts = [{ id: 'PC-ATTACK' }];

const restored = sandbox.validateBusinessOsBackup(backup, current);
assert.equal(restored.settings.googleSheetUrl, current.settings.googleSheetUrl,
  'backup must not replace the authenticated backend URL');
assert.equal(restored.role, 'owner', 'backup must not replace the authenticated role');
assert.equal(restored.invoicePayments[0].id, paymentId,
  'invoice payment ledger must remain server-managed');
assert.equal(restored.legacyCostings[0].id, 'LEGACY-1');
assert.equal(restored.projectCosts[0].id, 'LEGACY-PC-1');
assert.equal(restored.finance.find(row => row.id === financeId).amount, 100000);

const backupWithoutPaymentJournal = sandbox.createBusinessOsBackup(current);
backupWithoutPaymentJournal.data.finance = [{ id: 'FIN-2', amount: 50000 }];
const mergedLedger = sandbox.validateBusinessOsBackup(backupWithoutPaymentJournal, current);
assert.ok(mergedLedger.finance.some(row => row.id === financeId),
  'current server payment journals must not disappear during backup restore');

const rawLegacy = {
  leads: [{ id: 'OLD-1' }],
  clients: [],
  projects: [],
  finance: [],
  memory: [],
  role: 'team',
  settings: { googleSheetUrl: 'https://script.google.com/macros/s/attacker/exec' }
};
const rawRestored = sandbox.validateBusinessOsBackup(rawLegacy, current);
assert.equal(rawRestored.leads[0].id, 'OLD-1');
assert.equal(rawRestored.settings.googleSheetUrl, current.settings.googleSheetUrl);

assert.throws(() => sandbox.validateBusinessOsBackup([], current), /struktur objek/);
assert.throws(() => sandbox.validateBusinessOsBackup({ format: 'unknown', leads: [], clients: [], projects: [], finance: [], memory: [] }, current), /Format backup/);
assert.throws(() => sandbox.validateBusinessOsBackup({ format: 'csk-business-os-backup', version: 2, data: backup.data }, current), /Versi backup/);
assert.throws(() => sandbox.validateBusinessOsBackup({ leads: [], clients: [], projects: [], memory: [] }, current), /backup Business OS/);
assert.throws(() => sandbox.validateBusinessOsBackup({ ...rawLegacy, materials: 'not-an-array' }, current), /materials/);
assert.throws(() => sandbox.validateBusinessOsBackup({ ...rawLegacy, leads: [{ id: 'DUP' }, { id: 'DUP' }] }, current), /ID duplikat/);
assert.throws(() => sandbox.validateBusinessOsBackup({ ...rawLegacy, leads: [{ name: 'missing id' }] }, current), /ID record/);
assert.throws(() => sandbox.validateBusinessOsBackup({ ...rawLegacy, leads: new Array(100001).fill({ id: 'LARGE' }) }, current), /melewati batas/);
assert.throws(() => sandbox.validateBusinessOsBackup({
  ...rawLegacy,
  finance: [{ id: 'FIN-PAY-UNKNOWN', date: '2026-12-01', type: 'income', category: 'Pembayaran Invoice', amount: 1, description: 'unknown' }]
}, current), /ledger server yang cocok/);
assert.throws(() => sandbox.validateBusinessOsBackup({
  ...rawLegacy,
  finance: [{ ...paymentFinance, amount: 1 }]
}, current), /berbeda dari ledger server/);

assert.ok(html.includes('const backup = createBusinessOsBackup(db);'),
  'export must use the safe backup envelope');
assert.ok(html.includes('const restored = validateBusinessOsBackup(parsed, db);'),
  'import must validate the backup before replacing the database');
assert.ok(html.includes('saveDB(true);') && html.includes('await window.CSKAuth.sync(false)'),
  'restore must sync and verify through the authenticated session');
assert.ok(html.includes('Jangan muat ulang aplikasi; periksa status lalu coba lagi.'),
  'a failed cloud verification must not be presented as a successful restore');

process.stdout.write('Backup import safety: schema, IDs, server-managed ledgers, backend URL and authenticated restore checks passed.\n');
