'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class FakeStorage {
  constructor() { this.items = new Map(); }
  getItem(key) { return this.items.has(String(key)) ? this.items.get(String(key)) : null; }
  setItem(key, value) { this.items.set(String(key), String(value)); }
  removeItem(key) { this.items.delete(String(key)); }
}

const index = fs.readFileSync(path.join(__dirname, 'Index.html'), 'utf8');
const start = index.indexOf('    function cskPrivateStoragePrefix() {');
const end = index.indexOf('    function scheduleCloudSync()', start);
assert.ok(start >= 0 && end > start, 'storage helpers must remain present in Index.html');
const helperSource = index.slice(start, end);

const storage = new FakeStorage();
storage.setItem('csk_business_os_db', JSON.stringify({ role: 'owner', leads: [{ id: 'QA-LAB-OWNER' }] }));
storage.setItem('csk_business_os_safe_sync_v1', JSON.stringify({ queue: { owner: true } }));
storage.setItem('csk_business_os_conflict_recovery_v1', JSON.stringify([{ area: 'leads', id: 'QA-LAB-1' }]));
storage.setItem('csk_hpp_local_quotes_v1', JSON.stringify([{ id: 'QA-HPP-OWNER' }]));
storage.setItem('csk_hpp_local_draft_v1', JSON.stringify({ id: 'QA-HPP-DRAFT' }));
storage.setItem('csk_email_marketing_local_v1', JSON.stringify({ ledger: { 'qa@example.test': 'consented' } }));
storage.setItem('csk_ops_local_v1', JSON.stringify({ schemaVersion: 1, suppliers: [{ id: 'QA-OPS-OWNER' }] }));
storage.setItem('csk_photo_lab_uploader_url_v1', 'https://script.google.com/macros/s/OWNER-LAB/exec');

const context = {
  window: { CSK_PRIVATE_APPS_SCRIPT: true },
  serverRole: 'owner',
  serverEmail: 'owner@example.test',
  DB_KEY: 'csk_business_os_db',
  localStorage: storage,
  encodeURIComponent
};
vm.createContext(context);
vm.runInContext(helperSource + '\nthis.helpers = { cskPrivateStoragePrefix, getDbStorageKey, cskScopedStorage, migrateLegacyPrivateStorage };', context);

context.helpers.migrateLegacyPrivateStorage();
const ownerStore = context.helpers.cskScopedStorage(storage);
assert.ok(ownerStore.getItem('csk_business_os_db').includes('QA-LAB-OWNER'));
assert.ok(ownerStore.getItem('csk_business_os_safe_sync_v1').includes('owner'));
assert.ok(ownerStore.getItem('csk_business_os_conflict_recovery_v1').includes('QA-LAB-1'));
assert.ok(ownerStore.getItem('csk_hpp_local_quotes_v1').includes('QA-HPP-OWNER'));
assert.ok(ownerStore.getItem('csk_hpp_local_draft_v1').includes('QA-HPP-DRAFT'));
assert.ok(ownerStore.getItem('csk_email_marketing_local_v1').includes('qa@example.test'));
assert.ok(ownerStore.getItem('csk_ops_local_v1').includes('QA-OPS-OWNER'));
assert.ok(ownerStore.getItem('csk_photo_lab_uploader_url_v1').includes('OWNER-LAB'));
assert.equal(storage.getItem('csk_business_os_db'), null, 'legacy global DB key must not remain active');

context.serverRole = 'team';
context.serverEmail = 'team@example.test';
context.helpers.migrateLegacyPrivateStorage();
const teamStore = context.helpers.cskScopedStorage(storage);
assert.equal(teamStore.getItem('csk_business_os_db'), null, 'Team must not inherit Owner local data');
assert.equal(teamStore.getItem('csk_hpp_local_quotes_v1'), null, 'Team must not inherit Owner HPP history');
assert.equal(teamStore.getItem('csk_email_marketing_local_v1'), null, 'Team must not inherit Owner campaign ledger');
assert.equal(teamStore.getItem('csk_ops_local_v1'), null, 'Team must not inherit Owner Operations data');
assert.equal(teamStore.getItem('csk_photo_lab_uploader_url_v1'), null, 'Team must not inherit Owner uploader settings');
teamStore.setItem('csk_business_os_db', JSON.stringify({ role: 'team', leads: [{ id: 'QA-LAB-TEAM' }] }));
assert.ok(teamStore.getItem('csk_business_os_db').includes('QA-LAB-TEAM'));
assert.ok(ownerStore.getItem('csk_business_os_db').includes('QA-LAB-OWNER'));

context.serverEmail = 'another-team@example.test';
const otherTeamStore = context.helpers.cskScopedStorage(storage);
assert.equal(otherTeamStore.getItem('csk_business_os_db'), null, 'different Team accounts must have separate local data');

