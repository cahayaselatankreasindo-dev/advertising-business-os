'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync('index.html', 'utf8');
const guard = fs.readFileSync('security/guard.js', 'utf8');
const safeSync = fs.readFileSync('sync-safe.js', 'utf8');
const backend = fs.readFileSync('apps-script/Code.gs', 'utf8');
const noCorsPosts = [...guard.matchAll(/mode: 'no-cors',[\s\S]{0,180}?headers: \{ 'Content-Type': '([^']+)' \}/g)];

assert.equal(noCorsPosts.length, 2, 'login plus one authenticated no-CORS POST adapter serve CAS and approved server actions; direct delete POST is disabled');
for (const match of noCorsPosts) {
  assert.equal(match[1], 'text/plain;charset=utf-8', 'no-cors POST uses a CORS-safelisted content type');
}
assert.ok(backend.includes('JSON.parse((e && e.postData && e.postData.contents) || "{}")'), 'Apps Script parses the JSON request body independent of Content-Type');

assert.ok(guard.includes("action: 'sync_compare_and_set'"), 'writes use the authenticated compare-and-set action');
assert.ok(guard.includes("get('sync_status'"), 'no-CORS writes are confirmed through the authenticated status endpoint');
assert.ok(guard.includes('safeSyncEngine.flush()'), 'the browser flushes its persistent pending queue through Safe Sync');
assert.ok(safeSync.includes('async function readCloud()'), 'Safe Sync reads through the authenticated session adapter');
assert.ok(safeSync.includes('verifyBatch('), 'cloud writes require fresh server read-back before queue removal');
assert.ok(html.includes('Cloud terverifikasi'), 'cloud indicator distinguishes verified sync from configured URL');
assert.ok(html.includes('Cloud belum diuji'), 'cloud indicator does not claim connection before verification');
assert.ok(html.includes('Pengiriman cold email dinonaktifkan sementara'), 'cold email UI is disabled pending server-side authorization and approval controls');
assert.ok(safeSync.includes('matchesWrittenRecord('), 'read-back verification compares actual record fields');
assert.ok(guard.includes('function setLegacyReadOnlyCollections(data)'), 'legacy HPP archives are loaded through a dedicated read-only path');
assert.ok(guard.includes('setLegacyReadOnlyCollections(cloud);'), 'legacy HPP archives refresh from authenticated cloud reads');
assert.ok(!guard.includes("action: 'sync_all'"), 'legacy blind bulk sync is disabled');
assert.ok(!guard.includes("action: 'delete'"), 'direct unversioned delete is disabled');
assert.ok(html.includes('./sync-safe.js'), 'Safe Sync engine loads before the session bridge');
const roleCollections = guard.match(/function collectionsForRole\(\)[\s\S]*?\n  }/);
assert.ok(roleCollections && !roleCollections[0].includes('legacyCostings') && !roleCollections[0].includes('projectCosts'), 'legacy archives are excluded from sync payload collections');
assert.ok(html.includes('Arsip HPP & quotation lama'), 'HPP screen displays legacy costing archive');
assert.ok(html.includes('Riwayat quotation ('), 'legacy costing archive exposes preserved quotation history');
assert.ok(html.includes('Arsip biaya proyek lama'), 'HPP screen displays legacy project cost archive');
assert.ok(html.includes('db.legacyCostings = parsed.legacyCostings || []'), 'local database schema accepts legacy costing archive arrays');
const inlineScripts = [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(code => code.trim());
assert.ok(inlineScripts.length > 0, 'application contains an inline script to syntax-check');
inlineScripts.forEach((code, index) => {
  try { new Function(code); }
  catch (error) { throw new Error('Inline application script ' + index + ' has invalid syntax: ' + error.message); }
});
assert.ok(safeSync.includes('Read-back belum cocok'), 'mismatched cloud values prevent a verified-sync success state');
assert.ok(html.includes('Mode Tampilan'), 'owner/team selector is described as a display mode, not server authorization');
assert.ok(guard.includes("var ownerPages = ['finance','marketing','analysis','memory','settings','services','purchasing','hpp','documents','business-map','project-cost-ledger'];"), 'Team navigation hides the Owner-only Business Map entry');
assert.ok(guard.includes("identity.role === 'team' && ['finance','marketing','analysis','memory','settings','services','purchasing','hpp','documents','business-map','project-cost-ledger'].indexOf(page) >= 0"), 'Team direct navigation to Business Map is blocked');
assert.ok(roleCollections && roleCollections[0].includes("if (identity.role === 'team') return ['leads','clients','projects'];"), 'Team data scope excludes Owner financial collections');
assert.ok(guard.includes("db.invoicePayments = identity.role === 'owner'"), 'invoice payment ledger is available only to Owner sessions');

console.log('CSK Apps Script transport, verified read-back sync, and honest access-mode UI checks passed.');
