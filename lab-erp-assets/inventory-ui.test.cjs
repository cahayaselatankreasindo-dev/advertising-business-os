'use strict';

const assert = require('node:assert/strict');
const InventoryUI = require('./inventory.js');
const InventoryEngine = require('./inventory-engine.js');

const material = {
  id: 'QA-LAB-MAT-0001',
  sku: 'PVC-001',
  name: 'PVC Board 3 mm',
  category: 'PVC',
  unit: 'lembar',
  status: 'active',
  reorderPoint: 8
};
const salesOrder = {
  id: 'QA-LAB-SO-0001',
  orderNo: 'SO-CSK-2026-00001',
  projectId: 'QA-LAB-PROJ-0001',
  projectName: 'Display Retail',
  status: 'ready_production'
};
const opening = {
  id: 'QA-LAB-ITX-OPENING-0001',
  transactionNo: 'STK-CSK-2026-00001',
  materialId: material.id,
  materialName: material.name,
  movement: 'opening',
  qty: 12,
  unit: material.unit,
  date: '2026-12-08',
  createdAt: '2026-12-08T08:00:00.000Z'
};
const reservation = {
  id: 'QA-LAB-RSV-0001',
  reservationNo: 'RSV-CSK-2026-00001',
  salesOrderId: salesOrder.id,
  projectId: salesOrder.projectId,
  materialId: material.id,
  materialName: material.name,
  qty: 5,
  unit: material.unit,
  status: 'active'
};
const data = {
  materials: [material],
  projects: [{ id: salesOrder.projectId, title: salesOrder.projectName }],
  salesOrders: [salesOrder],
  purchaseOrders: [],
  inventoryTransactions: [opening],
  inventoryReservations: [reservation]
};

const view = InventoryUI.calculateStockView(data, InventoryEngine);
assert.equal(view.rows.length, 1);
assert.equal(view.rows[0].onHand, 12);
assert.equal(view.rows[0].reserved, 5);
assert.equal(view.rows[0].available, 7);
assert.equal(view.lowStockCount, 1);
assert.equal(view.activeReservationCount, 1);

const transaction = InventoryUI.buildTransaction({
  materialId: material.id,
  movement: 'adjustment_in',
  qty: '2',
  unit: material.unit,
  date: '2026-12-08',
  notes: 'Koreksi hasil stock opname'
}, data, InventoryEngine, 'owner@example.test');
assert.match(transaction.id, /^QA-LAB-ITX-[A-Za-z0-9_-]{8,100}$/);
assert.match(transaction.transactionNo, /^STK-CSK-2026-\d{5}$/);
assert.equal(transaction.movement, 'adjustment_in');
assert.equal(transaction.qty, 2);

const po = {
  id: 'QA-LAB-PO-0001',
  items: [{ materialId: material.id, qty: 10, unit: 'lembar' }]
};
assert.equal(InventoryUI.poRemainingQty(po, material.id, [
  { purchaseOrderId: po.id, materialId: material.id, movement: 'receipt', qty: 4 }
]), 6);

assert.throws(() => InventoryUI.buildTransaction({
  materialId: material.id,
  movement: 'adjustment_out',
  qty: 1,
  unit: material.unit,
  date: '2026-12-08',
  notes: ''
}, data, InventoryEngine, 'owner@example.test'), /Alasan penyesuaian stok wajib diisi/);

console.log('CSK ERP LAB inventory UI tests passed (stock balances, reservations, reorder threshold, QA-LAB transaction IDs, append-only numbering, PO receipt balance, adjustment reason).');
