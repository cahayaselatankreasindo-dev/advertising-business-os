'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCredentialJson, normalizeCredentialStore } = require('./prepare-clasp-auth.cjs');

const credential = {
  type: 'authorized_user',
  client_id: 'client-id-placeholder',
  client_secret: 'client-secret-placeholder',
  refresh_token: 'refresh-token-placeholder',
};

test('accepts current clasp tokens.default format', () => {
  const input = { tokens: { default: credential } };
  const result = normalizeCredentialStore(input);
  assert.equal(result.store.tokens.default.refresh_token, credential.refresh_token);
  assert.match(result.note, /tokens.default/);
});

test('maps a single named clasp account to default', () => {
  const result = normalizeCredentialStore({ tokens: { 'other-label': credential } });
  assert.deepEqual(result.store.tokens.default, credential);
});

test('selects the configured account when multiple named accounts exist', () => {
  const second = { ...credential, refresh_token: 'another-refresh-token' };
  const result = normalizeCredentialStore({
    tokens: {
      'Cahayaselatankreasindo@gmail.com': credential,
      'another-account': second,
    },
  });
  assert.deepEqual(result.store.tokens.default, credential);
});

test('rejects multiple named accounts when no configured account matches', () => {
  assert.throws(
    () => normalizeCredentialStore({
      tokens: { accountA: credential, accountB: { ...credential } },
    }),
    /Tentukan CLASP_USER_KEY/,
  );
});

test('accepts legacy local clasp format', () => {
  const result = normalizeCredentialStore({
    token: { access_token: 'access', refresh_token: 'refresh' },
    oauth2ClientSettings: { clientId: 'id', clientSecret: 'secret' },
    isLocalCreds: true,
  });
  assert.match(result.note, /lama: token/);
});

test('accepts legacy global clasp format', () => {
  const result = normalizeCredentialStore({
    access_token: 'access',
    refresh_token: 'refresh',
    token_type: 'Bearer',
  });
  assert.match(result.note, /global lama/);
});

test('accepts JSON copied as a JSON-encoded string', () => {
  const raw = JSON.stringify(JSON.stringify({ tokens: { default: credential } }));
  const parsed = parseCredentialJson(raw);
  assert.deepEqual(parsed.tokens.default, credential);
});

test('rejects a Google OAuth client download instead of a clasp session file', () => {
  assert.throws(
    () => normalizeCredentialStore({ installed: { client_id: 'id', client_secret: 'secret' } }),
    /bukan file sesi clasp/,
  );
});
test('clearly identifies a project .clasp.json mistakenly stored as credentials', () => {
  assert.throws(
    () => normalizeCredentialStore({ rootDir: '.', scriptId: 'lab-script-id' }),
    /berisi konfigurasi proyek \.clasp\.json.*bukan kredensial login.*\.clasprc\.json/,
  );
});
