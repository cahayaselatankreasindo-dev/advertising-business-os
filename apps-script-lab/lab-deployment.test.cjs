'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const root = __dirname;
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const clasp = JSON.parse(read('.clasp.json'));
const claspIgnore = read('.claspignore');
const codeBundle = read('CSK-LAB-CODE-BUNDLE.gs');
const indexBundle = read('CSK-LAB-INDEX-BUNDLE.html');

const manifest = JSON.parse(read('appsscript.json'));
const code = read('Code.gs');
const guard = read('LabRequestGuard.gs');
const self = read('LabSelfTest.gs');
const session = read('LabSessionAuth.gs');
const tinyfish = read('TinyFishService.gs');
const index = read('Index.html');
const erpIndex = read('ErpIndex.html');
const erpBackend = read('ErpBackend.gs');
const supplierMasterUi = read('../lab-erp-assets/supplier-master.js');
const materialMasterUi = read('../lab-erp-assets/material-master.js');
const projectDeliveryEngine = read('../lab-erp-assets/project-delivery.js');
const pinSetup = read('PinSetup.html');
const bridge = read('AppsScriptBridge.html');
const deploy = read('deploy-lab.ps1');
const hppUi = read('../hpp-ui.js');
const emailUi = read('../email-marketing-ui.js');
const operationsUi = read('../operations-ui.js');
const LAB_SCRIPT_ID = '1IushkEIqi-CsKxsdx83sxs08_G5wk8rbOQ9A_eM0UF1wOKszDfYJqzB4';
const LAB_SHEET_ID = '1HLqHoCR2S3JGWzxi4C2VIGAIqhPez3uGgtcF8eEnFrg';
const PRODUCTION_SCRIPT_ID = '1eUjEvbe4dGsAIT32P3vLVdf1CKIsk0swleiJg1FHX0OugYddNYWbB3qC';

assert.equal(clasp.scriptId, LAB_SCRIPT_ID);
assert.equal(manifest.webapp.access, 'MYSELF');
assert.equal(manifest.webapp.executeAs, 'USER_DEPLOYING');
assert.notEqual(clasp.scriptId, PRODUCTION_SCRIPT_ID);
assert.match(claspIgnore, /^CSK-LAB-CODE-BUNDLE\.gs$/m, 'manual backend bundle must not be uploaded beside individual source files');
assert.match(claspIgnore, /^CSK-LAB-INDEX-BUNDLE\.html$/m, 'manual HTML bundle must not be uploaded beside Index.html');
assert.match(claspIgnore, /^inventory\.js$/m, 'browser Inventory UI mirror must not be uploaded as Apps Script server-side JS');
assert.ok(!claspIgnore.split(/\r?\n/).includes('PinSetup.html'), 'mobile PIN setup page must be included in the Clasp deployment');
assert.ok(claspIgnore.split(/\r?\n/).includes('**/*.test.js'), 'JavaScript test files must not be uploaded by Clasp');
assert.ok(claspIgnore.split(/\r?\n/).includes('**/*.cjs'), 'CommonJS test and tooling files must not be uploaded by Clasp');

for (const [name, source] of [
  ['Code.gs', code],
  ['LabSessionAuth.gs', session],
  ['LabRequestGuard.gs', guard],
  ['LabSelfTest.gs', self],
  ['LabHandlerVerification.gs', read('LabHandlerVerification.gs')],
  ['TinyFishService.gs', tinyfish]
]) {
  assert.ok(codeBundle.includes('/* ==================== ' + name + ' ==================== */\n\n' + source.trimEnd()),
    'single-file backend bundle must contain current ' + name);
}
const bridgeInclude = "    <?!= cskPrivateInclude_('AppsScriptBridge'); ?>";
const bridgeIncludeBlock = "  <script>\n" + bridgeInclude + "\n  </script>";
assert.ok(index.includes(bridgeIncludeBlock), 'Index.html must include the private bridge template');
assert.equal(indexBundle, index.replace(bridgeIncludeBlock, '  <script>\n' + bridge.trimEnd() + '\n  </script>'),
  'single-file HTML bundle must match current Index.html and AppsScriptBridge.html');
assert.doesNotThrow(() => new vm.Script(codeBundle), 'manual single-file backend bundle must parse as JavaScript');
assert.doesNotMatch(codeBundle, /tokenResult\.created/, 'manual backend bundle must not retain the stale smoke-test reference');
assert.ok(codeBundle.includes('teamPrivateSyncRejected'), 'manual backend bundle must include current Team private-write tests');
assert.ok(indexBundle.includes('root.CSKAppsScriptTransport'), 'manual HTML bundle must include the current private bridge');
assert.ok(indexBundle.includes(bridge.trimEnd()), 'manual HTML bundle must inline the exact current bridge source');
assert.doesNotMatch(indexBundle, /<script>\s*<script>/i, 'single-file HTML bundle must not nest script tags around the bridge');
assert.doesNotMatch(indexBundle, /<\/script>\s*<\/script>/i, 'single-file HTML bundle must not duplicate closing script tags');
assert.doesNotMatch(indexBundle, /cskPrivateInclude_\('AppsScriptBridge'\)/, 'single-file HTML bundle must inline its bridge');
assert.ok(self.includes(LAB_SHEET_ID));
assert.match(self, /SpreadsheetApp\.openById\(CSK_LAB_SHEET_ID\)/, 'LAB guard must open the exact approved spreadsheet ID');
assert.doesNotMatch(self, /getActiveSpreadsheet\(\)/, 'LAB guard must not depend on whichever spreadsheet is active');
assert.doesNotMatch(code, /getActiveSpreadsheet\(\)/, 'backend must always use the exact spreadsheet returned by the LAB guard');
assert.ok(self.includes('function cskLabProvisionTokens()'), 'token provisioning must have a public editor entry point');
assert.ok(self.includes('function cskLabEnsurePrivateToken_()'), 'private token helper must remain internal');
assert.ok(session.includes('function cskLabConfigurePinCredentials()'), 'legacy editor entry point must provide mobile Web App guidance');
assert.ok(session.includes('function cskLabConfigurePinCredentialsFromWeb(input)'), 'private Web App must expose first-time PIN setup');
assert.match(session, /Session\.getEffectiveUser\(\)\.getEmail\(\)/, 'Owner identity must come from the executing Google account');
assert.doesNotMatch(session, /SpreadsheetApp\.getUi\(\)/, 'PIN setup must not depend on editor UI context');
assert.match(pinSetup, /cskLabConfigurePinCredentialsFromWeb\(payload\)/, 'mobile setup form must call the private server function');
assert.match(session, /PIN_CREDENTIALS_ALREADY_OR_PARTIALLY_CONFIGURED/, 'PIN setup must refuse to overwrite existing or partial credentials');

