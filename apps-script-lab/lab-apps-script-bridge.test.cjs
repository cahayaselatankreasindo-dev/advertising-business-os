'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'AppsScriptBridge.html'), 'utf8');
const responses = [
  { status: 'success', identity: { email: 'owner@example.test', role: 'owner' } },
  { status: 'error', code: 'SESSION_EXPIRED', message: 'Sesi berakhir. Silakan login kembali.' },
  { status: 'success', identity: { email: 'owner@example.test', role: 'owner' } },
  { status: 'error', code: 'SESSION_REVOKED', message: 'Sesi berakhir. Silakan login kembali.' }
];
const requests = [];
const expiredCodes = [];
const run = {
  success: null,
  failure: null,
  withSuccessHandler(fn) { this.success = fn; return this; },
  withFailureHandler(fn) { this.failure = fn; return this; },
  cskLabApiRequest(payload) {
    requests.push({ method: 'api', payload });
    const result = responses.shift();
    if (this.success) this.success(result);
  },
  cskLabTinyFishRequest(payload) {
    requests.push({ method: 'tinyfish', payload });
    const result = responses.shift();
    if (this.success) this.success(result);
  }
};
const root = {
  crypto: { getRandomValues(bytes) { bytes.fill(7); return bytes; } },
  google: { script: { run } },
  CSKHandleSessionExpired(code) { expiredCodes.push(code); }
};
const context = { window: root, Uint8Array, Promise, Object, Array, String, Error, JSON };
vm.createContext(context);
vm.runInContext(source, context);

(async () => {
  const transport = root.CSKAppsScriptTransport;
  const login = await transport.login('owner@example.test', '1234');
  assert.equal(login.identity.role, 'owner');
  assert.equal(transport.hasSession(), true);
  assert.match(requests[0].payload.sessionId, /^[a-f0-9]{64}$/);

  const privateFetch = transport.createTransport();
  await assert.rejects(
    privateFetch('/ignored', { body: JSON.stringify({ action: 'read', role: 'team' }) }),
    /Sesi berakhir/
  );
  assert.equal(transport.hasSession(), false, 'expired API session must be cleared');
  assert.deepEqual(expiredCodes, ['SESSION_EXPIRED']);
  assert.equal(requests[1].payload.role, undefined, 'client-supplied role must be stripped');

  await transport.login('owner@example.test', '1234');
  const tinyFishResult = await transport.callTinyFish({ action: 'status' });
  assert.equal(tinyFishResult.code, 'SESSION_REVOKED');
  assert.equal(transport.hasSession(), false, 'revoked TinyFish session must be cleared');
  assert.deepEqual(expiredCodes, ['SESSION_EXPIRED', 'SESSION_REVOKED']);
  assert.equal(requests[3].method, 'tinyfish');

  console.log('CSK Apps Script bridge session expiry and revocation tests passed.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
