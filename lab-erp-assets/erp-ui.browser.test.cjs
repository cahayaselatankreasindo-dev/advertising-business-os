'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const repoRoot = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');

function extractFunction(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, 'Missing function in ERP shell: ' + signature);
  const open = source.indexOf('{', start);
  assert.notEqual(open, -1, 'Missing function body: ' + signature);
  let depth = 0;
  let quote = '';
  let escaped = false;
  let lineComment = false;
  let blockComment = false;

  for (let i = open; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];
    if (lineComment) {
      if (ch === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (ch === '*' && next === '/') { blockComment = false; i += 1; }
      continue;
    }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '/' && next === '/') { lineComment = true; i += 1; continue; }
    if (ch === '/' && next === '*') { blockComment = true; i += 1; continue; }
    if (ch === "'" || ch === '"' || ch === String.fromCharCode(96)) { quote = ch; continue; }
    if (ch === '{') depth += 1;
    if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error('Unclosed function body: ' + signature);
}

async function main() {
  const erpHtml = read('apps-script-lab/ErpIndex.html');
  const supplierScriptAt = erpHtml.indexOf('lab-erp-assets/supplier-master.js');
  const deliveryScriptAt = erpHtml.indexOf('lab-erp-assets/project-delivery.js');
  const inventoryEngineAt = erpHtml.indexOf('lab-erp-assets/inventory-engine.js');
  const inventoryScriptAt = erpHtml.indexOf('lab-erp-assets/inventory.js');

  assert.ok(supplierScriptAt >= 0, 'ERP shell must load Supplier Master UI');
  assert.ok(deliveryScriptAt >= 0, 'ERP shell must load Project Delivery engine');
  assert.ok(inventoryEngineAt >= 0 && inventoryScriptAt > inventoryEngineAt,
    'Inventory engine must load before Inventory UI');
  assert.ok(erpHtml.includes('id="supplier-master-app"'), 'Supplier Master page root must exist');
  assert.ok(erpHtml.includes('id="inventory-app"'), 'Inventory page root must exist');
  assert.ok(erpHtml.includes('lab-erp-assets/material-master.js'), 'Material Master UI must be loaded');
  assert.ok(erpHtml.includes('id="svc-supplierId"'), 'Services must expose supplier linkage');
  assert.ok(erpHtml.includes('id="svc-price-source"') && erpHtml.includes('id="svc-price-date"'),
    'Services must capture item-level price source and date');
  assert.ok(erpHtml.includes('id="po-supplier-id"'), 'Purchasing must expose supplier selection');
  assert.ok(erpHtml.includes("db.suppliers.filter(x=>String(x.verificationStatus||'').toLowerCase()==='verified')"),
    'Purchasing supplier selector must only offer verified suppliers');
  assert.ok(erpHtml.includes("if (page === 'services') renderServices();") &&
    erpHtml.includes("if (page === 'purchasing') renderPurchasing();"),
    'Services and Purchasing navigation must invoke their renderers');
  assert.ok(erpHtml.includes("page === 'suppliers' && window.CSKSupplierMaster"),
    'Supplier Master navigation must invoke its UI');
  assert.ok(erpHtml.includes("page === 'inventory' && typeof window.renderInventory"),
    'Inventory navigation must invoke its UI');
  assert.ok(erpHtml.includes('renderSOPChecklist(p)'),
    'Project cards must render the Project Delivery checklist');
  assert.ok(erpHtml.includes('PROJECT_DELIVERY_ENGINE.toggle(proj.sopChecklist'),
    'Project Delivery toggle must use the shared checklist engine');

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(
      '<!doctype html><html><head><meta charset="utf-8">' +
      '<style>body{font-family:Arial,sans-serif;margin:0;padding:12px}' +
      '.overflow-x-auto{overflow-x:auto}.hidden{display:none}</style></head>' +
      '<body><main id="supplier-master-app"></main>' +
      '<main id="inventory-app"></main>' +
      '<main id="project-delivery-checklist"></main></body></html>'
    );

    await page.addScriptTag({ path: path.join(__dirname, 'supplier-master.js') });
    await page.evaluate(() => {
      window.__supplierRole = 'owner';
      window.__supplierRows = [
        {
          id: 'QA-LAB-SUP-001', legalName: 'PT Vendor Alfa', displayName: 'Vendor Alfa',
          category: 'material', productService: 'PVC Board', phone: '+62 812-3456-7890',
          verificationStatus: 'verified', verificationSource: 'Website resmi dan quotation',
          verifiedBy: 'owner@example.test', evidenceReference: 'DOC-QA-001', lastVerifiedAt: '2026-12-12'
        },
        {
          id: 'QA-LAB-SUP-002', legalName: 'PT Vendor Beta', displayName: 'Vendor Beta',
          category: 'jasa', productService: 'Instalasi', verificationStatus: 'candidate'
        }
      ];
      window.CSKSupplierMasterBridge = {
        getData: () => ({ suppliers: window.__supplierRows }),
        isOwner: () => window.__supplierRole === 'owner',
        getIdentity: () => ({ email: 'owner@example.test' }),
        replaceSuppliers: (rows) => { window.__supplierRows = rows; },
        save: async () => true,
        toast: () => {}
      };
      window.CSKSupplierMaster.render();
    });

    const supplierRoot = page.locator('#supplier-master-app');
    await supplierRoot.getByText('Supplier Master CSK').waitFor();
    await supplierRoot.getByText('Vendor Alfa').first().waitFor();
    await supplierRoot.locator('#sm-search').fill('Vendor Alfa');
    await supplierRoot.getByText('Vendor Alfa').first().waitFor();
    assert.equal(await supplierRoot.getByText('Vendor Beta').count(), 0,
      'Supplier search must filter non-matching rows');
    await supplierRoot.locator('[data-sm-action="add"]').click();
    await page.locator('#csk-supplier-master-editor').waitFor();
    assert.equal(await page.locator('#sm-title').textContent(), 'Tambah Supplier');

    await page.evaluate(() => {
      window.__supplierRole = 'team';
      window.CSKSupplierMaster.render();
    });
    await supplierRoot.getByText('Akses Owner diperlukan.').waitFor();
    assert.equal(await supplierRoot.locator('[data-sm-action="add"]').count(), 0,
      'Team must not receive Supplier Master write controls');

    await page.addScriptTag({ path: path.join(__dirname, 'inventory-engine.js') });
    await page.addScriptTag({ path: path.join(__dirname, 'inventory.js') });
    const inventoryRendered = await page.evaluate(() => {
      window.__inventoryRole = 'owner';
      window.CSKInventoryBridge = {
        getData: () => ({
          materials: [{
            id: 'QA-LAB-MAT-001', sku: 'QA-PVC-001', name: 'PVC Board 3mm',
            category: 'PVC', unit: 'lembar', status: 'active', reorderPoint: 5
          }],
          projects: [{ id: 'QA-LAB-PRJ-001', title: 'Project QA', status: 'ongoing' }],
          costSheets: [], salesOrders: [], purchaseOrders: [],
          inventoryTransactions: [], inventoryReservations: []
        }),
        isOwner: () => window.__inventoryRole === 'owner',
        getIdentity: () => ({ email: 'owner@example.test' }),
        reserveSalesOrderStock: async () => ({ status: 'verified' }),
        releaseSalesOrderReservation: async () => ({ status: 'verified' }),
        toast: () => {}
      };
      return window.CSKInventoryUI.render(window);
    });
    assert.equal(inventoryRendered, true, 'Inventory UI must render with the supported bridge');

    const inventoryRoot = page.locator('#inventory-app');
    await inventoryRoot.getByText('Saldo material').waitFor();
    await inventoryRoot.getByText('PVC Board 3mm', { exact: true }).waitFor();
    await inventoryRoot.locator('#inventory-transaction-form').waitFor();
    await inventoryRoot.getByRole('button', { name: 'Simpan transaksi stok' }).waitFor();

    await page.evaluate(() => {
      window.__inventoryRole = 'team';
      window.CSKInventoryUI.render(window);
    });
    await inventoryRoot.getByText('Mode lihat saja.').waitFor();
    assert.equal(await inventoryRoot.locator('#inventory-transaction-form').count(), 0,
      'Team must not receive inventory movement controls');

    await page.addScriptTag({ path: path.join(__dirname, 'project-delivery.js') });
    const renderFunction = extractFunction(erpHtml, 'function renderSOPChecklist(project)');
    const toggleFunction = extractFunction(erpHtml, 'function toggleSOP(projectId, stageKey, checked)');
    const harness = [
      'const PROJECT_DELIVERY_ENGINE = window.CSKProjectDeliveryEngine;',
      'const SOP_STAGES = PROJECT_DELIVERY_ENGINE.getStages();',
      'function escapeInvoiceHtml(value) {',
      '  return String(value == null ? "" : value).replace(/[&<>]/g, function(ch) {',
      '    return {"&":"&amp;","<":"&lt;",">":"&gt;"}[ch];',
      '  });',
      '}',
      'const db = { projects: [{ id: "QA-LAB-PRJ-001", sopChecklist: "" }] };',
      'let saveCount = 0;',
      'function saveDB() { saveCount += 1; }',
      renderFunction,
      toggleFunction,
      'window.__projectDb = db;',
      'window.__projectSaveCount = () => saveCount;',
      'window.renderSOPChecklist = renderSOPChecklist;',
      'window.toggleSOP = toggleSOP;'
    ].join('\n');
    await page.addScriptTag({ content: harness });

    await page.evaluate(() => {
      document.getElementById('project-delivery-checklist').innerHTML =
        window.renderSOPChecklist(window.__projectDb.projects[0]);
    });
    const checklist = page.locator('#project-delivery-checklist');
    assert.equal(await checklist.locator('input[type="checkbox"]').count(), 9,
      'Project Delivery must render all nine workflow stages');
    assert.equal(await checklist.locator('[role="progressbar"]').getAttribute('aria-valuenow'), '0');

    await page.evaluate(() => window.toggleSOP('QA-LAB-PRJ-001', 'Brief', true));
    await page.evaluate(() => {
      document.getElementById('project-delivery-checklist').innerHTML =
        window.renderSOPChecklist(window.__projectDb.projects[0]);
    });
    assert.equal(await checklist.locator('[role="progressbar"]').getAttribute('aria-valuenow'), '11');
    assert.equal(await checklist.getByText('1/9 tahap').count(), 1);
    assert.equal(await page.evaluate(() => window.__projectSaveCount()), 1,
      'Project Delivery toggle must persist through the app save function');

    console.log('CSK ERP LAB browser UI checks passed: Supplier Master, Inventory, Project Delivery.');
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
