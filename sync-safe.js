/* CSK Business OS — conflict-safe client sync.
 * Uses the authenticated CSKAuth session bridge and the backend CAS contract.
 * No legacy POST token/read protocol is supported here.
 */
(function (root) {
  'use strict';

  const DATA = {
    leads: { sheet: 'Leads' },
    clients: { sheet: 'Clients' },
    projects: { sheet: 'Projects' },
    finance: { sheet: 'Finance' },
    memory: { sheet: 'Memory' },
    marketingSpend: { sheet: 'Marketing_Spend' },
    materials: { sheet: 'Materials' },
    suppliers: { sheet: 'Suppliers' },
    projectActualCosts: { sheet: 'Project_Actual_Costs' },
    costSheets: { sheet: 'Cost_Sheets' },
    services: { sheet: 'Services' },
    purchaseOrders: { sheet: 'Purchase_Orders' },
    quotationSnapshots: { sheet: 'Quotations' },
    quotations: { sheet: 'Commercial_Quotations' },
    invoices: { sheet: 'Invoices' }
  };
  const TEAM_AREAS = ['leads', 'clients', 'projects'];
  const OWNER_AREAS = Object.keys(DATA);
  const SERVER_OWNED_AREAS = ['invoicePayments', 'legacyCostings', 'projectCosts'];
  const STATE_KEY_PREFIX = 'csk_business_os_safe_sync_v2_';
  const LEGACY_BACKUP_KEY = 'csk_business_os_legacy_local_backup_v1';
  const MAX_BATCH_RECORDS = 40;

  function clone(value) {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
  }
  function canonicalize(value) {
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map(canonicalize);
    if (value && typeof value === 'object') {
      return Object.keys(value).sort().reduce(function (out, key) {
        if (value[key] !== undefined) out[key] = canonicalize(value[key]);
        return out;
      }, {});
    }
    return value;
  }
  function stableFingerprint(value) {
    if (value === undefined || value === null) return '';
    return JSON.stringify(canonicalize(value));
  }
  function byId(rows) {
    const result = Object.create(null);
    (rows || []).forEach(function (row) {
      if (row && row.id !== undefined && row.id !== null && String(row.id).trim()) {
        result[String(row.id)] = row;
      }
    });
    return result;
  }
  function emptyQueue() {
    const result = {};
    OWNER_AREAS.forEach(function (area) {
      result[area] = { upserts: Object.create(null), deletes: Object.create(null) };
    });
    return result;
  }
  function copyIndex(source, accept) {
    const result = Object.create(null);
    if (!source || typeof source !== 'object' || Array.isArray(source)) return result;
    Object.keys(source).forEach(function (key) {
      if (accept(source[key])) result[key] = source[key];
    });
    return result;
  }
  function normalized(value, field) {
    if (value === undefined || value === null) return '';
    if (value instanceof Date) return value.toISOString();
    if (['date', 'deadline', 'dueDate', 'paymentDate'].indexOf(field) >= 0) {
      const text = String(value);
      if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
    }
    if (typeof value === 'object') return JSON.stringify(canonicalize(value));
    return String(value).trim();
  }
  function matchesWrittenRecord(area, expected, remote) {
    if (!remote || !expected) return false;
    const ignored = ['updatedAt', 'itemsJson', 'linesJson'];
    if (area === 'projectActualCosts') ignored.push('createdAt');
    const fields = Object.keys(expected).filter(function (field) {
      return expected[field] !== undefined && ignored.indexOf(field) < 0;
    });
    return fields.every(function (field) {
      return normalized(expected[field], field) === normalized(remote[field], field);
    });
  }
  function unique(values) {
    return Array.from(new Set(values));
  }

  function createEngine(storage, api, options) {
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
      throw new Error('Safe Sync membutuhkan localStorage yang valid.');
    }
    if (!api || typeof api.getSnapshot !== 'function' || typeof api.compareAndSet !== 'function') {
      throw new Error('Safe Sync membutuhkan CSKAuth.getData dan CSKAuth.compareAndSet.');
    }
    const opts = options || {};
    const makeOperationId = typeof opts.idFactory === 'function'
      ? opts.idFactory
      : function () {
          if (root.crypto && typeof root.crypto.randomUUID === 'function') return root.crypto.randomUUID();
          if (root.crypto && root.crypto.getRandomValues) {
            const bytes = new Uint8Array(18);
            root.crypto.getRandomValues(bytes);
            return Array.from(bytes).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
          }
          throw new Error('Browser tidak mendukung secure random untuk operation ID.');
        };
    const batchLimit = Math.max(1, Math.min(40, Number(opts.maxBatchRecords) || MAX_BATCH_RECORDS));

    let role = '';
    let accountScope = '';
    let queue = emptyQueue();
    let baseline = {};
    let baselineRevisions = {};
    let pendingOperations = {};
    let verifiedAt = '';
    let snapshot = {};
    let busy = false;
    let lastError = '';
    let conflicts = [];
    let dbRef = null;
    let lastRemoteSnapshot = null;

    function allowedAreas(nextRole) {
      if (nextRole === 'team') return TEAM_AREAS.slice();
      if (nextRole === 'owner') return OWNER_AREAS.slice();
      throw new Error('Peran Safe Sync tidak valid.');
    }
    function stateKey() {
      return STATE_KEY_PREFIX + role + '_' + accountScope;
    }
    function hashAccountScope(value) {
      const text = String(value || role || 'unknown').trim().toLowerCase();
      let hash = 2166136261;
      for (let index = 0; index < text.length; index++) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
      }
      return (hash >>> 0).toString(16);
    }
    function persist() {
      try {
        storage.setItem(stateKey(), JSON.stringify({
          version: 2, role: role, accountScope: accountScope, queue: queue, baseline: baseline,
          baselineRevisions: baselineRevisions, pendingOperations: pendingOperations,
          verifiedAt: verifiedAt, conflicts: conflicts, lastError: lastError
        }));
      } catch (error) {
        lastError = 'Antrean Safe Sync gagal disimpan di perangkat: ' + String(error && error.message || error);
        throw new Error(lastError);
      }
    }
    function countPending() {
      return allowedAreas(role).reduce(function (sum, area) {
        return sum + Object.keys(queue[area].upserts).length + Object.keys(queue[area].deletes).length;
      }, 0);
    }
    function takeSnapshot(db) {
      const result = {};
      allowedAreas(role).forEach(function (area) {
        result[area] = Object.create(null);
        (db[area] || []).forEach(function (item) {
          if (item && item.id !== undefined && item.id !== null) {
            result[area][String(item.id)] = stableFingerprint(item);
          }
        });
      });
      return result;
    }
    function copyQueueForWork() {
      const result = {};
      allowedAreas(role).forEach(function (area) {
        result[area] = {
          upserts: copyIndex(queue[area].upserts, function (value) {
            return !!value && typeof value === 'object' && !Array.isArray(value);
          }),
          deletes: copyIndex(queue[area].deletes, function (value) { return value === true; })
        };
      });
      return result;
    }
    function removeQueueItem(area, id, kind, expectedRecord) {
      const key = String(id);
      if (kind === 'upsert') {
        const current = queue[area].upserts[key];
        if (current && stableFingerprint(current) === stableFingerprint(expectedRecord)) {
          delete queue[area].upserts[key];
        }
      } else if (queue[area].deletes[key]) {
        delete queue[area].deletes[key];
      }
    }
    function rebaseline(area, remoteRows) {
      const previous = baseline[area] || {};
      const next = Object.create(null);
      Object.keys(queue[area].upserts).concat(Object.keys(queue[area].deletes)).forEach(function (id) {
        if (previous[id]) next[id] = previous[id];
      });
      (remoteRows || []).forEach(function (item) {
        if (!item || item.id === undefined || item.id === null) return;
        const id = String(item.id);
        if (!Object.prototype.hasOwnProperty.call(queue[area].upserts, id) &&
            !Object.prototype.hasOwnProperty.call(queue[area].deletes, id)) {
          next[id] = stableFingerprint(item);
        }
      });
      baseline[area] = next;
    }
    function init(db, nextRole, accountKey) {
      role = nextRole || (db && db.role) || 'team';
      accountScope = hashAccountScope(accountKey || role);
      const areas = allowedAreas(role);
      dbRef = db;
      queue = emptyQueue();
      baseline = {};
      baselineRevisions = {};
      pendingOperations = {};
      conflicts = [];
      verifiedAt = '';
      lastError = '';
      try {
        const raw = JSON.parse(storage.getItem(stateKey()) || 'null');
        if (raw && raw.version === 2 && raw.queue) {
          areas.forEach(function (area) {
            const savedArea = raw.queue[area] || {};
            queue[area] = {
              upserts: copyIndex(savedArea.upserts, function (value) {
                return !!value && typeof value === 'object' && !Array.isArray(value);
              }),
              deletes: copyIndex(savedArea.deletes, function (value) { return value === true; })
            };
            baseline[area] = copyIndex(raw.baseline && raw.baseline[area], function (value) {
              return typeof value === 'string' && value.length > 0;
            });
            if (raw.baselineRevisions && typeof raw.baselineRevisions[area] === 'string') {
              baselineRevisions[area] = raw.baselineRevisions[area];
            }
          });
          pendingOperations = copyIndex(raw.pendingOperations, function (value) {
            return !!value && typeof value.fingerprint === 'string' && typeof value.operationId === 'string';
          });
          verifiedAt = raw.verifiedAt || '';
          conflicts = Array.isArray(raw.conflicts) ? raw.conflicts.filter(function (key) {
            if (typeof key !== 'string') return false;
            const split = key.indexOf('/');
            return split > 0 && areas.indexOf(key.slice(0, split)) >= 0;
          }) : [];
          lastError = raw.lastError || '';
        } else if (!storage.getItem(LEGACY_BACKUP_KEY)) {
          storage.setItem(LEGACY_BACKUP_KEY, JSON.stringify(db || {}));
        }
      } catch (error) {
        lastError = 'Status antrean lokal tidak terbaca: ' + String(error && error.message || error);
      }
      snapshot = takeSnapshot(db || {});
      persist();
      return { pending: countPending(), conflicts: conflicts.slice() };
    }
    function track(db, nextRole) {
      if (nextRole && nextRole !== role) throw new Error('Peran Safe Sync berubah. Inisialisasi ulang sesi terlebih dahulu.');
      dbRef = db;
      const areas = allowedAreas(role);
      let current = takeSnapshot(db);
      let restoredTeamRows = false;
      areas.forEach(function (area) {
        const oldItems = snapshot[area] || {};
        const newItems = current[area] || {};
        const records = byId(db[area]);
        Object.keys(newItems).forEach(function (id) {
          if (oldItems[id] !== newItems[id]) {
            queue[area].upserts[id] = clone(records[id]);
            delete queue[area].deletes[id];
          }
        });
        Object.keys(oldItems).forEach(function (id) {
          if (!Object.prototype.hasOwnProperty.call(newItems, id)) {
            if (role === 'team') {
              const oldRecord = JSON.parse(oldItems[id]);
              const rows = Array.isArray(db[area]) ? db[area] : (db[area] = []);
              if (!rows.some(function (row) { return row && String(row.id) === id; })) rows.push(oldRecord);
              lastError = 'Akun Team tidak dapat menghapus data. Record yang dihapus dipulihkan.';
              restoredTeamRows = true;
            } else {
              delete queue[area].upserts[id];
              queue[area].deletes[id] = true;
            }
          }
        });
      });
      current = takeSnapshot(db);
      snapshot = current;
      persist();
      return { pending: countPending(), restoredTeamRows: restoredTeamRows };
    }
    function merge(remoteSnapshot, db, nextRole) {
      if (nextRole && nextRole !== role) throw new Error('Peran Safe Sync tidak cocok dengan snapshot.');
      const remoteData = remoteSnapshot && remoteSnapshot.data ? remoteSnapshot.data : (remoteSnapshot || {});
      const revisions = remoteSnapshot && remoteSnapshot.revisions ? remoteSnapshot.revisions : {};
      dbRef = db;
      const mergeConflicts = [];
      allowedAreas(role).forEach(function (area) {
        const cloudRows = Array.isArray(remoteData[area]) ? remoteData[area] : [];
        const localRows = Array.isArray(db[area]) ? db[area] : [];
        const merged = new Map();
        const cloudById = byId(cloudRows);
        // Recover operations that reached the server before a browser/network interruption.
        Object.keys(queue[area].upserts).forEach(function (id) {
          if (cloudById[id] && matchesWrittenRecord(area, queue[area].upserts[id], cloudById[id])) {
            delete queue[area].upserts[id];
            baseline[area] = baseline[area] || Object.create(null);
            baseline[area][id] = stableFingerprint(cloudById[id]);
            const localIndex = localRows.findIndex(function (row) { return row && String(row.id) === id; });
            if (localIndex >= 0) localRows[localIndex] = clone(cloudById[id]);
          }
        });
        Object.keys(queue[area].deletes).forEach(function (id) {
          if (!cloudById[id]) {
            delete queue[area].deletes[id];
            if (baseline[area]) delete baseline[area][id];
          }
        });
        cloudRows.forEach(function (item) {
          if (item && item.id !== undefined && !queue[area].deletes[String(item.id)]) {
            merged.set(String(item.id), item);
          }
        });
        localRows.forEach(function (item) {
          if (!item || item.id === undefined || item.id === null) return;
          const id = String(item.id);
          if (queue[area].deletes[id]) return;
          if (queue[area].upserts[id]) {
            merged.set(id, item);
          } else if (!cloudById[id]) {
            // Without a persisted baseline, absence in cloud may mean a remote deletion.
            // Keep the local copy, queue it, and require an explicit user decision.
            queue[area].upserts[id] = clone(item);
            merged.set(id, item);
            mergeConflicts.push(area + '/' + id);
          } else {
            const localFingerprint = stableFingerprint(item);
            const cloudFingerprint = stableFingerprint(cloudById[id]);
            const priorFingerprint = baseline[area] && baseline[area][id];
            if (!matchesWrittenRecord(area, item, cloudById[id])) {
              if (priorFingerprint && localFingerprint === priorFingerprint) {
                // Local copy is unchanged; accept the newer cloud row.
              } else if (priorFingerprint && cloudFingerprint === priorFingerprint) {
                // Cloud is unchanged; preserve the local edit as a queued upsert.
                queue[area].upserts[id] = clone(item);
                merged.set(id, item);
              } else {
                // No trustworthy common baseline: never overwrite either version silently.
                queue[area].upserts[id] = clone(item);
                merged.set(id, item);
                mergeConflicts.push(area + '/' + id);
              }
            }
          }
        });
        db[area] = Array.from(merged.values());
        rebaseline(area, cloudRows);
        if (!Object.keys(queue[area].upserts).length && !Object.keys(queue[area].deletes).length) delete pendingOperations[area];
        if (typeof revisions[area] === 'string') baselineRevisions[area] = revisions[area];
      });
      conflicts = unique(conflicts.filter(function (key) {
        const split = key.indexOf('/');
        const area = key.slice(0, split), id = key.slice(split + 1);
        return queue[area] && (queue[area].upserts[id] || queue[area].deletes[id]);
      }).concat(mergeConflicts));
      if (conflicts.length) lastError = 'Perubahan lokal dan cloud berbeda. Pilih versi yang akan dipertahankan.';
      lastRemoteSnapshot = clone(remoteSnapshot);
      snapshot = takeSnapshot(db);
      persist();
      return db;
    }
    function replaceFromCloud(remoteSnapshot, db) {
      const remoteData = remoteSnapshot && remoteSnapshot.data ? remoteSnapshot.data : (remoteSnapshot || {});
      const revisions = remoteSnapshot && remoteSnapshot.revisions ? remoteSnapshot.revisions : {};
      queue = emptyQueue();
      baseline = {};
      baselineRevisions = {};
      pendingOperations = {};
      conflicts = [];
      lastError = '';
      allowedAreas(role).forEach(function (area) {
        db[area] = Array.isArray(remoteData[area]) ? remoteData[area] : [];
        baseline[area] = Object.create(null);
        byId(db[area]) && Object.keys(byId(db[area])).forEach(function (id) {
          baseline[area][id] = stableFingerprint(byId(db[area])[id]);
        });
        if (typeof revisions[area] === 'string') baselineRevisions[area] = revisions[area];
      });
      dbRef = db;
      lastRemoteSnapshot = clone(remoteSnapshot);
      snapshot = takeSnapshot(db);
      verifiedAt = new Date().toISOString();
      persist();
      return db;
    }
    function restoreLocalOnly(db) {
      if (busy) throw new Error('Tidak bisa memulihkan saat sinkronisasi berlangsung.');
      queue = emptyQueue();
      baseline = {};
      baselineRevisions = {};
      pendingOperations = {};
      conflicts = [];
      verifiedAt = '';
      lastError = '';
      snapshot = takeSnapshot(db);
      persist();
    }
    function resolveConflict(area, id, strategy, remoteSnapshot, db) {
      if (busy) throw new Error('Tidak bisa menyelesaikan konflik saat sinkronisasi berlangsung.');
      if (allowedAreas(role).indexOf(area) < 0) throw new Error('Area konflik tidak dikenal atau tidak diizinkan.');
      if (strategy !== 'cloud' && strategy !== 'local') throw new Error('Pilihan penyelesaian konflik tidak valid.');
      const key = area + '/' + String(id);
      if (!conflicts.includes(key)) throw new Error('Konflik ini sudah tidak aktif. Periksa ulang status sinkronisasi.');
      const remoteData = remoteSnapshot && remoteSnapshot.data ? remoteSnapshot.data : (remoteSnapshot || {});
      const revisions = remoteSnapshot && remoteSnapshot.revisions ? remoteSnapshot.revisions : {};
      baseline[area] = baseline[area] || Object.create(null);
      const recordId = String(id);
      const cloudRecord = byId(remoteData[area])[recordId] || null;
      const localRows = Array.isArray(db[area]) ? db[area] : (db[area] = []);
      const localIndex = localRows.findIndex(function (item) { return item && String(item.id) === recordId; });
      const hasUpsert = Object.prototype.hasOwnProperty.call(queue[area].upserts, recordId);
      const hasDelete = Object.prototype.hasOwnProperty.call(queue[area].deletes, recordId);
      if (!hasUpsert && !hasDelete) throw new Error('Perubahan lokal untuk konflik ini tidak ditemukan.');
      if (strategy === 'cloud') {
        delete queue[area].upserts[recordId];
        delete queue[area].deletes[recordId];
        if (cloudRecord) {
          if (localIndex >= 0) localRows[localIndex] = clone(cloudRecord);
          else localRows.push(clone(cloudRecord));
          baseline[area][recordId] = stableFingerprint(cloudRecord);
        } else {
          if (localIndex >= 0) localRows.splice(localIndex, 1);
          delete baseline[area][recordId];
        }
      } else {
        if (role !== 'owner' && hasDelete) throw new Error('Akun Team tidak dapat mempertahankan penghapusan.');
        if (hasUpsert) {
          const currentLocal = localIndex >= 0 ? localRows[localIndex] : queue[area].upserts[recordId];
          queue[area].upserts[recordId] = clone(currentLocal);
          if (localIndex < 0) localRows.push(clone(currentLocal));
        }
        if (hasDelete && !cloudRecord) delete queue[area].deletes[recordId];
        if (cloudRecord) baseline[area][recordId] = stableFingerprint(cloudRecord);
        else delete baseline[area][recordId];
      }
      if (typeof revisions[area] === 'string') baselineRevisions[area] = revisions[area];
      delete pendingOperations[area];
      conflicts = conflicts.filter(function (item) { return item !== key; });
      lastError = conflicts.length ? conflicts.length + ' konflik cloud masih perlu ditinjau.' : '';
      snapshot = takeSnapshot(db);
      persist();
      return { strategy: strategy, pending: countPending(), conflicts: conflicts.slice() };
    }
    async function readCloud() {
      const response = await api.getSnapshot();
      if (!response || response.status !== 'success' || !response.data || !response.revisions) {
        throw new Error('SAFE_SYNC_BACKEND_NOT_READY: backend belum menyediakan revisions dan session-authenticated snapshot.');
      }
      if (response.identity && response.identity.role && response.identity.role !== role) {
        throw new Error('SYNC_ROLE_MISMATCH');
      }
      lastRemoteSnapshot = clone(response);
      return response;
    }
    function classify(area, id, kind, record, remoteData) {
      const remoteRecord = byId(remoteData && remoteData[area])[String(id)] || null;
      if (kind === 'upsert') {
        if (remoteRecord && matchesWrittenRecord(area, record, remoteRecord)) return 'applied';
        const prior = baseline[area] && baseline[area][String(id)];
        if (prior) return remoteRecord && stableFingerprint(remoteRecord) === prior ? 'safe' : 'conflict';
        return remoteRecord ? 'conflict' : 'safe';
      }
      if (!remoteRecord) return 'applied';
      const prior = baseline[area] && baseline[area][String(id)];
      return prior && stableFingerprint(remoteRecord) === prior ? 'safe' : 'conflict';
    }
    function markApplied(area, id, kind, record, remoteData) {
      const key = String(id);
      const current = queue[area].upserts[key];
      const reconcileLocal = kind === 'upsert' && !!current && stableFingerprint(current) === stableFingerprint(record);
      removeQueueItem(area, id, kind, record);
      const remoteRecord = byId(remoteData && remoteData[area])[key] || null;
      if (kind === 'upsert' && remoteRecord) {
        if (!baseline[area]) baseline[area] = Object.create(null);
        baseline[area][key] = stableFingerprint(remoteRecord);
        if (reconcileLocal && Array.isArray(db[area])) {
          const localIndex = db[area].findIndex(function (row) { return row && String(row.id) === key; });
          if (localIndex >= 0) db[area][localIndex] = clone(remoteRecord);
        }
      } else if (kind === 'delete') {
        if (baseline[area]) delete baseline[area][key];
      }
      if (!Object.keys(queue[area].upserts).length && !Object.keys(queue[area].deletes).length) {
        delete pendingOperations[area];
      }
    }
    function verifyBatch(area, records, deleteIds, remoteSnapshot) {
      const remoteData = remoteSnapshot.data || {};
      const cloudById = byId(remoteData[area]);
      const upsertsVerified = records.every(function (record) {
        return matchesWrittenRecord(area, record, cloudById[String(record.id)]);
      });
      const deletesVerified = deleteIds.every(function (id) { return !cloudById[String(id)]; });
      return upsertsVerified && deletesVerified;
    }
    function applyVerifiedBatch(area, records, deleteIds, remoteSnapshot) {
      const cloudById = byId(remoteSnapshot.data && remoteSnapshot.data[area]);
      records.forEach(function (record) {
        const id = String(record.id);
        const current = queue[area].upserts[id];
        const reconcileLocal = !!current && stableFingerprint(current) === stableFingerprint(record);
        removeQueueItem(area, record.id, 'upsert', record);
        const cloudRecord = cloudById[id];
        if (cloudRecord) {
          if (!baseline[area]) baseline[area] = Object.create(null);
          baseline[area][id] = stableFingerprint(cloudRecord);
          if (reconcileLocal && Array.isArray(db[area])) {
            const localIndex = db[area].findIndex(function (row) { return row && String(row.id) === id; });
            if (localIndex >= 0) db[area][localIndex] = clone(cloudRecord);
          }
        }
      });
      deleteIds.forEach(function (id) {
        removeQueueItem(area, id, 'delete');
        if (baseline[area]) delete baseline[area][String(id)];
      });
      if (remoteSnapshot.revisions && typeof remoteSnapshot.revisions[area] === 'string') {
        baselineRevisions[area] = remoteSnapshot.revisions[area];
      }
      delete pendingOperations[area];
      persist();
    }
    async function flush() {
      if (busy) return { status: 'busy', pending: countPending() };
      if (!countPending()) return { status: 'clean', pending: 0, verifiedAt: verifiedAt };
      busy = true;
      try {
        let remote = await readCloud();
        const work = copyQueueForWork();
        const initialConflicts = conflicts.slice();
        allowedAreas(role).forEach(function (area) {
          Object.keys(work[area].upserts).forEach(function (id) {
            const kind = classify(area, id, 'upsert', work[area].upserts[id], remote.data);
            if (kind === 'applied') markApplied(area, id, 'upsert', work[area].upserts[id], remote.data);
            else if (kind === 'conflict') initialConflicts.push(area + '/' + id);
          });
          Object.keys(work[area].deletes).forEach(function (id) {
            const kind = classify(area, id, 'delete', null, remote.data);
            if (kind === 'applied') markApplied(area, id, 'delete', null, remote.data);
            else if (kind === 'conflict') initialConflicts.push(area + '/' + id);
          });
        });
        if (initialConflicts.length) {
          conflicts = unique(initialConflicts);
          lastError = 'Konflik antarperangkat terdeteksi. Data lokal tetap mengantre dan belum ditimpa.';
          persist();
          return { status: 'conflict', conflicts: conflicts.slice(), pending: countPending() };
        }
        persist();

        for (const area of allowedAreas(role)) {
          const operations = [];
          Object.keys(work[area].upserts).forEach(function (id) {
            const record = work[area].upserts[id];
            const current = queue[area].upserts[id];
            if (current && stableFingerprint(current) === stableFingerprint(record)) {
              operations.push({ kind: 'upsert', id: id, record: record });
            }
          });
          Object.keys(work[area].deletes).forEach(function (id) {
            if (queue[area].deletes[id]) operations.push({ kind: 'delete', id: id });
          });
          for (let offset = 0; offset < operations.length; offset += batchLimit) {
            const batch = operations.slice(offset, offset + batchLimit);
            let batchDone = false;
            for (let attempt = 0; attempt < 3 && !batchDone; attempt++) {
              const activeBatch = batch.filter(function (item) {
                if (item.kind === 'upsert') {
                  const current = queue[area].upserts[item.id];
                  return !!current && stableFingerprint(current) === stableFingerprint(item.record);
                }
                return !!queue[area].deletes[item.id];
              });
              const batchRecords = activeBatch.filter(function (item) { return item.kind === 'upsert'; }).map(function (item) { return item.record; });
              const batchDeletes = activeBatch.filter(function (item) { return item.kind === 'delete'; }).map(function (item) { return item.id; });
              if (!batchRecords.length && !batchDeletes.length) { batchDone = true; break; }
              const expectedRevision = remote.revisions && remote.revisions[area];
              if (typeof expectedRevision !== 'string' || !expectedRevision) {
                throw new Error('MISSING_COLLECTION_REVISION:' + area);
              }
              const request = {
                collection: area, expectedRevision: expectedRevision,
                records: batchRecords, deleteIds: batchDeletes
              };
              const requestFingerprint = stableFingerprint(request);
              const previousOperation = pendingOperations[area];
              const operationId = previousOperation && previousOperation.fingerprint === requestFingerprint
                ? previousOperation.operationId : makeOperationId();
              pendingOperations[area] = { fingerprint: requestFingerprint, operationId: operationId };
              persist();
              const result = await api.compareAndSet({
                collection: area, expectedRevision: expectedRevision,
                operationId: operationId, records: batchRecords, deleteIds: batchDeletes
              });
              if (result && result.status === 'conflict') {
                delete pendingOperations[area];
                remote = await readCloud();
                const racedConflicts = [];
                activeBatch.forEach(function (item) {
                  const kind = classify(area, item.id, item.kind, item.record, remote.data);
                  if (kind === 'applied') markApplied(area, item.id, item.kind, item.record, remote.data);
                  else if (kind === 'conflict') racedConflicts.push(area + '/' + item.id);
                });
                if (racedConflicts.length) {
                  conflicts = unique(racedConflicts);
                  lastError = 'Konflik terdeteksi saat CAS. Perubahan cloud tidak ditimpa.';
                  persist();
                  return { status: 'conflict', conflicts: conflicts.slice(), pending: countPending() };
                }
                persist();
                if (attempt === 2) {
                  lastError = 'Cloud terus berubah selama sinkronisasi. Coba lagi setelah beberapa saat.';
                  return { status: 'unverified', pending: countPending(), message: lastError };
                }
                continue;
              }
              if (!result || result.status === 'pending' || result.status === 'not_found') {
                remote = await readCloud();
                if (verifyBatch(area, batchRecords, batchDeletes, remote)) {
                  applyVerifiedBatch(area, batchRecords, batchDeletes, remote);
                  batchDone = true;
                  continue;
                }
                lastError = 'Cloud belum mengonfirmasi operasi. Antrean tetap tersimpan untuk percobaan berikutnya.';
                persist();
                return { status: 'unverified', pending: countPending(), message: lastError };
              }
              if (result.status !== 'success') {
                delete pendingOperations[area];
                persist();
                throw new Error(result.code || result.message || 'CAS_WRITE_FAILED');
              }
              remote = await readCloud();
              if (!verifyBatch(area, batchRecords, batchDeletes, remote)) {
                lastError = 'Read-back belum cocok dengan perubahan yang dikirim. Antrean tetap disimpan.';
                persist();
                return { status: 'unverified', pending: countPending(), message: lastError };
              }
              applyVerifiedBatch(area, batchRecords, batchDeletes, remote);
              batchDone = true;
            }
          }
        }
        conflicts = [];
        lastError = '';
        verifiedAt = new Date().toISOString();
        persist();
        return { status: 'verified', pending: countPending(), verifiedAt: verifiedAt };
      } catch (error) {
        lastError = String(error && error.message || error);
        persist();
        return { status: 'error', pending: countPending(), message: lastError };
      } finally {
        busy = false;
      }
    }

    return {
      init: init,
      track: track,
      merge: merge,
      replaceFromCloud: replaceFromCloud,
      restoreLocalOnly: restoreLocalOnly,
      readCloud: readCloud,
      flush: flush,
      countPending: countPending,
      resolveConflict: resolveConflict,
      get conflicts() { return conflicts.slice(); },
      get verifiedAt() { return verifiedAt; },
      get lastError() { return lastError; },
      get baselineRevisions() { return clone(baselineRevisions); },
      get lastRemoteSnapshot() { return clone(lastRemoteSnapshot); },
      get busy() { return busy; },
      get role() { return role; }
    };
  }

  const api = {
    createEngine: createEngine,
    DATA: DATA,
    matchesWrittenRecord: matchesWrittenRecord,
    stableFingerprint: stableFingerprint,
    SERVER_OWNED_AREAS: SERVER_OWNED_AREAS.slice(),
    TEAM_AREAS: TEAM_AREAS.slice(),
    MAX_BATCH_RECORDS: MAX_BATCH_RECORDS
  };
  root.CSKSafeSync = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : {});
