'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = __dirname;
const code = fs.readFileSync(path.join(root, 'Code.gs'), 'utf8');
const guard = fs.readFileSync(path.join(root, 'LabRequestGuard.gs'), 'utf8');

const OWNER_TOKEN = 'OWNER_LAB_TEST_TOKEN_1234567890';
const TEAM_TOKEN = 'TEAM_LAB_TEST_TOKEN_1234567890';
const properties = new Map([
  ['OWNER_API_TOKEN', OWNER_TOKEN],
  ['TEAM_API_TOKEN', TEAM_TOKEN]
]);

const reads = [];
const merges = [];
const privateAreas = ['Finance', 'Memory', 'Marketing_Spend', 'Costings', 'Project_Costs'];
const publicAreas = ['Leads', 'Clients', 'Projects'];
const data = {
  Leads: [{ id: 'QA-LAB-LEAD-1', name: 'Synthetic lead' }],
  Clients: [{ id: 'QA-LAB-CLIENT-1', name: 'Synthetic client' }],
  Projects: [{ id: 'QA-LAB-PROJECT-1', title: 'Synthetic project' }],
  Finance: [{ id: 'QA-LAB-FINANCE-1', amount: 123456 }],
  Memory: [{ id: 'QA-LAB-MEMORY-1', content: 'Synthetic owner memory' }],
  Marketing_Spend: [{ id: 'QA-LAB-MARKETING-1', spent: 100 }],
  Costings: [{ id: 'QA-LAB-COSTING-1', hpp: 200 }],
  Project_Costs: [{ id: 'QA-LAB-PROJECT-COST-1', amount: 300 }]
};

const spreadsheet = { getId: () => 'TEST_ONLY_SPREADSHEET' };
const context = {
  JSON, String, Number, Boolean, Object, Array, Math, Date, RegExp, Error,
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: key => properties.has(key) ? properties.get(key) : null
    })
  },
  ContentService: {
    MimeType: { JSON: 'application/json' },
    createTextOutput: content => ({
      getContent: () => String(content),
      setMimeType() { return this; }
    })
  },
  LockService: {
    getScriptLock: () => ({ waitLock() {}, releaseLock() {} })
  },
  SpreadsheetApp: { openById: id => { assert.equal(id, '1HLqHoCR2S3JGWzxi4C2VIGAIqhPez3uGgtcF8eEnFrg'); return spreadsheet; } },
  cskLabRequireDummySheet_: () => spreadsheet
};

vm.createContext(context);
vm.runInContext(code, context, { filename: 'Code.gs' });
vm.runInContext(guard, context, { filename: 'LabRequestGuard.gs' });

// Keep the real doPost, role resolver, role allowlist, and LAB request guard.
// Replace only Sheets I/O so this suite cannot read or mutate a real spreadsheet.
context.readSheetData_ = (_ss, sheetName) => {
  reads.push(sheetName);
  return JSON.parse(JSON.stringify(data[sheetName] || []));
};
context.validateExpectedRecords_ = () => ({ ok: true });
context.mergeSheet_ = (_ss, sheetName, rows) => {
  merges.push({ sheetName, rows: JSON.parse(JSON.stringify(rows)) });
  return { inserted: rows.length, updated: 0 };
};
context.autoTriggerPillars_ = () => {
  throw new Error('Synthetic role test must never invoke project automation.');
};

function post(payload) {
  const response = context.doPost({ postData: { contents: JSON.stringify(payload) } });
  return JSON.parse(response.getContent());
}

function readPayload(token, extra = {}) {
  return Object.assign({
    action: 'read',
    token,
    protocolVersion: 2
  }, extra);
}

// Team read: public areas are available; private sheet readers are never called.
reads.length = 0;
let result = post(readPayload(TEAM_TOKEN));
assert.equal(result.status, 'success');
assert.equal(result.data.role, 'team');
for (const area of publicAreas) {
  const key = area === 'Leads' ? 'leads' : area === 'Clients' ? 'clients' : 'projects';
  assert.equal(result.data[key].length, 1, key + ' should be available to Team');
}
for (const area of privateAreas) {
  const key = area === 'Marketing_Spend' ? 'marketingSpend' :
    area === 'Project_Costs' ? 'projectCosts' : area.toLowerCase();
  assert.deepEqual(result.data[key], [], key + ' must be empty for Team');
  assert.equal(reads.includes(area), false, area + ' must not be read for Team');
}
assert.deepEqual(reads.sort(), publicAreas.slice().sort());

