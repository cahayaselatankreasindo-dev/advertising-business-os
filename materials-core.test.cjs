'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const m=require('./materials-core.js');
const base={id:'MAT-1',code:'h-h 3×3',name:'Hollow hitam 3x3',unit:'batang',yieldQty:1,supplierId:'SUP-1',supplierName:'Vendor A',vendorCost:50000,priceSource:'Penawaran Vendor A No. 01',priceDate:'2026-12-10',wastePercent:5};
const suppliers=[{id:'SUP-1',legalName:'PT Vendor A',displayName:'Vendor A',verificationStatus:'verified'},{id:'SUP-2',legalName:'CV Vendor B',displayName:'',verificationStatus:'pending'},{id:'SUP-X',legalName:'PT Ditolak',displayName:'Ditolak',verificationStatus:'rejected'}];
test('material code normalizes approved prefixes and dimensions without inventing variants',()=>{assert.equal(m.normalizeMaterialCode('h-h 3×3'),'H-H 3X3');assert.equal(m.normalizeMaterialCode('p 5mm'),'P 5MM');assert.equal(m.normalizeMaterialCode('ACP'),'ACP');assert.throws(()=>m.normalizeMaterialCode('besi hollow'),/Prefix/);});
test('material validation separates vendor cost and preserves specification/provenance',()=>{const x=m.validateMaterial(base,{suppliers});assert.equal(x.code,'H-H 3X3');assert.equal(x.vendorCost,50000);assert.equal(x.status,'active');assert.throws(()=>m.validateMaterial({...base,priceSource:'',priceDate:null}),/sumber dan tanggal/);assert.throws(()=>m.validateMaterial({...base,supplierId:'SUP-MISSING'},{suppliers}),/tidak ditemukan/);});
test('archived supplier cannot be newly linked but historical links remain valid',()=>{assert.throws(()=>m.validateMaterial(base,{suppliers:[{id:'SUP-1',verificationStatus:'rejected'}]}),/ditolak/);assert.equal(m.validateMaterial(base,{suppliers:[{id:'SUP-1',verificationStatus:'rejected'}],allowArchivedLink:true}).supplierId,'SUP-1');});
test('price history is append-only and current cost points to newest accepted entry',()=>{const first={...base,priceHistory:[{id:'MP-OLD',amount:45000,date:'2026-11-01',source:'Invoice lama'}]};const next=m.recordMaterialPrice(first,{id:'MP-NEW',amount:52000,date:'2026-12-12',source:'Quotation baru'});assert.equal(next.priceHistory.length,2);assert.equal(next.priceHistory[0].amount,45000);assert.equal(next.vendorCost,52000);assert.throws(()=>m.recordMaterialPrice(next,{id:'MP-NEW',amount:53000,date:'2026-12-13',source:'Duplikat'}),/sudah digunakan/);});
test('HPP snapshot is immutable and later catalogue price changes do not alter it',()=>{const snap=m.snapshotHppLine(base,2,{snapshotAt:'2026-12-13T00:00:00.000Z'});const updated=m.recordMaterialPrice(base,{amount:70000,date:'2026-12-13',source:'Quotation terbaru'});assert.equal(snap.unitCostUsed,50000);assert.equal(snap.extendedCost,105000);assert.equal(updated.vendorCost,70000);assert.equal(m.calculateMaterialCost(snap),105000);assert.equal(Object.isFrozen(snap),true);});
test('yield and waste are included in HPP quantity calculation',()=>{const x=m.snapshotHppLine({...base,yieldQty:2,wastePercent:10},4);assert.equal(x.extendedCost,110000);});
test('date and unit validation reject malformed records',()=>{assert.throws(()=>m.validateMaterial({...base,priceDate:'13-12-2026'}),/YYYY-MM-DD/);assert.throws(()=>m.validateMaterial({...base,unit:'karung'}),/Satuan/);});

test('approved CSK material prefixes preserve explicit grade and size suffixes',()=>{assert.equal(m.normalizeMaterialCode('H-G 3*3 T 1.2'),'H-G 3*3 T 1.2');assert.equal(m.normalizeMaterialCode('ACP 3MM PE'),'ACP 3MM PE');assert.equal(m.normalizeMaterialCode('A 5MM CLEAR'),'A 5MM CLEAR');});

test('price validity cannot end before its quoted date',()=>{assert.throws(()=>m.validateMaterial({...base,priceValidUntil:'2026-12-09'}),/sebelum tanggal/);});

test('price history supplier changes derive matching canonical ID and name',()=>{
 const changed=m.recordMaterialPrice(base,{id:'MP-SWITCH',supplierId:'SUP-2',amount:52000,date:'2026-12-12',source:'Quotation Vendor B',unit:'batang'},{suppliers});
 assert.equal(changed.supplierId,'SUP-2');
 assert.equal(changed.supplierName,'CV Vendor B');
 assert.equal(changed.priceHistory[0].supplierName,'CV Vendor B');
 assert.throws(()=>m.recordMaterialPrice(base,{supplierId:'SUP-MISSING',amount:52000,date:'2026-12-12',source:'Unknown'},{suppliers}),/tidak ditemukan/);
 assert.throws(()=>m.recordMaterialPrice(base,{supplierId:'SUP-2',amount:52000,date:'2026-12-12',source:'No catalogue'}),/Katalog supplier/);
 assert.throws(()=>m.recordMaterialPrice(base,{supplierId:'SUP-X',amount:52000,date:'2026-12-12',source:'Rejected'},{suppliers}),/ditolak/);
});
test('price history unit must be supported and match material unit',()=>{
 assert.throws(()=>m.recordMaterialPrice(base,{amount:52000,date:'2026-12-12',source:'Quotation',unit:'kg'}),/harus sama/);
 assert.throws(()=>m.recordMaterialPrice(base,{amount:52000,date:'2026-12-12',source:'Quotation',unit:'karton'}),/tidak didukung/);
});
test('supplier validation uses canonical verificationStatus and rejects unknown statuses',()=>{
 assert.equal(m.validateMaterial(base,{suppliers}).supplierName,'Vendor A');
 assert.equal(m.validateMaterial(base,{suppliers:[{id:'SUP-1',displayName:'Vendor Pending',verificationStatus:'pending'}]}).supplierName,'Vendor Pending');
 assert.throws(()=>m.validateMaterial(base,{suppliers:[{id:'SUP-1',displayName:'Vendor',verificationStatus:'suspended'}]}),/Status verifikasi/);
 assert.throws(()=>m.validateMaterial({...base,supplierId:'SUP-X'},{suppliers:[suppliers[2]]}),/ditolak/);
});
test('unknown material status, unsupported yield unit and boolean numeric inputs are rejected',()=>{
 assert.throws(()=>m.validateMaterial({...base,status:'deleted'}),/Status material/);
 assert.throws(()=>m.validateMaterial({...base,yieldUnit:'karton'}),/Satuan yield/);
 assert.throws(()=>m.validateMaterial({...base,vendorCost:true}),/wajib berupa angka/);
 assert.throws(()=>m.validateMaterial({...base,yieldQty:false}),/wajib berupa angka/);
 assert.throws(()=>m.recordMaterialPrice(base,{amount:null,date:'2026-12-12',source:'Null amount'}),/wajib berupa angka/);
});
test('calendar validation rejects impossible dates',()=>{
 assert.throws(()=>m.validateMaterial({...base,priceDate:'2026-02-31'}),/YYYY-MM-DD/);
});
