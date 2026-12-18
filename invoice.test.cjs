'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('index.html', 'utf8');
const guard = fs.readFileSync('security/guard.js', 'utf8');
const match = html.match(/function calculateInvoiceAmounts\(totalValue, invoiceType, dpPercent\) \{[\s\S]*?\n    \}/);
assert.ok(match, 'invoice amount calculator exists');
const calculateInvoiceAmounts = vm.runInNewContext('(' + match[0] + ')');

assert.deepStrictEqual({ ...calculateInvoiceAmounts(1000000, 'dp') }, {
  total: 1000000, dpAmount: 500000, amount: 500000, balance: 500000
});
assert.deepStrictEqual({ ...calculateInvoiceAmounts(1000000, 'pelunasan') }, {
  total: 1000000, dpAmount: 500000, amount: 500000, balance: 0
});
assert.deepStrictEqual({ ...calculateInvoiceAmounts(1000000, 'penawaran') }, {
  total: 1000000, dpPercent: 50, dpAmount: 0, amount: 1000000, balance: 1000000
});
assert.deepStrictEqual({ ...calculateInvoiceAmounts(1000001, 'dp') }, {
  total: 1000001, dpAmount: 500001, amount: 500001, balance: 500000
});
assert.deepStrictEqual({ ...calculateInvoiceAmounts(1000001, 'pelunasan') }, {
  total: 1000001, dpAmount: 500001, amount: 500000, balance: 0
});
assert.equal(calculateInvoiceAmounts(-100, 'dp').amount, 0);
assert.ok(html.includes('Sisa Pelunasan: '));
assert.ok(html.includes('Invoice Pelunasan'), 'settlement invoice option exists');
assert.ok(html.includes('escapeInvoiceHtml(line.name)'), 'quotation rows render line descriptions safely');
assert.ok(html.includes('escapeInvoiceHtml(p.notes)'), 'project notes remain escaped in quotation');

assert.ok(html.includes("id=\"page-documents\""), 'dedicated documents page exists');
assert.ok(html.includes("nav('documents')"), 'documents navigation exists');
assert.ok(html.includes("function renderDocuments()"), 'documents project list renderer exists');
assert.ok(html.includes("penawaran"), 'quotation action exists in document center');
assert.ok(html.includes("pelunasan"), 'settlement invoice action exists in document center');

assert.deepStrictEqual({ ...calculateInvoiceAmounts(1000000, 'dp', 30) }, {
  total: 1000000, dpAmount: 300000, amount: 300000, balance: 700000
});
assert.deepStrictEqual({ ...calculateInvoiceAmounts(1000000, 'pelunasan', 30) }, {
  total: 1000000, dpAmount: 300000, amount: 700000, balance: 0
});
assert.deepStrictEqual({ ...calculateInvoiceAmounts(1000000, 'dp', 70) }, {
  total: 1000000, dpAmount: 700000, amount: 700000, balance: 300000
});
assert.ok(html.includes('id="inv-dp-percent"'), 'editable DP percentage input exists');
assert.ok(html.includes('onInvoiceDpPercentChange(this.value)'), 'percentage input recalculates invoice');
assert.ok(html.includes('currentInvoiceDpPercent'), 'selected percentage is used in invoice rendering');

assert.ok(html.includes("let currentInvoiceDpPercent = 50;"), 'DP percentage state is declared as executable JavaScript');
assert.ok(!html.includes("penawaran'\\\\n    let currentInvoiceDpPercent"), 'DP percentage declaration is not swallowed by a line comment');
assert.ok(html.includes("currentInvoiceDpPercent = Number.isFinite(Number(p.dpPercent))"), 'saved project DP percentage is loaded when opening invoice');
assert.ok(html.includes("inv-dp-percent').value = currentInvoiceDpPercent"), 'editable percentage input reflects the selected project value');
assert.ok(html.includes("'INVOICE PELUNASAN (SISA ' + (100 - currentInvoiceDpPercent) + '%)'"), 'settlement label reflects remaining percentage');

