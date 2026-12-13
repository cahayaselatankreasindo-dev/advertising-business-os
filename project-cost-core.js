/* CSK Project Cost Core
 * Pure actual-cost validation and profitability calculations.
 * No persistence, cloud calls, Finance writes, or legacy Project_Costs access.
 */
(function(root){
'use strict';
const CATEGORIES=Object.freeze(['Material','Jasa produksi','Finishing','Subkon / Vendor','Instalasi','Transport','Operasional','Lainnya']);
const SOURCES=Object.freeze(['internal','vendor']);
const PAYMENT_STATUSES=Object.freeze(['unpaid','partial','paid']);
const LIMIT=1e12;
function cleanText(value,field,max=180,required=false){
 const out=String(value??'').trim();
 if(required&&!out)throw Error(field+' wajib diisi.');
 if(out.length>max)throw Error(field+' maksimal '+max+' karakter.');
 return out;
}
function number(value,field,{min=0,max=LIMIT,required=true}={}){
 if(value===null||value===undefined||value==='' ){if(required)throw Error(field+' wajib diisi.');return 0;}
 if(typeof value==='boolean'||(typeof value==='string'&&!value.trim()))throw Error(field+' tidak valid.');
 const n=Number(value);
 if(!Number.isFinite(n)||n<min||n>max)throw Error(field+' harus berupa angka '+min+' sampai '+max+'.');
 return n;
}
function validDate(value){
 const s=cleanText(value,'Tanggal',10,true);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error('Tanggal harus berformat YYYY-MM-DD.');
 const d=new Date(s+'T00:00:00Z');
 if(Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==s)throw Error('Tanggal tidak valid.');
 return s;
}
function amount(qty,unitPrice){
 const q=number(qty,'Qty',{min:Number.MIN_VALUE,max:1e9});
 const p=number(unitPrice,'Harga satuan');
 const result=q*p;
 if(!Number.isFinite(result)||result>LIMIT)throw Error('Total biaya melewati batas yang diizinkan.');
 return round(result);
}
function round(n){return Math.round((n+Number.EPSILON)*100)/100;}
function validateCost(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Data biaya harus berupa objek.');
 const category=cleanText(input.category,'Kategori',40,true);
 if(!CATEGORIES.includes(category))throw Error('Kategori biaya tidak dikenal.');
 const source=cleanText(input.source,'Sumber biaya',40,true);
 if(!SOURCES.includes(source))throw Error('Sumber biaya tidak dikenal.');\n const vendor=cleanText(input.vendor,'Vendor',160,false);\n if(source==='vendor'&&!vendor)throw Error('Nama vendor wajib diisi untuk sumber biaya vendor.');
 const paymentStatus=cleanText(input.paymentStatus||'unpaid','Status pembayaran',20,true);
 if(!PAYMENT_STATUSES.includes(paymentStatus))throw Error('Status pembayaran tidak dikenal.');
 const qty=number(input.qty,'Qty',{min:Number.MIN_VALUE,max:1e9});
 const unitPrice=number(input.unitPrice,'Harga satuan');
 const calculated=amount(qty,unitPrice);
 if(input.amount!==undefined&&input.amount!==null&&input.amount!==''&&round(number(input.amount,'Total biaya'))!==calculated)throw Error('Total biaya tidak sesuai hasil qty × harga satuan.');
 return Object.freeze({
  id:cleanText(input.id,'ID',80,true),
  projectId:cleanText(input.projectId,'Project ID',100,true),
  date:validDate(input.date),
  category,source,
  description:cleanText(input.description,'Deskripsi',240,true),
  vendor,
  qty,unitPrice,amount:calculated,paymentStatus,
  reference:cleanText(input.reference,'Referensi',120,false),
  notes:cleanText(input.notes,'Catatan',1000,false),
  createdAt:cleanText(input.createdAt,'Created at',50,false),
  updatedAt:cleanText(input.updatedAt,'Updated at',50,false)
 });
}
function validateMany(records){
 if(!Array.isArray(records))throw Error('Daftar biaya harus berupa array.');
 const seen=new Set(),valid=[],anomalies=[];
 records.forEach((item,index)=>{
  try{
   const row=validateCost(item);
   if(seen.has(row.id))throw Error('ID biaya duplikat.');
   seen.add(row.id);valid.push(row);
  }catch(error){\n   const rawProjectId=item&&typeof item==='object'&&!Array.isArray(item)?String(item.projectId??'').trim().slice(0,100):'';\n   anomalies.push({index,id:String(item&&item.id||''),projectId:rawProjectId,reason:error.message});\n  }
 });
 return {records:valid,anomalies};
}
function summarizeProject(records,options={}){
 const projectId=cleanText(options.projectId,'Project ID',100,true);
 const checked=validateMany(records).records.filter(x=>x.projectId===projectId);
 const costTotal=round(checked.reduce((s,x)=>s+x.amount,0));
 const byCategory=Object.create(null);
 const byPaymentStatus=Object.create(null);
 checked.forEach(x=>{
  byCategory[x.category]=round((byCategory[x.category]||0)+x.amount);
  byPaymentStatus[x.paymentStatus]=(byPaymentStatus[x.paymentStatus]||0)+1;
 });
 const hppTotal=options.hppTotal===null||options.hppTotal===undefined?null:number(options.hppTotal,'HPP estimasi');
 const contractValue=options.contractValue===null||options.contractValue===undefined?null:number(options.contractValue,'Nilai kontrak');
 const variance=hppTotal===null?null:round(costTotal-hppTotal);
 const remainingHpp=hppTotal===null?null:round(hppTotal-costTotal);
 const actualProfit=contractValue===null?null:round(contractValue-costTotal);
 const actualMarginPct=contractValue===null||contractValue===0?null:round(actualProfit/contractValue*100);
 return Object.freeze({
  projectId,entryCount:checked.length,actualCost:costTotal,
  hppTotal,variance,remainingHpp,
  variancePct:hppTotal===null||hppTotal===0?null:round(variance/hppTotal*100),
  contractValue,actualProfit,actualMarginPct,
  byCategory:Object.freeze({...byCategory}),
  byPaymentStatus:Object.freeze({...byPaymentStatus}),
  paymentStatusIsCashLedger:false,
  notes:Object.freeze([
   'Biaya diakui sebagai biaya proyek berdasarkan tanggal/entry biaya, bukan berdasarkan status pembayaran.',
   'Status pembayaran hanya label progres pelunasan; bukan bukti kas diterima atau keluar.',
   'Laba aktual indikatif = nilai kontrak − biaya aktual tercatat; belum memperhitungkan pajak atau biaya yang belum dicatat.'
  ])
 });
}
function summarizeAll(records,projects){
 if(!Array.isArray(projects))throw Error('Daftar proyek harus berupa array.');
 const checked=validateMany(records);
 const summaries=projects.map(p=>summarizeProject(checked.records,{projectId:p.projectId,hppTotal:p.hppTotal,contractValue:p.contractValue}));
 return {projects:summaries,anomalies:checked.anomalies,totals:{
  projectCount:summaries.length,
  actualCost:round(summaries.reduce((s,x)=>s+x.actualCost,0)),
  projectsOverHpp:summaries.filter(x=>x.variance!==null&&x.variance>0).length,
  projectsUnderHpp:summaries.filter(x=>x.variance!==null&&x.variance<0).length,
  projectsWithoutHpp:summaries.filter(x=>x.hppTotal===null).length,
  anomalyCount:checked.anomalies.length
 }};
}
const API={CATEGORIES,SOURCES,PAYMENT_STATUSES,amount,validateCost,validateMany,summarizeProject,summarizeAll,round};
root.CSKProjectCost=API;
if(typeof module!=='undefined'&&module.exports)module.exports=API;
})(typeof window!=='undefined'?window:globalThis);
