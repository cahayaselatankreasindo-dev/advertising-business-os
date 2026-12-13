'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const ui=require('./project-cost-ledger-ui.js');
const fs=require('node:fs');
const appHtml=fs.readFileSync('index.html','utf8');
const projects=[{id:'P-1',title:'Booth Alpha',value:1000000},{id:'P-2',title:'Signage Beta',value:500000}];
function draft(overrides={}){return Object.assign({id:'C-1',projectId:'P-1',date:'2026-12-13',category:'Material',source:'internal',description:'Acrylic 5 mm',vendor:'',qty:2,unitPrice:15000,paymentStatus:'unpaid',reference:'',notes:''},overrides);}
test('validates actual-cost records and calculates amount from quantity times unit price',()=>{
 const row=ui.validateDraft(draft(),projects);assert.equal(row.amount,30000);assert.equal(row.source,'internal');
});
test('requires a known project, valid calendar date, category and source',()=>{
 assert.throws(()=>ui.validateDraft(draft({projectId:'P-9'}),projects),/Pilih proyek/);
 assert.throws(()=>ui.validateDraft(draft({date:'2026-02-31'}),projects),/Tanggal/);
 assert.throws(()=>ui.validateDraft(draft({category:'Invalid'}),projects),/Kategori/);
 assert.throws(()=>ui.validateDraft(draft({source:'third-party'}),projects),/Sumber/);
});
test('vendor source requires vendor name while internal source does not',()=>{
 assert.equal(ui.validateDraft(draft({source:'internal',vendor:''}),projects).vendor,'');
 assert.throws(()=>ui.validateDraft(draft({source:'vendor',vendor:''}),projects),/vendor/);
 assert.equal(ui.validateDraft(draft({source:'vendor',vendor:'PT Vendor'}),projects).vendor,'PT Vendor');
});
test('rejects booleans, non-finite and negative quantity or price',()=>{
 assert.throws(()=>ui.validateDraft(draft({qty:true}),projects),/Kuantitas/);
 assert.throws(()=>ui.validateDraft(draft({qty:0}),projects),/Kuantitas/);
 assert.throws(()=>ui.validateDraft(draft({unitPrice:-1}),projects),/Harga/);
 assert.throws(()=>ui.validateDraft(draft({unitPrice:Infinity}),projects),/Harga/);
});
test('calculates project actual cost and HPP variance without using payment status as cash',()=>{
 const result=ui.summarize('P-1',projects,[{id:'H-1',projectId:'P-1',total:50000,updatedAt:'2026-12-01'}],[
  {id:'C-1',projectId:'P-1',amount:30000,paymentStatus:'paid'},
  {id:'C-2',projectId:'P-1',amount:10000,paymentStatus:'unpaid'},
  {id:'C-3',projectId:'P-2',amount:999999,paymentStatus:'paid'}
 ]);
 assert.equal(result.actualCost,40000);assert.equal(result.hppTotal,50000);assert.equal(result.variance,-10000);assert.equal(result.entryCount,2);
});
test('excludes duplicate IDs and reports invalid rows instead of double counting',()=>{
 const result=ui.summarize('P-1',projects,[],[
  {id:'DUP',projectId:'P-1',amount:100},
  {id:'DUP',projectId:'P-1',amount:100},
  {id:'BAD',projectId:'P-1',amount:-5},
  {id:'MISSING',projectId:'P-1',amount:null}
 ]);
 assert.equal(result.actualCost,0);assert.equal(result.invalidCount,4);assert.equal(result.duplicateCount,1);
});
test('buildRecord preserves createdAt on edit and stamps updatedAt',()=>{
 const old={id:'C-1',createdAt:'2026-12-01T00:00:00.000Z'};
 const result=ui.buildRecord(draft(),projects,[old],'2026-12-13T01:00:00.000Z');
 assert.equal(result.createdAt,old.createdAt);assert.equal(result.updatedAt,'2026-12-13T01:00:00.000Z');
});
test('render is Owner-gated and escapes untrusted project and cost text',()=>{
 assert.match(ui.render({canManage:false}),/tidak tersedia untuk akun ini/i);
 const html=ui.render({canManage:true,projects:[{id:'P-1',title:'<script>alert(1)</script>'}],costs:[{id:'C-1',projectId:'P-1',date:'2026-12-13',category:'Material',source:'internal',description:'<img src=x>',qty:1,unitPrice:10,amount:10,paymentStatus:'unpaid'}]});
 assert.doesNotMatch(html,/<script>alert/);assert.doesNotMatch(html,/<img src=x>/);assert.match(html,/&lt;script&gt;/);assert.match(html,/&lt;img/);
});
test('render does not expose or read legacy projectCosts data',()=>{
 const html=ui.render({canManage:true,projects,costSheets:[],costs:[{id:'C-1',projectId:'P-1',amount:100}]});
 assert.match(html,/Project Cost Ledger/);assert.doesNotMatch(html,/Project_Costs/);
});

test('Project Cost Ledger is Owner-only under current financial-data RBAC',()=>{
 const html=ui.render({canManage:false,canWrite:true,projects,costSheets:[],costs:[]});
 assert.match(html,/tidak tersedia untuk akun ini/i);
 assert.doesNotMatch(html,/data-cost-form/);
});

test('new cost records receive collision-resistant IDs even within the same millisecond',()=>{
 const now='2026-12-13T01:00:00.000Z';
 const a=ui.buildRecord(draft({id:''}),projects,[],now);
 const b=ui.buildRecord(draft({id:''}),projects,[],now);
 assert.match(a.id,/^PCOST-/);
 assert.notEqual(a.id,b.id);
});

test('app adapter routes actual-cost saves and deletes through session Safe Sync CAS and merged read-back',()=>{
 const start=appHtml.indexOf('function renderProjectCostLedger()');
 const end=appHtml.indexOf('// ============== RENDER ALL',start);
 assert.ok(start>=0&&end>start,'Project Cost Ledger app adapter exists');
 const adapter=appHtml.slice(start,end);
 assert.match(adapter,/identity\.role !== 'owner'/,'page remains Owner-only');
 assert.equal((adapter.match(/auth\.sync\(true\)/g)||[]).length,2,'both saves and deletes use the CAS queue');
 assert.equal((adapter.match(/auth\.getData\(\)/g)||[]).length,2,'both paths read the authenticated server snapshot');
 assert.equal((adapter.match(/auth\.mergeSnapshot\(response\)/g)||[]).length,2,'both paths rebaseline the local database from the verified snapshot');
 assert.match(adapter,/db\.projectActualCosts = rows\.filter\(row => String\(row\.id\) !== String\(id\)\)/,'Owner delete is queued by removing the local row before CAS');
 assert.doesNotMatch(adapter,/auth\.deleteRecord\(/,'ledger no longer calls the legacy direct-delete endpoint');
 assert.doesNotMatch(adapter,/db\.projectActualCosts = cloudRows/,'ledger does not replace engine state without a verified merge');
});
