/**
 * =====================================================================
 * CSK BUSINESS OS - GOOGLE APPS SCRIPT BACKEND
 * =====================================================================
 * Skrip ini berfungsi sebagai jembatan (API) gratis untuk menghubungkan
 * aplikasi Advertising Business OS di HP/Laptop Anda ke Google Sheets.
 *
 * STRUKTUR DATABASE — 5 PILAR BISNIS TERPADU:
 * 1. Leads          -> Pilar CRM (Leads & Prospek)
 * 2. Finance        -> Pilar Jurnal Keuangan (Pendapatan & Pengeluaran)
 * 3. Projects       -> Pilar Produksi (Proyek & Antrean Kerja)
 *    + kolom SOP_Checklist otomatis ditambahkan
 * 4. Clients        -> Pilar Product-Market Fit (Rating & Review Klien)
 *    + kolom Rating_Review otomatis ditambahkan
 * 5. Marketing_Spend-> Pilar Pemasaran (Biaya & Performa Iklan) — TAB BARU
 *
 * OTOMATISASI PILLAR (erpAutoTriggerPillars_):
 * - Dipicu setelah setiap sync_all atau update_status 'won'/'Deal Menang'
 * - Tidak mencatat pemasukan Finance; status Deal Won bukan bukti pembayaran diterima
 * - Menulis baris Antrean ke Projects (status plan, token [LEAD-{id}])
 * - Idempoten: tidak membuat duplikat jika dijalankan berulang
 *
 * CARA PEMASANGAN (HANYA 2 MENIT):
 * 1. Buat Google Spreadsheet baru di Google Drive Anda (Beri nama: "Database CSK Business OS").
 * 2. Klik menu "Extensions" (Ekstensi) -> "Apps Script".
 * 3. Hapus semua kode yang ada di editor Apps Script, lalu PASTE seluruh kode ini.
 * 4. Klik tombol simpan (ikon disket / Ctrl+S).
 * 5. Jalankan fungsi "erpSetupSheet_" sekali dengan memilih "erpSetupSheet_" di dropdown atas, lalu klik "Run".
 *    (Berikan izin akses akun Google Anda jika diminta).
 * 6. Klik tombol "Deploy" (Terapkan) di kanan atas -> "New deployment" (Penerapan baru).
 * 7. Pilih tipe: "Web app" (Aplikasi Web).
 * 8. Konfigurasi:
 *    - Description: "CSK OS API"
 *    - Execute as: "Me" (Email Google Anda)
 *    - Who has access: "Anyone" (Siapa saja)
 * 9. Klik "Deploy", lalu SALIN URL Web App yang dihasilkan.
 * 10. Buka aplikasi CSK Business OS -> Menu Settings -> Tempelkan URL tersebut ke kolom "Google Sheets Web App URL".
 * 11. (Opsional) Pasang trigger otomatis: jalankan fungsi "erpInstallAutoTrigger_" sekali agar
 *     erpAutoTriggerPillars_ juga berjalan saat Anda mengedit status langsung di Sheets.
 * =====================================================================
 */

// ============== KONTRAK MAPPING (Tahap 3) ==============
// Single source of truth: header Sheet (hasil Tahap 1-2) <-> field HTML.
// - headers: urutan kolom persis seperti di Sheet (jangan diubah manual).
// - fields:  nama field yang dipakai index.html (camelCase).
// - rating/review digabung ke SATU kolom Sheet "Rating_Review" format "N | teks".
var ERP_FIELD_MAP = {
  Leads: {
    headers: ["ID", "Tanggal", "Nama", "WhatsApp", "Sumber", "EstimasiNilai", "Status", "Catatan",
              "Email", "Website", "Industri", "PIC", "JabatanPIC", "LinkedIn", "SkorPrioritas", "NextFollowUp", "LastContactAt", "FollowUpNote"],
    fields:  ["id", "date", "name", "phone", "source", "value", "status", "notes",
              "email", "website", "industry", "pic", "picTitle", "linkedin", "score", "nextFollowUp", "lastContactAt", "followUpNote"]
    // Kolom follow-up ditambahkan di kanan; delapan kolom lama tidak digeser.
  },
  Clients: {
    headers: ["ID", "NamaKlien", "WhatsApp", "TotalProyek", "TotalBelanja", "Catatan", "Rating_Review"],
    fields:  ["id", "name", "phone", "projectsCount", "totalSpend", "notes", "rating", "review"]
    // NB: fields 8 item vs headers 7 kolom — rating+review digabung ke Rating_Review.
  },
  Projects: {
    headers: ["ID", "NamaProyek", "Klien", "NilaiProyek", "Status", "Deadline", "Catatan", "SOP_Checklist", "PIC_Tim", "SuggestedPrice", "SourceQuotationID", "SourceInvoiceID"],
    fields:  ["id", "title", "client", "value", "status", "deadline", "notes", "sopChecklist", "pic", "suggestedPrice", "sourceQuotationId", "sourceInvoiceId"]
  },
  Finance: {
    headers: ["ID", "Tanggal", "Tipe", "Kategori", "Nominal", "Keterangan"],
    fields:  ["id", "date", "type", "category", "amount", "description"]
  },
  Memory: {
    headers: ["ID", "Tanggal", "Kategori", "Judul", "Isi"],
    fields:  ["id", "date", "category", "title", "content"]
  },
  Marketing_Spend: {
    headers: ["ID", "Tanggal", "Platform", "Kampanye", "Budget", "Terpakai", "LeadsDihasilkan", "Catatan"],
    fields:  ["id", "date", "platform", "campaign", "budget", "spent", "leadsGenerated", "notes"]
  },
  Materials: {
    // Kolom lama dipertahankan di posisi awal; atribut costing ditambahkan di kanan.
    // unit = satuan pemakaian; unitPrice = harga per satuan pemakaian (kompatibel dengan HPP lama).
    headers: ["ID", "Nama", "Satuan", "HargaSatuan", "UpdatedAt", "SKU", "Kategori", "Subkategori", "Merek", "Grade", "Spesifikasi", "Warna", "KetebalanMm", "LebarMm", "PanjangMm", "DiameterMm", "SatuanBeli", "HargaBeli", "FaktorKonversi", "MetodeCosting", "SupplierID", "SupplierNama", "MinimumOrder", "WasteRate", "SumberHarga", "TanggalHarga", "Status", "Catatan", "RollLengthM"],
    fields: ["id", "name", "unit", "unitPrice", "updatedAt", "sku", "category", "subcategory", "brand", "grade", "spec", "color", "thicknessMm", "widthMm", "lengthMm", "diameterMm", "purchaseUnit", "purchasePrice", "conversionFactor", "costingMethod", "supplierId", "supplierName", "minimumOrder", "wasteRate", "priceSource", "priceDate", "status", "notes", "rollLengthM"]
  },
  Cost_Sheets: {
    headers: ["ID", "ProjectID", "NamaProyek", "ItemsJSON", "MaterialTotal", "TenagaKerja", "BiayaLain", "Margin", "TotalHPP", "HargaPenawaran", "EstimasiLaba", "UpdatedAt"],
    fields: ["id", "projectId", "projectName", "itemsJson", "materialTotal", "labor", "other", "margin", "total", "price", "profit", "updatedAt"]
  },
  Services: {
    headers: ["ID", "NamaLayanan", "Kategori", "Spesifikasi", "HargaDasar", "UpdatedAt", "SKU", "Satuan", "MetodeCosting", "BiayaDasar", "SupplierID", "SupplierNama", "Status", "Catatan", "Jenis", "SumberHarga", "TanggalHarga"],
    fields: ["id", "name", "category", "spec", "basePrice", "updatedAt", "sku", "unit", "costingMethod", "costPrice", "supplierId", "supplierName", "status", "notes", "recordType", "priceSource", "priceDate"]
  },
  Suppliers: {
    headers: ["ID", "NamaUsaha", "NamaTampilan", "Kategori", "ProdukJasa", "SpesifikasiTeknis", "NamaKontak", "Telepon", "Email", "SumberKontak", "Lokasi", "CakupanPengiriman", "MOQ", "LeadTimeHari", "SyaratPembayaran", "SyaratPengiriman", "CatatanKualitas", "RiwayatCacatRework", "TanggalOrderTerakhir", "ReferensiProyek", "PICInternal", "StatusVerifikasi", "SumberVerifikasi", "Verifikator", "TanggalVerifikasi", "TinjauanBerikutnya", "ReferensiBukti", "Catatan", "CreatedAt", "UpdatedAt"],
    fields: ["id", "legalName", "displayName", "category", "productService", "technicalSpec", "contactPerson", "phone", "email", "contactSource", "location", "deliveryCoverage", "moq", "leadTimeDays", "paymentTerms", "freightTerms", "qualityNotes", "defectHistory", "lastOrderDate", "projectReference", "internalOwner", "verificationStatus", "verificationSource", "verifiedBy", "lastVerifiedAt", "nextReviewDate", "evidenceReference", "notes", "createdAt", "updatedAt"]
  },
  Purchase_Orders: {
    // SupplierID is appended to preserve the existing Purchase_Orders column order.
    headers: ["ID", "ProjectID", "NamaProyek", "Supplier", "Tanggal", "ItemsJSON", "Total", "Status", "CreatedAt", "UpdatedAt", "InventoryControlVersion", "SupplierID"],
    fields: ["id", "projectId", "projectName", "supplier", "date", "itemsJson", "total", "status", "createdAt", "updatedAt", "inventoryControlVersion", "supplierId"]
  },
  Sales_Orders: {
    headers: ["ID", "NomorSO", "QuotationID", "NomorQuotation", "ProjectID", "NamaProyek", "Klien", "WhatsAppKlien", "EmailKlien", "TanggalOrder", "TanggalPengiriman", "ItemsJSON", "Total", "DPPersen", "DPWajib", "Status", "RiwayatJSON", "Catatan", "CreatedAt", "UpdatedAt", "SourceCostSheetSnapshotJSON"],
    fields: ["id", "orderNo", "quotationId", "quotationNo", "projectId", "projectName", "client", "clientPhone", "clientEmail", "orderDate", "deliveryDate", "itemsJson", "total", "dpPercent", "dpRequiredAmount", "status", "historyJson", "notes", "createdAt", "updatedAt", "sourceCostSheetSnapshotJson"]
  },
  Inventory_Transactions: {
    headers: ["ID", "NomorTransaksi", "MaterialID", "NamaMaterial", "JenisPergerakan", "Qty", "Satuan", "Tanggal", "ProjectID", "NamaProyek", "PurchaseOrderID", "Supplier", "Referensi", "Catatan", "CreatedAt", "CreatedBy", "SalesOrderID", "ReservationID"],
    fields: ["id", "transactionNo", "materialId", "materialName", "movement", "qty", "unit", "date", "projectId", "projectName", "purchaseOrderId", "supplier", "reference", "notes", "createdAt", "createdBy", "salesOrderId", "reservationId"]
  },
  Inventory_Reservations: {
    headers: ["ID", "NomorReservasi", "SalesOrderID", "NomorSO", "ProjectID", "NamaProyek", "MaterialID", "NamaMaterial", "Qty", "Satuan", "Status", "CreatedAt", "CreatedBy", "ReleasedAt", "ReleaseReason"],
    fields: ["id", "reservationNo", "salesOrderId", "orderNo", "projectId", "projectName", "materialId", "materialName", "qty", "unit", "status", "createdAt", "createdBy", "releasedAt", "releaseReason"]
  },
  Quotations: {
    headers: ["ID", "ProjectID", "NamaProyek", "Klien", "Deadline", "Catatan", "LinesJSON", "Total", "SourceCostSheetID", "SourceCostSheetUpdatedAt", "DPPersen", "Status", "CreatedAt", "UpdatedAt"],
    fields: ["id", "projectId", "projectName", "client", "deadline", "notes", "linesJson", "total", "sourceCostSheetId", "sourceCostSheetUpdatedAt", "dpPercent", "status", "createdAt", "updatedAt"]
  },
  Commercial_Quotations: {
    headers: ["ID", "ProjectID", "LeadID", "NamaProyek", "Klien", "WhatsAppKlien", "EmailKlien", "AlamatKlien", "PICKlien", "NomorDokumen", "TanggalDokumen", "JatuhTempo", "LinesJSON", "Subtotal", "Diskon", "PajakPersen", "PajakNominal", "Total", "DPPersen", "SyaratKetentuan", "KetentuanPembayaran", "Catatan", "Status", "ConvertedInvoiceID", "CreatedAt", "UpdatedAt", "DeadlineProyek", "SourceCostSheetSnapshotJSON"],
    fields: ["id", "projectId", "leadId", "projectName", "client", "clientPhone", "clientEmail", "clientAddress", "contactPerson", "docNo", "date", "dueDate", "linesJson", "subtotal", "discount", "taxRate", "taxAmount", "total", "dpPercent", "terms", "paymentTerms", "notes", "status", "convertedInvoiceId", "createdAt", "updatedAt", "projectDeadline", "sourceCostSheetSnapshotJson"]
  },
  Invoices: {
    headers: ["ID", "ProjectID", "LeadID", "QuotationID", "SourceQuotationID", "NamaProyek", "Klien", "WhatsAppKlien", "EmailKlien", "AlamatKlien", "PICKlien", "NomorDokumen", "TanggalDokumen", "JatuhTempo", "LinesJSON", "Subtotal", "Diskon", "PajakPersen", "PajakNominal", "Total", "DPPersen", "KetentuanPembayaran", "SyaratKetentuan", "Catatan", "Status", "CreatedAt", "UpdatedAt", "DeadlineProyek"],
    fields: ["id", "projectId", "leadId", "quotationId", "sourceQuotationId", "projectName", "client", "clientPhone", "clientEmail", "clientAddress", "contactPerson", "docNo", "date", "dueDate", "linesJson", "subtotal", "discount", "taxRate", "taxAmount", "total", "dpPercent", "paymentTerms", "terms", "notes", "status", "createdAt", "updatedAt", "projectDeadline"]
  },
  Invoice_Payments: {
    headers: ["ID", "InvoiceID", "NomorInvoice", "TanggalPembayaran", "JenisPembayaran", "Nominal", "Metode", "Referensi", "Catatan", "FinanceID", "CreatedAt", "CreatedBy"],
    fields: ["id", "invoiceId", "invoiceNo", "paymentDate", "paymentType", "amount", "method", "reference", "notes", "financeId", "createdAt", "createdBy"]
  }
};
// Legacy finance/cost tabs are read-only. Their schemas are intentionally not part of ERP_FIELD_MAP,
// erpSetupSheet_, or sync_all so existing costing history cannot be rewritten by the current HPP module.
var ERP_LEGACY_READ_MAP = {
  Costings: {
    id: "id", tanggal: "date", klien: "client", namapekerjaan: "jobName",
    modelproduksi: "productionModel", leadid: "leadId", itemsjson: "itemsJson",
    biayalangsung: "directCost", overheadpersen: "overheadPercent",
    overheadnominal: "overheadAmount", cadanganpersen: "reservePercent",
    cadangannominal: "reserveAmount", hpp: "hpp", marginpersen: "marginPercent",
    hargapenawaran: "quotedPrice", status: "status", projectid: "projectId",
    catatan: "notes", nomorquotation: "quotationNo", versiquotation: "quotationVersion",
    masaberlakuhari: "validityDays", waktupengerjaanhari: "productionDays",
    syaratpembayaran: "paymentTerms", ruanglingkup: "scope", disetujuipada: "approvedAt",
    poconfirmedat: "poConfirmedAt", riwayatquotationjson: "quotationHistoryJson",
    dikirimpada: "sentAt"
  },
  Project_Costs: {
    id: "id", tanggal: "date", projectid: "projectId", kategori: "category",
    sumber: "source", deskripsi: "description", vendor: "vendor", qty: "qty",
    hargasatuan: "unitPrice", nominal: "amount", statuspembayaran: "paymentStatus",
    referensi: "reference", catatan: "notes"
  }
};

var ERP_RATING_REVIEW_SEP = " | ";

// Pecah "N | teks" -> {rating, review}. Tahan: kosong, tanpa separator, rating non-angka.
function erpSplitRatingReview_(cell) {
  var s = String(cell == null ? "" : cell);
  var i = s.indexOf(ERP_RATING_REVIEW_SEP);
  if (i === -1) {
    var n = parseInt(s, 10);
    return { rating: isNaN(n) ? 0 : n, review: (s && isNaN(n)) ? s : "" };
  }
  var num = parseInt(s.slice(0, i).trim(), 10);
  return { rating: isNaN(num) ? 0 : num, review: s.slice(i + ERP_RATING_REVIEW_SEP.length).trim() };
}

function erpJoinRatingReview_(rating, review) {
  var n = Number(rating) || 0;
  var t = String(review == null ? "" : review).trim();
  return n + ERP_RATING_REVIEW_SEP + t;
}

// Sheet row (array, urutan header Sheet) -> objek field HTML.
// Header-aware: memetakan berdasarkan NAMA kolom (tahan beda huruf besar/kecil
// dan tahan kolom yang urutannya bergeser).
function erpRowToRecord_(sheetName, row, headerRow) {
  var map = ERP_FIELD_MAP[sheetName];
  var rec = {};
  if (!map) return rec;

  // Tanpa headerRow (mis. dipanggil tanpa header) -> fallback ke urutan ERP_FIELD_MAP.
  if (!headerRow) {
    if (sheetName === "Clients") {
      rec.id = row[0]; rec.name = row[1]; rec.phone = row[2];
      rec.projectsCount = row[3]; rec.totalSpend = row[4]; rec.notes = row[5];
      var rr = erpSplitRatingReview_(row[6]);
      rec.rating = rr.rating; rec.review = rr.review;
      return rec;
    }
    map.fields.forEach(function (f, idx) { rec[f] = row[idx]; });
    return rec;
  }

  // Peta header Sheet (lowercase) -> index kolom
  var idxByName = {};
  headerRow.forEach(function (h, i) {
    var key = String(h).trim().toLowerCase();
    if (!(key in idxByName)) idxByName[key] = i; // ambil kemunculan PERTAMA saja
  });

  map.headers.forEach(function (sheetHeader, fi) {
    var field = map.fields[fi];
    if (field === undefined) return;
    var col = idxByName[String(sheetHeader).trim().toLowerCase()];
    rec[field] = (col === undefined) ? "" : row[col];
  });

  // Clients: rating+review digabung di kolom Rating_Review
  if (sheetName === "Clients") {
    var raw = rec.rating; // sementara berisi isi kolom Rating_Review
    var rr2 = erpSplitRatingReview_(raw);
    rec.rating = rr2.rating;
    rec.review = rr2.review;
  }
  return rec;
}

// Objek field HTML -> array urutan header Sheet (siap setValues/appendRow).
function erpRecordToRow_(sheetName, obj) {
  var map = ERP_FIELD_MAP[sheetName];
  if (!map) return [];
  obj = obj || {};
  if (sheetName === "Clients") {
    return [obj.id, obj.name, obj.phone, obj.projectsCount, obj.totalSpend, obj.notes,
      erpJoinRatingReview_(obj.rating, obj.review)];
  }
  return map.fields.map(function (f) {
    var v = obj[f];
    return (v === undefined || v === null) ? "" : v;
  });
}

// ============== BANTUAN SETUP & HELPER ==============

function erpSetupSheet_() {
  const ss = cskLabOpenDummySpreadsheet_();

  // Preflight seluruh tab yang sudah ada. Header ambigu menghentikan setup
  // sebelum tab atau kolom baru dibuat maupun struktur lama diubah.
  Object.keys(ERP_FIELD_MAP).forEach(function (name) {
    const existingSheet = ss.getSheetByName(name);
    if (existingSheet && existingSheet.getLastRow() > 0) erpDedupeHeaders_(ss, name);
  });

  // 5 Tab lama — tidak diubah strukturnya
  const legacySheets = [
    { name: "Leads",          headers: ["ID", "Tanggal", "Nama", "WhatsApp", "Sumber", "EstimasiNilai", "Status", "Catatan"] },
    { name: "Clients",        headers: ["ID", "NamaKlien", "WhatsApp", "TotalProyek", "TotalBelanja", "Catatan"] },
    { name: "Projects",       headers: ["ID", "NamaProyek", "Klien", "NilaiProyek", "Status", "Deadline", "Catatan"] },
    { name: "Finance",        headers: ["ID", "Tanggal", "Tipe", "Kategori", "Nominal", "Keterangan"] },
    { name: "Memory",         headers: ["ID", "Tanggal", "Kategori", "Judul", "Isi"] }
  ];

  legacySheets.forEach(s => erpEnsureSheet_(ss, s.name, s.headers, true));

  // Tambah kolom SOP_Checklist ke tab Projects (jika belum ada)
  erpEnsureColumn_(ss, "Projects", "SOP_Checklist");

  // Tambah kolom Rating_Review ke tab Clients (jika belum ada)
  erpEnsureColumn_(ss, "Clients", "Rating_Review");

  // Tab baru: Marketing_Spend (Pilar Pemasaran)
  const marketingHeaders = ["ID", "Tanggal", "Platform", "Kampanye", "Budget", "Terpakai", "LeadsDihasilkan", "Catatan"];
  erpEnsureSheet_(ss, "Marketing_Spend", marketingHeaders, true);
  erpEnsureSheet_(ss, "Materials", ERP_FIELD_MAP.Materials.headers, true);
  erpEnsureSheet_(ss, "Cost_Sheets", ERP_FIELD_MAP.Cost_Sheets.headers, true);
  erpEnsureSheet_(ss, "Services", ERP_FIELD_MAP.Services.headers, true);
  erpEnsureSheet_(ss, "Suppliers", ERP_FIELD_MAP.Suppliers.headers, true);
  erpEnsureSheet_(ss, "Purchase_Orders", ERP_FIELD_MAP.Purchase_Orders.headers, true);
  erpEnsureSheet_(ss, "Sales_Orders", ERP_FIELD_MAP.Sales_Orders.headers, true);
  erpEnsureSheet_(ss, "Inventory_Transactions", ERP_FIELD_MAP.Inventory_Transactions.headers, true);
  erpEnsureSheet_(ss, "Inventory_Reservations", ERP_FIELD_MAP.Inventory_Reservations.headers, true);
  erpEnsureSheet_(ss, "Quotations", ERP_FIELD_MAP.Quotations.headers, true);
  erpEnsureSheet_(ss, "Commercial_Quotations", ERP_FIELD_MAP.Commercial_Quotations.headers, true);
  erpEnsureSheet_(ss, "Invoices", ERP_FIELD_MAP.Invoices.headers, true);
  erpEnsureSheet_(ss, "Invoice_Payments", ERP_FIELD_MAP.Invoice_Payments.headers, true);

  // Validasi header tanpa menghapus kolom; kolom kontrak yang belum ada ditambahkan di kanan.
  Object.keys(ERP_FIELD_MAP).forEach(function (name) {
    erpDedupeHeaders_(ss, name);
  });
  Object.keys(ERP_FIELD_MAP).forEach(function (name) {
    erpEnsureAllHeaders_(ss, name, true);
  });


}

