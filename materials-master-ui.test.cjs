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
