'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const businessMap = require('./business-map.js');
const appHtml = fs.readFileSync(require('node:path').join(__dirname, 'index.html'), 'utf8');
const businessMapSource = fs.readFileSync(require('node:path').join(__dirname, 'business-map.js'), 'utf8');
const serviceWorker = fs.readFileSync(require('node:path').join(__dirname, 'sw.js'), 'utf8');

const sample = {
  leads: [
    { id: 'L1', date: '2026-12-01', status: 'new', value: 1000000, source: 'Meta Ads' },
    { id: 'L2', date: '2026-12-08', status: 'contacted', value: 2000000, source: 'Referral' },
    { id: 'L3', date: '2026-12-08', status: 'won', value: 5000000, source: 'Meta Ads' },
    { id: 'L4', date: '2026-12-08', status: 'lost', value: 3000000, source: 'Referral' },
    { id: 'L5', date: '2026-12-08', status: 'qualified', value: 700000, source: 'Other' },
    { id: 'L6', date: '2026-11-30', status: 'won', value: 9000000, source: 'Old' }
  ],
  projects: [
    { id: 'P1', title: 'Project aktif', status: 'ongoing', deadline: '2026-12-07' },
    { id: 'P2', title: 'Project selesai', status: 'done', deadline: '2026-12-01' },
    { id: 'P3', title: 'Project status asing', status: 'blocked', deadline: '2026-12-02' }
  ],
  finance: [
    { id: 'F1', date: '2026-12-08', type: 'income', amount: 4000000, category: 'DP Proyek' },
    { id: 'F2', date: '2026-12-08', type: 'expense', amount: 500000, category: 'Biaya Iklan Meta' },
    { id: 'F3', date: '2026-12-08', type: 'expense', amount: 250000, category: 'Operasional' }
  ],
  marketingSpend: [
    { id: 'M1', date: '2026-12-08', platform: 'Meta Ads', campaign: 'Campaign A', spent: 600000, leadsGenerated: 3 },
    { id: 'M2', date: '2026-12-08', platform: 'Google', campaign: 'Campaign B', spent: 200000, leadsGenerated: 0 }
  ]
};

function test(name, fn) {
  try { fn(); console.log('PASS ' + name); }
  catch (error) { console.error('FAIL ' + name + ': ' + error.message); process.exitCode = 1; }
}

test('date range includes both boundaries and excludes invalid/outside dates', function () {
  const rows = [{ date: '2026-12-01' }, { date: '2026-12-08' }, { date: '2026-11-30' }, { date: '2026-02-30' }, { date: '' }];
  assert.equal(businessMap.filterByDateRange(rows, 'date', '2026-12-01', '2026-12-08').length, 2);
  assert.equal(businessMap.filterByDateRange(rows, 'date', '2026-12-09', '2026-12-01').length, 0);
  assert.equal(businessMap.dateKey('2026-12-07T17:00:00.000Z'), '2026-12-08');
});

test('lead and project statuses are mapped explicitly; unknown values remain unknown', function () {
  assert.equal(businessMap.mapLeadStatus('NEG O'.replace(' ', '')), 'nego');
  assert.equal(businessMap.mapLeadStatus('qualified'), 'unknown');
  assert.equal(businessMap.mapProjectStatus('review'), 'review');
  assert.equal(businessMap.mapProjectStatus('blocked'), 'unknown');
});

test('cash receipts are distinct from won contract value and estimated pipeline', function () {
  const result = businessMap.calculateMetrics(sample, { startDate: '2026-12-01', endDate: '2026-12-08', today: '2026-12-08' });
  assert.equal(result.cashReceived, 4000000);
  assert.equal(result.wonContractValue, 5000000);
  assert.equal(result.estimatedPipelineValue, 3000000);
  assert.notEqual(result.cashReceived, result.wonContractValue);
  assert.equal(result.netCashMovement, 3250000);
});

test('CPL is undefined when platform-reported lead denominator is zero', function () {
  const result = businessMap.calculateMetrics({
    leads: [], projects: [], finance: [],
    marketingSpend: [{ date: '2026-12-08', spent: 250000, leadsGenerated: 0 }]
  }, { startDate: '2026-12-08', endDate: '2026-12-08', today: '2026-12-08' });
  assert.equal(result.recordedCpl, null);
  assert.equal(result.campaigns[0].cpl, null);
});