function erpEnsureSheet_(ss, sheetName, headers, allowSchemaMutation) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    if (!allowSchemaMutation) throw new Error("SCHEMA_SETUP_REQUIRED:SHEET_MISSING:" + sheetName);
    sheet = ss.insertSheet(sheetName);
  }
  if (sheet.getLastRow() === 0) {
    if (!allowSchemaMutation) throw new Error("SCHEMA_SETUP_REQUIRED:HEADER_MISSING:" + sheetName);
    if (!Array.isArray(headers) || !headers.length) throw new Error("SCHEMA_SETUP_REQUIRED:HEADERS_REQUIRED:" + sheetName);
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight("bold")
      .setBackground("#1C2333")
      .setFontColor("#FFFFFF");
    sheet.setFrozenRows(1);
  }
  if (!allowSchemaMutation) erpAssertSheetContractReady_(ss, sheetName);
  return sheet;
}

// Tambahkan satu kolom di akhir sheet jika belum ada
function erpEnsureColumn_(ss, sheetName, columnName) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() === 0) return;
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  if (headers.indexOf(columnName) !== -1) return;
  const col = sheet.getLastColumn() + 1;
  sheet.getRange(1, col).setValue(columnName);
  sheet.getRange(1, col)
    .setFontWeight("bold")
    .setBackground("#1C2333")
    .setFontColor("#FFFFFF");
}

/**
 * Pastikan SEMUA header di ERP_FIELD_MAP[sheetName].headers ada di sheet.
 * Kolom lama TIDAK digeser; kolom baru hanya ditambahkan di KANAN.
 * Pencocokan TIDAK case-sensitive (TANGGAL == Tanggal == tanggal).
 * Aman untuk sheet yang sudah berisi data (migrasi skema).
 */
function erpEnsureAllHeaders_(ss, sheetName, allowAppend) {
  var map = ERP_FIELD_MAP[sheetName];
  if (!map) return;
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    if (!allowAppend) throw new Error("SCHEMA_SETUP_REQUIRED:SHEET_MISSING:" + sheetName);
    return;
  }
  if (sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
    if (!allowAppend) throw new Error("SCHEMA_SETUP_REQUIRED:HEADER_MISSING:" + sheetName);
    return;
  }

  erpDedupeHeaders_(ss, sheetName);
  var current = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h).trim().toLowerCase(); });
  var missing = map.headers.filter(function (h) {
    return current.indexOf(h.toLowerCase()) === -1;
  });
  if (missing.length && !allowAppend) {
    throw new Error("SCHEMA_SETUP_REQUIRED:HEADERS_MISSING:" + sheetName + ":" + missing.join(","));
  }

  missing.forEach(function (h) {
    var col = sheet.getLastColumn() + 1;
    sheet.getRange(1, col).setValue(h);
    sheet.getRange(1, col)
      .setFontWeight("bold")
      .setBackground("#1C2333")
      .setFontColor("#FFFFFF");
    current.push(h.toLowerCase());
  });
}

// Validasi keunikan header tanpa perubahan destruktif.
// Header duplikat/ambigu dihentikan agar pemilik data dapat menggabungkan kolom secara manual.
function erpDedupeHeaders_(ss, sheetName) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() === 0) return 0;
  var lastCol = sheet.getLastColumn();
  if (lastCol <= 1) return 0;

  var headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var data = sheet.getDataRange().getValues();
  var seen = {};
  var issues = [];

  headerRow.forEach(function (h, i) {
    var key = String(h == null ? "" : h).trim().toLowerCase();
    var hasData = data.slice(1).some(function (row) {
      return row[i] !== "" && row[i] !== null && row[i] !== undefined;
    });
    if (!key) {
      if (hasData) issues.push("kolom " + (i + 1) + " memiliki data tetapi header kosong");
      return;
    }
    if (Object.prototype.hasOwnProperty.call(seen, key)) {
      issues.push("header duplikat '" + h + "' pada kolom " + (seen[key] + 1) + " dan " + (i + 1));
    } else {
      seen[key] = i;
    }
  });

  if (issues.length) {
    throw new Error("Validasi header " + sheetName + " gagal; tidak ada data yang diubah. " + issues.join("; "));
  }
  Logger.log("erpDedupeHeaders_[" + sheetName + "]: valid; tidak ada kolom yang dihapus.");
  return 0;
}

function erpAssertSheetContractReady_(ss, sheetName) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) throw new Error("SCHEMA_SETUP_REQUIRED:SHEET_MISSING:" + sheetName);
  if (sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
    throw new Error("SCHEMA_SETUP_REQUIRED:HEADER_MISSING:" + sheetName);
  }
  if (ERP_FIELD_MAP[sheetName]) erpEnsureAllHeaders_(ss, sheetName, false);
  return sheet;
}

function erpAssertLeadConversionSchemaReady_(ss) {
  ["Leads", "Clients", "Projects"].forEach(function(sheetName) {
    erpAssertSheetContractReady_(ss, sheetName);
  });
  return true;
}

function erpAssertSyncSchemaReady_(ss, identity, payload) {
  var requiredSheets = [];
  function erpAdd_(sheetName) {
    if (requiredSheets.indexOf(sheetName) < 0) requiredSheets.push(sheetName);
  }
  var payloadMap = {
    leads: "Leads",
    clients: "Clients",
    projects: "Projects",
    finance: "Finance",
    memory: "Memory",
    marketingSpend: "Marketing_Spend",
    materials: "Materials",
    costSheets: "Cost_Sheets",
    services: "Services",
    suppliers: "Suppliers",
    purchaseOrders: "Purchase_Orders",
    salesOrders: "Sales_Orders",
    inventoryTransactions: "Inventory_Transactions",
    quotationSnapshots: "Quotations",
    quotations: "Commercial_Quotations",
    invoices: "Invoices"
  };
  if (identity && identity.role === "team") {
    ["Leads", "Clients", "Projects"].forEach(erpAdd_);
  } else {
    // Owner sync always runs erpAutoTriggerPillars_ after the merge. Its Lead-to-Client/Project
    // conversion path therefore needs all three CRM sheets ready before the first write.
    ["Leads", "Clients", "Projects"].forEach(erpAdd_);
    Object.keys(payloadMap).forEach(function (key) {
      if (payload && Object.prototype.hasOwnProperty.call(payload, key) && payload[key] !== undefined) {
        erpAdd_(payloadMap[key]);
      }
    });
    // Preflight every read dependency used by inventory and commercial validators,
    // so a missing secondary tab cannot cause a partial multi-collection sync.
    if (payload && payload.purchaseOrders !== undefined) {
      ["Inventory_Transactions", "Materials"].forEach(erpAdd_);
    }
    if (payload && payload.salesOrders !== undefined) {
      ["Cost_Sheets", "Commercial_Quotations", "Invoices", "Invoice_Payments", "Projects", "Inventory_Reservations"].forEach(erpAdd_);
    }
    if (payload && payload.inventoryTransactions !== undefined) {
      ["Inventory_Reservations", "Materials", "Projects", "Purchase_Orders", "Sales_Orders"].forEach(erpAdd_);
    }
    if (payload && payload.quotations !== undefined) erpAdd_("Cost_Sheets");
    if (payload && payload.invoices !== undefined) {
      ["Cost_Sheets", "Commercial_Quotations", "Invoice_Payments", "Finance"].forEach(erpAdd_);
    }
    // Finance validation always reads the immutable Invoice Payments ledger,
    // even when the incoming Finance rows are ordinary non-payment entries.
    if (payload && payload.finance !== undefined) erpAdd_("Invoice_Payments");
  }
  requiredSheets.forEach(function (sheetName) {
    erpAssertSheetContractReady_(ss, sheetName);
  });
  return true;
}

function erpAuditCSKSchemaReadOnly_() {
  var ss = cskLabRequireDummySheet_();
  var actualSheets = ss.getSheets();
  var actualNames = actualSheets.map(function(sheet) { return sheet.getName(); });
  function erpInspect_(name, expectedHeaders, category) {
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      return {
        name: name, category: category, exists: false, rowCount: 0,
        expectedHeaderCount: expectedHeaders.length, actualHeaderCount: 0,
        missingHeaders: expectedHeaders.slice(), duplicateHeaders: [], extraHeaders: [], valid: false
      };
    }
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    var headers = lastRow > 0 && lastCol > 0
      ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) { return String(h || "").trim(); })
      : [];
    var normalized = headers.map(function(h) { return h.toLowerCase(); });
    var counts = Object.create(null);
    normalized.forEach(function(h) { if (h) counts[h] = (counts[h] || 0) + 1; });
    var duplicates = Object.keys(counts).filter(function(h) { return counts[h] > 1; });
    var expected = expectedHeaders.map(function(h) { return String(h).trim().toLowerCase(); });
    var missing = expectedHeaders.filter(function(h) { return normalized.indexOf(String(h).trim().toLowerCase()) < 0; });
    var extra = headers.filter(function(h) { return h && expected.indexOf(h.toLowerCase()) < 0; });
    return {
      name: name, category: category, exists: true, rowCount: Math.max(0, lastRow - 1),
      expectedHeaderCount: expectedHeaders.length, actualHeaderCount: headers.length,
      missingHeaders: missing, duplicateHeaders: duplicates, extraHeaders: extra,
      valid: lastRow > 0 && missing.length === 0 && duplicates.length === 0
    };
  }
  var mappedSheets = Object.keys(ERP_FIELD_MAP).map(function(name) {
    return erpInspect_(name, ERP_FIELD_MAP[name].headers, "mapped");
  });
  var legacySheets = Object.keys(ERP_LEGACY_READ_MAP).map(function(name) {
    return erpInspect_(name, Object.keys(ERP_LEGACY_READ_MAP[name]), "legacy_read_only");
  });
  var knownNames = Object.create(null);
  Object.keys(ERP_FIELD_MAP).concat(Object.keys(ERP_LEGACY_READ_MAP)).forEach(function(name) { knownNames[name] = true; });
  var unclassified = actualNames.filter(function(name) { return !knownNames[name]; });
  var summary = {
    actualSheetCount: actualNames.length,
    mappedSheetCount: mappedSheets.length,
    missingMappedSheets: mappedSheets.filter(function(row) { return !row.exists; }).length,
    mappedSheetsWithMissingHeaders: mappedSheets.filter(function(row) { return row.exists && row.missingHeaders.length > 0; }).length,
    mappedSheetsWithDuplicateHeaders: mappedSheets.filter(function(row) { return row.duplicateHeaders.length > 0; }).length,
    legacySheetCount: legacySheets.length,
    missingLegacySheets: legacySheets.filter(function(row) { return !row.exists; }).length,
    unclassifiedSheetCount: unclassified.length,
    mappedDataRows: mappedSheets.reduce(function(sum, row) { return sum + row.rowCount; }, 0)
  };
  var report = {
    generatedAt: new Date().toISOString(),
    spreadsheetName: typeof ss.getName === "function" ? ss.getName() : "",
    summary: summary,
    mappedSheets: mappedSheets,
    legacyReadOnlySheets: legacySheets,
    unclassifiedSheets: unclassified
  };
  Logger.log(JSON.stringify(report, null, 2));
  return report;
}

function erpFindRowById_(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === String(id).trim()) return i + 2;
  }
  return -1;
}

function erpReadSheetData_(ss, sheetName) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  const values = sheet.getDataRange().getValues();
  const headerRow = values[0];
  const rows = values.slice(1);
  // Tab kontrak: pakai ERP_FIELD_MAP agar key persis field HTML (Tahap 3).
  // Header-aware: kolom dipetakan berdasarkan NAMA, bukan posisi.
  if (ERP_FIELD_MAP[sheetName]) return rows.map(r => erpRowToRecord_(sheetName, r, headerRow));
  const headers = values[0];
  return rows.map(r => {
    const obj = {};
    headers.forEach((h, idx) => { obj[String(h).toLowerCase()] = r[idx]; });
    return obj;
  });
}

// Read legacy Costings and Project_Costs without changing their source tabs.
function erpReadLegacySheetData_(ss, sheetName) {
  var fieldMap = ERP_LEGACY_READ_MAP[sheetName];
  if (!fieldMap) return [];
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var values = sheet.getDataRange().getValues();
  var headers = values[0] || [];
  var indexByName = {};
  headers.forEach(function(header, index) {
    var key = String(header == null ? "" : header).trim().toLowerCase();
    if (key && !Object.prototype.hasOwnProperty.call(indexByName, key)) indexByName[key] = index;
  });
  return values.slice(1).filter(function(row) {
    return row.some(function(value) { return value !== "" && value !== null && value !== undefined; });
  }).map(function(row) {
    var record = { legacySource: sheetName, readOnly: true };
    Object.keys(fieldMap).forEach(function(headerKey) {
      var index = indexByName[headerKey];
      record[fieldMap[headerKey]] = index === undefined ? "" : row[index];
    });
    if (sheetName === "Costings") {
      try {
        var items = JSON.parse(record.itemsJson || "[]");
        record.items = Array.isArray(items) ? items : [];
      } catch (error) {
        record.items = [];
      }
      try {
        var history = JSON.parse(record.quotationHistoryJson || "[]");
        record.quotationHistory = Array.isArray(history) ? history : [];
      } catch (error) {
        record.quotationHistory = [];
      }
    }
    return record;
  });
}


// ============== KEAMANAN: EMAIL + PIN + SESSION RBAC ==============
// Semua hak akses divalidasi di server. PIN tidak pernah disimpan sebagai teks biasa.
// Sesi disimpan di CacheService dan hanya ID sesi yang dikirim browser.

function erpDoGet_(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    var identity = erpCskRequireSession_(params.sessionId);
    var action = String(params.action || "get_data").toLowerCase();
    if (action !== "get_data") throw new Error("ACTION_NOT_ALLOWED");

    var ss = cskLabRequireDummySheet_();
    var result = {
      leads: erpReadSheetData_(ss, "Leads"),
      clients: erpReadSheetData_(ss, "Clients"),
      projects: erpReadSheetData_(ss, "Projects"),
      finance: erpReadSheetData_(ss, "Finance"),
      memory: erpReadSheetData_(ss, "Memory"),
      marketingSpend: erpReadSheetData_(ss, "Marketing_Spend"),
      materials: erpReadSheetData_(ss, "Materials"),
      costSheets: erpReadSheetData_(ss, "Cost_Sheets").map(function(x){ try { x.items = JSON.parse(x.itemsJson || "[]"); } catch(e) { x.items = []; } return x; }),
      // Legacy finance archives are not even read for Team sessions.
      legacyCostings: identity.role === "owner" ? erpReadLegacySheetData_(ss, "Costings") : [],
      projectCosts: identity.role === "owner" ? erpReadLegacySheetData_(ss, "Project_Costs") : [],
      services: erpReadSheetData_(ss, "Services"),
      suppliers: identity.role === "owner" ? erpReadSheetData_(ss, "Suppliers") : [],
      purchaseOrders: erpReadSheetData_(ss, "Purchase_Orders").map(function(x){ try { x.items = JSON.parse(x.itemsJson || "[]"); } catch(e) { x.items = []; } return x; }),
      salesOrders: erpReadSheetData_(ss, "Sales_Orders").map(function(x){ try { x.items = JSON.parse(x.itemsJson || "[]"); } catch(e) { x.items = []; } try { x.history = JSON.parse(x.historyJson || "[]"); } catch(e) { x.history = []; } x.sourceCostSheetSnapshot = erpParseCostSheetSnapshotValue_(x.sourceCostSheetSnapshotJson); return x; }),
      inventoryTransactions: erpReadSheetData_(ss, "Inventory_Transactions"),
      inventoryReservations: identity.role === "owner" ? erpReadSheetData_(ss, "Inventory_Reservations") : [],
      quotationSnapshots: erpReadSheetData_(ss, "Quotations").map(function(x){ try { x.lines = JSON.parse(x.linesJson || "[]"); } catch(e) { x.lines = []; } return x; }),
      quotations: erpReadSheetData_(ss, "Commercial_Quotations").map(function(x){ try { x.lines = JSON.parse(x.linesJson || "[]"); } catch(e) { x.lines = []; } x.sourceCostSheetSnapshot = erpParseCostSheetSnapshotValue_(x.sourceCostSheetSnapshotJson); return x; }),
      invoices: erpReadSheetData_(ss, "Invoices").map(function(x){ try { x.lines = JSON.parse(x.linesJson || "[]"); } catch(e) { x.lines = []; } return x; }),
      invoicePayments: erpReadSheetData_(ss, "Invoice_Payments"),
      lastSynced: new Date().toISOString()
    };
    return erpJsonResponse_({ status: "success", identity: identity, data: erpCskFilterDataForRole_(result, identity.role) });
  } catch (err) {
    return erpJsonResponse_({ status: "error", code: String(err && err.message || err), message: "Akses ditolak atau sesi berakhir." });
  }
}

function erpAssertPaidInvoiceChangesAllowed_(ss, incomingInvoices) {
  var existingInvoices = erpReadSheetData_(ss, "Invoices");
  var paymentRows = erpReadSheetData_(ss, "Invoice_Payments");
  var paidIds = {};
  paymentRows.forEach(function(payment) {
    var invoiceId = String(payment.invoiceId || "").trim();
    if (invoiceId) paidIds[invoiceId] = true;
  });
  (incomingInvoices || []).forEach(function(incoming) {
    if (!incoming || !incoming.id) return;
    var id = String(incoming.id).trim();
    if (!paidIds[id]) return;
    var existing = existingInvoices.find(function(invoice) { return String(invoice.id) === id; });
    if (!existing) throw new Error("INVOICE_PAYMENT_ORPHANED");
    var oldTotal = Number(existing.total);
    var newTotal = Number(incoming.total);
    if (!Number.isFinite(oldTotal) || !Number.isFinite(newTotal) || Math.round(oldTotal) !== Math.round(newTotal)) throw new Error("PAID_INVOICE_TOTAL_IMMUTABLE");
    var immutableFields = ["docNo","date","leadId","client","clientPhone","clientEmail","clientAddress","contactPerson","projectName","subtotal","discount","taxRate","taxAmount","dpPercent","quotationId","sourceQuotationId","terms","paymentTerms"];
    immutableFields.forEach(function(field) {
      var oldValue = existing[field] === undefined || existing[field] === null ? "" : String(existing[field]);
      var newValue = incoming[field] === undefined || incoming[field] === null ? "" : String(incoming[field]);
      if (oldValue !== newValue) throw new Error("PAID_INVOICE_DOCUMENT_IMMUTABLE");
    });
    var oldLines = existing.linesJson === undefined || existing.linesJson === null ? "" : String(existing.linesJson);
    var newLines = Array.isArray(incoming.lines)
      ? JSON.stringify(incoming.lines)
      : (incoming.linesJson === undefined || incoming.linesJson === null ? "" : String(incoming.linesJson));
    if (oldLines !== newLines) throw new Error("PAID_INVOICE_DOCUMENT_IMMUTABLE");
    var oldStatus = String(existing.status || "").trim().toLowerCase();
    var newStatus = String(incoming.status || "").trim().toLowerCase();
    if (newStatus === "cancelled" && oldStatus !== "cancelled") throw new Error("PAID_INVOICE_CANNOT_CANCEL");
  });
  return true;
}

// Look for exact foreign-key references in decoded records and the JSON snapshots
// that carry nested HPP/document lines. This check is server-owned and read-only.
function erpRecordReferencesValue_(record, fieldName, expectedId) {
  var target = String(expectedId || "");
  if (!target || !record || typeof record !== "object") return false;
  function visit(value, depth) {
    if (!value || depth > 12) return false;
    if (Array.isArray(value)) return value.some(function(item) { return visit(item, depth + 1); });
    if (typeof value !== "object") return false;
    if (Object.prototype.hasOwnProperty.call(value, fieldName) && String(value[fieldName] || "") === target) return true;
    return Object.keys(value).some(function(key) {
      var child = value[key];
      if (typeof child === "string" &&
          ["itemsJson", "linesJson", "sourceCostSheetSnapshotJson"].indexOf(key) >= 0 &&
          child.trim()) {
        try {
          var parsed = JSON.parse(child);
          if (parsed && typeof parsed === "object" && visit(parsed, depth + 1)) return true;
        } catch (error) {
          // Invalid historical JSON is not treated as a verified foreign-key reference.
        }
      }
      return visit(child, depth + 1);
    });
  }
  return visit(record, 0);
}

function erpSheetHasReference_(ss, sheetName, fieldName, expectedId) {
  return erpReadSheetData_(ss, sheetName).some(function(record) {
    return erpRecordReferencesValue_(record, fieldName, expectedId);
  });
}

function erpAssertCommercialRecordDeletionAllowed_(ss, sheetName, recordId) {
  var id = String(recordId || "").trim();
  if (sheetName === "Suppliers") {
    // Supplier records are archived, never deleted, to preserve procurement provenance.
    throw new Error("SUPPLIER_ARCHIVE_ONLY");
  }
  if (sheetName === "Invoices") {
    var hasPayments = erpReadSheetData_(ss, "Invoice_Payments").some(function(payment) { return String(payment.invoiceId || "") === id; });
    if (hasPayments) throw new Error("INVOICE_HAS_PAYMENTS");
  }
  if (sheetName === "Commercial_Quotations") {
    var hasInvoice = erpReadSheetData_(ss, "Invoices").some(function(invoice) {
      return String(invoice.sourceQuotationId || invoice.quotationId || "") === id;
    });
    if (hasInvoice) throw new Error("QUOTATION_HAS_INVOICE");
    var hasSalesOrder = erpReadSheetData_(ss, "Sales_Orders").some(function(order) {
      return String(order.quotationId || "") === id;
    });
    if (hasSalesOrder) throw new Error("QUOTATION_HAS_SALES_ORDER");
  }
  if (sheetName === "Finance") {
    var linkedPayment = id.toUpperCase().indexOf("QA-LAB-FIN-PAY-") === 0 || erpReadSheetData_(ss, "Invoice_Payments").some(function(payment) { return String(payment.financeId || "") === id; });
    if (linkedPayment) throw new Error("PAYMENT_FINANCE_LEDGER_PROTECTED");
  }
  if (sheetName === "Sales_Orders") {
    if (erpSheetHasReference_(ss, "Inventory_Reservations", "salesOrderId", id)) {
      throw new Error("SALES_ORDER_HAS_STOCK_RESERVATION_HISTORY");
    }
    if (erpSheetHasReference_(ss, "Inventory_Transactions", "salesOrderId", id)) {
      throw new Error("SALES_ORDER_HAS_INVENTORY_HISTORY");
    }
    var order = erpReadSheetData_(ss, "Sales_Orders").find(function(row) { return String(row.id || "") === id; });
    var quotationId = String(order && order.quotationId || "");
    if (quotationId && erpReadSheetData_(ss, "Invoices").some(function(invoice) {
      return String(invoice.sourceQuotationId || invoice.quotationId || "") === quotationId;
    })) throw new Error("SALES_ORDER_HAS_INVOICE");
  }
  if (sheetName === "Purchase_Orders" &&
      erpSheetHasReference_(ss, "Inventory_Transactions", "purchaseOrderId", id)) {
    throw new Error("PURCHASE_ORDER_HAS_INVENTORY_HISTORY");
  }
  if (sheetName === "Materials") {
    if (erpSheetHasReference_(ss, "Inventory_Transactions", "materialId", id) ||
        erpSheetHasReference_(ss, "Inventory_Reservations", "materialId", id)) {
      throw new Error("MATERIAL_HAS_INVENTORY_HISTORY");
    }
    var materialReferenceSheets = [
      "Purchase_Orders", "Cost_Sheets", "Quotations",
      "Commercial_Quotations", "Invoices", "Sales_Orders"
    ];
    if (materialReferenceSheets.some(function(name) {
      return erpSheetHasReference_(ss, name, "materialId", id);
    })) throw new Error("MATERIAL_REFERENCED_BY_COSTING_OR_DOCUMENT");
  }
  if (sheetName === "Services") {
    var serviceReferenceSheets = [
      "Cost_Sheets", "Quotations", "Commercial_Quotations",
      "Invoices", "Sales_Orders"
    ];
    if (serviceReferenceSheets.some(function(name) {
      return erpSheetHasReference_(ss, name, "serviceId", id);
    })) throw new Error("SERVICE_REFERENCED_BY_COSTING_OR_DOCUMENT");
  }
  return true;
}

