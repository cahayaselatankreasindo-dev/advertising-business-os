'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const source=fs.readFileSync('./google_apps_script.js','utf8');
function extract(name){
 const match=source.match(new RegExp('function '+name+'\\([\\s\\S]*?\\n\\}'));
 assert.ok(match,'backend helper exists: '+name);
 return match[0];
}
function harness(seed){
 const sheets=seed||{};
 const sandbox={readSheetData(_ss,name){return sheets[name]||[];}};
 vm.runInNewContext([
  extract('buildSupplierIndexes_'),
  extract('assertSupplierReference_'),
  extract('validateSupplierReferencesForSync_'),
  'this.validateSupplierReferencesForSync_=validateSupplierReferencesForSync_;'
 ].join('\n'),sandbox);
 return {validate:payload=>sandbox.validateSupplierReferencesForSync_({},payload)};
}
const verified={id:'SUP-1',legalName:'PT Vendor A',displayName:'Vendor A',verificationStatus:'verified'};
const pending={id:'SUP-2',legalName:'PT Vendor B',displayName:'Vendor B',verificationStatus:'pending'};
const material={id:'MAT-1',name:'Akrilik 3 mm',unit:'lembar',unitPrice:150000,supplierId:'SUP-1'};
function order(overrides={}) {
 return Object.assign({id:'PO-1',projectId:'P-1',projectName:'Booth Alpha',supplier:'Vendor A',supplierId:'SUP-1',date:'2026-12-13',items:[
  {materialId:'MAT-1',supplierId:'SUP-1',name:'Akrilik 3 mm',unit:'lembar',qty:2,unitPrice:150000,subtotal:300000}
 ],total:300000,status:'draft'},overrides);
}

test('new materials and purchase orders accept verified Supplier Master IDs',()=>{
 const h=harness({Suppliers:[verified]});
 assert.doesNotThrow(()=>h.validate({materials:[Object.assign({},material,{id:'MAT-NEW'})],purchaseOrders:[order({id:'PO-NEW',items:[{materialId:'MAT-NEW',supplierId:'SUP-1'}]})]}));
});

test('new material cannot be created without a supplier reference',()=>{
 const h=harness({Suppliers:[verified]});
 assert.throws(()=>h.validate({materials:[{id:'MAT-NO-SUP',name:'PVC board',unit:'sheet',unitPrice:50000}]}),/SUPPLIER_ID_REQUIRED:materials/);
});

test('supplier reference must exist and be verified before new procurement',()=>{
 const h=harness({Suppliers:[verified,pending]});
 assert.throws(()=>h.validate({materials:[{id:'MAT-PENDING',name:'PVC board',unit:'sheet',unitPrice:50000,supplierId:'SUP-2'}]}),/SUPPLIER_NOT_VERIFIED:materials/);
 assert.throws(()=>h.validate({materials:[{id:'MAT-UNKNOWN',name:'PVC board',unit:'sheet',unitPrice:50000,supplierId:'SUP-X'}]}),/SUPPLIER_NOT_FOUND:materials/);
});

test('purchase order lines must match the chosen supplier while allowing verified alternatives',()=>{
 const h=harness({Suppliers:[verified],Materials:[material]});
 assert.throws(()=>h.validate({purchaseOrders:[order({id:'PO-MISMATCH',items:[{materialId:'MAT-1',supplierId:'SUP-2'}]})]}),/PURCHASE_ORDER_ITEM_SUPPLIER_REQUIRED/);
 assert.throws(()=>h.validate({purchaseOrders:[order({id:'PO-NO-MATERIAL',items:[{materialId:'MAT-MISSING',supplierId:'SUP-1'}]})]}),/PURCHASE_ORDER_MATERIAL_NOT_FOUND/);
 assert.throws(()=>h.validate({purchaseOrders:[order({id:'PO-OTHER',supplierId:'SUP-2',items:[{materialId:'MAT-1',supplierId:'SUP-2'}]})]}),/SUPPLIER_NOT_FOUND|SUPPLIER_NOT_VERIFIED/);
 const alternateSupplier={id:'SUP-3',legalName:'CV Alternate',displayName:'Alternate Supplier',verificationStatus:'verified'};
 const alternate=harness({Suppliers:[verified,alternateSupplier],Materials:[material]});
 assert.doesNotThrow(()=>alternate.validate({purchaseOrders:[order({id:'PO-ALT',supplier:'Alternate Supplier',supplierId:'SUP-3',items:[{materialId:'MAT-1',supplierId:'SUP-3'}]})]}),
  'a material preferred supplier must not block purchasing it from another verified supplier');
});