test('Finance advertising expense is not added to Marketing Spend', function () {
  const result = businessMap.calculateMetrics(sample, { startDate: '2026-12-01', endDate: '2026-12-08', today: '2026-12-08' });
  assert.equal(result.financeAdExpenses, 500000);
  assert.equal(result.marketingSpend, 800000);
  assert.equal(result.cashExpenses, 750000);
  assert.equal(result.netCashMovement, 3250000);
  assert.equal(result.possibleDuplicateAdCost, true);
});

test('unknown statuses and overdue projects create evidence-linked diagnostics', function () {
  const result = businessMap.calculateMetrics(sample, { startDate: '2026-12-01', endDate: '2026-12-08', today: '2026-12-08' });
  assert.equal(result.leadCounts.unknown, 1);
  assert.equal(result.projectCounts.unknown, 1);
  assert.equal(result.overdueProjects.length, 1);
  assert.ok(result.diagnostics.some(item => item.key === 'unknown-lead-status'));
  assert.ok(result.diagnostics.some(item => item.key === 'unknown-project-status'));
  assert.ok(result.diagnostics.some(item => item.key === 'overdue-projects'));
});

test('comparison period uses the immediately preceding equal-length date window', function () {
  const result = businessMap.calculateMetrics(sample, {
    startDate: '2026-12-01', endDate: '2026-12-08', today: '2026-12-08'
  });
  assert.equal(result.comparison.startDate, '2026-11-23');
  assert.equal(result.comparison.endDate, '2026-11-30');
  assert.equal(result.comparison.leadCount, 1);
  assert.equal(result.comparison.cashReceived, 0);
  assert.equal(result.comparison.marketingSpend, 0);
});

test('comparison uses equal-length prior dates and avoids percentage from a zero baseline', function () {
  const result = businessMap.calculateMetrics({
    leads: [{ date: '2026-12-01', status: 'new', value: 0 }],
    projects: [],
    finance: [{ date: '2026-12-01', type: 'income', amount: 100 }],
    marketingSpend: []
  }, { startDate: '2026-12-01', endDate: '2026-12-08', today: '2026-12-08' });
  assert.equal(result.comparison.startDate, '2026-11-23');
  assert.equal(result.comparison.endDate, '2026-11-30');
  assert.equal(result.comparison.leadCount, 0);
  assert.equal(result.comparison.cashReceived, 0);
  assert.equal(result.leadCount, 1);
  assert.equal(result.cashReceived, 100);
});

test('calculations do not mutate input records', function () {
  const frozen = Object.freeze({
    leads: Object.freeze(sample.leads.map(row => Object.freeze({ ...row }))),
    projects: Object.freeze(sample.projects.map(row => Object.freeze({ ...row }))),
    finance: Object.freeze(sample.finance.map(row => Object.freeze({ ...row }))),
    marketingSpend: Object.freeze(sample.marketingSpend.map(row => Object.freeze({ ...row })))
  });
  const before = JSON.stringify(frozen);
  businessMap.calculateMetrics(frozen, { startDate: '2026-12-01', endDate: '2026-12-08', today: '2026-12-08' });
  assert.equal(JSON.stringify(frozen), before);
});

test('current date defaults are always evaluated in Asia/Jakarta, independent of browser timezone', function () {
  assert.equal(businessMap.currentDateKey(new Date('2026-12-07T16:59:59.000Z')), '2026-12-07');
  assert.equal(businessMap.currentDateKey(new Date('2026-12-07T17:00:00.000Z')), '2026-12-08');
  assert.equal(businessMap.dateKey(new Date('2026-12-07T17:00:00.000Z')), '2026-12-08');
});

