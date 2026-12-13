/* CSK Materials Master domain core. Pure functions; no DOM, storage, or network. */
(function(root){
'use strict';
const CODE_PREFIXES=['H-H','H-G','P','A','ACP'];
const UNITS=['lembar','batang','meter','m2','m²','kg','gram','liter','ml','pcs','set','roll','paket'];
const MAX=1e12;
const STATUSES=['active','archived'];
const SUPPLIER_STATUSES=['pending','verified','rejected'];
const str=(v,max=160)=>String(v==null?'':v).trim().slice(0,max);
function finite(v,label,min=0,max=MAX){if(v===null||v===undefined||typeof v==='boolean'||typeof v==='object'||(typeof v==='string'&&v.trim()===''))throw Error(label+' wajib berupa angka.');const n=Number(v);if(!Number.isFinite(n)||n<min||n>max)throw Error(label+' tidak valid.');return n;}
function isoDate(v,label){
 const s=str(v,30);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error(label+' harus berformat YYYY-MM-DD.');
 const d=new Date(s+'T00:00:00Z');
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==s)throw Error(label+' harus berformat YYYY-MM-DD.');
 return s;
}
function normalizeMaterialCode(value){
 const raw=str(value,60).toUpperCase().replace(/[×X]/g,'X').replace(/\s+/g,' ').trim();
 if(!raw)throw Error('Kode material wajib diisi.');
 const prefix=CODE_PREFIXES.find(p=>raw===p||raw.startsWith(p+' '));
 if(!prefix)throw Error('Prefix kode material tidak dikenal.');
 const suffix=raw.slice(prefix.length).trim();
 if(suffix&&!/^[A-Z0-9][A-Z0-9 *._/-]{0,35}$/.test(suffix))throw Error('Suffix kode material tidak valid.');
 return prefix+(suffix?' '+suffix.replace(/\s+/g,' '):'');
}
function supplierStatus(supplier){
 const raw=str(supplier&&supplier.verificationStatus,20).toLowerCase()||(supplier&&supplier.status==='archived'?'rejected':'pending');
 if(!SUPPLIER_STATUSES.includes(raw))throw Error('Status verifikasi supplier tidak dikenal.');
 return raw;
}
function supplierName(supplier){return str(supplier&&(supplier.displayName||supplier.legalName||supplier.name),120);}
function resolveSupplier(supplierId,options={},allowArchived=false){
 if(!supplierId||!Array.isArray(options.suppliers))return null;
 const supplier=options.suppliers.find(x=>String(x&&x.id)===supplierId);
 if(!supplier)throw Error('Supplier tidak ditemukan.');
 const status=supplierStatus(supplier);
 if(status==='rejected'&&!allowArchived)throw Error('Supplier ditolak tidak dapat dipilih untuk tautan baru.');
 return {supplier,status,name:supplierName(supplier)};
}
function validateMaterial(input,options={}){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Data material tidak valid.');
 const code=normalizeMaterialCode(input.code),name=str(input.name,120),unit=str(input.unit,20).toLowerCase();
 if(!name)throw Error('Nama material wajib diisi.');
 if(!UNITS.includes(unit))throw Error('Satuan material tidak didukung.');
 const supplierId=str(input.supplierId,100)||null,price=finite(input.vendorCost??0,'Harga vendor');
 const source=str(input.priceSource,300),date=input.priceDate?isoDate(input.priceDate,'Tanggal harga'):'';
 const validUntil=input.priceValidUntil?isoDate(input.priceValidUntil,'Masa berlaku harga'):'';
 if(supplierId&&price>0&&(!source||!date))throw Error('Harga vendor dengan supplier wajib memiliki sumber dan tanggal harga.');
 if(validUntil&&date&&validUntil<date)throw Error('Masa berlaku harga tidak boleh sebelum tanggal harga.');
 const linked=resolveSupplier(supplierId,options,options.allowArchivedLink===true);
 const yieldQty=finite(input.yieldQty??1,'Yield',0.000001,MAX),yieldUnit=str(input.yieldUnit||unit,20).toLowerCase(),wastePercent=finite(input.wastePercent??0,'Waste',0,100);
 if(!UNITS.includes(yieldUnit))throw Error('Satuan yield tidak didukung.');
 const status=input.status==null||input.status===''?'active':str(input.status,20).toLowerCase();
 if(!STATUSES.includes(status))throw Error('Status material tidak dikenal.');
 return {id:str(input.id,100)||'MAT-'+Date.now().toString(36),code,name,grade:str(input.grade,80),thickness:str(input.thickness,40),dimensions:str(input.dimensions,80),unit,yieldQty,yieldUnit,supplierId,supplierName:linked&&linked.name?linked.name:str(input.supplierName,120),vendorCost:price,priceSource:source,priceDate:date||null,priceValidUntil:validUntil||null,wastePercent,status,notes:str(input.notes,1000),updatedAt:str(input.updatedAt,40)||new Date().toISOString()};
}
function recordMaterialPrice(material,entry,options={}){
 const m=validateMaterial(material,{suppliers:options.suppliers,allowArchivedLink:true});
 if(!entry||typeof entry!=='object'||Array.isArray(entry))throw Error('Data riwayat harga tidak valid.');
 const amount=finite(entry.amount,'Harga vendor'),source=str(entry.source,300),date=isoDate(entry.date,'Tanggal harga');
 const nextSupplierId=str(entry.supplierId||m.supplierId,100)||null;
 let nextSupplierName=m.supplierName;
 if(nextSupplierId!==m.supplierId){
  if(!Array.isArray(options.suppliers))throw Error('Katalog supplier wajib tersedia saat mengganti supplier.');
  const linked=resolveSupplier(nextSupplierId,options,false);nextSupplierName=linked.name;
 }else if(nextSupplierId&&Array.isArray(options.suppliers)){
  const linked=resolveSupplier(nextSupplierId,options,false);nextSupplierName=linked.name||m.supplierName;
 }
 if(nextSupplierId&&amount>0&&!source)throw Error('Harga supplier wajib memiliki sumber bukti.');
 const unit=str(entry.unit||m.unit,20).toLowerCase();
 if(!UNITS.includes(unit))throw Error('Satuan riwayat harga tidak didukung.');
 if(unit!==m.unit)throw Error('Satuan riwayat harga harus sama dengan satuan material; konversi belum tersedia.');
 const history=Array.isArray(material.priceHistory)?material.priceHistory.map(x=>({...x})):[];
 const record={id:str(entry.id,100)||'MP-'+Date.now().toString(36)+'-'+(history.length+1),supplierId:nextSupplierId,supplierName:nextSupplierName,amount,source,date,validUntil:entry.validUntil?isoDate(entry.validUntil,'Masa berlaku harga'):null,unit,createdAt:str(entry.createdAt,40)||new Date().toISOString()};
 if(record.validUntil&&record.validUntil<date)throw Error('Masa berlaku harga tidak boleh sebelum tanggal harga.');
 if(history.some(x=>x.id===record.id))throw Error('ID riwayat harga sudah digunakan.');
 history.push(record);
 return {...m,vendorCost:amount,supplierId:record.supplierId,supplierName:record.supplierName,priceSource:source,priceDate:date,priceValidUntil:record.validUntil,priceHistory:history};
}
function snapshotHppLine(material,quantity,overrides={}){
 const m=validateMaterial(material,{allowArchivedLink:true}),qty=finite(quantity,'Kuantitas',0.000001,MAX),waste=finite(overrides.wastePercent??m.wastePercent,'Waste',0,100),unitCost=finite(overrides.unitCost??m.vendorCost,'Harga HPP'),yieldQty=finite(m.yieldQty,'Yield',0.000001,MAX);
 return Object.freeze({materialId:m.id,materialCode:m.code,description:m.name,unit:m.unit,quantity:qty,yieldQty,wastePercent:waste,unitCostUsed:unitCost,supplierId:m.supplierId,supplierName:m.supplierName,priceSource:m.priceSource,priceDate:m.priceDate,priceValidUntil:m.priceValidUntil,extendedCost:Math.round(qty/yieldQty*unitCost*(1+waste/100)*100)/100,snapshotAt:str(overrides.snapshotAt,40)||new Date().toISOString()});
}
function calculateMaterialCost(line){return snapshotHppLine({id:line.materialId,code:line.materialCode,name:line.description,unit:line.unit,yieldQty:line.yieldQty,wastePercent:line.wastePercent,vendorCost:line.unitCostUsed,supplierId:line.supplierId,supplierName:line.supplierName,priceSource:line.priceSource,priceDate:line.priceDate,priceValidUntil:line.priceValidUntil},line.quantity,{unitCost:line.unitCostUsed,wastePercent:line.wastePercent,snapshotAt:line.snapshotAt}).extendedCost;}
const API={CODE_PREFIXES,UNITS,STATUSES,SUPPLIER_STATUSES,normalizeMaterialCode,validateMaterial,recordMaterialPrice,snapshotHppLine,calculateMaterialCost};
root.CSKMaterials=API;if(typeof module!=='undefined'&&module.exports)module.exports=API;
})(typeof window!=='undefined'?window:globalThis);