assert.match(code, /function doGet\(e\)/);
assert.match(code, /e\.parameter\.view === "app"/);
assert.match(code, /e\.parameter\.view === "pin-setup"/);
assert.match(code, /HtmlService\.createHtmlOutputFromFile\("PinSetup"\)/);
assert.match(code, /HtmlService\.createTemplateFromFile\("Index"\)/);
assert.match(code, /code: "POST_REQUIRED"/);
assert.match(code, /function cskLabApiRequest\(payload\)/);
const privateApiBody = code.slice(code.indexOf('function cskLabApiRequest(payload)'), code.indexOf('// ============== POST', code.indexOf('function cskLabApiRequest(payload)')));
assert.doesNotMatch(privateApiBody, /cskLabEnsurePrivateToken_/);
const smokeTestBlock = self.match(/function cskLabRunIsolatedSmokeTest_\([\s\S]*?\n\}/);
assert.ok(smokeTestBlock, 'isolated smoke test must exist');
assert.doesNotMatch(smokeTestBlock[0], /cskLabEnsurePrivateToken_/);
const roleIsolationBlock = self.match(/function cskLabRunRoleIsolationTests_\([\s\S]*?\n\}/);
assert.ok(roleIsolationBlock, 'live Owner/Team role-isolation test must exist');
for (const area of ['Finance', 'Memory', 'Marketing_Spend', 'Costings', 'Project_Costs']) {
  assert.ok(roleIsolationBlock[0].includes('sheet:"' + area + '"'), 'live role test must cover ' + area);
}
assert.match(roleIsolationBlock[0], /expectedRecords:versions/);
assert.match(roleIsolationBlock[0], /teamPrivateSyncRejected/);
assert.match(roleIsolationBlock[0], /teamPrivateDeleteRejected/);
assert.doesNotMatch(smokeTestBlock[0], /\btokenResult\b/, 'smoke test must not reference an undefined token provisioning result');

assert.match(privateApiBody, /cskLabRequireDummySheet_\(\)/);
assert.match(privateApiBody, /cskLabGuardRead_\(\)/);

const getEntry = code.slice(code.indexOf('function doGet'), code.indexOf('function cskPrivateInclude_'));
const pinSetupRoute = getEntry.slice(
  getEntry.indexOf('if (e && e.parameter && e.parameter.view === "pin-setup")'),
  getEntry.indexOf('if (e && e.parameter && e.parameter.view === "app")')
);
const pinSetupHandler = pinSetupRoute.slice(0, pinSetupRoute.indexOf('\n    }'));
assert.doesNotMatch(pinSetupHandler, /cskLabRequireDummySheet_|cskLabGuardRead_\(\)/,
  'PIN Setup page rendering must not depend on separately installed backend guard files');
assert.ok(pinSetupHandler.includes('HtmlService.createHtmlOutputFromFile("PinSetup")'),
  'PIN Setup must use a plain HtmlOutput because its page has no template variables');
assert.doesNotMatch(pinSetupHandler, /cskLabGuardRead_\(\)/,
  'PIN Setup handler must return before the API-token guard');
