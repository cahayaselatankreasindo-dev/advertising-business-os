/* CSK Project Cost report/export adapter. Pure functions; no DOM or persistence. */
(function(root){
'use strict';
function esc(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function csvCell(value){
 let s=String(value??'');
 if(/^[\s]*[=+@-]/.test(s)||/^[\t\r]/.test(s))s="'"+s;
 return '"'+s.replace(/"/g,'""')+'"';
}
function csvRow(values){return values.map(csvCell).join(',');}
function money(value){
 if(value===null||value===undefined)return 'Belum tersedia';
 return 'Rp '+Number(value).toLocaleString('id-ID',{maximumFractionDigits:2});
}
function percent(value){return value===null||value===undefined?'Belum tersedia':Number(value).toLocaleString('id-ID',{maximumFractionDigits:2})+'%';}
function buildReport(records,options,core){
 if(!core||typeof core.summarizeProject!=='function'||typeof core.validateMany!=='function')throw Error('Project Cost Core tidak tersedia.');
 const opts=options||{};
 const projectId=String(opts.projectId||'').trim();
 if(!projectId)throw Error('Project ID wajib diisi.');
 const checked=core.validateMany(records||[]);
 const periodStart=String(opts.periodStart||'').trim();
 const periodEnd=String(opts.periodEnd||'').trim();
 const validBoundary=value=>{
  if(!value)return '';
  if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(value))throw Error('Periode harus berformat YYYY-MM-DD.');
  const date=new Date(value+'T00:00:00Z');
  if(Number.isNaN(date.getTime())||date.toISOString().slice(0,10)!==value)throw Error('Tanggal periode tidak valid.');
  return value;
 };
 const start=validBoundary(periodStart),end=validBoundary(periodEnd);
 if(start&&end&&start>end)throw Error('Tanggal awal periode tidak boleh melewati tanggal akhir.');
 const projectRows=checked.records.filter(x=>x.projectId===projectId);
 const rows=projectRows.filter(x=>(!start||x.date>=start)&&(!end||x.date<=end)).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 const summary=core.summarizeProject(rows,{projectId,hppTotal:opts.hppTotal,contractValue:opts.contractValue});
 const projectAnomalies=checked.anomalies.filter(x=>x.projectId===projectId);
 const unscopedAnomalyCount=checked.anomalies.filter(x=>!x.projectId).length;
 const projectName=String(opts.projectName||projectId);
 const meta={projectId,projectName,client:String(opts.client||''),periodStart:start,periodEnd:end,generatedAt:String(opts.generatedAt||'')};
 return Object.freeze({meta:Object.freeze(meta),rows:Object.freeze(rows),summary,anomalies:Object.freeze(projectAnomalies),anomalyCount:projectAnomalies.length,unscopedAnomalyCount});
}
function toCSV(report){
 if(!report||!Array.isArray(report.rows)||!report.summary)throw Error('Report Project Cost tidak valid.');
 const s=report.summary,m=report.meta;
 const lines=[
  csvRow(['PROJECT COST REPORT']),
  csvRow(['Nama Proyek',m.projectName]),
  csvRow(['Project ID',m.projectId]),
  csvRow(['Klien',m.client]),
  csvRow(['Periode',m.periodStart,m.periodEnd]),
  csvRow(['Nilai Kontrak',s.contractValue??'']),
  csvRow(['HPP Estimasi',s.hppTotal??'']),
  csvRow(['Biaya Aktual',s.actualCost]),
  csvRow(['Selisih HPP',s.variance??'']),
  csvRow(['Laba Aktual Indikatif',s.actualProfit??'']),
  csvRow(['Margin Aktual (%)',s.actualMarginPct??'']),
  csvRow(['Anomali Data',report.anomalyCount]),
  '',
  csvRow(['Tanggal','ID Biaya','Kategori','Sumber','Deskripsi','Vendor','Qty','Harga Satuan','Total','Status Pembayaran','Referensi','Catatan'])
 ];
 report.rows.forEach(x=>lines.push(csvRow([x.date,x.id,x.category,x.source,x.description,x.vendor,x.qty,x.unitPrice,x.amount,x.paymentStatus,x.reference,x.notes])));
 return '\ufeff'+lines.join('\r\n');
}
function toHTML(report){
 if(!report||!Array.isArray(report.rows)||!report.summary)throw Error('Report Project Cost tidak valid.');
 const s=report.summary,m=report.meta;
 const cards=[['Nilai Kontrak',money(s.contractValue)],['HPP Estimasi',money(s.hppTotal)],['Biaya Aktual',money(s.actualCost)],['Selisih HPP',money(s.variance)],['Laba Aktual Indikatif',money(s.actualProfit)],['Margin Aktual',percent(s.actualMarginPct)]];
 const cardsHtml=cards.map(([label,value])=>'<article><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong></article>').join('');
 const rows=report.rows.map(x=>'<tr><td>'+esc(x.date)+'</td><td>'+esc(x.category)+'</td><td>'+esc(x.description)+'</td><td>'+esc(x.vendor)+'</td><td class="num">'+esc(x.qty)+'</td><td class="num">'+esc(money(x.unitPrice))+'</td><td class="num">'+esc(money(x.amount))+'</td><td>'+esc(x.paymentStatus)+'</td></tr>').join('');
 const categories=Object.entries(s.byCategory).map(([k,v])=>'<tr><td>'+esc(k)+'</td><td class="num">'+esc(money(v))+'</td></tr>').join('');
 const notes=s.notes.map(n=>'<li>'+esc(n)+'</li>').join('');
 return '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Project Cost - '+esc(m.projectName)+'</title><style>'+
 'body{font:13px/1.5 Arial,sans-serif;color:#171717;margin:28px}h1{font-size:22px;margin:0}h2{font-size:15px;margin:24px 0 8px}.muted{color:#666;font-size:11px}.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:20px 0}.cards article{border:1px solid #ddd;border-radius:8px;padding:12px}.cards small{display:block;color:#666}.cards strong{display:block;font-size:15px;margin-top:5px}.meta{margin-top:8px}.cols{display:grid;grid-template-columns:1fr 1fr;gap:20px}table{width:100%;border-collapse:collapse;font-size:11px}th,td{padding:7px;border-bottom:1px solid #ddd;text-align:left}th{background:#f4f4f4}.num{text-align:right;white-space:nowrap}.notes{font-size:10px;color:#555}footer{margin-top:24px;color:#777;font-size:10px}@media print{body{margin:12mm}.no-print{display:none}}@media(max-width:650px){body{margin:12px}.cards{grid-template-columns:repeat(2,1fr)}.cols{grid-template-columns:1fr}}'+
 '</style></head><body><header><h1>Project Cost Report</h1><div class="meta"><b>'+esc(m.projectName)+'</b> · '+esc(m.projectId)+'<br>Klien: '+esc(m.client||'-')+'<br>Periode: '+esc(m.periodStart||'-')+' s/d '+esc(m.periodEnd||'-')+'</div><p class="muted">Dibuat: '+esc(m.generatedAt||'-')+' · '+report.rows.length+' entri biaya · '+report.anomalyCount+' anomali data di sumber</p></header>'+
 '<section class="cards">'+cardsHtml+'</section><div class="cols"><section><h2>Biaya per Kategori</h2><table><thead><tr><th>Kategori</th><th class="num">Total</th></tr></thead><tbody>'+categories+'</tbody></table></section><section><h2>Catatan Perhitungan</h2><ul class="notes">'+notes+'</ul></section></div>'+
 '<h2>Rincian Biaya Aktual</h2><table><thead><tr><th>Tanggal</th><th>Kategori</th><th>Deskripsi</th><th>Vendor</th><th class="num">Qty</th><th class="num">Harga</th><th class="num">Total</th><th>Status</th></tr></thead><tbody>'+rows+'</tbody></table>'+
 '<footer>Ringkasan laba dan margin bersifat indikatif berdasarkan nilai kontrak dan biaya aktual yang tercatat. Status pembayaran bukan catatan arus kas. Pajak dan biaya yang belum dicatat belum termasuk.</footer><button class="no-print" onclick="window.print()">Cetak / Simpan PDF</button></body></html>';
}
const API={buildReport,toCSV,toHTML,escapeHTML:esc};
root.CSKProjectCostReport=API;if(typeof module!=='undefined'&&module.exports)module.exports=API;
})(typeof window!=='undefined'?window:globalThis);