test('follow-up queue separates overdue, due-today, upcoming, and unscheduled active leads', function () {
  const leads = [
    { id: 'L2', name: 'Budi', status: 'contacted', nextFollowUp: '2026-12-07' },
    { id: 'L1', name: 'Andi', status: 'new', nextFollowUp: '2026-12-07T16:59:00Z' },
    { id: 'L3', name: 'Citra', status: 'nego', nextFollowUp: '2026-12-08T00:30:00+07:00' },
    { id: 'L4', name: 'Deni', status: 'contacted', nextFollowUp: '2026-12-10' },
    { id: 'L5', name: 'Eka', status: 'new', nextFollowUp: '' },
    { id: 'L9', name: 'Invalid Date', status: 'new', nextFollowUp: '2026-02-30' },
    { id: 'L6', name: 'Won Lead', status: 'won', nextFollowUp: '2026-12-07' },
    { id: 'L7', name: 'Lost Lead', status: 'lost', nextFollowUp: '2026-12-08' },
    { id: 'L8', name: 'Unknown Lead', status: 'qualified', nextFollowUp: '2026-12-08' }
  ];
  assert.equal(businessMap.dateKey('2026-12-07T17:00:00Z'), '2026-12-08');
  const result = businessMap.buildFollowUpQueue(leads, '2026-12-08');
  assert.deepEqual(result.overdue.map(item => item.lead.id), ['L1', 'L2']);
  assert.deepEqual(result.dueToday.map(item => item.lead.id), ['L3']);
  assert.deepEqual(result.upcoming.map(item => item.lead.id), ['L4']);
  assert.equal(result.unscheduledCount, 2);
  assert.equal(result.activeLeadCount, 6);
  assert.equal(result.scheduledCount, 4);
});

test('follow-up queue ordering is deterministic for equal due dates', function () {
  const result = businessMap.buildFollowUpQueue([
    { id: 'L2', name: 'Budi', status: 'new', nextFollowUp: '2026-12-09' },
    { id: 'L3', name: 'Andi', status: 'new', nextFollowUp: '2026-12-09' },
    { id: 'L1', name: 'Andi', status: 'new', nextFollowUp: '2026-12-09' }
  ], '2026-12-08');
  assert.deepEqual(result.upcoming.map(item => item.lead.id), ['L1', 'L3', 'L2']);
});

test('follow-up queue does not mutate frozen lead records', function () {
  const leads = Object.freeze([
    Object.freeze({ id: 'L1', name: 'A', status: 'nego', nextFollowUp: '2026-12-07' }),
    Object.freeze({ id: 'L2', name: 'B', status: 'new', nextFollowUp: '' })
  ]);
  const before = JSON.stringify(leads);
  businessMap.buildFollowUpQueue(leads, '2026-12-08');
  assert.equal(JSON.stringify(leads), before);
});

test('app inline script parses and legacy unverified ROI labels are absent', function () {
  const scriptStart = appHtml.indexOf('<script>');
  const scriptEnd = appHtml.indexOf('</script>', scriptStart + 8);
  assert.ok(scriptStart >= 0 && scriptEnd > scriptStart, 'main application inline script exists');
  new Function(appHtml.slice(scriptStart + 8, scriptEnd));
  assert.ok(appHtml.includes('ROAS belum tersedia'), 'ROAS limitation is explained');
  assert.ok(!appHtml.includes('id="chartRoas"'), 'unattributed ROAS chart is removed');
  assert.ok(!appHtml.includes('Total ROAS'), 'legacy total ROAS is not displayed');
  assert.ok(appHtml.includes('const netCashMovement = totalIncome - totalExpense;'), 'dashboard uses cash movement, not inferred profit');
  assert.ok(appHtml.includes("cpl === null ? 'Belum tersedia'"), 'zero denominator is not shown as zero CPL');
});


test('invoice aging calculates receivables from issued invoices and the payment ledger', function () {
  const result = businessMap.buildInvoiceAging([
    { id: 'INV-1', docNo: 'INV-001', status: 'sent', total: 1000000, dueDate: '2026-12-07', client: 'PT Alpha', projectName: 'Booth Alpha' },
    { id: 'INV-2', docNo: 'INV-002', status: 'sent', total: 500000, dueDate: '2026-12-08', client: 'PT Beta' },
    { id: 'INV-3', docNo: 'INV-003', status: 'sent', total: 750000, dueDate: '2026-12-10', client: 'PT Gamma' },
    { id: 'INV-4', docNo: 'INV-004', status: 'sent', total: 300000, dueDate: '', client: 'PT Delta' },
    { id: 'INV-5', docNo: 'INV-005', status: 'sent', total: 200000, dueDate: '2026-12-01', client: 'PT Epsilon' }
  ], [
    { id: 'PAY-1', invoiceId: 'INV-1', amount: 250000 },
    { id: 'PAY-2', invoiceId: 'INV-5', amount: 200000 }
  ], '2026-12-08');
  assert.equal(result.issuedCount, 5);
  assert.equal(result.paidCount, 1);
  assert.equal(result.outstandingCount, 4);
  assert.equal(result.totalInvoiced, 2750000);
  assert.equal(result.totalPaid, 450000);
  assert.equal(result.totalOutstanding, 2300000);
  assert.equal(result.overdueCount, 1);
  assert.equal(result.overdueBalance, 750000);
  assert.equal(result.overdue[0].daysOverdue, 1);
  assert.equal(result.dueTodayCount, 1);
  assert.equal(result.dueTodayBalance, 500000);
  assert.equal(result.upcomingCount, 1);
  assert.equal(result.upcomingBalance, 750000);
  assert.equal(result.unscheduledCount, 1);
  assert.equal(result.unscheduledBalance, 300000);
  assert.deepEqual(result.overdueBuckets.days1to7, { count: 1, balance: 750000 });
});

