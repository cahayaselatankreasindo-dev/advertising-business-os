'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('index.html', 'utf8');
const sync = fs.readFileSync('sync-safe.js', 'utf8');
const backend = fs.readFileSync('google_apps_script.js', 'utf8');
const labCode = fs.readFileSync('apps-script/Code.gs', 'utf8');
const guard = fs.readFileSync('apps-script/LabRequestGuard.gs', 'utf8');
const readme = fs.readFileSync('README.md', 'utf8');
assert.match(html, /let sessionApiToken = ''/);
assert.match(html, /function getApiToken\(\) \{ return sessionApiToken; \}/);
assert.match(html, /function scrubPersistedApiTokens\(\)/);
assert.match(html, /delete db\.settings\.apiToken/);
assert.doesNotMatch(html, /db\.settings\.apiToken\s*=/);
assert.doesNotMatch(html, /tokenEl\.value\s*=\s*db\.settings\.apiToken/);
assert.doesNotMatch(sync, /\?token=/);
assert.match(sync, /action: 'read', token: token \|\| '', protocolVersion: PROTOCOL_VERSION/);
assert.match(sync, /mode: 'cors'/);
assert.match(sync, /redirect: 'follow'/);
assert.match(backend, /function doGet\(\)[\s\S]*?POST_REQUIRED/);
assert.match(backend, /case "read"/);
assert.match(labCode, /function doGet\(\)[\s\S]*?POST_REQUIRED/);
assert.match(labCode, /case "read"/);
assert.match(guard, /action === "read"/);
assert.match(readme, /memori tab selama sesi aktif/);
console.log('Security token transport contract passed');


function extractFunction(source, name) {
  const start = source.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, 'missing function ' + name);
  const brace = source.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error('unterminated function ' + name);
}

const roleContext = {};
vm.createContext(roleContext);
vm.runInContext(extractFunction(backend, 'isDealMenang'), roleContext);
vm.runInContext(extractFunction(backend, 'isOwnerOnlyAction_'), roleContext);
vm.runInContext(extractFunction(backend, 'isTeamDealMutation_'), roleContext);
assert.equal(roleContext.isOwnerOnlyAction_('owner'), false);
assert.equal(roleContext.isOwnerOnlyAction_('team'), true);
assert.equal(roleContext.isTeamDealMutation_('team', 'Leads', 'won'), true);
assert.equal(roleContext.isTeamDealMutation_('team', 'Leads', 'Deal Menang'), true);
assert.equal(roleContext.isTeamDealMutation_('team', 'Leads', 'new'), false);
assert.equal(roleContext.isTeamDealMutation_('team', 'Projects', 'won'), false);
assert.equal(roleContext.isTeamDealMutation_('owner', 'Leads', 'won'), false);

const syncCase = backend.slice(backend.indexOf('case "sync_all":'), backend.indexOf('case "delete":'));
const insertCase = backend.slice(backend.indexOf('case "insert":'), backend.indexOf('case "update_status":'));
const updateCase = backend.slice(backend.indexOf('case "update_status":'), backend.indexOf('case "send_cold_email":'));
assert.ok(syncCase.includes("isTeamDealMutation_(role, 'Leads'"), 'Team sync cannot submit a won Lead');
assert.ok(insertCase.includes('isTeamDealMutation_(role, sheetName, data.status)'), 'Team cannot insert a won Lead');
assert.ok(updateCase.includes('isTeamDealMutation_(role, sheetName, status)'), 'Team cannot update a Lead to won');

const deleteCase = backend.slice(backend.indexOf('case "delete":'), backend.indexOf('case "insert":'));
assert.match(deleteCase, /isOwnerOnlyAction_\(role\)/, 'record deletion is Owner-only');
assert.match(html, /function isOwnerSession\(\) \{\s*return serverRole === 'owner';\s*\}/);
assert.match(html, /function convertLeadToWon\(id\) \{[\s\S]*?requireOwnerAction\('Konversi Deal/);
assert.match(html, /function deleteLead\(id\) \{\s*if \(!requireOwnerAction/);
assert.match(html, /function deleteClient\(id\) \{\s*if \(!requireOwnerAction/);
assert.match(html, /function deleteProject\(id\) \{\s*if \(!requireOwnerAction/);
assert.match(html, /isOwnerSession\(\) \? '<button onclick="deleteLead/);
assert.match(html, /isOwnerSession\(\) \? '<button onclick="deleteClient/);
assert.match(html, /isOwnerSession\(\) \? '<button onclick="deleteProject/);

console.log('Owner-only deletion and Deal Won authorization regression checks passed.');