assert.ok(html.includes('id="page-hpp"'), 'HPP calculator page exists');
assert.ok(html.includes('function addHppMaterial()'), 'material master create handler exists');
assert.ok(html.includes('function calculateHpp()'), 'HPP calculation handler exists');
assert.ok(html.includes('function saveHppEstimate()'), 'project HPP save handler exists');
assert.ok(html.includes('db.materials = parsed.materials || []'), 'materials local persistence migration exists');
assert.ok(html.includes('db.costSheets = parsed.costSheets || []'), 'cost sheet local persistence migration exists');
assert.match(guard, /'materials'/, 'Owner sync scope includes materials');
assert.match(guard, /'costSheets'/, 'Owner sync scope includes cost sheets');

assert.ok(html.includes('id="page-services"'), 'services catalog page exists');
assert.ok(html.includes('function addService()'), 'service create handler exists');
assert.ok(html.includes('id="page-purchasing"'), 'purchasing page exists');
assert.ok(html.includes('function createPurchaseOrder()'), 'purchase order create handler exists');
assert.ok(html.includes('function updatePoStatus(id,status)'), 'purchase order status workflow exists');
assert.match(guard, /'services'/, 'Owner sync scope includes services');
assert.match(guard, /'purchaseOrders'/, 'Owner sync scope includes purchase orders');

const hppMatch = html.match(/function calculateHppTotals\(items, labor, other, margin\) \{[\s\S]*?\n    \}/);
assert.ok(hppMatch, 'pure HPP total calculator exists');
const calculateHppTotals = vm.runInNewContext('(' + hppMatch[0] + ')');
assert.deepStrictEqual({ ...calculateHppTotals([{qty:2,unitPrice:100000},{qty:3,unitPrice:50000}],100000,50000,30) }, {
  materialTotal:350000, labor:100000, other:50000, margin:30, total:500000, price:714286, profit:214286
});
assert.deepStrictEqual({ ...calculateHppTotals([],0,0,0) }, {
  materialTotal:0, labor:0, other:0, margin:0, total:0, price:0, profit:0
});
assert.throws(() => calculateHppTotals([],0,0,100), /margin/i);
assert.throws(() => calculateHppTotals([], -1,0,30), /non-negatif/i);
assert.ok(html.includes('onchange="loadHppProject(this.value)"'), 'selecting a project loads its saved HPP');
assert.ok(html.includes('function loadHppProject(projectId)'), 'saved HPP editor hydration exists');
assert.ok(html.includes('function editHppMaterial(id)'), 'material edit workflow exists');
assert.ok(html.includes('function deleteHppMaterial(id)'), 'material delete workflow exists');
assert.ok(html.includes('price=total===0?0:Math.ceil(total/(1-margin/100))'), 'margin is calculated as a percentage of selling price');
assert.match(guard, /'purchaseOrders'/, 'Owner sync scope includes purchase orders');