test('invoice aging excludes drafts and cancelled invoices and flags invalid or duplicate ledger data', function () {
  const result = businessMap.buildInvoiceAging([
    { id: 'DRAFT-1', status: 'draft', total: 500000, dueDate: '2026-12-01' },
    { id: 'CANCEL-1', status: 'cancelled', total: 400000, dueDate: '2026-12-01' },
    { id: 'UNKNOWN-1', status: 'approved', total: 300000, dueDate: '2026-12-01' },
    { id: 'BAD-1', status: 'sent', total: 'not-a-number', dueDate: '2026-12-01' },
    { id: 'ZERO-1', status: 'sent', total: 0, dueDate: '2026-12-01' },
    { id: '', status: 'sent', total: 100000, dueDate: '2026-12-01' },
    { id: 'INV-1', status: 'sent', total: 1000000, dueDate: '2026-12-20' }
  ], [
    { id: 'PAY-1', invoiceId: 'INV-1', amount: 100000 },
    { id: 'PAY-1', invoiceId: 'INV-1', amount: 100000 },
    { id: 'PAY-BAD', invoiceId: 'INV-1', amount: 100000.5 },
    { id: 'PAY-DRAFT', invoiceId: 'DRAFT-1', amount: 100000 },
    { id: 'PAY-CANCEL', invoiceId: 'CANCEL-1', amount: 50000 },
    { id: 'PAY-CANCEL-2', invoiceId: 'CANCEL-1', amount: 25000 },
    { id: 'PAY-UNKNOWN', invoiceId: 'UNKNOWN-1', amount: 20000 },
    { id: 'PAY-BAD-INVOICE', invoiceId: 'BAD-1', amount: 10000 },
    { id: 'PAY-ZERO-INVOICE', invoiceId: 'ZERO-1', amount: 5000 },
    { id: 'PAY-ORPHAN', invoiceId: 'MISSING-INVOICE', amount: 50000 }
  ], '2026-12-08');
  assert.equal(result.issuedCount, 1);
  assert.equal(result.totalInvoiced, 1000000);
  assert.equal(result.totalPaid, 100000);
  assert.equal(result.totalOutstanding, 900000);
  assert.equal(result.excludedDraftCount, 1);
  assert.equal(result.cancelledCount, 1);
  assert.equal(result.unknownStatusCount, 1);
  assert.equal(result.invalidInvoiceCount, 3);
  assert.equal(result.invalidPaymentCount, 1);
  assert.equal(result.duplicatePaymentCount, 1);
  assert.equal(result.orphanPaymentCount, 1, 'orphan count remains distinct missing invoice IDs');
  assert.equal(result.nonIssuedInvoicePaymentCount, 6, 'count every valid payment row linked to a non-issued or invalid invoice');
  assert.equal(result.nonIssuedInvoicePaymentInvoiceCount, 5, 'count distinct non-issued invoice IDs separately');
  assert.deepEqual(result.nonIssuedInvoicePaymentBreakdown, {
    draft: 1, cancelled: 2, unknownStatus: 1, invalid: 2
  });
});

test('fully settled invoices do not remain in receivables or overdue aging', function () {
  const result = businessMap.buildInvoiceAging(
    [{ id: 'INV-PAID', status: 'sent', total: 250000, dueDate: '2026-12-01' }],
    [{ id: 'PAY-FULL', invoiceId: 'INV-PAID', amount: 250000 }],
    '2026-12-08'
  );
  assert.equal(result.issuedCount, 1);
  assert.equal(result.paidCount, 1);
  assert.equal(result.outstandingCount, 0);
  assert.equal(result.totalOutstanding, 0);
  assert.equal(result.overdueCount, 0);
});

