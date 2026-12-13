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
  var safeSyncEngine = null;
  var safeSyncPanel = null;
  var safeSyncRemoteSnapshot = null;

  function safeLocalGet(key) {
    try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
  }
  function safeLocalSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { console.warn('CSK local storage unavailable:', e); }
  }
  function apiUrl() {
    var fromDb = (typeof db !== 'undefined' && db.settings && db.settings.googleSheetUrl) || '';
    return String(fromDb || safeLocalGet(URL_KEY) || '').trim();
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
    style.textContent = '#csk-auth-gate{position:fixed;inset:0;z-index:99999;background:#0f172a;display:flex;align-items:center;justify-content:center;padding:20px}#csk-auth-card{width:100%;max-width:390px;background:#fff;border-radius:18px;padding:26px;box-shadow:0 24px 80px rgba(0,0,0,.35)}#csk-auth-card input{width:100%;border:1px solid #cbd5e1;border-radius:9px;padding:11px 12px;font-size:14px;outline:none}#csk-auth-card input:focus{border-color:#d97706;box-shadow:0 0 0 2px rgba(217,119,6,.15)}#csk-auth-card button{border-radius:9px;padding:11px 14px;font-weight:700}#csk-auth-login{background:#0f172a;color:#fff;width:100%}#csk-auth-save-url{background:#f1f5f9;color:#334155;width:100%;font-size:12px}#csk-auth-status{min-height:18px;font-size:12px}#csk-session-badge{position:fixed;right:12px;top:12px;z-index:1000;display:flex;align-items:center;gap:8px;background:#0f172a;color:#fff;border:1px solid #334155;border-radius:999px;padding:6px 9px;font-size:11px;box-shadow:0 4px 18px rgba(15,23,42,.18)}#csk-session-badge button{background:#f1f5f9;color:#0f172a;border-radius:999px;padding:4px 9px;font-weight:700}';
    document.head.appendChild(style);
    gate = document.createElement('div');
    gate.id = 'csk-auth-gate';
    gate.innerHTML = '<div id="csk-auth-card"><div style="font-size:20px;font-weight:800;color:#0f172a;letter-spacing:.02em">CSK BUSINESS OS</div><p style="font-size:13px;color:#64748b;margin:7px 0 20px">Masuk dengan email terdaftar dan PIN pribadi.</p><label for="csk-login-email" style="display:block;font-size:12px;font-weight:700;color:#334155;margin:0 0 5px">Email akun</label><input id="csk-login-email" type="email" autocomplete="username" placeholder="nama@email.com"><label for="csk-login-pin" style="display:block;font-size:12px;font-weight:700;color:#334155;margin:14px 0 5px">PIN (8-12 digit)</label><input id="csk-login-pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="12" autocomplete="current-password" placeholder="Masukkan PIN"><label for="csk-backend-url" style="display:block;font-size:12px;font-weight:700;color:#334155;margin:14px 0 5px">Google Apps Script Web App URL</label><input id="csk-backend-url" type="url" autocomplete="url" placeholder="https://script.google.com/macros/s/.../exec" style="font-size:11px"><button id="csk-auth-save-url" type="button" style="margin-top:8px">Simpan URL Backend</button><button id="csk-auth-login" type="button" style="margin-top:12px">Masuk</button><p id="csk-auth-status" style="margin:12px 0 0">Siapkan URL backend dan masukkan email serta PIN.</p><p style="font-size:10px;line-height:1.5;color:#94a3b8;margin:10px 0 0">Akses Tim hanya untuk Leads, Klien, dan Proyek. Data keuangan dan pengaturan Owner dibatasi di server.</p></div>';
    document.body.appendChild(gate);
    var save = document.getElementById('csk-auth-save-url');
    if (save) save.addEventListener('click', function () {
      var value = document.getElementById('csk-backend-url').value.trim();
      if (!validApiUrl(value)) return status('URL tidak valid. Gunakan URL Web App Apps Script yang berakhiran /exec.', true);
      safeLocalSet(URL_KEY, value);
      if (typeof db !== 'undefined') {
        db.settings = db.settings || {};
        db.settings.googleSheetUrl = value;
      }
      status('URL backend tersimpan di perangkat ini.');
    });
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
    if (safeSyncEngine) {
      try { safeSyncEngine.track(db, identity.role); }
      catch (error) { db.settings.lastSyncError = String(error && error.message || error); }
    }
    if (identity.role === 'owner') {
      // Keep an in-memory recovery copy until the CAS write is verified by server read-back.
      try { legacyOwnerCache = JSON.parse(JSON.stringify(db)); } catch (e) { legacyOwnerCache = null; }
    } else {
      safeLocalSet(TEAM_KEY, JSON.stringify({ leads: db.leads || [], clients: db.clients || [], projects: db.projects || [] }));
    }
    updateSafeSyncUI();
    if (typeof updateCloudIndicator === 'function') updateCloudIndicator();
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
  async function get(action, extraParams) {
    var url = apiUrl();
    if (!url || !sessionId) throw new Error('URL backend atau sesi belum tersedia.');
    var target = new URL(url);
    target.searchParams.set('sessionId', sessionId);
    if (action) target.searchParams.set('action', action);
    Object.keys(extraParams || {}).forEach(function (key) {
      if (extraParams[key] !== undefined && extraParams[key] !== null) {
        target.searchParams.set(key, String(extraParams[key]));
      }
    });
    var response = await fetch(target.toString(), { cache: 'no-store' });
    if (!response.ok) throw new Error('Backend tidak merespons (' + response.status + ').');
    var json = await response.json();
    if (json.status !== 'success') throw new Error(json.code || json.message || 'Permintaan ditolak.');
    return json;
  }
  async function getData() {
    return get('get_data');
  }
  async function compareAndSetSync(request) {
    if (!ready || !sessionId) throw new Error('AUTH_REQUIRED');
    if (!request || !request.collection || !request.expectedRevision || !request.operationId) {
      throw new Error('INVALID_SYNC_CAS_REQUEST');
    }
    await post({
      action: 'sync_compare_and_set',
      collection: request.collection,
      expectedRevision: request.expectedRevision,
      operationId: request.operationId,
      records: Array.isArray(request.records) ? request.records : [],
      deleteIds: Array.isArray(request.deleteIds) ? request.deleteIds : []
    });
    for (var attempt = 0; attempt < 16; attempt++) {
      var response = await get('sync_status', { operationId: request.operationId });
      var result = response && response.result;
      if (result && ['success', 'conflict', 'error'].indexOf(result.status) >= 0) return result;
      await new Promise(function (resolve) { setTimeout(resolve, 250); });
    }
    return { status: 'pending', operationId: request.operationId };
  }
  function collectionsForRole() {
    if (identity.role === 'team') return ['leads','clients','projects'];
    return ['leads','clients','projects','finance','memory','marketingSpend','materials','costSheets','services','purchaseOrders','quotationSnapshots','quotations','invoices','suppliers','projectActualCosts'];
  }
  async function syncNow(silent) {
    if (!ready || !identity) return false;
    if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
    if (syncRunning) { syncQueued = true; return false; }
    if (!safeSyncEngine) {
      if (typeof showToast === 'function' && !silent) showToast('Safe Sync belum dimuat. Sinkronisasi dihentikan agar data tidak ditimpa.', true);
      return false;
    }
    syncRunning = true;
    var succeeded = false;
    try {
      safeSyncEngine.track(db, identity.role);
      var result = await safeSyncEngine.flush();
      var pending = safeSyncEngine.countPending();
      if ((result.status === 'verified' || result.status === 'clean') && pending === 0) {
        if (result.verifiedAt) db.settings.lastSync = result.verifiedAt;
        db.settings.lastSyncModules = collectionsForRole().length;
        db.settings.lastSyncError = '';
        saveScoped();
        if (identity.role === 'owner') {
          legacyOwnerCache = null;
          try { localStorage.removeItem(DB_KEY); localStorage.removeItem(OWNER_KEY); } catch (e) {}
        }
        succeeded = true;
        if (typeof updateCloudIndicator === 'function') updateCloudIndicator();
        updateSafeSyncUI();
        if (!silent && typeof showToast === 'function') {
          showToast(result.status === 'verified' ? 'Safe Sync terverifikasi melalui read-back server.' : 'Tidak ada perubahan yang menunggu sinkronisasi.');
        }
      } else {
        var message = result.message || (result.status === 'conflict'
          ? 'Ada konflik perubahan cloud. Pilih data yang akan dipertahankan.'
          : pending + ' perubahan masih menunggu konfirmasi server.');
        db.settings.lastSyncError = message;
        saveScoped();
        if (result.status === 'conflict') {
          safeSyncRemoteSnapshot = await safeSyncEngine.readCloud().catch(function () { return null; });
          openSafeSyncPanel();
          await renderSafeSyncPanel(safeSyncRemoteSnapshot);
        } else if (!silent && typeof showToast === 'function') {
          showToast(message, true);
        }
        if (typeof updateCloudIndicator === 'function') updateCloudIndicator();
        updateSafeSyncUI();
      }
    } catch (e) {
      db.settings = db.settings || {};
      db.settings.lastSyncError = String(e && e.message || e);
      saveScoped();
      if (typeof updateCloudIndicator === 'function') updateCloudIndicator();
      updateSafeSyncUI();
      if (!silent && typeof showToast === 'function') showToast('Safe Sync belum terverifikasi: ' + db.settings.lastSyncError, true);
      if (/SESSION_EXPIRED|SESSION_REVOKED|AUTH_REQUIRED/.test(String(e && e.message || e))) {
        lockScreen('Sesi berakhir. Silakan masuk kembali.');
      }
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
    badge.innerHTML = '<span id="csk-session-role"></span><button type="button" id="csk-safe-sync-open">Safe Sync</button><button type="button" id="csk-logout-button">Keluar</button>';
    document.body.appendChild(badge);
    document.getElementById('csk-logout-button').addEventListener('click', logout);
    document.getElementById('csk-safe-sync-open').addEventListener('click', openSafeSyncPanel);
    createSafeSyncPanel();
    updateSafeSyncUI();
    applyRole();
  }
  function createSafeSyncPanel() {
    if (safeSyncPanel && document.body.contains(safeSyncPanel)) return safeSyncPanel;
    var style = document.getElementById('csk-safe-sync-style');
    if (!style) {
      style = document.createElement('style');
      style.id = 'csk-safe-sync-style';
      style.textContent = '#csk-safe-sync-panel{position:fixed;right:16px;bottom:76px;z-index:10050;width:min(440px,calc(100vw - 24px));max-height:72vh;overflow:auto;background:#fff;color:#172033;border:1px solid #dbe2ea;border-radius:14px;box-shadow:0 16px 48px rgba(15,23,42,.22);padding:16px;font:13px/1.45 system-ui,sans-serif}#csk-safe-sync-panel[hidden]{display:none}#csk-safe-sync-panel .csk-safe-sync-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px}#csk-safe-sync-panel .csk-safe-sync-actions{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}#csk-safe-sync-panel button{border:1px solid #cbd5e1;border-radius:8px;padding:7px 10px;background:#f8fafc;color:#172033;font-weight:600;cursor:pointer}#csk-safe-sync-panel button.primary{background:#172033;color:#fff;border-color:#172033}#csk-safe-sync-panel .csk-safe-sync-conflict{border:1px solid #e2e8f0;border-radius:10px;padding:10px;margin:10px 0}#csk-safe-sync-panel .csk-safe-sync-compare{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0}#csk-safe-sync-panel pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:140px;overflow:auto;background:#f8fafc;border-radius:7px;padding:8px;font-size:11px}#csk-safe-sync-panel .csk-safe-sync-actions button{flex:1}#csk-session-badge #csk-safe-sync-open{margin-left:8px}@media(max-width:520px){#csk-safe-sync-panel{right:8px;bottom:72px;width:calc(100vw - 16px);max-height:68vh}#csk-safe-sync-panel .csk-safe-sync-compare{grid-template-columns:1fr}}';
      document.head.appendChild(style);
    }
    safeSyncPanel = document.createElement('section');
    safeSyncPanel.id = 'csk-safe-sync-panel';
    safeSyncPanel.hidden = true;
    safeSyncPanel.setAttribute('role', 'dialog');
    safeSyncPanel.setAttribute('aria-label', 'Safe Sync dan pemulihan konflik');
    safeSyncPanel.innerHTML = '<div class="csk-safe-sync-head"><strong>Safe Sync</strong><button type="button" id="csk-safe-sync-close" aria-label="Tutup">Tutup</button></div><p id="csk-safe-sync-summary">Memeriksa antrean...</p><div class="csk-safe-sync-actions"><button type="button" class="primary" id="csk-safe-sync-run">Sinkronkan sekarang</button><button type="button" id="csk-safe-sync-refresh">Periksa konflik</button></div><div id="csk-safe-sync-conflicts"></div>';
    document.body.appendChild(safeSyncPanel);
    safeSyncPanel.querySelector('#csk-safe-sync-close').addEventListener('click', closeSafeSyncPanel);
    safeSyncPanel.querySelector('#csk-safe-sync-run').addEventListener('click', function () { syncNow(false); });
    safeSyncPanel.querySelector('#csk-safe-sync-refresh').addEventListener('click', function () { renderSafeSyncPanel(); });
    return safeSyncPanel;
  }
  function openSafeSyncPanel() {
    var panel = createSafeSyncPanel();
    panel.hidden = false;
    renderSafeSyncPanel();
    updateSafeSyncUI();
  }
  function closeSafeSyncPanel() {
    if (safeSyncPanel) safeSyncPanel.hidden = true;
  }
  function updateSafeSyncUI() {
    var button = document.getElementById('csk-safe-sync-open');
    if (!safeSyncEngine) {
      if (button) button.textContent = 'Safe Sync';
      return;
    }
    var pending = safeSyncEngine.countPending();
    var conflictCount = safeSyncEngine.conflicts.length;
    if (button) button.textContent = conflictCount ? 'Safe Sync · ' + conflictCount + ' konflik' : (pending ? 'Safe Sync · ' + pending + ' antrean' : 'Safe Sync');
    if (safeSyncPanel && !safeSyncPanel.hidden) {
      var summary = safeSyncPanel.querySelector('#csk-safe-sync-summary');
      if (summary) summary.textContent = conflictCount
        ? pending + ' perubahan menunggu. ' + conflictCount + ' konflik perlu diputuskan.'
        : (pending ? pending + ' perubahan menunggu konfirmasi server.' : 'Tidak ada perubahan yang menunggu sinkronisasi.');
    }
  }
  async function renderSafeSyncPanel(remoteSnapshot) {
    var panel = createSafeSyncPanel();
    var list = panel.querySelector('#csk-safe-sync-conflicts');
    var summary = panel.querySelector('#csk-safe-sync-summary');
    var conflictKeys = safeSyncEngine ? safeSyncEngine.conflicts : [];
    var pending = safeSyncEngine ? safeSyncEngine.countPending() : 0;
    summary.textContent = conflictKeys.length
      ? pending + ' perubahan menunggu. Bandingkan data perangkat dan cloud sebelum memilih.'
      : (pending ? pending + ' perubahan menunggu konfirmasi server.' : 'Tidak ada perubahan yang menunggu sinkronisasi.');
    list.replaceChildren();
    if (!conflictKeys.length) {
      var empty = document.createElement('p');
      empty.textContent = safeSyncEngine && safeSyncEngine.lastError ? safeSyncEngine.lastError : 'Tidak ada konflik aktif.';
      list.appendChild(empty);
      return;
    }
    var remote = remoteSnapshot || null;
    if (!remote && safeSyncEngine) {
      try { remote = await safeSyncEngine.readCloud(); safeSyncRemoteSnapshot = remote; }
      catch (error) {
        var failed = document.createElement('p');
        failed.textContent = 'Data cloud belum dapat dibaca: ' + String(error && error.message || error);
        list.appendChild(failed);
        return;
      }
    }
    conflictKeys.forEach(function (key) {
      var split = key.indexOf('/');
      var area = key.slice(0, split);
      var id = key.slice(split + 1);
      var localRows = Array.isArray(db[area]) ? db[area] : [];
      var cloudRows = remote && remote.data && Array.isArray(remote.data[area]) ? remote.data[area] : [];
      var localRecord = localRows.find(function (row) { return row && String(row.id) === id; }) || null;
      var cloudRecord = cloudRows.find(function (row) { return row && String(row.id) === id; }) || null;
      var card = document.createElement('article');
      card.className = 'csk-safe-sync-conflict';
      var title = document.createElement('strong');
      title.textContent = area + ' · ' + id;
      card.appendChild(title);
      var compare = document.createElement('div');
      compare.className = 'csk-safe-sync-compare';
      function addVersion(label, record) {
        var section = document.createElement('div');
        var heading = document.createElement('small');
        heading.textContent = label;
        var pre = document.createElement('pre');
        pre.textContent = record ? JSON.stringify(record, null, 2).slice(0, 1800) : '(record tidak ada / dihapus)';
        section.appendChild(heading);
        section.appendChild(pre);
        compare.appendChild(section);
      }
      addVersion('Perangkat', localRecord);
      addVersion('Cloud', cloudRecord);
      card.appendChild(compare);
      var actions = document.createElement('div');
      actions.className = 'csk-safe-sync-actions';
      var cloudButton = document.createElement('button');
      cloudButton.type = 'button';
      cloudButton.textContent = 'Gunakan Cloud';
      cloudButton.addEventListener('click', function () { resolveSafeSyncConflict(area, id, 'cloud'); });
      var localButton = document.createElement('button');
      localButton.type = 'button';
      localButton.className = 'primary';
      localButton.textContent = 'Pertahankan Perangkat';
      localButton.addEventListener('click', function () { resolveSafeSyncConflict(area, id, 'local'); });
      actions.appendChild(cloudButton);
      actions.appendChild(localButton);
      card.appendChild(actions);
      list.appendChild(card);
    });
    updateSafeSyncUI();
  }
  async function resolveSafeSyncConflict(area, id, strategy) {
    if (!safeSyncEngine || !ready) return false;
    try {
      safeSyncRemoteSnapshot = await safeSyncEngine.readCloud();
      safeSyncEngine.resolveConflict(area, id, strategy, safeSyncRemoteSnapshot, db);
      saveScoped();
      if (typeof renderAll === 'function') renderAll();
      updateSafeSyncUI();
      if (strategy === 'local' && safeSyncEngine.countPending()) await syncNow(true);
      safeSyncRemoteSnapshot = await safeSyncEngine.readCloud();
      await renderSafeSyncPanel(safeSyncRemoteSnapshot);
      return true;
    } catch (error) {
      if (typeof showToast === 'function') showToast('Konflik belum terselesaikan: ' + String(error && error.message || error), true);
      return false;
    }
  }

  function lockScreen(message) {
    ready = false;
    identity = null;
    sessionId = '';
    resetDb();
    if (typeof renderAll === 'function') renderAll();
    var badge = document.getElementById('csk-session-badge');
    if (badge) badge.remove();
    closeSafeSyncPanel();
    safeSyncRemoteSnapshot = null;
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
    var urlInput = document.getElementById('csk-backend-url');
    var url = (urlInput && urlInput.value || apiUrl()).trim();
    if (![OWNER_EMAIL, TEAM_EMAIL].includes(email)) return status('Email tidak terdaftar.', true);
    if (!/^\d{8,12}$/.test(pin)) return status('PIN harus 8-12 digit.', true);
    if (!validApiUrl(url)) return status('Masukkan URL Web App Google Apps Script yang valid.', true);
    safeLocalSet(URL_KEY, url);
    if (typeof db !== 'undefined') {
      db.settings = db.settings || {};
      db.settings.googleSheetUrl = url;
    }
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
        db[collection] = Array.isArray(local[collection]) ? local[collection] : [];
      });
      db.invoicePayments = identity.role === 'owner' && Array.isArray(cloud.invoicePayments) ? cloud.invoicePayments : [];
      db.settings = db.settings || {};
      db.settings.googleSheetUrl = url;
      db.settings.lastSync = new Date().toISOString();
      db.settings.lastSyncError = '';
      var settingsUrlInput = document.getElementById('setting-google-url');
      if (settingsUrlInput) settingsUrlInput.value = url;
      db.role = identity.role;
      if (!safeSyncEngine) throw new Error('SAFE_SYNC_ENGINE_UNAVAILABLE');
      safeSyncEngine.init(db, identity.role, identity.email);
      safeSyncEngine.merge(response, db, identity.role);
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
    var pendingOnExit = safeSyncEngine ? safeSyncEngine.countPending() : 0;
    var ownerBackupOnExit = logoutRole === 'owner' && !!legacyOwnerCache;
    if (!syncSucceeded && (pendingOnExit > 0 || ownerBackupOnExit)) {
      var warning = pendingOnExit > 0
        ? 'Masih ada ' + pendingOnExit + ' perubahan yang belum terverifikasi. Antrean Safe Sync tetap disimpan di perangkat.'
        : 'Salinan pemulihan Owner masih tersimpan di memori halaman.';
      if (!confirm(warning + ' Tetap keluar?')) return;
      if (ownerBackupOnExit) legacyOwnerCache = null;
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
    var url = (legacy.settings && legacy.settings.googleSheetUrl) || (owner.settings && owner.settings.googleSheetUrl) || (db.settings && db.settings.googleSheetUrl) || safeLocalGet(URL_KEY);
    if (url) safeLocalSet(URL_KEY, url);
    if (hasLegacy || hasOwner) {
      var merged = Object.assign({}, legacy, owner);
      ['leads','clients','projects','finance','memory','marketingSpend','materials','costSheets','services','purchaseOrders','quotationSnapshots','quotations','invoices','suppliers','projectActualCosts'].forEach(function (key) {
        merged[key] = mergeById(legacy[key], owner[key]);
      });
      merged.settings = Object.assign({}, legacy.settings || {}, owner.settings || {});
      merged.settings = merged.settings || {};
      merged.settings.googleSheetUrl = url || merged.settings.googleSheetUrl || '';
      delete merged.settings.apiToken;
      // Preserve the original browser copy until a verified Owner sync succeeds.
      // A failed login, refresh, or network interruption must not destroy the only copy.
      legacyOwnerCache = merged;
    }
    resetDb();
    var input = document.getElementById('csk-backend-url');
    if (input) input.value = apiUrl() || safeLocalGet(URL_KEY);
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
    var pending = safeSyncEngine ? safeSyncEngine.countPending() : 0;
    if (!skipCloudSync || pending > 0) scheduleSync(true);
    if (typeof updateCloudIndicator === 'function') updateCloudIndicator();
    if (typeof renderAll === 'function') renderAll();
  };
  window.syncWithGoogle = function (silent) { return syncNow(!!silent); };
  function mergeCloudSnapshot(response) {
    if (!ready || !safeSyncEngine || !response || !response.data || !response.revisions) return false;
    var required = collectionsForRole();
    if (required.some(function (key) { return typeof response.revisions[key] !== 'string'; })) {
      throw new Error('SAFE_SYNC_BACKEND_NOT_READY');
    }
    if (response.identity && response.identity.role !== identity.role) throw new Error('SAFE_SYNC_IDENTITY_MISMATCH');
    safeSyncEngine.merge(response, db, identity.role);
    var cloud = response.data || {};
    db.invoicePayments = identity.role === 'owner' && Array.isArray(cloud.invoicePayments) ? cloud.invoicePayments : [];
    setLegacyReadOnlyCollections(cloud);
    db.settings.lastSync = new Date().toISOString();
    db.settings.lastSyncError = '';
    saveScoped();
    if (typeof renderAll === 'function') renderAll();
    if (typeof updateCloudIndicator === 'function') updateCloudIndicator();
    updateSafeSyncUI();
    if (safeSyncEngine.conflicts.length) {
      safeSyncRemoteSnapshot = response;
      openSafeSyncPanel();
      renderSafeSyncPanel(response);
    }
    return true;
  }
  window.pullAndMerge = async function () {
    if (!ready || !safeSyncEngine) return false;
    try {
      var response = await safeSyncEngine.readCloud();
      return mergeCloudSnapshot(response);
    } catch (e) {
      console.warn('CSK pullAndMerge failed:', e);
      if (/SESSION_EXPIRED|SESSION_REVOKED|AUTH_REQUIRED/.test(String(e && e.message || e))) lockScreen('Sesi berakhir. Silakan masuk kembali.');
      if (typeof showToast === 'function') showToast('Data cloud belum dapat digabungkan: ' + String(e && e.message || e), true);
      return false;
    }
  };
  window.pullData = async function () {
    if (!ready) return;
    if (typeof showToast === 'function') showToast('Menggabungkan data cloud dengan data lokal; data lama tidak ditimpa.');
    var merged = await window.pullAndMerge();
    if (merged && typeof showToast === 'function') showToast('Data cloud dan lokal selesai digabungkan.');
  };
  window.deleteOnCloud = async function (sheet, id) {
    if (!ready || !identity || !safeSyncEngine) return false;
    if (identity.role !== 'owner') {
      if (typeof showToast === 'function') showToast('Penghapusan data hanya dapat dilakukan oleh Owner.', true);
      return false;
    }
    // The app mutates its local record immediately after this guard. saveScoped()
    // then queues the deletion for the revision-checked CAS write.
    return true;
  };
  window.saveGoogleUrl = function () {
    if (!ready || identity.role !== 'owner') return alert('Hanya Owner yang dapat mengubah koneksi backend.');
    var input = document.getElementById('setting-google-url');
    var value = input && input.value.trim();
    if (!validApiUrl(value)) return alert('URL Google Apps Script tidak valid.');
    safeLocalSet(URL_KEY, value);
    db.settings.googleSheetUrl = value;
    saveScoped();
    if (typeof showToast === 'function') showToast('URL backend tersimpan.');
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
    setLegacyReadOnlyCollections(cloud);
    safeSyncEngine.merge(response, db, identity.role);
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
    mergeSnapshot: mergeCloudSnapshot,
    deleteRecord: function (sheet, id) { return window.deleteOnCloud(sheet, id); },
    getData: getData,
    compareAndSet: compareAndSetSync,
    trackLocalChanges: function () {
      if (!safeSyncEngine || !ready) return { pending: 0 };
      var result = safeSyncEngine.track(db, identity.role);
      updateSafeSyncUI();
      return result;
    },
    getSafeSyncStatus: function () {
      return {
        pending: safeSyncEngine && ready ? safeSyncEngine.countPending() : 0,
        conflicts: safeSyncEngine && ready ? safeSyncEngine.conflicts.length : 0,
        lastError: safeSyncEngine ? safeSyncEngine.lastError : '',
        verifiedAt: safeSyncEngine ? safeSyncEngine.verifiedAt : '',
        busy: !!(safeSyncEngine && safeSyncEngine.busy)
      };
    },
    resolveSafeSyncConflict: resolveSafeSyncConflict,
    recordInvoicePayment: recordInvoicePayment
  };

  if (window.CSKSafeSync && typeof window.CSKSafeSync.createEngine === 'function') {
    safeSyncEngine = window.CSKSafeSync.createEngine(localStorage, {
      getSnapshot: getData,
      compareAndSet: compareAndSetSync
    });
  } else {
    console.error('CSK Safe Sync module is missing; legacy sync has been disabled.');
  }

  // Warn before leaving while Owner changes or a legacy migration still await verified cloud sync.
  window.addEventListener('beforeunload', function (event) {
    if (!ready || !identity) return;
    var pending = safeSyncEngine ? safeSyncEngine.countPending() : 0;
    if (!legacyOwnerCache && !pending && !syncTimer && !syncRunning && !syncQueued) return;
    event.preventDefault();
    event.returnValue = '';
  });

  // Gate is inserted before the application becomes interactive.
  installNavigationGuard();
  ensureGate();
  var initialUrl = apiUrl() || safeLocalGet(URL_KEY);
  var urlField = document.getElementById('csk-backend-url');
  if (urlField) urlField.value = initialUrl;
  var emailField = document.getElementById('csk-login-email');
  if (emailField) emailField.value = OWNER_EMAIL;
  document.addEventListener('DOMContentLoaded', function () {
    var current = apiUrl() || safeLocalGet(URL_KEY);
    var input = document.getElementById('csk-backend-url');
    if (input && current) input.value = current;
  });
})();