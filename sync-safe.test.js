'use strict';

const assert = require('node:assert/strict');
const SafeSync = require('./sync-safe.js');
const businessMap = require('./business-map.js');

function makeStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
    values
  };
}
function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
function makeDb() {
  return {
    leads: [], clients: [], projects: [], finance: [], memory: [], marketingSpend: [],
    materials: [], suppliers: [], projectActualCosts: [], costSheets: [], services: [],
    purchaseOrders: [], quotationSnapshots: [], quotations: [], invoices: [],
    invoicePayments: [], legacyCostings: [], projectCosts: []
  };
}
function revision(rows) {
  return SafeSync.stableFingerprint((rows || []).slice().sort((a, b) => String(a.id).localeCompare(String(b.id))));
}
function makeApi(initialData, role, options) {
  const opts = options || {};
  const state = { data: clone(initialData || {}), calls: [], beforeCompare: opts.beforeCompare || null };
  function snapshot() {
    const data = {};
    const revisions = {};
    Object.keys(SafeSync.DATA).forEach(area => {
      data[area] = clone(state.data[area] || []);
      revisions[area] = revision(data[area]);
    });
    data.invoicePayments = clone(state.data.invoicePayments || []);
    data.legacyCostings = clone(state.data.legacyCostings || []);
    data.projectCosts = clone(state.data.projectCosts || []);
    return { status: 'success', identity: { role }, data, revisions };
  }
  return {
    state,
    async getSnapshot() { return snapshot(); },
    async compareAndSet(request) {
      state.calls.push(clone(request));
      if (state.beforeCompare) state.beforeCompare(state, request, state.calls.length);
      if (opts.throwBeforeWriteOnce && state.calls.length === 1) throw new Error('simulated network interruption');
      const current = revision(state.data[request.collection] || []);
      if (current !== request.expectedRevision) {
        return { status: 'conflict', currentRevision: current, code: 'SYNC_CONFLICT' };
      }
      if (!opts.dropWrites) {
        const rows = state.data[request.collection] || (state.data[request.collection] = []);
        request.records.forEach(record => {
          const index = rows.findIndex(row => String(row.id) === String(record.id));
          const incoming = opts.serverTransform ? opts.serverTransform(clone(record), request) : clone(record);
          if (index >= 0) rows[index] = { ...rows[index], ...incoming };
          else rows.push(incoming);
        });
        (request.deleteIds || []).forEach(id => {
          const index = rows.findIndex(row => String(row.id) === String(id));
          if (index >= 0) rows.splice(index, 1);
        });
      }
      return { status: 'success', revision: revision(state.data[request.collection] || []) };
    }
  };
}
function makeEngine(storage, api) {
  let sequence = 0;
  return SafeSync.createEngine(storage, api, {
    idFactory: () => 'test-operation-' + (++sequence).toString().padStart(4, '0'),
    maxBatchRecords: 40
  });
}