test('overdue invoice aging separates 1-7, 8-30, and over-30-day buckets', function () {
  const result = businessMap.buildInvoiceAging([
    { id: 'INV-7', status: 'sent', total: 100000, dueDate: '2026-12-01' },
    { id: 'INV-30', status: 'sent', total: 200000, dueDate: '2026-11-20' },
    { id: 'INV-31', status: 'sent', total: 300000, dueDate: '2026-10-01' }
  ], [], '2026-12-08');
  assert.deepEqual(result.overdueBuckets.days1to7, { count: 1, balance: 100000 });
  assert.deepEqual(result.overdueBuckets.days8to30, { count: 1, balance: 200000 });
  assert.deepEqual(result.overdueBuckets.days31Plus, { count: 1, balance: 300000 });
});

test('Business Map receivables remain a current balance outside the selected transaction period', function () {
  const result = businessMap.calculateMetrics({
    leads: [], projects: [], finance: [], marketingSpend: [],
    invoices: [{ id: 'INV-OLD', status: 'sent', total: 125000, date: '2025-01-01', dueDate: '2026-12-07' }],
    invoicePayments: []
  }, { startDate: '2026-12-01', endDate: '2026-12-08', today: '2026-12-08' });
  assert.equal(result.invoiceAging.totalOutstanding, 125000);
  assert.ok(result.diagnostics.some(item => item.key === 'overdue-invoices'));
});

test('invoice aging does not mutate frozen invoice or payment records', function () {
  const invoices = Object.freeze([
    Object.freeze({ id: 'INV-FROZEN', status: 'sent', total: 500000, dueDate: '2026-12-07' })
  ]);
  const payments = Object.freeze([
    Object.freeze({ id: 'PAY-FROZEN', invoiceId: 'INV-FROZEN', amount: 125000 })
  ]);
  const before = JSON.stringify({ invoices, payments });
  businessMap.buildInvoiceAging(invoices, payments, '2026-12-08');
  assert.equal(JSON.stringify({ invoices, payments }), before);
});

test('Business Map exposes invoice aging with source and cash distinction labels', function () {
  assert.ok(businessMapSource.includes('buildInvoiceAging(source.invoices, source.invoicePayments, today)'));
  assert.ok(businessMapSource.includes('Piutang Invoice & Aging'));
  assert.ok(businessMapSource.includes('Sumber: Invoices + Invoice_Payments'));
  assert.ok(businessMapSource.includes('Nilai invoice bukan kas masuk.'));
});


test('project profitability separates saved HPP, current actual costs, and verified invoice cash', function () {
  const result = businessMap.buildProjectProfitability(
    [
      { id: 'P-1', title: 'Booth Alpha', client: 'PT Alpha', value: 100000000 },
      { id: 'P-2', title: 'Signage Beta', value: 0 }
    ],
    [
      { id: 'HPP-1', projectId: 'P-1', materialTotal: 30000000, labor: 20000000, other: 10000000, total: 60000000, updatedAt: '2026-12-01' }
    ],
    [
      { id: 'C-1', projectId: 'P-1', category: 'Tenaga kerja', amount: 12000000 },
      { id: 'C-2', projectId: 'P-1', category: 'Vendor', qty: 2, unitPrice: 3000000 }
    ],
    [
      { id: 'INV-1', projectId: 'P-1', status: 'sent', total: 100000000 },
      { id: 'INV-DRAFT', projectId: 'P-1', status: 'draft', total: 5000000 },
      { id: 'INV-2', projectId: 'P-2', status: 'sent', total: 20000000 }
    ],
    [
      { id: 'PAY-1', invoiceId: 'INV-1', amount: 25000000 },
      { id: 'PAY-DRAFT', invoiceId: 'INV-DRAFT', amount: 9000000 },
      { id: 'PAY-2', invoiceId: 'INV-2', amount: 5000000 }
    ]
  );
  const alpha = result.projects.find(row => row.projectId === 'P-1');
  assert.equal(alpha.contractValue, 100000000);
  assert.equal(alpha.revenueSource, 'project_value');
  assert.equal(alpha.hpp.total, 60000000);
  assert.equal(alpha.estimatedProfit, 40000000);
  assert.equal(alpha.estimatedMarginPct, 40);
  assert.equal(alpha.recordedCost, 18000000);
  assert.equal(alpha.recordedCostBalance, 82000000);
  assert.equal(alpha.cashReceived, 25000000);
  assert.equal(alpha.nonIssuedPaymentCount, 1);
  const beta = result.projects.find(row => row.projectId === 'P-2');
  assert.equal(beta.contractValue, 20000000);
  assert.equal(beta.revenueSource, 'issued_invoices');
  assert.equal(beta.hpp, null);
  assert.equal(beta.estimatedProfit, null);
  assert.equal(beta.cashReceived, 5000000);
  assert.equal(result.totals.projectCount, 2);
  assert.equal(result.totals.analyzableCount, 1);
  assert.equal(result.totals.contractValue, 100000000);
  assert.equal(result.totals.estimatedHpp, 60000000);
  assert.equal(result.totals.estimatedProfit, 40000000);
  assert.equal(result.totals.cashReceived, 30000000);
});