function erpAssertUniqueCommercialDocumentNumbers_(ss, sheetName, incomingRows) {
  var currentRows = erpReadSheetData_(ss, sheetName);
  var incoming = Array.isArray(incomingRows) ? incomingRows : [];
  var incomingIds = {};
  incoming.forEach(function(row) {
    if (row && row.id !== undefined && row.id !== null) incomingIds[String(row.id)] = true;
  });
  var currentByNumber = {};
  currentRows.forEach(function(row) {
    var number = String(row.docNo || "").trim().toLowerCase();
    if (!number) return;
    if (!currentByNumber[number]) currentByNumber[number] = [];
    currentByNumber[number].push(String(row.id));
  });
  var incomingByNumber = {};
  incoming.forEach(function(row) {
    if (!row || !String(row.id || "").trim()) throw new Error("DOCUMENT_ID_REQUIRED");
    var number = String(row.docNo || "").trim();
    if (!number) throw new Error("DOCUMENT_NUMBER_REQUIRED");
    var key = number.toLowerCase();
    var id = String(row.id);
    if (incomingByNumber[key] && incomingByNumber[key] !== id) throw new Error("DUPLICATE_DOCUMENT_NUMBER");
    incomingByNumber[key] = id;
    var conflicts = (currentByNumber[key] || []).filter(function(existingId) {
      return existingId !== id && !incomingIds[existingId];
    });
    if (conflicts.length) throw new Error("DUPLICATE_DOCUMENT_NUMBER");
  });
  return true;
}


function erpParseCostSheetSnapshotValue_(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value === "string" && value.trim()) {
    try {
      var parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch (error) { return null; }
  }
  return null;
}

function erpNormalizeCostSheetSnapshot_(snapshot) {
  if (!snapshot || typeof snapshot !== "object") return null;
  return {
    id: String(snapshot.id || ""),
    projectId: String(snapshot.projectId || ""),
    projectName: String(snapshot.projectName || ""),
    items: Array.isArray(snapshot.items) ? snapshot.items : [],
    materialTotal: Number(snapshot.materialTotal) || 0,
    labor: Number(snapshot.labor) || 0,
    other: Number(snapshot.other) || 0,
    margin: Number(snapshot.margin) || 0,
    total: Number(snapshot.total) || 0,
    price: Number(snapshot.price) || 0,
    profit: Number(snapshot.profit) || 0,
    updatedAt: String(snapshot.updatedAt || "")
  };
}

function erpCanonicalizeCostSnapshotValue_(value) {
  if (Array.isArray(value)) return value.map(erpCanonicalizeCostSnapshotValue_);
  if (value && typeof value === "object") {
    var output = {};
    Object.keys(value).sort().forEach(function(key) {
      output[key] = erpCanonicalizeCostSnapshotValue_(value[key]);
    });
    return output;
  }
  return value;
}

function erpCostSheetSnapshotJson_(snapshot) {
  var normalized = erpNormalizeCostSheetSnapshot_(snapshot);
  return JSON.stringify(normalized ? erpCanonicalizeCostSnapshotValue_(normalized) : null);
}

function erpCostSheetSnapshotFromRow_(row) {
  if (!row) return null;
  var items = [];
  try { items = JSON.parse(String(row.itemsJson || "[]")); } catch (error) { items = []; }
  return erpNormalizeCostSheetSnapshot_({
    id: row.id, projectId: row.projectId, projectName: row.projectName, items: items,
    materialTotal: row.materialTotal, labor: row.labor, other: row.other, margin: row.margin,
    total: row.total, price: row.price, profit: row.profit, updatedAt: row.updatedAt
  });
}

function erpValidateCommercialDocumentsBeforeMerge_(ss, sheetName, incomingRows, incomingCostSheets) {
  if (!Array.isArray(incomingRows)) throw new Error("INVALID_COMMERCIAL_DOCUMENTS");
  var currentRows = erpReadSheetData_(ss, sheetName);
  var currentCostSheets = erpReadSheetData_(ss, "Cost_Sheets");
  (incomingCostSheets || []).forEach(function(sheet) {
    if (!sheet || !sheet.id) return;
    var copy = Object.assign({}, sheet);
    if (Array.isArray(sheet.items)) copy.itemsJson = JSON.stringify(sheet.items);
    var index = currentCostSheets.findIndex(function(existing) { return String(existing.id) === String(copy.id); });
    if (index >= 0) currentCostSheets[index] = copy; else currentCostSheets.push(copy);
  });
  var currentById = {};
  currentRows.forEach(function(row) { currentById[String(row.id || "")] = row; });
  incomingRows.forEach(function(row) {
    if (!row || !String(row.id || "").trim()) throw new Error("DOCUMENT_ID_REQUIRED");
    var existing = currentById[String(row.id)];
    var lines = Array.isArray(row.lines) ? row.lines : null;
    if (!lines) {
      try { lines = JSON.parse(String(row.linesJson || "[]")); } catch (parseError) { throw new Error("INVALID_COMMERCIAL_DOCUMENT_LINES"); }
    }
    var incomingLinesJson = JSON.stringify(lines);
    var existingLinesJson = String(existing && existing.linesJson || "");
    var snapshot = erpParseCostSheetSnapshotValue_(row.sourceCostSheetSnapshot || row.sourceCostSheetSnapshotJson);
    var existingSnapshot = erpParseCostSheetSnapshotValue_(existing && existing.sourceCostSheetSnapshotJson);
    var snapshotChanged = erpCostSheetSnapshotJson_(snapshot) !== erpCostSheetSnapshotJson_(existingSnapshot);
    if (existingSnapshot && !snapshot) throw new Error("COMMERCIAL_HPP_SNAPSHOT_IMMUTABLE");
    if (snapshot) {
      if (!String(snapshot.id || "").trim() || String(snapshot.projectId || "") !== String(row.projectId || "")) throw new Error("INVALID_COMMERCIAL_HPP_SNAPSHOT");
      if (existing && snapshotChanged && String(existing.status || "").toLowerCase() !== "draft") throw new Error("COMMERCIAL_HPP_SNAPSHOT_IMMUTABLE");
      if (!existingSnapshot || snapshotChanged) {
        var matchingCostSheet = currentCostSheets.find(function(sheet) {
          return String(sheet.id) === String(snapshot.id) && String(sheet.projectId) === String(snapshot.projectId);
        });
        var currentSnapshot = erpCostSheetSnapshotFromRow_(matchingCostSheet);
        if (!currentSnapshot || erpCostSheetSnapshotJson_(snapshot) !== erpCostSheetSnapshotJson_(currentSnapshot)) throw new Error("COMMERCIAL_HPP_SNAPSHOT_NOT_CURRENT");
      }
    }

    var financialFields = ["subtotal", "discount", "taxRate", "taxAmount", "total", "dpPercent"];
    var financialChanged = !existing || incomingLinesJson !== existingLinesJson || financialFields.some(function(field) {
      var oldValue = existing[field] === undefined || existing[field] === null ? "" : String(existing[field]);
      var newValue = row[field] === undefined || row[field] === null ? "" : String(row[field]);
      return oldValue !== newValue;
    });
    if (!financialChanged) return;
    if (!Array.isArray(lines) || !lines.length || lines.length > 500) throw new Error("INVALID_COMMERCIAL_DOCUMENT_LINES");
    var subtotalRaw = 0;
    lines.forEach(function(line) {
      if (!line || !String(line.name || "").trim()) throw new Error("COMMERCIAL_DOCUMENT_LINE_NAME_REQUIRED");
      if (!line || !String(line.unit || "").trim()) throw new Error("COMMERCIAL_DOCUMENT_LINE_UNIT_REQUIRED");
      var qty = Number(line.qty);
      var unitPrice = Number(line.unitPrice);
      if (!Number.isFinite(qty) || qty <= 0) throw new Error("INVALID_COMMERCIAL_DOCUMENT_QUANTITY");
      if (line.unitPrice === undefined || line.unitPrice === null || String(line.unitPrice).trim() === "" || !Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new Error("INVALID_COMMERCIAL_DOCUMENT_UNIT_PRICE");
      }
      var lineTotal = qty * unitPrice;
      if (!Number.isFinite(lineTotal)) throw new Error("INVALID_COMMERCIAL_DOCUMENT_LINE_TOTAL");
      subtotalRaw += lineTotal;
    });
    if (!Number.isFinite(subtotalRaw)) throw new Error("INVALID_COMMERCIAL_DOCUMENT_SUBTOTAL");
    var discount = row.discount === undefined || row.discount === null || row.discount === "" ? 0 : Number(row.discount);
    var taxRate = row.taxRate === undefined || row.taxRate === null || row.taxRate === "" ? 0 : Number(row.taxRate);
    var dpPercent = row.dpPercent === undefined || row.dpPercent === null || row.dpPercent === "" ? 50 : Number(row.dpPercent);
    if (!Number.isFinite(discount) || discount < 0) throw new Error("INVALID_COMMERCIAL_DOCUMENT_DISCOUNT");
    if (discount > subtotalRaw + 0.000001) throw new Error("COMMERCIAL_DISCOUNT_EXCEEDS_SUBTOTAL");
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) throw new Error("INVALID_COMMERCIAL_DOCUMENT_TAX_RATE");
    if (!Number.isFinite(dpPercent) || dpPercent < 1 || dpPercent > 99) throw new Error("INVALID_COMMERCIAL_DOCUMENT_DP_PERCENT");
    var expected = {
      subtotal: Math.round(subtotalRaw),
      discount: Math.round(discount),
      taxAmount: Math.round((subtotalRaw - discount) * taxRate / 100),
      total: Math.round(subtotalRaw - discount + Math.round((subtotalRaw - discount) * taxRate / 100))
    };
    Object.keys(expected).forEach(function(field) {
      var actual = Number(row[field]);
      if (!Number.isFinite(actual) || Math.round(actual) !== expected[field]) throw new Error("COMMERCIAL_DOCUMENT_TOTAL_MISMATCH_" + field.toUpperCase());
    });
  });
  return true;
}

function erpMergeCommercialQuotationsSafely_(ss, incomingQuotations, syncPrevalidated) {
  var lock = null;
  if (!syncPrevalidated) { lock = LockService.getScriptLock(); lock.waitLock(30000); }
  try {
    if (!syncPrevalidated) {
      erpValidateCommercialDocumentsBeforeMerge_(ss, "Commercial_Quotations", incomingQuotations);
      erpAssertUniqueCommercialDocumentNumbers_(ss, "Commercial_Quotations", incomingQuotations);
    }
    var normalized = (incomingQuotations || []).map(function(item) {
      var copy = Object.assign({}, item);
      copy.linesJson = JSON.stringify(item.lines || []);
      copy.sourceCostSheetSnapshotJson = JSON.stringify(item.sourceCostSheetSnapshot || null);
      return copy;
    });
    return erpMergeSheet_(ss, "Commercial_Quotations", normalized);
  } finally { if (lock) lock.releaseLock(); }
}


// Finance rows generated by invoice payments are derived from the immutable payment ledger.
function erpValidateFinanceBeforeMerge_(ss, incomingFinance) {
    var incoming = Array.isArray(incomingFinance) ? incomingFinance : [];
    var payments = erpReadSheetData_(ss, "Invoice_Payments");
    var existingFinanceRows = erpReadSheetData_(ss, "Finance");
    var paymentsByFinanceId = Object.create(null);
    var financeById = Object.create(null);
    existingFinanceRows.forEach(function(row) { financeById[String(row.id || "")] = row; });
    payments.forEach(function(payment) {
      var paymentId = String(payment.id || "").trim();
      if (!paymentId) return;
      var financeId = String(payment.financeId || ("QA-LAB-FIN-PAY-" + paymentId)).trim();
      if (financeId !== "QA-LAB-FIN-PAY-" + paymentId) throw new Error("PAYMENT_FINANCE_LINK_CONFLICT");
      if (paymentsByFinanceId[financeId]) throw new Error("DUPLICATE_PAYMENT_FINANCE_LINK");
      paymentsByFinanceId[financeId] = payment;
    });
    incoming.forEach(function(row) {
      var id = String(row && row.id || "").trim();
      if (!id) return;
      var isPaymentFinance = id.toUpperCase().indexOf("QA-LAB-FIN-PAY-") === 0 || Object.prototype.hasOwnProperty.call(paymentsByFinanceId, id);
      if (!isPaymentFinance) return;
      var payment = paymentsByFinanceId[id];
      if (!payment) throw new Error("PAYMENT_FINANCE_ORPHANED");
      var type = String(payment.paymentType || "").toLowerCase();
      var typeLabel = type === "dp" ? "DP" : type === "settlement" ? "Pelunasan" : "Cicilan";
      var invoiceNo = String(payment.invoiceNo || payment.invoiceId || "");
      var reference = String(payment.reference || "").trim();
      var expected = {
        date: String(payment.paymentDate || ""),
        type: "income",
        category: "Pembayaran Invoice",
        amount: Number(payment.amount),
        description: "Pembayaran invoice " + invoiceNo + " · " + typeLabel + (reference ? " · Ref " + reference : "")
      };
      var existing = financeById[id];
      if (existing && (
        String(existing.date) !== expected.date ||
        String(existing.type).toLowerCase() !== expected.type ||
        String(existing.category) !== expected.category ||
        Number(existing.amount) !== expected.amount ||
        String(existing.description) !== expected.description
      )) throw new Error("PAYMENT_FINANCE_CONFLICT");
      if (
        String(row.date) !== expected.date ||
        String(row.type).toLowerCase() !== expected.type ||
        String(row.category) !== expected.category ||
        Number(row.amount) !== expected.amount ||
        String(row.description) !== expected.description
      ) throw new Error("PAYMENT_FINANCE_LEDGER_IMMUTABLE");
    });
  return true;
}

function erpMergeFinanceSafely_(ss, incomingFinance, syncPrevalidated) {
  var lock = null;
  if (!syncPrevalidated) { lock = LockService.getScriptLock(); lock.waitLock(30000); }
  try {
    var incoming = Array.isArray(incomingFinance) ? incomingFinance : [];
    if (!syncPrevalidated) erpValidateFinanceBeforeMerge_(ss, incoming);
    return erpMergeSheet_(ss, "Finance", incoming);
  } finally { if (lock) lock.releaseLock(); }
}

function erpAssertUniqueInvoiceQuotationSources_(ss, incomingInvoices) {
  var currentRows = erpReadSheetData_(ss, "Invoices");
  var incoming = Array.isArray(incomingInvoices) ? incomingInvoices : [];
  var incomingIds = {};
  incoming.forEach(function(row) {
    if (row && row.id !== undefined && row.id !== null) incomingIds[String(row.id)] = true;
  });
  var currentBySource = {};
  currentRows.forEach(function(row) {
    var sourceId = String(row.sourceQuotationId || row.quotationId || "").trim();
    if (!sourceId) return;
    if (!currentBySource[sourceId]) currentBySource[sourceId] = [];
    currentBySource[sourceId].push(String(row.id));
  });
  var incomingBySource = {};
  incoming.forEach(function(row) {
    if (!row) return;
    var sourceId = String(row.sourceQuotationId || row.quotationId || "").trim();
    if (!sourceId) return;
    var id = String(row.id || "").trim();
    if (!id) throw new Error("DOCUMENT_ID_REQUIRED");
    if (incomingBySource[sourceId] && incomingBySource[sourceId] !== id) {
      throw new Error("DUPLICATE_QUOTATION_CONVERSION");
    }
    incomingBySource[sourceId] = id;
    var conflicts = (currentBySource[sourceId] || []).filter(function(existingId) {
      return existingId !== id && !incomingIds[existingId];
    });
    if (conflicts.length) throw new Error("DUPLICATE_QUOTATION_CONVERSION");
  });
  return true;
}

function erpMergeInvoicesSafely_(ss, incomingInvoices, syncPrevalidated) {
  var lock = null;
  if (!syncPrevalidated) { lock = LockService.getScriptLock(); lock.waitLock(30000); }
  try {
    if (!syncPrevalidated) {
      erpValidateCommercialDocumentsBeforeMerge_(ss, "Invoices", incomingInvoices);
      erpAssertUniqueCommercialDocumentNumbers_(ss, "Invoices", incomingInvoices);
      erpAssertUniqueInvoiceQuotationSources_(ss, incomingInvoices);
      erpAssertPaidInvoiceChangesAllowed_(ss, incomingInvoices);
    }
    var normalized = (incomingInvoices || []).map(function(item) {
      var copy = Object.assign({}, item);
      copy.linesJson = JSON.stringify(item.lines || []);
      return copy;
    });
    return erpMergeSheet_(ss, "Invoices", normalized);
  } finally { if (lock) lock.releaseLock(); }
}
// One shared rule for the Sales Order DP and full-settlement gate.
// Draft invoices remain payable because the current commercial workflow records confirmed DP against drafts.
function erpSummarizeSalesOrderPaymentLedger_(quotation, invoices, payments) {
  var quoteId = String(quotation && quotation.id || "").trim();
  var convertedInvoiceId = String(quotation && quotation.convertedInvoiceId || "").trim();
  var linkedInvoices = (Array.isArray(invoices) ? invoices : []).filter(function(invoice) {
    return String(invoice && (invoice.sourceQuotationId || invoice.quotationId) || "") === quoteId ||
      (convertedInvoiceId && String(invoice && invoice.id || "") === convertedInvoiceId);
  });
  var linkedInvoiceIds = Object.create(null);
  var invoiceIdCounts = Object.create(null);
  (Array.isArray(invoices) ? invoices : []).forEach(function(invoice) {
    var id = String(invoice && invoice.id || "").trim();
    if (id) invoiceIdCounts[id] = (invoiceIdCounts[id] || 0) + 1;
  });
  if (convertedInvoiceId) linkedInvoiceIds[convertedInvoiceId] = true;
  linkedInvoices.forEach(function(invoice) {
    var id = String(invoice && invoice.id || "").trim();
    if (!id) return;
    linkedInvoiceIds[id] = true;
  });

  var eligibleInvoiceIds = Object.create(null);
  var invoiceTotalsById = Object.create(null);
  var duplicateInvoiceIds = Object.create(null);
  var invoiceCount = 0;
  var invoiceTotal = 0;
  var invalidInvoiceCount = 0;
  var duplicateInvoiceCount = 0;
  var cancelledInvoiceCount = 0;
  var unknownInvoiceStatusCount = 0;
  var missingLinkedInvoiceCount = convertedInvoiceId && !invoiceIdCounts[convertedInvoiceId] ? 1 : 0;
  linkedInvoices.forEach(function(invoice) {
    var id = String(invoice && invoice.id || "").trim();
    if (!id) {
      invalidInvoiceCount += 1;
      return;
    }
    if (invoiceIdCounts[id] > 1) {
      if (!duplicateInvoiceIds[id]) {
        duplicateInvoiceIds[id] = true;
        duplicateInvoiceCount += 1;
      }
      return;
    }
    var status = String(invoice.status || "").trim().toLowerCase();
    if (status === "cancelled" || status === "canceled") {
      cancelledInvoiceCount += 1;
      return;
    }
    if (["draft", "sent", "partial", "paid", "unpaid"].indexOf(status) < 0) {
      unknownInvoiceStatusCount += 1;
      return;
    }
    var total = Number(invoice.total);
    if (!Number.isSafeInteger(total) || total <= 0 || !Number.isSafeInteger(invoiceTotal + total)) {
      invalidInvoiceCount += 1;
      return;
    }
    eligibleInvoiceIds[id] = true;
    invoiceTotalsById[id] = total;
    invoiceCount += 1;
    invoiceTotal += total;
  });

  var paymentRows = Array.isArray(payments) ? payments : [];
  var paymentIdCounts = Object.create(null);
  paymentRows.forEach(function(payment) {
    var id = String(payment && payment.id || "").trim();
    if (id) paymentIdCounts[id] = (paymentIdCounts[id] || 0) + 1;
  });
  var paid = 0;
  var paidTotalsByInvoice = Object.create(null);
  var invalidPaymentCount = 0;
  var duplicatePaymentCount = 0;
  var nonPayableInvoicePaymentCount = 0;
  paymentRows.forEach(function(payment) {
    var invoiceId = String(payment && payment.invoiceId || "").trim();
    if (!linkedInvoiceIds[invoiceId]) return;
    var paymentId = String(payment && payment.id || "").trim();
    var amount = Number(payment && payment.amount);
    if (!paymentId || !Number.isSafeInteger(amount) || amount <= 0) {
      invalidPaymentCount += 1;
      return;
    }
    if (paymentIdCounts[paymentId] > 1) {
      duplicatePaymentCount += 1;
      return;
    }
    if (!eligibleInvoiceIds[invoiceId]) {
      nonPayableInvoicePaymentCount += 1;
      return;
    }
    if (!Number.isSafeInteger(paid + amount)) {
      invalidPaymentCount += 1;
      return;
    }
    paid += amount;
    paidTotalsByInvoice[invoiceId] = (paidTotalsByInvoice[invoiceId] || 0) + amount;
  });
  var overpaidInvoiceCount = 0;
  Object.keys(eligibleInvoiceIds).forEach(function(invoiceId) {
    if ((paidTotalsByInvoice[invoiceId] || 0) > (invoiceTotalsById[invoiceId] || 0)) overpaidInvoiceCount += 1;
  });
  var ledgerVerified = !(
    invalidInvoiceCount || duplicateInvoiceCount || unknownInvoiceStatusCount ||
    missingLinkedInvoiceCount || invalidPaymentCount || duplicatePaymentCount ||
    nonPayableInvoicePaymentCount || overpaidInvoiceCount
  );
  return {
    invoiceCount: invoiceCount,
    invoiceTotal: invoiceTotal,
    paid: paid,
    ledgerVerified: ledgerVerified,
    ledgerIssueCount: invalidInvoiceCount + duplicateInvoiceCount + unknownInvoiceStatusCount +
      missingLinkedInvoiceCount + invalidPaymentCount + duplicatePaymentCount + nonPayableInvoicePaymentCount + overpaidInvoiceCount,
    invalidInvoiceCount: invalidInvoiceCount,
    duplicateInvoiceCount: duplicateInvoiceCount,
    cancelledInvoiceCount: cancelledInvoiceCount,
    unknownInvoiceStatusCount: unknownInvoiceStatusCount,
    missingLinkedInvoiceCount: missingLinkedInvoiceCount,
    invalidPaymentCount: invalidPaymentCount,
    duplicatePaymentCount: duplicatePaymentCount,
    nonPayableInvoicePaymentCount: nonPayableInvoicePaymentCount,
    overpaidInvoiceCount: overpaidInvoiceCount
  };
}

