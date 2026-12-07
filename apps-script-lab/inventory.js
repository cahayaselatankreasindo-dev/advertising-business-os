(function (root) {
  'use strict';
  var bridge = function () { return root.CSKInventoryBridge; };
  var engine = function () { return root.CSKInventoryEngine; };
  var el = function (id) { return document.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]); }); };
  var fmt = function (v) { return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(Number(v) || 0); };
  var dateNow = function () { return engine().localDate(); };
  var state = { busy: false, movement: 'receipt' };
  function snapshot() {
    var data = bridge().getData();
    data.materials = data.materials || []; data.projects = data.projects || [];
    data.costSheets = data.costSheets || []; data.salesOrders = data.salesOrders || [];
    data.purchaseOrders = data.purchaseOrders || []; data.inventoryTransactions = data.inventoryTransactions || [];
    data.inventoryReservations = data.inventoryReservations || [];
    return data;
  }
  function notify(message, error) {
    if (bridge() && bridge().toast) bridge().toast(message, !!error);
    else if (error) root.alert(message);
  }
  function movementOptions() {
    return Object.keys(engine().MOVEMENTS).map(function (key) {
      return '<option value="' + key + '">' + esc(engine().MOVEMENTS[key].label) + '</option>';
    }).join('');
  }
  function render() {
    var host = el('inventory-app');
    if (!host || !engine() || !bridge()) return;
    var data = snapshot(), materials = data.materials.filter(function (m) { return m.status === 'active' && m.unit; });
    var tx = data.inventoryTransactions, balances, commitment, rows;
    try { balances = engine().calculateBalances(data.materials, tx); }
    catch (e) { balances = {}; }
    commitment = engine().calculateOpenSalesOrderCommitments(data.salesOrders, data.costSheets, data.materials, tx, balances);
    rows = materials.map(function (m) {
      var committed = (commitment.requirements.find(function (r) { return String(r.materialId) === String(m.id); }) || {}).committed || 0;
      var stock = engine().getBalance(m.id, balances);
      return { material:m, stock:stock, committed:committed, available:stock-committed };
    }).sort(function (a,b) { return a.material.name.localeCompare(b.material.name); });
    var canEdit = bridge().isOwner();
    var reservations = data.inventoryReservations.filter(function (r) { return ['active','consumed'].indexOf(String(r.status)) >= 0; });
    var orders = data.salesOrders.filter(function (o) { return ['ready_production','in_production','quality_check','ready_delivery'].indexOf(String(o.status).toLowerCase()) >= 0; });
    host.innerHTML =
      '<div class="grid grid-cols-2 lg:grid-cols-4 gap-3">' +
        metric('Jenis material', materials.length) + metric('Saldo stok', rows.reduce(function(s,r){return s+r.stock;},0), 'akumulasi satuan') +
        metric('Komitmen produksi', commitment.activeOrderCount, 'Sales Order aktif') + metric('Perlu pembelian', engine().calculateReorderSuggestions(data.materials, balances, commitment.requirements).length, 'di bawah reorder point') +
      '</div>' +
      (commitment.errors.length ? '<div class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"><b>Perhatian komitmen HPP:</b><ul class="list-disc pl-5 mt-1">' + commitment.errors.slice(0,5).map(function(e){return '<li>'+esc(e)+'</li>';}).join('') + '</ul></div>' : '') +
      '<div class="grid xl:grid-cols-5 gap-4">' +
        '<div class="xl:col-span-3 bg-white border rounded-xl overflow-hidden"><div class="p-4 border-b flex justify-between"><b class="text-sm">Saldo & komitmen material</b><span class="text-xs text-slate-500">'+rows.length+' material</span></div>' +
        '<div class="overflow-x-auto"><table class="w-full text-xs"><thead class="bg-slate-50 text-slate-500"><tr><th class="p-3 text-left">Material</th><th class="p-3 text-right">Stok</th><th class="p-3 text-right">Dipesan</th><th class="p-3 text-right">Tersedia</th></tr></thead><tbody>' +
        (rows.length ? rows.map(function(r){return '<tr class="border-t"><td class="p-3"><b>'+esc(r.material.name)+'</b><div class="text-slate-400">'+esc(r.material.sku||'')+' · '+esc(r.material.unit)+'</div></td><td class="p-3 text-right">'+fmt(r.stock)+'</td><td class="p-3 text-right">'+fmt(r.committed)+'</td><td class="p-3 text-right font-semibold '+(r.available<0?'text-red-600':'text-emerald-700')+'">'+fmt(r.available)+'</td></tr>';}).join('') : '<tr><td colspan="4" class="p-5 text-center text-slate-400">Belum ada master material aktif dengan satuan stok.</td></tr>') +
        '</tbody></table></div></div>' +
        '<div class="bg-white border rounded-xl p-4 space-y-3"><div><b class="text-sm">Reservasi Sales Order</b><p class="text-xs text-slate-500 mt-1">Reservasi diproses oleh backend, bukan ditulis ke ledger dari browser.</p></div>' +
        '<select id="inv-reserve-order" class="w-full border rounded-lg p-2 text-sm"><option value="">Pilih Sales Order</option>'+orders.map(function(o){return '<option value="'+esc(o.id)+'">'+esc(o.orderNo||o.id)+' · '+esc(o.projectName||'')+'</option>';}).join('')+'</select>' +
        '<button id="inv-reserve" '+(!canEdit?'disabled':'')+' class="w-full bg-slate-900 text-white rounded-lg px-3 py-2 text-sm disabled:opacity-40">Reservasi kebutuhan HPP</button>' +
        '<div class="text-xs text-slate-500">'+reservations.length+' reservasi aktif/terpakai</div>' +
        '<div class="space-y-2 max-h-44 overflow-auto">'+reservations.map(function(r){var o=data.salesOrders.find(function(x){return String(x.id)===String(r.salesOrderId);})||{};var m=data.materials.find(function(x){return String(x.id)===String(r.materialId);})||{};return '<div class="border rounded-lg p-2 text-xs"><b>'+esc(o.orderNo||r.salesOrderId)+'</b><div>'+esc(m.name||r.materialId)+' · '+fmt(r.qty)+' '+esc(m.unit||'')+'</div><div class="text-slate-400">'+esc(r.status)+'</div></div>';}).join('')+'</div></div></div>' +
      '<div class="grid xl:grid-cols-5 gap-4">' +
        '<div class="xl:col-span-2 bg-white border rounded-xl p-4"><b class="text-sm">Catat pergerakan stok</b>' +
        (!canEdit ? '<p class="text-xs text-amber-700 mt-2">Akses pencatatan stok hanya tersedia untuk Owner.</p>' :
        '<form id="inventory-form" class="mt-3 space-y-2">' +
          '<select name="movement" id="inv-movement" class="w-full border rounded-lg p-2 text-sm">'+movementOptions()+'</select>' +
          '<select name="materialId" required class="w-full border rounded-lg p-2 text-sm"><option value="">Pilih material</option>'+materials.map(function(m){return '<option value="'+esc(m.id)+'">'+esc(m.name)+' · '+esc(m.unit)+'</option>';}).join('')+'</select>' +
          '<div class="grid grid-cols-2 gap-2"><input name="qty" type="number" min="0.001" step="0.001" required placeholder="Kuantitas" class="border rounded-lg p-2 text-sm"><input name="date" type="date" value="'+dateNow()+'" required class="border rounded-lg p-2 text-sm"></div>' +
          '<select name="projectId" id="inv-project" class="w-full border rounded-lg p-2 text-sm"><option value="">Pilih proyek (untuk keluar/retur)</option>'+data.projects.map(function(p){return '<option value="'+esc(p.id)+'">'+esc(p.title||p.name||p.id)+'</option>';}).join('')+'</select>' +
          '<select name="salesOrderId" id="inv-sales-order" class="w-full border rounded-lg p-2 text-sm"><option value="">Tanpa Sales Order</option>'+orders.map(function(o){return '<option value="'+esc(o.id)+'">'+esc(o.orderNo||o.id)+'</option>';}).join('')+'</select>' +
          '<select name="reservationId" id="inv-reservation" class="w-full border rounded-lg p-2 text-sm"><option value="">Pilih reservasi (jika terkait SO)</option>'+reservations.map(function(r){var m=data.materials.find(function(x){return String(x.id)===String(r.materialId);})||{};return '<option value="'+esc(r.id)+'" data-material="'+esc(r.materialId)+'">'+esc(r.salesOrderId)+' · '+esc(m.name||'')+' · '+fmt(r.qty)+' '+esc(m.unit||'')+'</option>';}).join('')+'</select>' +
          '<input name="purchaseOrderId" list="inv-po-list" placeholder="ID Purchase Order (opsional)" class="w-full border rounded-lg p-2 text-sm"><datalist id="inv-po-list">'+data.purchaseOrders.map(function(p){return '<option value="'+esc(p.id)+'">'+esc(p.poNo||p.id)+'</option>';}).join('')+'</datalist>' +
          '<input name="supplier" placeholder="Supplier (untuk penerimaan)" class="w-full border rounded-lg p-2 text-sm">' +
          '<input name="reference" placeholder="Referensi / nomor dokumen" class="w-full border rounded-lg p-2 text-sm">' +
          '<textarea name="notes" rows="2" placeholder="Catatan / alasan penyesuaian" class="w-full border rounded-lg p-2 text-sm"></textarea>' +
          '<button id="inv-submit" class="w-full bg-teal-600 text-white rounded-lg px-3 py-2 text-sm font-semibold">Simpan transaksi stok</button></form>') +
        '</div>' +
        '<div class="xl:col-span-3 bg-white border rounded-xl overflow-hidden"><div class="p-4 border-b flex justify-between"><b class="text-sm">Ledger transaksi stok</b><span class="text-xs text-slate-500">'+tx.length+' transaksi</span></div><div class="overflow-x-auto max-h-[520px]"><table class="w-full text-xs"><thead class="bg-slate-50 text-slate-500 sticky top-0"><tr><th class="p-3 text-left">Tanggal / No.</th><th class="p-3 text-left">Material</th><th class="p-3 text-left">Aktivitas</th><th class="p-3 text-right">Qty</th></tr></thead><tbody>' +
        (engine().sortTransactions(tx).slice().reverse().map(function(t){return '<tr class="border-t"><td class="p-3">'+esc(t.date)+'<div class="text-slate-400">'+esc(t.transactionNo||t.id)+'</div></td><td class="p-3">'+esc(t.materialName||t.materialId)+'</td><td class="p-3">'+esc(engine().movementLabel(t.movement))+'<div class="text-slate-400">'+esc(t.projectName||t.supplier||'')+'</div></td><td class="p-3 text-right font-semibold">'+fmt(t.qty)+' '+esc(t.unit)+'</td></tr>';}).join('') || '<tr><td colspan="4" class="p-5 text-center text-slate-400">Belum ada transaksi stok.</td></tr>') +
        '</tbody></table></div></div></div>';
    var form = el('inventory-form');
    if (form) form.addEventListener('submit', submitTransaction);
    var reserve = el('inv-reserve');
    if (reserve) reserve.addEventListener('click', reserveOrder);
    var movement = el('inv-movement');
    if (movement) movement.addEventListener('change', function(){toggleFields();});
    var so = el('inv-sales-order');
    if (so) so.addEventListener('change', function(){filterReservations();});
    toggleFields();
  }
  function metric(label,value,note){return '<div class="bg-white border rounded-xl p-3"><div class="text-[10px] uppercase tracking-wide text-slate-500">'+esc(label)+'</div><div class="text-xl font-bold text-slate-900 mt-1">'+fmt(value)+'</div><div class="text-[10px] text-slate-400">'+esc(note||'')+'</div></div>';}
  function toggleFields(){
    var m=el('inv-movement'), p=el('inv-project'), so=el('inv-sales-order'), r=el('inv-reservation'), po=document.querySelector('[name="purchaseOrderId"]'), supplier=document.querySelector('[name="supplier"]');
    if(!m)return;
    var projectNeeded=['issue','return'].indexOf(m.value)>=0;
    p.required=projectNeeded;
    if(po)po.required=m.value==='receipt';
    if(supplier)supplier.required=m.value==='receipt'&&!po.value;
    if(so)so.disabled=!projectNeeded;
    if(r)r.disabled=!projectNeeded||!so.value;
  }
  function filterReservations(){
    var so=el('inv-sales-order'), r=el('inv-reservation');
    if(!so||!r)return;
    Array.prototype.forEach.call(r.options,function(o){if(!o.value)return;var order=o.textContent.split(' · ')[0];o.hidden=!!so.value&&order!==so.value;});
    toggleFields();
  }
  async function reserveOrder(){
    if(state.busy)return;
    var id=el('inv-reserve-order').value;
    if(!id)return notify('Pilih Sales Order terlebih dahulu.',true);
    if(!bridge().isOwner())return notify('Hanya Owner yang dapat membuat reservasi.',true);
    state.busy=true;el('inv-reserve').disabled=true;
    try{await bridge().reserveSalesOrderStock(id);notify('Reservasi stok berhasil diproses oleh backend.');render();}
    catch(e){notify('Reservasi gagal: '+e.message,true);}
    finally{state.busy=false;if(el('inv-reserve'))el('inv-reserve').disabled=false;}
  }
  async function submitTransaction(event){
    event.preventDefault();
    if(state.busy)return;
    if(!bridge().isOwner())return notify('Hanya Owner yang dapat mencatat transaksi stok.',true);
    var form=event.currentTarget, values=Object.fromEntries(new FormData(form).entries()), data=snapshot(), before=data.inventoryTransactions.slice();
    try{
      var result=engine().validateTransaction(values,data);
      data.inventoryTransactions.push(result.transaction);
    }catch(e){return notify(e.message,true);}
    state.busy=true;var button=el('inv-submit');button.disabled=true;button.textContent='Menyimpan & memverifikasi…';
    try{
      await bridge().save();
      notify('Transaksi stok tersimpan dan terverifikasi.');
      render();
    }catch(e){
      data.inventoryTransactions=before;
      try{bridge().getData().inventoryTransactions.splice(0,bridge().getData().inventoryTransactions.length,...before);}catch(_){}
      notify('Penyimpanan gagal. Perubahan lokal dibatalkan: '+e.message,true);
      render();
    }finally{state.busy=false;}
  }
  root.renderInventory = render;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',render); else render();
})(window);
