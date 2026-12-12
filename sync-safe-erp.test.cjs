'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createEngine, DATA, MAX_BATCH_RECORDS } = require('./sync-safe-erp.js');

const areas = Object.keys(DATA);
const endpoint = 'https://script.google.com/macros/s/TEST_DEPLOYMENT_ID/exec';

function emptyDb() {
  return Object.fromEntries(areas.map(area => [area, []]));
}
function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
function fingerprint(record) {
  return JSON.stringify(Object.keys(record).sort().map(key => [key, record[key]]));
}
function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); }
  };
}
function fakeLab(initial) {
  const rows = clone(initial);
  const writes = [];
  const reads = [];
  return {
    rows, writes, reads,
    fetch: async (_url, options = {}) => {
      assert.equal(options.method, 'POST', 'Safe Sync must use POST for both reads and writes');
      const payload = JSON.parse(options.body || '{}');
      if (payload.action === 'read') {
        reads.push(payload);
        return {
          ok: true,
          type: 'cors',
          json: async () => ({ status: 'success', protocolVersion: 2, data: clone(rows) })
        };
      }
      writes.push(payload);
      assert.equal(payload.protocolVersion, 2);
      if (payload.action !== 'sync_all') throw new Error('Unexpected action: ' + payload.action);

      let valid = true;
      const pending = [];
      areas.forEach(area => {
        const sheetName = DATA[area].sheet;
        const versions = payload.expectedRecords && payload.expectedRecords[sheetName];
        (payload[area] || []).forEach(record => {
          const id = String(record.id);
          const index = rows[area].findIndex(row => String(row.id) === id);
          const expected = versions && Object.prototype.hasOwnProperty.call(versions, id)
            ? versions[id] : undefined;
          const current = index < 0 ? null : rows[area][index];
          if (expected === undefined ||
              (expected === null ? !!current : (!current || fingerprint(current) !== expected))) {
            valid = false;
          }
          pending.push({ area, record, index });
        });
      });
      if (valid) pending.forEach(({ area, record, index }) => {
        if (index < 0) rows[area].push(clone(record));
        else rows[area][index] = clone(record);
      });
      return { type: 'opaque' };
    }
  };
}

test('ERP Safe Sync maps only client-writable domains; payment and reservation ledgers remain server-owned', () => {
  assert.deepEqual(areas, [
    'leads','clients','projects','finance','memory','marketingSpend','materials',
    'costSheets','services','suppliers','purchaseOrders','quotationSnapshots','quotations',
    'invoices','salesOrders','inventoryTransactions'
  ]);
  assert.equal(Object.values(DATA).some(item => item.sheet === 'Invoice_Payments'), false);
  assert.equal(Object.values(DATA).some(item => item.sheet === 'Inventory_Reservations'), false);
  assert.equal(Object.values(DATA).some(item => item.sheet === 'Costings'), false);
  assert.equal(Object.values(DATA).some(item => item.sheet === 'Project_Costs'), false);
  assert.equal(MAX_BATCH_RECORDS, 40);
});

