'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const materials=require('./materials-core.js');
const hpp=require('./hpp-calculator.js');
const adapter=require('./materials-hpp-adapter.js');
const material={id:'MAT-1',code:'H-H 3X3',name:'Hollow Hitam 3x3',unit:'batang',yieldQty:1,yieldUnit:'batang',supplierId:'SUP-1',supplierName:'Vendor A',vendorCost:50000,priceSource:'Penawaran Vendor A',priceDate:'2026-12-13',wastePercent:5};
const suppliers=[{id:'SUP-1',legalName:'PT Vendor A',displayName:'Vendor A',verificationStatus:'verified'}];

test('HPP row preserves immutable material and supplier provenance through JSON round-trip',()=>{
 const imported=adapter.toHppRow(material,2,{materials,hpp,suppliers});
 assert.equal(imported.materialSnapshot.materialId,'MAT-1');
 assert.equal(imported.materialSnapshot.supplierName,'Vendor A');
 assert.equal(imported.manualUnitCostOverride,false);
 const quote=hpp.create('blank');
 quote.rows.push(imported);
 const restored=hpp.from(JSON.parse(JSON.stringify(quote)));
 assert.deepEqual(restored.rows[0].materialSnapshot,imported.materialSnapshot);
 assert.equal(hpp.calc(restored).rows[0].materialSnapshot.materialId,'MAT-1');
});

test('manual HPP price override never changes the catalogue snapshot',()=>{
 const imported=adapter.toHppRow(material,1,{materials,hpp,suppliers});
 const overridden=adapter.overrideUnitCost(imported,60000,{materials,hpp});
 assert.equal(overridden.unitCost,60000);
 assert.equal(overridden.manualUnitCostOverride,true);
 assert.equal(overridden.materialSnapshot.catalogUnitCost,50000);
 const restored=hpp.from({...hpp.create('blank'),rows:[overridden]});
 assert.equal(restored.rows[0].manualUnitCostOverride,true);
 assert.equal(restored.rows[0].materialSnapshot.catalogUnitCost,50000);
});

test('malformed material snapshot is rejected instead of silently discarded',()=>{
 assert.throws(()=>hpp.row({description:'bad',unitCost:100,materialSnapshot:{materialCode:'H-H3'}}),/Snapshot material/);
});
