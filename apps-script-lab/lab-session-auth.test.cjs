'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'LabSessionAuth.gs'), 'utf8');
const properties = new Map();
const sessions = new Map();
let now = 1_800_000_000_000;
let dummyGuardCalls = 0;
let uuidCounter = 0;
let activeScriptId = "1IushkEIqi-CsKxsdx83sxs08_G5wk8rbOQ9A_eM0UF1wOKszDfYJqzB4";

const context = {
  Date: class FakeDate extends Date { static now() { return now; } },
  JSON, String, Number, Boolean, Object, Array, Math, RegExp, Error,
  Utilities: {
    DigestAlgorithm: { SHA_256: 'sha256' },
    Charset: { UTF_8: 'utf8' },
    computeDigest: (_algorithm, value) => Array.from(
      crypto.createHash('sha256').update(String(value), 'utf8').digest()
    ),
    getUuid: () => 'TEST-UUID-' + (++uuidCounter)
  },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: key => properties.has(key) ? properties.get(key) : null,
      setProperty: (key, value) => { properties.set(key, String(value)); },
      deleteProperty: key => { properties.delete(key); },
      setProperties: (values, deleteAllOthers) => {
        if (deleteAllOthers) properties.clear();
        Object.keys(values).forEach(key => properties.set(key, String(values[key])));
      },
      getProperties: () => Object.fromEntries(properties.entries())
    })
  },
  Session: { getEffectiveUser: () => ({ getEmail: () => 'owner@example.test' }) },
  ScriptApp: { getScriptId: () => activeScriptId },
  CacheService: {
    getScriptCache: () => ({
      put: (key, value, ttl) => sessions.set(key, { value: String(value), expires: now + ttl * 1000 }),
      get: key => {
        const item = sessions.get(key);
        if (!item || item.expires <= now) { sessions.delete(key); return null; }
        return item.value;
      },
      remove: key => sessions.delete(key)
    })
  },
  LockService: {
    getScriptLock: () => ({ waitLock: () => true, releaseLock: () => {} })
  },
  Logger: { log: () => {} },
  cskLabRequireDummySheet_: () => { dummyGuardCalls += 1; return { getId: () => 'TEST_ONLY' }; }
};

vm.createContext(context);
vm.runInContext(source, context);

const ownerPin = '8251'; // legacy 4-digit PIN hash must remain verifiable
const teamPin = '64192837';
const ownerSalt = 'OWNER_TEST_SALT_ONLY';
properties.set('CSK_OWNER_EMAIL', 'owner@example.test');
const teamSalt = 'TEAM_TEST_SALT_ONLY';

const setupResult = context.cskLabConfigurePinCredentialsFromWeb({ ownerEmail: 'owner@example.test', teamEmails: 'team@example.test', ownerPin, teamPin });
assert.equal(setupResult.status, 'success');
assert.equal(setupResult.ownerEmailConfigured, true);
assert.equal(setupResult.teamEmailsConfigured, 1);
assert.equal(setupResult.ownerPinHashConfigured, true);
assert.equal(setupResult.teamPinHashConfigured, true);
assert.equal(properties.get('CSK_OWNER_EMAIL'), 'owner@example.test', 'existing Owner email must be preserved');
assert.equal(properties.get('CSK_TEAM_EMAILS'), 'team@example.test');
assert.equal(properties.get('CSK_OWNER_PIN_HASH'), context.cskLabHashPin_(ownerPin, properties.get('CSK_OWNER_PIN_SALT')));
assert.equal(properties.get('CSK_TEAM_PIN_HASH'), context.cskLabHashPin_(teamPin, properties.get('CSK_TEAM_PIN_SALT')));
assert.ok(![...properties.values()].includes(ownerPin), 'raw Owner PIN must never be stored');
assert.ok(![...properties.values()].includes(teamPin), 'raw Team PIN must never be stored');
const propertiesAfterSetup = new Map(properties);
activeScriptId = "NOT_THE_LAB_SCRIPT";
assert.throws(
  () => context.cskLabConfigurePinCredentialsFromWeb({ ownerEmail: 'owner@example.test', teamEmails: 'team@example.test', ownerPin, teamPin }),
  /PIN_SETUP_WRONG_LAB_PROJECT/,
  'PIN setup must refuse to write credentials from any non-LAB Apps Script project'
);
activeScriptId = "1IushkEIqi-CsKxsdx83sxs08_G5wk8rbOQ9A_eM0UF1wOKszDfYJqzB4";
assert.throws(
  () => context.cskLabConfigurePinCredentialsFromWeb({ ownerEmail: 'owner@example.test', teamEmails: 'team@example.test', ownerPin, teamPin }),
  /PIN_CREDENTIALS_ALREADY_OR_PARTIALLY_CONFIGURED/,
  're-running setup must not overwrite existing PIN credentials'
);
assert.deepEqual(new Map(properties), propertiesAfterSetup, 'existing PIN properties must remain unchanged');
assert.throws(() => context.cskLabConfigurePinCredentials(), /PIN_SETUP_USE_PRIVATE_WEB_APP/, 'editor setup must direct the owner to the mobile Web App form');
assert.throws(() => context.cskLabConfigurePinCredentialsFromWeb({ ownerEmail: 'attacker@example.test', teamEmails: 'team@example.test', ownerPin, teamPin }), /OWNER_EMAIL_MISMATCH/, 'browser cannot nominate another Owner identity');