// Validasi server-side Sales Order: quotation approved, satu SO per quotation,
// transisi status terkendali, dan pelepasan produksi berdasarkan pembayaran DP terverifikasi.
function erpValidateSalesOrdersBeforeMerge_(ss, incomingOrders, incomingProjects, incomingCostSheets, incomingQuotations, incomingInvoices) {
  if (!Array.isArray(incomingOrders)) throw new Error("INVALID_SALES_ORDERS");
  erpEnsureSheet_(ss, "Sales_Orders", ERP_FIELD_MAP.Sales_Orders.headers);
  var existingOrders = erpReadSheetData_(ss, "Sales_Orders");
  var costSheets = erpReadSheetData_(ss, "Cost_Sheets");
  (incomingCostSheets || []).forEach(function(sheet) {
    if (!sheet || !sheet.id) return;
    var copy = Object.assign({}, sheet);
    if (Array.isArray(sheet.items)) copy.itemsJson = JSON.stringify(sheet.items);
    var index = costSheets.findIndex(function(existing) { return String(existing.id) === String(copy.id); });
    if (index >= 0) costSheets[index] = copy; else costSheets.push(copy);
  });
  var quotations = erpReadSheetData_(ss, "Commercial_Quotations");
  (incomingQuotations || []).forEach(function(row) {
    if (!row || !row.id) return;
    var copy = Object.assign({}, row);
    if (Array.isArray(row.lines)) copy.linesJson = JSON.stringify(row.lines);
    if (row.sourceCostSheetSnapshot) copy.sourceCostSheetSnapshotJson = JSON.stringify(row.sourceCostSheetSnapshot);
    var index = quotations.findIndex(function(existing) { return String(existing.id) === String(copy.id); });
    if (index >= 0) quotations[index] = copy; else quotations.push(copy);
  });
  var invoices = erpReadSheetData_(ss, "Invoices");
  (incomingInvoices || []).forEach(function(row) {
    if (!row || !row.id) return;
    var copy = Object.assign({}, row);
    if (Array.isArray(row.lines)) copy.linesJson = JSON.stringify(row.lines);
    var index = invoices.findIndex(function(existing) { return String(existing.id) === String(copy.id); });
    if (index >= 0) invoices[index] = copy; else invoices.push(copy);
  });
  var payments = erpReadSheetData_(ss, "Invoice_Payments");
  var projects = erpReadSheetData_(ss, "Projects");
  (incomingProjects || []).forEach(function(project) {
    if (!project || !project.id) return;
    var index = projects.findIndex(function(existing) { return String(existing.id) === String(project.id); });
    if (index >= 0) projects[index] = project; else projects.push(project);
  });
  var seenIds = {};
  var seenQuotes = {};
  var seenNumbers = {};
  var allowedStatuses = ["awaiting_dp","ready_production","in_production","quality_check","ready_delivery","delivered","closed","cancelled"];
  var transitions = {
    awaiting_dp:["ready_production","cancelled"],
    ready_production:["in_production","cancelled"],
    in_production:["quality_check"],
    quality_check:["in_production","ready_delivery"],
    ready_delivery:["delivered"],
    delivered:["closed"],
    closed:[],
    cancelled:[]
  };
  incomingOrders.forEach(function(order) {
    if (!order || !/^SO-[A-Za-z0-9_-]{8,100}$/.test(String(order.id || ""))) throw new Error("INVALID_SALES_ORDER_ID");
    var id = String(order.id);
    var quoteId = String(order.quotationId || "");
    if (!quoteId) throw new Error("SALES_ORDER_QUOTATION_REQUIRED");
    if (seenIds[id]) throw new Error("DUPLICATE_SALES_ORDER_ID");
    seenIds[id] = true;
    var quote = quotations.find(function(q) { return String(q.id) === quoteId; });
    if (!quote || String(quote.status || "").toLowerCase() !== "approved") throw new Error("SALES_ORDER_REQUIRES_APPROVED_QUOTATION");
    if (!/^SO-CSK-\d{4}-\d{5}$/.test(String(order.orderNo || ""))) throw new Error("INVALID_SALES_ORDER_NUMBER");
    if (seenNumbers[String(order.orderNo)]) throw new Error("DUPLICATE_SALES_ORDER_NUMBER");
    seenNumbers[String(order.orderNo)] = true;
    var projectId = String(order.projectId || "");
    if (!projectId || !projects.some(function(p) { return String(p.id) === projectId; })) throw new Error("SALES_ORDER_PROJECT_REQUIRED");
    var total = Math.round(Number(order.total));
    var dpPercent = Number(order.dpPercent);
    var dpRequired = Math.round(total * dpPercent / 100);
    if (!Number.isSafeInteger(total) || total <= 0 || !Number.isFinite(dpPercent) || dpPercent < 0 || dpPercent > 99) throw new Error("INVALID_SALES_ORDER_VALUE");
    if (Math.round(Number(order.dpRequiredAmount)) !== dpRequired) throw new Error("SALES_ORDER_DP_SNAPSHOT_MISMATCH");
    if (allowedStatuses.indexOf(String(order.status || "")) < 0) throw new Error("INVALID_SALES_ORDER_STATUS");
    var items = Array.isArray(order.items) ? order.items : [];
    if (!items.length || items.length > 500) throw new Error("INVALID_SALES_ORDER_ITEMS");
    var existing = existingOrders.find(function(x) { return String(x.id) === id; });
    var duplicate = existingOrders.find(function(x) { return String(x.quotationId) === quoteId && String(x.id) !== id; });
    if (duplicate) throw new Error("QUOTATION_ALREADY_HAS_SALES_ORDER");
    if (seenQuotes[quoteId] && seenQuotes[quoteId] !== id) throw new Error("DUPLICATE_SALES_ORDER_FOR_QUOTATION");
    seenQuotes[quoteId] = id;
    var itemsJson = JSON.stringify(items);
    var incomingHppSnapshot = erpParseCostSheetSnapshotValue_(order.sourceCostSheetSnapshot || order.sourceCostSheetSnapshotJson);
    var quotationLines = [];
    try { quotationLines = JSON.parse(quote.linesJson || "[]"); } catch (parseError) { quotationLines = []; }
    if (!Array.isArray(quotationLines)) quotationLines = [];
    if (!existing) {
      var expectedInitial = dpRequired > 0 ? "awaiting_dp" : "ready_production";
      if (String(order.status) !== expectedInitial) throw new Error("INVALID_INITIAL_SALES_ORDER_STATUS");
      if (String(order.quotationNo || "") !== String(quote.docNo || quote.id)) throw new Error("SALES_ORDER_QUOTATION_SNAPSHOT_MISMATCH");
      if (total !== Math.round(Number(quote.total)) || dpPercent !== Number(quote.dpPercent || 0)) throw new Error("SALES_ORDER_QUOTATION_VALUE_MISMATCH");
      if (itemsJson !== JSON.stringify(quotationLines)) throw new Error("SALES_ORDER_ITEMS_SNAPSHOT_MISMATCH");
      var quotationHppSnapshot = erpParseCostSheetSnapshotValue_(quote.sourceCostSheetSnapshotJson);
      var expectedHppSnapshot = quotationHppSnapshot || erpCostSheetSnapshotFromRow_(costSheets.find(function(sheet) { return String(sheet.projectId) === projectId; }));
      if (erpCostSheetSnapshotJson_(incomingHppSnapshot) !== erpCostSheetSnapshotJson_(expectedHppSnapshot)) throw new Error("SALES_ORDER_HPP_SNAPSHOT_MISMATCH");
    } else {
      var currentItems = String(existing.itemsJson || "[]");
      var existingHppSnapshot = erpParseCostSheetSnapshotValue_(existing.sourceCostSheetSnapshotJson);
      var immutableChanged = String(existing.quotationId) !== quoteId ||
        String(existing.orderNo) !== String(order.orderNo) ||
        String(existing.projectId) !== projectId ||
        Math.round(Number(existing.total)) !== total ||
        Number(existing.dpPercent) !== dpPercent ||
        Math.round(Number(existing.dpRequiredAmount)) !== dpRequired ||
        String(existing.orderDate) !== String(order.orderDate) ||
        currentItems !== itemsJson ||
        erpCostSheetSnapshotJson_(existingHppSnapshot) !== erpCostSheetSnapshotJson_(incomingHppSnapshot);
      if (immutableChanged) throw new Error("SALES_ORDER_SNAPSHOT_IMMUTABLE");
      if (String(existing.status) !== String(order.status)) {
        var nextAllowed = transitions[String(existing.status)] || [];
        if (nextAllowed.indexOf(String(order.status)) < 0) throw new Error("INVALID_SALES_ORDER_STATUS_TRANSITION");
      }
    }
    var status = String(order.status);
    var paymentLedger = erpSummarizeSalesOrderPaymentLedger_(quote, invoices, payments);
    var paid = paymentLedger.paid;
    var invoiceTotal = paymentLedger.invoiceTotal;
    if (status !== "awaiting_dp" && status !== "cancelled" && !paymentLedger.ledgerVerified) {
      throw new Error("SALES_ORDER_PAYMENT_LEDGER_INVALID");
    }
    if (status !== "awaiting_dp" && status !== "cancelled" && paid < dpRequired) throw new Error("SALES_ORDER_DP_NOT_VERIFIED");
    if (status === "closed" && (invoiceTotal <= 0 || paid < invoiceTotal)) throw new Error("SALES_ORDER_CANNOT_CLOSE_WITH_UNPAID_INVOICE");
    if (status === "in_production" && String(existing && existing.status || "") !== "in_production") {
      var productionSnapshot = incomingHppSnapshot || erpParseCostSheetSnapshotValue_(existing && existing.sourceCostSheetSnapshotJson);
      var productionItems = productionSnapshot && Array.isArray(productionSnapshot.items) ? productionSnapshot.items : [];
      var requiredMaterialIds = Object.create(null);
      productionItems.forEach(function(item) {
        if (!item || item.serviceId || item.itemType === "service") return;
        if (item.itemType === "material" && !item.materialId) throw new Error("SALES_ORDER_HPP_MATERIAL_ID_REQUIRED");
        if (item.materialId) requiredMaterialIds[String(item.materialId)] = true;
      });
      var requiredMaterialKeys = Object.keys(requiredMaterialIds);
      if (requiredMaterialKeys.length) {
        erpEnsureSheet_(ss, "Inventory_Reservations", ERP_FIELD_MAP.Inventory_Reservations.headers);
        var activeReservationRows = erpReadSheetData_(ss, "Inventory_Reservations").filter(function(row) {
          return String(row.salesOrderId || "") === id && ["active","consumed"].indexOf(String(row.status || "")) >= 0;
        });
        var activeMaterialIds = Object.create(null);
        activeReservationRows.forEach(function(row) { activeMaterialIds[String(row.materialId || "")] = true; });
        if (requiredMaterialKeys.some(function(materialId) { return !activeMaterialIds[materialId]; })) {
          throw new Error("SALES_ORDER_STOCK_RESERVATION_REQUIRED");
        }
      }
    }
  });
  return true;
}

// Resolve linked PO suppliers from the Owner-only Supplier Master.
// Legacy free-text supplier names remain supported; linked supplier names are server-owned.
function erpValidatePurchaseOrderSuppliersBeforeMerge_(incomingPurchaseOrders, supplierRows, existingPurchaseOrders) {
  if (!Array.isArray(incomingPurchaseOrders)) throw new Error("INVALID_PURCHASE_ORDERS");
  var suppliersById = Object.create(null);
  var existingById = Object.create(null);
  (Array.isArray(supplierRows) ? supplierRows : []).forEach(function(supplier) {
    if (supplier && supplier.id) suppliersById[String(supplier.id)] = supplier;
  });
  (Array.isArray(existingPurchaseOrders) ? existingPurchaseOrders : []).forEach(function(po) {
    if (po && po.id) existingById[String(po.id)] = po;
  });
  incomingPurchaseOrders.forEach(function(po) {
    if (!po || typeof po !== "object" || Array.isArray(po)) throw new Error("INVALID_PURCHASE_ORDER");
    var id = String(po.id || "").trim();
    if (!id) throw new Error("PURCHASE_ORDER_ID_REQUIRED");
    var existing = existingById[id];
    var supplierId = String(po.supplierId || "").trim();
    var priorSupplierId = String(existing && existing.supplierId || "").trim();
    if (priorSupplierId && supplierId && supplierId !== priorSupplierId) {
      throw new Error("PURCHASE_ORDER_SUPPLIER_IMMUTABLE");
    }
    if (priorSupplierId && !supplierId) supplierId = priorSupplierId;
    if (supplierId) {
      if (!/^QA-LAB-SUP-[A-Z0-9][A-Z0-9_-]{0,80}$/.test(supplierId)) {
        throw new Error("PURCHASE_ORDER_SUPPLIER_ID_INVALID");
      }
      var supplier = suppliersById[supplierId];
      if (!supplier) throw new Error("PURCHASE_ORDER_SUPPLIER_NOT_FOUND");
      var supplierStatus = String(supplier.verificationStatus || "candidate").trim().toLowerCase();
      var isExistingLink = priorSupplierId === supplierId;
      if (!isExistingLink && supplierStatus !== "verified") {
        throw new Error(supplierStatus === "inactive"
          ? "PURCHASE_ORDER_SUPPLIER_INACTIVE"
          : "PURCHASE_ORDER_SUPPLIER_NOT_VERIFIED");
      }
      var canonicalName = String(supplier.displayName || supplier.legalName || "").trim();
      if (!canonicalName) throw new Error("PURCHASE_ORDER_SUPPLIER_NAME_REQUIRED");
      po.supplierId = supplierId;
      po.supplier = canonicalName;
      return;
    }
    var manualSupplier = String(po.supplier || "").trim();
    if (!manualSupplier || manualSupplier.length > 180 || /^\s*[=+\-@]/.test(manualSupplier)) {
      throw new Error("PURCHASE_ORDER_SUPPLIER_INVALID");
    }
    po.supplierId = "";
    po.supplier = manualSupplier;
  });
  return true;
}

// PO cannot be marked received until every ordered material quantity has a matching
// receipt in the append-only inventory ledger. A PO with any receipt cannot be cancelled.
function erpValidatePurchaseOrderReceiptStatuses_(ss, incomingPurchaseOrders, incomingTransactions, incomingSuppliers) {
  if (!Array.isArray(incomingPurchaseOrders)) return true;
  var currentPOs = erpReadSheetData_(ss, "Purchase_Orders");
  var supplierRows = erpReadSheetData_(ss, "Suppliers").concat(Array.isArray(incomingSuppliers) ? incomingSuppliers : []);
  erpValidatePurchaseOrderSuppliersBeforeMerge_(incomingPurchaseOrders, supplierRows, currentPOs);
  var transactions = erpReadSheetData_(ss, "Inventory_Transactions");
  var incomingTx = Array.isArray(incomingTransactions) ? incomingTransactions : [];
  var txMap = {};
  transactions.concat(incomingTx).forEach(function(tx) { if (tx && tx.id) txMap[String(tx.id)] = tx; });
  var ledger = Object.keys(txMap).map(function(id) { return txMap[id]; });
  incomingPurchaseOrders.forEach(function(incomingPO) {
    var status = String(incomingPO.status || "").toLowerCase();
    var poId = String(incomingPO.id || "");
    if (!poId) throw new Error("PURCHASE_ORDER_ID_REQUIRED");
    var existing = currentPOs.find(function(po) { return String(po.id) === poId; });
    var items = Array.isArray(incomingPO.items) ? incomingPO.items : [];
    if (!items.length) {
      try { items = JSON.parse(incomingPO.itemsJson || (existing && existing.itemsJson) || "[]"); } catch (parseError) { items = []; }
    }
    var received = ledger.filter(function(tx) { return String(tx.purchaseOrderId || "") === poId && String(tx.movement) === "receipt"; });
    if (status === "cancelled" && received.length) throw new Error("PURCHASE_ORDER_CANNOT_CANCEL_AFTER_RECEIPT");
    var existingVersion = Number(existing && existing.inventoryControlVersion || 0);
    var incomingVersion = Number(incomingPO.inventoryControlVersion || existingVersion || 0);
    if (status === "received" && incomingVersion >= 1) {
      if (!items.length) throw new Error("PURCHASE_ORDER_RECEIPT_INCOMPLETE");
      var expected = {};
      items.forEach(function(item) {
        var materialId = String(item.materialId || "");
        expected[materialId] = (expected[materialId] || 0) + Math.max(0,Number(item.qty) || 0) * (item.purchaseUnit ? (Number(item.conversionFactor) || 0) : 1);
        if (item.purchaseUnit && (!Number.isFinite(Number(item.conversionFactor)) || Number(item.conversionFactor) <= 0)) throw new Error("PURCHASE_ORDER_CONVERSION_INVALID");
      });
      Object.keys(expected).forEach(function(materialId) {
        var actual = received.filter(function(tx) { return String(tx.materialId) === materialId; })
          .reduce(function(sum,tx) { return sum + Math.max(0,Number(tx.qty) || 0); },0);
        if (actual + 0.000001 < expected[materialId]) throw new Error("PURCHASE_ORDER_RECEIPT_INCOMPLETE");
      });
    }
  });
  return true;
}

// Resolve linked Material Master suppliers from the Owner-only Supplier Master.
// Existing free-text supplier names remain valid for legacy and manually sourced prices.
function erpValidateMaterialSuppliersBeforeMerge_(incomingMaterials, supplierRows, existingMaterials) {
  if (!Array.isArray(incomingMaterials)) throw new Error("INVALID_MATERIALS");
  var suppliersById = Object.create(null);
  var existingById = Object.create(null);
  (Array.isArray(supplierRows) ? supplierRows : []).forEach(function(supplier) {
    if (supplier && supplier.id) suppliersById[String(supplier.id)] = supplier;
  });
  (Array.isArray(existingMaterials) ? existingMaterials : []).forEach(function(material) {
    if (material && material.id) existingById[String(material.id)] = material;
  });
  incomingMaterials.forEach(function(material) {
    if (!material || typeof material !== "object" || Array.isArray(material)) throw new Error("INVALID_MATERIAL");
    var id = String(material.id || "").trim();
    if (!id) throw new Error("MATERIAL_ID_REQUIRED");
    var existing = existingById[id];
    var supplierId = String(material.supplierId || "").trim();
    var priorSupplierId = String(existing && existing.supplierId || "").trim();
    if (priorSupplierId && !supplierId) supplierId = priorSupplierId;
    if (supplierId) {
      if (!/^QA-LAB-SUP-[A-Z0-9][A-Z0-9_-]{0,80}$/.test(supplierId)) {
        throw new Error("MATERIAL_SUPPLIER_ID_INVALID");
      }
      var supplier = suppliersById[supplierId];
      if (!supplier) throw new Error("MATERIAL_SUPPLIER_NOT_FOUND");
      var supplierStatus = String(supplier.verificationStatus || "candidate").trim().toLowerCase();
      var isExistingLink = priorSupplierId === supplierId;
      if (priorSupplierId && supplierId !== priorSupplierId) {
        var sourceChanged = String(material.priceSource || "").trim() !== String(existing && existing.priceSource || "").trim();
        var dateChanged = String(material.priceDate || "").trim() !== String(existing && existing.priceDate || "").trim();
        if (!sourceChanged && !dateChanged) throw new Error("MATERIAL_SUPPLIER_CHANGE_REQUIRES_NEW_PRICE_PROVENANCE");
      }
      if (!isExistingLink && supplierStatus !== "verified") {
        throw new Error(supplierStatus === "inactive"
          ? "MATERIAL_SUPPLIER_INACTIVE"
          : "MATERIAL_SUPPLIER_NOT_VERIFIED");
      }
      var canonicalName = String(supplier.displayName || supplier.legalName || "").trim();
      if (!canonicalName) throw new Error("MATERIAL_SUPPLIER_NAME_REQUIRED");
      material.supplierId = supplierId;
      material.supplierName = canonicalName;
      return;
    }
    var manualSupplier = String(material.supplierName || "").trim();
    if (manualSupplier.length > 180 || /^\s*[=+\-@]/.test(manualSupplier)) {
      throw new Error("MATERIAL_SUPPLIER_INVALID");
    }
    var priceSource = String(material.priceSource || "").trim();
    if (priceSource.length > 500 || /^\s*[=+\-@]/.test(priceSource)) {
      throw new Error("MATERIAL_PRICE_SOURCE_INVALID");
    }
    material.supplierId = "";
    material.supplierName = manualSupplier;
    material.priceSource = priceSource;
  });
  return true;
}

// Validate the Material Master before any cloud upsert. Draft templates may carry no price,
// while active purchasable SKUs must have a traceable supplier price and a consistent conversion.
function erpValidateMaterialsBeforeMerge_(ss, incomingMaterials, incomingSuppliers) {
  if (!Array.isArray(incomingMaterials)) return true;
  var existingMaterials = erpReadSheetData_(ss, "Materials");
  var supplierRows = erpReadSheetData_(ss, "Suppliers").concat(Array.isArray(incomingSuppliers) ? incomingSuppliers : []);
  erpValidateMaterialSuppliersBeforeMerge_(incomingMaterials, supplierRows, existingMaterials);
  var seenSku = {};
  var existingSkuOwner = {};
  existingMaterials.forEach(function(existingMaterial) {
    var existingSku = String(existingMaterial.sku || "").trim().toUpperCase();
    if (existingSku) existingSkuOwner[existingSku] = String(existingMaterial.id || "");
  });
  incomingMaterials.forEach(function(material) {
    if (!material || !String(material.id || "").trim()) throw new Error("MATERIAL_ID_REQUIRED");
    var sku = String(material.sku || "").trim().toUpperCase();
    if (sku) {
      if (seenSku[sku]) throw new Error("DUPLICATE_MATERIAL_SKU");
      if (existingSkuOwner[sku] && existingSkuOwner[sku] !== String(material.id)) throw new Error("DUPLICATE_MATERIAL_SKU");
      seenSku[sku] = true;
    }
    var status = String(material.status || "").toLowerCase();
    if (status !== "active" || !sku || sku.indexOf("MAT-MANUAL-") === 0 || !String(material.purchaseUnit || "").trim()) return;
    var unit = String(material.unit || "").trim();
    var purchaseUnit = String(material.purchaseUnit || "").trim();
    var factor = Number(material.conversionFactor);
    var purchasePrice = Number(material.purchasePrice);
    var usagePrice = Number(material.unitPrice);
    if (!String(material.name || "").trim() || !String(material.category || "").trim() || !unit || !purchaseUnit) throw new Error("ACTIVE_MATERIAL_SPECIFICATION_REQUIRED");
    if (!Number.isFinite(factor) || factor <= 0) throw new Error("ACTIVE_MATERIAL_CONVERSION_INVALID");
    if (!Number.isFinite(purchasePrice) || purchasePrice <= 0 || !Number.isFinite(usagePrice) || usagePrice <= 0) throw new Error("ACTIVE_MATERIAL_PRICE_REQUIRED");
    var wasteRate = Number(material.wasteRate || 0);
    if (!Number.isFinite(wasteRate) || wasteRate < 0 || wasteRate > 100) throw new Error("ACTIVE_MATERIAL_WASTE_RATE_INVALID");
    var expectedUsagePrice = (purchasePrice / factor) * (1 + wasteRate / 100);
    if (Math.abs(usagePrice - expectedUsagePrice) > Math.max(0.01, expectedUsagePrice * 0.000001)) throw new Error("ACTIVE_MATERIAL_USAGE_PRICE_MISMATCH");
    if (!String(material.supplierName || "").trim() || !String(material.priceSource || "").trim()) throw new Error("ACTIVE_MATERIAL_PRICE_SOURCE_REQUIRED");
    var priceDate = String(material.priceDate || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(priceDate)) throw new Error("ACTIVE_MATERIAL_PRICE_DATE_REQUIRED");
    var parsedDate = new Date(priceDate + "T00:00:00Z");
    if (isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== priceDate) throw new Error("ACTIVE_MATERIAL_PRICE_DATE_INVALID");
  });
  return true;
}

