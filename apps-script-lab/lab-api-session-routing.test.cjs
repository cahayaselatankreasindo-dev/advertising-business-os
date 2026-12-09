'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8');
const match = source.match(/function cskLabApiRequest\(payload\) \{[\s\S]*?\n\}/);
assert.ok(match, 'private API bridge entry point must exist');

const calls = {
  dummyGuard: 0,
  readGuard: 0,
  login: [],
  sessions: [],
  logout: [],
  resume: [],
  posts: []
};

const context = {
  JSON,
  String,
  Object,
  Array,
  Error,
  CSK_API_PROTOCOL_VERSION: 2,
  cskLabRequireDummySheet_() {
    calls.dummyGuard += 1;
    return { id: 'TEST_ONLY' };
  },
  cskLabGuardRead_() {
    calls.readGuard += 1;
    return { id: 'TEST_ONLY' };
  },
  cskLabLogin_(email, pin, sessionId, resumeTicket) {
    calls.login.push({ email, pin, sessionId, resumeTicket });
    return { status: 'success', identity: { email, role: 'owner' } };
  },
  cskLabResumeSession_(resumeTicket, sessionId, nextResumeTicket) {
    calls.resume.push({ resumeTicket, sessionId, nextResumeTicket });
    return { status: 'success', identity: { email: 'team@example.test', role: 'team' } };
  },
  cskLabRequireSession_(sessionId) {
    calls.sessions.push(sessionId);
    if (sessionId === 'expired-session') throw new Error('SESSION_EXPIRED');
    if (sessionId === 'team-session') return { email: 'team@example.test', role: 'team' };
    if (sessionId === 'owner-session') return { email: 'owner@example.test', role: 'owner' };
    throw new Error('SESSION_INVALID');
  },
  cskLabLogout_(sessionId, resumeTicket) {
    calls.logout.push({ sessionId, resumeTicket });
    return { status: 'success', message: 'Sesi ditutup.' };
  },
  getApiTokens_() {
    return { owner: 'OWNER_INTERNAL_TOKEN_1234567890', team: 'TEAM_INTERNAL_TOKEN_1234567890' };
  },
  doPost(event) {
    const payload = JSON.parse(event.postData.contents);
    calls.posts.push(payload);
    return {
      getContent() {
        return JSON.stringify({ status: 'success', protocolVersion: 2, data: { role: payload.token.startsWith('TEAM_') ? 'team' : 'owner' } });
      }
    };
  }
};

vm.createContext(context);
vm.runInContext(match[0] + '\nthis.invokePrivateApi = cskLabApiRequest;', context);

function invoke(payload) {
  return context.invokePrivateApi(payload);
}

// Login passes credentials only to the server-side PIN verifier.
let result = invoke({
  action: 'login',
  email: 'owner@example.test',
  pin: '1234',
  sessionId: 'a'.repeat(64),
  resumeTicket: 'b'.repeat(64)
});
assert.equal(result.status, 'success');
assert.deepEqual(calls.login[0], {
  email: 'owner@example.test',
  pin: '1234',
  sessionId: 'a'.repeat(64),
  resumeTicket: 'b'.repeat(64)
});
assert.equal(calls.posts.length, 0, 'login must not call the data API');

// Resume consumes a prior opaque ticket and issues a new access session.
result = invoke({
  action: 'resume',
  resumeTicket: 'b'.repeat(64),
  sessionId: 'c'.repeat(64),
  nextResumeTicket: 'd'.repeat(64),
  role: 'owner',
  email: 'owner@example.test',
  pin: '9999'
});
assert.equal(result.status, 'success');
assert.equal(result.identity.role, 'team');
assert.deepEqual(calls.resume[0], {
  resumeTicket: 'b'.repeat(64),
  sessionId: 'c'.repeat(64),
  nextResumeTicket: 'd'.repeat(64)
});
assert.equal(calls.posts.length, 0, 'resume must not call the data API');

// A Team session must select the Team server credential, regardless of forged
// browser role, email, PIN, or bearer token fields.
result = invoke({
  action: 'read',
  sessionId: 'team-session',
  role: 'owner',
  email: 'owner@example.test',
  pin: '9999',
  token: 'FORGED_OWNER_TOKEN',
  protocolVersion: 999
});
assert.equal(result.status, 'success');
assert.equal(result.data.role, 'team');
assert.deepEqual(calls.posts.at(-1), {
  action: 'read',
  protocolVersion: 2,
  token: 'TEAM_INTERNAL_TOKEN_1234567890'
});
assert.equal(calls.posts.at(-1).role, undefined);
assert.equal(calls.posts.at(-1).email, undefined);
assert.equal(calls.posts.at(-1).pin, undefined);
assert.notEqual(calls.posts.at(-1).token, 'FORGED_OWNER_TOKEN');

// An Owner session must select the Owner server credential.
result = invoke({
  action: 'read',
  sessionId: 'owner-session',
  token: 'FORGED_TEAM_TOKEN',
  role: 'team'
});
assert.equal(result.status, 'success');
assert.equal(calls.posts.at(-1).token, 'OWNER_INTERNAL_TOKEN_1234567890');
assert.equal(calls.posts.at(-1).role, undefined);

// Expired/invalid sessions must fail before any internal API call.
const postsBeforeExpired = calls.posts.length;
result = invoke({ action: 'read', sessionId: 'expired-session' });
assert.equal(result.status, 'error');
assert.equal(result.code, 'SESSION_EXPIRED');
assert.equal(calls.posts.length, postsBeforeExpired);

// Logout revokes the durable ticket even when CacheService has lost access state.
const sessionsBeforeLogout = calls.sessions.length;
result = invoke({ action: 'logout', sessionId: 'expired-session', resumeTicket: 'e'.repeat(64) });
assert.equal(result.status, 'success');
assert.deepEqual(calls.logout, [{ sessionId: 'expired-session', resumeTicket: 'e'.repeat(64) }]);
assert.equal(calls.sessions.length, sessionsBeforeLogout, 'logout must not require a live CacheService access session');

const postsBeforeUnknown = calls.posts.length;
result = invoke({ action: 'unknown', sessionId: 'owner-session' });
assert.equal(result.status, 'error');
assert.equal(result.code, 'ACTION_NOT_ALLOWED');
assert.equal(calls.posts.length, postsBeforeUnknown);

assert.ok(calls.dummyGuard >= 6, 'every bridge request must retain the exact TEST spreadsheet guard');
assert.ok(calls.readGuard >= 6, 'every bridge request must retain the LAB token/read guard');

console.log('CSK LAB API session routing tests passed (server-derived role, credential isolation, expiry, logout, and action allowlist).');