// Owner read: all eight approved areas are available.
reads.length = 0;
result = post(readPayload(OWNER_TOKEN));
assert.equal(result.status, 'success');
assert.equal(result.data.role, 'owner');
for (const area of publicAreas.concat(privateAreas)) {
  const key = area === 'Leads' ? 'leads' : area === 'Clients' ? 'clients' :
    area === 'Projects' ? 'projects' : area === 'Marketing_Spend' ? 'marketingSpend' :
    area === 'Project_Costs' ? 'projectCosts' : area.toLowerCase();
  assert.equal(result.data[key].length, 1, area + ' should be available to Owner');
}
assert.deepEqual(reads.sort(), publicAreas.concat(privateAreas).sort());

// A browser-supplied role cannot override the token-derived role.
reads.length = 0;
result = post(readPayload(TEAM_TOKEN, { role: 'owner' }));
assert.equal(result.status, 'error');
assert.match(result.message, /unknown read field/i);
assert.equal(reads.length, 0);

// Team may sync an allowed synthetic Lead.
merges.length = 0;
result = post({
  action: 'sync_all',
  token: TEAM_TOKEN,
  protocolVersion: 2,
  expectedRecords: { Leads: { 'QA-LAB-TEAM-LEAD-1': null } },
  leads: [{ id: 'QA-LAB-TEAM-LEAD-1', name: 'Team synthetic lead', status: 'new' }]
});
assert.equal(result.status, 'success');
assert.deepEqual(merges.map(item => item.sheetName), ['Leads']);

// Team may not write any Owner-only area, even with a valid Team token,
// valid synthetic IDs, and a structurally valid guarded payload.
for (const area of privateAreas) {
  const key = area === 'Marketing_Spend' ? 'marketingSpend' :
    area === 'Project_Costs' ? 'projectCosts' : area.toLowerCase();
  const id = 'QA-LAB-TEAM-DENY-' + key.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const before = merges.length;
  result = post({
    action: 'sync_all',
    token: TEAM_TOKEN,
    protocolVersion: 2,
    expectedRecords: { [area]: { [id]: null } },
    [key]: [{ id, description: 'Synthetic forbidden Team write' }]
  });
  assert.equal(result.status, 'error', area + ' Team write must fail');
  assert.match(result.message, /tidak boleh menyinkronkan/i);
  assert.equal(merges.length, before, area + ' Team write must not reach mergeSheet_');
}

// Team delete of an Owner-only row must be rejected before sheet lookup/write.
result = post({
  action: 'delete',
  token: TEAM_TOKEN,
  protocolVersion: 2,
  sheet: 'Finance',
  id: 'QA-LAB-FINANCE-DELETE',
  expectedFingerprint: 'synthetic-fingerprint'
});
assert.equal(result.status, 'error');
assert.equal(result.code, 'FORBIDDEN');
assert.equal(merges.length, 1, 'denied Team operations must not write');

// Owner remains able to write a synthetic Finance row.
result = post({
  action: 'sync_all',
  token: OWNER_TOKEN,
  protocolVersion: 2,
  expectedRecords: { Finance: { 'QA-LAB-OWNER-FINANCE-1': null } },
  finance: [{ id: 'QA-LAB-OWNER-FINANCE-1', amount: 9876 }]
});
assert.equal(result.status, 'success');
assert.equal(merges.at(-1).sheetName, 'Finance');

// Invalid credentials are rejected by the real LAB request guard.
reads.length = 0;
result = post(readPayload('INVALID_TOKEN_123456789012345'));
assert.equal(result.status, 'error');
assert.match(result.message, /missing or incorrect API token/i);
assert.equal(reads.length, 0);

console.log('CSK LAB backend role isolation tests passed (real doPost + LAB guard, Owner/Team reads, allowed Team writes, private write/delete denial, forged role, invalid token).');