// Atomic stock reservation: all material lines succeed or none are written.
function erpReserveSalesOrderStock_(ss, salesOrderId, identity) {
  if (!identity || identity.role !== "owner") throw new Error("FORBIDDEN_STOCK_RESERVATION");
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    erpEnsureSheet_(ss, "Inventory_Reservations", ERP_FIELD_MAP.Inventory_Reservations.headers);
    erpEnsureAllHeaders_(ss, "Inventory_Reservations");
    var orders = erpReadSheetData_(ss, "Sales_Orders");
    var order = orders.find(function(row) { return String(row.id) === String(salesOrderId); });
    if (!order) throw new Error("SALES_ORDER_NOT_FOUND");
    var reservations = erpReadSheetData_(ss, "Inventory_Reservations");
    var existing = reservations.filter(function(row) { return String(row.salesOrderId) === String(salesOrderId) && String(row.status) === "active"; });
    if (existing.length) return { status: "already_reserved", salesOrderId: salesOrderId, reservations: existing };
    if (String(order.status || "").toLowerCase() !== "ready_production") throw new Error("SALES_ORDER_NOT_READY_FOR_RESERVATION");
    var snapshot = erpParseCostSheetSnapshotValue_(order.sourceCostSheetSnapshotJson);
    if (!snapshot || !Array.isArray(snapshot.items) || !snapshot.items.length) throw new Error("SALES_ORDER_HPP_SNAPSHOT_REQUIRED");
    var validationOrder = Object.assign({}, order);
    try { validationOrder.items = JSON.parse(order.itemsJson || "[]"); } catch (e) { validationOrder.items = []; }
    validationOrder.sourceCostSheetSnapshot = snapshot;
    erpValidateSalesOrdersBeforeMerge_(ss, [validationOrder]);
    var materials = erpReadSheetData_(ss, "Materials");
    erpEnsureSheet_(ss, "Inventory_Transactions", ERP_FIELD_MAP.Inventory_Transactions.headers);
    erpEnsureAllHeaders_(ss, "Inventory_Transactions");
    var ledger = erpReadSheetData_(ss, "Inventory_Transactions");
    var materialMap = {};
    materials.forEach(function(m) { materialMap[String(m.id)] = m; });
    var direction = {opening:1,receipt:1,return:1,issue:-1,adjustment_in:1,adjustment_out:-1};
    var balances = {};
    ledger.slice().sort(function(a,b) {
      var d = String(a.date || "").localeCompare(String(b.date || ""));
      return d || String(a.createdAt || "").localeCompare(String(b.createdAt || "")) || String(a.id || "").localeCompare(String(b.id || ""));
    }).forEach(function(tx) {
      var key = String(tx.materialId || "");
      balances[key] = Number(balances[key] || 0) + Number(tx.qty || 0) * Number(direction[tx.movement] || 0);
    });
    var reserved = {};
    var terminalOrders = {};
    orders.forEach(function(row) {
      if (["cancelled","delivered","closed"].indexOf(String(row.status || "").toLowerCase()) >= 0) {
        terminalOrders[String(row.id || "")] = true;
      }
    });
    reservations.filter(function(row) {
      return ["active","consumed"].indexOf(String(row.status)) >= 0 && !terminalOrders[String(row.salesOrderId || "")];
    }).forEach(function(row) {
      var key = String(row.materialId || "");
      var netIssued = ledger.filter(function(tx) {
        return String(tx.reservationId || "") === String(row.id || "");
      }).reduce(function(sum, tx) {
        if (String(tx.movement) === "issue") return sum + Math.max(0, Number(tx.qty) || 0);
        if (String(tx.movement) === "return") return sum - Math.max(0, Number(tx.qty) || 0);
        return sum;
      }, 0);
      var remaining = Math.max(0, Number(row.qty || 0) - Math.max(0, netIssued));
      reserved[key] = Number(reserved[key] || 0) + remaining;
    });
    var required = {};
    snapshot.items.forEach(function(item, index) {
      if (item.serviceId || item.itemType === "service") return;
      if (!item.materialId) throw new Error("RESERVATION_MATERIAL_ID_REQUIRED:" + String(item.name || index + 1));
      var material = materialMap[String(item.materialId)];
      if (!material) throw new Error("RESERVATION_MATERIAL_NOT_FOUND:" + String(item.name || index + 1));
      if (String(material.status || "active").toLowerCase() !== "active") throw new Error("RESERVATION_MATERIAL_NOT_ACTIVE:" + String(material.name || item.name || ""));
      var qty = Number(item.qty), unit = String(item.unit || "").trim().toLowerCase();
      if (!Number.isFinite(qty) || qty <= 0) throw new Error("RESERVATION_INVALID_HPP_QUANTITY");
      var hasMaterialSnapshot = item.materialSnapshot && typeof item.materialSnapshot === "object";
      var ms = hasMaterialSnapshot ? item.materialSnapshot : {};
      var stockUnit = String(ms.unit || material.unit || "").trim();
      var purchaseUnit = String(ms.purchaseUnit || material.purchaseUnit || "").trim();
      var stockQty;
      if (unit === stockUnit.toLowerCase()) stockQty = qty;
      else if (unit === purchaseUnit.toLowerCase()) {
        var factor = Object.prototype.hasOwnProperty.call(ms, "conversionFactor") ? Number(ms.conversionFactor) : Number(material.conversionFactor);
        if (!Number.isFinite(factor) || factor <= 0) throw new Error("RESERVATION_INVALID_CONVERSION_FACTOR");
        stockQty = qty * factor;
      } else throw new Error("RESERVATION_UNIT_MISMATCH:" + String(material.name || item.name || ""));
      var wasteRate = hasMaterialSnapshot && Object.prototype.hasOwnProperty.call(ms, "wasteRate") ? Number(ms.wasteRate) : (hasMaterialSnapshot ? 0 : Number(material.wasteRate || 0));
      if (!Number.isFinite(wasteRate) || wasteRate < 0 || wasteRate > 100) throw new Error("RESERVATION_WASTE_RATE_INVALID");
      stockQty *= 1 + wasteRate / 100;
      var key = String(material.id);
      if (!required[key]) required[key] = { material: material, qty: 0 };
      required[key].qty += stockQty;
    });
    var allKeys = Object.keys(required);
    allKeys.forEach(function(key) {
      var netIssued = ledger.filter(function(tx) {
        return ["issue","return"].indexOf(String(tx.movement)) >= 0 &&
          String(tx.salesOrderId || "") === String(salesOrderId) &&
          String(tx.materialId || "") === String(key);
      }).reduce(function(sum, tx) {
        if (String(tx.movement) === "issue") return sum + Math.max(0, Number(tx.qty) || 0);
        return sum - Math.max(0, Number(tx.qty) || 0);
      }, 0);
      var alreadyIssued = Math.max(0, netIssued);
      required[key].qty = Math.max(0, required[key].qty - alreadyIssued);
    });
    var keys = allKeys.filter(function(key) { return required[key].qty > 0.000001; });
    if (!allKeys.length) throw new Error("SALES_ORDER_HPP_HAS_NO_MATERIALS");
    if (!keys.length) throw new Error("SALES_ORDER_HPP_MATERIALS_ALREADY_ISSUED");
    var shortages = [];
    keys.forEach(function(key) {
      var available = Number(balances[key] || 0) - Number(reserved[key] || 0);
      var need = required[key].qty;
      if (available + 0.000001 < need) shortages.push({ materialId: key, materialName: required[key].material.name, required: need, available: Math.max(0, available), shortage: Math.max(0, need - available), unit: required[key].material.unit });
    });
    if (shortages.length) {
      var err = new Error("RESERVATION_STOCK_INSUFFICIENT");
      err.details = shortages;
      throw err;
    }
    var now = new Date().toISOString(), year = now.slice(0,4);
    var prefix = "RSV-CSK-" + year + "-";
    var maxNo = reservations.reduce(function(max,row) {
      var match = new RegExp("^" + prefix + "(\\d+)$").exec(String(row.reservationNo || ""));
      return match ? Math.max(max, Number(match[1]) || 0) : max;
    }, 0);
    var rows = keys.map(function(key, index) {
      var material = required[key].material;
      return {
        id: "QA-LAB-RSV-" + String(salesOrderId).replace(/[^A-Za-z0-9_-]/g,"_").slice(0,35) + "-" + String(key).replace(/[^A-Za-z0-9_-]/g,"_").slice(0,35) + "-" + String(maxNo + index + 1).padStart(5,"0"),
        reservationNo: prefix + String(maxNo + index + 1).padStart(5,"0"),
        salesOrderId: String(order.id), orderNo: String(order.orderNo || ""), projectId: String(order.projectId || ""),
        projectName: String(order.projectName || ""), materialId: String(key), materialName: String(material.name || ""),
        qty: required[key].qty, unit: String(material.unit || ""), status: "active", createdAt: now,
        createdBy: String(identity.email || "owner"), releasedAt: "", releaseReason: ""
      };
    });
    var sheet = ss.getSheetByName("Inventory_Reservations");
    var values = rows.map(function(row) { return erpRecordToRow_("Inventory_Reservations", row); });
    if (values.length) sheet.getRange(sheet.getLastRow() + 1, 1, values.length, ERP_FIELD_MAP.Inventory_Reservations.headers.length).setValues(values);
    return { status: "reserved", salesOrderId: salesOrderId, reservations: rows };
  } finally {
    lock.releaseLock();
  }
}

function erpReleaseSalesOrderReservationRows_(ss, salesOrderId, reason, identity) {
  if (!identity || identity.role !== "owner") throw new Error("FORBIDDEN_STOCK_RESERVATION");
  if (!String(reason || "").trim()) throw new Error("RESERVATION_RELEASE_REASON_REQUIRED");
  if (String(reason).length > 200) throw new Error("RESERVATION_RELEASE_REASON_TOO_LONG");
  erpEnsureSheet_(ss, "Inventory_Reservations", ERP_FIELD_MAP.Inventory_Reservations.headers);
  erpEnsureAllHeaders_(ss, "Inventory_Reservations");
  var sheet = ss.getSheetByName("Inventory_Reservations");
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var statusCol = headers.findIndex(function(h){ return String(h).toLowerCase() === "status"; });
  var releasedCol = headers.findIndex(function(h){ return String(h).toLowerCase() === "releasedat"; });
  var reasonCol = headers.findIndex(function(h){ return String(h).toLowerCase() === "releasereason"; });
  var idCol = headers.findIndex(function(h){ return String(h).toLowerCase() === "salesorderid"; });
  if ([statusCol,releasedCol,reasonCol,idCol].some(function(x){return x < 0;})) throw new Error("RESERVATION_SCHEMA_INVALID");
  var now = new Date().toISOString(), changed = 0;
  if (sheet.getLastRow() > 1) {
    var values = sheet.getRange(2,1,sheet.getLastRow()-1,sheet.getLastColumn()).getValues();
    values.forEach(function(row,index) {
      if (String(row[idCol]) === String(salesOrderId) && String(row[statusCol]) === "active") {
        var rowNo = index + 2;
        sheet.getRange(rowNo,statusCol+1).setValue("released");
        sheet.getRange(rowNo,releasedCol+1).setValue(now);
        sheet.getRange(rowNo,reasonCol+1).setValue(String(reason).slice(0,200));
        changed++;
      }
    });
  }
  return { status: changed ? "released" : "not_active", salesOrderId: salesOrderId, releasedLines: changed };
}

function erpReleaseTerminalSalesOrderReservations_(ss, incomingOrders, identity, lockAlreadyHeld) {
  // Merge persisted orders with this sync's incoming snapshot. This also repairs
  // stale reservations when a prior status update was saved but release was skipped.
  var ordersById = {};
  erpReadSheetData_(ss, "Sales_Orders").forEach(function(order) {
    if (order && order.id) ordersById[String(order.id)] = order;
  });
  (Array.isArray(incomingOrders) ? incomingOrders : []).forEach(function(order) {
    if (order && order.id) ordersById[String(order.id)] = order;
  });
  var released = 0;
  Object.keys(ordersById).forEach(function(id) {
    var order = ordersById[id];
    var status = String(order && order.status || "").toLowerCase();
    if (["cancelled", "delivered", "closed"].indexOf(status) < 0) return;
    var reason = "Otomatis dilepas karena Sales Order berstatus " + status;
    var result = lockAlreadyHeld
      ? erpReleaseSalesOrderReservationRows_(ss, id, reason, identity)
      : erpReleaseSalesOrderReservation_(ss, id, reason, identity);
    released += Number(result.releasedLines || 0);
  });
  return released;
}

function erpReleaseSalesOrderReservation_(ss, salesOrderId, reason, identity) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return erpReleaseSalesOrderReservationRows_(ss, salesOrderId, reason, identity);
  } finally {
    lock.releaseLock();
  }
}

// Inventory ledger is append-only. Every stock movement is checked against master data
// and the full dated ledger before any new row is merged.
var ERP_INVENTORY_TRANSACTION_ID_PATTERN_ = /^(?:QA-LAB-|TEST-)ITX-[A-Za-z0-9_-]{8,100}$/;

function erpValidateInventoryTransactionsBeforeMerge_(ss, incomingTransactions, incomingPurchaseOrders, incomingSalesOrders, incomingMaterials, incomingProjects) {
  if (!Array.isArray(incomingTransactions)) throw new Error("INVALID_INVENTORY_TRANSACTIONS");
  erpEnsureSheet_(ss, "Inventory_Transactions", ERP_FIELD_MAP.Inventory_Transactions.headers);
  erpEnsureAllHeaders_(ss, "Inventory_Transactions");
  erpEnsureSheet_(ss, "Inventory_Reservations", ERP_FIELD_MAP.Inventory_Reservations.headers);
  erpEnsureAllHeaders_(ss, "Inventory_Reservations");
  var existing = erpReadSheetData_(ss, "Inventory_Transactions");
  var materials = erpReadSheetData_(ss, "Materials");
  // Include materials being created/updated in this same sync batch. Inventory opening
  // balances and PO receipts for a newly added SKU must validate before any Sheet write.
  (incomingMaterials || []).forEach(function(incomingMaterial) {
    if (!incomingMaterial || !incomingMaterial.id) return;
    var materialIndex = materials.findIndex(function(row) { return String(row.id) === String(incomingMaterial.id); });
    if (materialIndex >= 0) materials[materialIndex] = incomingMaterial;
    else materials.push(incomingMaterial);
  });
  var projects = erpReadSheetData_(ss, "Projects");
  (incomingProjects || []).forEach(function(project) {
    if (!project || !project.id) return;
    var index = projects.findIndex(function(existing) { return String(existing.id) === String(project.id); });
    if (index >= 0) projects[index] = project; else projects.push(project);
  });
  var purchaseOrders = erpReadSheetData_(ss, "Purchase_Orders");
  var salesOrders = erpReadSheetData_(ss, "Sales_Orders");
  var salesOrderById = {};
  salesOrders.forEach(function(order) { salesOrderById[String(order.id || "")] = order; });
  (incomingSalesOrders || []).forEach(function(order) {
    if (order && order.id) salesOrderById[String(order.id)] = order;
  });
  var terminalSalesOrders = {};
  Object.keys(salesOrderById).forEach(function(id) {
    var order = salesOrderById[id];
    if (order && ["cancelled","delivered","closed"].indexOf(String(order.status || "").toLowerCase()) >= 0) {
      terminalSalesOrders[id] = true;
    }
  });
  var activeReservations = erpReadSheetData_(ss, "Inventory_Reservations").filter(function(row) {
    return ["active","consumed"].indexOf(String(row.status)) >= 0 && !terminalSalesOrders[String(row.salesOrderId || "")];
  });
  var reservationRemainingById = {};
  var reservedByMaterial = {};
  activeReservations.forEach(function(row) {
    var materialId = String(row.materialId || "");
    var key = String(row.id || "");
    var netIssued = existing.filter(function(tx) {
      return String(tx.reservationId || "") === key;
    }).reduce(function(sum, tx) {
      if (String(tx.movement) === "issue") return sum + Math.max(0, Number(tx.qty) || 0);
      if (String(tx.movement) === "return") return sum - Math.max(0, Number(tx.qty) || 0);
      return sum;
    }, 0);
    var remaining = Math.max(0, Number(row.qty || 0) - Math.max(0, netIssued));
    reservationRemainingById[key] = remaining;
    if (remaining > 0.000001) {
      reservedByMaterial[materialId] = Number(reservedByMaterial[materialId] || 0) + remaining;
    }
  });
  (incomingPurchaseOrders || []).forEach(function(incomingPO) {
    var copy = Object.assign({}, incomingPO);
    if (Array.isArray(incomingPO.items)) copy.itemsJson = JSON.stringify(incomingPO.items);
    var index = purchaseOrders.findIndex(function(po) { return String(po.id) === String(copy.id); });
    if (index >= 0) purchaseOrders[index] = copy; else purchaseOrders.push(copy);
  });
  var movementDirection = {opening:1,receipt:1,return:1,issue:-1,adjustment_in:1,adjustment_out:-1};
  var seenIds = {};
  var seenNumbers = {};
  var newRows = [];
  var immutableFields = ["transactionNo","materialId","materialName","movement","qty","unit","date","projectId","projectName","purchaseOrderId","supplier","reference","notes","createdAt","createdBy","salesOrderId","reservationId"];
  incomingTransactions.forEach(function(tx) {
    if (!tx || !ERP_INVENTORY_TRANSACTION_ID_PATTERN_.test(String(tx.id || ""))) throw new Error("INVALID_INVENTORY_TRANSACTION_ID");
    var id = String(tx.id);
    if (seenIds[id]) throw new Error("DUPLICATE_INVENTORY_TRANSACTION_ID");
    seenIds[id] = true;
    if (!/^STK-CSK-\d{4}-\d{5}$/.test(String(tx.transactionNo || ""))) throw new Error("INVALID_INVENTORY_TRANSACTION_NUMBER");
    if (seenNumbers[String(tx.transactionNo)]) throw new Error("DUPLICATE_INVENTORY_TRANSACTION_NUMBER");
    seenNumbers[String(tx.transactionNo)] = true;
    var material = materials.find(function(m) { return String(m.id) === String(tx.materialId || ""); });
    if (!material) throw new Error("INVENTORY_MATERIAL_NOT_FOUND");
    if (String(material.status || "active").toLowerCase() !== "active") throw new Error("INVENTORY_MATERIAL_NOT_ACTIVE");
    if (!Object.prototype.hasOwnProperty.call(movementDirection, String(tx.movement || ""))) throw new Error("INVALID_INVENTORY_MOVEMENT");
    var qty = Number(tx.qty);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(Number(tx.qty))) throw new Error("INVALID_INVENTORY_QUANTITY");
    if (String(tx.unit || "") !== String(material.unit || "")) throw new Error("INVENTORY_UNIT_MISMATCH");
    var date = String(tx.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("INVALID_INVENTORY_DATE");
    var parsedDate = new Date(date + "T00:00:00Z");
    if (isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0,10) !== date) throw new Error("INVALID_INVENTORY_DATE");
    var projectId = String(tx.projectId || "");
    var salesOrderId = String(tx.salesOrderId || "");
    var current = existing.find(function(row) { return String(row.id) === id; });
    if (["issue","return"].indexOf(String(tx.movement)) >= 0 && !projects.some(function(p) { return String(p.id) === projectId; })) throw new Error("INVENTORY_PROJECT_REQUIRED");
    var reservationId = String(tx.reservationId || "");
    if (salesOrderId) {
      if (["issue","return"].indexOf(String(tx.movement)) < 0) throw new Error("INVENTORY_SALES_ORDER_LINK_ONLY_FOR_ISSUE_OR_RETURN");
      if (!reservationId) throw new Error("INVENTORY_RESERVATION_ID_REQUIRED");
      if (!current) {
        var salesOrder = salesOrderById[salesOrderId];
        var salesOrderStatus = String(salesOrder && salesOrder.status || "").toLowerCase();
        if (!salesOrder || ["ready_production","in_production","quality_check","ready_delivery"].indexOf(salesOrderStatus) < 0) throw new Error("INVENTORY_SALES_ORDER_NOT_ACTIVE");
        if (String(salesOrder.projectId || "") !== projectId) throw new Error("INVENTORY_SALES_ORDER_PROJECT_MISMATCH");
      }
    } else if (reservationId) {
      throw new Error("INVENTORY_RESERVATION_LINK_REQUIRES_SALES_ORDER");
    }
    if (["adjustment_in","adjustment_out"].indexOf(String(tx.movement)) >= 0 && !String(tx.notes || "").trim()) throw new Error("INVENTORY_ADJUSTMENT_REASON_REQUIRED");
    if (!current && String(tx.movement) === "receipt") {
      var poId = String(tx.purchaseOrderId || "");
      var supplier = String(tx.supplier || "").trim();
      if (!poId && !supplier) throw new Error("INVENTORY_RECEIPT_SOURCE_REQUIRED");
      if (poId) {
        var po = purchaseOrders.find(function(p) { return String(p.id) === poId; });
        var poStatus = String(po && po.status || "").toLowerCase();
        if (!po || ["ordered","received"].indexOf(poStatus) < 0) throw new Error("INVENTORY_PURCHASE_ORDER_NOT_READY_FOR_RECEIPT");
        var poItems = [];
        try { poItems = JSON.parse(po.itemsJson || "[]"); } catch (parseError) { poItems = []; }
        var matchingPOItems = poItems.filter(function(item) { return String(item.materialId) === String(tx.materialId); });
        if (!matchingPOItems.length) throw new Error("INVENTORY_MATERIAL_NOT_IN_PURCHASE_ORDER");
        matchingPOItems.forEach(function(item) {
          if (item.purchaseUnit) {
            if (String(item.purchaseUnit) !== String(material.purchaseUnit || material.unit || "") || String(item.usageUnit || "") !== String(material.unit || "")) throw new Error("INVENTORY_PO_UNIT_MISMATCH");
            if (!Number.isFinite(Number(item.conversionFactor)) || Number(item.conversionFactor) <= 0) throw new Error("PURCHASE_ORDER_CONVERSION_INVALID");
          } else if (String(item.unit || "") !== String(tx.unit || "")) {
            throw new Error("INVENTORY_PO_UNIT_MISMATCH");
          }
        });
        var orderedQty = matchingPOItems.reduce(function(sum,item) {
          return sum + Math.max(0,Number(item.qty) || 0) * (item.purchaseUnit ? Number(item.conversionFactor) : 1);
        },0);
        var receivedQty = existing.concat(newRows).filter(function(row) {
          return String(row.purchaseOrderId || "") === poId && String(row.materialId) === String(tx.materialId) && String(row.movement) === "receipt";
        }).reduce(function(sum,row) { return sum + Math.max(0,Number(row.qty) || 0); },0);
        if (receivedQty + qty > orderedQty + 0.000001) throw new Error("INVENTORY_RECEIPT_EXCEEDS_PURCHASE_ORDER");
      }
    }
    if (current) {
      var changed = immutableFields.some(function(field) { return String(current[field] == null ? "" : current[field]) !== String(tx[field] == null ? "" : tx[field]); });
      if (changed) throw new Error("INVENTORY_TRANSACTION_IMMUTABLE");
    } else {
      var duplicateNumber = existing.find(function(row) { return String(row.transactionNo) === String(tx.transactionNo) && String(row.id) !== id; });
      if (duplicateNumber) throw new Error("DUPLICATE_INVENTORY_TRANSACTION_NUMBER");
      newRows.push(tx);
    }
  });
  var newIds = {};
  newRows.forEach(function(row) { newIds[String(row.id)] = true; });
  var ledger = existing.concat(newRows).slice().sort(function(a,b) {
    var dateCompare = String(a.date || "").localeCompare(String(b.date || ""));
    if (dateCompare) return dateCompare;
    var createdCompare = String(a.createdAt || "").localeCompare(String(b.createdAt || ""));
    if (createdCompare) return createdCompare;
    return String(a.id || "").localeCompare(String(b.id || ""));
  });
  var balances = {};
  var openingSeen = {};
  var movementSeen = {};
  ledger.forEach(function(tx) {
    var materialId = String(tx.materialId || "");
    var reservationId = String(tx.reservationId || "");
    var direction = movementDirection[String(tx.movement || "")];
    var before = Number(balances[materialId] || 0);
    if (String(tx.movement) === "opening") {
      if (openingSeen[materialId]) throw new Error("INVENTORY_OPENING_ALREADY_EXISTS");
      if (movementSeen[materialId]) throw new Error("INVENTORY_OPENING_MUST_BE_FIRST");
      openingSeen[materialId] = true;
    }
    movementSeen[materialId] = true;
    var after = before + Number(tx.qty) * direction;
    if (after < -0.000001) throw new Error("INVENTORY_INSUFFICIENT_STOCK");
    if (newIds[String(tx.id)] && ["issue","return"].indexOf(String(tx.movement)) >= 0) {
      var salesOrderId = String(tx.salesOrderId || "");
      if (salesOrderId) {
        var reservation = activeReservations.find(function(row) {
          return String(row.id || "") === reservationId &&
            String(row.salesOrderId || "") === salesOrderId &&
            String(row.materialId || "") === materialId;
        });
        if (!reservation) throw new Error("INVENTORY_SALES_ORDER_RESERVATION_REQUIRED");
        var reservedForOrder = Number(reservationRemainingById[reservationId] || 0);
        if (String(tx.movement) === "issue") {
          if (reservedForOrder <= 0.000001) throw new Error("INVENTORY_SALES_ORDER_RESERVATION_REQUIRED");
          if (Number(tx.qty) > reservedForOrder + 0.000001) throw new Error("INVENTORY_ISSUE_EXCEEDS_SALES_ORDER_RESERVATION");
          reservationRemainingById[reservationId] = Math.max(0, reservedForOrder - Number(tx.qty));
          reservedByMaterial[materialId] = Math.max(0, Number(reservedByMaterial[materialId] || 0) - Number(tx.qty));
        } else {
          var netIssuedForReturn = Math.max(0, Number(reservation.qty || 0) - reservedForOrder);
          if (Number(tx.qty) > netIssuedForReturn + 0.000001) throw new Error("INVENTORY_RETURN_EXCEEDS_SALES_ORDER_ISSUE");
          reservationRemainingById[reservationId] = reservedForOrder + Number(tx.qty);
          reservedByMaterial[materialId] = Number(reservedByMaterial[materialId] || 0) + Number(tx.qty);
        }
      } else if (String(tx.movement) === "return") {
        var unlinkedReturnReservation = activeReservations.find(function(row) {
          var linkedOrder = salesOrderById[String(row.salesOrderId || "")];
          var rowProject = String(row.projectId || linkedOrder && linkedOrder.projectId || "");
          var netIssuedForReservation = Math.max(0, Number(row.qty || 0) - Number(reservationRemainingById[String(row.id || "")] || 0));
          return rowProject === String(tx.projectId || "") &&
            String(row.materialId || "") === materialId &&
            netIssuedForReservation > 0.000001;
        });
        if (unlinkedReturnReservation) throw new Error("INVENTORY_SALES_ORDER_RESERVATION_ID_REQUIRED_FOR_RETURN");
      }
    }
    if (newIds[String(tx.id)] && ["issue","adjustment_out"].indexOf(String(tx.movement)) >= 0) {
      var reservedQty = Number(reservedByMaterial[materialId] || 0);
      if (reservedQty > 0.000001 && after < reservedQty - 0.000001) throw new Error("INVENTORY_STOCK_RESERVED");
    }
    balances[materialId] = Math.max(0, after);
  });
  return true;
}