assert.throws(
  () => context.cskLabLogin_('unknown@example.test', ownerPin, 'u'.repeat(64)),
  /LOGIN_INVALID/,
  'unknown emails must not reveal whether an account is configured'
);
assert.throws(
  () => context.cskLabLogin_('owner@example.test', '12345', 'v'.repeat(64)),
  /LOGIN_INVALID/,
  'unsupported five-digit PINs must be rejected'
);

const hashesBefore = {
  ownerSalt: properties.get('CSK_OWNER_PIN_SALT'),
  ownerHash: properties.get('CSK_OWNER_PIN_HASH'),
  teamSalt: properties.get('CSK_TEAM_PIN_SALT'),
  teamHash: properties.get('CSK_TEAM_PIN_HASH')
};

const ownerSession = 'o'.repeat(64);
let result = context.cskLabLogin_('OWNER@example.test', ownerPin, ownerSession);
assert.equal(result.status, 'success');
assert.equal(result.identity.role, 'owner');
assert.equal(context.cskLabRequireSession_(ownerSession).role, 'owner');

const teamSession = 't'.repeat(64);
result = context.cskLabLogin_('team@example.test', teamPin, teamSession);
assert.equal(result.status, 'success');
assert.equal(result.identity.role, 'team');
assert.equal(context.cskLabRequireSession_(teamSession).role, 'team');

// A durable resume ticket stores only its hash on the server and is bound to
// the verified account, role, and current PIN hash.
const resumeTicket = 'a'.repeat(64);
const resumeSession = 'b'.repeat(64);
const rotatedTicket = 'c'.repeat(64);
const resumedSession = 'd'.repeat(64);
result = context.cskLabLogin_('owner@example.test', ownerPin, resumeSession, resumeTicket);
assert.equal(result.status, 'success');
const resumeKey = context.cskLabResumeKey_(resumeTicket);
assert.ok(properties.has(resumeKey), 'server must store a hashed resume-ticket record');
assert.equal(properties.has(resumeTicket), false, 'raw resume ticket must never be a property key');
const firstResumeRecord = JSON.parse(properties.get(resumeKey));
assert.equal(firstResumeRecord.email, 'owner@example.test');
assert.equal(firstResumeRecord.role, 'owner');
assert.equal(firstResumeRecord.credentialHash, hashesBefore.ownerHash);
assert.ok(!JSON.stringify([...properties.entries()]).includes(resumeTicket), 'raw resume ticket must never be stored in Script Properties');
const firstAbsoluteExpiry = firstResumeRecord.absoluteExpiresAt;
const firstIdleExpiry = firstResumeRecord.expiresAt;
now += 5 * 60 * 1000;
assert.equal(context.cskLabRequireSession_(resumeSession).role, 'owner');
const touchedRecord = JSON.parse(properties.get(resumeKey));
assert.ok(touchedRecord.expiresAt > firstIdleExpiry, 'valid activity must slide the durable idle expiry');
assert.equal(touchedRecord.absoluteExpiresAt, firstAbsoluteExpiry, 'sliding activity must not extend the 12-hour absolute limit');

result = context.cskLabResumeSession_(resumeTicket, resumedSession, rotatedTicket);
assert.equal(result.status, 'success');
assert.equal(result.identity.role, 'owner');
assert.equal(properties.has(resumeKey), false, 'successful resume must consume the previous ticket');
const rotatedKey = context.cskLabResumeKey_(rotatedTicket);
assert.ok(properties.has(rotatedKey), 'successful resume must save the next ticket hash');
assert.equal(context.cskLabRequireSession_(resumedSession).role, 'owner');
assert.throws(
  () => context.cskLabResumeSession_(resumeTicket, 'x'.repeat(64), 'y'.repeat(64)),
  /RESUME_INVALID/,
  'a consumed ticket must not be replayable'
);
assert.equal(context.cskLabLogout_(resumedSession, rotatedTicket).status, 'success');
assert.equal(properties.has(rotatedKey), false, 'logout must revoke the durable ticket');
assert.throws(() => context.cskLabRequireSession_(resumedSession), /SESSION_EXPIRED/);