assert.doesNotMatch(pinSetupHandler, /apiUrl|createTemplateFromFile|\.evaluate\(/,
  'PIN Setup must not depend on apiUrl template evaluation');
assert.ok(
  getEntry.indexOf('if (e && e.parameter && e.parameter.view === "pin-setup")') <
    getEntry.indexOf('cskLabGuardRead_()'),
  'PIN Setup route must be handled before the API-token guard');

const appRoute = getEntry.slice(
  getEntry.indexOf('if (e && e.parameter && e.parameter.view === "app")'),
  getEntry.indexOf('return jsonResponse_')
);
assert.ok(appRoute.includes('var apiUrl = ScriptApp.getService().getUrl();'),
  'app route must resolve the deployed Web App URL');
assert.ok(
  appRoute.indexOf('template.apiUrl = apiUrl;') >= 0 &&
  appRoute.indexOf('template.apiUrl = apiUrl;') < appRoute.indexOf('template.evaluate()'),
  'Index template apiUrl must be assigned before evaluate()');
assert.ok(index.includes('<meta name="csk-gas-api-url" content="<?= apiUrl ?>">'),
  'Index.html must consume the injected apiUrl');
const pinnedAssetCommit = '0caebd190ffb1dadae753145e3920697f161ead1';
for (const asset of ['sync-safe.js', 'hpp-calculator.js', 'email-marketing.js', 'persona-leads.js', 'operations-core.js']) {
  assert.ok(index.includes('https://cdn.jsdelivr.net/gh/cahayaselatankreasindo-dev/advertising-business-os@' + pinnedAssetCommit + '/' + asset),
    'private LAB must load the pinned, versioned ' + asset + ' asset');
}
const salesOrderEngineCommit = 'b5809083d676211c64680f6ffd3569eadcd52360';
const salesOrdersCommit = 'f455b8d623dd9a50bb069290904c5960e365006d';
assert.ok(erpIndex.includes('https://cdn.jsdelivr.net/gh/cahayaselatankreasindo-dev/advertising-business-os@' + salesOrderEngineCommit + '/lab-erp-assets/sales-order-engine.js'),
  'private LAB must load the verified Sales Order ledger engine');
assert.ok(erpIndex.includes('https://cdn.jsdelivr.net/gh/cahayaselatankreasindo-dev/advertising-business-os@' + salesOrdersCommit + '/lab-erp-assets/sales-orders.js'),
  'private LAB must load the verified Sales Order UI');
const materialMasterCommit = '7becdf6b6017b2550da6608ebda5c064392aee4d';
assert.ok(erpIndex.includes('https://cdn.jsdelivr.net/gh/cahayaselatankreasindo-dev/advertising-business-os@' + materialMasterCommit + '/lab-erp-assets/material-master.js'),
  'private LAB must load the verified Material Master supplier/import UI');
assert.match(materialMasterUi, /supplier_id/, 'Material price import template must carry Supplier Master IDs');
assert.match(erpIndex, /materialSnapshot:\{supplierId:material\.supplierId\|\|''/, 'HPP material snapshots must retain supplier provenance');
assert.match(index, /#csk-auth-gate\s*\{[\s\S]*?display:\s*flex/);

assert.match(index, /#csk-lab-warning\s*\{[\s\S]*?height:\s*24px/,
  'LAB warning must have a fixed compact height');
assert.match(index, /#csk-lab-warning\s*\{[\s\S]*?z-index:\s*110/,
  'LAB warning must remain visible above the page');
assert.match(index, /body\s*\{[\s\S]*?padding-top:\s*24px/,
  'app content must reserve space for the fixed LAB warning after login');
assert.match(index, /#csk-auth-gate\s*\{[\s\S]*?top:\s*24px/,
  'login overlay must begin below the warning strip');
assert.match(index, /#csk-auth-gate\s*\{[\s\S]*?flex-direction:\s*column/,
  'login overlay must use a vertical scrolling layout');
assert.match(index, /#csk-auth-gate\s*\{[\s\S]*?overflow-y:\s*auto/,
  'login overlay must scroll on short viewports');
assert.match(index, /#csk-auth-form\s*\{[\s\S]*?margin-block:\s*auto/,
  'login card must center when there is room and align to top when content is taller');
assert.match(index, /#csk-auth-form\s*\{[\s\S]*?flex:\s*0 0 auto/,
  'login card must not shrink and overlap its controls');
assert.ok(index.includes('id="csk-lab-warning"'), 'LAB warning element must use the compact warning style');
assert.doesNotMatch(index, /position:sticky;top:0;z-index:9999/,
  'legacy oversized sticky warning must not return');
assert.match(index, /#csk-auth-gate\.hidden\s*\{\s*display:\s*none/);
assert.doesNotMatch(index, /id="csk-auth-gate" class="[^"]*\bhidden\b/,
  'private login gate must be visible before application JavaScript initializes');

assert.match(index, /<aside class="hidden md:flex h-full min-h-0 flex-col/,
  'desktop sidebar must be constrained to the app height');
assert.match(index, /Mode tampilan<\/label>\s*<p class="mb-2 text-\[10px\] leading-tight text-slate-400">Peran mengikuti akun Owner\/Tim yang berhasil login\.<\/p>/,
  'post-login role panel must use compact, accurate helper copy');
assert.doesNotMatch(index, /Mode lokal menyediakan fitur offline; pembatasan cloud hanya berlaku/,
  'private authenticated app must not show outdated local-mode guidance');
assert.match(index, /<nav aria-label="Navigasi utama" class="flex-1 min-h-0[^"]*overflow-y-auto/,
  'sidebar navigation must scroll within the remaining sidebar height');
assert.match(index, /<div class="flex-none p-3 border-t border-slate-800/,
  'sidebar footer must keep its own space instead of overlapping navigation');
assert.match(index, /<div class="flex-1 min-w-0 min-h-0 flex flex-col h-full overflow-hidden">/,
  'main app wrapper must allow its children to shrink without horizontal or vertical overflow');
assert.match(index, /<main id="main-content"[^>]*class="flex-1 min-w-0 min-h-0 overflow-y-auto/,
  'main content must remain the independently scrollable workspace');
assert.ok(indexBundle.includes('Peran mengikuti akun Owner/Tim yang berhasil login.'),
  'manual single-file bundle must include the compact app shell role panel');

assert.doesNotMatch(erpIndex, /id="csk-erp-logout"[^>]*class="[^"]*fixed/,
  'ERP logout must not float over the authenticated workspace');
assert.match(erpIndex, /id="csk-erp-logout-desktop"[^>]*class="[^"]*csk-erp-logout-button/,
  'desktop logout must live in the sidebar footer');
assert.match(erpIndex, /id="csk-erp-logout-mobile"[^>]*class="[^"]*csk-erp-logout-button/,
  'mobile logout must live in the More navigation drawer');
assert.match(erpIndex, /querySelectorAll\('\.csk-erp-logout-button'\)[\s\S]*?classList\.remove\('hidden'\)/,
  'successful ERP login must reveal the navigation logout controls');
assert.ok(
  erpIndex.indexOf('id="csk-erp-logout-desktop"') > erpIndex.indexOf('<!-- SIDEBAR (DESKTOP) -->') &&
  erpIndex.indexOf('id="csk-erp-logout-desktop"') < erpIndex.indexOf('<!-- MAIN WRAPPER -->'),
  'desktop logout must remain inside the sidebar, not the content canvas');
