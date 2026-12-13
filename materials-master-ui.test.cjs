'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const ui=require('./materials-master-ui.js');const core=require('./materials-core.js');
const data=[
 {id:'1',code:'H-H 3X3',name:'Hollow Hitam',unit:'batang',vendorCost:50000,supplierName:'Vendor A',status:'active'},
 {id:'2',code:'P 5MM',name:'PVC Board',unit:'lembar',vendorCost:175000,supplierName:'Vendor B',status:'active'},
 {id:'3',code:'A 5MM',name:'Acrylic Clear',unit:'lembar',vendorCost:250000,status:'archived'}
];
test('catalogue search matches code, name, specification and supplier',()=>{
 assert.deepEqual(ui.filterMaterials(data,'hollow','all').map(x=>x.id),['1']);
 assert.deepEqual(ui.filterMaterials(data,'vendor b','active').map(x=>x.id),['2']);
 assert.deepEqual(ui.filterMaterials(data,'5mm','all').map(x=>x.id),['3','2']);
});
test('catalogue status filter excludes archived materials by default',()=>{
 assert.equal(ui.filterMaterials(data,'','active').length,2);
 assert.equal(ui.filterMaterials(data,'','archived')[0].id,'3');
 assert.equal(ui.filterMaterials(data,'','all').length,3);
});
test('new material draft uses neutral defaults and supported units',()=>{
 const d=ui.createDraft();assert.equal(d.status,'active');assert.equal(d.yieldQty,1);assert.ok(core.UNITS.includes(d.unit));
});
test('price formatting uses Indonesian rupiah grouping',()=>assert.match(ui.money(175000),/175\.000/));
test('mount refuses to run without core or panel and exports browser entry point',()=>{
 assert.throws(()=>ui.mount(null,core),/panel dan CSKMaterials/);
 assert.equal(typeof ui.mount,'function');
});

test('supplier adapter uses legal/display names and excludes rejected suppliers',()=>{
 const suppliers=[
  {id:'S1',legalName:'PT Vendor Satu',displayName:'Vendor Satu',verificationStatus:'verified'},
  {id:'S2',legalName:'CV Vendor Dua',displayName:'',verificationStatus:'pending'},
  {id:'S3',legalName:'PT Ditolak',displayName:'Ditolak',verificationStatus:'rejected'}
 ];
 assert.equal(ui.supplierLabel(suppliers[0]),'Vendor Satu');
 assert.equal(ui.supplierLabel(suppliers[1]),'CV Vendor Dua');
 assert.deepEqual(ui.eligibleSuppliers(suppliers).map(s=>s.id),['S1','S2']);
});

test('supplier labels fall back to legal name when display name is empty',()=>{
 assert.equal(ui.supplierLabel({id:'S2',displayName:'',legalName:'CV Supplier Legal',verificationStatus:'pending'}),'CV Supplier Legal');
 assert.equal(ui.eligibleSuppliers([{id:'S2',verificationStatus:'pending'},{id:'S3',verificationStatus:'rejected'}]).length,1);
});