// Team resume restores Team identity; no browser-supplied role is involved.
const teamResumeTicket = 'm'.repeat(64);
const teamResumeSession = 'n'.repeat(64);
const teamRotatedTicket = 'p'.repeat(64);
result = context.cskLabLogin_('team@example.test', teamPin, teamResumeSession, teamResumeTicket);
assert.equal(result.identity.role, 'team');
result = context.cskLabResumeSession_(teamResumeTicket, 'q'.repeat(64), teamRotatedTicket);
assert.equal(result.identity.role, 'team');
assert.equal(result.identity.email, 'team@example.test');

// Logout can revoke the durable ticket even if CacheService has evicted access state.
const orphanTicket = 's'.repeat(64);
const orphanSession = 'u'.repeat(64);
context.cskLabLogin_('owner@example.test', ownerPin, orphanSession, orphanTicket);
sessions.delete(context.cskLabSessionKey_(orphanSession));
assert.equal(context.cskLabLogout_('', orphanTicket).status, 'success');
assert.equal(properties.has(context.cskLabResumeKey_(orphanTicket)), false);

// Changing the PIN hash invalidates a resume ticket without changing the saved PIN setup.
const revokedTicket = 'v'.repeat(64);
context.cskLabLogin_('owner@example.test', ownerPin, 'w'.repeat(64), revokedTicket);
properties.set('CSK_OWNER_PIN_HASH', 'changed-credential-hash');
assert.throws(
  () => context.cskLabResumeSession_(revokedTicket, 'z'.repeat(64), '1'.repeat(64)),
  /SESSION_REVOKED/,
  'resume tickets must be revoked after the Owner PIN hash changes'
);
assert.equal(properties.has(context.cskLabResumeKey_(revokedTicket)), false);
properties.set('CSK_OWNER_PIN_HASH', hashesBefore.ownerHash);

// A resume ticket expires after 30 minutes without activity.
const idleTicket = '2'.repeat(64);
context.cskLabLogin_('owner@example.test', ownerPin, '3'.repeat(64), idleTicket);
now += 30 * 60 * 1000 + 1;
assert.throws(
  () => context.cskLabResumeSession_(idleTicket, '4'.repeat(64), '5'.repeat(64)),
  /SESSION_EXPIRED/
);
assert.equal(properties.has(context.cskLabResumeKey_(idleTicket)), false);

assert.throws(
  () => context.cskLabRequireSession_('bad-session'),
  /AUTH_REQUIRED/,
  'session IDs must be high-entropy opaque values'
);

const revokedSession = 'r'.repeat(64);
context.cskLabLogin_('owner@example.test', ownerPin, revokedSession);
properties.set('CSK_OWNER_PIN_HASH', 'changed-credential-hash');
assert.throws(
  () => context.cskLabRequireSession_(revokedSession),
  /SESSION_REVOKED/,
  'a changed PIN hash must revoke existing sessions'
);
properties.set('CSK_OWNER_PIN_HASH', hashesBefore.ownerHash);

const logoutSession = 'l'.repeat(64);
context.cskLabLogin_('owner@example.test', ownerPin, logoutSession);
assert.equal(context.cskLabLogout_(logoutSession).status, 'success');
assert.throws(() => context.cskLabRequireSession_(logoutSession), /SESSION_EXPIRED/);

const expirySession = 'e'.repeat(64);
context.cskLabLogin_('owner@example.test', ownerPin, expirySession);
now += 30 * 60 * 1000 + 1;
assert.throws(() => context.cskLabRequireSession_(expirySession), /SESSION_EXPIRED/);

for (let i = 0; i < 5; i++) {
  assert.throws(
    () => context.cskLabLogin_('team@example.test', '00000000', 'f'.repeat(64)),
    i === 4 ? /LOGIN_LOCKED_15_MIN/ : /LOGIN_INVALID/
  );
}
assert.throws(
  () => context.cskLabLogin_('team@example.test', teamPin, 't'.repeat(64)),
  /LOGIN_LOCKED_15_MIN/,
  'five failed attempts must lock the account for 15 minutes'
);

assert.deepEqual({
  ownerSalt: properties.get('CSK_OWNER_PIN_SALT'),
  ownerHash: properties.get('CSK_OWNER_PIN_HASH'),
  teamSalt: properties.get('CSK_TEAM_PIN_SALT'),
  teamHash: properties.get('CSK_TEAM_PIN_HASH')
}, hashesBefore, 'login/session tests must not reset or rotate PIN credentials');
assert.ok(dummyGuardCalls >= 1, 'login must verify the exact TEST spreadsheet guard');

console.log('CSK LAB PIN session authentication tests passed (Owner, Team, expiry, revoke, lockout, no PIN mutation).');