context.serverRole = 'owner';
context.serverEmail = 'owner3@example.test';
storage.setItem('csk_business_os_db', JSON.stringify({ leads: [{ id: 'QA-LAB-NO-ROLE' }] }));
context.helpers.migrateLegacyPrivateStorage();
const owner3Store = context.helpers.cskScopedStorage(storage);
assert.equal(owner3Store.getItem('csk_business_os_db'), null, 'legacy data without an explicit Owner role must not load automatically');
assert.ok(owner3Store.getItem('legacy_quarantine_csk_business_os_db').includes('QA-LAB-NO-ROLE'));

context.serverRole = 'owner';
context.serverEmail = 'owner4@example.test';
storage.setItem('csk_business_os_safe_sync_v1', JSON.stringify({ queue: { unknownRole: true } }));
context.helpers.migrateLegacyPrivateStorage();
const owner4Store = context.helpers.cskScopedStorage(storage);
assert.equal(owner4Store.getItem('csk_business_os_safe_sync_v1'), null, 'sync state without a role-identifiable DB must be quarantined');
assert.ok(owner4Store.getItem('legacy_quarantine_csk_business_os_safe_sync_v1'));

context.serverRole = 'owner';
context.serverEmail = 'owner2@example.test';
storage.setItem('csk_business_os_db', JSON.stringify({ role: 'team', leads: [{ id: 'QA-LAB-AMBIGUOUS' }] }));
context.helpers.migrateLegacyPrivateStorage();
const owner2Store = context.helpers.cskScopedStorage(storage);
assert.equal(owner2Store.getItem('csk_business_os_db'), null, 'ambiguous legacy Team data must not be loaded into Owner workspace');
assert.equal(storage.getItem('csk_business_os_db'), null, 'ambiguous legacy data must not remain under the active global key');
assert.ok(owner2Store.getItem('legacy_quarantine_csk_business_os_db').includes('QA-LAB-AMBIGUOUS'));


const sanitizeStart = index.indexOf('    function sanitizeDbForRole(value) {');
const sanitizeEnd = index.indexOf('    let db = createEmptyDb();', sanitizeStart);
assert.ok(sanitizeStart >= 0 && sanitizeEnd > sanitizeStart, 'role sanitizer must remain present');
const sanitizeSource = index.slice(sanitizeStart, sanitizeEnd);
const sanitizeContext = {
  window: { CSK_PRIVATE_APPS_SCRIPT: true },
  serverRole: 'team',
  createEmptyDb: () => ({ leads: [], finance: [], memory: [], marketingSpend: [], costings: [], projectCosts: [], role: 'team' })
};
vm.createContext(sanitizeContext);
vm.runInContext(sanitizeSource + String.fromCharCode(10) + 'this.sanitize = sanitizeDbForRole;', sanitizeContext);
const teamData = {
  role: 'owner', leads: [{ id: 'QA-LAB-SHARED' }],
  finance: [{ id: 'QA-LAB-PRIVATE-FINANCE' }],
  memory: [{ id: 'QA-LAB-PRIVATE-MEMORY' }],
  marketingSpend: [{ id: 'QA-LAB-PRIVATE-MARKETING' }],
  costings: [{ id: 'QA-LAB-PRIVATE-COSTING' }],
  projectCosts: [{ id: 'QA-LAB-PRIVATE-PROJECT-COST' }]
};
const sanitizedTeam = sanitizeContext.sanitize(teamData);
assert.equal(sanitizedTeam.role, 'team');
assert.equal(sanitizedTeam.leads.length, 1);
for (const key of ['finance', 'memory', 'marketingSpend', 'costings', 'projectCosts']) {
  assert.deepEqual(Array.from(sanitizedTeam[key]), [], 'Team must not retain Owner-only ' + key);
}
sanitizeContext.serverRole = 'owner';
const sanitizedOwner = sanitizeContext.sanitize({ finance: [{ id: 'QA-LAB-OWNER-FINANCE' }], role: 'team' });
assert.equal(sanitizedOwner.role, 'owner');
assert.equal(sanitizedOwner.finance.length, 1, 'Owner data must remain available to Owner');

context.serverEmail = 'owner3@example.test';
storage.setItem('csk_business_os_db', JSON.stringify({ leads: [{ id: 'QA-LAB-UNKNOWN-ROLE' }] }));
storage.setItem('csk_hpp_local_quotes_v1', JSON.stringify([{ id: 'QA-HPP-UNKNOWN-ROLE' }]));
context.helpers.migrateLegacyPrivateStorage();
const owner3Store = context.helpers.cskScopedStorage(storage);
assert.equal(owner3Store.getItem('csk_business_os_db'), null, 'unknown-role legacy DB must not be loaded into Owner');
assert.ok(owner3Store.getItem('legacy_quarantine_csk_business_os_db').includes('QA-LAB-UNKNOWN-ROLE'));
assert.equal(owner3Store.getItem('csk_hpp_local_quotes_v1'), null, 'unknown-role module data must not be loaded into Owner');
assert.ok(owner3Store.getItem('legacy_quarantine_csk_hpp_local_quotes_v1').includes('QA-HPP-UNKNOWN-ROLE'));

console.log('CSK LAB role/email scoped local storage tests passed.');