test('project profitability excludes duplicate and invalid actual costs and duplicate payments', function () {
  const result = businessMap.buildProjectProfitability(
    [{ id: 'P-1', title: 'Project', value: 50000000 }],
    [{ id: 'HPP-1', projectId: 'P-1', materialTotal: 10000000, labor: 5000000, other: 0, total: 15000000 }],
    [
      { id: 'C-DUP', projectId: 'P-1', amount: 10000000 },
      { id: 'C-DUP', projectId: 'P-1', amount: 10000000 },
      { id: 'C-BAD', projectId: 'P-1', amount: 'invalid', qty: 2, unitPrice: 10000 },
      { id: '', projectId: 'P-1', amount: 5000000 }
    ],
    [{ id: 'INV-1', projectId: 'P-1', status: 'sent', total: 50000000 }],
    [
      { id: 'PAY-DUP', invoiceId: 'INV-1', amount: 5000000 },
      { id: 'PAY-DUP', invoiceId: 'INV-1', amount: 5000000 },
      { id: 'PAY-OK', invoiceId: 'INV-1', amount: 10000000.5 }
    ]
  );
  const row = result.projects[0];
  assert.equal(row.recordedCost, 0, 'duplicate cost IDs are excluded instead of counted twice');
  assert.equal(row.duplicateCostCount, 1);
  assert.equal(row.invalidCostCount, 2);
  assert.equal(row.cashReceived, 0, 'duplicate and fractional payment rows are excluded');
  assert.equal(row.duplicatePaymentCount, 1);
  assert.equal(row.invalidPaymentCount, 1);
  assert.equal(result.totals.costAnomalyCount, 3);
  assert.equal(result.totals.invoiceAnomalyCount, 2);
});

test('project profitability does not mutate frozen source collections', function () {
  const input = {
    projects: Object.freeze([Object.freeze({ id: 'P-1', title: 'Frozen', value: 100000 })]),
    costSheets: Object.freeze([Object.freeze({ id: 'H-1', projectId: 'P-1', materialTotal: 20000, labor: 10000, other: 0, total: 30000 })]),
    projectActualCosts: Object.freeze([Object.freeze({ id: 'C-1', projectId: 'P-1', amount: 10000 })]),
    invoices: Object.freeze([Object.freeze({ id: 'I-1', projectId: 'P-1', status: 'sent', total: 100000 })]),
    invoicePayments: Object.freeze([Object.freeze({ id: 'PAY-1', invoiceId: 'I-1', amount: 50000 })])
  };
  const before = JSON.stringify(input);
  businessMap.buildProjectProfitability(input.projects, input.costSheets, input.projectActualCosts, input.invoices, input.invoicePayments);
  assert.equal(JSON.stringify(input), before);
});

test('Business Map exposes project profitability with source and estimate limitations', function () {
  assert.ok(businessMapSource.includes('buildProjectProfitability(source.projects, source.costSheets, actualCostSource, source.invoices, source.invoicePayments, legacyCostSource)'));
  assert.ok(businessMapSource.includes('Profitabilitas Proyek'));
  assert.ok(businessMapSource.includes('Laba estimasi HPP'));
  assert.ok(businessMapSource.includes('Purchase Order tidak dianggap sebagai biaya aktual'));
  assert.ok(businessMapSource.includes('Biaya aktual tercatat berasal dari Project_Actual_Costs'));
  assert.ok(!businessMapSource.includes('Biaya tercatat berasal dari arsip Project_Costs yang read-only'));
});