// After a linked Sales Order issue has been synced, close each fully consumed reservation row.
// Partial consumption remains active; the remaining quantity is derived from the immutable stock ledger.
function erpReconcileConsumedReservations_(ss) {
  erpEnsureSheet_(ss, "Inventory_Reservations", ERP_FIELD_MAP.Inventory_Reservations.headers);
  erpEnsureAllHeaders_(ss, "Inventory_Reservations");
  var sheet = ss.getSheetByName("Inventory_Reservations");
  var reservations = erpReadSheetData_(ss, "Inventory_Reservations");
  var ledger = erpReadSheetData_(ss, "Inventory_Transactions");
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var statusCol = headers.findIndex(function(h) { return String(h).trim().toLowerCase() === "status"; });
  var releasedCol = headers.findIndex(function(h) { return String(h).trim().toLowerCase() === "releasedat"; });
  var reasonCol = headers.findIndex(function(h) { return String(h).trim().toLowerCase() === "releasereason"; });
  if ([statusCol,releasedCol,reasonCol].some(function(index) { return index < 0; })) throw new Error("RESERVATION_SCHEMA_INVALID");
  var now = new Date().toISOString(), consumed = 0;
  reservations.forEach(function(row, index) {
    var status = String(row.status || "");
    if (status === "released") return;
    var netIssued = ledger.filter(function(tx) {
      return String(tx.reservationId || "") === String(row.id || "");
    }).reduce(function(sum, tx) {
      if (String(tx.movement) === "issue") return sum + Math.max(0, Number(tx.qty) || 0);
      if (String(tx.movement) === "return") return sum - Math.max(0, Number(tx.qty) || 0);
      return sum;
    }, 0);
    var fullyConsumed = Math.max(0, netIssued) + 0.000001 >= Number(row.qty || 0);
    var rowNo = index + 2;
    if (fullyConsumed && status !== "consumed") {
      sheet.getRange(rowNo, statusCol + 1).setValue("consumed");
      sheet.getRange(rowNo, releasedCol + 1).setValue(now);
      sheet.getRange(rowNo, reasonCol + 1).setValue("Terpakai penuh melalui transaksi pengeluaran Sales Order");
      consumed++;
    } else if (!fullyConsumed && status === "consumed") {
      sheet.getRange(rowNo, statusCol + 1).setValue("active");
      sheet.getRange(rowNo, releasedCol + 1).setValue("");
      sheet.getRange(rowNo, reasonCol + 1).setValue("Diaktifkan kembali karena retur material dari Sales Order");
    }
  });
  return consumed;
}

function erpSupplierIsValidDate_(value) {
  if (value === undefined || value === null || String(value).trim() === "") return true;
  var text = value instanceof Date && !isNaN(value.getTime())
    ? value.toISOString().slice(0, 10)
    : String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) text = text.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  var date = new Date(text + "T00:00:00Z");
  return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

function erpValidateSuppliersBeforeMerge_(incomingSuppliers, identity, existingSuppliers) {
  if (!Array.isArray(incomingSuppliers)) throw new Error("INVALID_SUPPLIERS");
  var allowedStatuses = ["candidate", "contacted", "quote_received", "verified", "inactive"];
  var seen = Object.create(null);
  var existingById = Object.create(null);
  (Array.isArray(existingSuppliers) ? existingSuppliers : []).forEach(function(existing) {
    if (existing && existing.id) existingById[String(existing.id)] = existing;
  });
  var textFields = [
    "legalName", "displayName", "category", "productService", "technicalSpec",
    "contactPerson", "contactSource", "location", "deliveryCoverage", "paymentTerms",
    "freightTerms", "qualityNotes", "defectHistory", "projectReference",
    "internalOwner", "verificationSource", "verifiedBy", "evidenceReference", "notes"
  ];
  var dateFields = ["lastOrderDate", "lastVerifiedAt", "nextReviewDate"];
  var numericFields = ["moq", "leadTimeDays"];
  incomingSuppliers.forEach(function(supplier) {
    if (!supplier || typeof supplier !== "object" || Array.isArray(supplier)) throw new Error("INVALID_SUPPLIER_RECORD");
    var id = String(supplier.id || "");
    if (!id) throw new Error("SUPPLIER_ID_REQUIRED");
    if (!/^QA-LAB-SUP-[A-Z0-9][A-Z0-9_-]{0,80}$/.test(id)) throw new Error("SUPPLIER_ID_INVALID");
    if (seen[id]) throw new Error("SUPPLIER_DUPLICATE_ID:" + id);
    seen[id] = true;
    var legalName = String(supplier.legalName || "").trim();
    var category = String(supplier.category || "").trim();
    var productService = String(supplier.productService || "").trim();
    var status = String(supplier.verificationStatus || "candidate").trim().toLowerCase();
    if (!legalName || legalName.length > 180) throw new Error("SUPPLIER_LEGAL_NAME_REQUIRED");
    if (!category || category.length > 80) throw new Error("SUPPLIER_CATEGORY_REQUIRED");
    if (!productService || productService.length > 240) throw new Error("SUPPLIER_PRODUCT_SERVICE_REQUIRED");
    if (allowedStatuses.indexOf(status) < 0) throw new Error("SUPPLIER_STATUS_INVALID");
    if (!String(supplier.verificationStatus || "").trim()) throw new Error("SUPPLIER_STATUS_REQUIRED");
    var phone = String(supplier.phone || "");
    if (phone.length > 40) throw new Error("SUPPLIER_PHONE_TOO_LONG");
    if (phone && (phone !== phone.trim() || !/^\+?[0-9](?:[0-9 ().-]*[0-9])?$/.test(phone) ||
        (phone.match(/\d/g) || []).length < 7 || (phone.match(/\d/g) || []).length > 15)) {
      throw new Error("SUPPLIER_PHONE_INVALID");
    }
    var email = String(supplier.email || "");
    if (email.length > 180) throw new Error("SUPPLIER_EMAIL_TOO_LONG");
    if (email && (email !== email.trim() ||
        !/^[A-Za-z0-9](?:[A-Za-z0-9._%+-]*[A-Za-z0-9])?@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(email))) {
      throw new Error("SUPPLIER_EMAIL_INVALID");
    }
    textFields.forEach(function(field) {
      var value = String(supplier[field] == null ? "" : supplier[field]);
      if (value.length > (field === "notes" || field === "qualityNotes" || field === "defectHistory" ? 2000 : 500)) {
        throw new Error("SUPPLIER_TEXT_TOO_LONG:" + field);
      }
      if (/^\s*[=+\-@]/.test(value)) throw new Error("SUPPLIER_FORMULA_TEXT_INVALID:" + field);
    });
    dateFields.forEach(function(field) {
      if (!erpSupplierIsValidDate_(supplier[field])) throw new Error("SUPPLIER_DATE_INVALID:" + field);
      if (supplier[field] instanceof Date) supplier[field] = supplier[field].toISOString().slice(0, 10);
      else if (/^\d{4}-\d{2}-\d{2}T/.test(String(supplier[field] || ""))) supplier[field] = String(supplier[field]).slice(0, 10);
    });
    numericFields.forEach(function(field) {
      var value = supplier[field];
      if (value === undefined || value === null || String(value).trim() === "") return;
      var number = Number(value);
      if (!Number.isFinite(number) || number < 0 || number > 1000000000000) throw new Error("SUPPLIER_NUMBER_INVALID:" + field);
    });
    var existing = existingById[id];
    if (status === "verified") {
      if (!String(supplier.verificationSource || "").trim()) throw new Error("SUPPLIER_VERIFICATION_SOURCE_REQUIRED");
      if (!String(supplier.evidenceReference || "").trim()) throw new Error("SUPPLIER_VERIFICATION_EVIDENCE_REQUIRED");
      if (!String(supplier.lastVerifiedAt || "").trim()) throw new Error("SUPPLIER_VERIFICATION_DATE_REQUIRED");
      var wasVerified = existing &&
        String(existing.verificationStatus || "").toLowerCase() === "verified" &&
        String(existing.verifiedBy || "").trim();
      var verificationDateChanged = !existing ||
        String(existing.lastVerifiedAt || "") !== String(supplier.lastVerifiedAt || "");
      if (wasVerified && !verificationDateChanged) {
        supplier.verifiedBy = String(existing.verifiedBy);
      } else {
        var verifierEmail = String(identity && identity.email || "").trim().toLowerCase();
        if (!verifierEmail) throw new Error("SUPPLIER_VERIFIER_IDENTITY_REQUIRED");
        supplier.verifiedBy = verifierEmail;
      }
    } else {
      supplier.verifiedBy = existing ? String(existing.verifiedBy || "") : "";
    }
  });
  return true;
}

// Service costs linked to a supplier must carry item-level price provenance.
// Supplier names are derived from the Supplier Master; clients cannot forge the linked display name.
function erpValidateServicesBeforeMerge_(incomingServices, supplierRows, existingServices, identity) {
  if (!Array.isArray(incomingServices)) throw new Error("INVALID_SERVICES");
  var suppliersById = Object.create(null);
  var existingById = Object.create(null);
  (Array.isArray(supplierRows) ? supplierRows : []).forEach(function(supplier) {
    if (supplier && supplier.id) suppliersById[String(supplier.id)] = supplier;
  });
  (Array.isArray(existingServices) ? existingServices : []).forEach(function(service) {
    if (service && service.id) existingById[String(service.id)] = service;
  });
  var seen = Object.create(null);
  incomingServices.forEach(function(service) {
    if (!service || typeof service !== "object" || Array.isArray(service)) {
      throw new Error("INVALID_SERVICE");
    }
    var id = String(service.id || "").trim();
    if (!id || id.length > 120 || /^\s*[=+\-@]/.test(id)) {
      throw new Error("SERVICE_ID_INVALID");
    }
    if (seen[id]) throw new Error("SERVICE_DUPLICATE_ID:" + id);
    seen[id] = true;

    var textFields = [
      ["name", 180], ["category", 80], ["spec", 1000], ["unit", 40],
      ["supplierName", 180], ["priceSource", 500], ["notes", 1000]
    ];
    textFields.forEach(function(field) {
      var value = String(service[field[0]] == null ? "" : service[field[0]]);
      if (value.length > field[1]) throw new Error("SERVICE_FIELD_TOO_LONG:" + field[0]);
      if (/^\s*[=+\-@]/.test(value)) throw new Error("SERVICE_FORMULA_TEXT_INVALID:" + field[0]);
    });

    var basePriceValue = service.basePrice;
    if (basePriceValue !== undefined && basePriceValue !== null && String(basePriceValue).trim() !== "") {
      var basePrice = Number(basePriceValue);
      if (!Number.isFinite(basePrice) || basePrice < 0) throw new Error("SERVICE_BASE_PRICE_INVALID");
    }
    var costPrice = Number(service.costPrice == null || service.costPrice === "" ? 0 : service.costPrice);
    if (!Number.isFinite(costPrice) || costPrice < 0) throw new Error("SERVICE_COST_PRICE_INVALID");

    var supplierId = String(service.supplierId || "").trim();
    if (supplierId.length > 120 || /^\s*[=+\-@]/.test(supplierId)) {
      throw new Error("SERVICE_SUPPLIER_ID_INVALID");
    }
    var prior = existingById[id];
    var supplier = supplierId ? suppliersById[supplierId] : null;
    if (supplierId && !supplier) throw new Error("SERVICE_SUPPLIER_NOT_FOUND");
    if (supplier && String(supplier.verificationStatus || "").toLowerCase() === "inactive") {
      if (!prior || String(prior.supplierId || "") !== supplierId) {
        throw new Error("SERVICE_SUPPLIER_INACTIVE");
      }
    }

    var priceSource = String(service.priceSource || "").trim();
    var priceDate = String(service.priceDate || "").trim();
    if (supplierId && costPrice > 0 && !priceSource && !priceDate) {
      throw new Error("SERVICE_PRICE_PROVENANCE_REQUIRED");
    }
    if ((priceSource && !priceDate) || (!priceSource && priceDate)) {
      throw new Error("SERVICE_PRICE_PROVENANCE_INCOMPLETE");
    }
    if (priceDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(priceDate)) {
        throw new Error("SERVICE_PRICE_DATE_INVALID");
      }
      var parsedPriceDate = new Date(priceDate + "T00:00:00Z");
      if (isNaN(parsedPriceDate.getTime()) || parsedPriceDate.toISOString().slice(0, 10) !== priceDate) {
        throw new Error("SERVICE_PRICE_DATE_INVALID");
      }
    }
    var canonicalSupplierName = supplier
      ? String(supplier.displayName || supplier.legalName || "")
      : String(service.supplierName || "").trim();
    var supplierLinked = !!supplierId || !!canonicalSupplierName;
    var priorSupplierId = String(prior && prior.supplierId || "").trim();
    var priorSupplierName = String(prior && prior.supplierName || "").trim();
    var priorPriceSource = String(prior && prior.priceSource || "").trim();
    var priorPriceDate = String(prior && prior.priceDate || "").trim();
    var priorCostPrice = Number(prior && prior.costPrice || 0);
    if (!identity || String(identity.role || "").toLowerCase() !== "owner") {
      var priorSupplierLinked = !!priorSupplierId || !!priorSupplierName;
      var supplierPriceChanged = supplierId !== priorSupplierId ||
        ((supplierLinked || priorSupplierLinked) &&
          (priceSource !== priorPriceSource || priceDate !== priorPriceDate || costPrice !== priorCostPrice)) ||
        (!supplierId && canonicalSupplierName !== priorSupplierName);
      if ((!prior && supplierLinked) || (prior && supplierPriceChanged)) {
        throw new Error("SERVICE_SUPPLIER_FIELDS_OWNER_ONLY");
      }
    }
    service.supplierName = canonicalSupplierName;
    service.supplierId = supplierId;
    service.priceSource = priceSource;
    service.priceDate = priceDate;
  });
  return true;
}