test('ERP Safe Sync verifies nested HPP, quotation, invoice, Sales Order and inventory snapshots', async () => {
  const lab = fakeLab(emptyDb());
  const db = emptyDb();
  const engine = createEngine(memoryStorage(), lab.fetch);
  engine.init(db);

  db.materials.push({
    id: 'QA-LAB-MAT-PVC-001', sku: 'PVC-001', name: 'PVC Board',
    unit: 'm2', purchaseUnit: 'sheet', conversionFactor: 2.9768,
    unitPrice: 58800, status: 'active'
  });
  db.costSheets.push({
    id: 'QA-LAB-HPP-001', projectId: 'QA-LAB-PROJECT-001',
    items: [{ materialId: 'QA-LAB-MAT-PVC-001', qty: 1.25, unit: 'm2',
      materialSnapshot: { unit: 'm2', purchaseUnit: 'sheet', factor: 2.9768 } }]
  });
  db.services.push({ id: 'QA-LAB-SVC-001', sku: 'SVC-001', name: 'Fabrication', basePrice: 250000 });
  db.suppliers.push({ id: 'QA-LAB-SUP-001', name: 'Synthetic Supplier', category: 'material', verificationStatus: 'candidate' });
  db.purchaseOrders.push({
    id: 'QA-LAB-PO-001', supplier: 'Supplier TEST',
    items: [{ materialId: 'QA-LAB-MAT-PVC-001', qty: 1, unit: 'sheet', conversionFactor: 2.9768 }],
    total: 175000, status: 'draft'
  });
  db.quotationSnapshots.push({
    id: 'QA-LAB-QSNAP-001', projectId: 'QA-LAB-PROJECT-001',
    lines: [{ materialId: 'QA-LAB-MAT-PVC-001', qty: 1.25, unit: 'm2', unitPrice: 58800 }]
  });
  db.quotations.push({
    id: 'QA-LAB-QUO-001', docNo: 'QUO-TEST-001',
    lines: [{ name: 'Display', qty: 1, unitPrice: 1000000 }],
    sourceCostSheetSnapshot: { id: 'QA-LAB-HPP-001', items: [{ qty: 2 }] },
    status: 'approved'
  });
  db.invoices.push({
    id: 'QA-LAB-INV-001', docNo: 'INV-TEST-001',
    lines: [{ name: 'Display', qty: 1, unitPrice: 1000000 }],
    total: 1000000, status: 'unpaid'
  });
  db.salesOrders.push({
    id: 'QA-LAB-SO-001', quotationId: 'QA-LAB-QUO-001',
    items: [{ materialId: 'QA-LAB-MAT-PVC-001' }],
    history: [{ status: 'awaiting_dp' }],
    sourceCostSheetSnapshot: { id: 'QA-LAB-HPP-001' },
    status: 'awaiting_dp'
  });
  db.inventoryTransactions.push({
    id: 'QA-LAB-ITX-001', materialId: 'QA-LAB-MAT-PVC-001',
    movement: 'opening', qty: 10, unit: 'm2', date: '2026-12-07'
  });

  engine.track(db);
  assert.equal(engine.countPending(), 10);
  const result = await engine.flush(endpoint, '');
  assert.equal(result.status, 'verified');
  assert.equal(engine.countPending(), 0);
  assert.equal(lab.writes.length, 1);
  const writtenAreas = Object.keys(lab.writes[0]).filter(key => Array.isArray(lab.writes[0][key])).sort();
  assert.deepEqual(writtenAreas, [
    'costSheets','inventoryTransactions','invoices','materials','purchaseOrders',
    'quotationSnapshots','quotations','salesOrders','services','suppliers'
  ]);
  assert.deepEqual(lab.rows.costSheets[0].items, db.costSheets[0].items);
  assert.deepEqual(lab.rows.suppliers[0], db.suppliers[0]);
  assert.deepEqual(lab.rows.quotations[0].sourceCostSheetSnapshot, db.quotations[0].sourceCostSheetSnapshot);
  assert.deepEqual(lab.rows.salesOrders[0].history, db.salesOrders[0].history);
  assert.equal(Object.prototype.hasOwnProperty.call(lab.writes[0], 'invoicePayments'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(lab.writes[0], 'inventoryReservations'), false);
});

test('ERP Safe Sync rehydrates pending Owner edits from durable queue after browser reload', async () => {
  const lab = fakeLab(emptyDb());
  const storage = memoryStorage();
  const firstDb = emptyDb();
  const first = createEngine(storage, lab.fetch);
  first.init(firstDb);
  first.merge(clone(lab.rows), firstDb);

  firstDb.materials.push({
    id: 'QA-LAB-MAT-PENDING-001', sku: 'PVC-PENDING-001',
    name: 'Unsynced local material', unit: 'sheet', status: 'draft'
  });
  first.track(firstDb);
  assert.equal(first.countPending(), 1);

  // Owner's full business DB is not persisted; only queue + baseline survive.
  const reloadedDb = clone(lab.rows);
  const reopened = createEngine(storage, lab.fetch);
  reopened.init(reloadedDb);
  reopened.merge(clone(lab.rows), reloadedDb);
  const recovered = reloadedDb.materials.find(row => row.id === 'QA-LAB-MAT-PENDING-001');
  assert.ok(recovered, 'pending record must be restored from queue after login/reload');
  assert.equal(recovered.name, 'Unsynced local material');
  assert.equal(reopened.countPending(), 1);

  const result = await reopened.flush(endpoint, '');
  assert.equal(result.status, 'verified');
  assert.equal(reopened.countPending(), 0);
  assert.equal(lab.rows.materials[0].name, 'Unsynced local material');
});

test('ERP Safe Sync detects a cloud edit to a HPP/document record and keeps local work pending', async () => {
  const initial = emptyDb();
  initial.quotations.push({
    id: 'QA-LAB-QUO-002', status: 'draft',
    lines: [{ name: 'Initial', qty: 1, unitPrice: 100 }]
  });
  const lab = fakeLab(initial);
  const db = clone(initial);
  const engine = createEngine(memoryStorage(), lab.fetch);
  engine.init(db);
  engine.merge(clone(lab.rows), db);

  db.quotations[0].status = 'approved';
  engine.track(db);
  lab.rows.quotations[0].status = 'rejected';

  const result = await engine.flush(endpoint, '');
  assert.equal(result.status, 'conflict');
  assert.deepEqual(result.conflicts, ['quotations/QA-LAB-QUO-002']);
  assert.equal(engine.countPending(), 1);
  assert.equal(lab.rows.quotations[0].status, 'rejected');
  assert.equal(lab.writes.length, 0, 'stale local snapshot must not overwrite cloud');
});

test('ERP Safe Sync returns a structured conflict when the server rejects a race at write time', async () => {
  const db = emptyDb();
  const storage = memoryStorage();
  const writes = [];
  const fetch = async (_url, options = {}) => {
    const payload = JSON.parse(options.body || '{}');
    if (payload.action === 'read') {
      return {
        ok: true, type: 'cors',
        json: async () => ({ status: 'success', protocolVersion: 2, data: emptyDb() })
      };
    }
    writes.push(payload);
    return {
      ok: true, type: 'basic',
      json: async () => ({
        status: 'error', code: 'SYNC_CONFLICT',
        message: 'Data berubah di server sebelum penulisan.',
        conflicts: ['materials/QA-LAB-MAT-RACE-001']
      })
    };
  };
  const engine = createEngine(storage, fetch);
  engine.init(db);
  db.materials.push({ id:'QA-LAB-MAT-RACE-001', sku:'RACE-001', status:'draft' });
  engine.track(db);

  const result = await engine.flush(endpoint, '');
  assert.equal(writes.length, 1);
  assert.equal(result.status, 'conflict');
  assert.deepEqual(result.conflicts, ['materials/QA-LAB-MAT-RACE-001']);
  assert.equal(engine.countPending(), 1);
});

test('ERP Safe Sync batches large Material Master deltas at 40 records', async () => {
  const lab = fakeLab(emptyDb());
  const db = emptyDb();
  const engine = createEngine(memoryStorage(), lab.fetch);
  engine.init(db);
  db.materials = Array.from({ length: 42 }, (_, index) => ({
    id: 'QA-LAB-MAT-BATCH-' + index,
    sku: 'MAT-' + index,
    name: 'Synthetic material ' + index,
    unit: 'sheet',
    purchaseUnit: 'sheet',
    conversionFactor: 1,
    status: 'draft'
  }));
  engine.track(db);
  const result = await engine.flush(endpoint, '');
  assert.equal(result.status, 'verified');
  assert.deepEqual(lab.writes.map(batch => batch.materials.length), [40, 2]);
  assert.ok(lab.writes.every(batch => Object.values(batch).filter(Array.isArray).flat().length <= 40));
  assert.equal(lab.rows.materials.length, 42);
});
