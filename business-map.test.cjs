'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const businessMap = require('./business-map.js');
const appHtml = fs.readFileSync(require('node:path').join(__dirname, 'index.html'), 'utf8');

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

console.log('Business Map v1 tests completed.');
