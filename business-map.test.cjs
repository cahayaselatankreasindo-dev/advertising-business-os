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
  assert.ok(appHtml.includes("page === 'business-map' && !isOwnerSession()"), 'Team cannot navigate directly to Business Map');
  assert.ok(appHtml.includes("if (isOwnerSession()) {"), 'Owner session check exists before rendering Business Map');
  assert.ok(appHtml.includes('window.renderBusinessMap(db);'), 'Business Map is rendered only inside the Owner branch');
});

console.log('Business Map v1 tests completed.');
