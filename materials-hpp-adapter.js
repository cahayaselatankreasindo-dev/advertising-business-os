/* Adapter between Materials Master records and CSKHPP rows. */
(function(root){
'use strict';
function dependencies(materials,hpp){materials=materials||root.CSKMaterials;hpp=hpp||root.CSKHPP;if(!materials||!hpp)throw Error('CSKMaterials dan CSKHPP wajib dimuat lebih dulu.');return {materials,hpp};}
function toHppRow(material,quantity,options={}){
 const d=dependencies(options.materials,options.hpp),m=d.materials.validateMaterial(material,{suppliers:options.suppliers,allowArchivedLink:options.allowArchivedLink===true});
 const q=Number(quantity);if(!Number.isFinite(q)||q<=0)throw Error('Kuantitas material harus lebih dari nol.');
 const snap=d.materials.snapshotHppLine(m,q,{unitCost:options.unitCost??m.vendorCost,wastePercent:options.wastePercent??m.wastePercent,snapshotAt:options.snapshotAt});
 const meta=Object.freeze({materialId:snap.materialId,materialCode:snap.materialCode,description:snap.description,unit:snap.unit,supplierId:snap.supplierId||'',supplierName:snap.supplierName||'',catalogUnitCost:snap.unitCostUsed,catalogYieldQty:snap.yieldQty,catalogWastePercent:snap.wastePercent,requestedQuantity:q,priceSource:snap.priceSource||'',priceDate:snap.priceDate||'',priceValidUntil:snap.priceValidUntil||'',capturedAt:snap.snapshotAt});
 return d.hpp.row({category:'Material',description:m.code+' · '+m.name,unit:m.unit,quantity:q/snap.yieldQty,unitCost:snap.unitCostUsed,wastePercent:snap.wastePercent,materialSnapshot:meta});
}
function overrideUnitCost(row,newCost,options={}){
 const d=dependencies(options.materials,options.hpp);if(!row||!row.materialSnapshot)throw Error('Baris tidak memiliki snapshot katalog material.');
 const value=Number(newCost);if(!Number.isFinite(value)||value<0||value>1e12)throw Error('Override harga satuan tidak valid.');
 return d.hpp.row({...row,unitCost:value,manualUnitCostOverride:value!==row.materialSnapshot.catalogUnitCost});
}
function describeSnapshot(row){if(!row||!row.materialSnapshot)return null;return {...row.materialSnapshot,manualUnitCostOverride:row.manualUnitCostOverride===true,unitCostUsed:row.unitCost};}
const API={toHppRow,overrideUnitCost,describeSnapshot};root.CSKMaterialsHPP=API;if(typeof module!=='undefined'&&module.exports)module.exports=API;
})(typeof window!=='undefined'?window:globalThis);