const backend = fs.readFileSync('google_apps_script.js', 'utf8');
const claspBackend = fs.readFileSync('apps-script/Code.gs', 'utf8');
assert.equal(claspBackend, backend, 'Apps Script deploy source and clasp Code.gs stay byte-for-byte identical');
const inlineScripts = [...html.matchAll(/<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(script => script.trim());
assert.ok(inlineScripts.length > 0, 'main HTML includes executable inline application code');
inlineScripts.forEach((script, index) => new vm.Script(script, { filename: 'index.inline.' + index + '.js' }));
assert.ok(backend.includes('if (payload.services) mergeSummary.Services'), 'Apps Script sync_all upserts services');
assert.ok(backend.includes('if (payload.purchaseOrders) mergeSummary.Purchase_Orders'), 'Apps Script sync_all upserts purchase orders');
assert.ok(backend.includes('purchaseOrders: readSheetData(ss, "Purchase_Orders")'), 'Apps Script reads purchase orders from Sheets');
assert.ok(backend.includes('services: readSheetData(ss, "Services")'), 'Apps Script reads services from Sheets');


assert.ok(html.includes('function setHppLineField(index, field, value)'), 'HPP line fields have edit handler');
for (const field of ['name','unit','qty','unitPrice']) {
  assert.ok(html.includes("'"+field+"'"), 'HPP supports editing '+field);
}
assert.ok(html.includes('function deleteHppEstimate(projectId)'), 'saved HPP can be deleted with confirmation');
assert.ok(html.includes('onchange="setHppLineField('), 'HPP line editor inputs invoke update handler');
assert.ok(html.includes('id="hpp-labor" type="number"'), 'labor cost is editable');
assert.ok(html.includes('id="hpp-other" type="number"'), 'other cost is editable');
assert.ok(html.includes('id="hpp-margin" type="number"'), 'profit margin is editable');
assert.ok(html.includes('id="hpp-labor-total"'), 'connected HPP summary exposes labor cost separately');
assert.ok(html.includes('id="hpp-other-total"'), 'connected HPP summary exposes other costs separately');
assert.ok(html.includes('HPP Material'), 'connected HPP summary labels material HPP clearly');
assert.ok(html.includes('id="inv-internal-hpp" class="no-print hidden"'), 'quotation internal HPP panel is outside the printable customer document');
assert.ok(html.includes('function renderQuotationInternalHpp()'), 'quotation studio renders an internal HPP panel');
assert.ok(html.includes("hppCategory:'Material'"), 'quotation snapshot stores material category');
assert.ok(html.includes("hppLineTotal:x.cost"), 'quotation snapshot stores original HPP line amount');
assert.ok(html.includes("hppUnitCost:x.cost/x.qty"), 'quotation snapshot stores HPP unit cost');
const hppPanelPosition=html.indexOf('id="inv-internal-hpp"');
const printableCanvasPosition=html.indexOf('<!-- Printable Document Canvas -->');
assert.ok(hppPanelPosition>=0&&printableCanvasPosition>hppPanelPosition, 'internal HPP panel appears before the printable canvas');
const printableRowsStart=html.indexOf('tbody.innerHTML = quotationLines.map(function(line){');
const printableRowsEnd=html.indexOf("}).join('')",printableRowsStart);
assert.ok(printableRowsStart>=0&&printableRowsEnd>printableRowsStart, 'quotation output rows are rendered');
assert.doesNotMatch(html.slice(printableRowsStart,printableRowsEnd),/hppLineTotal|hppUnitCost|hppCategory|HPP Material/, 'internal HPP fields are not rendered in the customer quotation table');

assert.ok(html.includes('--csk-paper: #F8F7F4'), 'professional off-white design token exists');
assert.ok(html.includes('--csk-amber: #FF8A3D'), 'CSK warm amber accent token exists');
assert.ok(html.includes("family=Montserrat"), 'Montserrat brand typography is loaded');
assert.ok(!html.includes('family=Inter') && !html.includes('family=Space+Grotesk'), 'legacy competing font families are removed');
const viewportMeta = html.match(/<meta name="viewport"[^>]*>/i);
assert.ok(viewportMeta, 'responsive viewport metadata exists');
assert.ok(!/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(?:\.0)?/i.test(viewportMeta[0]), 'mobile users can zoom for accessibility');
assert.ok(viewportMeta[0].includes('viewport-fit=cover'), 'mobile viewport supports safe-area insets');
assert.ok(html.includes('body > aside { display:none !important; }'), 'desktop sidebar is hidden below the mobile/tablet breakpoint');
assert.ok(html.includes('nav.pillar-mobile-nav {'), 'mobile navigation is present in the responsive shell');
assert.ok(html.includes('id="csk-mobile-more"'), 'mobile More navigation panel exists');
assert.ok(html.includes("function toggleMobileMore(open)"), 'mobile More navigation is functional');
assert.ok(html.includes("function mobileGo(page)"), 'mobile module navigation handler exists');
assert.ok(html.includes("mobileGo('documents')"), 'quotation and invoice accessible from mobile More');
assert.ok(html.includes("mobileGo('purchasing')"), 'purchasing accessible from mobile More');

const dashboardStart = html.indexOf('<section id="page-dashboard"');
const dashboardEnd = html.indexOf('<!-- 2. LEADS', dashboardStart);
assert.ok(dashboardStart >= 0 && dashboardEnd > dashboardStart, 'dashboard: primary business overview section exists');
const dashboard = html.slice(dashboardStart, dashboardEnd);
for (const id of ["stat-total-leads","stat-active-leads","stat-won-leads","stat-win-rate","stat-total-income","stat-net-profit","stat-margin-pct","stat-mkt-spend","dash-projects-list","dash-leads-list","mkt-total-budget","mkt-total-leads","mkt-cpl","chartCpl","chartCplEmpty","owner-workload-card","chartWorkload","chartWorkloadEmpty"]) {
  const count = (dashboard.match(new RegExp('id="' + id + '"', 'g')) || []).length;
  assert.equal(count, 1, 'dashboard: existing data binding remains unique for ' + id);
}
for (const selector of ['csk-dashboard-heading','csk-dashboard-metrics','csk-dashboard-main-grid','csk-dashboard-marketing','csk-dashboard-analysis','csk-workload-panel']) {
  assert.ok(dashboard.includes(selector), 'dashboard: redesigned section includes ' + selector);
}
assert.ok(dashboard.includes("nav('projects')"), 'dashboard: project shortcut remains wired');
assert.ok(dashboard.includes("nav('leads')"), 'dashboard: lead shortcut remains wired');
assert.ok(dashboard.includes('id="stat-margin-pct" class="csk-metric-value csk-metric-currency">Rp 0</div>'), 'dashboard: expense metric is formatted as currency');
assert.ok(html.includes('function renderDashboard()'), 'dashboard: existing data renderer remains intact');
assert.ok(html.includes('function renderDashboard()'), 'dashboard: existing data renderer remains intact');


assert.ok(html.includes('function renderLeads()'), 'CRM renderer exists');
assert.ok(html.includes('break-words'), 'CRM cards wrap long customer data on mobile');
assert.ok(html.includes('escapeInvoiceHtml(l.name||\'Tanpa nama\')'), 'CRM customer names are HTML-escaped');
assert.ok(html.includes('escapeInvoiceHtml(l.notes)'), 'CRM notes are HTML-escaped');
assert.ok(html.includes('rel="noopener noreferrer"'), 'external CRM links use safe opener isolation');
assert.ok(html.includes('function renderProjects()'), 'project renderer exists');
const leadsPageStart = html.indexOf('<section id="page-leads"');
const clientsPageMarker = html.indexOf('<!-- 3. CLIENTS', leadsPageStart);
assert.ok(leadsPageStart >= 0 && clientsPageMarker > leadsPageStart, 'CRM: leads page exists');
const leadsPage = html.slice(leadsPageStart, clientsPageMarker);
assert.ok(leadsPage.includes('csk-module-heading') && leadsPage.includes('csk-filter-bar'), 'CRM: standardized page heading and status filter are present');
assert.ok(leadsPage.includes('id="leads-container"'), 'CRM: dynamic lead records container is preserved');
assert.ok(leadsPage.includes("filterLeads('contacted')") && leadsPage.includes("filterLeads('nego')"), 'CRM: all lead status filters remain wired');
const projectsPageStart = html.indexOf('<section id="page-projects"');
const ledgerPageMarker = html.indexOf('<!-- PROJECT ACTUAL COST LEDGER -->', projectsPageStart);
assert.ok(projectsPageStart >= 0 && ledgerPageMarker > projectsPageStart, 'Projects: project page exists');
const projectsPage = html.slice(projectsPageStart, ledgerPageMarker);
assert.ok(projectsPage.includes('csk-module-heading'), 'Projects: standardized page heading is present');
assert.ok(projectsPage.includes('id="projects-container"'), 'Projects: dynamic project records container is preserved');

assert.ok(html.includes('escapeInvoiceHtml(p.title||\'Tanpa nama proyek\')'), 'project titles are HTML-escaped');
assert.ok(html.includes('escapeInvoiceHtml(p.notes)'), 'project notes are HTML-escaped');
assert.ok(html.includes('grid grid-cols-2 sm:flex sm:flex-wrap sm:justify-end gap-2'), 'project actions use touch-friendly mobile grid');

assert.ok(html.includes('function editPoLine(index)'), 'purchase order line items can be edited');
assert.ok(html.includes('onclick="editPoLine('), 'purchase order edit action is wired');
assert.ok(html.includes('bg-stone-50/70 p-3 flex flex-col gap-2'), 'HPP material cards use mobile-first layout');
assert.ok(html.includes('function renderPoList()'), 'purchase order renderer exists');
assert.ok(html.includes('rounded-2xl p-4 sm:p-5 shadow-sm space-y-3'), 'purchase orders use responsive cards');
assert.ok(html.includes('function renderFinance()'), 'finance renderer exists');
assert.ok(html.includes('escapeInvoiceHtml(f.description||\'Transaksi\')'), 'finance descriptions are escaped');
assert.ok(html.includes('sm:flex-row sm:items-center sm:justify-between gap-3'), 'finance transactions adapt to mobile cards');

assert.ok(html.includes("escapeInvoiceHtml(c.name||'Tanpa nama')"), 'client names are escaped');
assert.ok(html.includes('escapeInvoiceHtml(review)'), 'client reviews are escaped');
assert.ok(html.includes('function editService(id)'), 'service catalog supports editing');
assert.ok(html.includes('onclick="editService('), 'service edit action is wired');
assert.ok(html.includes("rows.length+' dari '+db.services.length"), 'service catalog count is shown');
assert.ok(html.includes("escapeInvoiceHtml(m.campaign||'Campaign')"), 'marketing campaign names are escaped');
assert.ok(html.includes('Sisa <b'), 'marketing campaign cards show remaining budget');

assert.ok(html.includes('function renderMemory()'), 'strategy notes renderer exists');
assert.ok(html.includes('escapeInvoiceHtml(m.category||\'Catatan\')'), 'strategy note categories are escaped');
assert.ok(html.includes('escapeInvoiceHtml(m.content||m.note||\'\')'), 'strategy note content is escaped');
assert.ok(html.includes('escapeInvoiceHtml(p.title || \'Tanpa nama proyek\')'), 'dashboard project titles are escaped');
assert.ok(html.includes('escapeInvoiceHtml(p.client || \'-\')'), 'dashboard client names are escaped');

assert.ok(html.includes('const netCashMovement = totalIncome - totalExpense;'), 'dashboard cash movement uses Finance cash records only');
assert.ok(html.includes('const winRate = resolvedLeads ? Math.round((wonLeads / resolvedLeads) * 100) : 0;'), 'dashboard win rate uses resolved lead outcomes');
assert.ok(html.includes("const cpl = totalMktLeads > 0 ? Math.round(totalSpent / totalMktLeads) : null;"), 'zero marketing lead denominator remains undefined');
assert.ok(html.includes("cpl === null ? 'Belum tersedia'"), 'zero-denominator CPL is displayed as unavailable');
assert.ok(!html.includes('const roas = totalSpent > 0'), 'dashboard does not infer ROAS from unattributed cash income');

const waStart = html.indexOf('function copyInvoiceWA()');
const waEnd = html.indexOf('function submitFinance(e)', waStart);
assert.ok(waStart >= 0 && waEnd > waStart, 'WhatsApp invoice action exists');
const waFunction = html.slice(waStart, waEnd);
assert.ok(waFunction.includes("const quotationSnapshot = currentInvoiceType === 'penawaran' ? getActiveQuotationSnapshot() : null;"), 'WhatsApp quotation reads the saved quotation snapshot');
assert.ok(waFunction.includes("const costSheet = getProjectCostSheet(p.id);"), 'WhatsApp invoice reads the project HPP sheet');
assert.ok(waFunction.includes("const totalVal = Number(quotationSnapshot ? quotationSnapshot.total : (costSheet ? costSheet.price : (p.value || 0)));"), 'WhatsApp and printable document use the same project total source');

const navStart = html.indexOf('    function nav(page) {');
const navEnd = html.indexOf('    // Explicit global binding keeps inline navigation working across browsers.', navStart);
assert.ok(navStart >= 0 && navEnd > navStart, 'navigation controller exists');
const navSource = html.slice(navStart, navEnd);
assert.ok(navSource.includes("document.getElementById('page-' + page)"), 'navigation resolves target section by page id');
assert.ok(navSource.includes("section.style.display = 'none'"), 'navigation explicitly hides inactive pages');
assert.ok(navSource.includes("target.style.display = 'block'"), 'navigation explicitly shows selected page');
assert.ok(html.includes('window.nav = nav;'), 'inline sidebar navigation has explicit global binding');
const modulesCss = fs.readFileSync('csk-modules.css', 'utf8');
const supplierSource = fs.readFileSync('supplier-master.js', 'utf8');
const ledgerSource = fs.readFileSync('project-cost-ledger-ui.js', 'utf8');
const hppUiSource = fs.readFileSync('hpp-ui.js', 'utf8');

const purchasingStart = html.indexOf('<section id="page-purchasing"');
const hppStart = html.indexOf('<section id="page-hpp"');
const documentsStart = html.indexOf('<!-- DOCUMENT CENTER:', hppStart);
assert.ok(purchasingStart >= 0 && hppStart > purchasingStart, 'procurement: purchasing page precedes HPP workspace');
const purchasingPage = html.slice(purchasingStart, hppStart);
assert.ok(purchasingPage.includes('csk-purchasing-page') && purchasingPage.includes('csk-po-composer'), 'procurement: redesigned PO workspace is present');
for (const id of ['po-project','po-supplier','po-date','po-material','po-qty','po-lines','po-total','po-list']) {
  assert.ok(purchasingPage.includes('id="' + id + '"'), 'procurement: existing PO binding is preserved for ' + id);
}
assert.ok(purchasingPage.includes('createPurchaseOrder()') && purchasingPage.includes('addPoLine()'), 'procurement: PO create and line-add actions remain wired');
const hppPage = html.slice(hppStart, documentsStart);
assert.ok(hppPage.includes('csk-hpp-page') && hppPage.includes('csk-hpp-local-root'), 'HPP: local cost estimator is retained');
assert.ok(hppPage.includes('csk-hpp-cloud-grid') && hppPage.includes('csk-hpp-material-panel'), 'HPP: connected Material Master is visually distinct');
for (const id of ['hpp-mat-name','hpp-mat-unit','hpp-mat-price','hpp-mat-supplier','hpp-material-list','hpp-project','hpp-material','hpp-qty','hpp-lines','hpp-labor','hpp-other','hpp-margin','hpp-material-total','hpp-total','hpp-price','hpp-profit','hpp-saved-list']) {
  assert.ok(hppPage.includes('id="' + id + '"'), 'HPP: existing calculator binding is preserved for ' + id);
}
assert.ok(hppUiSource.includes('tidak masuk Leads, Finance, Projects, maupun Google Sheets'), 'HPP: local-only storage disclosure remains explicit');
assert.ok(hppUiSource.includes('Simpan HPP Lokal') && hppUiSource.includes('Unduh JSON'), 'HPP: local save and export actions remain available');

assert.ok(supplierSource.includes('csk-supplier-page') && supplierSource.includes('csk-module-heading'), 'Supplier Master: redesigned Owner workspace is present');
assert.ok(supplierSource.includes('csk-supplier-stats') && supplierSource.includes('csk-supplier-card'), 'Supplier Master: summary and directory cards use the shared design');
assert.ok(supplierSource.includes('csk-supplier-form-grid') && supplierSource.includes('id="supplier-form"'), 'Supplier Master: existing supplier editor form remains');
assert.ok(supplierSource.includes("nav('purchasing')") && supplierSource.includes("insertAdjacentHTML('afterend', item)"), 'Supplier Master: desktop navigation is grouped beside Procurement');
assert.ok(supplierSource.includes('Supplier baru masuk ke cloud setelah sinkronisasi Owner berhasil dibaca kembali'), 'Supplier Master: server read-back disclosure remains');
assert.ok(supplierSource.includes('Hanya tersedia untuk Owner') || supplierSource.includes('hanya tersedia untuk Owner'), 'Supplier Master: Owner-only protection remains');
assert.ok(ledgerSource.includes('data-project-cost-ledger') && ledgerSource.includes('data-cost-form'), 'Project Cost Ledger: existing mount and form hooks remain');
assert.ok(ledgerSource.includes('Data hanya dianggap tersimpan setelah server mengonfirmasi read-back'), 'Project Cost Ledger: server read-back disclosure remains');
assert.ok(ledgerSource.includes('data-edit-id') && ledgerSource.includes('data-delete-id'), 'Project Cost Ledger: edit and delete controls remain');

for (const selector of ['.csk-hpp-local-shell','.csk-hpp-cloud-grid','.csk-po-composer','.csk-po-list','.csk-supplier-page','.csk-supplier-editor','#page-project-cost-ledger [data-cost-form]']) {
  assert.ok(modulesCss.includes(selector), 'Operations modules: responsive design rule exists for ' + selector);
}
assert.ok(modulesCss.includes('@media(max-width:767px)'), 'Operations modules: mobile layout rules exist');
assert.ok(html.includes('href="./csk-modules.css"'), 'Operations modules: shared stylesheet is loaded');


console.log('CSK navigation, invoice/quotation parity, CRM, HPP, purchasing, finance, marketing, strategy notes, profit consistency and responsive design checks passed.');

