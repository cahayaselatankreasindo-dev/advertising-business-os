'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'AppsScriptBridge.html'), 'utf8');
const responses = [
  { status: 'success', identity: { email: 'owner@example.test', role: 'owner' } }, // login
  { status: 'success', identity: { email: 'owner@example.test', role: 'owner' } }, // first restore
  { status: 'error', code: 'SESSION_EXPIRED', message: 'Sesi berakhir. Silakan login kembali.' }, // access cache expired
  { status: 'success', identity: { email: 'owner@example.test', role: 'owner' } }, // restore after cache eviction
  { status: 'success' }, // TinyFish
  { status: 'success', identity: { email: 'owner@example.test', role: 'owner' } }, // second login
  { status: 'success' } // logout
];
const requests = [];
const expiredCodes = [];
const timers = new Map();
const stored = new Map();
let timerSequence = 0;
let cryptoSequence = 0;
function fakeSetTimeout(callback, delay) {
  const id = ++timerSequence;
  timers.set(id, { callback, delay });
  return id;
}
function fakeClearTimeout(id) {
  timers.delete(id);
}
const sessionStorage = {
  getItem(key) { return stored.has(key) ? stored.get(key) : null; },
  setItem(key, value) { stored.set(key, String(value)); },
  removeItem(key) { stored.delete(key); }
};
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
  crypto: {
    getRandomValues(bytes) {
      cryptoSequence += 1;
      bytes.fill(cryptoSequence);
      return bytes;
    }
  },
  sessionStorage,
  google: { script: { run } },
  CSKHandleSessionExpired(code) { expiredCodes.push(code); }
};
const context = {
  window: root, Uint8Array, Promise, Object, Array, String, Error, JSON,
  setTimeout: fakeSetTimeout,
  clearTimeout: fakeClearTimeout
};
vm.createContext(context);
vm.runInContext(source, context);

(async () => {
  const transport = root.CSKAppsScriptTransport;
  const login = await transport.login('owner@example.test', '1234');
  assert.equal(login.identity.role, 'owner');
  assert.equal(transport.hasSession(), true);
  assert.match(requests[0].payload.sessionId, /^[a-f0-9]{64}$/);
  assert.match(requests[0].payload.resumeTicket, /^[a-f0-9]{64}$/);
  assert.notEqual(requests[0].payload.sessionId, requests[0].payload.resumeTicket);
  assert.equal(timers.size, 1, 'login must arm the client inactivity timeout');
  assert.equal(Array.from(timers.values())[0].delay, 30 * 60 * 1000);
  const ticketAfterLogin = stored.get('csk_lab_resume_ticket_v1');
  assert.equal(ticketAfterLogin, requests[0].payload.resumeTicket, 'resume ticket must live in sessionStorage');

  const firstRestore = await transport.restore();
  assert.equal(firstRestore.identity.role, 'owner');
  assert.equal(requests[1].payload.action, 'resume');
  assert.equal(requests[1].payload.resumeTicket, ticketAfterLogin);
  assert.match(requests[1].payload.nextResumeTicket, /^[a-f0-9]{64}$/);
  assert.equal(transport.hasSession(), true);
  const ticketAfterFirstRestore = stored.get('csk_lab_resume_ticket_v1');
  assert.notEqual(ticketAfterFirstRestore, ticketAfterLogin, 'successful restore must rotate the browser ticket');
  assert.equal(ticketAfterFirstRestore, requests[1].payload.nextResumeTicket);

  const privateFetch = transport.createTransport();
  await assert.rejects(
    privateFetch('/ignored', { body: JSON.stringify({ action: 'read', role: 'team' }) }),
    /Sesi berakhir/
  );
  assert.equal(transport.hasSession(), false, 'expired access cache must be cleared');
  assert.equal(transport.hasResumeTicket(), true, 'unexpected access-cache expiry must preserve the resume ticket');
  assert.equal(timers.size, 0, 'server expiry must clear the client timer');
  assert.deepEqual(expiredCodes, ['SESSION_EXPIRED']);
  assert.equal(requests[2].payload.role, undefined, 'client-supplied role must be stripped');

  const recovered = await transport.restore();
  assert.equal(recovered.identity.role, 'owner');
  assert.equal(requests[3].payload.resumeTicket, ticketAfterFirstRestore);
  const ticketAfterRecovery = stored.get('csk_lab_resume_ticket_v1');
  assert.notEqual(ticketAfterRecovery, ticketAfterFirstRestore, 'recovery must rotate the previous ticket again');

  const tinyFishResult = await transport.callTinyFish({ action: 'status' });
  assert.equal(tinyFishResult.status, 'success');
  assert.equal(requests[4].method, 'tinyfish');
  assert.equal(requests[4].payload.sessionId.length, 64);

  const idleTimer = Array.from(timers.values())[0];
  assert.ok(idleTimer, 'successful server activity must arm an inactivity timer');
  idleTimer.callback();
  assert.equal(transport.hasSession(), false, '30-minute client inactivity must expire the session');
  assert.equal(transport.hasResumeTicket(), false, 'idle expiry must clear the tab-scoped resume ticket');
  assert.equal(stored.has('csk_lab_resume_ticket_v1'), false);
  assert.equal(timers.size, 0);
  assert.deepEqual(expiredCodes, ['SESSION_EXPIRED', 'SESSION_EXPIRED']);

  await transport.login('owner@example.test', '1234');
  assert.equal(transport.hasSession(), true);
  assert.equal(transport.hasResumeTicket(), true);
  const logoutResult = await transport.logout();
  assert.equal(logoutResult.status, 'success');
  assert.equal(transport.hasSession(), false, 'logout must clear the access session');
  assert.equal(transport.hasResumeTicket(), false, 'logout must clear the resume ticket');
  assert.equal(timers.size, 0, 'logout must clear the client inactivity timer');
  assert.equal(requests.at(-1).payload.action, 'logout');
  assert.ok(requests.at(-1).payload.resumeTicket, 'logout must send the durable ticket for server-side revocation');

  assert.doesNotMatch(source, /localStorage/, 'authentication material must never use localStorage');
  assert.match(source, /sessionStorage/);
  console.log('CSK Apps Script bridge login, refresh restore, rotation, idle expiry, and logout tests passed.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