async function run() {
  // Queue persistence survives a page reload and keeps local changes pending.
  {
    const storage = makeStorage();
    const api = makeApi({ leads: [], clients: [], projects: [] }, 'owner');
    const db = makeDb();
    const engine = makeEngine(storage, api);
    engine.init(db, 'owner');
    engine.merge(await api.getSnapshot(), db, 'owner');
    db.leads.push({ id: 'L-1', name: 'Offline lead', status: 'new' });
    engine.track(db, 'owner');
    assert.equal(engine.countPending(), 1);
    const restarted = makeEngine(storage, api);
    restarted.init(db, 'owner');
    assert.equal(restarted.countPending(), 1, 'pending upsert persists across reload');
  }

  // Pending Owner queues are isolated by authenticated account, not only by role.
  {
    const storage = makeStorage();
    const api = makeApi({ leads: [], clients: [], projects: [] }, 'owner');
    const ownerDb = makeDb();
    const ownerA = makeEngine(storage, api);
    ownerA.init(ownerDb, 'owner', 'owner-a@example.test');
    ownerA.merge(await api.getSnapshot(), ownerDb, 'owner');
    ownerDb.leads.push({ id: 'L-A', name: 'Account A only', status: 'new' });
    ownerA.track(ownerDb, 'owner');
    const ownerB = makeEngine(storage, api);
    ownerB.init(makeDb(), 'owner', 'owner-b@example.test');
    assert.equal(ownerB.countPending(), 0, 'another Owner account cannot load the first account queue');
    const ownerARestart = makeEngine(storage, api);
    ownerARestart.init(ownerDb, 'owner', 'owner-a@example.test');
    assert.equal(ownerARestart.countPending(), 1, 'the original account queue survives reload');
  }

  // Project Actual Costs replicate to another device and feed HPP/Business Map from the same current collection.
  {
    const remoteData = {
      leads: [], clients: [],
      projects: [{ id: 'P-1', title: 'Booth Alpha', status: 'ongoing', value: 200000, deadline: '2026-12-31' }],
      finance: [], memory: [], marketingSpend: [], materials: [], suppliers: [],
      projectActualCosts: [],
      costSheets: [{ id: 'HPP-1', projectId: 'P-1', materialTotal: 50000, labor: 20000, other: 5000, total: 75000, updatedAt: '2026-12-01T00:00:00.000Z' }],
      services: [], purchaseOrders: [], quotationSnapshots: [], quotations: [], invoices: [],
      invoicePayments: [], legacyCostings: [],
      projectCosts: [{ id: 'OLD-COST', projectId: 'P-1', amount: 90000 }]
    };
    const api = makeApi(remoteData, 'owner');
    const deviceA = makeDb();
    const engineA = makeEngine(makeStorage(), api);
    engineA.init(deviceA, 'owner', 'owner@example.test');
    engineA.merge(await api.getSnapshot(), deviceA, 'owner');
    const actualCost = {
      id: 'PCOST-1', projectId: 'P-1', date: '2026-12-13', category: 'Material',
      source: 'internal', description: 'Acrylic 5 mm', vendor: '', qty: 2,
      unitPrice: 15000, amount: 30000, paymentStatus: 'unpaid',
      reference: '', notes: '', createdAt: '2026-12-13T00:00:00.000Z',
      updatedAt: '2026-12-13T00:00:00.000Z'
    };
    deviceA.projectActualCosts.push(actualCost);
    engineA.track(deviceA, 'owner');
    const actualCostFlush = await engineA.flush();
    assert.equal(actualCostFlush.status, 'verified', 'Device A commits actual cost with CAS and read-back: ' + JSON.stringify(actualCostFlush));

    const deviceB = makeDb();
    const engineB = makeEngine(makeStorage(), api);
    engineB.init(deviceB, 'owner', 'owner@example.test');
    engineB.merge(await api.getSnapshot(), deviceB, 'owner');
    assert.equal(deviceB.projectActualCosts.length, 1, 'Device B receives the committed actual-cost row');
    assert.equal(deviceB.projectActualCosts[0].id, 'PCOST-1');
    const metrics = businessMap.calculateMetrics(deviceB, {
      startDate: '2026-12-01', endDate: '2026-12-13', today: '2026-12-13'
    });
    const project = metrics.projectProfitability.find(row => row.projectId === 'P-1');
    assert.equal(project.recordedCost, 30000, 'Business Map reads the synced Project Actual Costs collection');
    assert.equal(project.hpp.total, 75000, 'HPP remains the saved cost-sheet estimate');
    assert.equal(project.recordedCostBalance, 170000, 'actual-cost balance updates from the same synced row');
    assert.equal(project.legacyArchivedCostCount, 1, 'legacy Project_Costs is shown only as an archive, not double-counted');
  }

  // Cloud conflicts are surfaced and can be resolved in either direction.
  {
    const storage = makeStorage();
    const api = makeApi({
      leads: [{ id: 'L-1', name: 'Lead One', status: 'new' }],
      clients: [], projects: []
    }, 'owner');
    const db = makeDb();
    const engine = makeEngine(storage, api);
    engine.init(db, 'owner');
    engine.merge(await api.getSnapshot(), db, 'owner');
    db.leads[0].status = 'local-edit';
    engine.track(db, 'owner');
    api.state.data.leads[0].status = 'cloud-edit';
    const result = await engine.flush();
    assert.equal(result.status, 'conflict');
    assert.deepEqual(engine.conflicts, ['leads/L-1'], 'UI receives a stable conflict key');
    const remote = await engine.readCloud();
    engine.resolveConflict('leads', 'L-1', 'cloud', remote, db);
    assert.equal(db.leads[0].status, 'cloud-edit');
    assert.equal(engine.countPending(), 0, 'choosing Cloud removes the pending local edit');
  }
  {
    const storage = makeStorage();
    const api = makeApi({
      leads: [{ id: 'L-1', name: 'Lead One', status: 'new' }],
      clients: [], projects: []
    }, 'owner');
    const db = makeDb();
    const engine = makeEngine(storage, api);
    engine.init(db, 'owner');
    engine.merge(await api.getSnapshot(), db, 'owner');
    db.leads[0].status = 'local-edit';
    engine.track(db, 'owner');
    api.state.data.leads[0].status = 'cloud-edit';
    assert.equal((await engine.flush()).status, 'conflict');
    const remote = await engine.readCloud();
    engine.resolveConflict('leads', 'L-1', 'local', remote, db);
    assert.equal(engine.countPending(), 1, 'choosing Local rebases and keeps the edit queued');
    const result = await engine.flush();
    assert.equal(result.status, 'verified');
    assert.equal(api.state.data.leads[0].status, 'local-edit');
    assert.equal(engine.countPending(), 0);
  }

  // A legacy local backup that disagrees with cloud is shown as a conflict, never silently overwritten.
  {
    const storage = makeStorage();
    const api = makeApi({
      leads: [{ id: 'L-legacy', name: 'Cloud version', status: 'qualified' }],
      clients: [], projects: []
    }, 'owner');
    const db = makeDb();
    db.leads = [{ id: 'L-legacy', name: 'Local backup version', status: 'new' }];
    const engine = makeEngine(storage, api);
    engine.init(db, 'owner');
    engine.merge(await api.getSnapshot(), db, 'owner');
    assert.deepEqual(engine.conflicts, ['leads/L-legacy']);
    assert.equal(db.leads[0].name, 'Local backup version', 'local backup remains visible for a user decision');
    assert.equal((await engine.flush()).status, 'conflict');
    const remote = await engine.readCloud();
    engine.resolveConflict('leads', 'L-legacy', 'cloud', remote, db);
    assert.equal(db.leads[0].name, 'Cloud version');
    assert.equal(engine.countPending(), 0);
  }

  // A local-only legacy row may represent a remote deletion, so it needs explicit review.
  {
    const storage = makeStorage();
    const api = makeApi({ leads: [], clients: [], projects: [] }, 'owner');
    const db = makeDb();
    db.leads = [{ id: 'L-orphan', name: 'Legacy-only row', status: 'new' }];
    const engine = makeEngine(storage, api);
    engine.init(db, 'owner');
    engine.merge(await api.getSnapshot(), db, 'owner');
    assert.deepEqual(engine.conflicts, ['leads/L-orphan']);
    assert.equal((await engine.flush()).status, 'conflict');
    const remote = await engine.readCloud();
    engine.resolveConflict('leads', 'L-orphan', 'cloud', remote, db);
    assert.equal(db.leads.length, 0, 'choosing Cloud accepts the remote deletion');
    assert.equal(engine.countPending(), 0);
  }

  // A concurrent unrelated cloud edit causes a CAS retry, not a false conflict.
  {
    const storage = makeStorage();
    const api = makeApi({
      leads: [
        { id: 'L-1', name: 'Lead One', status: 'new' },
        { id: 'L-2', name: 'Lead Two', status: 'new' }
      ],
      clients: [], projects: []
    }, 'owner', {
      beforeCompare(state, request, callNumber) {
        if (callNumber === 1) state.data.leads[1].status = 'changed-elsewhere';
      }
    });
    const db = makeDb();
    const engine = makeEngine(storage, api);
    engine.init(db, 'owner');
    engine.merge(await api.getSnapshot(), db, 'owner');
    db.leads[0].status = 'contacted';
    engine.track(db, 'owner');
    const result = await engine.flush();
    assert.equal(result.status, 'verified');
    assert.equal(api.state.calls.length, 2, 'CAS retried with the fresh collection revision');
    assert.notEqual(api.state.calls[0].operationId, api.state.calls[1].operationId);
    assert.equal(api.state.data.leads[0].status, 'contacted');
    assert.equal(api.state.data.leads[1].status, 'changed-elsewhere');
  }

  // Owner deletes use the CAS delete list and are verified by a fresh read.
  {
    const storage = makeStorage();
    const api = makeApi({
      leads: [{ id: 'L-1', name: 'Lead One', status: 'new' }],
      clients: [], projects: []
    }, 'owner');
    const db = makeDb();
    const engine = makeEngine(storage, api);
    engine.init(db, 'owner');
    engine.merge(await api.getSnapshot(), db, 'owner');
    db.leads = [];
    engine.track(db, 'owner');
    assert.equal(engine.countPending(), 1);
    const result = await engine.flush();
    assert.equal(result.status, 'verified');
    assert.deepEqual(api.state.calls[0].deleteIds, ['L-1']);
    assert.equal(api.state.data.leads.length, 0);
  }

  // Team can sync CRM only; attempted deletes are restored and server-owned areas are ignored.
  {
    const storage = makeStorage();
    const api = makeApi({
      leads: [{ id: 'L-1', name: 'Lead One', status: 'new' }],
      clients: [], projects: [], materials: [{ id: 'M-1', name: 'Material' }],
      projectActualCosts: [{ id: 'PAC-1', projectId: 'P-1', amount: 100 }],
      invoicePayments: [{ id: 'IP-1' }], legacyCostings: [{ id: 'LC-1' }],
      projectCosts: [{ id: 'PC-1' }]
    }, 'team');
    const db = makeDb();
    const engine = makeEngine(storage, api);
    engine.init(db, 'team');
    engine.merge(await api.getSnapshot(), db, 'team');
    db.materials.push({ id: 'M-2', name: 'Local material edit' });
    db.projectActualCosts.push({ id: 'PAC-2', projectId: 'P-1', amount: 200 });
    db.invoicePayments.push({ id: 'IP-2' });
    db.legacyCostings.push({ id: 'LC-2' });
    db.projectCosts.push({ id: 'PC-2' });
    engine.track(db, 'team');
    assert.equal(db.projectActualCosts.length, 0, 'Team cannot read Owner-only Project Actual Costs');
    assert.equal(engine.countPending(), 0, 'Team cannot queue Project Actual Costs or other Owner-only/server-owned collections');
    db.leads = [];
    const tracked = engine.track(db, 'team');
    assert.equal(tracked.restoredTeamRows, true);
    assert.equal(db.leads.some(row => row.id === 'L-1'), true, 'Team deletion is restored locally');
    assert.equal(engine.countPending(), 0);
  }

  // Exact network retries reuse the same operation ID; changed revisions get a new ID.
  {
    const storage = makeStorage();
    const api = makeApi({ leads: [], clients: [], projects: [] }, 'owner', { throwBeforeWriteOnce: true });
    const db = makeDb();
    const engine = makeEngine(storage, api);
    engine.init(db, 'owner', 'owner-idempotent@example.test');
    engine.merge(await api.getSnapshot(), db, 'owner');
    db.leads.push({ id: 'L-retry', name: 'Retry lead', status: 'new' });
    engine.track(db, 'owner');
    assert.equal((await engine.flush()).status, 'error', 'first transport attempt is interrupted');
    assert.equal(engine.countPending(), 1, 'interrupted request remains queued');
    const restarted = makeEngine(storage, api);
    restarted.init(db, 'owner', 'owner-idempotent@example.test');
    assert.equal((await restarted.flush()).status, 'verified', 'second attempt completes after page reload');
    assert.equal(api.state.calls.length, 2);
    assert.equal(api.state.calls[0].operationId, api.state.calls[1].operationId, 'same exact request reuses its idempotency key across reload');
    assert.equal(restarted.countPending(), 0);
  }

  // Server-managed timestamps are merged back locally and do not create a false second edit.
  {
    const storage = makeStorage();
    const api = makeApi({ leads: [], clients: [], projects: [], projectActualCosts: [] }, 'owner', {
      serverTransform: record => ({ ...record, updatedAt: '2026-12-13T12:00:00.000Z' })
    });
    const db = makeDb();
    const engine = makeEngine(storage, api);
    engine.init(db, 'owner', 'owner-timestamp@example.test');
    engine.merge(await api.getSnapshot(), db, 'owner');
    db.projectActualCosts.push({
      id: 'PCOST-TIME', projectId: 'P-1', amount: 12000, qty: 1, unitPrice: 12000,
      updatedAt: '2026-12-13T11:59:00.000Z'
    });
    engine.track(db, 'owner');
    assert.equal((await engine.flush()).status, 'verified');
    assert.equal(db.projectActualCosts[0].updatedAt, '2026-12-13T12:00:00.000Z', 'verified server timestamp is reflected locally');
    assert.equal(engine.countPending(), 0);
    engine.merge(await api.getSnapshot(), db, 'owner');
    assert.equal(engine.countPending(), 0, 'a subsequent pull does not requeue the server timestamp');
    assert.deepEqual(engine.conflicts, []);
  }

  // A success response is not enough: the client retains the queue until read-back matches.
  {
    const storage = makeStorage();
    const api = makeApi({ leads: [], clients: [], projects: [] }, 'owner', { dropWrites: true });
    const db = makeDb();
    const engine = makeEngine(storage, api);
    engine.init(db, 'owner');
    engine.merge(await api.getSnapshot(), db, 'owner');
    db.leads.push({ id: 'L-9', name: 'Unverified lead', status: 'new' });
    engine.track(db, 'owner');
    const result = await engine.flush();
    assert.equal(result.status, 'unverified');
    assert.equal(engine.countPending(), 1, 'unverified writes remain queued');
  }
  {
    const storage = makeStorage();
    const api = makeApi({ leads: [], clients: [], projects: [] }, 'owner');
    const db = makeDb();
    const engine = makeEngine(storage, api);
    engine.init(db, 'owner');
    engine.merge(await api.getSnapshot(), db, 'owner');
    db.leads.push({ id: 'L-10', name: 'Verified lead', status: 'new' });
    engine.track(db, 'owner');
    const result = await engine.flush();
    assert.equal(result.status, 'verified');
    assert.equal(engine.countPending(), 0);
    assert.ok(engine.verifiedAt);
  }

  // Read-only/server-owned collections are not part of the writable sync contract.
  assert.deepEqual(SafeSync.TEAM_AREAS, ['leads', 'clients', 'projects']);
  assert.equal(SafeSync.DATA.legacyCostings, undefined);
  assert.equal(SafeSync.DATA.projectCosts, undefined);
  assert.equal(SafeSync.DATA.invoicePayments, undefined);
  assert.deepEqual(SafeSync.SERVER_OWNED_AREAS, ['invoicePayments', 'legacyCostings', 'projectCosts']);

  console.log('CSK Safe Sync queue, conflict recovery, CAS retry, role gates and read-back tests passed.');
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
