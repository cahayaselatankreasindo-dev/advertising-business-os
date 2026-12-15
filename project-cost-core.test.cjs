'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const cost=require('./project-cost-core.js');
const row=(patch={})=>({id:'C-1',projectId:'P-1',date:'2026-12-13',category:'Material',source:'internal',description:'PVC Board 5mm',vendor:'Vendor A',qty:2,unitPrice:175000,amount:350000,paymentStatus:'unpaid',reference:'PO-1',notes:'',...patch});
test('validates canonical actual cost record and derives amount from qty × unit price',()=>{
 const x=cost.validateCost(row({amount:350000.004}));
 assert.equal(x.amount,350000);assert.equal(x.projectId,'P-1');assert.equal(x.paymentStatus,'unpaid');
});
test('rejects malformed identity, category, source, date, payment status and inconsistent amount',()=>{
 for(const patch of [{id:''},{projectId:''},{category:'Tidak dikenal'},{source:'Unknown'},{date:'2026-02-30'},{paymentStatus:'settled'},{amount:1},{qty:0},{unitPrice:-1}])assert.throws(()=>cost.validateCost(row(patch)));
});
test('actual cost totals remain independent of payment status',()=>{
 const rows=[row(),row({id:'C-2',qty:1,unitPrice:50000,amount:50000,paymentStatus:'paid'})];
 const x=cost.summarizeProject(rows,{projectId:'P-1',hppTotal:300000,contractValue:700000});
 assert.equal(x.actualCost,400000);assert.equal(x.variance,100000);assert.equal(x.remainingHpp,-100000);
 assert.equal(x.actualProfit,300000);assert.equal(x.actualMarginPct,42.86);
 assert.deepEqual(x.byPaymentStatus,{unpaid:1,paid:1});assert.equal(x.paymentStatusIsCashLedger,false);
});
test('project scoping prevents costs from leaking across projects',()=>{
 const x=cost.summarizeProject([row(),row({id:'C-2',projectId:'P-2'})],{projectId:'P-1'});
 assert.equal(x.entryCount,1);assert.equal(x.actualCost,350000);
});
test('summary handles missing or zero HPP and contract value without divide-by-zero',()=>{
 const x=cost.summarizeProject([row()],{projectId:'P-1',hppTotal:0,contractValue:0});
 assert.equal(x.variance,350000);assert.equal(x.variancePct,null);assert.equal(x.actualProfit,-350000);assert.equal(x.actualMarginPct,null);
 const y=cost.summarizeProject([],{projectId:'P-1'});assert.equal(y.hppTotal,null);assert.equal(y.actualProfit,null);
});
test('invalid and duplicate records are excluded deterministically with anomaly reasons',()=>{
 const result=cost.validateMany([row(),row(),row({id:'C-3',qty:0})]);
 assert.equal(result.records.length,1);assert.equal(result.anomalies.length,2);
 assert.match(result.anomalies[0].reason,/duplikat/);
});
test('portfolio summary reports aggregate actual costs and HPP status counts',()=>{
 const result=cost.summarizeAll([row(),row({id:'C-2',projectId:'P-2',qty:1,unitPrice:100000,amount:100000})],[
  {projectId:'P-1',hppTotal:300000,contractValue:500000},
  {projectId:'P-2',hppTotal:150000,contractValue:250000},
  {projectId:'P-3'}
 ]);
 assert.equal(result.totals.actualCost,450000);assert.equal(result.totals.projectsOverHpp,1);
 assert.equal(result.totals.projectsUnderHpp,1);assert.equal(result.totals.projectsWithoutHpp,1);
});
test('amount rejects invalid numbers and overflow',()=>{
 assert.throws(()=>cost.amount(true,10));assert.throws(()=>cost.amount(1,1e13));
 assert.equal(cost.amount(1.5,100),150);
});

test('source is internal or vendor and remains separate from cost category',()=>{
 assert.deepEqual(cost.SOURCES,['internal','vendor']);
 assert.equal(cost.validateCost(row({category:'Material',source:'internal',vendor:''})).category,'Material');
 assert.throws(()=>cost.validateCost(row({source:'vendor',vendor:''})),/Nama vendor wajib/);
 assert.equal(cost.validateCost(row({source:'vendor',vendor:'PT Vendor'})).vendor,'PT Vendor');
 assert.throws(()=>cost.validateCost(row({source:'Material'})),/Sumber biaya tidak dikenal/);
});
test('validation anomalies preserve normalized project identity for report scoping',()=>{
 const result=cost.validateMany([
  row({projectId:'P-1',qty:0}),
  row({projectId:'P-2',date:'2026-02-30'}),
  row({projectId:'',qty:0})
 ]);
 assert.deepEqual(result.anomalies.map(x=>x.projectId),['P-1','P-2','']);
});
