'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync('index.html', 'utf8');
const guard = fs.readFileSync('security/guard.js', 'utf8');
const backend = fs.readFileSync('apps-script/Code.gs', 'utf8');
const sw = fs.readFileSync('sw.js', 'utf8');
const readme = fs.readFileSync('README.md', 'utf8');
const pinSetupGuide = fs.readFileSync('security/SETUP-PIN.md', 'utf8');
const noCorsPosts = [...guard.matchAll(/mode: 'no-cors',[\s\S]{0,180}?headers: \{ 'Content-Type': '([^']+)' \}/g)];

assert.equal(noCorsPosts.length, 2, 'standard Production PIN login and authenticated data transport remain available');
assert.ok(!guard.includes('OWNER_EMAIL') && !guard.includes('TEAM_EMAIL'), 'public frontend does not hardcode account email addresses');
assert.ok(guard.includes('csk-auth-private'), 'private LAB entry is present as an explicit secondary action');
assert.ok(guard.includes("privateApp.addEventListener('click', openPrivateApp)"), 'private app route is opt-in, not the default login path');
assert.ok(guard.includes("var PRIVATE_LAB_DEPLOYMENT_ID = 'AKfycbzKExEcroiw8NVCP8ZOPOh3SLfTP5ZVKtneAa40eArvgN3lni3F-RcEVwmucRUXBwOBtQ'"), 'private entry is pinned to the approved LAB deployment');
const loginStart = guard.indexOf('async function loginWithPin()');
const privateStart = guard.indexOf('function openPrivateApp()');
const logoutStart = guard.indexOf('async function logout()');
assert.ok(loginStart >= 0 && privateStart > loginStart && logoutStart > privateStart, 'standard and private login handlers are separate');
const standardLogin = guard.slice(loginStart, privateStart);
const privateLogin = guard.slice(privateStart, logoutStart);
assert.ok(standardLogin.includes("body: JSON.stringify({ action: 'login', email: email, pin: pin, sessionId: sessionId })"), 'standard login sends credentials to the configured authenticated Apps Script API');
assert.ok(!standardLogin.includes("searchParams.set('view', 'app')"), 'standard Production login does not redirect to the private app route');
assert.ok(privateLogin.includes("if (!isPrivateLabUrl(url))"), 'private route rejects non-LAB backend URLs');
assert.ok(privateLogin.includes("var url = 'https://script.google.com/macros/s/' + PRIVATE_LAB_DEPLOYMENT_ID + '/exec';"), 'private route builds its URL from the approved LAB deployment ID');
assert.ok(!privateLogin.includes("document.getElementById('csk-backend-url')"), 'private route does not read the Production URL input');
assert.ok(!privateLogin.includes('safeLocalSet(URL_KEY, url)'), 'private route does not overwrite the saved Production URL');
assert.ok(!privateLogin.includes('db.settings.googleSheetUrl = url'), 'private route does not overwrite the Production backend setting');
assert.ok(privateLogin.includes("target.searchParams.set('view', 'app')"), 'private app entry explicitly opens the Apps Script app view');
assert.ok(privateLogin.includes('window.location.assign(target.toString())'), 'private app action navigates only after explicit selection');
for (const match of noCorsPosts) {
  assert.equal(match[1], 'text/plain;charset=utf-8', 'no-cors POST uses a CORS-safelisted content type');
}
assert.ok(backend.includes('JSON.parse((e && e.postData && e.postData.contents) || "{}")'), 'Apps Script parses the JSON request body independent of Content-Type');
assert.ok(readme.includes('Production (default)') && readme.includes('Private LAB') && readme.includes('`?view=app`'), 'README documents both Production and private LAB login paths');
assert.ok(readme.includes('Buka Aplikasi Privat LAB') && readme.includes('tidak mengubah URL Production'), 'README explains that the private LAB entry leaves Production configuration unchanged');
assert.ok(pinSetupGuide.includes('Production') && pinSetupGuide.includes('private LAB') && pinSetupGuide.includes('`?view=app`'), 'PIN setup guide distinguishes Production setup from private LAB access');

const cacheVersion = sw.match(/const CACHE_NAME = 'csk-business-os-v(\d+)\.(\d+)\.(\d+)';/);
assert.ok(cacheVersion, 'service worker uses an explicit semantic cache version');
const [cacheMajor, cacheMinor, cachePatch] = cacheVersion.slice(1).map(Number);
assert.ok(
  cacheMajor > 3 || (cacheMajor === 3 && (cacheMinor > 2 || (cacheMinor === 2 && cachePatch > 5))),
  'service-worker cache version advances beyond v3.2.5 when the public login asset changes'
);
const precacheAssets = sw.match(/const ASSETS = \[([\s\S]*?)\];/);
assert.ok(precacheAssets && /['"]\.\/security\/guard\.js['"]/.test(precacheAssets[1]), 'updated public login guard remains in the service-worker precache');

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

const ownerPageDeclaration = guard.match(/var ownerPages = \[([^\]]+)\]/);
assert.ok(ownerPageDeclaration && ownerPageDeclaration[1].includes("'business-map'"), 'Team navigation hides the Owner-only Business Map entry');
const directNavGuard = guard.match(/window\.nav = function \(page\) \{[\s\S]*?identity\.role === 'team' && \[([^\]]+)\]\.indexOf\(page\) >= 0/);
assert.ok(directNavGuard && directNavGuard[1].includes("'business-map'"), 'Team direct navigation to Business Map is blocked');
assert.ok(roleCollections && roleCollections[0].includes("if (identity.role === 'team') return ['leads','clients','projects'];"), 'Team data scope excludes Owner financial collections');
assert.ok(guard.includes("db.invoicePayments = identity.role === 'owner'"), 'invoice payment ledger is available only to Owner sessions');

console.log('CSK Apps Script transport, verified read-back sync, and honest access-mode UI checks passed.');
