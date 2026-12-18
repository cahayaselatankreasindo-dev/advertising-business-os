'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const hpp=require('./hpp-calculator.js');
const ops=require('./operations-core.js');
const email=require('./email-marketing.js');
const personas=require('./persona-leads.js');

test('HPP calculator validates and computes production plus pass-through costs',()=>{
 const q=hpp.create('rack');
 q.rows[0].unitCost=100000;
 q.rows[1].unitCost=50000;
 q.extras.push(hpp.fee({description:'Ongkir',amount:25000}));
 const r=hpp.calc(q);
 assert.equal(r.baseHpp,150000);
 assert.equal(r.extraTotal,25000);
 assert.equal(r.price,325000);
 assert.equal(r.ready,true);
 assert.throws(()=>hpp.from({...q,mode:'unexpected'}),/Jenis pekerjaan/);
});

test('Operations Suite preserves material categories in quotation snapshots and keeps invoice linked',()=>{
 let s=ops.empty();
 const lead={id:'L-1',name:'PT Contoh'};
 const q={id:'H-1',name:'Rak display',outputQty:1};
 const engine={calc(){return {ready:true,quote:q,price:500000,baseHpp:250000,extraTotal:0,markupPercent:100,rows:[
  {category:'Material',description:'PVC Board 5 mm',quantity:2,unit:'lembar',unitCost:75000,wastePercent:0,total:150000},
  {category:'Jasa produksi',description:'Fabrikasi',quantity:1,unit:'paket',unitCost:100000,wastePercent:0,total:100000}
 ],extras:[]}}};
 s=ops.quoteFromHpp(s,q,engine,lead,{number:'Q-001',name:'Rak',validUntil:'2027-01-31'});
 assert.deepEqual(s.quotes[0].rows.map(row=>row.category),['Material','Jasa produksi']);
 assert.equal(s.quotes[0].rows[0].total,150000);
 const id=s.quotes[0].id;
 assert.throws(()=>ops.newInvoice(s,id,'INV-001','2026-12-13','2026-12-20'),/diterima/);
 s=ops.update(s,'quotes',id,{status:'accepted'});
 s=ops.newInvoice(s,id,'INV-001','2026-12-13','2026-12-20');
 assert.equal(s.invoices[0].amount,500000);
 assert.equal(ops.balance(s,s.invoices[0].id).remaining,500000);
 assert.deepEqual(s.quotes[0].rows.map(row=>row.category),['Material','Jasa produksi']);
 assert.equal(ops.KINDS.length,7);
});

test('Project QC progress uses newest checkpoint date, even when an older backup row is appended later',()=>{
 let state=ops.empty();
 state=ops.add(state,'qc',{id:'QC-NEW',projectId:'P-1',projectName:'Project A',stage:'Fabrikasi',status:'issue',date:'2026-12-13'});
 state=ops.add(state,'qc',{id:'QC-OLD',projectId:'P-1',projectName:'Project A',stage:'Fabrikasi',status:'done',date:'2026-12-10'});
 const progress=ops.projectProgress(state,'P-1');
 assert.equal(progress.done,0);
 assert.equal(progress.issues,1);
});

test('Email Marketing requires explicit consent and never sends automatically',()=>{
 const lead={id:'L-2',name:'Brand X',email:'marketing@example.com',pic:'Budi'};
 const ledger=email.permission({},lead.email,'consented','Form persetujuan 13 Desember');
 const draft=email.compose(lead,ledger,'Halo {{brand}}','Yth. {{pic}}, salam dari CSK.');
 assert.equal(draft.to,'marketing@example.com');
 assert.match(draft.body,/Budi/);
 assert.throws(()=>email.compose(lead,{},'Subject','Body'),/bukti izin/);
 assert.match(email.draftUrl(draft),/^mailto:/);
});

test('B2B persona reference exposes read-only persona catalogue and safe outreach drafts',()=>{
 assert.ok(personas.DATA.length>=15);
 const p=personas.DATA[0];
 const draft=personas.outreachText(p);
 assert.equal(typeof draft,'string');
 assert.ok(draft.length>30);
 assert.deepEqual(personas.filter('', 'T1').every(x=>x.tier==='T1'),true);
});

test('owner-only modules are guarded and all added assets are cached by the PWA',()=>{
 const fs=require('node:fs');
 const shell=fs.readFileSync('./index.html','utf8');
 const sw=fs.readFileSync('./sw.js','utf8');
 assert.match(shell,/\['operations', 'email-center', 'personas', 'project-cost-ledger'\]\.includes\(page\) && db\.role !== 'owner'/);
 assert.match(shell,/CSKOperationsUI\.mount\(document\.getElementById\('csk-operations-root'\), window\.CSKOperations, \(\) => db, window\.CSKHPP\)/);
 assert.ok(shell.indexOf('operations-core.js') < shell.indexOf('operations-ui.js'),'Operations engine must load before UI');
 assert.ok(shell.indexOf('email-marketing.js') < shell.indexOf('email-marketing-ui.js'),'Email engine must load before UI');
 assert.match(shell,/CSKHPPUI\.init\(document\.getElementById\('csk-hpp-local-root'\), window\.CSKHPP\)/);
 for(const asset of ['csk-modules.css','hpp-calculator.js','hpp-ui.js','operations-core.js','operations-ui.js','email-marketing.js','email-marketing-ui.js','persona-leads.js','supplier-master.js','project-cost-ledger-ui.js']) assert.ok(sw.includes('./'+asset),'PWA cache missing '+asset);
});

test('HPP summary and quotation workflow expose material costs without leaking internal HPP into customer output',()=>{
 const fs=require('node:fs');
 const hppUi=fs.readFileSync('./hpp-ui.js','utf8');
 const operationsUi=fs.readFileSync('./operations-ui.js','utf8');
 const operationsCore=fs.readFileSync('./operations-core.js','utf8');
 const styles=fs.readFileSync('./csk-modules.css','utf8');
 assert.match(hppUi,/id="hpp-breakdown"/);
 assert.match(hppUi,/HPP Material/);
 assert.match(hppUi,/HPP Jasa|Jasa produksi/);
 assert.match(operationsUi,/ops-quote-hpp-preview/);
 assert.match(operationsUi,/HPP Material/);
 assert.match(operationsCore,/category:r\.category/);
 assert.match(operationsCore,/category:clean\(x\.category,80\)/);
 const start=operationsUi.indexOf('function printable(');
 const end=operationsUi.indexOf("el.addEventListener('change'",start);
 assert.ok(start>=0&&end>start,'customer document renderer exists');
 assert.doesNotMatch(operationsUi.slice(start,end),/HPP Material|unitCost|baseHpp|markupPercent/);
 assert.match(styles,/\.csk-hpp-material-list\{display:grid;gap:7px;margin-top:12px;max-height:none;overflow:visible\}/);
 assert.match(styles,/ops-quote-summary-grid/);
});
