'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync('index.html', 'utf8');
const guard = fs.readFileSync('security/guard.js', 'utf8');
const backend = fs.readFileSync('apps-script/Code.gs', 'utf8');
const noCorsPosts = [...guard.matchAll(/mode: 'no-cors',[\s\S]{0,180}?headers: \{ 'Content-Type': '([^']+)' \}/g)];

assert.equal(noCorsPosts.length, 2, 'delete and sync POST calls remain; cold email POST is disabled');
for (const match of noCorsPosts) {
  assert.equal(match[1], 'text/plain;charset=utf-8', 'no-cors POST uses a CORS-safelisted content type');
}
assert.ok(backend.includes('JSON.parse((e && e.postData && e.postData.contents) || "{}")'), 'Apps Script parses the JSON request body independent of Content-Type');

assert.ok(guard.includes('async function verifySync(payload)'), 'cloud writes are followed by authenticated read-back verification');
assert.ok(guard.includes('var verified = await verifySync(payload);'), 'sync success waits for server verification');
assert.ok(guard.includes('Sinkronisasi terverifikasi: '), 'success message is shown only after verification');
assert.ok(html.includes('Cloud terverifikasi'), 'cloud indicator distinguishes verified sync from configured URL');
assert.ok(html.includes('Cloud belum diuji'), 'cloud indicator does not claim connection before verification');
assert.ok(html.includes('Pengiriman cold email dinonaktifkan sementara'), 'cold email UI is disabled pending server-side authorization and approval controls');
assert.ok(guard.includes('var mismatches = fields.filter'), 'read-back verification compares actual field values');
assert.ok(guard.includes('function setLegacyReadOnlyCollections(data)'), 'legacy HPP archives are loaded through a dedicated read-only path');
assert.ok(guard.includes('setLegacyReadOnlyCollections(cloud);'), 'legacy HPP archives refresh from authenticated cloud reads');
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
assert.ok(guard.includes('Nilai berbeda pada:'), 'mismatched cloud values prevent a verified-sync success state');
assert.ok(html.includes('Mode Tampilan'), 'owner/team selector is described as a display mode, not server authorization');
const ownerPageDeclaration = guard.match(/var ownerPages = \\[([^\\]]+)\\]/);
assert.ok(ownerPageDeclaration && ownerPageDeclaration[1].includes("'business-map'"), 'Team navigation hides the Owner-only Business Map entry');
const directNavGuard = guard.match(/window\\.nav = function \\(page\\) \\{[\\s\\S]*?identity\\.role === 'team' && \\[([^\\]]+)\\]\\.indexOf\\(page\\) >= 0/);
assert.ok(directNavGuard && directNavGuard[1].includes("'business-map'"), 'Team direct navigation to Business Map is blocked');
assert.ok(roleCollections && roleCollections[0].includes("if (identity.role === 'team') return ['leads','clients','projects'];"), 'Team data scope excludes Owner financial collections');
assert.ok(guard.includes("db.invoicePayments = identity.role === 'owner'"), 'invoice payment ledger is available only to Owner sessions');

console.log('CSK Apps Script transport, verified read-back sync, and honest access-mode UI checks passed.');