assert.ok(
  erpIndex.indexOf('id="csk-erp-logout-mobile"') > erpIndex.indexOf('<div id="csk-mobile-more"') &&
  erpIndex.indexOf('id="csk-erp-logout-mobile"') < erpIndex.indexOf('<!-- MODALS -->'),
  'mobile logout must remain inside the More drawer, not float above the page');

const deployedLabUrl = 'https://script.google.com/macros/s/CSK-LAB-TEST/exec';
const doGetCalls = [];
const guardCalls = { dummy: 0, read: 0 };
const makeHtmlOutput = (kind, name) => ({
  kind, name, title: '', metaTags: [],
  addMetaTag(key, value) { this.metaTags.push([key, value]); return this; },
  setTitle(value) { this.title = value; return this; }
});
const doGetSandbox = {
  HtmlService: {
    createHtmlOutputFromFile(name) {
      doGetCalls.push({ kind: 'html', name });
      return makeHtmlOutput('html', name);
    },
    createHtmlOutput(content) {
      doGetCalls.push({ kind: 'error-html', content });
      const output = makeHtmlOutput('error-html', content);
      output.content = content;
      return output;
    },
    createTemplateFromFile(name) {
      doGetCalls.push({ kind: 'template', name });
      return {
        apiUrl: undefined,
        evaluate() {
          doGetCalls.push({ kind: 'evaluate', name, apiUrl: this.apiUrl });
          return makeHtmlOutput('template', name);
        }
      };
    }
  },
  ScriptApp: { getService: () => ({ getUrl: () => deployedLabUrl }) },
  cskLabRequireDummySheet_: () => { guardCalls.dummy += 1; return { id: 'LAB-TEST' }; },
  cskLabGuardRead_: () => {
    guardCalls.read += 1;
    doGetSandbox.cskLabRequireDummySheet_();
    return { ok: true };
  }
};
vm.runInNewContext(code, doGetSandbox, { filename: 'apps-script-lab/Code.gs' });
const pinSetupOutput = doGetSandbox.doGet({ parameter: { view: 'pin-setup' } });
assert.equal(pinSetupOutput.kind, 'html');
assert.equal(pinSetupOutput.name, 'PinSetup');
assert.equal(pinSetupOutput.title, 'CSK LAB — PIN Setup');
assert.ok(!doGetCalls.some(call => call.kind === 'template' || call.kind === 'evaluate'),
  'PIN Setup route must not evaluate a server-side template');
assert.equal(guardCalls.dummy, 0, 'PIN Setup page rendering must not touch the spreadsheet');
assert.equal(guardCalls.read, 0, 'PIN Setup must be available before API tokens are configured');

const appOutput = doGetSandbox.doGet({ parameter: { view: 'app' } });
assert.equal(appOutput.kind, 'template');
assert.equal(appOutput.name, 'Index');
assert.equal(appOutput.title, 'CSK Business OS — Private LAB');
const evaluatedIndex = doGetCalls.find(call => call.kind === 'evaluate' && call.name === 'Index');
assert.ok(evaluatedIndex, 'app route must evaluate the Index template');
assert.equal(evaluatedIndex.apiUrl, deployedLabUrl,
  'Index template must receive the deployed Web App URL before evaluation');
assert.equal(guardCalls.dummy, 0, 'the app login shell must not scan the spreadsheet before login');
assert.equal(guardCalls.read, 0, 'the app login shell must not require API-token checks before login');

const savedGetService = doGetSandbox.ScriptApp.getService;
doGetSandbox.ScriptApp.getService = () => ({ getUrl: () => '' });
const appErrorOutput = doGetSandbox.doGet({ parameter: { view: 'app' } });
assert.equal(appErrorOutput.kind, 'error-html', 'app startup failures must render a readable HTML diagnostic');
assert.equal(appErrorOutput.title, 'CSK Business OS — LAB startup error');
assert.match(appErrorOutput.content, /URL Web App belum tersedia/);
const escapedStartupError = doGetSandbox.cskLabStartupErrorOutput_(new Error('<script>alert(1)</script>'));
assert.match(escapedStartupError.content, /&lt;script&gt;/, 'startup diagnostics must HTML-escape server messages');
assert.doesNotMatch(escapedStartupError.content, /<script>alert/);
doGetSandbox.ScriptApp.getService = savedGetService;
assert.doesNotMatch(getEntry, /cskLabEnsurePrivateToken_/, 'GET path must not mutate Script Properties');
const appShellRoute = getEntry.slice(
  getEntry.indexOf('if (e && e.parameter && e.parameter.view === "app")'),
  getEntry.indexOf('// Non-UI GET routes remain behind the full LAB guard')
);
assert.doesNotMatch(appShellRoute, /cskLabRequireDummySheet_|cskLabGuardRead_/, 'app GET must only serve the inert login shell');
assert.match(self, /typeof readSheetData_ === "function"/);
assert.match(self, /typeof isAuthorized_ !== "function"/);
assert.match(self, /typeof findRowById_ !== "function"/);
assert.doesNotMatch(self, /typeof (?:readSheetData|isAuthorized|findRowById) !== "function"/);
const autoTriggerBlock = code.match(/function autoTriggerPillars_\([\s\S]*?\n\}/);
assert.ok(autoTriggerBlock, 'LAB auto-trigger function must exist');
assert.match(autoTriggerBlock[0], /disabled: true/);
assert.doesNotMatch(autoTriggerBlock[0], /AUTO_PROJECT_FROM_WON/);
assert.match(code, /function handleAutoTrigger_\(e\)[\s\S]*?LAB trigger disabled/);


