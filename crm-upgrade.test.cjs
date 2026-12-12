const assert = require('node:assert/strict');
const fs = require('node:fs');
const crm = require('./crm-upgrade.js');
const backend = fs.readFileSync('apps-script/Code.gs','utf8');
const backendCopy = fs.readFileSync('google_apps_script.js','utf8');
const html = fs.readFileSync('index.html','utf8');
const sw = fs.readFileSync('sw.js','utf8');
const crmSource = fs.readFileSync('crm-upgrade.js','utf8');
const today = '2026-12-07';
const leads = [
{id:'L1',name:'Alpha',status:'new',nextFollowUp:'2026-12-06',pic:'A'},
{id:'L2',name:'Beta',status:'contacted',nextFollowUp:'2026-12-07',pic:'B'},
{id:'L3',name:'Gamma',status:'nego',nextFollowUp:'2026-12-08',pic:'C'},
{id:'L4',name:'Delta',status:'new',nextFollowUp:'',pic:'D'},
{id:'L5',name:'Epsilon',status:'won',nextFollowUp:'2026-12-06',pic:'E'}
];
assert.equal(crm.getLeadFollowUpState(leads[0],today),'overdue');
assert.equal(crm.getLeadFollowUpState(leads[1],today),'today');
assert.equal(crm.getLeadFollowUpState(leads[2],today),'scheduled');
assert.equal(crm.getLeadFollowUpState(leads[3],today),'unscheduled');
assert.equal(crm.isActiveLead({status:'new'}),true);
assert.equal(crm.isActiveLead({status:'contacted'}),true);
assert.equal(crm.isActiveLead({status:'nego'}),true);
assert.equal(crm.isActiveLead({status:'won'}),false);
assert.equal(crm.isActiveLead({status:'lost'}),false);
assert.equal(crm.isActiveLead({status:'qualified'}),false);
assert.equal(crm.getLeadFollowUpState({nextFollowUp:'2026-02-31'},today),'unscheduled');
assert.equal(crm.toISODate('2026-12-07'),'2026-12-07');
assert.equal(crm.toISODate('2026-12-07T16:59:59.999Z'),'2026-12-07');
assert.equal(crm.toISODate('2026-12-07T17:00:00.000Z'),'2026-12-08');
assert.equal(crm.toISODate(new Date('2026-12-07T16:59:59.999Z')),'2026-12-07');
assert.equal(crm.toISODate(new Date('2026-12-07T17:00:00.000Z')),'2026-12-08');
assert.equal(crm.todayISO(new Date('2026-12-07T17:00:00.000Z')),'2026-12-08');
assert.deepEqual(crm.filterLeadRecords(leads,{query:'beta'},today).map(x=>x.id),['L2']);
assert.deepEqual(crm.filterLeadRecords(leads,{status:'new',followUp:'overdue'},today).map(x=>x.id),['L1']);
assert.deepEqual(crm.filterLeadRecords(leads,{followUp:'unscheduled'},today).map(x=>x.id),['L4']);
assert.deepEqual(crm.filterLeadRecords(leads,{query:'epsilon',followUp:'overdue'},today).map(x=>x.id),[]);
const mixedLeads = leads.concat([
{id:'L6',name:'Unknown status',status:'qualified',nextFollowUp:'2026-11-06'},
{id:'L7',name:'Lost lead',status:'lost',nextFollowUp:'2026-11-06'}
]);
assert.deepEqual(crm.filterLeadRecords(mixedLeads,{followUp:'overdue'},today).map(x=>x.id),['L1']);
const clients=[{id:'C1',name:'PT Alfa',phone:'081234'},{id:'C2',name:'CV Beta',phone:'089999'}];
assert.deepEqual(crm.filterClientRecords(clients,{query:'0899'}).map(x=>x.id),['C2']);
const projects=[
{id:'P1',title:'Project Alpha',status:'ongoing',deadline:'2026-12-06',sopChecklist:{brief:true,produksi:true,review:false,revisi:false,delivery:false}},
{id:'P2',title:'Project Sari',status:'review',deadline:'2026-12-08',sopChecklist:{brief:true,produksi:true,review:true,revisi:false,delivery:false}},
{id:'P3',title:'Project Beta',status:'done',deadline:'2026-12-01',sopChecklist:{brief:true,produksi:true,review:true,revisi:true,delivery:true}},
{id:'P4',title:'Project Gamma',status:'ongoing',deadline:'',sopChecklist:{}}
];
assert.equal(crm.getProjectDeadlineState(projects[0],today),'overdue');
assert.equal(crm.getProjectDeadlineState(projects[1],today),'upcoming');
assert.equal(crm.getProjectDeadlineState(projects[2],today),'completed');
assert.deepEqual(crm.filterProjectRecords(projects,{query:'sari'},today).map(x=>x.id),['P2']);
assert.deepEqual(crm.filterProjectRecords(projects,{deadline:'overdue'},today).map(x=>x.id),['P1']);
assert.deepEqual(crm.getProjectProgress(projects[0]),{completed:2,total:5,percent:40});
const summary=crm.summarizeCRM(mixedLeads,projects,today);
assert.equal(summary.activeLeads,4);
assert.equal(summary.overdueLeads.length,1);
assert.deepEqual(summary.overdueLeads.map(x=>x.id),['L1']);
assert.equal(summary.dueTodayLeads.length,1);
assert.equal(summary.unscheduledLeads.length,1);
assert.equal(summary.overdueProjects.length,1);
const backendSource = fs.readFileSync('apps-script/Code.gs','utf8');
const backendCopySource = fs.readFileSync('google_apps_script.js','utf8');
const appHtml = fs.readFileSync('index.html','utf8');
const swSource = fs.readFileSync('sw.js','utf8');
const crmFileSource = fs.readFileSync('crm-upgrade.js','utf8');
assert.equal(backendSource.trimEnd(),backendCopySource.trimEnd(),'Apps Script source copies must remain identical');
assert.match(backendSource,/"NextFollowUp"/);
assert.match(backendSource,/"LastContactAt"/);
assert.match(appHtml,/if \(!isOwnerSession\(\)\)/);
assert.match(appHtml,/isOwnerSession\(\)\?'<button onclick="convertLeadToWon/);
assert.match(appHtml,/leadWonOption\.disabled = isTeam/);
assert.match(appHtml,/src="\.\/crm-upgrade\.js"/);
assert.match(crmFileSource,/if\(!lead\|\|!api\.isActiveLead\(lead\)\|\|card\.querySelector/);
assert.doesNotMatch(appHtml,/Deal Menang → Pendapatan \+ Antrean Proyek/);
assert.match(swSource,/csk-business-os-v\d+\.\d+\.\d+/);
assert.match(swSource,/'\.\/crm-upgrade\.js'/);
console.log('CSK CRM upgrade unit and integration checks passed.');