function erpDoPost_(e) {
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var action = String(payload.action || "").toLowerCase();

    // Login adalah satu-satunya aksi yang tidak memerlukan sesi aktif.
    if (action === "login") {
      return erpJsonResponse_(erpCskLoginWithPin_(payload.email, payload.pin, payload.sessionId));
    }

    var identity = erpCskRequireSession_(payload.sessionId);
    if (action === "logout") {
      erpCskRevokeSession_(payload.sessionId);
      return erpJsonResponse_({ status: "success", message: "Sesi ditutup." });
    }

    erpCskAssertPayloadAllowed_(identity, payload);
    var ss = cskLabRequireDummySheet_();

    switch (action) {
      case "sync_all": {
        // Serialize snapshot validation and every Safe Sync merge against deletes,
        // stock reservation/payment endpoints, and other concurrent ERP writes.
        var syncLock = LockService.getScriptLock();
        var syncLockAcquired = false;
        try {
          syncLock.waitLock(30000);
          syncLockAcquired = true;
          // Schema migration is an explicit setup operation. Sync must be read/write-only
          // against an already prepared contract and must fail before any record is changed.
          erpAssertSyncSchemaReady_(ss, identity, payload);
          var expectedCheck = erpValidateExpectedRecords_(ss, payload);
          if (!expectedCheck.ok) return erpJsonResponse_({
            status: 'error', code: expectedCheck.code, protocolVersion: 2,
            message: expectedCheck.message, conflicts: expectedCheck.conflicts || []
          });
          // Preflight every submitted domain while the complete-batch mutation lock is held.
          // A validation failure must not leave earlier collections partially written.
          if (payload.finance) erpValidateFinanceBeforeMerge_(ss, payload.finance);
          if (payload.materials) erpValidateMaterialsBeforeMerge_(ss, payload.materials, payload.suppliers || []);
          if (payload.suppliers) erpValidateSuppliersBeforeMerge_(payload.suppliers, identity, erpReadSheetData_(ss, "Suppliers"));
          if (payload.services) erpValidateServicesBeforeMerge_(payload.services, erpReadSheetData_(ss, "Suppliers").concat(payload.suppliers || []), erpReadSheetData_(ss, "Services"), identity);
          if (payload.purchaseOrders) erpValidatePurchaseOrderReceiptStatuses_(ss, payload.purchaseOrders, payload.inventoryTransactions || [], payload.suppliers || []);
          if (payload.inventoryTransactions) erpValidateInventoryTransactionsBeforeMerge_(ss, payload.inventoryTransactions, payload.purchaseOrders || [], payload.salesOrders || [], payload.materials || [], payload.projects || []);
          if (payload.salesOrders) erpValidateSalesOrdersBeforeMerge_(ss, payload.salesOrders, payload.projects || [], payload.costSheets || [], payload.quotations || [], payload.invoices || []);
          if (payload.quotations) {
            erpValidateCommercialDocumentsBeforeMerge_(ss, "Commercial_Quotations", payload.quotations, payload.costSheets || []);
            erpAssertUniqueCommercialDocumentNumbers_(ss, "Commercial_Quotations", payload.quotations);
          }
          if (payload.invoices) {
            erpValidateCommercialDocumentsBeforeMerge_(ss, "Invoices", payload.invoices, payload.costSheets || []);
            erpAssertUniqueCommercialDocumentNumbers_(ss, "Invoices", payload.invoices);
            erpAssertUniqueInvoiceQuotationSources_(ss, payload.invoices);
            erpAssertPaidInvoiceChangesAllowed_(ss, payload.invoices);
          }
          if (identity.role === "team") erpCskAssertTeamLeadTransitions_(ss, payload.leads || []);
          var mergeSummary = {};
          if (payload.leads)          mergeSummary.Leads           = erpMergeSheet_(ss, "Leads", payload.leads);
          if (payload.clients)        mergeSummary.Clients         = erpMergeSheet_(ss, "Clients", payload.clients);
          if (payload.projects)       mergeSummary.Projects        = erpMergeSheet_(ss, "Projects", payload.projects);
          if (payload.finance)        mergeSummary.Finance         = erpMergeFinanceSafely_(ss, payload.finance, true);
          if (payload.memory)         mergeSummary.Memory          = erpMergeSheet_(ss, "Memory", payload.memory);
          if (payload.marketingSpend) mergeSummary.Marketing_Spend = erpMergeSheet_(ss, "Marketing_Spend", payload.marketingSpend);
          if (payload.costSheets) mergeSummary.Cost_Sheets = erpMergeSheet_(ss, "Cost_Sheets", payload.costSheets.map(function(x){ var y = Object.assign({}, x); y.itemsJson = JSON.stringify(x.items || []); return y; }));
          if (payload.services) mergeSummary.Services = erpMergeSheet_(ss, "Services", payload.services);
          if (payload.suppliers) mergeSummary.Suppliers = erpMergeSheet_(ss, "Suppliers", payload.suppliers);
          if (payload.materials) {
            mergeSummary.Materials = erpMergeSheet_(ss, "Materials", payload.materials);
          }
          if (payload.purchaseOrders) mergeSummary.Purchase_Orders = erpMergeSheet_(ss, "Purchase_Orders", payload.purchaseOrders.map(function(x){ var y = Object.assign({}, x); y.itemsJson = JSON.stringify(x.items || []); return y; }));
          if (payload.salesOrders) {
            mergeSummary.Sales_Orders = erpMergeSheet_(ss, "Sales_Orders", payload.salesOrders.map(function(x){ var y = Object.assign({}, x); y.itemsJson = JSON.stringify(x.items || []); y.historyJson = JSON.stringify(x.history || []); y.sourceCostSheetSnapshotJson = JSON.stringify(x.sourceCostSheetSnapshot || null); return y; }));
          }
          if (payload.inventoryTransactions) {
            mergeSummary.Inventory_Transactions = erpMergeSheet_(ss, "Inventory_Transactions", payload.inventoryTransactions);
            mergeSummary.ConsumedReservations = erpReconcileConsumedReservations_(ss);
          }
          if (payload.salesOrders) {
            mergeSummary.ReleasedReservations = identity.role === "owner"
              ? erpReleaseTerminalSalesOrderReservations_(ss, payload.salesOrders, identity, true)
              : 0;
          }
          if (payload.quotationSnapshots) mergeSummary.Quotations = erpMergeSheet_(ss, "Quotations", payload.quotationSnapshots.map(function(x){ var y = Object.assign({}, x); y.linesJson = JSON.stringify(x.lines || []); return y; }));
          if (payload.quotations) mergeSummary.Commercial_Quotations = erpMergeCommercialQuotationsSafely_(ss, payload.quotations, true);
          if (payload.invoices) mergeSummary.Invoices = erpMergeInvoicesSafely_(ss, payload.invoices, true);

          return erpJsonResponse_({ status: "success", message: "Data di-merge; data lama yang tidak dikirim tetap dipertahankan.", summary: mergeSummary });
        } finally {
          if (syncLockAcquired) syncLock.releaseLock();
        }
      }

      case "reserve_sales_order_stock": {
        var reservationResult = erpReserveSalesOrderStock_(ss, String(payload.salesOrderId || ""), identity);
        return erpJsonResponse_({ status: "success", result: reservationResult });
      }

      case "release_sales_order_reservation": {
        var releaseResult = erpReleaseSalesOrderReservation_(ss, String(payload.salesOrderId || ""), payload.reason, identity);
        return erpJsonResponse_({ status: "success", result: releaseResult });
      }

      case "record_finance_transaction": {
        var financeResult = erpRecordFinanceTransaction_(ss, payload.transaction, identity);
        return erpJsonResponse_({ status: "success", result: financeResult });
      }

      case "record_invoice_payment": {
        var paymentResult = erpRecordInvoicePayment_(ss, payload.payment, identity);
        return erpJsonResponse_({ status: "success", result: paymentResult });
      }

      case "delete": {
        var sheetName = String(payload.sheet || "Leads");
        var delId = payload.id;
        if (!delId) throw new Error("ID_REQUIRED");
        var deletionLock = LockService.getScriptLock();
        var deletionLockAcquired = false;
        try {
          deletionLock.waitLock(30000);
          deletionLockAcquired = true;
          // Read the expected version after acquiring the same global write lock as
          // sync_all. Reference checks and row deletion now share one serialized view.
          var deleteCheck = erpValidateExpectedDelete_(ss, sheetName, delId, payload.expectedFingerprint);
          if (deleteCheck.alreadyAbsent) return erpJsonResponse_({ status: 'success', message: 'Data sudah tidak ada.' });
          var delSheet = ss.getSheetByName(sheetName);
          if (!delSheet) throw new Error("SHEET_NOT_FOUND");
          var rowNum = erpFindRowById_(delSheet, delId);
          if (rowNum === -1) return erpJsonResponse_({ status: "success", message: "Data sudah tidak ada." });
          erpAssertCommercialRecordDeletionAllowed_(ss, sheetName, delId);
          delSheet.deleteRow(rowNum);
          return erpJsonResponse_({ status: "success", message: "Data dihapus.", sheet: sheetName, id: delId });
        } finally {
          if (deletionLockAcquired) deletionLock.releaseLock();
        }
      }

      case "insert": {
        var insertSheetName = String(payload.sheet || "");
        var data = payload.data || {};
        if (!insertSheetName || !data.id) throw new Error("SHEET_AND_ID_REQUIRED");
        erpEnsureSheet_(ss, insertSheetName, ERP_FIELD_MAP[insertSheetName].headers);
        erpInsertRecord_(ss, insertSheetName, data);
        return erpJsonResponse_({ status: "success", message: "Data ditambahkan.", id: data.id });
      }

      case "update_status": {
        var statusSheetName = String(payload.sheet || "Leads");
        var id = payload.id;
        var status = payload.status;
        if (!id || !status) throw new Error("ID_AND_STATUS_REQUIRED");
        if (identity.role === "team" && statusSheetName === "Leads" && erpIsDealMenang_(status)) throw new Error("OWNER_APPROVAL_REQUIRED_FOR_WON");
        var statusSheet = ss.getSheetByName(statusSheetName);
        if (!statusSheet) throw new Error("SHEET_NOT_FOUND");
        var statusRow = erpFindRowById_(statusSheet, id);
        if (statusRow === -1) throw new Error("RECORD_NOT_FOUND");
        var headers = statusSheet.getRange(1, 1, 1, statusSheet.getLastColumn()).getValues()[0];
        var statusCol = headers.findIndex(function(h){ return String(h).trim().toLowerCase() === "status"; });
        if (statusCol < 0) throw new Error("STATUS_COLUMN_NOT_FOUND");
        var triggersLeadConversion = identity.role === "owner" && statusSheetName === "Leads" && erpIsDealMenang_(status);
        if (triggersLeadConversion) erpAssertLeadConversionSchemaReady_(ss);
        statusSheet.getRange(statusRow, statusCol + 1).setValue(status);
        
        return erpJsonResponse_({ status: "success", message: "Status diperbarui.", row: statusRow });
      }

      case "send_cold_email":
        throw new Error("COLD_EMAIL_DISABLED");

      default:
        throw new Error("ACTION_NOT_ALLOWED");
    }
  } catch (err) {
    return erpJsonResponse_({ status: "error", code: String(err && err.message || err), message: "Permintaan ditolak atau gagal diproses." });
  }
}

// Catat transaksi Finance manual secara idempoten dan terpisah dari jurnal pembayaran Invoice.
function erpRecordFinanceTransaction_(ss, rawTransaction, identity) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (!identity || identity.role !== "owner") throw new Error("FORBIDDEN_FINANCE_WRITE");
    var raw = rawTransaction || {};
    var id = String(raw.id || "").trim();
    var date = String(raw.date || "").trim();
    var type = String(raw.type || "").trim().toLowerCase();
    var category = String(raw.category || "").trim();
    var description = String(raw.description || "").trim();
    var amount = Number(raw.amount);
    if (!/^QA-LAB-FIN-MANUAL-[A-Za-z0-9_-]{8,80}$/.test(id)) throw new Error("INVALID_FINANCE_ID");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("INVALID_FINANCE_DATE");
    var parsedDate = new Date(date + "T00:00:00Z");
    if (isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) throw new Error("INVALID_FINANCE_DATE");
    if (type !== "income" && type !== "expense") throw new Error("INVALID_FINANCE_TYPE");
    if (!category || category.length > 100) throw new Error("INVALID_FINANCE_CATEGORY");
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("INVALID_FINANCE_AMOUNT");
    if (!description || description.length > 500) throw new Error("INVALID_FINANCE_DESCRIPTION");
    erpAssertSheetContractReady_(ss, "Finance");
    erpAssertSheetContractReady_(ss, "Invoice_Payments");
    var paymentRows = erpReadSheetData_(ss, "Invoice_Payments");
    if (paymentRows.some(function(payment) {
      return String(payment.financeId || "") === id || ("QA-LAB-FIN-PAY-" + String(payment.id || "")) === id;
    })) throw new Error("FINANCE_PAYMENT_ID_RESERVED");
    var financeRows = erpReadSheetData_(ss, "Finance");
    var matches = financeRows.filter(function(row) { return String(row.id || "") === id; });
    if (matches.length > 1) throw new Error("FINANCE_DUPLICATE_ID");
    var transaction = { id: id, date: date, type: type, category: category, amount: amount, description: description };
    if (matches.length === 1) {
      var existing = matches[0];
      var existingDate = Object.prototype.toString.call(existing.date) === "[object Date]"
        ? Utilities.formatDate(existing.date, ss.getSpreadsheetTimeZone(), "yyyy-MM-dd")
        : String(existing.date || "").slice(0, 10);
      var same = existingDate === date &&
        String(existing.type || "").toLowerCase() === type &&
        String(existing.category || "") === category &&
        Number(existing.amount) === amount &&
        String(existing.description || "") === description;
      if (!same) throw new Error("FINANCE_ID_CONFLICT");
      return { duplicate: true, transaction: transaction };
    }
    erpInsertRecord_(ss, "Finance", transaction);
    return { duplicate: false, transaction: transaction };
  } finally {
    lock.releaseLock();
  }
}

// Catat pembayaran secara idempoten: satu baris ledger dan satu jurnal Finance.
function erpRecordInvoicePayment_(ss, rawPayment, identity) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var p = rawPayment || {};
    var id = String(p.id || "").trim();
    var invoiceId = String(p.invoiceId || "").trim();
    var paymentDate = String(p.paymentDate || "").trim();
    var paymentType = String(p.paymentType || "").trim().toLowerCase();
    var method = String(p.method || "").trim().toLowerCase();
    var amount = Number(p.amount);
    var reference = String(p.reference || "").trim();
    var notes = String(p.notes || "").trim();
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(id)) throw new Error("INVALID_PAYMENT_ID");
    if (!invoiceId) throw new Error("INVOICE_ID_REQUIRED");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)) throw new Error("INVALID_PAYMENT_DATE");
    var parsedDate = new Date(paymentDate + "T00:00:00Z");
    if (isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== paymentDate) throw new Error("INVALID_PAYMENT_DATE");
    if (["dp", "installment", "settlement"].indexOf(paymentType) < 0) throw new Error("INVALID_PAYMENT_TYPE");
    if (["transfer", "cash", "qris", "ewallet", "other"].indexOf(method) < 0) throw new Error("INVALID_PAYMENT_METHOD");
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("INVALID_PAYMENT_AMOUNT");
    if (reference.length > 120 || notes.length > 500) throw new Error("PAYMENT_TEXT_TOO_LONG");
    erpEnsureSheet_(ss, "Invoices", ERP_FIELD_MAP.Invoices.headers);
    erpEnsureSheet_(ss, "Invoice_Payments", ERP_FIELD_MAP.Invoice_Payments.headers);
    erpEnsureSheet_(ss, "Finance", ERP_FIELD_MAP.Finance.headers);
    var invoice = erpReadSheetData_(ss, "Invoices").find(function(x) { return String(x.id) === invoiceId; });
    if (!invoice) throw new Error("INVOICE_NOT_FOUND");
    var invoiceStatus = String(invoice.status || "").trim().toLowerCase();
    if (invoiceStatus === "cancelled" || invoiceStatus === "canceled") throw new Error("INVOICE_CANCELLED");
    if (["draft", "sent", "partial", "paid", "unpaid"].indexOf(invoiceStatus) < 0) throw new Error("INVOICE_STATUS_NOT_PAYABLE");
    var paymentRows = erpReadSheetData_(ss, "Invoice_Payments");
    var existingIdRows = paymentRows.filter(function(x) { return String(x.id || "").trim() === id; });
    if (existingIdRows.length > 1) throw new Error("DUPLICATE_PAYMENT_ID_IN_LEDGER");
    var existing = existingIdRows[0] || null;
    var invoiceNo = String(existing && existing.invoiceNo || invoice.docNo || invoice.id);
    var typeLabel = paymentType === "dp" ? "DP" : paymentType === "settlement" ? "Pelunasan" : "Cicilan";
    var financeId = "QA-LAB-FIN-PAY-" + id;
    var financeDescription = "Pembayaran invoice " + invoiceNo + " · " + typeLabel + (reference ? " · Ref " + reference : "");
    var financeRows = erpReadSheetData_(ss, "Finance");
    var existingFinance = financeRows.find(function(x) { return String(x.id) === financeId; });
    if (existing) {
      var same = String(existing.invoiceId) === invoiceId &&
        String(existing.paymentDate) === paymentDate &&
        String(existing.paymentType).toLowerCase() === paymentType &&
        Number(existing.amount) === amount &&
        String(existing.method).toLowerCase() === method &&
        String(existing.reference || "") === reference &&
        String(existing.notes || "") === notes;
      if (!same) throw new Error("PAYMENT_ID_CONFLICT");
      if (existing.financeId && String(existing.financeId) !== financeId) throw new Error("PAYMENT_FINANCE_LINK_CONFLICT");
      existing.financeId = financeId;
      erpMergeSheet_(ss, "Invoice_Payments", [existing]);
      if (existingFinance) {
        if (String(existingFinance.date) !== paymentDate ||
            String(existingFinance.type).toLowerCase() !== "income" ||
            String(existingFinance.category) !== "Pembayaran Invoice" ||
            Number(existingFinance.amount) !== amount ||
            String(existingFinance.description) !== financeDescription) throw new Error("PAYMENT_FINANCE_CONFLICT");
      } else {
        erpInsertRecord_(ss, "Finance", { id: financeId, date: paymentDate, type: "income", category: "Pembayaran Invoice", amount: amount, description: financeDescription });
      }
      return { duplicate: true, payment: existing, financeId: financeId };
    }
    if (existingFinance) throw new Error("PAYMENT_FINANCE_ORPHANED");
    var total = Math.round(Number(invoice.total) || 0);
    if (!Number.isSafeInteger(total) || total <= 0) throw new Error("INVALID_INVOICE_TOTAL");
    var globalPaymentIds = Object.create(null);
    paymentRows.forEach(function(x) {
      var paymentId = String(x && x.id || "").trim();
      if (paymentId) globalPaymentIds[paymentId] = (globalPaymentIds[paymentId] || 0) + 1;
    });
    var paidBefore = 0;
    paymentRows.filter(function(x) { return String(x.invoiceId || "") === invoiceId; }).forEach(function(x) {
      var paymentId = String(x && x.id || "").trim();
      var existingAmount = Number(x && x.amount);
      if (!paymentId || globalPaymentIds[paymentId] > 1 || !Number.isSafeInteger(existingAmount) || existingAmount <= 0) {
        throw new Error("INVOICE_PAYMENT_LEDGER_INVALID");
      }
      if (!Number.isSafeInteger(paidBefore + existingAmount)) throw new Error("INVOICE_PAYMENT_LEDGER_INVALID");
      paidBefore += existingAmount;
    });
    var balance = total - paidBefore;
    if (balance <= 0) throw new Error("INVOICE_ALREADY_PAID");
    if (amount > balance) throw new Error("PAYMENT_EXCEEDS_BALANCE");
    if (paymentType === "dp" && paidBefore > 0) throw new Error("DP_ALREADY_RECORDED");
    if (paymentType === "dp" && amount >= balance) throw new Error("DP_CANNOT_SETTLE_INVOICE");
    if (paymentType === "settlement" && amount !== balance) throw new Error("SETTLEMENT_MUST_MATCH_BALANCE");
    var payment = {
      id: id, invoiceId: invoiceId, invoiceNo: invoiceNo, paymentDate: paymentDate,
      paymentType: paymentType, amount: amount, method: method, reference: reference,
      notes: notes, financeId: financeId, createdAt: new Date().toISOString(),
      createdBy: String(identity && identity.email || "")
    };
    erpInsertRecord_(ss, "Invoice_Payments", payment);
    // Jika Finance gagal setelah ledger tersimpan, retry ID yang sama memperbaiki jurnal.
    erpInsertRecord_(ss, "Finance", { id: financeId, date: paymentDate, type: "income", category: "Pembayaran Invoice", amount: amount, description: financeDescription });
    return { duplicate: false, payment: payment, financeId: financeId };
  } finally {
    lock.releaseLock();
  }
}

// ============== PIN, RATE LIMIT, DAN SESSION HELPERS ==============

var ERP_CSK_SESSION_TTL_SECONDS_ = 1800;
var ERP_CSK_LOGIN_LOCK_SECONDS_ = 900;
var ERP_CSK_LOGIN_MAX_FAILURES_ = 5;
var ERP_CSK_PIN_HASH_ROUNDS_ = 3000;

function erpCskFilterDataForRole_(data, role) {
  if (role === "owner") return data;
  if (role !== "team") throw new Error("FORBIDDEN");
  return {
    leads: data.leads || [],
    clients: data.clients || [],
    projects: data.projects || [],
    suppliers: [],
    lastSynced: data.lastSynced || new Date().toISOString()
  };
}

function erpCskAssertTeamLeadTransitions_(ss, leads) {
  var sheet = ss.getSheetByName("Leads");
  var statusCol = -1;
  if (sheet && sheet.getLastRow() > 0) {
    var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    statusCol = headers.findIndex(function(h){ return String(h).trim().toLowerCase() === "status"; });
  }
  (leads || []).forEach(function(lead) {
    if (!lead || !erpIsDealMenang_(lead.status)) return;
    var row = sheet ? erpFindRowById_(sheet, lead.id) : -1;
    if (row < 0 || statusCol < 0) throw new Error("OWNER_APPROVAL_REQUIRED_FOR_WON");
    var currentStatus = sheet.getRange(row, statusCol + 1).getValue();
    if (!erpIsDealMenang_(currentStatus)) throw new Error("OWNER_APPROVAL_REQUIRED_FOR_WON");
  });
}

function erpCskAssertPayloadAllowed_(identity, payload) {
  var role = identity && identity.role;
  var action = String(payload.action || "").toLowerCase();
  if (role !== "owner" && role !== "team") throw new Error("FORBIDDEN");

  // Team members may create and update shared operational records, but deletion is Owner-only.
  // Enforce this on the server so hiding a button cannot be bypassed from the browser.
  if (action === "delete" && role !== "owner") throw new Error("FORBIDDEN_DELETE");
  if ((action === "insert" || action === "delete") && String(payload.sheet || "") === "Invoice_Payments") throw new Error("PAYMENT_LEDGER_SERVER_ONLY");
  if (action === "insert" && String(payload.sheet || "") === "Finance") throw new Error("FINANCE_WRITE_ENDPOINT_REQUIRED");
  if (String(payload.sheet || "") === "Inventory_Transactions" && action !== "sync_all") throw new Error("INVENTORY_LEDGER_SERVER_ONLY");
  if (String(payload.sheet || "") === "Inventory_Reservations" && action !== "sync_all") throw new Error("INVENTORY_RESERVATIONS_SERVER_ONLY");
  if (action === "reserve_sales_order_stock" || action === "release_sales_order_reservation") {
    if (role !== "owner") throw new Error("FORBIDDEN_STOCK_RESERVATION");
    if (!String(payload.salesOrderId || "").trim()) throw new Error("SALES_ORDER_ID_REQUIRED");
    if (action === "release_sales_order_reservation" && !String(payload.reason || "").trim()) throw new Error("RESERVATION_RELEASE_REASON_REQUIRED");
    if (action === "release_sales_order_reservation" && String(payload.reason || "").length > 200) throw new Error("RESERVATION_RELEASE_REASON_TOO_LONG");
    return true;
  }
  if (action === "record_finance_transaction") {
    if (role !== "owner") throw new Error("FORBIDDEN_FINANCE_WRITE");
    if (!payload.transaction || typeof payload.transaction !== "object") throw new Error("FINANCE_TRANSACTION_REQUIRED");
    return true;
  }
  if (action === "record_invoice_payment") {
    if (role !== "owner") throw new Error("FORBIDDEN_PAYMENT_WRITE");
    if (!payload.payment || typeof payload.payment !== "object") throw new Error("PAYMENT_REQUIRED");
    return true;
  }

  if (action === "sync_all") {
    if (Object.prototype.hasOwnProperty.call(payload, "invoicePayments")) throw new Error("PAYMENT_LEDGER_SERVER_ONLY");
    if (Object.prototype.hasOwnProperty.call(payload, "inventoryReservations")) throw new Error("INVENTORY_RESERVATIONS_SERVER_ONLY");
    if (Object.prototype.hasOwnProperty.call(payload, "legacyCostings") ||
        Object.prototype.hasOwnProperty.call(payload, "projectCosts")) {
      throw new Error("LEGACY_COST_DATA_READ_ONLY");
    }
    var ownerCollections = ["leads","clients","projects","finance","memory","marketingSpend","materials","costSheets","services","suppliers","purchaseOrders","quotationSnapshots","quotations","invoices","salesOrders","inventoryTransactions"];
    var teamCollections = ["leads","clients","projects"];
    var allowed = role === "owner" ? ownerCollections : teamCollections;
    Object.keys(payload).forEach(function(key) {
      if (ownerCollections.indexOf(key) >= 0 && allowed.indexOf(key) < 0) throw new Error("FORBIDDEN_COLLECTION:" + key);
    });
    allowed.forEach(function(key) {
      if (Object.prototype.hasOwnProperty.call(payload, key) && !Array.isArray(payload[key])) throw new Error("INVALID_COLLECTION:" + key);
    });
    return true;
  }

  if (["insert","delete","update_status"].indexOf(action) >= 0) {
    var ownerSheets = Object.keys(ERP_FIELD_MAP || {});
    var teamSheets = ["Leads","Clients","Projects"];
    var sheet = String(payload.sheet || (action === "insert" ? "" : "Leads"));
    var allowedSheets = role === "owner" ? ownerSheets : teamSheets;
    if (allowedSheets.indexOf(sheet) < 0) throw new Error("FORBIDDEN_SHEET");
    if (action === "insert") {
      if (["Invoices","Commercial_Quotations"].indexOf(sheet) >= 0) throw new Error("COMMERCIAL_DOCUMENT_REQUIRES_SYNC");
      if (["Materials","Cost_Sheets","Services","Suppliers","Purchase_Orders","Quotations","Sales_Orders"].indexOf(sheet) >= 0) {
        throw new Error("ERP_COLLECTION_REQUIRES_SYNC");
      }
      var data = payload.data || {};
      if (sheet === "Finance" && /^QA-LAB-FIN-PAY-/i.test(String(data.id || ""))) throw new Error("PAYMENT_FINANCE_SERVER_ONLY");
    }
    if (action === "update_status" && ["Leads","Projects"].indexOf(sheet) < 0) throw new Error("FORBIDDEN_SHEET");
    return true;
  }

  if (action === "send_cold_email") throw new Error("COLD_EMAIL_DISABLED");
  throw new Error("ACTION_NOT_ALLOWED");
}

// ============== OTOMATISASI PILLAR ==============

/**
 * erpAutoTriggerPillars_()
 * Menelusuri tab Leads untuk baris dengan status 'won' / 'Deal Menang' yang
 * belum memiliki antrean proyek bertanda token [LEAD-{id}].
 * Deal Won hanya membuat antrean proyek. Fungsi ini TIDAK menulis pemasukan
 * Finance; pemasukan hanya dicatat setelah pembayaran benar-benar dikonfirmasi.
 * Fungsi ini IDEMPOTEN: antrean yang sudah punya token tidak akan diduplikasi.
 */
