'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require('node:path').join(__dirname, 'TinyFishService.gs'), 'utf8');
const props = new Map();
const calls = [];
let mockResponse = {};
let mockCode = 200;
let now = 1700000000000;
let privateTokenBootstrapCalls = 0;
let guardReadCalls = 0;
const context = {
  Date: class FakeDate extends Date { static now() { return now; } },
  Utilities: { formatDate: () => '2026-11-04' },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: key => props.get(key) || '',
      setProperty: (key, value) => { props.set(key, String(value)); }
    })
  },
  LockService: {
    getUserLock: () => ({ tryLock: () => true, releaseLock: () => {} })
  },
  UrlFetchApp: {
    fetch: (url, options) => {
      calls.push({ url, options });
      return {
        getResponseCode: () => mockCode,
        getContentText: () => JSON.stringify(mockResponse)
      };
    }
  },
  cskLabRequireDummySheet_: () => ({}),
  cskLabEnsurePrivateToken_: () => {
    privateTokenBootstrapCalls += 1;
    throw new Error('request-time token provisioning is forbidden');
  },
  cskLabGuardRead_: () => { guardReadCalls += 1; return {}; },
  cskLabRequireSession_: sessionId => {
    if (sessionId === 'TEST_SESSION_OWNER') return { email: 'owner@example.test', role: 'owner' };
    if (sessionId === 'TEST_SESSION_TEAM') return { email: 'team@example.test', role: 'team' };
    throw new Error('SESSION_EXPIRED');
  },
  encodeURIComponent,
  JSON,
  String,
  Number,
  Array,
  Math,
  Error,
  RegExp
};
vm.createContext(context);
vm.runInContext(source, context);

function resetRate(key) { props.delete(key); now += 2000; }
function invoke(action, payload) {
  return context.cskLabTinyFishRequest(Object.assign({
    action,
    sessionId: 'TEST_SESSION_OWNER'
  }, payload || {}));
}

let result = invoke('status');
assert.equal(result.status, 'success');
assert.equal(result.configured, false);
assert.equal(JSON.stringify(result).includes('sk-tinyfish'), false);

result = invoke('search', { query: 'percetakan signage Jakarta' });
assert.equal(result.status, 'error');
assert.equal(result.code, 'TINYFISH_NOT_CONFIGURED');

const guardCallsBeforeTeam = guardReadCalls;
result = invoke('status', { sessionId: 'TEST_SESSION_TEAM' });
assert.equal(result.status, 'error');
assert.equal(result.code, 'FORBIDDEN');
assert.equal(guardReadCalls, guardCallsBeforeTeam, 'Team must be rejected before the Owner-only LAB guard');

result = invoke('status', { sessionId: '' });
assert.equal(result.status, 'error');
assert.equal(result.code, 'SESSION_EXPIRED');
assert.equal(guardReadCalls, guardCallsBeforeTeam, 'invalid sessions must be rejected before the LAB guard');

result = invoke('configure', { apiKey: 'TEST_ONLY_TINYFISH_KEY_0123456789abcdef' });
assert.equal(result.status, 'success');
assert.equal(result.keyStoredServerSide, true);
assert.doesNotMatch(JSON.stringify(result), /TEST_ONLY_TINYFISH_KEY/);
assert.equal(props.get('TINYFISH_API_KEY'), 'TEST_ONLY_TINYFISH_KEY_0123456789abcdef');

resetRate('TINYFISH_LAST_TEST_MS');
mockResponse = { query: 'CSK TinyFish connection test', results: [{ title: 'test', url: 'https://example.com' }] };
result = invoke('test');
assert.equal(result.status, 'success');
assert.equal(result.connectionOk, true);
assert.match(calls.at(-1).url, /CSK%20TinyFish%20connection%20test/);

resetRate('TINYFISH_LAST_SEARCH_MS');
mockResponse = {
  query: 'percetakan signage Jakarta',
  total_results: 1,
  results: [{ position: 1, site_name: 'Example', title: 'Vendor Signage', snippet: 'Public result', url: 'https://example.com/vendor' }]
};
result = invoke('search', { query: 'percetakan signage Jakarta' });
assert.equal(result.status, 'success');
assert.equal(result.results.length, 1);
assert.equal(result.results[0].url, 'https://example.com/vendor');
assert.equal(calls.at(-1).options.headers['X-API-Key'], 'TEST_ONLY_TINYFISH_KEY_0123456789abcdef');
assert.match(calls.at(-1).url, /location=ID&language=id/);
assert.equal(JSON.stringify(result).includes('sk-tinyfish'), false);

resetRate('TINYFISH_LAST_FETCH_MS');
mockResponse = { results: [{ url: 'https://example.com', final_url: 'https://example.com/', title: 'Example', text: 'Public content', links: [] }] };
result = invoke('fetch', { url: 'https://example.com' });
assert.equal(result.status, 'success');
assert.equal(result.text, 'Public content');

result = invoke('fetch', { url: 'http://127.0.0.1/admin' });
assert.equal(result.status, 'error');
assert.equal(result.code, 'URL_NOT_PUBLIC');

result = invoke('agent_start', { url: 'https://example.com', goal: 'Log in and submit the contact form' });
assert.equal(result.status, 'error');
assert.equal(result.code, 'READ_ONLY_GOAL_REQUIRED');
result = invoke('agent_start', { url: 'https://example.com', goal: 'Mengirim email penawaran dan mengisi formulir kontak' });
assert.equal(result.status, 'error');
assert.equal(result.code, 'READ_ONLY_GOAL_REQUIRED');

resetRate('TINYFISH_LAST_AGENT_MS');
mockResponse = { run_id: 'run_TEST_12345678' };
result = invoke('agent_start', { url: 'https://example.com', goal: 'Read the public company profile and summarize services.' });
assert.equal(result.status, 'success');
assert.equal(result.runId, 'run_TEST_12345678');
assert.equal(calls.at(-1).url, 'https://agent.tinyfish.ai/v1/automation/run-async');
assert.equal(calls.at(-1).options.headers['X-API-Key'], 'TEST_ONLY_TINYFISH_KEY_0123456789abcdef');
assert.doesNotMatch(calls.at(-1).options.payload, /TINYFISH_API_KEY|sk-tinyfish/);

for (let i = 0; i < 9; i++) context.cskTinyFishAgentDailyLimit_();
assert.throws(() => context.cskTinyFishAgentDailyLimit_(), /maksimal 10 pekerjaan per hari/);

mockResponse = { run_id: 'run_TEST_12345678', status: 'COMPLETED', result: { summary: 'Public research' }, steps: [] };
result = invoke('agent_status', { runId: 'run_TEST_12345678' });
assert.equal(result.status, 'success');
assert.equal(result.runStatus, 'COMPLETED');
assert.deepEqual(JSON.parse(JSON.stringify(result.result)), { summary: 'Public research' });

mockCode = 401;
mockResponse = { error: { code: 'INVALID_API_KEY', message: 'Do not echo secret' } };
result = invoke('search', { query: 'test' });
assert.equal(result.status, 'error');
assert.equal(result.code, 'TINYFISH_HTTP_401');
assert.doesNotMatch(result.message, /Do not echo secret|sk-tinyfish/);
assert.equal(privateTokenBootstrapCalls, 0, 'TinyFish requests must never create, migrate, or rotate API tokens');
assert.ok(guardReadCalls > 0, 'Owner requests must still pass the LAB read guard');

console.log('TinyFish server-side integration tests passed.');
