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
    // Close the Supplier Master editor opened by this isolated UI test before testing other pages.
    await page.locator('#csk-supplier-master-editor').evaluate(el => el.remove());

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


    // Exercise the real Services and Purchasing renderers and form handlers from ErpIndex.
    // The fixture uses synthetic LAB records and a mocked local save callback only.
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend',
        '<section id="page-services">' +
          '<input id="svc-name"><input id="svc-category"><input id="svc-spec"><input id="svc-unit">' +
          '<input id="svc-cost" type="number"><input id="svc-price" type="number">' +
          '<select id="svc-supplierId" onchange="updateServiceSupplierName()"></select>' +
          '<input id="svc-supplierName"><input id="svc-price-source"><input id="svc-price-date" type="date">' +
          '<button id="svc-submit-button" type="button" onclick="addService()">Tambah</button>' +
          '<button id="svc-cancel-edit" type="button" class="hidden" onclick="cancelServiceEdit()">Batal</button>' +
          '<input id="svc-search"><span id="svc-count"></span><div id="services-list"></div>' +
        '</section>' +
        '<section id="page-purchasing">' +
          '<select id="po-project"></select><select id="po-supplier-id" aria-label="Supplier terverifikasi"></select>' +
          '<input id="po-supplier"><input id="po-date" type="date">' +
          '<select id="po-material"></select><input id="po-qty" type="number" value="1">' +
          '<button id="po-add-line" type="button" onclick="addPoLine()">Tambah Material</button>' +
          '<div id="po-lines"></div><b id="po-total"></b>' +
          '<button id="po-create" type="button" onclick="createPurchaseOrder()">Buat Purchase Order</button>' +
          '<div id="po-list"></div>' +
        '</section>' +
        '<div id="toast"></div><span id="toast-msg"></span><span id="toast-icon"></span>'
      );
    });

    const servicePurchasingHarness = [
      '(() => {',
      'const db = {',
      '  suppliers: [',
      '    { id: "QA-LAB-SUP-001", legalName: "PT Vendor Alfa", displayName: "Vendor Alfa Terverifikasi", verificationStatus: "verified" },',
      '    { id: "QA-LAB-SUP-002", legalName: "PT Vendor Beta", displayName: "Vendor Beta Kandidat", verificationStatus: "candidate" },',
      '    { id: "QA-LAB-SUP-003", legalName: "PT Vendor Gamma", displayName: "Vendor Gamma Nonaktif", verificationStatus: "inactive" }',
      '  ],',
      '  services: [], purchaseOrders: [],',
      '  projects: [{ id: "QA-LAB-PRJ-001", title: "Project QA Browser" }],',
      '  materials: [{',
      '    id: "QA-LAB-MAT-001", sku: "QA-LAB-MAT-001", name: "PVC Board QA", status: "active",',
      '    unit: "lembar", purchaseUnit: "lembar", unitPrice: 50000, purchasePrice: 50000,',
      '    conversionFactor: 1, supplierName: "Vendor Alfa Terverifikasi",',
      '    priceSource: "Quotation QA-LAB", priceDate: "2026-12-12"',
      '  }],',
      '  costSheets: [], quotations: [], invoices: [], inventoryTransactions: []',
      '};',
      'let editingServiceId = "";',
      'let poLines = [];',
      'let qaRole = "owner";',
      'function isOwnerSession() { return qaRole === "owner"; }',
      'function escapeInvoiceHtml(value) { const text = String(value == null ? "" : value); return text.replace(/[&<>"]/g, function(ch) { if (ch === "&") return "&amp;"; if (ch === "<") return "&lt;"; if (ch === ">") return "&gt;"; return "&quot;"; }).split(String.fromCharCode(39)).join("&#39;"); }',
      'function formatRp(value) { return "Rp " + Number(value || 0).toLocaleString("id-ID"); }',
      'function showToast(message, isError) { window.__qaToast = { message, isError: !!isError }; const el = document.getElementById("toast-msg"); if (el) el.textContent = message; }',
      'function saveDB() { window.__qaSaveCount = (window.__qaSaveCount || 0) + 1; }',
      'function renderStars() { return ""; }',
      extractFunction(erpHtml, 'function renderServiceSupplierOptions(selectedId)'),
      extractFunction(erpHtml, 'function updateServiceSupplierName()'),
      extractFunction(erpHtml, 'function clearServiceEditor()'),
      extractFunction(erpHtml, 'function cancelServiceEdit()'),
      extractFunction(erpHtml, 'function renderServices()'),
      extractFunction(erpHtml, 'function editService(id)'),
      extractFunction(erpHtml, 'function addService()'),
      extractFunction(erpHtml, 'function isMaterialSelectable(material)'),
      extractFunction(erpHtml, 'function renderPurchasing()'),
      extractFunction(erpHtml, 'function addPoLine()'),
      extractFunction(erpHtml, 'function renderPoLines()'),
      extractFunction(erpHtml, 'function createPurchaseOrder()'),
      extractFunction(erpHtml, 'function getPoReceiptProgress(po)'),
      extractFunction(erpHtml, 'function renderPoList()'),
      'window.__qaDb = db;',
      'window.__qaSetRole = function(role) { qaRole = role; };',
      'window.__qaPoLines = function() { return poLines; };',
      'window.renderServiceSupplierOptions = renderServiceSupplierOptions;',
      'window.updateServiceSupplierName = updateServiceSupplierName;',
      'window.cancelServiceEdit = cancelServiceEdit;',
      'window.renderServices = renderServices;',
      'window.editService = editService;',
      'window.addService = addService;',
      'window.renderPurchasing = renderPurchasing;',
      'window.addPoLine = addPoLine;',
      'window.createPurchaseOrder = createPurchaseOrder;',
      '})();'
    ].join('\n');
    await page.addScriptTag({ content: servicePurchasingHarness });

    // Services: Owner can link a supplier and capture item-level price provenance.
    await page.evaluate(() => window.renderServices());
    const serviceSupplier = page.locator('#svc-supplierId');
    await serviceSupplier.selectOption('QA-LAB-SUP-001');
    assert.equal(await page.locator('#svc-supplierName').inputValue(), 'Vendor Alfa Terverifikasi',
      'Selecting a Supplier Master record must resolve its canonical display name');
    await page.locator('#svc-name').fill('Jasa Instalasi QA');
    await page.locator('#svc-category').fill('Instalasi');
    await page.locator('#svc-spec').fill('Pemasangan panel');
    await page.locator('#svc-unit').fill('job');
    await page.locator('#svc-cost').fill('5000');
    await page.locator('#svc-price').fill('15000');
    await page.locator('#svc-price-source').fill('Quotation QA-LAB-SVC-001');
    await page.locator('#svc-price-date').fill('2026-12-12');
    await page.locator('#svc-submit-button').click();
    const savedService = await page.evaluate(() => window.__qaDb.services[0]);
    assert.equal(savedService.name, 'Jasa Instalasi QA');
    assert.equal(savedService.supplierId, 'QA-LAB-SUP-001');
    assert.equal(savedService.supplierName, 'Vendor Alfa Terverifikasi',
      'Services must persist the canonical Supplier Master name');
    assert.equal(savedService.basePrice, 15000,
      'basePrice must remain the CSK selling price');
    assert.equal(savedService.costPrice, 5000,
      'costPrice must remain the service cost/HPP');
    assert.equal(savedService.priceSource, 'Quotation QA-LAB-SVC-001');
    assert.equal(savedService.priceDate, '2026-12-12');

    // A supplier-linked positive cost cannot be saved without its source/date pair.
    await page.locator('#svc-name').fill('Jasa Tanpa Bukti QA');
    await page.locator('#svc-category').fill('Instalasi');
    await page.locator('#svc-cost').fill('4000');
    await page.locator('#svc-price').fill('12000');
    await page.locator('#svc-supplierId').selectOption('QA-LAB-SUP-001');
    await page.locator('#svc-price-source').fill('');
    await page.locator('#svc-price-date').fill('');
    await page.locator('#svc-submit-button').click();
    assert.equal(await page.evaluate(() => window.__qaDb.services.length), 1,
      'A supplier-linked service cost without price provenance must not be saved');
    assert.match((await page.evaluate(() => window.__qaToast.message)), /sumber dan tanggal harga/i);

    // Team may edit unrelated service fields but cannot change supplier cost provenance.
    await page.evaluate(() => window.__qaSetRole('team'));
    await page.locator('#services-list').getByRole('button', { name: 'Edit layanan' }).click();
    await page.locator('#svc-cost').evaluate(el => { if (!el.disabled) throw new Error('Team linked cost control must be disabled'); });
    for (const id of ['svc-supplierId', 'svc-supplierName', 'svc-price-source', 'svc-price-date']) {
      await page.locator('#' + id).evaluate(el => { if (!el.disabled) throw new Error('Team supplier provenance control must be disabled: ' + el.id); });
    }
    await page.locator('#svc-price').evaluate(el => { if (el.disabled) throw new Error('Team may retain unrelated selling-price editing'); });

    // Purchasing: only verified suppliers appear, and the selected SupplierID resolves canonically.
    await page.evaluate(() => {
      window.__qaSetRole('owner');
      window.renderPurchasing();
    });
    const poSupplier = page.locator('#po-supplier-id');
    const poSupplierOptions = await poSupplier.locator('option').allTextContents();
    assert.ok(poSupplierOptions.some(text => text.includes('Vendor Alfa Terverifikasi')));
    assert.ok(!poSupplierOptions.some(text => text.includes('Vendor Beta Kandidat')),
      'Candidate suppliers must not appear in the new Purchase Order selector');
    assert.ok(!poSupplierOptions.some(text => text.includes('Vendor Gamma Nonaktif')),
      'Inactive suppliers must not appear in the new Purchase Order selector');
    await poSupplier.selectOption('QA-LAB-SUP-001');
    assert.equal(await page.locator('#po-supplier').inputValue(), 'Vendor Alfa Terverifikasi');
    assert.equal(await page.locator('#po-supplier').getAttribute('readonly'), '',
      'Supplier name must be locked when a Supplier Master record is selected');
    await page.locator('#po-project').selectOption('QA-LAB-PRJ-001');
    await page.locator('#po-material').selectOption('QA-LAB-MAT-001');
    await page.locator('#po-qty').fill('2');
    await page.locator('#po-add-line').click();
    assert.equal(await page.evaluate(() => window.__qaPoLines().length), 1);
    await page.locator('#po-create').click();
    const savedPO = await page.evaluate(() => window.__qaDb.purchaseOrders[0]);
    assert.equal(savedPO.supplierId, 'QA-LAB-SUP-001',
      'Purchase Order must retain the selected canonical SupplierID');
    assert.equal(savedPO.supplier, 'Vendor Alfa Terverifikasi',
      'Purchase Order must persist the canonical supplier display name');
    assert.equal(savedPO.items.length, 1);
    assert.equal(savedPO.total, 100000);
    assert.equal(savedPO.status, 'draft');
    console.log('CSK ERP LAB browser UI checks passed: Supplier Master, Inventory, Services, Purchasing, Project Delivery.');

    console.log('CSK ERP LAB browser UI checks passed: Supplier Master, Inventory, Services, Purchasing, Project Delivery.');
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