test('legacy unlinked materials and purchase orders remain syncable',()=>{
 const oldMaterial={id:'MAT-OLD',name:'Plywood',unit:'lembar',unitPrice:100000};
 const oldOrder={id:'PO-OLD',projectId:'P-1',projectName:'Booth Alpha',supplier:'Vendor lama',date:'2026-10-01',itemsJson:'[]',total:100000,status:'received'};
 const h=harness({Suppliers:[verified],Materials:[oldMaterial],Purchase_Orders:[oldOrder]});
 assert.doesNotThrow(()=>h.validate({
  materials:[Object.assign({},oldMaterial,{unitPrice:105000})],
  purchaseOrders:[Object.assign({},oldOrder,{status:'received'})]
 }));
});

test('existing supplier relationship cannot be silently removed',()=>{
 const h=harness({Suppliers:[verified],Materials:[Object.assign({},material)]});
 assert.throws(()=>h.validate({materials:[{id:'MAT-1',name:'Akrilik 3 mm',unit:'lembar',unitPrice:150000}]}),/SUPPLIER_LINK_IMMUTABLE:materials/);
});

test('new vendor actual costs require an existing verified supplier before any merge',()=>{
 const h=harness({Suppliers:[verified]});
 const cost={id:'ACT-NEW',projectId:'P-1',source:'vendor',vendor:'Vendor A',supplierId:'SUP-1'};
 assert.doesNotThrow(()=>h.validate({projectActualCosts:[cost]}));
 assert.throws(()=>h.validate({projectActualCosts:[Object.assign({},cost,{supplierId:''})]}),/ACTUAL_COST_SUPPLIER_REQUIRED/);
 assert.throws(()=>h.validate({suppliers:[pending],projectActualCosts:[Object.assign({},cost,{supplierId:'SUP-2'})]}),/ACTUAL_COST_SUPPLIER_NOT_VERIFIED/);
 assert.throws(()=>h.validate({projectActualCosts:[Object.assign({},cost,{supplierId:'SUP-X'})]}),/ACTUAL_COST_SUPPLIER_NOT_FOUND/);
});

test('actual cost supplier link and project identity cannot be reassigned or removed',()=>{
 const old={id:'ACT-OLD',projectId:'P-1',source:'vendor',vendor:'Vendor A',supplierId:'SUP-1'};
 const h=harness({Suppliers:[verified,pending],Project_Actual_Costs:[old]});
 assert.doesNotThrow(()=>h.validate({projectActualCosts:[Object.assign({},old,{notes:'Edit notes'})]}));
 assert.throws(()=>h.validate({projectActualCosts:[Object.assign({},old,{supplierId:''})]}),/ACTUAL_COST_SUPPLIER_LINK_IMMUTABLE/);
 assert.throws(()=>h.validate({projectActualCosts:[Object.assign({},old,{supplierId:'SUP-2'})]}),/ACTUAL_COST_SUPPLIER_LINK_IMMUTABLE/);
 assert.throws(()=>h.validate({projectActualCosts:[Object.assign({},old,{source:'internal',supplierId:''})]}),/ACTUAL_COST_SUPPLIER_LINK_IMMUTABLE/);
 assert.throws(()=>h.validate({projectActualCosts:[Object.assign({},old,{projectId:'P-2'})]}),/ACTUAL_COST_PROJECT_IMMUTABLE/);
});

test('frontend records preferred material supplier separately from the actual PO supplier',()=>{
 const html=fs.readFileSync('./index.html','utf8');
 assert.match(html,/Supplier utama \/ rekomendasi/);
 assert.match(html,/id="hpp-mat-supplier"/);
 assert.match(html,/supplierId:supplier\.id/);
 assert.match(html,/supplierId:selectedSupplierId/);
 assert.match(html,/supplierId,supplier:supplierDisplayName\(supplier\)/);
 assert.doesNotMatch(html,/m\.supplierId!==selectedSupplierId/,
  'a material preferred supplier must not block an alternate verified PO supplier');
 assert.match(html,/getState: \(\) => \(\{ projects: db\.projects \|\| \[\], costSheets: db\.costSheets \|\| \[\], costs: db\.projectActualCosts \|\| \[\], suppliers: db\.suppliers \|\| \[\] \}\)/,
  'Project Cost Ledger receives Supplier Master rows for vendor cost selection');
});
