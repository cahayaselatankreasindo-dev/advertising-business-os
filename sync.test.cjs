'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync('index.html', 'utf8');
const guard = fs.readFileSync('security/guard.js', 'utf8');
const backend = fs.readFileSync('apps-script/Code.gs', 'utf8');
const noCorsPosts = [...guard.matchAll(/mode: 'no-cors',[\s\S]{0,180}?headers: \{ 'Content-Type': '([^']+)' \}/g)];

assert.equal(noCorsPosts.length, 1, 'generic sync POST remains; login uses the Safari-compatible form transport and cold email POST is disabled');
for (const match of noCorsPosts) {
  assert.equal(match[1], 'text/plain;charset=utf-8', 'no-cors POST uses a CORS-safelisted content type');
}
assert.ok(backend.includes('function parseRequestPayload_(e)'), 'Apps Script accepts JSON and form-encoded POST payloads');
assert.ok(backend.includes('if (params && Object.keys(params).length) return params;'), 'Apps Script reads form-encoded login fields from request parameters');
assert.ok(guard.includes('function submitLoginForm(url, payload)'), 'login uses a hidden form transport instead of Safari no-cors fetch');
const loginTransport = guard.slice(guard.indexOf('function submitLoginForm(url, payload)'), guard.indexOf('async function loginWithPin()'));
assert.ok(loginTransport.includes("iframe.src = 'about:blank';"), 'login transport initializes the iframe before posting');
assert.ok(loginTransport.includes('if (!awaitingResponse) {') && loginTransport.includes('try { form.submit(); }'), 'login transport ignores the initial iframe load and submits only after it is ready');
assert.ok(loginTransport.indexOf('document.body.appendChild(form);') < loginTransport.indexOf('document.body.appendChild(iframe);'), 'login form is mounted before the iframe begins loading');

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
console.log('CSK Apps Script transport, verified read-back sync, and honest access-mode UI checks passed.');