const serverFiles = [
  'Code.gs', 'LabRequestGuard.gs', 'LabSelfTest.gs',
  'LabSessionAuth.gs', 'LabHandlerVerification.gs', 'TinyFishService.gs'
];
const exposedServerFunctions = serverFiles.flatMap(file =>
  Array.from(read(file).matchAll(/^\s*function\s+([A-Za-z0-9_$]+)\s*\(/gm), match => match[1])
).filter(name => !name.endsWith('_')).sort();
assert.deepEqual(
  exposedServerFunctions,
  ['cskLabApiRequest', 'cskLabConfigurePinCredentials', 'cskLabConfigurePinCredentialsFromWeb', 'cskLabProvisionTokens', 'cskLabReadinessCheck', 'cskLabTinyFishRequest', 'doGet', 'doPost', 'onOpen'].sort(),
  'only approved API entry points, read-only readiness, and explicit Owner-only credential setup wrappers may remain public'
);
assert.match(code, /function getApiTokens_\(\)/);
assert.match(code, /function getApiToken_\(\)/);
assert.match(code, /function setupApiTokens_\(\)/);
assert.doesNotMatch(code, /function getApiTokens\(\)/);
assert.doesNotMatch(code, /function getApiToken\(\)/);
assert.doesNotMatch(code, /function setupApiTokens\(\)/);
assert.doesNotMatch(code, /function setupApiToken\(\)/);
assert.match(code, /delete clean\.token/);
assert.match(code, /cskLabRequireSession_\(payload\.sessionId\)/);
assert.match(code, /identity\.role === "owner" \? tokens\.owner : tokens\.team/);
assert.match(code, /delete clean\.role/);
assert.match(code, /\["read", "sync_all", "delete"\]/);
const pinSetupBackend = session.slice(
  session.indexOf('function cskLabConfigurePinCredentialsFromWeb(input)'),
  session.indexOf('function cskLabConstantTimeEquals_')
);
assert.ok(pinSetupBackend.includes('ScriptApp.getScriptId()') &&
  pinSetupBackend.includes('CSK_LAB_PIN_SETUP_SCRIPT_ID_'),
  'PIN setup submission must be locked to the exact LAB Apps Script project');
assert.ok(pinSetupBackend.includes('Session.getEffectiveUser().getEmail()'),
  'PIN setup submission must verify the executing Google Owner account');
assert.match(session, /function cskLabLogin_\(/);
assert.match(session, /function cskLabRequireSession_\(/);
assert.match(session, /function cskLabLogout_\(/);
assert.match(session, /CSK_LAB_SESSION_TTL_SECONDS_ = 1800/);
assert.match(session, /CSK_LAB_LOGIN_MAX_FAILURES_ = 5/);
assert.doesNotMatch(session, /setProperty\(["']CSK_(?:OWNER|TEAM)_PIN_HASH/);
assert.match(tinyfish, /cskLabRequireSession_\(request\.sessionId\)/);
assert.match(tinyfish, /identity\.role !== "owner"/);
const tinyfishEntry = tinyfish.slice(tinyfish.indexOf('function cskLabTinyFishRequest'));
assert.doesNotMatch(tinyfishEntry, /cskLabEnsurePrivateToken_/, 'TinyFish requests must not create or migrate API credentials');
assert.ok(
  tinyfishEntry.indexOf('cskLabRequireSession_') < tinyfishEntry.indexOf('cskLabGuardRead_'),
  'TinyFish must authenticate the Owner session before checking LAB configuration'
);
assert.match(code, /cskLabGuardRead_\(\)/);
assert.match(code, /cskLabGuardPost_\(payload\)/);
assert.match(index, /CSK_PRIVATE_APPS_SCRIPT = true/);
assert.match(index, /CSKAppsScriptTransport/);
assert.match(index, /CSK_GAS_API_URL/);
assert.match(index, /PRIVATE LAB — DATABASE DUMMY/);
assert.doesNotMatch(index, /src="\.\//);
assert.match(index, /if \(!window\.CSK_PRIVATE_APPS_SCRIPT && 'serviceWorker' in navigator\)/);
assert.match(bridge, /google\.script\.run/);
assert.match(bridge, /cskLabApiRequest\(payload\)/);
assert.match(bridge, /function login\(email, pin\)/);
assert.match(bridge, /crypto\.getRandomValues/);
assert.match(bridge, /payload\.sessionId = activeSessionId/);
assert.match(bridge, /activeSessionId = ''/);
assert.match(read('LabSelfTest.gs'), /function cskLabRunIsolatedSmokeTest_\(/);
assert.doesNotMatch(read('LabSelfTest.gs'), /function cskLabRunIsolatedSmokeTest\(/);
assert.match(read('LabHandlerVerification.gs'), /function cskLabVerifyActiveHandlers_\(/);
assert.doesNotMatch(bridge, /localStorage/, 'authentication tokens must never use persistent localStorage');
assert.match(bridge, /sessionStorage/, 'same-tab refresh must retain only the opaque resume ticket in sessionStorage');
assert.match(bridge, /function restore\(\)/, 'the bridge must restore a session before app initialization');
assert.match(bridge, /action: 'resume'/, 'refresh recovery must use the dedicated resume action');
assert.match(bridge, /nextResumeTicket/, 'resume tickets must rotate on each successful restore');
assert.match(session, /function cskLabResumeSession_\(/, 'server must validate and rotate resume tickets');
assert.match(session, /function cskLabTouchResumeTicket_\(/, 'authenticated activity must slide the resume idle expiry');
assert.match(session, /CSK_LAB_RESUME_ABSOLUTE_SECONDS_ = 43200/, 'resume tickets must have a 12-hour absolute expiry');
assert.match(session, /CSK_LAB_RESUME_MAX_RECORDS_ = 200/, 'durable resume records must remain bounded');
assert.match(index, /CSKAppsScriptTransport\.restore\(\)/, 'main app must restore auth before opening the workspace');
assert.match(erpIndex, /CSKAppsScriptTransport\.restore\(\)/, 'ERP app must restore auth before opening the workspace');
assert.doesNotMatch(bridge, /fetch\s*\(/);
assert.match(index, /id="csk-auth-gate"/);
assert.match(index, /function cskHandlePrivateLogin\(/);
assert.match(index, /let cskStorage = window\.CSK_PRIVATE_APPS_SCRIPT \? null : window\.localStorage/);
assert.match(index, /cskStorage = cskScopedStorage\(window\.localStorage\)/);
assert.match(index, /createEngine\(cskStorage, privateTransport\)/);
assert.match(index, /function sanitizeDbForRole\(/);
assert.match(index, /role: serverRole === 'team' \? 'team' : 'owner'/);

assert.match(index, /db = sanitizeDbForRole\(data\)/);
assert.match(index, /window\.CSKHandleSessionExpired = function/);
assert.match(index, /PIN Team hanya menguji pembatasan role/);
assert.match(bridge, /function notifyAuthFailure\(result\)/);
assert.match(bridge, /function armSessionExpiry\(\)/);
assert.match(bridge, /30 \* 60 \* 1000/);
assert.match(index, /window\.location\.reload\(\)/);

assert.match(bridge, /runner\.cskLabTinyFishRequest\(request\)/);
assert.doesNotMatch(bridge, /runner\.withSuccessHandler/);



assert.match(hppUi, /function init\(panel,engine,storage\)/);
assert.match(hppUi, /storage=storage\|\|root\.localStorage/);
assert.doesNotMatch(hppUi, /localStorage\.(?:getItem|setItem)\(/);
assert.match(emailUi, /function mount\(el,readLeads,engine,storage\)/);
assert.match(emailUi, /storage=storage\|\|root\.localStorage/);
assert.doesNotMatch(emailUi, /localStorage\.(?:getItem|setItem)\(/);
assert.match(operationsUi, /function mount\(el,engine,read,hppEngine,storage,role\)/);
assert.match(operationsUi, /const isOwner=!root\.CSK_PRIVATE_APPS_SCRIPT\|\|role==='owner'/);
assert.match(operationsUi, /const photoBox=isOwner\?/);
assert.match(operationsUi, /if\(!isOwner\)return message\('Fitur upload foto proyek hanya tersedia untuk Owner CSK\.'/);
assert.match(operationsUi, /if\(!isOwner\)return message\('Pengaturan uploader hanya tersedia untuk Owner CSK\.'/);
assert.doesNotMatch(session, /setProperty\(["']CSK_(?:OWNER|TEAM)_PIN_HASH/);
assert.doesNotMatch(session, /setProperty\(["'](?:OWNER_API_TOKEN|TEAM_API_TOKEN|API_TOKEN)/);
assert.doesNotMatch(operationsUi, /localStorage\.(?:getItem|setItem)\(/);
assert.match(index, /CSKHPPUI\.init\(document\.getElementById\('hpp-root'\), window\.CSKHPP, cskStorage\)/);
assert.match(index, /CSKEmailUI\.mount\(document\.getElementById\('email-root'\), \(\) => db\.leads, window\.CSKEmailMarketing, cskStorage\)/);
assert.match(index, /window\.CSKHPP,[\s\S]*?cskStorage,[\s\S]*?serverRole/);
assert.match(index, /function cskResetPrivateModules\(/);
assert.match(index, /cskResetPrivateModules\(\);[\s\S]*?serverRole = 'unknown'/);
assert.match(index, /csk_hpp_local_quotes_v1/);
assert.match(index, /csk_email_marketing_local_v1/);
assert.match(index, /csk_ops_local_v1/);


assert.ok(index.includes('https://cdn.jsdelivr.net/gh/cahayaselatankreasindo-dev/advertising-business-os@27d3c0be27dcd207cb32e25e3ec8561eaa7f5756/hpp-ui.js'));
assert.ok(index.includes('https://cdn.jsdelivr.net/gh/cahayaselatankreasindo-dev/advertising-business-os@27d3c0be27dcd207cb32e25e3ec8561eaa7f5756/email-marketing-ui.js'));
assert.ok(index.includes('https://cdn.jsdelivr.net/gh/cahayaselatankreasindo-dev/advertising-business-os@27d3c0be27dcd207cb32e25e3ec8561eaa7f5756/operations-ui.js'));

assert.match(index, /function cskPrivateStoragePrefix\(/);
assert.match(index, /function cskScopedStorage\(storage\)/);
assert.match(index, /function migrateLegacyPrivateStorage\(/);
assert.match(index, /createEngine\(cskStorage, privateTransport\)/);
assert.match(index, /serverEmail = String\(result\.identity\.email/);
assert.match(index, /const canRenderOwnerData = !window\.CSK_PRIVATE_APPS_SCRIPT \|\| serverRole === 'owner'/);
assert.ok(index.includes('id="page-analysis" class="page-content hidden space-y-6 pillar-finance"'), 'analysis page must be Owner-only');
assert.ok(index.includes('onclick="nav(\'analysis\')" class="nav-btn w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-slate-800 hover:text-white transition pillar-finance"'), 'analysis navigation must be Owner-only');
assert.match(index, /window\.location\.reload\(\)/);
assert.match(index, /cskStorage\.setItem\(DB_KEY, JSON\.stringify\(db\)\)/);
assert.doesNotMatch(index, /localStorage\.setItem\(DB_KEY,/);
const legacyMigration = index.match(/function migrateLegacyPrivateStorage\(\) \{[\s\S]*?\n    \}/);
assert.ok(legacyMigration, 'legacy localStorage migration must be isolated in one helper');
assert.match(legacyMigration[0], /localStorage\.getItem\(DB_KEY\)/, 'the unscoped DB may be read only for one-time migration');
assert.doesNotMatch(index.replace(legacyMigration[0], ''), /localStorage\.(?:getItem|setItem|removeItem)\(DB_KEY/);
assert.match(index, /cskStorage\.getItem\(DB_KEY\)/);
assert.match(index, /cskStorage\.getItem\('csk_business_os_conflict_recovery_v1'\)/);
assert.match(index, /cskStorage\.setItem\('csk_business_os_conflict_recovery_v1'/);
assert.match(erpIndex, /id="page-suppliers"/, 'private ERP shell must include the Supplier Master page');
assert.match(erpIndex, /window\.CSKSupplierMasterBridge/, 'Supplier Master must use the ERP bridge');
assert.match(erpIndex, /@[0-9a-f]{40}\/lab-erp-assets\/supplier-master\.js/, 'Supplier Master UI must load from an immutable CDN commit');
assert.match(erpIndex, /402ec5f3e89b8efe7861b1124839bddd6270f7ad\/sync-safe-erp\.js/, 'ERP shell must load the supplier-aware Safe Sync contract');
assert.match(erpBackend, /Suppliers:\s*\{/, 'ERP backend must map the Suppliers sheet');
assert.match(erpBackend, /SUPPLIER_ARCHIVE_ONLY/, 'supplier records must be archived instead of hard-deleted');
assert.match(erpBackend, /erpValidateSuppliersBeforeMerge_/, 'supplier writes must pass server-side validation');
assert.match(supplierMasterUi, /verificationStatus/, 'Supplier Master UI must expose verification states');
assert.ok(erpIndex.includes('@8e94be4403d22da7cdd203055bb5c9676308f94f/lab-erp-assets/project-delivery.js'), 'Project Delivery engine must load from an immutable CDN commit');
assert.match(erpIndex, /Project Delivery Checklist/, 'Projects UI must render the expanded delivery checklist');
assert.match(projectDeliveryEngine, /Material & HPP/, 'Project Delivery engine must include material and HPP preparation');
assert.match(projectDeliveryEngine, /Serah Terima/, 'Project Delivery engine must include handover acceptance');
const shellDeploy = read('deploy-lab.sh');
const powershellDeploy = read('deploy-lab.ps1');
for (const file of ['lab-session-auth.test.cjs', 'lab-apps-script-bridge.test.cjs', 'lab-api-session-routing.test.cjs', 'lab-backend-role-isolation.test.cjs', 'lab-role-storage.test.cjs', 'lab-deployment.test.cjs', '../lab-erp-assets/supplier-master.test.cjs', '../lab-erp-assets/material-master.test.cjs', '../lab-erp-assets/project-delivery.test.cjs', 'tinyfish-service.test.cjs']) {
  assert.ok(shellDeploy.includes('node ' + file), 'Termux preflight must run ' + file);
  assert.ok(powershellDeploy.includes(file), 'PowerShell preflight must run ' + file);
}
assert.match(powershellDeploy, /NodeMajor/);


assert.ok(index.includes('pattern="(?:[0-9]{4}|[0-9]{8,12})"'), 'legacy 4-digit and current 8–12 digit PINs remain accepted');
assert.match(index, /function cskLogout\(/);
assert.match(index, /el\.disabled = true/);
assert.match(index, /serverRole = result\.identity\.role/);
assert.match(deploy, /ExpectedLabScriptId/);
assert.match(deploy, /MYSELF/);
const expectedLabDeploymentId = 'AKfycbzKExEcroiw8NVCP8ZOPOh3SLfTP5ZVKtneAa40eArvgN3lni3F-RcEVwmucRUXBwOBtQ';
assert.ok(shellDeploy.includes(expectedLabDeploymentId), 'Termux deploy must target the previously supplied LAB deployment ID');
assert.ok(shellDeploy.includes('clasp deployments') && shellDeploy.includes('clasp deploy -i "$EXPECTED_LAB_DEPLOYMENT_ID"'), 'Termux deploy must verify and update the existing deployment, not create a new URL');
assert.ok(shellDeploy.indexOf('clasp deployments') < shellDeploy.indexOf('clasp push --force'), 'Termux must verify the existing deployment before uploading source');
assert.ok(powershellDeploy.includes(expectedLabDeploymentId) && powershellDeploy.includes('clasp deploy -i $ExpectedLabDeploymentId'), 'PowerShell deploy must update the existing LAB deployment');
assert.ok(powershellDeploy.indexOf('clasp deployments') < powershellDeploy.indexOf('clasp push'), 'PowerShell must verify the existing deployment before uploading source');
assert.match(deploy, /if \(-not \$Push -and -not \$Deploy\)/);
assert.match(deploy, /clasp push/);
assert.match(deploy, /clasp deploy/);
console.log('CSK private LAB app shell and deployment isolation contract passed.');


const selfTestSource = read('LabSelfTest.gs');
assert.match(selfTestSource, /function cskLabReadinessCheck\(\)\s*\{\s*return cskLabCheckReadiness_\(\);/);
const readinessWrapper = selfTestSource.match(/function cskLabReadinessCheck\(\)\s*\{[\s\S]*?\n\}/);
assert.ok(readinessWrapper, 'readiness wrapper must be available in Apps Script function dropdown');
assert.doesNotMatch(readinessWrapper[0], /setProperty|deleteProperty|generateApiToken_|setupCSKPinCredentials|rotateCSKPinCredentials/);
console.log('CSK LAB readiness dropdown wrapper is read-only.');


const readinessSource = read('LabSelfTest.gs');
assert.match(readinessSource, /typeof findRowById_ !== "function"/);
assert.doesNotMatch(readinessSource, /typeof findRowById !== "function"/);
console.log('LAB readiness handler names match Code.gs.');
 
// Existing TEST sheets can contain columns newer than this backend's FIELD_MAP.
// Updating a mapped record must preserve those unmapped values, while new rows
// should leave unknown columns blank until a supported module owns them.
const backendSandbox = {};
vm.runInNewContext(code, backendSandbox, { filename: 'apps-script-lab/Code.gs' });
const syncAreaMap = JSON.parse(JSON.stringify(backendSandbox.CSK_SYNC_PAYLOAD_AREAS_));
assert.deepEqual(Object.keys(syncAreaMap).sort(), [
  'clients', 'costings', 'finance', 'leads', 'marketingSpend', 'memory',
  'projectCosts', 'projects'
].sort());
assert.deepEqual(Object.values(syncAreaMap).sort(), [
  'Clients', 'Costings', 'Finance', 'Leads', 'Marketing_Spend', 'Memory',
  'Project_Costs', 'Projects'
].sort());
assert.ok(!Object.values(syncAreaMap).some(name => [
  'Materials', 'Cost_Sheets', 'Services', 'Purchase_Orders', 'Sales_Orders',
  'Inventory_Transactions', 'Inventory_Reservations', 'Quotations',
  'Commercial_Quotations', 'Invoices', 'Invoice_Payments'
].includes(name)));


function createFakeSheet(initialRows) {
  const rows = initialRows.map(row => row.slice());
  return {
    rows,
    getLastRow() { return rows.length; },
    getLastColumn() { return rows[0] ? rows[0].length : 0; },
    getDataRange() {
      return { getValues: () => rows.map(row => row.slice()) };
    },
    getRange(startRow, startColumn, rowCount, columnCount) {
      return {
        getValues() {
          return Array.from({ length: rowCount }, (_, r) =>
            Array.from({ length: columnCount }, (_, c) =>
              rows[startRow - 1 + r]?.[startColumn - 1 + c] ?? ''
            )
          );
        },
        setValues(values) {
          values.forEach((valueRow, r) => {
            const targetIndex = startRow - 1 + r;
            if (!rows[targetIndex]) rows[targetIndex] = [];
            valueRow.forEach((value, c) => {
              rows[targetIndex][startColumn - 1 + c] = value;
            });
          });
        }
      };
    }
  };
}

function assertUnmappedColumnsPreserved(sheetName, extraHeaders, baseItem, updatedItem, extraValues) {
  const contractHeaders = Array.from(backendSandbox.FIELD_MAP[sheetName].headers);
  const headers = contractHeaders.concat(extraHeaders);
  const existingRow = Array.from(backendSandbox.recordToRow_(sheetName, baseItem)).concat(extraValues);
  const sheet = createFakeSheet([headers, existingRow]);
  const spreadsheet = { getSheetByName: name => name === sheetName ? sheet : null };

  const updateResult = backendSandbox.mergeSheet_(spreadsheet, sheetName, [updatedItem]);
  assert.equal(updateResult.updated, 1, sheetName + ' existing record should update');
  extraValues.forEach((value, index) => {
    assert.equal(
      sheet.rows[1][contractHeaders.length + index],
      value,
      sheetName + ' extra column ' + extraHeaders[index] + ' must survive an update'
    );
  });

  const insertedItem = Object.assign({}, baseItem, { id: 'TEST-NEW-' + sheetName });
  const insertResult = backendSandbox.mergeSheet_(spreadsheet, sheetName, [insertedItem]);
  assert.equal(insertResult.inserted, 1, sheetName + ' new record should insert');
  extraHeaders.forEach((header, index) => {
    assert.equal(
      sheet.rows[2][contractHeaders.length + index],
      '',
      sheetName + ' new record should leave unmapped column ' + header + ' blank'
    );
  });
}

assertUnmappedColumnsPreserved(
  'Leads',
  ['NextFollowUp', 'LastContactAt', 'FollowUpNote'],
  {
    id: 'TEST-LEAD-1', date: '2026-11-29', name: 'Lead lama', phone: '000000000',
    source: 'QA', value: 100, status: 'new', notes: 'catatan lama', email: '',
    website: '', industry: '', pic: '', picTitle: '', linkedin: '', score: 0
  },
  {
    id: 'TEST-LEAD-1', date: '2026-11-29', name: 'Lead diperbarui', phone: '000000000',
    source: 'QA', value: 100, status: 'new', notes: 'catatan baru', email: '',
    website: '', industry: '', pic: '', picTitle: '', linkedin: '', score: 0
  },
  ['2026-12-01', '2026-11-28', 'Jadwalkan tindak lanjut']
);

assertUnmappedColumnsPreserved(
  'Projects',
  ['SuggestedPrice', 'SourceQuotationID', 'SourceInvoiceID'],
  {
    id: 'TEST-PROJECT-1', title: 'Proyek lama', client: 'Klien dummy', value: 100,
    status: 'planning', deadline: '2026-12-15', notes: 'catatan lama',
    sopChecklist: '', pic: 'Tim QA'
  },
  {
    id: 'TEST-PROJECT-1', title: 'Proyek diperbarui', client: 'Klien dummy', value: 100,
    status: 'planning', deadline: '2026-12-15', notes: 'catatan baru',
    sopChecklist: '', pic: 'Tim QA'
  },
  [250000, 'TEST-QUOTE-1', 'TEST-INVOICE-1']
);

console.log('LAB sync preserves unmapped Leads and Projects columns.');