function erpStableLeadEntityId_(prefix, leadId) {
  const safeId = String(leadId == null ? "" : leadId).trim()
    .replace(/[^A-Za-z0-9._:-]/g, "-")
    .slice(0, Math.max(1, 80 - prefix.length));
  return safeId ? prefix + safeId : "";
}
function erpLeadReferenceToken_(leadId) {
  return "[LEAD-" + String(leadId == null ? "" : leadId).trim() + "]";
}
function erpNormalizedClientName_(value) {
  return String(value == null ? "" : value).trim().toLowerCase().replace(/\s+/g, " ");
}
function erpEnsureLeadClient_(ss, lead, refToken) {
  const clientName = String(lead.name == null ? "" : lead.name).trim();
  const normalizedName = erpNormalizedClientName_(clientName);
  if (!normalizedName) return false;
  const clients = erpReadSheetData_(ss, "Clients");
  const existingClient = clients.find(client => erpNormalizedClientName_(client.name) === normalizedName);
  const clientProjects = erpReadSheetData_(ss, "Projects").filter(project => erpNormalizedClientName_(project.client) === normalizedName);
  const totalSpend = clientProjects.reduce((sum, project) => sum + (Number(project.value) || 0), 0);
  if (existingClient) {
    const updatedClient = Object.assign({}, existingClient, {
      phone: existingClient.phone || lead.phone || "",
      projectsCount: clientProjects.length,
      totalSpend: totalSpend
    });
    // Header-aware upsert preserves custom columns and non-standard column order.
    erpMergeSheet_(ss, "Clients", [updatedClient]);
    return false;
  }
  erpInsertRecord_(ss, "Clients", {
    id: erpStableLeadEntityId_("AUTO-CLI-LEAD-", lead.id),
    name: clientName, phone: lead.phone || "", projectsCount: clientProjects.length,
    totalSpend: totalSpend, notes: "Dikonversi dari Lead " + refToken, rating: 0, review: ""
  });
  return true;
}
/**
 * Deal Won creates one linked project and ensures one client record.
 * It deliberately does NOT create Finance income: a won contract is not cash received.
 */
function erpAutoTriggerPillars_(ss, forceLeadId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    // Validate every CRM dependency before creating or updating any related record.
    erpAssertLeadConversionSchemaReady_(ss);
    const leadsSheet = ss.getSheetByName("Leads");
    if (!leadsSheet || leadsSheet.getLastRow() <= 1) return { financeCreated: 0, projectCreated: 0, clientCreated: 0 };
    const leads = erpReadSheetData_(ss, "Leads");
    const projectsSheet = ss.getSheetByName("Projects");
    let projectCreated = 0, clientCreated = 0;
    leads.forEach(lead => {
      if (!erpIsDealMenang_(lead.status)) return;
      if (forceLeadId && String(lead.id).trim() !== String(forceLeadId).trim()) return;
      const leadId = String(lead.id == null ? "" : lead.id).trim();
      if (!leadId) return;
      const refToken = erpLeadReferenceToken_(leadId);
      const projectId = erpStableLeadEntityId_("AUTO-PRJ-LEAD-", leadId);
      const projectAlreadyExists = erpHasTokenInSheet_(ss, "Projects", refToken) ||
        (projectsSheet && erpFindRowById_(projectsSheet, projectId) !== -1);
      if (!projectAlreadyExists) {
        const deadlineDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
        erpInsertRecord_(ss, "Projects", {
          id: projectId, title: "Proyek " + (lead.name || ""), client: lead.name || "",
          value: Number(lead.value) || 0, status: "plan", deadline: deadlineDate,
          notes: "Konversi otomatis dari Lead " + refToken,
          sopChecklist: "Brief:0;Produksi:0;Review:0;Revisi:0;Delivery:0"
        });
        projectCreated++;
      }
      if (erpEnsureLeadClient_(ss, lead, refToken)) clientCreated++;
    });
    return { financeCreated: 0, projectCreated: projectCreated, clientCreated: clientCreated };
  } finally {
    lock.releaseLock();
  }
}

function erpHasTokenInSheet_(ss, sheetName, token) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return false;
  const values = sheet.getDataRange().getValues();
  for (let i = 1; i < values.length; i++) {
    const rowStr = values[i].toString();
    if (rowStr.indexOf(token) !== -1) return true;
  }
  return false;
}

function erpIsDealMenang_(status) {
  const s = String(status || "").toLowerCase().replace(/\s/g, "");
  return s === "won" || s === "dealmenang" || s === "deal-menang" || s === "dealwin";
}

function erpInsertRecord_(ss, sheetName, recordObj, keyOrder) {
  // Tab kontrak: tulis persis urutan header Sheet via erpRecordToRow_ (Tahap 3).
  if (ERP_FIELD_MAP[sheetName]) {
    erpEnsureSheet_(ss, sheetName, ERP_FIELD_MAP[sheetName].headers);
    ss.getSheetByName(sheetName).appendRow(erpRecordToRow_(sheetName, recordObj));
    return;
  }
  const sheet = erpEnsureSheet_(ss, sheetName, []);
  const headers = sheet.getLastRow() >= 1
    ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    : keyOrder || Object.keys(recordObj);
  const row = headers.map(h => {
    const val = recordObj[String(h).toLowerCase()];
    return val !== undefined && val !== null ? val : "";
  });
  sheet.appendRow(row);
}

function erpOverwriteSheet_(ss, sheetName, items, keys) {
  // Rebuilds are allowed only against an already initialized sheet contract.
  let sheet = erpAssertSheetContractReady_(ss, sheetName);
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).clearContent();
  }
  if (items && items.length > 0) {
    // Tab kontrak selalu ditulis via erpRecordToRow_ (termasuk gabungan Rating_Review).
    const rows = ERP_FIELD_MAP[sheetName]
      ? items.map(item => erpRecordToRow_(sheetName, item))
      : items.map(item => keys.map(k => item[k] !== undefined ? item[k] : ""));
    sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }
}

// ============== INSTALLABLE TRIGGER (opsional) ==============
/**
 * Jalankan fungsi ini SEKALI di editor Apps Script setelah deploy awal.
 * Akan membuat trigger onEdit (langsung saat sel diedit) dan time-driven (setiap jam).
 * Trigger ini membuat erpAutoTriggerPillars_ berjalan otomatis tanpa perlu menunggu sync_all.
 */
function erpInstallAutoTrigger_() { throw new Error('LAB_AUTO_TRIGGER_DISABLED'); }

function erpHandleAutoTrigger_(e) { throw new Error('LAB_AUTO_TRIGGER_DISABLED'); }

function erpCronDailyOutreach_() {
  Logger.log("Cold outreach otomatis dinonaktifkan. Tidak ada email yang dikirim.");
  return { status: "disabled", sent: 0 };
}

function erpInstallDailyOutreachTrigger_() {
  throw new Error("Trigger cold outreach otomatis dinonaktifkan. Pengiriman hanya boleh diaktifkan kembali setelah persetujuan Owner dan kontrol akses server tersedia.");
}

// ============== UTILITAS RESPONS ==============

/**
 * MERGE (UPSERT) — aman, tidak pernah menghapus data lama.
 * - Baris dengan ID yang sudah ada  -> diupdate (hanya jika berubah).
 * - Baris dengan ID baru            -> ditambahkan di bawah.
 * - Baris lama yang tidak dikirim   -> DIBIARKAN (tidak dihapus).
 * - Header-aware: nilai ditulis ke kolom sesuai NAMA header, bukan posisi.
 *   Kolom baru (mis. Email/Website/Industri) otomatis ditambahkan bila belum ada.
 *
 * Mengembalikan ringkasan { inserted, updated, skipped, total }.
 */
function erpMergeSheet_(ss, sheetName, items) {
  var map = ERP_FIELD_MAP[sheetName];
  // A normal data merge never creates tabs or appends schema columns.
  // Only erpSetupSheet_(), run deliberately on an approved TEST copy, may migrate schema.
  var sheet = erpAssertSheetContractReady_(ss, sheetName);

  items = items || [];
  var result = { inserted: 0, updated: 0, skipped: 0, total: items.length };
  if (items.length === 0) return result;

  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();

  // Header aktual sheet -> posisi kolom
  var headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0]
    .map(function (h) { return String(h).trim(); });

  // Bangun indeks ID -> nomor baris (ID selalu kolom 1)
  var idToRow = {};
  if (lastRow > 1) {
    var idValues = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < idValues.length; i++) {
      var key = String(idValues[i][0]).trim();
      if (key !== "") idToRow[key] = i + 2;
    }
  }

  // Ambil seluruh data sekali (untuk perbandingan & update)
  var dataRange = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, lastCol).getValues() : [];

  // Peta nama header kontrak (lowercase) -> posisi di ERP_FIELD_MAP.headers
  var contractPos = {};
  if (map) {
    map.headers.forEach(function (h, i) { contractPos[h.toLowerCase()] = i; });
  }

  // Ubah record -> array nilai SEJAJAR dengan header AKTUAL sheet (by name, case-insensitive)
  function erpBuildRow_(item) {
    var contractRow = erpRecordToRow_(sheetName, item); // sejajar ERP_FIELD_MAP.headers
    return headerRow.map(function (h) {
      var pos = contractPos[String(h).trim().toLowerCase()];
      return pos === undefined ? "" : contractRow[pos];
    });
  }

  var rowsToAppend = [];
  var seenNewIds = {}; // cegah duplikat ID di dalam 1 payload

  items.forEach(function (item) {
    var id = String(item.id === undefined || item.id === null ? "" : item.id).trim();
    if (id === "") { result.skipped++; return; }

    var newRow = erpBuildRow_(item);

    if (idToRow[id]) {
      // Baris sudah ada di sheet -> update HANYA kolom yang berubah
      var rowIdx = idToRow[id] - 2; // index di dataRange
      var oldRow = dataRange[rowIdx] || [];
      // Preserve user-owned columns outside ERP_FIELD_MAP during header-aware upserts.
      for (var c = 0; c < newRow.length; c++) {
        var headerKey = String(headerRow[c] || "").trim().toLowerCase();
        if (!Object.prototype.hasOwnProperty.call(contractPos, headerKey)) newRow[c] = oldRow[c];
      }
      var changed = false;
      for (var c = 0; c < newRow.length; c++) {
        // Normalisasi angka vs string agar tidak update palsu
        if (String(oldRow[c]) !== String(newRow[c])) { changed = true; break; }
      }
      if (changed) {
        sheet.getRange(idToRow[id], 1, 1, newRow.length).setValues([newRow]);
        result.updated++;
      } else {
        result.skipped++;
      }
    } else if (seenNewIds[id]) {
      // Duplikat ID di dalam payload yang sama -> cukup sekali
      result.skipped++;
    } else {
      seenNewIds[id] = true;
      rowsToAppend.push(newRow);
      result.inserted++;
    }
  });

  if (rowsToAppend.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rowsToAppend.length, rowsToAppend[0].length)
      .setValues(rowsToAppend);
  }

  return result;
}

function erpJsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Menu untuk menjalankan dialog PIN dari konteks Google Sheets. */
function erpOnOpen_(e) {
  SpreadsheetApp.getUi()
    .createMenu("CSK Security")
    .addItem("Setup PIN Owner & Tim", "erpSetupCSKPinCredentialsFromPrompt_")
    .addItem("Rotasi PIN Owner & Tim", "erpRotateCSKPinCredentialsFromPrompt_")
    .addItem("Audit Struktur (Read-only)", "erpAuditCSKSchemaReadOnly_")
    .addToUi();
}

function erpCskLoginWithPin_(email, pin, sessionId) { return cskLabLogin_(email, pin, sessionId); }
function erpCskRequireSession_(sessionId) { return cskLabRequireSession_(sessionId); }
function erpCskRevokeSession_(sessionId) { return cskLabLogout_(sessionId); }


var ERP_SYNC_PAYLOAD_AREAS_ = {
  leads:'Leads', clients:'Clients', projects:'Projects', finance:'Finance', memory:'Memory',
  marketingSpend:'Marketing_Spend', materials:'Materials', costSheets:'Cost_Sheets', services:'Services',
  suppliers:'Suppliers', purchaseOrders:'Purchase_Orders', quotationSnapshots:'Quotations', quotations:'Commercial_Quotations',
  invoices:'Invoices', salesOrders:'Sales_Orders', inventoryTransactions:'Inventory_Transactions'
};
function erpStableRecordFingerprint_(record) {
  if (!record) return '';
  return JSON.stringify(Object.keys(record).sort().map(function(key) { return [key, record[key]]; }));
}
function erpReadComparableRows_(ss, sheetName) {
  return erpReadSheetData(ss, sheetName).map(function(row) {
    var item = Object.assign({}, row);
    if (sheetName === 'Cost_Sheets' || sheetName === 'Purchase_Orders') {
      try { item.items = JSON.parse(item.itemsJson || '[]'); } catch (e) { item.items = []; }
    } else if (sheetName === 'Sales_Orders') {
      try { item.items = JSON.parse(item.itemsJson || '[]'); } catch (e) { item.items = []; }
      try { item.history = JSON.parse(item.historyJson || '[]'); } catch (e) { item.history = []; }
      item.sourceCostSheetSnapshot = erpParseCostSheetSnapshotValue_(item.sourceCostSheetSnapshotJson);
    } else if (sheetName === 'Quotations') {
      try { item.lines = JSON.parse(item.linesJson || '[]'); } catch (e) { item.lines = []; }
    } else if (sheetName === 'Commercial_Quotations') {
      try { item.lines = JSON.parse(item.linesJson || '[]'); } catch (e) { item.lines = []; }
      item.sourceCostSheetSnapshot = erpParseCostSheetSnapshotValue_(item.sourceCostSheetSnapshotJson);
    } else if (sheetName === 'Invoices') {
      try { item.lines = JSON.parse(item.linesJson || '[]'); } catch (e) { item.lines = []; }
    }
    return item;
  });
}
function erpValidateExpectedRecords_(ss, payload) {
  var expected = payload && payload.expectedRecords;
  if (!expected || typeof expected !== 'object' || Array.isArray(expected))
    return {ok:false,code:'EXPECTED_VERSION_REQUIRED',message:'expectedRecords wajib dikirim.'};
  var conflicts = [], missing = [], total = 0, cache = {};
  Object.keys(ERP_SYNC_PAYLOAD_AREAS_).forEach(function(area) {
    var rows = payload[area]; if (!Array.isArray(rows) || !rows.length) return;
    var sheetName = ERP_SYNC_PAYLOAD_AREAS_[area];
    if (!cache[sheetName]) {
      cache[sheetName] = {};
      erpReadComparableRows_(ss, sheetName).forEach(function(record) { cache[sheetName][String(record.id)] = record; });
    }
    var versions = expected[sheetName];
    if (!versions || typeof versions !== 'object' || Array.isArray(versions)) { missing.push(sheetName + ':expected-map'); return; }
    rows.forEach(function(record) {
      total++; var id = String(record && record.id || '');
      if (!id || !Object.prototype.hasOwnProperty.call(versions,id)) { missing.push(sheetName + ':' + id); return; }
      var current = cache[sheetName][id] || null, prior = versions[id];
      if (prior === null) { if (current) conflicts.push(sheetName + '/' + id); }
      else if (typeof prior !== 'string' || !prior || !current || erpStableRecordFingerprint_(current) !== prior)
        conflicts.push(sheetName + '/' + id);
    });
  });
  if (total < 1 || total > 40) return {ok:false,code:'SYNC_BATCH_LIMIT',message:'Batch harus berisi 1 sampai 40 record.'};
  if (missing.length) return {ok:false,code:'EXPECTED_VERSION_MISSING',message:'Versi dasar tidak lengkap: ' + missing.join(',')};
  if (conflicts.length) return {ok:false,code:'SYNC_CONFLICT',message:'Data cloud berubah. Tidak ada record yang ditimpa.',conflicts:conflicts};
  return {ok:true};
}
function erpValidateExpectedDelete_(ss, sheetName, id, expectedFingerprint) {
  if (typeof expectedFingerprint !== 'string' || !expectedFingerprint) throw new Error('EXPECTED_VERSION_REQUIRED');
  if (!ERP_FIELD_MAP[sheetName]) throw new Error('FORBIDDEN_SHEET');
  var current = erpReadComparableRows_(ss, sheetName).find(function(row) { return String(row.id) === String(id); });
  if (!current) return {alreadyAbsent:true};
  if (erpStableRecordFingerprint_(current) !== expectedFingerprint) throw new Error('SYNC_CONFLICT:' + sheetName + '/' + id);
  return {alreadyAbsent:false};
}


/**
 * Private ERP API adapter. All requests enter through the LAB Owner/Team session bridge.
 * The browser never receives an API bearer token; roles come only from LabSessionAuth.
 */
function cskLabErpApiRequest_(payload) {
  try {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("INVALID_PRIVATE_PAYLOAD");
    var action = String(payload.action || "").toLowerCase();
    if (action === "login") {
      cskLabOpenDummySpreadsheet_();
      return cskLabLogin_(payload.email, payload.pin, payload.sessionId, payload.resumeTicket);
    }
    if (action === "resume") {
      cskLabOpenDummySpreadsheet_();
      return cskLabResumeSession_(payload.resumeTicket, payload.sessionId, payload.nextResumeTicket);
    }
    if (action === "logout") {
      cskLabOpenDummySpreadsheet_();
      return cskLabLogout_(payload.sessionId, payload.resumeTicket);
    }
    var identity = cskLabRequireSession_(payload.sessionId);
    if (action === "read") {
      var ss = cskLabRequireDummySheet_();
      var readOutput = erpDoGet_({parameter:{sessionId:payload.sessionId}});
      var response = JSON.parse(readOutput.getContent());
      response.protocolVersion = 2;
      response.identity = identity;
      return response;
    }
    cskLabRequireDummySheet_();
    var clean = JSON.parse(JSON.stringify(payload));
    delete clean.clientMode;
    delete clean.token;
    delete clean.role;
    delete clean.email;
    delete clean.pin;
    clean.sessionId = payload.sessionId;
    cskLabGuardErpPost_(clean, identity);
    var output = erpDoPost_({postData:{contents:JSON.stringify(clean)}});
    var result = JSON.parse(output.getContent());
    if (result && typeof result === "object") result.protocolVersion = 2;
    return result;
  } catch (err) {
    var message = String(err && err.message ? err.message : err);
    var code = message.indexOf("SYNC_CONFLICT:") === 0 ? "SYNC_CONFLICT" : message;
    return {
      status:"error",
      code:code,
      protocolVersion:2,
      message:message === "LOGIN_INVALID" ? "Email atau PIN tidak sesuai." :
        message === "LOGIN_LOCKED_15_MIN" ? "Terlalu banyak percobaan. Coba lagi setelah 15 menit." :
        message === "PIN_NOT_CONFIGURED" ? "PIN LAB belum dikonfigurasi." :
        message === "SESSION_EXPIRED" || message === "SESSION_REVOKED" ? "Sesi berakhir. Silakan login kembali." :
        "Permintaan ERP LAB ditolak: " + message
    };
  }
}

function cskLabGuardErpId_(id) {
  var value = String(id == null ? "" : id).trim();
  if (!/^(TEST-|QA-LAB-)[A-Za-z0-9_-]{1,120}$/.test(value)) {
    throw new Error("LAB guard: only synthetic TEST- / QA-LAB- IDs are permitted.");
  }
}
function cskLabGuardErpPost_(payload, identity) {
  var action = String(payload.action || "").toLowerCase();
  if (!identity || (identity.role !== "owner" && identity.role !== "team")) throw new Error("FORBIDDEN");
  if (action === "sync_all") {
    var permitted = ["action","protocolVersion","sessionId","expectedRecords"].concat(Object.keys(ERP_SYNC_PAYLOAD_AREAS_));
    Object.keys(payload).forEach(function(key) {
      if (permitted.indexOf(key) === -1) throw new Error("LAB guard: unknown ERP sync field " + key);
    });
    if (!payload.expectedRecords || typeof payload.expectedRecords !== "object" || Array.isArray(payload.expectedRecords)) {
      throw new Error("EXPECTED_VERSION_REQUIRED");
    }
    var count = 0;
    Object.keys(ERP_SYNC_PAYLOAD_AREAS_).forEach(function(area) {
      if (!Object.prototype.hasOwnProperty.call(payload, area)) return;
      var rows = payload[area];
      if (!Array.isArray(rows)) throw new Error("LAB guard: ERP area must be an array: " + area);
      rows.forEach(function(row) {
        if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error("LAB guard: invalid ERP record");
        cskLabGuardErpId_(row.id);
        if (area === "leads") {
          var status = String(row.status || "").toLowerCase().replace(/[\s_-]/g, "");
          if (status === "won" || status === "dealmenang" || status === "dealwin") {
            throw new Error("LAB guard: won lead cannot trigger project automation in ERP LAB.");
          }
        }
        count++;
      });
    });
    if (count < 1 || count > 40) throw new Error("LAB guard: ERP batch must contain 1-40 synthetic records.");
    return true;
  }
  if (action === "delete") {
    var deleteSheets = Object.keys(ERP_SYNC_PAYLOAD_AREAS_).map(function(key){return ERP_SYNC_PAYLOAD_AREAS_[key];});
    if (deleteSheets.indexOf(String(payload.sheet || "")) < 0) throw new Error("LAB guard: ERP delete sheet not permitted.");
    cskLabGuardErpId_(payload.id);
    if (typeof payload.expectedFingerprint !== "string" || !payload.expectedFingerprint) throw new Error("EXPECTED_VERSION_REQUIRED");
    return true;
  }
  if (action === "record_finance_transaction") {
    if (identity.role !== "owner" || !payload.transaction || typeof payload.transaction !== "object") throw new Error("FORBIDDEN_FINANCE_WRITE");
    cskLabGuardErpId_(payload.transaction.id);
    return true;
  }
  if (action === "record_invoice_payment") {
    if (identity.role !== "owner" || !payload.payment || typeof payload.payment !== "object") throw new Error("FORBIDDEN_PAYMENT_WRITE");
    cskLabGuardErpId_(payload.payment.id);
    cskLabGuardErpId_(payload.payment.invoiceId);
    return true;
  }
  if (action === "reserve_sales_order_stock" || action === "release_sales_order_reservation") {
    if (identity.role !== "owner") throw new Error("FORBIDDEN_STOCK_RESERVATION");
    cskLabGuardErpId_(payload.salesOrderId);
    if (action === "release_sales_order_reservation" && !String(payload.reason || "").trim()) throw new Error("RESERVATION_RELEASE_REASON_REQUIRED");
    return true;
  }
  throw new Error("ACTION_NOT_ALLOWED");
}

/** Explicit Owner-run schema migration: add only missing ERP tabs/headers in the exact TEST spreadsheet. */
function cskLabPrepareErpSchema() {
  var ss = cskLabOpenDummySpreadsheet_();
  erpSetupSheet_();
  cskLabRequireDummySheet_();
  return {status:"success", message:"Skema ERP LAB siap. Jalankan audit read-only sebelum uji transaksi."};
}
function cskLabAuditErpSchemaReadOnly() {
  cskLabRequireDummySheet_();
  return erpAuditCSKSchemaReadOnly();
}
function cskLabErpReadinessCheck() {
  var ss = cskLabRequireDummySheet_();
  return {
    status:"success",
    labSpreadsheetVerified:ss.getId() === CSK_LAB_SHEET_ID,
    schemaTablesVerified:CSK_LAB_TABLES.length,
    erpBackendPresent:typeof erpDoPost_ === "function",
    privateSessionAuthPresent:typeof cskLabRequireSession_ === "function",
    safeSyncProtocol:2,
    maxSyncBatch:40,
    paymentLedgerServerOwned:true,
    inventoryReservationsServerOwned:true
  };
}
