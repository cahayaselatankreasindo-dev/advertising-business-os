/* CSK Business OS: authenticated client gate and role-aware data handling.
 * The backend remains authoritative. This file never stores a PIN or session ID.
 */
(function () {
  'use strict';

  var OWNER_EMAIL = 'cahayaselatankreasindo@gmail.com';
  var TEAM_EMAIL = 'zefdas@gmail.com';
  var OWNER_KEY = 'csk_business_os_db_owner';
  var TEAM_KEY = 'csk_business_os_db_team';
  var URL_KEY = 'csk_gas_url';
  var DEFAULT_BACKEND_URL = 'https://script.google.com/macros/s/AKfycbxDW7mfI4QjTXLtaYBFycTZD8dtKmjC0ML831hngmz1y2idtC_uab7BcguifJhK2AMzvA/exec';
  var SESSION_TTL_LABEL = 'Sesi aktif · berakhir setelah 30 menit tidak ada aktivitas';
  var sessionId = '';
  var identity = null;
  var ready = false;
  var legacyOwnerCache = null;
  var originalLoadDB = window.loadDB;
  var originalNav = window.nav;
  var originalImportData = window.importData;
  var syncTimer = null;
  var syncRunning = false;
  var syncQueued = false;

  function safeLocalGet(key) {
    try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
  }
  function safeLocalSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { console.warn('CSK local storage unavailable:', e); }
  }
  function enforceBackendUrl() {
    var fixedUrl = DEFAULT_BACKEND_URL;
    safeLocalSet(URL_KEY, fixedUrl);
    if (typeof db !== 'undefined') {
      db.settings = db.settings || {};
      db.settings.googleSheetUrl = fixedUrl;
    }
    var loginField = document.getElementById('csk-backend-url');
    if (loginField) {
      loginField.value = fixedUrl;
      loginField.readOnly = true;
      loginField.setAttribute('readonly', 'readonly');
      loginField.setAttribute('aria-readonly', 'true');
    }
    var settingsField = document.getElementById('setting-google-url');
    if (settingsField) {
      settingsField.value = fixedUrl;
      settingsField.readOnly = true;
      settingsField.setAttribute('readonly', 'readonly');
      settingsField.setAttribute('aria-readonly', 'true');
    }
    return fixedUrl;
  }
  function apiUrl() {
    return enforceBackendUrl();
  }
  function validApiUrl(value) {
    try {
      var u = new URL(String(value || '').trim());
      return u.protocol === 'https:' && u.hostname === 'script.google.com' &&
        /^\/macros\/s\/[^/]+\/exec\/?$/.test(u.pathname);
    } catch (e) { return false; }
  }
  function randomSessionId() {
    if (!window.crypto || !window.crypto.getRandomValues) throw new Error('Browser tidak mendukung secure random. Gunakan Chrome/Edge versi terbaru.');
    var bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    var binary = '';
    bytes.forEach(function (b) { binary += String.fromCharCode(b); });
    return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }
  function status(message, isError) {
    var el = document.getElementById('csk-auth-status');
    if (el) {
      el.textContent = message;
      el.style.color = isError ? '#b91c1c' : '#64748b';
    }
  }
  function ensureGate() {
    var gate = document.getElementById('csk-auth-gate');
    if (gate) return gate;
    var style = document.createElement('style');
    style.id = 'csk-auth-styles';
    style.textContent = '#csk-auth-gate{position:fixed;inset:0;z-index:99999;background:rgba(11,11,11,.72);backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:20px}#csk-auth-card{width:100%;max-width:420px;background:#F8F7F4;color:#0B0B0B;border:1px solid rgba(255,255,255,.3);border-radius:22px;padding:30px;box-shadow:0 28px 90px rgba(0,0,0,.28)}#csk-auth-card .csk-auth-mark{display:inline-flex;align-items:center;gap:8px;color:#4B4B4B;font:700 10px/1 Montserrat,Arial,sans-serif;letter-spacing:.16em;text-transform:uppercase}#csk-auth-card .csk-auth-mark:before{content:"";width:8px;height:8px;border-radius:50%;background:#FF8A3D}#csk-auth-card h1{font:700 25px/1.2 Montserrat,Arial,sans-serif;letter-spacing:-.04em;margin:14px 0 8px}#csk-auth-card .csk-auth-intro{font:400 13px/1.6 Montserrat,Arial,sans-serif;color:#666;margin:0 0 24px}#csk-auth-card label{display:block;font:700 11px/1.4 Montserrat,Arial,sans-serif;color:#4B4B4B;margin:15px 0 7px}#csk-auth-card input{width:100%;min-height:46px;box-sizing:border-box;border:1px solid #DEDCD6;background:#fff;color:#0B0B0B;border-radius:10px;padding:11px 13px;font:500 13px Montserrat,Arial,sans-serif;outline:none}#csk-auth-card input:focus{border-color:#FF8A3D;box-shadow:0 0 0 3px rgba(255,138,61,.15)}#csk-auth-card input[readonly]{background:#F0EEE9;color:#777;cursor:not-allowed}#csk-auth-card button{border-radius:10px;min-height:46px;padding:11px 14px;font:700 12px Montserrat,Arial,sans-serif;cursor:pointer}#csk-auth-login{background:#0B0B0B;color:#fff;width:100%;margin-top:18px}#csk-auth-login:hover{background:#333}#csk-auth-login:disabled{opacity:.6;cursor:wait}#csk-backend-details{margin-top:18px;border-top:1px solid #E5E2DC;padding-top:12px}#csk-backend-details summary{font:700 11px Montserrat,Arial,sans-serif;color:#4B4B4B;cursor:pointer;list-style:none}#csk-backend-details summary::-webkit-details-marker{display:none}#csk-backend-details summary:after{content:"+";float:right;font-size:16px;color:#FF8A3D}#csk-backend-details[open] summary:after{content:"−"}#csk-backend-details input{min-height:36px;font-size:10px}#csk-backend-details p{font:400 10px/1.5 Montserrat,Arial,sans-serif;color:#777;margin:8px 0 0}#csk-auth-status{min-height:18px;font:500 11px/1.5 Montserrat,Arial,sans-serif;color:#666;margin:12px 0 0}#csk-auth-card .csk-auth-foot{font:400 10px/1.55 Montserrat,Arial,sans-serif;color:#888;margin:16px 0 0}#csk-session-badge{position:fixed;right:12px;top:12px;z-index:1000;display:flex;align-items:center;gap:8px;background:#0B0B0B;color:#fff;border:1px solid #333;border-radius:999px;padding:7px 10px;font:600 10px Montserrat,Arial,sans-serif;box-shadow:0 4px 18px rgba(15,23,42,.18)}#csk-session-badge button{background:#FF8A3D;color:#0B0B0B;border-radius:999px;padding:5px 10px;font:700 10px Montserrat,Arial,sans-serif}';
    document.head.appendChild(style);
    gate = document.createElement('div');
    gate.id = 'csk-auth-gate';
    gate.innerHTML = '<div id="csk-auth-card"><div class="csk-auth-mark">Production partner · CSK</div><h1>Masuk ke Business OS</h1><p class="csk-auth-intro">Kelola prospek, proyek, produksi, dan keuangan dalam satu ruang kerja.</p><label for="csk-login-email">Email akun</label><input id="csk-login-email" type="email" autocomplete="username" placeholder="nama@email.com"><label for="csk-login-pin">PIN akses</label><input id="csk-login-pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="12" autocomplete="current-password" placeholder="Masukkan PIN 8–12 digit"><button id="csk-auth-login" type="button">Masuk</button><details id="csk-backend-details"><summary>Koneksi Backend (Terkunci)</summary><label for="csk-backend-url">Google Apps Script · deployment aktif</label><input id="csk-backend-url" type="url" readonly aria-readonly="true" tabindex="-1"><p>Endpoint ini dikelola melalui rilis aplikasi. Pengguna tidak perlu mengubahnya.</p></details><p id="csk-auth-status">Gunakan email terdaftar dan PIN pribadi.</p><p class="csk-auth-foot">Akses Tim dibatasi pada modul operasional. Data keuangan dan pengaturan Owner diverifikasi di server.</p></div>';
    document.body.appendChild(gate);
    enforceBackendUrl();
    var login = document.getElementById('csk-auth-login');
    if (login) login.addEventListener('click', loginWithPin);
    var pin = document.getElementById('csk-login-pin');
    if (pin) pin.addEventListener('keydown', function (e) { if (e.key === 'Enter') loginWithPin(); });
    return gate;
  }
  function resetDb() {
    if (typeof db === 'undefined') return;
    ['leads','clients','projects','finance','memory','marketingSpend','materials','suppliers','costSheets','legacyCostings','projectCosts','services','purchaseOrders','quotationSnapshots','quotations','invoices','invoicePayments','projectActualCosts'].forEach(function (key) { db[key] = []; });
    db.settings = { googleSheetUrl: apiUrl(), lastSync: '', lastSyncError: '' };
    db.role = 'team';
  }
  function mergeById(cloudRows, localRows) {
    var map = new Map();
    (cloudRows || []).forEach(function (row) { if (row && row.id !== undefined && row.id !== null) map.set(String(row.id), row); });
    (localRows || []).forEach(function (row) { if (row && row.id !== undefined && row.id !== null) map.set(String(row.id), row); });
    return Array.from(map.values());
  }
  function setLegacyReadOnlyCollections(data) {
    if (typeof db === 'undefined') return;
    var owner = !!(identity && identity.role === 'owner');
    db.legacyCostings = owner && Array.isArray(data && data.legacyCostings) ? data.legacyCostings : [];
    db.projectCosts = owner && Array.isArray(data && data.projectCosts) ? data.projectCosts : [];
  }

  function readSaved(key) {
    try {
      var value = JSON.parse(safeLocalGet(key) || '{}');
      return value && typeof value === 'object' ? value : {};
    } catch (e) { return {}; }
  }
  function saveScoped() {
    if (!ready || typeof db === 'undefined') return;
    db.settings = db.settings || {};
    db.role = identity.role;
    if (identity.role === 'owner') {
      // Owner collections are not persisted in browser storage. Google Sheets is the source of truth.
      // Keep only an in-memory recovery copy until the server confirms synchronization.
      try { legacyOwnerCache = JSON.parse(JSON.stringify(db)); } catch (e) { legacyOwnerCache = null; }
      // Keep legacy browser data until the cloud write is read back and verified.
      // Removing it before verification can permanently lose data on refresh/login failure.
    } else {
      safeLocalSet(TEAM_KEY, JSON.stringify({ leads: db.leads || [], clients: db.clients || [], projects: db.projects || [] }));
    }
  }
  async function post(payload) {
    var url = apiUrl();
    if (!url || !sessionId) throw new Error('URL backend atau sesi belum tersedia.');
    await fetch(url, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({}, payload, { sessionId: sessionId }))
    });
    return { submitted: true };
  }
  async function get(action) {
    var url = apiUrl();
    if (!url || !sessionId) throw new Error('URL backend atau sesi belum tersedia.');
    var target = new URL(url);
    target.searchParams.set('sessionId', sessionId);
    if (action) target.searchParams.set('action', action);
    var response = await fetch(target.toString(), { cache: 'no-store' });
    if (!response.ok) throw new Error('Backend tidak merespons (' + response.status + ').');
    var json = await response.json();
    if (json.status !== 'success') throw new Error(json.code || json.message || 'Permintaan ditolak.');
    return json;
  }
  function collectionsForRole() {
    if (identity.role === 'team') return ['leads','clients','projects'];
    return ['leads','clients','projects','finance','memory','marketingSpend','materials','costSheets','services','purchaseOrders','quotationSnapshots','quotations','invoices','suppliers','projectActualCosts'];
  }
  function makeSyncPayload() {
    var payload = { action: 'sync_all' };
    collectionsForRole().forEach(function (key) { payload[key] = Array.isArray(db[key]) ? db[key] : []; });
    return payload;
  }
  function canonicalize(value) {
    if (Array.isArray(value)) return value.map(canonicalize);
    if (value && typeof value === 'object') {
      return Object.keys(value).sort().reduce(function (out, key) {
        out[key] = canonicalize(value[key]);
        return out;
      }, {});
    }
    return value;
  }
  function normalizeSyncValue(value, field) {
    if (value === undefined || value === null) return '';
    if (field === 'date' || field === 'deadline' || field === 'dueDate') return String(value).slice(0, 10);
    if (typeof value === 'object') return JSON.stringify(canonicalize(value));
    return String(value).trim();
  }
  async function verifySync(payload) {
    var result = await get('get_data');
    var data = result.data || {};
    var checked = [];
    collectionsForRole().forEach(function (key) {
      var expected = Array.isArray(payload[key]) ? payload[key] : [];
      var rows = Array.isArray(data[key]) ? data[key] : [];
      var cloudById = new Map(rows.filter(function (row) { return row && row.id !== undefined; }).map(function (row) { return [String(row.id), row]; }));
      expected.forEach(function (localRow) {
        if (!localRow || localRow.id === undefined || localRow.id === null) throw new Error('Verifikasi ' + key + ' gagal: ada data lokal tanpa ID.');
        var cloudRow = cloudById.get(String(localRow.id));
        if (!cloudRow) throw new Error('Verifikasi ' + key + ' gagal: ID ' + localRow.id + ' belum ditemukan di Google Sheets.');
        var ignoredFields = ['updatedAt','itemsJson','linesJson'];
        if (key === 'projectActualCosts') ignoredFields.push('createdAt');
        var fields = Object.keys(localRow).filter(function (field) {
          return localRow[field] !== undefined && ignoredFields.indexOf(field) === -1;
        });
        var mismatches = fields.filter(function (field) {
          return normalizeSyncValue(localRow[field], field) !== normalizeSyncValue(cloudRow[field], field);
        });
        if (mismatches.length) throw new Error('Verifikasi ' + key + ' gagal untuk ID ' + localRow.id + '. Nilai berbeda pada: ' + mismatches.join(', ') + '.');
      });
      checked.push(key);
    });
    return { modules: checked.length, checkedAt: data.lastSynced || new Date().toISOString() };
  }
  async function syncNow(silent) {
    if (!ready || !identity) return false;
    if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
    if (syncRunning) { syncQueued = true; return false; }
    syncRunning = true;
    var succeeded = false;
    try {
      var payload = makeSyncPayload();
      await post(payload);
      var verified = await verifySync(payload);
      db.settings.lastSync = verified.checkedAt;
      db.settings.lastSyncModules = verified.modules;
      db.settings.lastSyncError = '';
      saveScoped();
      if (identity && identity.role === 'owner') {
        legacyOwnerCache = null;
        // Retire legacy local copies only after the server read-back confirms every row.
        try { localStorage.removeItem(DB_KEY); localStorage.removeItem(OWNER_KEY); } catch (e) {}
      }
      succeeded = true;
      if (typeof updateCloudIndicator === 'function') updateCloudIndicator();
      if (!silent && typeof showToast === 'function') showToast('Sinkronisasi terverifikasi: ' + verified.modules + ' modul.');
    } catch (e) {
      if (typeof db !== 'undefined') {
        db.settings = db.settings || {};
        db.settings.lastSyncError = String(e && e.message || e);
        saveScoped();
      }
      if (typeof updateCloudIndicator === 'function') updateCloudIndicator();
      if (!silent && typeof showToast === 'function') showToast('Sinkronisasi belum terverifikasi: ' + String(e && e.message || e), true);
      if (/SESSION_EXPIRED|SESSION_REVOKED|AUTH_REQUIRED/.test(String(e && e.message || e))) lockScreen('Sesi berakhir. Silakan masuk kembali.');
    } finally {
      syncRunning = false;
      if (syncQueued) {
        syncQueued = false;
        scheduleSync(true);
      }
    }
    return succeeded;
  }
  function scheduleSync(silent) {
    if (!ready) return;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(function () { syncTimer = null; syncNow(!!silent); }, 700);
  }
  function installNavigationGuard() {
    if (typeof window.nav !== 'function' || window.nav.__cskRoleGuard) return;
    var originalNav = window.nav;
    var guardedNav = function (page) {
      if (identity && identity.role === 'team' && ['finance','marketing','analysis','memory','settings','services','purchasing','hpp','documents','business-map','project-cost-ledger'].indexOf(page) >= 0) {
        if (typeof showToast === 'function') showToast('Modul ini hanya tersedia untuk Owner.', true);
        return false;
      }
      return originalNav.apply(this, arguments);
    };
    guardedNav.__cskRoleGuard = true;
    window.nav = guardedNav;
  }

  function applyRole() {
    installNavigationGuard();
    if (!identity) return;
    var isTeam = identity.role === 'team';
    document.querySelectorAll('.pillar-finance,.pillar-marketing,.pillar-riset,.pillar-marketing-mob').forEach(function (el) {
      el.style.display = isTeam ? 'none' : '';
    });
    var ownerPages = ['finance','marketing','analysis','memory','settings','services','purchasing','hpp','documents','business-map','project-cost-ledger'];
    document.querySelectorAll('[onclick]').forEach(function (el) {
      var source = el.getAttribute('onclick') || '';
      var match = source.match(/(?:nav|mobileGo)\(['"]([^'"]+)['"]\)/);
      if (match && isTeam && ownerPages.indexOf(match[1]) >= 0) el.style.display = 'none';
    });
    ['role-select','role-select-mob'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
    var who = document.getElementById('csk-session-role');
    if (who) who.textContent = (isTeam ? 'Tim' : 'Owner') + ' · ' + identity.email;
  }
  function createSessionBadge() {
    var old = document.getElementById('csk-session-badge');
    if (old) old.remove();
    var badge = document.createElement('div');
    badge.id = 'csk-session-badge';
    badge.innerHTML = '<span id="csk-session-role"></span><button type="button" id="csk-logout-button">Keluar</button>';
    document.body.appendChild(badge);
    document.getElementById('csk-logout-button').addEventListener('click', logout);
    applyRole();
  }
  function lockScreen(message) {
    ready = false;
    identity = null;
    sessionId = '';
    resetDb();
    if (typeof renderAll === 'function') renderAll();
    var badge = document.getElementById('csk-session-badge');
    if (badge) badge.remove();
    var gate = ensureGate();
    gate.style.display = 'flex';
    var email = document.getElementById('csk-login-email');
    var pin = document.getElementById('csk-login-pin');
    if (pin) pin.value = '';
    status(message || 'Silakan masuk kembali.');
  }
  async function loginWithPin() {
    var email = (document.getElementById('csk-login-email').value || '').trim().toLowerCase();
    var pin = document.getElementById('csk-login-pin').value || '';
    var url = enforceBackendUrl();
    if (![OWNER_EMAIL, TEAM_EMAIL].includes(email)) return status('Email tidak terdaftar.', true);
    if (!/^\d{8,12}$/.test(pin)) return status('PIN harus 8-12 digit.', true);
    if (!validApiUrl(url)) return status('Konfigurasi endpoint aplikasi tidak valid. Hubungi administrator.', true);
    var button = document.getElementById('csk-auth-login');
    if (button) { button.disabled = true; button.textContent = 'Memverifikasi...'; }
    try {
      sessionId = randomSessionId();
      await fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'login', email: email, pin: pin, sessionId: sessionId })
      });
      var response = await get('get_data');
      identity = response.identity;
      if (!identity || !['owner','team'].includes(identity.role) || identity.email !== email) throw new Error('LOGIN_INVALID');

      var local = identity.role === 'owner' ? (legacyOwnerCache || {}) : readSaved(TEAM_KEY);
      var cloud = response.data || {};
      setLegacyReadOnlyCollections(cloud);
      collectionsForRole().forEach(function (collection) {
        db[collection] = mergeById(cloud[collection], local[collection]);
      });
      db.invoicePayments = identity.role === 'owner' && Array.isArray(cloud.invoicePayments) ? cloud.invoicePayments : [];
      db.settings = db.settings || {};
      db.settings.googleSheetUrl = url;
      db.settings.lastSync = cloud.lastSynced || '';
      db.settings.lastSyncError = '';
      var settingsUrlInput = document.getElementById('setting-google-url');
      if (settingsUrlInput) settingsUrlInput.value = url;
      db.role = identity.role;
      ready = true;
      saveScoped();
      applyRole();
      createSessionBadge();
      var gate = document.getElementById('csk-auth-gate');
      if (gate) gate.style.display = 'none';
      var pinInput = document.getElementById('csk-login-pin');
      if (pinInput) pinInput.value = '';
      if (typeof renderAll === 'function') renderAll();
      if (typeof initStarPicker === 'function') initStarPicker('client-star-picker');
      var syncVerified = await syncNow(true);
      if (!syncVerified) {
        status('Login berhasil, tetapi sinkronisasi belum terverifikasi. Jangan tutup atau muat ulang halaman sampai koneksi cloud pulih.', true);
      } else if (typeof showToast === 'function') {
        showToast('Login berhasil sebagai ' + (identity.role === 'owner' ? 'Owner.' : 'Tim.'));
      }
    } catch (e) {
      sessionId = '';
      identity = null;
      ready = false;
      if (typeof db !== 'undefined') resetDb();
      var msg = /LOGIN_INVALID|SESSION_EXPIRED|AUTH_REQUIRED/.test(String(e && e.message || e))
        ? 'Login gagal. Periksa email, PIN, atau konfigurasi backend.'
        : String(e && e.message || e);
      status(msg, true);
    } finally {
      if (button) { button.disabled = false; button.textContent = 'Masuk'; }
    }
  }
  async function logout() {
    var logoutRole = identity && identity.role;
    var syncSucceeded = false;
    if (ready) {
      if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
      syncSucceeded = await syncNow(true);
    }
    if (logoutRole === 'owner' && !syncSucceeded && legacyOwnerCache) {
      var proceed = confirm('Ada data Owner yang belum berhasil diverifikasi tersimpan di Google Sheets. Jika keluar sekarang, perubahan lokal yang belum tersinkron akan hilang. Tetap keluar?');
      if (!proceed) return;
      legacyOwnerCache = null;
    }
    try { if (sessionId) await post({ action: 'logout' }); } catch (e) { /* sesi lokal tetap ditutup */ }
    lockScreen('Anda sudah keluar. Masukkan email dan PIN untuk melanjutkan.');
  }
  function migrateLegacyStorage() {
    if (typeof db === 'undefined') return;
    var legacy = readSaved(DB_KEY);
    var owner = readSaved(OWNER_KEY);
    var hasLegacy = !!safeLocalGet(DB_KEY);
    var hasOwner = !!safeLocalGet(OWNER_KEY);
    var url = DEFAULT_BACKEND_URL;
    safeLocalSet(URL_KEY, url);
    if (hasLegacy || hasOwner) {
      var merged = Object.assign({}, legacy, owner);
      ['leads','clients','projects','finance','memory','marketingSpend','materials','costSheets','services','purchaseOrders','quotationSnapshots','quotations','invoices'].forEach(function (key) {
        merged[key] = mergeById(legacy[key], owner[key]);
      });
      merged.settings = Object.assign({}, legacy.settings || {}, owner.settings || {});
      merged.settings = merged.settings || {};
      merged.settings.googleSheetUrl = DEFAULT_BACKEND_URL;
      delete merged.settings.apiToken;
      // Preserve the original browser copy until a verified Owner sync succeeds.
      // A failed login, refresh, or network interruption must not destroy the only copy.
      legacyOwnerCache = merged;
    }
    resetDb();
    enforceBackendUrl();
  }

  // The main application loads its legacy local database on DOMContentLoaded.
  // Wrap that call so the owner data is migrated, then clear memory before login.
  if (typeof originalLoadDB === 'function') {
    window.loadDB = function () {
      originalLoadDB();
      migrateLegacyStorage();
    };
  }

  window.nav = function (page) {
    if (!ready || !identity) {
      status('Login diperlukan.');
      return false;
    }
    if (identity.role === 'team' && ['finance','marketing','analysis','memory','settings','services','purchasing','hpp','documents','business-map','project-cost-ledger'].indexOf(page) >= 0) {
      if (typeof showToast === 'function') showToast('Modul ini hanya tersedia untuk Owner.', true);
      return false;
    }
    return typeof originalNav === 'function' ? originalNav(page) : false;
  };
  window.onRoleChange = function () {
    if (typeof showToast === 'function') showToast('Hak akses ditentukan oleh akun yang berhasil login.', true);
    applyRole();
  };
  window.saveDB = function (skipCloudSync) {
    if (!ready) return;
    saveScoped();
    if (!skipCloudSync) scheduleSync(true);
    if (typeof renderAll === 'function') renderAll();
  };
  window.syncWithGoogle = function (silent) { return syncNow(!!silent); };
  window.pullAndMerge = async function () {
    if (!ready) return;
    try {
      var response = await get('get_data');
      var cloud = response.data || {};
      setLegacyReadOnlyCollections(cloud);
      collectionsForRole().forEach(function (key) { db[key] = mergeById(cloud[key], db[key]); });
      db.invoicePayments = identity.role === 'owner' && Array.isArray(cloud.invoicePayments) ? cloud.invoicePayments : [];
      db.settings.lastSync = cloud.lastSynced || new Date().toISOString();
      db.settings.lastSyncError = '';
      saveScoped();
      if (typeof renderAll === 'function') renderAll();
      if (typeof updateCloudIndicator === 'function') updateCloudIndicator();
    } catch (e) {
      console.warn('CSK pullAndMerge failed:', e);
      if (/SESSION_EXPIRED|SESSION_REVOKED|AUTH_REQUIRED/.test(String(e && e.message || e))) lockScreen('Sesi berakhir. Silakan masuk kembali.');
    }
  };
  window.pullData = async function () {
    if (!ready) return;
    if (typeof showToast === 'function') showToast('Menggabungkan data cloud dengan data lokal; data lama tidak ditimpa.');
    await window.pullAndMerge();
    if (typeof showToast === 'function') showToast('Data cloud dan lokal selesai digabungkan.');
  };
  window.deleteOnCloud = async function (sheet, id) {
    if (!ready || !identity) return false;
    if (identity.role !== 'owner') {
      if (typeof showToast === 'function') showToast('Penghapusan data hanya dapat dilakukan oleh Owner.', true);
      return false;
    }
    try {
      await post({ action: 'delete', sheet: sheet, id: id });
      var response = await get('get_data');
      var rows = response.data && response.data[({Leads:'leads',Clients:'clients',Projects:'projects',Finance:'finance',Memory:'memory',Marketing_Spend:'marketingSpend',Materials:'materials',Cost_Sheets:'costSheets',Services:'services',Purchase_Orders:'purchaseOrders',Quotations:'quotationSnapshots',Commercial_Quotations:'quotations',Invoices:'invoices',Project_Actual_Costs:'projectActualCosts'})[sheet]];
      if (!Array.isArray(rows)) throw new Error('Data penghapusan tidak dapat diverifikasi.');
      if (rows.some(function (row) { return String(row.id) === String(id); })) throw new Error('Penghapusan belum terverifikasi.');
      return true;
    } catch (e) {
      console.warn('CSK cloud delete failed:', e);
      if (typeof showToast === 'function') showToast('Penghapusan cloud belum terverifikasi: ' + String(e && e.message || e), true);
      return false;
    }
  };
  window.saveGoogleUrl = function () {
    enforceBackendUrl();
    if (typeof showToast === 'function') showToast('Endpoint backend dikunci oleh konfigurasi aplikasi.');
    return DEFAULT_BACKEND_URL;
  };
  if (typeof originalImportData === 'function') {
    window.importData = function (event) {
      if (!ready || identity.role !== 'owner') {
        if (typeof showToast === 'function') showToast('Pemulihan database hanya dapat dilakukan oleh Owner.', true);
        return;
      }
      return originalImportData(event);
    };
  }

  async function recordInvoicePayment(payment) {
    if (!ready || !identity) throw new Error('AUTH_REQUIRED');
    if (identity.role !== 'owner') throw new Error('FORBIDDEN_PAYMENT_WRITE');
    if (!payment || !payment.id || !payment.invoiceId) throw new Error('PAYMENT_REQUIRED');
    if (syncRunning) throw new Error('SYNC_IN_PROGRESS_TRY_AGAIN');
    var synced = await syncNow(true);
    if (!synced) throw new Error('INVOICE_SYNC_REQUIRED_BEFORE_PAYMENT');
    await post({ action: 'record_invoice_payment', payment: payment });
    var response = await get('get_data');
    var cloud = response.data || {};
    var paymentRows = Array.isArray(cloud.invoicePayments) ? cloud.invoicePayments : [];
    var financeRows = Array.isArray(cloud.finance) ? cloud.finance : [];
    var stored = paymentRows.find(function(x) { return String(x.id) === String(payment.id); });
    var financeId = 'FIN-PAY-' + String(payment.id);
    var finance = financeRows.find(function(x) { return String(x.id) === financeId; });
    if (!stored || !finance ||
        String(stored.invoiceId) !== String(payment.invoiceId) ||
        Number(stored.amount) !== Number(payment.amount) ||
        String(stored.paymentDate) !== String(payment.paymentDate) ||
        String(stored.paymentType) !== String(payment.paymentType) ||
        String(stored.method) !== String(payment.method) ||
        Number(finance.amount) !== Number(payment.amount) ||
        String(finance.type).toLowerCase() !== 'income') {
      throw new Error('PAYMENT_NOT_VERIFIED_CHECK_AND_RETRY');
    }
    db.invoicePayments = paymentRows;
    db.finance = financeRows;
    db.invoices = Array.isArray(cloud.invoices) ? cloud.invoices : db.invoices;
    saveScoped();
    if (typeof renderAll === 'function') renderAll();
    if (typeof updateCloudIndicator === 'function') updateCloudIndicator();
    return { payment: stored, finance: finance };
  }

  window.CSKAuth = {
    isReady: function () { return ready; },
    getIdentity: function () { return identity ? { email: identity.email, role: identity.role } : null; },
    logout: logout,
    sync: function (silent) { return syncNow(!!silent); },
    pull: function () { return window.pullAndMerge(); },
    deleteRecord: function (sheet, id) { return window.deleteOnCloud(sheet, id); },
    getData: function () { return get('get_data'); },
    getBackendUrl: function () { return enforceBackendUrl(); },
    recordInvoicePayment: recordInvoicePayment
  };

  // Warn before leaving while Owner changes or a legacy migration still await verified cloud sync.
  window.addEventListener('beforeunload', function (event) {
    if (!ready || !identity || identity.role !== 'owner') return;
    if (!legacyOwnerCache && !syncTimer && !syncRunning && !syncQueued) return;
    event.preventDefault();
    event.returnValue = '';
  });

  // Gate is inserted before the application becomes interactive.
  installNavigationGuard();
  ensureGate();
  var initialUrl = enforceBackendUrl();
  var urlField = document.getElementById('csk-backend-url');
  if (urlField) urlField.value = initialUrl;
  var emailField = document.getElementById('csk-login-email');
  if (emailField) emailField.value = OWNER_EMAIL;
  document.addEventListener('DOMContentLoaded', function () {
    enforceBackendUrl();
  });
})();