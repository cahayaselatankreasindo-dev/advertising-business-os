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
      }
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