test('project profitability flags duplicate invoices and invoice-level overpayments without offsetting them', function () {
  const result = businessMap.buildProjectProfitability(
    [{ id: 'P-1', title: 'Project Integrity', value: 500000 }],
    [],
    [],
    [
      { id: 'INV-DUP', projectId: 'P-1', status: 'sent', total: 100000 },
      { id: 'INV-DUP', projectId: 'P-1', status: 'sent', total: 100000 },
      { id: 'INV-OVER', projectId: 'P-1', status: 'sent', total: 100000 }
    ],
    [{ id: 'PAY-OVER', invoiceId: 'INV-OVER', amount: 150000 }]
  );
  const row = result.projects[0];
  assert.equal(row.duplicateInvoiceCount, 1);
  assert.equal(row.invoiceCount, 1);
  assert.equal(row.cashReceived, 150000);
  assert.equal(row.overpaidInvoiceCount, 1);
  assert.equal(result.totals.invoiceAnomalyCount, 2);
});

test('ordinary draft invoices are disclosed but do not count as ledger anomalies without draft payments', function () {
  const result = businessMap.buildProjectProfitability(
    [{ id: 'P-1', title: 'Project', value: 100000 }],
    [],
    [],
    [{ id: 'INV-DRAFT', projectId: 'P-1', status: 'draft', total: 100000 }],
    []
  );
  assert.equal(result.projects[0].nonIssuedInvoiceCount, 1);
  assert.equal(result.totals.nonIssuedInvoiceCount, 1);
  assert.equal(result.totals.invoiceAnomalyCount, 0);
});


test('PWA cache is versioned for the new Business Map asset', function () {
  assert.match(serviceWorker,/csk-business-os-v\d+\.\d+\.\d+/);
  assert.ok(serviceWorker.includes("'./business-map.js'"));
  assert.ok(serviceWorker.includes("'./business-map.js'"));
});

console.log('Business Map v1 tests completed.');

test('invoice aging covers exact 7/8 and 30/31 day boundaries plus due-today and invalid dates', function () {
  const result = businessMap.buildInvoiceAging([
    { id: 'DUE-TODAY', status: 'sent', total: 110000, dueDate: '2026-12-08' },
    { id: 'AGE-7', status: 'sent', total: 120000, dueDate: '2026-12-01' },
    { id: 'AGE-8', status: 'sent', total: 130000, dueDate: '2026-11-30' },
    { id: 'AGE-30', status: 'sent', total: 140000, dueDate: '2026-11-08' },
    { id: 'AGE-31', status: 'sent', total: 150000, dueDate: '2026-11-07' },
    { id: 'BAD-DATE', status: 'sent', total: 160000, dueDate: '2026-02-30' }
  ], [], '2026-12-08');
  assert.equal(result.dueTodayCount, 1);
  assert.equal(result.dueTodayBalance, 110000);
  assert.equal(result.overdueCount, 4);
  assert.deepEqual(result.overdueBuckets.days1to7, { count: 1, balance: 120000 });
  assert.deepEqual(result.overdueBuckets.days8to30, { count: 2, balance: 270000 });
  assert.deepEqual(result.overdueBuckets.days31Plus, { count: 1, balance: 150000 });
  assert.equal(result.unscheduledCount, 1);
  assert.equal(result.unscheduled[0].id, 'BAD-DATE');
});

test('invoice aging rejects unsafe integer totals and payment accumulation overflow', function () {
  const result = businessMap.buildInvoiceAging([
    { id: 'INV-SAFE', status: 'sent', total: Number.MAX_SAFE_INTEGER, dueDate: '2026-12-20' },
    { id: 'INV-UNSAFE', status: 'sent', total: Number.MAX_SAFE_INTEGER + 1, dueDate: '2026-12-20' }
  ], [
    { id: 'PAY-1', invoiceId: 'INV-SAFE', amount: Number.MAX_SAFE_INTEGER },
    { id: 'PAY-2', invoiceId: 'INV-SAFE', amount: 1 }
  ], '2026-12-08');
  assert.equal(result.invalidInvoiceCount, 1);
  assert.equal(result.invalidPaymentCount, 1);
  assert.equal(result.overpaidCount, 0);
  assert.equal(result.totalPaid, 0);
  assert.equal(result.totalOutstanding, 0);
  assert.equal(result.overdueCount, 0);
});

