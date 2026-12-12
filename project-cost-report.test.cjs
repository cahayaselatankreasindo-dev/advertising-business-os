'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const core=require('./project-cost-core.js');const report=require('./project-cost-report.js');
const rows=[
 {id:'C-2',projectId:'P-1',date:'2026-12-12',category:'Material',source:'Material',description:'PVC <Board>',vendor:'Vendor "A"',qty:2,unitPrice:100,amount:200,paymentStatus:'unpaid'},
 {id:'C-1',projectId:'P-1',date:'2026-12-11',category:'Instalasi',source:'Instalasi',description:'Pasang rak',vendor:'Vendor B',qty:1,unitPrice:300,amount:300,paymentStatus:'paid'},
 {id:'C-3',projectId:'P-2',date:'2026-12-12',category:'Material',source:'Material',description:'Other project',qty:1,unitPrice:999,amount:999,paymentStatus:'paid'}
];
function build(){return report.buildReport(rows,{projectId:'P-1',projectName:'Project <A>',client:'Client & Co',hppTotal:450,contractValue:1000,periodStart:'2026-12-01',periodEnd:'2026-12-31',generatedAt:'2026-12-13'},core);}
test('report scopes rows by project and sorts deterministically by date then ID',()=>{
 const r=build();assert.deepEqual(r.rows.map(x=>x.id),['C-1','C-2']);assert.equal(r.summary.actualCost,500);assert.equal(r.summary.variance,50);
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
 assert.match(csv,/"line 1, ""line 2""\nline 3"/);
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
 const csv=report.toCSV({...build(),rows:[{date:'2026-01-01',id:'x',category:'Material',source:'Material',description:' =1+1',vendor:'+cmd',qty:1,unitPrice:1,amount:1,paymentStatus:'paid',reference:'@x',notes:'-2'}]});
 assert.match(csv,/' =1\+1/);assert.match(csv,/'\+cmd/);assert.match(csv,/'@x/);assert.match(csv,/'-2/);
});
