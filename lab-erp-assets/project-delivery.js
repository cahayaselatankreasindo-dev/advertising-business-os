'use strict';
(function(root,factory){
  var api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.CSKProjectDeliveryEngine=api;
})(typeof globalThis!=='undefined'?globalThis:null,function(){
  var STAGES=Object.freeze([
    Object.freeze({key:'Brief',label:'Brief',description:'Konfirmasi tujuan, lokasi, ukuran, jumlah, tenggat dan lingkup instalasi.'}),
    Object.freeze({key:'Desain',label:'Desain & konsep',description:'Kembangkan konsep dan spesifikasi proyek.'}),
    Object.freeze({key:'Review',label:'Review klien',description:'Tinjau desain dan spesifikasi bersama klien.'}),
    Object.freeze({key:'Revisi',label:'Revisi',description:'Catat dan selesaikan revisi yang disepakati.'}),
    Object.freeze({key:'Material & HPP',label:'Material, HPP & rencana produksi',description:'Siapkan daftar material, HPP dan rencana produksi.'}),
    Object.freeze({key:'Produksi',label:'Produksi / fabrikasi',description:'Fabrikasi dan perakitan sesuai gambar atau spesifikasi yang disetujui.'}),
    Object.freeze({key:'QC',label:'Quality check',description:'Periksa dimensi, finishing, fungsi, stabilitas dan lingkup yang disepakati.'}),
    Object.freeze({key:'Delivery',label:'Delivery / instalasi',description:'Kemas, kirim atau instalasikan hasil proyek.'}),
    Object.freeze({key:'Serah Terima',label:'Serah terima',description:'Catat penerimaan klien, revisi akhir dan pembelajaran proyek.'})
  ]);
  var STAGE_KEYS=new Set(STAGES.map(function(stage){return stage.key;}));

  function parse(value){
    var values=Object.create(null),unknown=[];
    STAGES.forEach(function(stage){values[stage.key]=0;});
    String(value||'').split(';').forEach(function(part){
      if(!part)return;
      var splitAt=part.indexOf(':');
      if(splitAt<0){unknown.push(part);return;}
      var key=part.slice(0,splitAt).trim(),raw=part.slice(splitAt+1).trim();
      if(!key)return;
      if(STAGE_KEYS.has(key))values[key]=raw==='1'?1:0;
      else unknown.push(key+':'+raw);
    });
    return{values:values,unknown:unknown};
  }

  function serialize(state){
    state=state||{};
    var values=state.values||{};
    var known=STAGES.map(function(stage){return stage.key+':'+(values[stage.key]===1||values[stage.key]===true?'1':'0');});
    var unknown=(Array.isArray(state.unknown)?state.unknown:[]).filter(function(part){
      var splitAt=String(part).indexOf(':');
      var key=splitAt<0?'':String(part).slice(0,splitAt).trim();
      return !STAGE_KEYS.has(key);
    }).map(String);
    return known.concat(unknown).join(';');
  }

  function toggle(value,stageKey,checked){
    if(!STAGE_KEYS.has(String(stageKey||'')))throw new Error('UNKNOWN_PROJECT_DELIVERY_STAGE');
    var state=parse(value);
    state.values[stageKey]=checked?1:0;
    return serialize(state);
  }

  function summarize(value){
    var state=parse(value),completed=0;
    STAGES.forEach(function(stage){if(state.values[stage.key]===1)completed+=1;});
    var total=STAGES.length;
    return{completed:completed,total:total,remaining:total-completed,percent:total?Math.round(completed/total*100):0};
  }

  return Object.freeze({
    getStages:function(){return STAGES.map(function(stage){return{key:stage.key,label:stage.label,description:stage.description};});},
    parse:parse,
    serialize:serialize,
    toggle:toggle,
    summarize:summarize
  });
});
