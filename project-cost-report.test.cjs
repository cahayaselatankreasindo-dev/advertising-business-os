'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const core=require('./project-cost-core.js');const report=require('./project-cost-report.js');
const rows=[
 {id:'C-2',projectId:'P-1',date:'2026-12-12',category:'Material',source:'internal',description:'PVC <Board>',vendor:'Vendor "A"',qty:2,unitPrice:100,amount:200,paymentStatus:'unpaid'},
 {id:'C-1',projectId:'P-1',date:'2026-12-11',category:'Instalasi',source:'vendor',description:'Pasang rak',vendor:'Vendor B',qty:1,unitPrice:300,amount:300,paymentStatus:'paid'},
 {id:'C-3',projectId:'P-2',date:'2026-12-12',category:'Material',source:'internal',description:'Other project',qty:1,unitPrice:999,amount:999,paymentStatus:'paid'},
 {id:'C-4',projectId:'P-1',date:'2026-11-30',category:'Material',source:'internal',description:'Outside period before',qty:1,unitPrice:50,amount:50,paymentStatus:'paid'},
 {id:'C-5',projectId:'P-1',date:'2027-01-01',category:'Material',source:'internal',description:'Outside period after',qty:1,unitPrice:60,amount:60,paymentStatus:'paid'}
];
function build(){return report.buildReport(rows,{projectId:'P-1',projectName:'Project <A>',client:'Client & Co',hppTotal:450,contractValue:1000,periodStart:'2026-12-01',periodEnd:'2026-12-31',generatedAt:'2026-12-13'},core);}
test('report scopes rows by project and sorts deterministically by date then ID',()=>{
 const r=build();assert.deepEqual(r.rows.map(x=>x.id),['C-1','C-2']);assert.equal(r.summary.actualCost,500);assert.equal(r.summary.variance,50);
});
test('report excludes rows outside the selected date period',()=>{
 const r=report.buildReport([...rows,{id:'C-4',projectId:'P-1',date:'2026-11-30',category:'Material',source:'internal',description:'Before period',qty:1,unitPrice:50,amount:50,paymentStatus:'paid'}],{projectId:'P-1',periodStart:'2026-12-01',periodEnd:'2026-12-31'},core);
 assert.deepEqual(r.rows.map(x=>x.id),['C-1','C-2']);assert.equal(r.summary.actualCost,500);
});
test('report anomaly count is scoped to the selected project',()=>{
 const bad=[{id:'BAD-1',projectId:'P-1',date:'invalid'},{id:'BAD-2',projectId:'P-2',date:'invalid'}];
 const r=report.buildReport([...rows,...bad],{projectId:'P-1'},core);
 assert.equal(r.anomalyCount,1);assert.equal(r.anomalies[0].projectId,'P-1');
});
test('report rejects impossible or reversed date periods',()=>{
 assert.throws(()=>report.buildReport(rows,{projectId:'P-1',periodStart:'2026-02-30'},core),/Tanggal periode tidak valid/);
 assert.throws(()=>report.buildReport(rows,{projectId:'P-1',periodStart:'2026-12-31',periodEnd:'2026-12-01'},core),/tidak boleh melewati/);
});
test('report requires valid Project Cost Core and project identity',()=>{
 assert.throws(()=>report.buildReport(rows,{},core),/Project ID/);
 assert.throws(()=>report.buildReport(rows,{projectId:'P-1'},null),/Core/);
});
test('CSV exports summary and rows with quote escaping and formula injection protection',()=>{
 const base=build();const r={...base,rows:[{...base.rows[0],description:'=HYPERLINK(\\"https://bad\\",\\"x\\")'}]};const csv=report.toCSV(r);
 assert.ok(csv.startsWith('\ufeff'));assert.match(csv,/"PROJECT COST REPORT"/i);
 assert.match(csv,/'?"/);assert.match(csv,/'=HYPERLINK/);
});
test('CSV quotes commas, quotes and newlines safely',()=>{
 const r=build();const csv=report.toCSV({...r,rows:[{...r.rows[0],description:'line 1, "line 2"\nline 3'}]});
 assert.ok(csv.includes('"line 1, ""line 2""\nline 3"'));
});
test('HTML escapes untrusted project and cost fields',()=>{
 const html=report.toHTML(build());
 assert.match(html,/Project &lt;A&gt;/);assert.match(html,/PVC &lt;Board&gt;/);assert.match(html,/Client &amp; Co/);
 assert.doesNotMatch(html,/<Board>/);
});
test('HTML includes profitability, category totals, and print action',()=>{
 const html=report.toHTML(build());
 assert.match(html,/Biaya per Kategori/);assert.match(html,/Laba Aktual Indikatif/);assert.match(html,/window\.print/);
});
test('report marks malformed rows as anomalies without including them in totals',()=>{
 const r=report.buildReport([...rows,{id:'bad',projectId:'P-1',date:'bad'}],{projectId:'P-1'},core);
 assert.equal(r.anomalyCount,1);assert.equal(r.summary.actualCost,500);
});
test('formula neutralization handles leading whitespace and common formula prefixes',()=>{
 const csv=report.toCSV({...build(),rows:[{date:'2026-01-01',id:'x',category:'Material',source:'internal',description:' =1+1',vendor:'+cmd',qty:1,unitPrice:1,amount:1,paymentStatus:'paid',reference:'@x',notes:'-2'}]});
 assert.match(csv,/' =1\+1/);assert.match(csv,/'\+cmd/);assert.match(csv,/'@x/);assert.match(csv,/'-2/);
});

test('report period filters inclusively and rejects invalid or reversed boundaries',()=>{
 const r=report.buildReport([
  ...rows,
  {id:'C-6',projectId:'P-1',date:'2026-12-01',category:'Material',source:'internal',description:'Start boundary',qty:1,unitPrice:10},
  {id:'C-7',projectId:'P-1',date:'2026-12-31',category:'Material',source:'internal',description:'End boundary',qty:1,unitPrice:20}
 ],{projectId:'P-1',periodStart:'2026-12-01',periodEnd:'2026-12-31'},core);
 assert.deepEqual(r.rows.map(x=>x.id),['C-6','C-1','C-2','C-7']);
 assert.throws(()=>report.buildReport(rows,{projectId:'P-1',periodStart:'2026-02-31'},core),/Tanggal periode/);
 assert.throws(()=>report.buildReport(rows,{projectId:'P-1',periodStart:'2026-12-31',periodEnd:'2026-12-01'},core),/tanggal awal/);
});
test('report anomaly count is scoped to selected project and unscoped anomalies are separate',()=>{
 const r=report.buildReport([
  ...rows,
  {id:'BAD-P1',projectId:'P-1',date:'bad'},
  {id:'BAD-P2',projectId:'P-2',date:'bad'},
  {id:'BAD-UNKNOWN',date:'bad'}
 ],{projectId:'P-1'},core);
 assert.equal(r.anomalyCount,1);
 assert.equal(r.anomalies[0].projectId,'P-1');
 assert.equal(r.unscopedAnomalyCount,1);
});
