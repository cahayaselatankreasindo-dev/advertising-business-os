#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function parseCredentialJson(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error('CLASPRC_JSON kosong atau bukan teks JSON.');
  }

  let value = raw.replace(/^\uFEFF/, '').trim();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let parsed;
    try {
      parsed = JSON.parse(value);
    } catch {
      throw new Error('CLASPRC_JSON bukan JSON clasp yang valid. Pastikan secret berisi isi file .clasprc.json, bukan nama file atau OAuth Client JSON.');
    }

    if (typeof parsed !== 'string') {
      if (
        parsed &&
        typeof parsed === 'object' &&
        typeof parsed.CLASPRC_JSON === 'string' &&
        !parsed.tokens &&
        !parsed.token &&
        !parsed.access_token
      ) {
        value = parsed.CLASPRC_JSON.trim();
        continue;
      }
      return parsed;
    }

    value = parsed.trim();
  }

  throw new Error('CLASPRC_JSON terlalu banyak lapisan encoding. Berikan isi .clasprc.json secara langsung.');
}

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeCredentialStore(input, preferredUserKey = 'Cahayaselatankreasindo@gmail.com') {
  if (!isRecord(input)) {
    throw new Error('Format .clasprc.json tidak dikenali: akar JSON harus berupa object.');
  }

  const store = structuredClone(input);

  if (isRecord(store.tokens)) {
    if (isRecord(store.tokens.default)) {
      return { store, note: 'format clasp modern: tokens.default' };
    }

    const entries = Object.entries(store.tokens).filter(([, value]) => isRecord(value));
    const matching = preferredUserKey
      ? entries.filter(([key]) => key.toLowerCase() === preferredUserKey.toLowerCase())
      : [];

    if (matching.length === 1) {
      store.tokens.default = matching[0][1];
      return { store, note: 'akun bernama dipetakan ke default' };
    }

    if (entries.length === 1) {
      store.tokens.default = entries[0][1];
      return { store, note: 'satu akun bernama dipetakan ke default' };
    }

    if (entries.length > 1) {
      const labels = entries.map(([key]) => key).join(', ');
      throw new Error(`Ada beberapa akun clasp tetapi tidak ada tokens.default. Label yang tersedia: ${labels}. Tentukan CLASP_USER_KEY yang benar.`);
    }
  }

  if (isRecord(store.token) && isRecord(store.oauth2ClientSettings)) {
    return { store, note: 'format clasp lama: token + oauth2ClientSettings' };
  }

  if (typeof store.access_token === 'string' && store.access_token) {
    return { store, note: 'format clasp global lama' };
  }

  if (typeof store.scriptId === 'string' && typeof store.rootDir === 'string') {
    throw new Error('Secret CLASPRC_JSON berisi konfigurasi proyek .clasp.json (rootDir/scriptId), bukan kredensial login. Ganti isi secret dengan seluruh isi file .clasprc.json dari akun Google yang berwenang. Jangan gunakan .clasp.json.');
  }

  const keys = Object.keys(store).sort().join(', ') || '(kosong)';
  throw new Error(`JSON berhasil dibaca, tetapi strukturnya bukan file sesi clasp yang dikenali. Field teratas: ${keys}. Gunakan seluruh isi file .clasprc.json hasil clasp login, bukan .clasp.json.`);
}

function validateCredentialFile(filePath, preferredUserKey = 'Cahayaselatankreasindo@gmail.com') {
  if (typeof filePath !== 'string' || !filePath.trim()) {
    throw new Error('Path file kredensial wajib diisi.');
  }
  let raw;
  try {
    raw = fs.readFileSync(path.resolve(filePath), 'utf8');
  } catch (error) {
    throw new Error(`Tidak bisa membaca file kredensial: ${error.message}`);
  }
  const parsed = parseCredentialJson(raw);
  const { note } = normalizeCredentialStore(parsed, preferredUserKey);
  return note;
}

function prepare() {
  const args = process.argv.slice(2);
  if (args[0] === '--validate-file') {
    const note = validateCredentialFile(args[1]);
    console.log(`Credential file valid (${note}); credential values are not printed.`);
    return;
  }

  const raw = process.env.CLASPRC_JSON;
  const parsed = parseCredentialJson(raw);
  const preferredUserKey = process.env.CLASP_USER_KEY || 'Cahayaselatankreasindo@gmail.com';
  const { store, note } = normalizeCredentialStore(parsed, preferredUserKey);
  const authPath = path.join(os.homedir(), '.clasprc.json');

  fs.writeFileSync(authPath, `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 });
  fs.chmodSync(authPath, 0o600);
  console.log(`Credential file prepared safely (${note}); values are not printed.`);
  console.log(`clasp auth file: ${authPath}`);
}

if (require.main === module) {
  try {
    prepare();
  } catch (error) {
    console.error(`Clasp credential preparation failed: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { parseCredentialJson, normalizeCredentialStore, validateCredentialFile };
