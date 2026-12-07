/* CSK ERP LAB — Inventory & Stock UI.
 * Uses the append-only Inventory_Transactions ledger and server-owned reservations.
 * No reservation rows are written from the browser.
 */
(function(root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) {
    root.CSKInventoryUI = api;
    root.renderInventory = function() { return api.render(root); };
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null), function() {
  'use strict';

  var MOVEMENTS = [
    ['opening', 'Saldo awal'],
    ['receipt', 'Penerimaan'],
    ['issue', 'Pengeluaran ke proyek'],
    ['return', 'Retur dari proyek'],
    ['adjustment_in', 'Penyesuaian masuk'],
    ['adjustment_out', 'Penyesuaian keluar']
  ];
  var TERMINAL = { cancelled: true, delivered: true, closed: true };
  var ACTIVE_SO = { ready_production: true, in_production: true, quality_check: true, ready_delivery: true };
  var pendingTransaction = null;

  function arr(value) { return Array.isArray(value) ? value : []; }
  function text(value) { return String(value === undefined || value === null ? '' : value).trim(); }
  function num(value) {
    var result = Number(value);
    return Number.isFinite(result) ? result : 0;
  }
  function money(value) {
    return 'Rp ' + Math.round(num(value)).toLocaleString('id-ID');
  }
  function qty(value) {
    return num(value).toLocaleString('id-ID', { maximumFractionDigits: 4 });
  }
  function escapeHtml(value) {
    return text(value).replace(/[&<>"']/g, function(character) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character];
    });
  }
  function dateToday() {
    var date = new Date();
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  }
  function activeReservations(data) {
    var orders = Object.create(null);
    arr(data.salesOrders).forEach(function(order) { orders[text(order.id)] = order; });
    return arr(data.inventoryReservations).filter(function(row) {
      var order = orders[text(row.salesOrderId)];
      return ['active', 'consumed'].indexOf(text(row.status).toLowerCase()) >= 0 &&
        !TERMINAL[text(order && order.status).toLowerCase()];
    });
  }
  function reservationRemaining(row, transactions) {
    var netIssued = arr(transactions).filter(function(transaction) {
      return text(transaction.reservationId) === text(row.id);
    }).reduce(function(sum, transaction) {
      if (transaction.movement === 'issue') return sum + Math.max(0, num(transaction.qty));
      if (transaction.movement === 'return') return sum - Math.max(0, num(transaction.qty));
      return sum;
    }, 0);
    return Math.max(0, num(row.qty) - Math.max(0, netIssued));
  }
  function calculateStockView(data, engine) {
    data = data || {};
    if (!engine || typeof engine.calculateBalances !== 'function') throw new Error('Mesin inventory belum dimuat.');
    var materials = arr(data.materials);
    var transactions = arr(data.inventoryTransactions);
    var balances = engine.calculateBalances(materials, transactions);
    var reservedByMaterial = Object.create(null);
    var reservationRows = activeReservations(data);
    reservationRows.forEach(function(row) {
      var remaining = reservationRemaining(row, transactions);
      var id = text(row.materialId);
      reservedByMaterial[id] = num(reservedByMaterial[id]) + remaining;
    });
    var rows = materials.map(function(material) {
      var id = text(material.id);
      var onHand = num(balances[id]);
      var reserved = num(reservedByMaterial[id]);
      var available = onHand - reserved;
      var reorderPoint = Math.max(0, num(material.reorderPoint));
      return {
        materialId: id,
        sku: text(material.sku),
        name: text(material.name) || id,
        category: text(material.category),
        unit: text(material.unit),
        status: text(material.status || 'active'),
        onHand: onHand,
        reserved: reserved,
        available: available,
        reorderPoint: reorderPoint,
        shortage: reorderPoint > 0 ? Math.max(0, reorderPoint - available) : 0,
        needsReorder: reorderPoint > 0 && available < reorderPoint
      };
    }).sort(function(a, b) { return a.name.localeCompare(b.name); });
    var orders = arr(data.salesOrders);
    var activeOrders = orders.filter(function(order) { return !!ACTIVE_SO[text(order.status).toLowerCase()]; });
    var openPOs = arr(data.purchaseOrders).filter(function(po) {
      return ['draft', 'ordered'].indexOf(text(po.status).toLowerCase()) >= 0;
    });
    return {
      rows: rows,
      balances: balances,
      reservationRows: reservationRows,
      activeOrderCount: activeOrders.length,
      lowStockCount: rows.filter(function(row) { return row.needsReorder; }).length,
      openPOCount: openPOs.length,
      activeReservationCount: reservationRows.filter(function(row) { return text(row.status) === 'active'; }).length,
      transactions: transactions.slice().sort(function(a, b) {
        return text(b.date).localeCompare(text(a.date)) || text(b.createdAt).localeCompare(text(a.createdAt));
      })
    };
  }
  function openPOItems(po, materialId) {
    return arr(po && po.items).filter(function(item) { return text(item.materialId) === text(materialId); });
  }
  function poRemainingQty(po, materialId, transactions) {
    var ordered = openPOItems(po, materialId).reduce(function(sum, item) {
      return sum + Math.max(0, num(item.qty)) * (item.purchaseUnit ? Math.max(0, num(item.conversionFactor)) : 1);
    }, 0);
    var received = arr(transactions).filter(function(row) {
      return text(row.purchaseOrderId) === text(po && po.id) &&
        text(row.materialId) === text(materialId) && row.movement === 'receipt';
    }).reduce(function(sum, row) { return sum + Math.max(0, num(row.qty)); }, 0);
    return Math.max(0, ordered - received);
  }
  function buildTransaction(input, data, engine, actor) {
    input = input || {};
    data = data || {};
    if (!engine || typeof engine.validateTransaction !== 'function') throw new Error('Mesin validasi inventory belum tersedia.');
    var validated = engine.validateTransaction({
      materialId: text(input.materialId),
      movement: text(input.movement),
      qty: input.qty,
      unit: text(input.unit),
      date: text(input.date),
      projectId: text(input.projectId),
      salesOrderId: text(input.salesOrderId),
      reservationId: text(input.reservationId),
      purchaseOrderId: text(input.purchaseOrderId),
      supplier: text(input.supplier),
      reference: text(input.reference),
      notes: text(input.notes),
      createdBy: text(actor) || 'Owner'
    }, {
      materials: arr(data.materials),
      projects: arr(data.projects),
      transactions: arr(data.inventoryTransactions),
      salesOrders: arr(data.salesOrders),
      inventoryReservations: arr(data.inventoryReservations),
      purchaseOrders: arr(data.purchaseOrders)
    });
    var transaction = validated && validated.transaction;
    if (!transaction || !/^QA-LAB-ITX-[A-Za-z0-9_-]{8,100}$/.test(text(transaction.id))) {
      throw new Error('ID transaksi inventory tidak sesuai kontrak QA-LAB.');
    }
    return transaction;
  }
  function notify(bridge, root, message, isError) {
    if (bridge && typeof bridge.toast === 'function') bridge.toast(message, !!isError);
    else if (root && root.alert) root.alert(message);
  }
  function movementLabel(engine, value) {
    return engine && typeof engine.movementLabel === 'function'
      ? engine.movementLabel(value)
      : ((MOVEMENTS.find(function(item) { return item[0] === value; }) || [value, value])[1]);
  }
  function render(root) {
    root = root || (typeof window !== 'undefined' ? window : null);
    if (!root || !root.document) return false;
    var document = root.document;
    var box = document.getElementById('inventory-app');
    var bridge = root.CSKInventoryBridge;
    var engine = root.CSKInventoryEngine;
    if (!box) return false;
    if (!bridge || typeof bridge.getData !== 'function' || !engine) {
      box.innerHTML = '<div class="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Koneksi Inventory LAB belum siap. Muat ulang halaman.</div>';
      return false;
    }
    var data;
    var view;
    try {
      data = bridge.getData();
      view = calculateStockView(data, engine);
    } catch (error) {
      box.innerHTML = '<div class="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Ledger stok tidak dapat dihitung: ' + escapeHtml(error.message || error) + '</div>';
      return false;
    }
    var isOwner = typeof bridge.isOwner === 'function' && bridge.isOwner();
    var materials = arr(data.materials);
    var projects = arr(data.projects);
    var salesOrders = arr(data.salesOrders);
    var purchaseOrders = arr(data.purchaseOrders);
    var activeSO = salesOrders.filter(function(order) { return !!ACTIVE_SO[text(order.status).toLowerCase()]; });
    var lockableSO = salesOrders.filter(function(order) {
      return text(order.status).toLowerCase() === 'ready_production' &&
        !view.reservationRows.some(function(row) { return text(row.salesOrderId) === text(order.id); });
    });
    var materialRows = view.rows.map(function(row) {
      var status = row.status === 'active' ? (row.needsReorder ? 'Perlu pembelian' : 'Terkendali') : 'Nonaktif';
      var tone = row.status !== 'active' ? 'text-slate-500' : row.needsReorder ? 'text-amber-700' : 'text-emerald-700';
      return '<tr class="border-t border-slate-100">' +
        '<td class="py-3 pr-3"><b class="block text-xs text-slate-800">' + escapeHtml(row.name) + '</b><span class="text-[10px] text-slate-400">' + escapeHtml(row.sku || row.materialId) + (row.category ? ' · ' + escapeHtml(row.category) : '') + '</span></td>' +
        '<td class="py-3 text-right text-xs">' + qty(row.onHand) + ' ' + escapeHtml(row.unit) + '</td>' +
        '<td class="py-3 text-right text-xs text-amber-700">' + qty(row.reserved) + '</td>' +
        '<td class="py-3 text-right text-xs font-semibold">' + qty(row.available) + ' ' + escapeHtml(row.unit) + '</td>' +
        '<td class="py-3 pl-3 text-right text-[10px] font-semibold ' + tone + '">' + status + '</td></tr>';
    }).join('');
    var reservationGroups = view.reservationRows.reduce(function(groups, row) {
      var id = text(row.salesOrderId);
      if (!groups[id]) groups[id] = { order: salesOrders.find(function(order) { return text(order.id) === id; }), rows: [] };
      groups[id].rows.push(row);
      return groups;
    }, Object.create(null));
    var reservationHtml = Object.keys(reservationGroups).map(function(id) {
      var group = reservationGroups[id], order = group.order || {};
      var lines = group.rows.map(function(row) {
        var remaining = reservationRemaining(row, data.inventoryTransactions);
        return '<div class="flex justify-between gap-3 text-[11px] border-t border-slate-100 py-2"><span>' + escapeHtml(row.materialName || row.materialId) + ' · ' + qty(remaining) + ' ' + escapeHtml(row.unit) + '</span><span class="text-slate-500">' + escapeHtml(row.status) + '</span></div>';
      }).join('');
      var canRelease = isOwner && group.rows.some(function(row) { return text(row.status) === 'active'; });
      return '<article class="rounded-xl border border-slate-200 p-3"><div class="flex flex-wrap items-center justify-between gap-2"><div><b class="text-xs">' + escapeHtml(order.orderNo || id) + '</b><div class="text-[10px] text-slate-500">' + escapeHtml(order.projectName || order.projectId || '-') + ' · ' + escapeHtml(order.status || 'SO tidak ditemukan') + '</div></div>' +
        (canRelease ? '<button type="button" data-inventory-action="release" data-id="' + escapeHtml(id) + '" class="rounded-lg border border-amber-300 px-3 py-2 text-[10px] font-bold text-amber-800">Lepas stok</button>' : '') + '</div>' + lines + '</article>';
    }).join('');
    if (!reservationHtml) reservationHtml = '<p class="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">Belum ada reservasi stok Sales Order.</p>';
    var lockableHtml = lockableSO.map(function(order) {
      return '<article class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3"><div><b class="text-xs">' + escapeHtml(order.orderNo || order.id) + '</b><div class="text-[10px] text-slate-500">' + escapeHtml(order.projectName || order.projectId) + ' · ' + escapeHtml(order.client || '-') + '</div></div><button type="button" data-inventory-action="reserve" data-id="' + escapeHtml(order.id) + '" class="rounded-lg bg-cyan-700 px-3 py-2 text-[10px] font-bold text-white">Kunci stok</button></article>';
    }).join('');
    if (!lockableHtml) lockableHtml = '<p class="text-xs text-slate-500">Tidak ada Sales Order berstatus Siap Produksi yang menunggu penguncian stok.</p>';
    var movementOptions = MOVEMENTS.map(function(item) { return '<option value="' + item[0] + '">' + item[1] + '</option>'; }).join('');
    var materialOptions = materials.filter(function(row) { return text(row.status || 'active') === 'active'; }).map(function(row) {
      return '<option value="' + escapeHtml(row.id) + '">' + escapeHtml(row.name || row.id) + ' · ' + escapeHtml(row.unit || '-') + '</option>';
    }).join('');
    var projectOptions = projects.map(function(row) {
      return '<option value="' + escapeHtml(row.id) + '">' + escapeHtml(row.title || row.name || row.id) + '</option>';
    }).join('');
    var soOptions = activeSO.map(function(row) {
      return '<option value="' + escapeHtml(row.id) + '">' + escapeHtml(row.orderNo || row.id) + ' · ' + escapeHtml(row.projectName || row.projectId) + '</option>';
    }).join('');
    var txRows = view.transactions.slice(0, 30).map(function(row) {
      var isIn = ['opening', 'receipt', 'return', 'adjustment_in'].indexOf(text(row.movement)) >= 0;
      var material = materials.find(function(item) { return text(item.id) === text(row.materialId); }) || {};
      return '<tr class="border-t border-slate-100"><td class="py-2 pr-2 text-[10px] text-slate-500">' + escapeHtml(row.date || '-') + '<span class="block text-[9px]">' + escapeHtml(row.transactionNo || row.id) + '</span></td>' +
        '<td class="py-2 pr-2 text-xs"><b>' + escapeHtml(material.name || row.materialName || row.materialId) + '</b><span class="block text-[10px] text-slate-400">' + escapeHtml(movementLabel(engine, row.movement)) + '</span></td>' +
        '<td class="py-2 text-right text-xs font-semibold ' + (isIn ? 'text-emerald-700' : 'text-red-700') + '">' + (isIn ? '+' : '−') + qty(row.qty) + ' ' + escapeHtml(row.unit) + '</td></tr>';
    }).join('');
    var ownerForm = isOwner
      ? '<form id="inventory-transaction-form" class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">' +
        '<label class="text-[11px] font-semibold text-slate-600">Jenis transaksi<select name="movement" id="inventory-movement" class="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs">' + movementOptions + '</select></label>' +
        '<label class="text-[11px] font-semibold text-slate-600">Material<select required name="materialId" id="inventory-material" class="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"><option value="">Pilih material aktif</option>' + materialOptions + '</select></label>' +
        '<label class="text-[11px] font-semibold text-slate-600">Kuantitas<input required name="qty" type="number" min="0.0001" step="0.0001" class="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs" placeholder="0"></label>' +
        '<label class="text-[11px] font-semibold text-slate-600">Tanggal<input required name="date" type="date" value="' + dateToday() + '" class="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"></label>' +
        '<label data-inventory-field="project" class="hidden text-[11px] font-semibold text-slate-600">Proyek<select name="projectId" id="inventory-project" class="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"><option value="">Pilih proyek</option>' + projectOptions + '</select></label>' +
        '<label data-inventory-field="sales-order" class="hidden text-[11px] font-semibold text-slate-600">Sales Order (opsional)<select name="salesOrderId" id="inventory-sales-order" class="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"><option value="">Transaksi proyek tanpa Sales Order</option>' + soOptions + '</select></label>' +
        '<label data-inventory-field="reservation" class="hidden text-[11px] font-semibold text-slate-600">Reservasi stok<select name="reservationId" id="inventory-reservation" class="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"><option value="">Pilih reservasi</option></select></label>' +
        '<label data-inventory-field="purchase-order" class="hidden text-[11px] font-semibold text-slate-600">Purchase Order (opsional)<select name="purchaseOrderId" id="inventory-purchase-order" class="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"><option value="">Penerimaan umum / tanpa PO</option></select></label>' +
        '<label data-inventory-field="supplier" class="hidden text-[11px] font-semibold text-slate-600">Supplier<input name="supplier" id="inventory-supplier" maxlength="160" class="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs" placeholder="Nama supplier"></label>' +
        '<label data-inventory-field="reference" class="text-[11px] font-semibold text-slate-600">Referensi<input name="reference" maxlength="120" class="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs" placeholder="Nomor bukti / referensi"></label>' +
        '<label data-inventory-field="notes" class="text-[11px] font-semibold text-slate-600 sm:col-span-2">Catatan / alasan<input name="notes" maxlength="500" class="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs" placeholder="Wajib untuk penyesuaian stok"></label>' +
        '<div class="sm:col-span-2 xl:col-span-4 flex flex-wrap items-center gap-2"><button type="submit" class="rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-bold text-white">Simpan transaksi stok</button><span class="text-[10px] text-slate-500">Setiap pergerakan disimpan sebagai ledger baru; transaksi lama tidak diedit atau dihapus.</span></div></form>'
      : '<p class="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">Mode lihat saja. Pencatatan stok dan reservasi hanya dapat dilakukan oleh Owner.</p>';
    box.innerHTML =
      '<div class="grid grid-cols-2 xl:grid-cols-4 gap-3">' +
        '<div class="rounded-xl border bg-white p-3"><div class="text-[10px] font-semibold uppercase text-slate-500">Master material aktif</div><b class="mt-1 block text-xl">' + materials.filter(function(row) { return text(row.status || 'active') === 'active'; }).length + '</b></div>' +
        '<div class="rounded-xl border bg-white p-3"><div class="text-[10px] font-semibold uppercase text-slate-500">Material di bawah reorder point</div><b class="mt-1 block text-xl ' + (view.lowStockCount ? 'text-amber-700' : 'text-emerald-700') + '">' + view.lowStockCount + '</b></div>' +
        '<div class="rounded-xl border bg-white p-3"><div class="text-[10px] font-semibold uppercase text-slate-500">Draft / PO berjalan</div><b class="mt-1 block text-xl">' + view.openPOCount + '</b></div>' +
        '<div class="rounded-xl border bg-white p-3"><div class="text-[10px] font-semibold uppercase text-slate-500">Baris reservasi aktif</div><b class="mt-1 block text-xl">' + view.activeReservationCount + '</b></div>' +
      '</div>' +
      '<section class="rounded-xl border border-slate-200 bg-white p-4"><div class="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h2 class="text-sm font-bold text-slate-800">Saldo material</h2><p class="text-[10px] text-slate-500">Stok fisik dihitung dari ledger. Stok tersedia dikurangi sisa reservasi Sales Order.</p></div><span class="text-[10px] text-slate-400">' + view.rows.length + ' material</span></div>' +
      '<div class="overflow-x-auto"><table class="w-full min-w-[650px] text-left"><thead><tr class="text-[10px] text-slate-500"><th class="pb-2">Material</th><th class="pb-2 text-right">Stok fisik</th><th class="pb-2 text-right">Direservasi</th><th class="pb-2 text-right">Tersedia</th><th class="pb-2 pl-3 text-right">Status</th></tr></thead><tbody>' + (materialRows || '<tr><td colspan="5" class="py-5 text-center text-xs text-slate-400">Master material belum tersedia.</td></tr>') + '</tbody></table></div></section>' +
      '<section class="rounded-xl border border-slate-200 bg-white p-4 space-y-3"><div><h2 class="text-sm font-bold text-slate-800">Penguncian stok untuk produksi</h2><p class="text-[10px] text-slate-500 mt-1">Reservasi dihitung dan dicatat oleh backend. Semua material dalam satu Sales Order dikunci secara atomik.</p></div>' +
      '<div class="grid grid-cols-1 xl:grid-cols-2 gap-3">' + (isOwner ? lockableHtml : '<p class="text-xs text-slate-500">Aksi reservasi hanya tersedia untuk Owner.</p>') + '</div>' +
      '<div class="grid grid-cols-1 xl:grid-cols-2 gap-3">' + reservationHtml + '</div></section>' +
      '<section class="rounded-xl border border-slate-200 bg-white p-4 space-y-3"><div><h2 class="text-sm font-bold text-slate-800">Catat pergerakan stok</h2><p class="text-[10px] text-slate-500 mt-1">Penerimaan PO, pengeluaran produksi, retur, saldo awal dan penyesuaian menggunakan satuan stok pada Master Material.</p></div>' + ownerForm + '</section>' +
      '<section class="rounded-xl border border-slate-200 bg-white p-4"><div class="mb-3 flex items-center justify-between gap-2"><div><h2 class="text-sm font-bold text-slate-800">Ledger transaksi terbaru</h2><p class="text-[10px] text-slate-500">Menampilkan 30 transaksi terakhir; audit trail bersifat append-only.</p></div><span class="text-[10px] text-slate-400">' + view.transactions.length + ' baris</span></div>' +
      '<div class="overflow-x-auto"><table class="w-full min-w-[500px] text-left"><thead><tr class="text-[10px] text-slate-500"><th class="pb-2">Tanggal / nomor</th><th class="pb-2">Material / pergerakan</th><th class="pb-2 text-right">Jumlah</th></tr></thead><tbody>' + (txRows || '<tr><td colspan="3" class="py-5 text-center text-xs text-slate-400">Belum ada transaksi stok.</td></tr>') + '</tbody></table></div></section>';

    if (pendingTransaction) {
      var pendingNotice = document.createElement('div');
      pendingNotice.setAttribute('data-inventory-pending-notice', 'true');
      pendingNotice.className = 'rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900';
      pendingNotice.innerHTML = '<b>Transaksi belum terverifikasi.</b> ID ' + escapeHtml(pendingTransaction.id) + ' dipertahankan agar percobaan ulang tidak membuat transaksi baru. Periksa status cloud sebelum memasukkan transaksi lain. <button type="button" data-inventory-action="retry" data-id="' + escapeHtml(pendingTransaction.id) + '" class="ml-2 underline font-bold">Ulangi verifikasi</button>';
      box.insertBefore(pendingNotice, box.firstChild);
    }
    bindEvents(root, box, bridge, engine);
    var form = box.querySelector('#inventory-transaction-form');
    if (form) refreshConditionalFields(form, data, engine);
    return true;
  }
  function refreshConditionalFields(form, data, engine) {
    var movement = text(form.querySelector('[name="movement"]').value);
    var materialId = text(form.querySelector('[name="materialId"]').value);
    var salesOrderId = text(form.querySelector('[name="salesOrderId"]').value);
    var projectGroup = form.querySelector('[data-inventory-field="project"]');
    var soGroup = form.querySelector('[data-inventory-field="sales-order"]');
    var reservationGroup = form.querySelector('[data-inventory-field="reservation"]');
    var poGroup = form.querySelector('[data-inventory-field="purchase-order"]');
    var supplierGroup = form.querySelector('[data-inventory-field="supplier"]');
    var needsProject = movement === 'issue' || movement === 'return';
    [projectGroup, soGroup].forEach(function(node) { if (node) node.classList.toggle('hidden', !needsProject); });
    if (reservationGroup) reservationGroup.classList.toggle('hidden', !needsProject || !salesOrderId);
    if (poGroup) poGroup.classList.toggle('hidden', movement !== 'receipt');
    if (supplierGroup) supplierGroup.classList.toggle('hidden', movement !== 'receipt');
    var orderSelect = form.querySelector('[name="salesOrderId"]');
    var projectSelect = form.querySelector('[name="projectId"]');
    var reservationSelect = form.querySelector('[name="reservationId"]');
    var selectedOrder = arr(data.salesOrders).find(function(row) { return text(row.id) === salesOrderId; });
    if (selectedOrder && projectSelect) projectSelect.value = text(selectedOrder.projectId);
    if (reservationSelect) {
      var rows = activeReservations(data).filter(function(row) {
        return text(row.salesOrderId) === salesOrderId && text(row.materialId) === materialId &&
          (text(row.status) === 'active' || (movement === 'return' && text(row.status) === 'consumed'));
      });
      reservationSelect.innerHTML = '<option value="">Pilih reservasi stok</option>' + rows.map(function(row) {
        return '<option value="' + escapeHtml(row.id) + '">' + escapeHtml(row.reservationNo || row.id) + ' · sisa ' + qty(reservationRemaining(row, data.inventoryTransactions)) + ' ' + escapeHtml(row.unit) + '</option>';
      }).join('');
    }
    var poSelect = form.querySelector('[name="purchaseOrderId"]');
    if (poSelect) {
      var options = arr(data.purchaseOrders).filter(function(po) {
        return ['ordered', 'received'].indexOf(text(po.status).toLowerCase()) >= 0 &&
          openPOItems(po, materialId).length > 0 &&
          poRemainingQty(po, materialId, data.inventoryTransactions) > 0.000001;
      });
      poSelect.innerHTML = '<option value="">Penerimaan umum / tanpa PO</option>' + options.map(function(po) {
        return '<option value="' + escapeHtml(po.id) + '">' + escapeHtml(po.orderNo || po.id) + ' · sisa ' + qty(poRemainingQty(po, materialId, data.inventoryTransactions)) + '</option>';
      }).join('');
    }
    if (orderSelect && !needsProject) orderSelect.value = '';
    if (projectSelect && !needsProject) projectSelect.value = '';
  }
  function bindEvents(root, box, bridge, engine) {
    if (box.dataset.inventoryBound === 'true') return;
    box.dataset.inventoryBound = 'true';
    box.addEventListener('change', function(event) {
      if (!event.target || !event.target.closest('#inventory-transaction-form')) return;
      var form = box.querySelector('#inventory-transaction-form');
      if (!form) return;
      var data = bridge.getData();
      if (event.target.name === 'salesOrderId' || event.target.name === 'materialId' || event.target.name === 'movement') {
        refreshConditionalFields(form, data, engine);
      }
    });
    box.addEventListener('submit', async function(event) {
      var form = event.target;
      if (!form || form.id !== 'inventory-transaction-form') return;
      event.preventDefault();
      if (pendingTransaction || box.dataset.inventoryPending === 'true') {
        notify(bridge, root, 'Masih ada transaksi yang menunggu verifikasi. Ulangi sinkronisasi sebelum membuat transaksi baru.', true);
        return;
      }
      if (typeof bridge.isOwner !== 'function' || !bridge.isOwner()) return notify(bridge, root, 'Pencatatan stok hanya dapat dilakukan Owner.', true);
      var values = {};
      Array.prototype.forEach.call(form.elements, function(element) { if (element.name) values[element.name] = element.value; });
      var data = bridge.getData();
      var material = arr(data.materials).find(function(row) { return text(row.id) === text(values.materialId); });
      if (!material) return notify(bridge, root, 'Pilih material aktif.', true);
      values.unit = text(material.unit);
      var identity = typeof bridge.getIdentity === 'function' ? bridge.getIdentity() : null;
      var transaction;
      try {
        transaction = buildTransaction(values, data, engine, identity && identity.email || 'Owner');
      } catch (error) {
        return notify(bridge, root, error.message || String(error), true);
      }
      data.inventoryTransactions = arr(data.inventoryTransactions);
      data.inventoryTransactions.push(transaction);
      pendingTransaction = transaction;
      box.dataset.inventoryPending = 'true';
      var submit = form.querySelector('button[type="submit"]');
      if (submit) submit.disabled = true;
      notify(bridge, root, 'Memverifikasi transaksi stok ke Google Sheets…');
      try {
        await bridge.save();
        box.dataset.inventoryPending = 'false';
        pendingTransaction = null;
        notify(bridge, root, 'Transaksi ' + transaction.transactionNo + ' berhasil disimpan dan diverifikasi.');
        render(root);
      } catch (error) {
        box.dataset.inventoryPending = 'false';
        var updated = bridge.getData();
        var stillLocal = arr(updated.inventoryTransactions).some(function(row) { return text(row.id) === text(transaction.id); });
        var pending = '<div class="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"><b>Transaksi belum terverifikasi.</b> ID ' +
          escapeHtml(transaction.id) + ' dipertahankan agar percobaan ulang tidak membuat transaksi baru. Periksa status cloud sebelum memasukkan transaksi lain. ' +
          '<button type="button" data-inventory-action="retry" data-id="' + escapeHtml(transaction.id) + '" class="ml-2 underline font-bold">Ulangi verifikasi</button></div>';
        var old = box.querySelector('[data-inventory-pending-notice]');
        if (old) old.remove();
        var notice = root.document.createElement('div');
        notice.setAttribute('data-inventory-pending-notice', 'true');
        notice.innerHTML = pending;
        box.insertBefore(notice, box.firstChild);
        if (submit) submit.disabled = false;
        box.dataset.inventoryPending = 'true';
        notify(bridge, root, 'Sinkronisasi belum terverifikasi: ' + String(error && error.message || error) +
          (stillLocal ? '. Transaksi lokal dipertahankan untuk verifikasi ulang.' : ''), true);
      }
    });
    box.addEventListener('click', async function(event) {
      var button = event.target && event.target.closest('[data-inventory-action]');
      if (!button) return;
      var action = text(button.getAttribute('data-inventory-action'));
      var id = text(button.getAttribute('data-id'));
      if (action === 'retry') {
        if (!bridge || typeof bridge.save !== 'function') return;
        button.disabled = true;
        try {
          await bridge.save();
          box.dataset.inventoryPending = 'false';
          pendingTransaction = null;
          notify(bridge, root, 'Transaksi berhasil diverifikasi.');
          render(root);
        } catch (error) {
          button.disabled = false;
          notify(bridge, root, 'Verifikasi ulang gagal: ' + String(error && error.message || error), true);
        }
        return;
      }
      if (!isOwnerBridge(bridge)) return notify(bridge, root, 'Reservasi stok hanya dapat dikelola Owner.', true);
      if (action === 'reserve') {
        if (typeof bridge.reserveSalesOrderStock !== 'function') return notify(bridge, root, 'Layanan reservasi stok belum tersedia.', true);
        button.disabled = true;
        try {
          var result = await bridge.reserveSalesOrderStock(id);
          notify(bridge, root, 'Reservasi stok berhasil diproses: ' + (result && result.status || 'verified') + '.');
          render(root);
        } catch (error) {
          button.disabled = false;
          var details = error && error.details && Array.isArray(error.details)
            ? ' ' + error.details.map(function(row) { return (row.materialName || row.materialId) + ': kurang ' + qty(row.shortage) + ' ' + (row.unit || ''); }).join('; ')
            : '';
          notify(bridge, root, 'Stok belum dapat dikunci: ' + String(error && error.message || error) + details, true);
          render(root);
        }
        return;
      }
      if (action === 'release') {
        if (typeof bridge.releaseSalesOrderReservation !== 'function') return notify(bridge, root, 'Layanan pelepasan reservasi belum tersedia.', true);
        var reason = root.prompt ? root.prompt('Alasan pelepasan reservasi stok (wajib):') : '';
        if (!text(reason)) return;
        button.disabled = true;
        try {
          var release = await bridge.releaseSalesOrderReservation(id, text(reason));
          notify(bridge, root, 'Reservasi stok diproses: ' + (release && release.status || 'verified') + '.');
          render(root);
        } catch (error) {
          button.disabled = false;
          notify(bridge, root, 'Reservasi tidak berhasil dilepas: ' + String(error && error.message || error), true);
        }
      }
    });
  }
  function isOwnerBridge(bridge) {
    return !!bridge && typeof bridge.isOwner === 'function' && bridge.isOwner();
  }

  return {
    MOVEMENTS: MOVEMENTS,
    calculateStockView: calculateStockView,
    reservationRemaining: reservationRemaining,
    buildTransaction: buildTransaction,
    poRemainingQty: poRemainingQty,
    render: render
  };
});