test('duplicate invoice IDs are excluded instead of accepting the first row by input order', function () {
  const result = businessMap.buildInvoiceAging([
    { id: 'INV-DUP', status: 'sent', total: 500000, dueDate: '2026-12-01' },
    { id: 'INV-DUP', status: 'sent', total: 900000, dueDate: '2026-12-20' },
    { id: 'INV-OK', status: 'sent', total: 250000, dueDate: '2026-12-20' }
  ], [
    { id: 'PAY-DUP', invoiceId: 'INV-DUP', amount: 100000 },
    { id: 'PAY-OK', invoiceId: 'INV-OK', amount: 50000 }
  ], '2026-12-08');
  assert.equal(result.duplicateInvoiceCount, 1);
  assert.equal(result.issuedCount, 1);
  assert.equal(result.totalInvoiced, 250000);
  assert.equal(result.totalPaid, 50000);
  assert.equal(result.totalOutstanding, 200000);
  assert.equal(result.overdueCount, 0);
  assert.equal(result.nonIssuedInvoicePaymentCount, 1);
});



test('Business Map reads current Project Actual Costs and handles decimal amounts', function () {
  const result = businessMap.calculateMetrics({
    leads: [], finance: [], marketingSpend: [],
    projects: [{ id: 'P-NEW', title: 'Actual cost project', value: 1000000, status: 'ongoing' }, { id: 'P-OLD', title: 'Legacy only project', value: 500000, status: 'ongoing' }],
    costSheets: [{ id: 'H-NEW', projectId: 'P-NEW', total: 800000, materialTotal: 500000, labor: 200000, other: 100000, updatedAt: '2026-12-01' }],
    projectActualCosts: [
      { id: 'AC-1', projectId: 'P-NEW', date: '2026-12-12', category: 'Material', qty: 2.5, unitPrice: 10000.25, amount: 25000.63 },
      { id: 'AC-2', projectId: 'P-NEW', date: '2026-12-12', category: 'Instalasi', qty: 1, unitPrice: 50000, amount: 50000 }
    ],
    projectCosts: [{ id: 'LEGACY-1', projectId: 'P-NEW', amount: 999999 }, { id: 'LEGACY-2', projectId: 'P-OLD', amount: 125000 }]
  }, { startDate: '2026-12-01', endDate: '2026-12-31', today: '2026-12-13' });
  const row = result.projectProfitability.projects.find(x => x.projectId === 'P-NEW' || x.id === 'P-NEW');
  assert.ok(row, 'project profitability row exists');
  assert.equal(row.recordedCost, 75000.63);
  assert.notEqual(row.recordedCost, 999999, 'legacy archive is not double-counted when current costs exist');
  assert.equal(row.legacyArchivedCostCount, 1, 'legacy archive is disclosed separately');
  assert.equal(row.costSource, 'current_actual_costs');
  const oldProject = result.projectProfitability.projects.find(x => x.projectId === 'P-OLD');
  assert.equal(oldProject.recordedCost, 0, 'legacy archive is not treated as current actual cost');
  assert.equal(oldProject.costSource, 'none');
  assert.equal(oldProject.legacyArchivedCostCount, 1);
  const legacyOnly = businessMap.calculateMetrics({
    leads: [], finance: [], marketingSpend: [],
    projects: [{ id: 'P-NEW', title: 'Actual cost project', value: 1000000, status: 'ongoing' }],
    costSheets: [], projectActualCosts: [],
    projectCosts: [{ id: 'LEGACY-1', projectId: 'P-NEW', amount: 999999 }],
    invoices: [], invoicePayments: []
  }, { startDate: '2026-12-01', endDate: '2026-12-31', today: '2026-12-13' });
  assert.equal(legacyOnly.projectProfitability.projects[0].recordedCost, 0, 'legacy archive is not included in actual costs');
  assert.equal(legacyOnly.projectProfitability.projects[0].costSource, 'none');
  assert.equal(legacyOnly.projectProfitability.projects[0].legacyArchivedCostCount, 1);
});
