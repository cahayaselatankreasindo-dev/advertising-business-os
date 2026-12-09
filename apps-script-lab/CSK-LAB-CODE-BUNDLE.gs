/**
 * CSK BUSINESS OS — SINGLE-FILE LAB BACKEND BUNDLE.
 * TEST ONLY — for the dummy CSK LAB project, never Production.
 * Source branch: lab/session-auth-bridge-20261129
 * Paste this entire file into Apps Script file Code.gs.
 * Replaces: Code.gs, LabSessionAuth.gs, LabRequestGuard.gs, LabSelfTest.gs,
 * LabHandlerVerification.gs, and TinyFishService.gs.
 */

/* ==================== Code.gs ==================== */

/**
 * CSK BUSINESS OS — APPS SCRIPT LAB BACKEND (TEST ONLY).
 *
 * This file is ONLY for the spreadsheet:
 * TEST ONLY - CSK BUSINESS OS - DATA DUMMY - JANGAN PAKAI PRODUKSI
 *
 * Requires LabSelfTest.gs, LabRequestGuard.gs and LabHandlerVerification.gs.
 * doGet/doPost are guarded against the exact LAB spreadsheet and synthetic IDs.
 * Automatic triggers and email outreach are disabled. Never copy this file into
 * the production Apps Script project and never deploy it as a public Web App.
 *
 * This source is paired with apps-script-lab/.clasp.json, which targets ONLY the isolated LAB project.
 * Deployment remains manual/owner-controlled; never use the production clasp folder.
 */

// ============== KONTRAK MAPPING (Tahap 3) ==============
// Single source of truth: header Sheet (hasil Tahap 1-2) <-> field HTML.
// - headers: urutan kolom persis seperti di Sheet (jangan diubah manual).
// - fields:  nama field yang dipakai index.html (camelCase).
// - rating/review digabung ke SATU kolom Sheet "Rating_Review" format "N | teks".
var FIELD_MAP = {
  Leads: {
    headers: ["ID", "Tanggal", "Nama", "WhatsApp", "Sumber", "EstimasiNilai", "Status", "Catatan",
              "Email", "Website", "Industri", "PIC", "JabatanPIC", "LinkedIn", "SkorPrioritas"],
    fields:  ["id", "date", "name", "phone", "source", "value", "status", "notes",
              "email", "website", "industry", "pic", "picTitle", "linkedin", "score"]
    // 8 kolom pertama = skema lama (posisi TIDAK berubah agar data lama aman).
    // 7 kolom baru (Email..SkorPrioritas) khusus data B2B / prospecting.
  },
  Clients: {
    headers: ["ID", "NamaKlien", "WhatsApp", "TotalProyek", "TotalBelanja", "Catatan", "Rating_Review"],
    fields:  ["id", "name", "phone", "projectsCount", "totalSpend", "notes", "rating", "review"]
    // NB: fields 8 item vs headers 7 kolom — rating+review digabung ke Rating_Review.
  },
  Projects: {
    headers: ["ID", "NamaProyek", "Klien", "NilaiProyek", "Status", "Deadline", "Catatan", "SOP_Checklist", "PIC_Tim"],
    fields:  ["id", "title", "client", "value", "status", "deadline", "notes", "sopChecklist", "pic"]
  },
  Finance: {
    headers: ["ID", "Tanggal", "Tipe", "Kategori", "Nominal", "Keterangan", "ProjectID"],
    fields:  ["id", "date", "type", "category", "amount", "description", "projectId"]
  },
  Memory: {
    headers: ["ID", "Tanggal", "Kategori", "Judul", "Isi"],
    fields:  ["id", "date", "category", "title", "content"]
  },
  Marketing_Spend: {
    headers: ["ID", "Tanggal", "Platform", "Kampanye", "Budget", "Terpakai", "LeadsDihasilkan", "Catatan"],
    fields:  ["id", "date", "platform", "campaign", "budget", "spent", "leadsGenerated", "notes"]
  },
  Costings: {
    headers: ["ID", "Tanggal", "Klien", "NamaPekerjaan", "ModelProduksi", "LeadID", "ItemsJSON", "BiayaLangsung", "OverheadPersen", "OverheadNominal", "CadanganPersen", "CadanganNominal", "HPP", "MarginPersen", "HargaPenawaran", "Status", "ProjectID", "Catatan", "NomorQuotation", "VersiQuotation", "MasaBerlakuHari", "WaktuPengerjaanHari", "SyaratPembayaran", "RuangLingkup", "DisetujuiPada", "POConfirmedAt", "RiwayatQuotationJSON", "DikirimPada"],
    fields:  ["id", "date", "client", "title", "productionModel", "leadId", "itemsJson", "directCost", "overheadPct", "overheadAmount", "contingencyPct", "contingencyAmount", "hpp", "marginPct", "sellingPrice", "status", "projectId", "notes", "quoteNo", "quoteVersion", "validityDays", "deliveryDays", "paymentTerms", "scope", "approvedAt", "poConfirmedAt", "quoteHistoryJson", "sentAt"]
  },
  Project_Costs: {
    headers: ["ID", "Tanggal", "ProjectID", "Kategori", "Sumber", "Deskripsi", "Vendor", "Qty", "HargaSatuan", "Nominal", "StatusPembayaran", "Referensi", "Catatan"],
    fields:  ["id", "date", "projectId", "category", "source", "description", "vendor", "qty", "unitCost", "amount", "paymentStatus", "reference", "notes"]
  }
};
var RATING_REVIEW_SEP = " | ";

// Pecah "N | teks" -> {rating, review}. Tahan: kosong, tanpa separator, rating non-angka.
function splitRatingReview_(cell) {
  var s = String(cell == null ? "" : cell);
  var i = s.indexOf(RATING_REVIEW_SEP);
  if (i === -1) {
    var n = parseInt(s, 10);
    return { rating: isNaN(n) ? 0 : n, review: (s && isNaN(n)) ? s : "" };
  }
  var num = parseInt(s.slice(0, i).trim(), 10);
  return { rating: isNaN(num) ? 0 : num, review: s.slice(i + RATING_REVIEW_SEP.length).trim() };
}

function joinRatingReview_(rating, review) {
  var n = Number(rating) || 0;
  var t = String(review == null ? "" : review).trim();
  return n + RATING_REVIEW_SEP + t;
}

// Sheet row (array, urutan header Sheet) -> objek field HTML.
// Header-aware: memetakan berdasarkan NAMA kolom (tahan beda huruf besar/kecil
// dan tahan kolom yang urutannya bergeser).
function rowToRecord_(sheetName, row, headerRow) {
  var map = FIELD_MAP[sheetName];
  var rec = {};
  if (!map) return rec;

  // Tanpa headerRow (mis. dipanggil tanpa header) -> fallback ke urutan FIELD_MAP.
  if (!headerRow) {
    if (sheetName === "Clients") {
      rec.id = row[0]; rec.name = row[1]; rec.phone = row[2];
      rec.projectsCount = row[3]; rec.totalSpend = row[4]; rec.notes = row[5];
      var rr = splitRatingReview_(row[6]);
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
    var rr2 = splitRatingReview_(raw);
    rec.rating = rr2.rating;
    rec.review = rr2.review;
  }
  return rec;
}

// Objek field HTML -> array urutan header Sheet (siap setValues/appendRow).
function recordToRow_(sheetName, obj) {
  var map = FIELD_MAP[sheetName];
  if (!map) return [];
  obj = obj || {};
  if (sheetName === "Clients") {
    return [obj.id, obj.name, obj.phone, obj.projectsCount, obj.totalSpend, obj.notes,
      joinRatingReview_(obj.rating, obj.review)];
  }
  return map.fields.map(function (f) {
    var v = obj[f];
    return (v === undefined || v === null) ? "" : v;
  });
}

// ============== BANTUAN SETUP & HELPER ==============

function setupSheet_() {
  // This setup helper is intentionally locked to the verified dummy LAB spreadsheet.
  const ss = cskLabRequireDummySheet_();

  // 5 Tab lama — tidak diubah strukturnya
  const legacySheets = [
    { name: "Leads",          headers: ["ID", "Tanggal", "Nama", "WhatsApp", "Sumber", "EstimasiNilai", "Status", "Catatan"] },
    { name: "Clients",        headers: ["ID", "NamaKlien", "WhatsApp", "TotalProyek", "TotalBelanja", "Catatan"] },
    { name: "Projects",       headers: ["ID", "NamaProyek", "Klien", "NilaiProyek", "Status", "Deadline", "Catatan"] },
    { name: "Finance",        headers: ["ID", "Tanggal", "Tipe", "Kategori", "Nominal", "Keterangan"] },
    { name: "Memory",         headers: ["ID", "Tanggal", "Kategori", "Judul", "Isi"] }
  ];

  legacySheets.forEach(s => ensureSheet_(ss, s.name, s.headers));

  // Tambah kolom SOP_Checklist ke tab Projects (jika belum ada)
  ensureColumn_(ss, "Projects", "SOP_Checklist");

  // Tambah kolom Rating_Review ke tab Clients (jika belum ada)
  ensureColumn_(ss, "Clients", "Rating_Review");

  // Tab baru: Marketing_Spend (Pilar Pemasaran)
  const marketingHeaders = ["ID", "Tanggal", "Platform", "Kampanye", "Budget", "Terpakai", "LeadsDihasilkan", "Catatan"];
  ensureSheet_(ss, "Marketing_Spend", marketingHeaders);

  // Normalisasi header, deduplikasi, dan migrasi kolom kontrak dalam satu pass.
  Object.keys(FIELD_MAP).forEach(function (name) {
    ensureAllHeaders_(ss, name);
  });

  // Hapus sheet kosong bawaan Google (Sheet1 / Sheet 1) bila masih ada
  const defaultSheet = ss.getSheetByName("Sheet1") || ss.getSheetByName("Sheet 1");
  if (defaultSheet && defaultSheet.getLastRow() === 0 && ss.getSheets().length > 1) {
    ss.deleteSheet(defaultSheet);
  }
}

function ensureSheet_(ss, sheetName, headers) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) sheet = ss.insertSheet(sheetName);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight("bold")
      .setBackground("#1C2333")
      .setFontColor("#FFFFFF");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// Tambahkan satu kolom di akhir sheet jika belum ada
function ensureColumn_(ss, sheetName, columnName) {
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
 * Pastikan SEMUA header di FIELD_MAP[sheetName].headers ada di sheet.
 * Kolom lama TIDAK digeser; kolom baru hanya ditambahkan di KANAN.
 * Pencocokan TIDAK case-sensitive (TANGGAL == Tanggal == tanggal).
 * Aman untuk sheet yang sudah berisi data (migrasi skema).
 */
function ensureAllHeaders_(ss, sheetName) {
  var map = FIELD_MAP[sheetName];
  if (!map) return [];
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(map.headers);
    sheet.getRange(1, 1, 1, map.headers.length)
      .setFontWeight("bold").setBackground("#1C2333").setFontColor("#FFFFFF");
    sheet.setFrozenRows(1);
    return map.headers.slice();
  }

  var lastCol = sheet.getLastColumn();
  var headerRow = lastCol > 0
    ? sheet.getRange(1, 1, 1, lastCol).getValues()[0]
    : [];
  var seen = Object.create(null);
  var keepCols = [];

  headerRow.forEach(function (h, i) {
    var key = String(h).trim().toLowerCase();
    if (key === "" || Object.prototype.hasOwnProperty.call(seen, key)) return;
    seen[key] = true;
    keepCols.push(i);
  });

  // Deduplicate/compact headers and their data in one pass.
  if (keepCols.length !== lastCol) {
    var data = sheet.getDataRange().getValues();
    var newRows = data.map(function (row) {
      return keepCols.map(function (index) { return row[index]; });
    });
    sheet.clear();
    if (newRows.length && newRows[0].length) {
      sheet.getRange(1, 1, newRows.length, newRows[0].length).setValues(newRows);
      sheet.getRange(1, 1, 1, newRows[0].length)
        .setFontWeight("bold").setBackground("#1C2333").setFontColor("#FFFFFF");
      sheet.setFrozenRows(1);
    }
    headerRow = newRows[0] || [];
  }

  var current = headerRow.map(function (h) { return String(h).trim().toLowerCase(); });
  map.headers.forEach(function (h) {
    if (current.indexOf(h.toLowerCase()) === -1) {
      var col = headerRow.length + 1;
      sheet.getRange(1, col).setValue(h);
      sheet.getRange(1, col)
        .setFontWeight("bold")
        .setBackground("#1C2333")
        .setFontColor("#FFFFFF");
      headerRow.push(h);
      current.push(h.toLowerCase());
    }
  });
  return headerRow.map(function (h) { return String(h).trim(); });
}

// Bersihkan kolom HEADER DUPLIKAT (mis. "Tanggal" & "TANGGAL" muncul 2x).
// Menyimpan kemunculan PERTAMA saja; kolom duplikat dihapus.
// Sekaligus merapikan urutan jadi persis FIELD_MAP.headers (jika tab kontrak).
// Aman: data kolom yang dipertahankan ikut dipindah, isi tidak hilang.
function dedupeHeaders_(ss, sheetName) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() === 0) return 0;

  var lastCol = sheet.getLastColumn();
  if (lastCol <= 1) return 0;

  var headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var seen = {};
  var keepCols = []; // index kolom (0-based) yang dipertahankan

  headerRow.forEach(function (h, i) {
    var key = String(h).trim().toLowerCase();
    if (key === "") return;                 // kolom tanpa judul -> buang
    if (seen[key]) return;                  // duplikat -> buang
    seen[key] = true;
    keepCols.push(i);
  });

  if (keepCols.length === lastCol) return 0; // tidak ada duplikat

  // Ambil seluruh data, lalu tulis ulang hanya kolom yang dipertahankan.
  var data = sheet.getDataRange().getValues();
  var newRows = data.map(function (r) {
    return keepCols.map(function (i) { return r[i]; });
  });

  sheet.clear();
  sheet.getRange(1, 1, newRows.length, newRows[0].length).setValues(newRows);
  sheet.getRange(1, 1, 1, newRows[0].length)
    .setFontWeight("bold").setBackground("#1C2333").setFontColor("#FFFFFF");
  sheet.setFrozenRows(1);

  var removed = lastCol - keepCols.length;
  Logger.log("dedupeHeaders[" + sheetName + "]: hapus " + removed + " kolom duplikat.");
  return removed;
}

function findRowById_(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === String(id).trim()) return i + 2;
  }
  return -1;
}

function readSheetData_(ss, sheetName) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  const values = sheet.getDataRange().getValues();
  const headerRow = values[0];
  const rows = values.slice(1);
  // Tab kontrak: pakai FIELD_MAP agar key persis field HTML (Tahap 3).
  // Header-aware: kolom dipetakan berdasarkan NAMA, bukan posisi.
  if (FIELD_MAP[sheetName]) return rows.map(r => rowToRecord_(sheetName, r, headerRow));
  const headers = values[0];
  return rows.map(r => {
    const obj = {};
    headers.forEach((h, idx) => { obj[String(h).toLowerCase()] = r[idx]; });
    return obj;
  });
}

// ============== KEAMANAN: TOKEN + PROTOKOL API (STAGED / NOT YET DEPLOYED) ==============
// Protocol 2 rejects stale PWA clients that still send the legacy full-sync contract.
// This is a compatibility guard, NOT user authentication or concurrency control.
var CSK_API_PROTOCOL_VERSION = 2;

function protocolMismatchResponse_() {
  return jsonResponse_({
    status: "error",
    code: "CLIENT_PROTOCOL_MISMATCH",
    protocolVersion: CSK_API_PROTOCOL_VERSION,
    message: "Versi aplikasi tidak didukung. Muat ulang CSK Business OS sebelum sinkronisasi."
  });
}

var CSK_SYNC_PAYLOAD_AREAS_ = {
  leads: "Leads", clients: "Clients", projects: "Projects",
  finance: "Finance", memory: "Memory", marketingSpend: "Marketing_Spend",
  costings: "Costings", projectCosts: "Project_Costs"
};
var CSK_SYNC_MAX_RECORDS_PER_REQUEST_ = 40;

function stableRecordFingerprint_(record) {
  if (!record) return "";
  var keys = Object.keys(record).sort();
  return JSON.stringify(keys.map(function (key) { return [key, record[key]]; }));
}

function findRecordById_(ss, sheetName, id) {
  var rows = readSheetData_(ss, sheetName);
  var target = String(id);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].id) === target) return rows[i];
  }
  return null;
}

/**
 * Compare every sync_all upsert with the record version the client edited.
 * Must run while holding the script lock, immediately before the write.
 * A null expected fingerprint means the record must still be absent.
 */
function validateExpectedRecords_(ss, payload) {
  var expectedRecords = payload.expectedRecords;
  if (!expectedRecords || typeof expectedRecords !== "object" || Array.isArray(expectedRecords)) {
    return { ok: false, code: "EXPECTED_VERSION_REQUIRED",
      message: "Sinkronisasi ditolak: expectedRecords wajib dikirim." };
  }
  var missing = [];
  var conflicts = [];
  var totalRecords = 0;
  var currentBySheet = Object.create(null);
  Object.keys(CSK_SYNC_PAYLOAD_AREAS_).forEach(function (area) {
    if (!(area in payload)) return;
    var items = payload[area];
    if (!Array.isArray(items)) {
      missing.push(area + " bukan array");
      return;
    }
    if (!items.length) return;
    totalRecords += items.length;
    if (totalRecords > CSK_SYNC_MAX_RECORDS_PER_REQUEST_) return;

    var sheetName = CSK_SYNC_PAYLOAD_AREAS_[area];
    var versions = expectedRecords[sheetName];
    if (!versions || typeof versions !== "object" || Array.isArray(versions)) {
      missing.push(sheetName);
      return;
    }

    // Read each sheet once per request, then compare all records in memory.
    // This avoids a full Sheets read for every item in a large sync batch.
    if (!currentBySheet[sheetName]) {
      currentBySheet[sheetName] = Object.create(null);
      readSheetData_(ss, sheetName).forEach(function (record) {
        if (record && record.id !== undefined && record.id !== null) {
          currentBySheet[sheetName][String(record.id)] = record;
        }
      });
    }
    var seenIds = Object.create(null);
    items.forEach(function (item) {
      var id = String(item && item.id != null ? item.id : "").trim();
      if (!id || !Object.prototype.hasOwnProperty.call(versions, id)) {
        missing.push(sheetName + "/" + id);
        return;
      }
      if (Object.prototype.hasOwnProperty.call(seenIds, id)) {
        // Preserve legacy idempotent behavior for exact duplicate payload rows,
        // but reject ambiguous duplicates that disagree about the desired record.
        if (stableRecordFingerprint_(seenIds[id]) !== stableRecordFingerprint_(item)) {
          missing.push(sheetName + "/" + id + " duplikat berbeda");
        }
        return;
      }
      seenIds[id] = item;
      var expected = versions[id];
      var current = currentBySheet[sheetName][id] || null;
      if (expected === null) {
        if (current) conflicts.push(sheetName + "/" + id);
      } else if (typeof expected !== "string" || !expected ||
          !current || stableRecordFingerprint_(current) !== expected) {
        conflicts.push(sheetName + "/" + id);
      }
    });
  });
  if (totalRecords > CSK_SYNC_MAX_RECORDS_PER_REQUEST_) {
    return { ok: false, code: "SYNC_BATCH_LIMIT",
      message: "Maksimum " + CSK_SYNC_MAX_RECORDS_PER_REQUEST_ + " record per batch. Pecah sinkronisasi menjadi beberapa batch." };
  }
  if (missing.length) {
    return { ok: false, code: "EXPECTED_VERSION_REQUIRED",
      message: "Versi dasar record tidak lengkap atau ID duplikat. Tidak ada data yang diubah.", conflicts: missing };
  }
  if (conflicts.length) {
    return { ok: false, code: "SYNC_CONFLICT",
      message: "Data cloud berubah sejak terakhir dibaca. Tidak ada data yang diubah.", conflicts: conflicts };
  }
  return { ok: true };
}

function validateExpectedUpdate_(ss, sheetName, id, expectedFingerprint) {
  if (typeof expectedFingerprint !== "string" || !expectedFingerprint) {
    return { ok: false, code: "EXPECTED_VERSION_REQUIRED",
      message: "Pembaruan status ditolak: expectedFingerprint wajib dikirim." };
  }
  var current = findRecordById_(ss, sheetName, id);
  if (!current || stableRecordFingerprint_(current) !== expectedFingerprint) {
    return { ok: false, code: "SYNC_CONFLICT",
      message: "Record berubah atau sudah dihapus oleh perangkat lain. Tidak ada data yang diubah.",
      conflicts: [sheetName + "/" + String(id)] };
  }
  return { ok: true, record: current };
}

function validateExpectedDelete_(ss, sheetName, id, expectedFingerprint) {
  if (typeof expectedFingerprint !== "string" || !expectedFingerprint) {
    return { ok: false, code: "EXPECTED_VERSION_REQUIRED",
      message: "Penghapusan ditolak: expectedFingerprint wajib dikirim." };
  }
  var current = findRecordById_(ss, sheetName, id);
  if (!current || stableRecordFingerprint_(current) !== expectedFingerprint) {
    return { ok: false, code: "SYNC_CONFLICT",
      message: "Record berubah atau sudah dihapus oleh perangkat lain. Tidak ada data yang diubah.",
      conflicts: [sheetName + "/" + String(id)] };
  }
  return { ok: true };
}

// Backward-compatible server-side helper required by the isolated LAB test
// harness; it returns only the Owner credential inside Apps Script.
function getApiToken_() {
  return getApiTokens_().owner;
}

// Server-side role authentication. API_TOKEN remains a temporary Owner-only
// migration fallback; setupApiTokens_() replaces it with separate role secrets.
function getApiTokens_() {
  var props = PropertiesService.getScriptProperties();
  return {
    owner: props.getProperty("OWNER_API_TOKEN") || props.getProperty("API_TOKEN") || "",
    team: props.getProperty("TEAM_API_TOKEN") || ""
  };
}

function generateApiToken_() {
  return Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "");
}

/**
 * Run once after deploying this backend. It rotates both role credentials.
 * Copy OWNER_API_TOKEN and TEAM_API_TOKEN from Project Settings > Script Properties.
 * Never store either value in source control or share the Owner token with Team.
 */
function setupApiTokens_() {
  var props = PropertiesService.getScriptProperties();
  props.setProperty("OWNER_API_TOKEN", generateApiToken_());
  props.setProperty("TEAM_API_TOKEN", generateApiToken_());
  props.deleteProperty("API_TOKEN");
  Logger.log("Owner and Team API tokens generated in Script Properties. Do not share the Owner token.");
  return { ownerConfigured: true, teamConfigured: true };
}

// Legacy menu entry now rotates both credentials; update old setup instructions.
function setupApiToken_() {
  return setupApiTokens_();
}

function secureTokenEquals_(provided, expected) {
  provided = String(provided || "");
  expected = String(expected || "");
  if (!provided || !expected || expected.length < 20 || provided.length !== expected.length) return false;
  var diff = 0;
  for (var i = 0; i < expected.length; i++) diff |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

function getRequestRole_(payload) {
  var tokens = getApiTokens_();
  // Bearer credentials are accepted only from authenticated POST JSON bodies.
  // Never fall back to query parameters or a second positional token argument.
  var provided = payload && typeof payload === "object" ? (payload.token || "") : "";
  if (secureTokenEquals_(provided, tokens.owner)) return "owner";
  if (secureTokenEquals_(provided, tokens.team)) return "team";
  return "";
}

function isAuthorized_(payload) {
  return getRequestRole_(payload) !== "";
}

function isSheetAllowedForRole_(role, sheetName) {
  var ownerSheets = Object.keys(FIELD_MAP);
  var teamSheets = ["Leads", "Clients", "Projects"];
  var allowed = role === "owner" ? ownerSheets : (role === "team" ? teamSheets : []);
  return allowed.indexOf(sheetName) !== -1;
}

function unauthorizedResponse_() {
  return jsonResponse_({ status: "error", code: "UNAUTHORIZED", protocolVersion: CSK_API_PROTOCOL_VERSION, message: "Tidak diizinkan: token akses tidak valid atau belum dikonfigurasi." });
}

function forbiddenResponse_(message) {
  return jsonResponse_({ status: "error", code: "FORBIDDEN", protocolVersion: CSK_API_PROTOCOL_VERSION, message: message || "Role ini tidak memiliki izin untuk operasi tersebut." });
}

// ============== GET — DISABLED (AUTHENTICATED READS USE POST) ==============

function doGet(e) {
  if (e && e.parameter && e.parameter.view === "erp") return cskLabServeErpShell_();
  var isAppView = !!(e && e.parameter && e.parameter.view === "app");
  try {
    // The Web App manifest is restricted to MYSELF / USER_DEPLOYING.
    // The setup form is inert until its server-side submit handler validates Owner,
    // the exact dummy spreadsheet, and the one-time setup constraints.
    if (e && e.parameter && e.parameter.view === "pin-setup") {
      var setupOutput = HtmlService.createHtmlOutputFromFile("PinSetup");
      return setupOutput
        .addMetaTag("viewport", "width=device-width, initial-scale=1, viewport-fit=cover")
        .setTitle("CSK LAB — PIN Setup");
    }

    if (e && e.parameter && e.parameter.view === "app") {
      // This GET serves only the static login shell, never business data.
      // Do not block its first paint on spreadsheet scans or API-token checks.
      // Login and every private API operation independently enforce the LAB guard.
      var apiUrl = ScriptApp.getService().getUrl();
      if (!apiUrl) throw new Error("URL Web App belum tersedia. Deploy LAB privat terlebih dahulu.");
      var template = HtmlService.createTemplateFromFile("Index");
      template.apiUrl = apiUrl;
      return template.evaluate().setTitle("CSK Business OS — Private LAB");
    }

    // Non-UI GET routes remain behind the full LAB guard.
    cskLabGuardRead_();
    return jsonResponse_({ status: "error", code: "POST_REQUIRED", protocolVersion: CSK_API_PROTOCOL_VERSION,
      message: "GET tidak menyediakan data. Buka UI privat dengan view=app; API data tetap melalui bridge POST." });
  } catch (err) {
    if (isAppView) return cskLabStartupErrorOutput_(err);
    return jsonResponse_({ status: "error", code: "LAB_GUARD_ERROR", protocolVersion: CSK_API_PROTOCOL_VERSION, message: err.toString() });
  }
}

// A failed startup must be readable in the browser instead of looking like a blank page.

function cskLabServeErpShell_() {
  try {
    cskLabOpenDummySpreadsheet_();
    var erpUrl = ScriptApp.getService().getUrl();
    if (!erpUrl) throw new Error("URL Web App LAB belum tersedia.");
    var erpTemplate = HtmlService.createTemplateFromFile("ErpIndex");
    erpTemplate.apiUrl = erpUrl;
    return erpTemplate.evaluate().setTitle("CSK Business OS — ERP LAB");
  } catch (err) {
    return cskLabStartupErrorOutput_(err);
  }
}

function cskLabStartupErrorOutput_(error) {
  var message = String(error && error.message ? error.message : error || "Kesalahan tidak diketahui.").slice(0, 240);
  var escapedMessage = message.replace(/[&<>"']/g, function (character) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
  });
  var html = '<!doctype html><html lang="id"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>CSK Business OS — LAB startup error</title>' +
    '<style>body{margin:0;padding:24px;background:#101827;color:#f8fafc;font:16px system-ui,sans-serif}' +
    'main{max-width:680px;margin:8vh auto;padding:28px;background:#1e293b;border:1px solid #475569;border-radius:18px}' +
    'h1{font-size:23px;margin:8px 0 12px}p{color:#cbd5e1;line-height:1.6}' +
    'pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:14px;background:#0f172a;border-radius:10px;color:#fbbf24}' +
    '</style></head><body><main><strong>CSK BUSINESS OS · PRIVATE LAB</strong>' +
    '<h1>Aplikasi belum dapat dimuat</h1>' +
    '<p>Server gagal menyiapkan halaman login. Belum ada data bisnis yang dibuka.</p>' +
    '<pre>' + escapedMessage + '</pre>' +
    '<p>Periksa Apps Script → Executions untuk detail teknis, lalu muat ulang halaman setelah masalah diperbaiki.</p>' +
    '</main></body></html>';
  return HtmlService.createHtmlOutput(html).setTitle("CSK Business OS — LAB startup error");
}

function cskPrivateInclude_(filename) {
  if (filename !== "AppsScriptBridge") throw new Error("Template include tidak diizinkan.");
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * Private HtmlService transport. Browser-supplied tokens are discarded; the
 * Owner token is read from LAB Script Properties and never returned to client.
 * Access is additionally restricted by the MYSELF deployment manifest and the
 * exact TEST ONLY spreadsheet guard.
 */
function cskLabApiRequest(payload) {
  if (payload && payload.clientMode === "erp") return cskLabErpApiRequest_(payload);
  try {
    cskLabRequireDummySheet_();
    cskLabGuardRead_();
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error("INVALID_PRIVATE_PAYLOAD");
    }

    var action = String(payload.action || "").toLowerCase();
    if (action === "login") {
      return cskLabLogin_(payload.email, payload.pin, payload.sessionId, payload.resumeTicket);
    }
    if (action === "resume") {
      return cskLabResumeSession_(payload.resumeTicket, payload.sessionId, payload.nextResumeTicket);
    }
    if (action === "logout") {
      return cskLabLogout_(payload.sessionId, payload.resumeTicket);
    }
    if (["read", "sync_all", "delete"].indexOf(action) === -1) {
      throw new Error("ACTION_NOT_ALLOWED");
    }

    // The role is derived only from the server-side session. Never trust a
    // browser-supplied role or bearer token when selecting internal credentials.
    var identity = cskLabRequireSession_(payload.sessionId);
    var tokens = getApiTokens_();
    var internalToken = identity.role === "owner" ? tokens.owner : tokens.team;
    if (!internalToken || internalToken.length < 20) throw new Error("ROLE_CREDENTIAL_NOT_CONFIGURED");

    var clean = JSON.parse(JSON.stringify(payload));
    delete clean.token;
    delete clean.sessionId;
    delete clean.role;
    delete clean.email;
    delete clean.pin;
    delete clean.clientMode;
    clean.action = action;
    clean.protocolVersion = CSK_API_PROTOCOL_VERSION;
    clean.token = internalToken;

    var output = doPost({ postData: { contents: JSON.stringify(clean) } });
    return JSON.parse(output.getContent());
  } catch (err) {
    var message = String(err && err.message ? err.message : err);
    return {
      status: "error",
      code: message,
      protocolVersion: CSK_API_PROTOCOL_VERSION,
      message: message === "LOGIN_INVALID" ? "Email atau PIN tidak sesuai." :
        message === "LOGIN_LOCKED_15_MIN" ? "Terlalu banyak percobaan. Coba lagi setelah 15 menit." :
        message === "PIN_NOT_CONFIGURED" ? "PIN LAB belum dikonfigurasi. PIN yang ada tidak diubah." :
        message === "SESSION_EXPIRED" || message === "SESSION_REVOKED" ? "Sesi berakhir. Silakan login kembali." :
        "Permintaan privat ditolak."
    };
  }
}

// ============== POST — CRUD (sync_all, insert, update_status) ==============

function doPost(e) {
  var apiLock = null;
  var lockAcquired = false;
  try {
    const payload = JSON.parse(e.postData.contents);
    // LAB-only: validate synthetic IDs, allowed actions, payload fields and expected versions.
    cskLabGuardPost_(payload);
    // Authenticate before disclosing protocol details or processing a write.
    var role = getRequestRole_(payload);
    if (!role) return unauthorizedResponse_();
    // Reject legacy/stale write contracts before any sheet mutation.
    if (Number(payload.protocolVersion) !== CSK_API_PROTOCOL_VERSION) return protocolMismatchResponse_();

    // Serialize the read-check-write section across all clients of this script.
    apiLock = LockService.getScriptLock();
    apiLock.waitLock(30000);
    lockAcquired = true;
    const ss = cskLabRequireDummySheet_();
    const action = (payload.action || "").toLowerCase();

    switch (action) {

      // --- read: authenticated read of the isolated dummy LAB spreadsheet ---
      case "read": {
        var allowedReadKeys = ["action", "token", "protocolVersion"];
        var unknownReadKeys = Object.keys(payload).filter(function (key) { return allowedReadKeys.indexOf(key) === -1; });
        if (unknownReadKeys.length) return jsonResponse_({ status: "error", code: "INVALID_PAYLOAD",
          protocolVersion: CSK_API_PROTOCOL_VERSION, message: "Field pembacaan tidak dikenal: " + unknownReadKeys.join(", ") });
        const result = {
          leads: readSheetData_(ss, "Leads"), clients: readSheetData_(ss, "Clients"), projects: readSheetData_(ss, "Projects"),
          finance: role === "owner" ? readSheetData_(ss, "Finance") : [], memory: role === "owner" ? readSheetData_(ss, "Memory") : [],
          marketingSpend: role === "owner" ? readSheetData_(ss, "Marketing_Spend") : [], costings: role === "owner" ? readSheetData_(ss, "Costings") : [],
          projectCosts: role === "owner" ? readSheetData_(ss, "Project_Costs") : [], lastSynced: new Date().toISOString(), role: role
        };
        return jsonResponse_({ status: "success", protocolVersion: CSK_API_PROTOCOL_VERSION, data: result });
      }

      // --- sync_all (MERGE / UPSERT — tidak pernah menghapus data lama) ---
      // Aman: lead yang sudah ada di Sheets tetap tersimpan; hanya ditambah/diupdate.
      case "sync_all": {
        // Strict contract: reject unknown keys instead of silently ignoring typos
        // or accepting forged client-only role metadata.
        var allowedSyncKeys = ["action", "token", "protocolVersion", "expectedRecords"]
          .concat(Object.keys(CSK_SYNC_PAYLOAD_AREAS_));
        var unknownSyncKeys = Object.keys(payload).filter(function (key) {
          return allowedSyncKeys.indexOf(key) === -1;
        });
        if (unknownSyncKeys.length) return jsonResponse_({
          status: "error", code: "INVALID_PAYLOAD", protocolVersion: CSK_API_PROTOCOL_VERSION,
          message: "Field sinkronisasi tidak dikenal: " + unknownSyncKeys.join(", ")
        });
        // Team may only submit Leads, Clients, and Projects. Reject rather than
        // silently accepting private data in a forged or stale payload.
        Object.keys(CSK_SYNC_PAYLOAD_AREAS_).forEach(function (area) {
          if (Object.prototype.hasOwnProperty.call(payload, area) &&
              !isSheetAllowedForRole_(role, CSK_SYNC_PAYLOAD_AREAS_[area])) {
            throw new Error("Role " + role + " tidak boleh menyinkronkan " + CSK_SYNC_PAYLOAD_AREAS_[area] + ".");
          }
        });
        var expectedCheck = validateExpectedRecords_(ss, payload);
        if (!expectedCheck.ok) return jsonResponse_({
          status: "error", code: expectedCheck.code, protocolVersion: CSK_API_PROTOCOL_VERSION,
          message: expectedCheck.message, conflicts: expectedCheck.conflicts || []
        });
        var mergeSummary = {};
        if (payload.leads)          mergeSummary.Leads           = mergeSheet_(ss, "Leads",           payload.leads);
        if (payload.clients)        mergeSummary.Clients         = mergeSheet_(ss, "Clients",         payload.clients);
        if (payload.projects)       mergeSummary.Projects        = mergeSheet_(ss, "Projects",        payload.projects);
        if (payload.finance)        mergeSummary.Finance         = mergeSheet_(ss, "Finance",         payload.finance);
        if (payload.memory)         mergeSummary.Memory          = mergeSheet_(ss, "Memory",          payload.memory);
        if (payload.marketingSpend) mergeSummary.Marketing_Spend = mergeSheet_(ss, "Marketing_Spend", payload.marketingSpend);
        if (payload.costings)       mergeSummary.Costings        = mergeSheet_(ss, "Costings",        payload.costings);
        if (payload.projectCosts)   mergeSummary.Project_Costs   = mergeSheet_(ss, "Project_Costs",   payload.projectCosts);
        // Only an Owner write that actually contains a won lead may trigger
        // the explicitly opt-in project automation. Team edits and unrelated
        // module syncs must never activate Owner-side automation.
        var hasWonLeadInPayload = role === "owner" && Array.isArray(payload.leads) &&
          payload.leads.some(function (lead) { return isDealMenang_(lead && lead.status); });
        if (hasWonLeadInPayload) autoTriggerPillars_(ss);
        return jsonResponse_({ status: "success", message: "Data di-merge (tidak ada yang dihapus)", summary: mergeSummary });
      }

      // --- delete: hapus 1 baris berdasarkan ID (dipakai tombol hapus di app) ---
      case "delete": {
        var allowedDeleteKeys = ["action", "token", "protocolVersion", "sheet", "id", "expectedFingerprint"];
        var unknownDeleteKeys = Object.keys(payload).filter(function (key) {
          return allowedDeleteKeys.indexOf(key) === -1;
        });
        if (unknownDeleteKeys.length) return jsonResponse_({
          status: "error", code: "INVALID_PAYLOAD", protocolVersion: CSK_API_PROTOCOL_VERSION,
          message: "Field penghapusan tidak dikenal: " + unknownDeleteKeys.join(", ")
        });
        const sheetName = payload.sheet || "Leads";
        const delId = payload.id;
        if (!isSheetAllowedForRole_(role, sheetName)) return forbiddenResponse_("Role " + role + " tidak boleh menghapus data " + sheetName + ".");
        if (!delId) throw new Error("Parameter id diperlukan untuk aksi delete.");
        if (!FIELD_MAP[sheetName]) return jsonResponse_({
          status: "error", code: "INVALID_SHEET", protocolVersion: CSK_API_PROTOCOL_VERSION,
          message: "Penghapusan hanya diizinkan untuk tab Business OS yang terdaftar."
        });
        const sheet = ss.getSheetByName(sheetName);
        if (!sheet) throw new Error("Tab '" + sheetName + "' tidak ditemukan.");
        const rowNum = findRowById_(sheet, delId);
        // Idempotent delete: if another device already removed this record, no write is needed.
        if (rowNum === -1) {
          return jsonResponse_({
            status: "success", protocolVersion: CSK_API_PROTOCOL_VERSION,
            message: "Baris " + delId + " tidak ada (sudah terhapus)."
          });
        }
        // For an existing row, require the exact baseline fingerprint before deleting.
        var deleteCheck = validateExpectedDelete_(ss, sheetName, delId, payload.expectedFingerprint);
        if (!deleteCheck.ok) return jsonResponse_({
          status: "error", code: deleteCheck.code, protocolVersion: CSK_API_PROTOCOL_VERSION,
          message: deleteCheck.message, conflicts: deleteCheck.conflicts || []
        });
        sheet.deleteRow(rowNum);
        return jsonResponse_({
          status: "success", protocolVersion: CSK_API_PROTOCOL_VERSION,
          message: "Baris " + delId + " dihapus dari " + sheetName
        });
      }

      // --- insert: tambahkan 1 baris ke tab tertentu ---
      case "insert": {
        var allowedInsertKeys = ["action", "token", "protocolVersion", "sheet", "data", "expectedAbsent"];
        var unknownInsertKeys = Object.keys(payload).filter(function (key) {
          return allowedInsertKeys.indexOf(key) === -1;
        });
        if (unknownInsertKeys.length) return jsonResponse_({
          status: "error", code: "INVALID_PAYLOAD", protocolVersion: CSK_API_PROTOCOL_VERSION,
          message: "Field insert tidak dikenal: " + unknownInsertKeys.join(", ")
        });
        const sheetName = payload.sheet;
        const data = payload.data || {};
        if (!sheetName || !data.id) {
          throw new Error("Parameter sheet dan data.id diperlukan untuk aksi insert.");
        }
        if (!FIELD_MAP[sheetName]) return jsonResponse_({
          status: "error", code: "INVALID_SHEET", protocolVersion: CSK_API_PROTOCOL_VERSION,
          message: "Insert hanya diizinkan untuk tab Business OS yang terdaftar."
        });
        if (!isSheetAllowedForRole_(role, sheetName)) return forbiddenResponse_("Role " + role + " tidak boleh menambahkan data " + sheetName + ".");
        if (payload.expectedAbsent !== true) return jsonResponse_({
          status: "error", code: "EXPECTED_VERSION_REQUIRED", protocolVersion: CSK_API_PROTOCOL_VERSION,
          message: "Insert ditolak: expectedAbsent:true wajib dikirim."
        });
        if (findRecordById_(ss, sheetName, data.id)) return jsonResponse_({
          status: "error", code: "SYNC_CONFLICT", protocolVersion: CSK_API_PROTOCOL_VERSION,
          message: "ID sudah ada. Tidak ada baris yang ditambahkan.",
          conflicts: [sheetName + "/" + String(data.id)]
        });
        ensureSheet_(ss, sheetName, FIELD_MAP[sheetName].headers);
        insertRecord_(ss, sheetName, data);
        return jsonResponse_({ status: "success", protocolVersion: CSK_API_PROTOCOL_VERSION,
          message: "Baris berhasil disisipkan di " + sheetName, id: data.id });
      }

      case "update_status": {
        var allowedUpdateKeys = ["action", "token", "protocolVersion", "sheet", "id", "status", "expectedFingerprint"];
        var unknownUpdateKeys = Object.keys(payload).filter(function (key) {
          return allowedUpdateKeys.indexOf(key) === -1;
        });
        if (unknownUpdateKeys.length) return jsonResponse_({
          status: "error", code: "INVALID_PAYLOAD", protocolVersion: CSK_API_PROTOCOL_VERSION,
          message: "Field update_status tidak dikenal: " + unknownUpdateKeys.join(", ")
        });
        const sheetName = payload.sheet || "Leads";
        const id = payload.id;
        const status = payload.status;
        if (!isSheetAllowedForRole_(role, sheetName)) return forbiddenResponse_("Role " + role + " tidak boleh mengubah data " + sheetName + ".");
        if (["Leads", "Projects"].indexOf(sheetName) === -1) return jsonResponse_({
          status: "error", code: "INVALID_SHEET", protocolVersion: CSK_API_PROTOCOL_VERSION,
          message: "update_status hanya diizinkan untuk Leads dan Projects."
        });
        if (!id || !status) throw new Error("Parameter id dan status diperlukan.");
        var updateCheck = validateExpectedUpdate_(ss, sheetName, id, payload.expectedFingerprint);
        if (!updateCheck.ok) return jsonResponse_({
          status: "error", code: updateCheck.code, protocolVersion: CSK_API_PROTOCOL_VERSION,
          message: updateCheck.message, conflicts: updateCheck.conflicts || []
        });
        const sheet = ss.getSheetByName(sheetName);
        if (!sheet) throw new Error("Tab '" + sheetName + "' tidak ditemukan.");
        const rowNum = findRowById_(sheet, id);
        if (rowNum === -1) throw new Error("Baris dengan ID " + id + " tidak ditemukan di " + sheetName);
        const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
        let statusCol = headers.findIndex(h => String(h).toLowerCase() === "status");
        if (statusCol === -1) statusCol = 6;
        sheet.getRange(rowNum, statusCol + 1).setValue(status);
        // Only an Owner can trigger project automation; Team status changes remain data-only.
        if (role === "owner" && sheetName === "Leads" && isDealMenang_(status)) {
          autoTriggerPillars_(ss, id);
        }
        return jsonResponse_({ status: "success", protocolVersion: CSK_API_PROTOCOL_VERSION,
          message: "Status diperbarui di " + sheetName, row: rowNum });
      }

      // --- send_cold_email: kirim outreach resmi via Gmail dengan batas kuota 50 & opt-out ---
      case "send_cold_email": {
        // Retired: email marketing in CSK OS is owner-reviewed mailto drafts only.
        // This endpoint must NEVER send automatically, even with a valid API token.
        throw new Error("Pengiriman cold email otomatis dinonaktifkan. Gunakan Studio Email Marketing untuk meninjau dan mengirim manual.");
      }

      default:
        throw new Error("Aksi tidak dikenal: " + action + ". Gunakan: sync_all, insert, update_status, send_cold_email.");
    }

    return jsonResponse_({ status: "success", message: "Data tersinkronisasi ke Google Sheets" });

  } catch (err) {
    return jsonResponse_({ status: "error", protocolVersion: CSK_API_PROTOCOL_VERSION, message: err.toString() });
  } finally {
    if (lockAcquired && apiLock) apiLock.releaseLock();
  }
}

// ============== OTOMATISASI PILLAR ==============

/**
 * Auto-create a PROJECT draft only when explicitly enabled through
 * Script Properties: AUTO_PROJECT_FROM_WON=true. Never create Finance income.
 * A signed deal is not proof of payment (DP).
 */
function autoTriggerPillars_(ss, forceLeadId) {
  // This isolated LAB never performs automatic business conversion.
  // This remains disabled even if an old Script Property was copied into TEST.
  return { financeCreated: 0, projectCreated: 0, disabled: true };
}
function hasTokenInSheet_(ss, sheetName, token) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return false;
  const values = sheet.getDataRange().getValues();
  for (let i = 1; i < values.length; i++) {
    const rowStr = values[i].toString();
    if (rowStr.indexOf(token) !== -1) return true;
  }
  return false;
}

function isDealMenang_(status) {
  const s = String(status || "").toLowerCase().replace(/[\s_-]/g, "");
  return s === "won" || s === "dealmenang" || s === "dealwin";
}

function insertRecord_(ss, sheetName, recordObj, keyOrder) {
  // Tab kontrak: tulis persis urutan header Sheet via recordToRow_(Tahap 3).
  if (FIELD_MAP[sheetName]) {
    ensureSheet_(ss, sheetName, FIELD_MAP[sheetName].headers);
    ss.getSheetByName(sheetName).appendRow(recordToRow_(sheetName, recordObj));
    return;
  }
  const sheet = ensureSheet_(ss, sheetName, []);
  const headers = sheet.getLastRow() >= 1
    ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    : keyOrder || Object.keys(recordObj);
  const row = headers.map(h => {
    const val = recordObj[String(h).toLowerCase()];
    return val !== undefined && val !== null ? val : "";
  });
  sheet.appendRow(row);
}

function overwriteSheet_(ss, sheetName, items, keys) {
  // Tab kontrak: header dipaksa sesuai FIELD_MAP agar kolom tak pernah bergeser.
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    if (FIELD_MAP[sheetName]) {
      sheet.appendRow(FIELD_MAP[sheetName].headers);
      sheet.getRange(1, 1, 1, FIELD_MAP[sheetName].headers.length)
        .setFontWeight("bold").setBackground("#1C2333").setFontColor("#FFFFFF");
      sheet.setFrozenRows(1);
    }
  }
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).clearContent();
  }
  if (items && items.length > 0) {
    // Tab kontrak selalu ditulis via recordToRow_(termasuk gabungan Rating_Review).
    const rows = FIELD_MAP[sheetName]
      ? items.map(item => recordToRow_(sheetName, item))
      : items.map(item => keys.map(k => item[k] !== undefined ? item[k] : ""));
    sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }
}

// ============== INSTALLABLE TRIGGER (opsional) ==============
/**
 * LAB-only: automatic project-conversion triggers are intentionally disabled.
 * Do not install onEdit or time-driven business automation in the isolated TEST project.
 */
function installAutoTrigger_() {
  throw new Error("LAB ONLY: automatic triggers are disabled. Do not install triggers in the isolated test project.");
}
function handleAutoTrigger_(e) {
  // Keep any legacy LAB trigger inert; it must never mutate dummy business data.
  Logger.log("LAB trigger disabled.");
  return { disabled: true, projectCreated: 0, financeCreated: 0 };
}

// ============== OTOMASI CRON JAM 9 PAGI: COLD OUTREACH ==============

/**
 * Legacy LAB handler retained only as an inert target for stale trigger cleanup.
 * No email outreach is sent from the isolated TEST project.
 */
function cronDailyOutreach_() {
  // Legacy triggers, if present in an already-deployed project, are inert
  // ONLY AFTER the deployed version is updated and reviewed by its owner.
  Logger.log("Cold outreach automation disabled in CSK Business OS draft.");
  return {disabled:true, sent:0};
}

/**
 * LAB-only: no email outreach trigger may be installed in the isolated TEST project.
 */
function installDailyOutreachTrigger_() {
  // No automatic email trigger is installed by this draft.
  Logger.log("Daily email outreach trigger installation is disabled.");
  return {disabled:true, installed:0};
}

/** Owner-only manual maintenance for an already-deployed LAB project.
 * Never call in production without reviewing the existing triggers first.
 */
function removeLegacyOutreachTriggers_() {
  var removed = 0;
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    var handler = trigger.getHandlerFunction();
    if (["cronDailyOutreach", "cronDailyOutreach_", "handleAutoTrigger", "handleAutoTrigger_"].indexOf(handler) !== -1) {
      ScriptApp.deleteTrigger(trigger);
      removed++;
    }
  });
  return {removed:removed, emailSends:0};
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
function mergeSheet_(ss, sheetName, items) {
  var map = FIELD_MAP[sheetName];
  var sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    if (map) {
      sheet.appendRow(map.headers);
      sheet.getRange(1, 1, 1, map.headers.length)
        .setFontWeight("bold").setBackground("#1C2333").setFontColor("#FFFFFF");
      sheet.setFrozenRows(1);
    }
  }

  items = items || [];
  var result = { inserted: 0, updated: 0, skipped: 0, total: items.length };
  if (items.length === 0) return result;

  // Normalize headers once and reuse the returned header row for mapping.
  var headerRow = map
    ? ensureAllHeaders_(ss, sheetName)
    : sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
        .map(function (h) { return String(h).trim(); });
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();

  // One full data read supplies both the ID index and update comparison rows.
  var dataRange = lastRow > 1
    ? sheet.getRange(2, 1, lastRow - 1, lastCol).getValues()
    : [];
  var idToRow = Object.create(null);
  for (var i = 0; i < dataRange.length; i++) {
    var key = String(dataRange[i][0]).trim();
    if (key !== "") idToRow[key] = i + 2;
  }

  var contractPos = Object.create(null);
  if (map) {
    map.headers.forEach(function (h, i) {
      contractPos[String(h).trim().toLowerCase()] = i;
    });
  }

  function buildRow_(item, existingRow) {
    if (!map) {
      return headerRow.map(function (h, index) {
        var key = String(h).trim().toLowerCase();
        if (Object.prototype.hasOwnProperty.call(item, key)) {
          var value = item[key];
          return value === undefined || value === null ? "" : value;
        }
        // Preserve columns unknown to this client when an existing row is updated.
        return existingRow && index < existingRow.length ? existingRow[index] : "";
      });
    }
    var contractRow = recordToRow_(sheetName, item);
    return headerRow.map(function (h, index) {
      var pos = contractPos[String(h).trim().toLowerCase()];
      if (pos !== undefined) return contractRow[pos];
      // A legacy or newer sheet may contain extra columns outside FIELD_MAP.
      // Never blank those values during an otherwise valid record update.
      return existingRow && index < existingRow.length ? existingRow[index] : "";
    });
  }

  var rowsToUpdate = [];
  var rowsToAppend = [];
  var seenPayloadIds = Object.create(null);

  items.forEach(function (item) {
    var id = String(item && item.id !== undefined && item.id !== null ? item.id : "").trim();
    if (id === "") { result.skipped++; return; }
    if (Object.prototype.hasOwnProperty.call(seenPayloadIds, id)) {
      result.skipped++;
      return;
    }
    seenPayloadIds[id] = true;

    if (Object.prototype.hasOwnProperty.call(idToRow, id)) {
      var rowIdx = idToRow[id] - 2;
      var oldRow = dataRange[rowIdx] || [];
      var newRow = buildRow_(item, oldRow);
      var changed = false;
      for (var c = 0; c < newRow.length; c++) {
        if (String(oldRow[c]) !== String(newRow[c])) { changed = true; break; }
      }
      if (changed) {
        rowsToUpdate.push({ row: idToRow[id], values: newRow });
        result.updated++;
      } else {
        result.skipped++;
      }
    } else {
      rowsToAppend.push(buildRow_(item, null));
      result.inserted++;
    }
  });

  // Coalesce adjacent row updates into a single Sheets write per contiguous range.
  rowsToUpdate.sort(function (a, b) { return a.row - b.row; });
  for (var u = 0; u < rowsToUpdate.length;) {
    var startRow = rowsToUpdate[u].row;
    var groupedRows = [rowsToUpdate[u].values];
    var next = u + 1;
    while (next < rowsToUpdate.length &&
        rowsToUpdate[next].row === startRow + groupedRows.length) {
      groupedRows.push(rowsToUpdate[next].values);
      next++;
    }
    sheet.getRange(startRow, 1, groupedRows.length, headerRow.length).setValues(groupedRows);
    u = next;
  }

  if (rowsToAppend.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rowsToAppend.length, rowsToAppend[0].length)
      .setValues(rowsToAppend);
  }

  return result;
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
/** Spreadsheet UI menu: PIN setup must be launched from the bound spreadsheet,
 * not from the Apps Script editor Run button (editor executions have no UI context).
 */
function onOpen(e) {
  SpreadsheetApp.getUi()
    .createMenu("CSK LAB")
    .addItem("Readiness Check", "cskLabReadinessCheck")
    .addToUi();
}

/* ==================== LabSessionAuth.gs ==================== */

/**
 * CSK LAB session authentication.
 * PIN hashes and email allowlists must already exist in this LAB project's
 * Script Properties. This module never creates, resets, or rotates PINs.
 * Sessions live in Script Cache for 30 minutes and are bound to the active PIN hash.
 */
var CSK_LAB_SESSION_TTL_SECONDS_ = 1800;
var CSK_LAB_LOGIN_LOCK_SECONDS_ = 900;
var CSK_LAB_LOGIN_MAX_FAILURES_ = 5;
var CSK_LAB_PIN_HASH_ROUNDS_ = 3000;
var CSK_LAB_PIN_SETUP_SCRIPT_ID_ = "1IushkEIqi-CsKxsdx83sxs08_G5wk8rbOQ9A_eM0UF1wOKszDfYJqzB4";

function cskLabHex_(bytes) {
  return bytes.map(function (b) {
    var value = (b + 256) % 256;
    return ("0" + value.toString(16)).slice(-2);
  }).join("");
}

function cskLabHashPin_(pin, salt) {
  var value = String(salt) + "|" + String(pin);
  for (var i = 0; i < CSK_LAB_PIN_HASH_ROUNDS_; i++) {
    value = cskLabHex_(Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8
    ));
  }
  return value;
}


/**
 * Legacy editor entry point. PIN setup now uses the private mobile Web App form.
 * Apps Script editor executions do not provide a spreadsheet UI context.
 */
function cskLabConfigurePinCredentials() {
  throw new Error("PIN_SETUP_USE_PRIVATE_WEB_APP: open the LAB Web App with ?view=pin-setup.");
}

/**
 * First-time PIN setup submitted by the private Web App.
 * The deployment must remain MYSELF / USER_DEPLOYING. The effective Google
 * account is authoritative for the Owner email; browser-supplied identity
 * cannot choose another Owner.
 */
function cskLabConfigurePinCredentialsFromWeb(input) {
  // Hard-lock credential setup to the isolated LAB Apps Script project.
  // This does not touch spreadsheet data or depend on API-token/guard helpers.
  var activeScriptId = String(ScriptApp.getScriptId() || "");
  if (activeScriptId !== CSK_LAB_PIN_SETUP_SCRIPT_ID_) {
    throw new Error("PIN_SETUP_WRONG_LAB_PROJECT");
  }

  input = input && typeof input === "object" ? input : {};
  var effectiveEmail = String(Session.getEffectiveUser().getEmail() || "").trim().toLowerCase();
  if (!effectiveEmail) throw new Error("OWNER_IDENTITY_UNAVAILABLE");
  var ownerEmail = String(input.ownerEmail || "").trim().toLowerCase();
  if (ownerEmail !== effectiveEmail) throw new Error("OWNER_EMAIL_MISMATCH");

  var teamEmails = String(input.teamEmails || "").split(/[;,\n]/)
    .map(function(email) { return email.trim().toLowerCase(); })
    .filter(Boolean);
  var ownerPin = String(input.ownerPin || "");
  var teamPin = String(input.teamPin || "");
  var emailPattern = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
  if (!emailPattern.test(ownerEmail) || !teamEmails.length ||
      teamEmails.some(function(email) { return !emailPattern.test(email); })) {
    throw new Error("INVALID_OWNER_OR_TEAM_EMAIL");
  }
  if (teamEmails.indexOf(ownerEmail) >= 0 ||
      teamEmails.some(function(email, index) { return teamEmails.indexOf(email) !== index; })) {
    throw new Error("OWNER_AND_TEAM_EMAILS_MUST_BE_DISTINCT");
  }
  if (!/^(?:[0-9]{4}|[0-9]{8,12})$/.test(ownerPin) ||
      !/^(?:[0-9]{4}|[0-9]{8,12})$/.test(teamPin) ||
      ownerPin === teamPin) {
    throw new Error("INVALID_OR_DUPLICATE_PIN");
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var props = PropertiesService.getScriptProperties();
    var credentialKeys = [
      "CSK_OWNER_PIN_SALT", "CSK_OWNER_PIN_HASH",
      "CSK_TEAM_PIN_SALT", "CSK_TEAM_PIN_HASH"
    ];
    var configuredKeys = credentialKeys.filter(function(key) {
      return !!props.getProperty(key);
    });
    if (configuredKeys.length) {
      throw new Error("PIN_CREDENTIALS_ALREADY_OR_PARTIALLY_CONFIGURED; no values were changed.");
    }

    var savedOwnerEmail = String(props.getProperty("CSK_OWNER_EMAIL") || "").trim().toLowerCase();
    if (savedOwnerEmail && savedOwnerEmail !== ownerEmail) {
      throw new Error("OWNER_EMAIL_ALREADY_CONFIGURED_MISMATCH");
    }
    var savedTeamEmails = String(props.getProperty("CSK_TEAM_EMAILS") || "")
      .split(/[;,\n]/).map(function(email) { return email.trim().toLowerCase(); }).filter(Boolean);
    if (savedTeamEmails.length &&
        savedTeamEmails.slice().sort().join(",") !== teamEmails.slice().sort().join(",")) {
      throw new Error("TEAM_EMAILS_ALREADY_CONFIGURED_MISMATCH");
    }

    var ownerSalt = Utilities.getUuid() + Utilities.getUuid();
    var teamSalt = Utilities.getUuid() + Utilities.getUuid();
    props.setProperties({
      CSK_OWNER_EMAIL: ownerEmail,
      CSK_TEAM_EMAILS: teamEmails.join(","),
      CSK_OWNER_PIN_SALT: ownerSalt,
      CSK_OWNER_PIN_HASH: cskLabHashPin_(ownerPin, ownerSalt),
      CSK_TEAM_PIN_SALT: teamSalt,
      CSK_TEAM_PIN_HASH: cskLabHashPin_(teamPin, teamSalt)
    }, false);

    ownerPin = "";
    teamPin = "";
    input.ownerPin = "";
    input.teamPin = "";
    return {
      status: "success",
      ownerEmailConfigured: true,
      teamEmailsConfigured: teamEmails.length,
      ownerPinHashConfigured: true,
      teamPinHashConfigured: true
    };
  } finally {
    lock.releaseLock();
  }
}

function cskLabConstantTimeEquals_(left, right) {
  left = String(left || "");
  right = String(right || "");
  var diff = left.length ^ right.length;
  var max = Math.max(left.length, right.length);
  for (var i = 0; i < max; i++) {
    diff |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function cskLabLoginStateKey_(email) {
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(email || "").trim().toLowerCase(),
    Utilities.Charset.UTF_8
  );
  return "CSK_LAB_LOGIN_" + cskLabHex_(digest).slice(0, 32);
}

function cskLabReadLoginState_(props, key) {
  var raw = props.getProperty(key);
  if (!raw) return {};
  try {
    var state = JSON.parse(raw);
    return state && typeof state === "object" ? state : {};
  } catch (err) {
    return {};
  }
}

function cskLabCheckLoginLock_(email) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var props = PropertiesService.getScriptProperties();
    var key = cskLabLoginStateKey_(email);
    var state = cskLabReadLoginState_(props, key);
    var now = Date.now();
    if (Number(state.lockedUntil || 0) > now) throw new Error("LOGIN_LOCKED_15_MIN");
    if (!state.lastFailureAt || now - Number(state.lastFailureAt) >= CSK_LAB_LOGIN_LOCK_SECONDS_ * 1000) {
      props.deleteProperty(key);
    }
  } finally {
    lock.releaseLock();
  }
}

function cskLabRecordLoginFailure_(email) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var props = PropertiesService.getScriptProperties();
    var key = cskLabLoginStateKey_(email);
    var state = cskLabReadLoginState_(props, key);
    var now = Date.now();
    var failures = Number(state.failures || 0);
    if (!state.lastFailureAt || now - Number(state.lastFailureAt) >= CSK_LAB_LOGIN_LOCK_SECONDS_ * 1000) {
      failures = 0;
    }
    failures += 1;
    var locked = failures >= CSK_LAB_LOGIN_MAX_FAILURES_;
    props.setProperty(key, JSON.stringify({
      failures: failures,
      lastFailureAt: now,
      lockedUntil: locked ? now + CSK_LAB_LOGIN_LOCK_SECONDS_ * 1000 : 0
    }));
    return locked;
  } finally {
    lock.releaseLock();
  }
}

function cskLabClearLoginFailures_(email) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    PropertiesService.getScriptProperties().deleteProperty(cskLabLoginStateKey_(email));
  } finally {
    lock.releaseLock();
  }
}

function cskLabSessionKey_(sessionId) {
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(String(sessionId || ""))) {
    throw new Error("AUTH_REQUIRED");
  }
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, String(sessionId), Utilities.Charset.UTF_8
  );
  return "CSK_LAB_SESSION_" + cskLabHex_(digest);
}

function cskLabResumeKey_(resumeTicket) {
  if (!/^[a-f0-9]{64}$/i.test(String(resumeTicket || ""))) {
    throw new Error("RESUME_INVALID");
  }
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, String(resumeTicket), Utilities.Charset.UTF_8
  );
  return "CSK_LAB_RESUME_" + cskLabHex_(digest);
}

function cskLabIdentityForEmail_(props, email) {
  email = String(email || "").trim().toLowerCase();
  var ownerEmail = String(props.getProperty("CSK_OWNER_EMAIL") || "").trim().toLowerCase();
  var teamEmails = String(props.getProperty("CSK_TEAM_EMAILS") || "")
    .split(/[;,\\n]/).map(function (value) { return value.trim().toLowerCase(); }).filter(Boolean);
  if (email && email === ownerEmail) return { email: email, role: "owner", prefix: "CSK_OWNER" };
  if (teamEmails.indexOf(email) >= 0) return { email: email, role: "team", prefix: "CSK_TEAM" };
  return null;
}

function cskLabReadResumeRecord_(props, key) {
  var raw = props.getProperty(key);
  if (!raw) return null;
  try {
    var record = JSON.parse(raw);
    return record && typeof record === "object" && !Array.isArray(record) ? record : null;
  } catch (err) {
    return null;
  }
}

/** Remove expired records and cap the durable ticket registry. Raw tickets are never stored. */
function cskLabPruneResumeTickets_(props, now) {
  var all = props.getProperties();
  var records = [];
  Object.keys(all).forEach(function (key) {
    if (key.indexOf("CSK_LAB_RESUME_") !== 0) return;
    var record = cskLabReadResumeRecord_(props, key);
    var expiresAt = Number(record && record.expiresAt || 0);
    var absoluteExpiresAt = Number(record && record.absoluteExpiresAt || 0);
    if (!record || expiresAt <= now || absoluteExpiresAt <= now) {
      props.deleteProperty(key);
      return;
    }
    records.push({ key: key, lastActivityAt: Number(record.lastActivityAt || record.createdAt || 0) });
  });
  records.sort(function (a, b) { return a.lastActivityAt - b.lastActivityAt; });
  while (records.length > CSK_LAB_RESUME_MAX_RECORDS_) {
    props.deleteProperty(records.shift().key);
  }
}

function cskLabSaveResumeRecord_(props, key, record, now) {
  cskLabPruneResumeTickets_(props, now);
  props.setProperty(key, JSON.stringify(record));
  cskLabPruneResumeTickets_(props, now);
}

function cskLabLogin_(email, pin, sessionId, resumeTicket) {
  cskLabRequireDummySheet_();
  email = String(email || "").trim().toLowerCase();
  pin = String(pin || "");
  if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$/.test(email) ||
      !/^(?:[0-9]{4}|[0-9]{8,12})$/.test(pin)) throw new Error("LOGIN_INVALID");
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(String(sessionId || ""))) throw new Error("LOGIN_INVALID");

  var props = PropertiesService.getScriptProperties();
  var identity = cskLabIdentityForEmail_(props, email);
  var role = identity ? identity.role : "";
  var prefix = identity ? identity.prefix : "";
  var salt = role ? String(props.getProperty(prefix + "_PIN_SALT") || "") : "";
  var expected = role ? String(props.getProperty(prefix + "_PIN_HASH") || "") : "";

  if (!role) {
    cskLabHashPin_(pin, "unknown-account-salt");
    throw new Error("LOGIN_INVALID");
  }
  if (!salt || !expected) throw new Error("PIN_NOT_CONFIGURED");
  cskLabCheckLoginLock_(email);
  var actual = cskLabHashPin_(pin, salt);
  if (!cskLabConstantTimeEquals_(actual, expected)) {
    if (cskLabRecordLoginFailure_(email)) throw new Error("LOGIN_LOCKED_15_MIN");
    throw new Error("LOGIN_INVALID");
  }

  var now = Date.now();
  var resumeKey = "";
  if (resumeTicket) {
    resumeKey = cskLabResumeKey_(resumeTicket);
    if (props.getProperty(resumeKey)) throw new Error("RESUME_INVALID");
    var absoluteExpiresAt = now + CSK_LAB_RESUME_ABSOLUTE_SECONDS_ * 1000;
    cskLabSaveResumeRecord_(props, resumeKey, {
      email: email,
      role: role,
      credentialHash: expected,
      createdAt: now,
      lastActivityAt: now,
      expiresAt: Math.min(now + CSK_LAB_SESSION_TTL_SECONDS_ * 1000, absoluteExpiresAt),
      absoluteExpiresAt: absoluteExpiresAt
    }, now);
  }

  cskLabClearLoginFailures_(email);
  var session = {
    email: email,
    role: role,
    credentialHash: expected,
    resumeKey: resumeKey,
    issuedAt: new Date().toISOString()
  };
  try {
    CacheService.getScriptCache().put(
      cskLabSessionKey_(sessionId), JSON.stringify(session), CSK_LAB_SESSION_TTL_SECONDS_
    );
  } catch (err) {
    if (resumeKey) props.deleteProperty(resumeKey);
    throw err;
  }
  return {
    status: "success",
    identity: { email: email, role: role },
    expiresIn: CSK_LAB_SESSION_TTL_SECONDS_,
    resumeExpiresIn: resumeKey ? CSK_LAB_RESUME_ABSOLUTE_SECONDS_ : 0
  };
}

/**
 * Rotate a one-time resume ticket and issue a fresh short-lived access session.
 * The old ticket is consumed under a script lock to prevent parallel replay.
 */
function cskLabResumeSession_(resumeTicket, sessionId, nextResumeTicket) {
  cskLabRequireDummySheet_();
  var oldKey = cskLabResumeKey_(resumeTicket);
  var nextKey = cskLabResumeKey_(nextResumeTicket);
  var sessionKey = cskLabSessionKey_(sessionId);
  if (oldKey === nextKey) throw new Error("RESUME_INVALID");

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var props = PropertiesService.getScriptProperties();
    var now = Date.now();
    var record = cskLabReadResumeRecord_(props, oldKey);
    if (!record) throw new Error("RESUME_INVALID");
    if (Number(record.expiresAt || 0) <= now ||
        Number(record.absoluteExpiresAt || 0) <= now) {
      props.deleteProperty(oldKey);
      throw new Error("SESSION_EXPIRED");
    }

    var identity = cskLabIdentityForEmail_(props, record.email);
    if (!identity || identity.role !== record.role) {
      props.deleteProperty(oldKey);
      throw new Error("AUTH_EMAIL_NOT_ALLOWED");
    }
    var currentHash = String(props.getProperty(identity.prefix + "_PIN_HASH") || "");
    if (!currentHash || !cskLabConstantTimeEquals_(currentHash, record.credentialHash)) {
      props.deleteProperty(oldKey);
      throw new Error("SESSION_REVOKED");
    }
    if (props.getProperty(nextKey)) throw new Error("RESUME_INVALID");

    var nextRecord = {
      email: identity.email,
      role: identity.role,
      credentialHash: currentHash,
      createdAt: Number(record.createdAt || now),
      lastActivityAt: now,
      expiresAt: Math.min(now + CSK_LAB_SESSION_TTL_SECONDS_ * 1000, Number(record.absoluteExpiresAt)),
      absoluteExpiresAt: Number(record.absoluteExpiresAt)
    };
    var session = {
      email: identity.email,
      role: identity.role,
      credentialHash: currentHash,
      resumeKey: nextKey,
      issuedAt: new Date(now).toISOString()
    };

    cskLabSaveResumeRecord_(props, nextKey, nextRecord, now);
    try {
      CacheService.getScriptCache().put(sessionKey, JSON.stringify(session), CSK_LAB_SESSION_TTL_SECONDS_);
    } catch (err) {
      props.deleteProperty(nextKey);
      throw err;
    }
    props.deleteProperty(oldKey);
    return {
      status: "success",
      identity: { email: identity.email, role: identity.role },
      expiresIn: CSK_LAB_SESSION_TTL_SECONDS_,
      resumeExpiresIn: Math.max(0, Math.floor((nextRecord.absoluteExpiresAt - now) / 1000))
    };
  } finally {
    lock.releaseLock();
  }
}

/** Slide the durable resume ticket only after a valid authenticated request. */
function cskLabTouchResumeTicket_(resumeKey, session) {
  if (!resumeKey) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var props = PropertiesService.getScriptProperties();
    var now = Date.now();
    var record = cskLabReadResumeRecord_(props, resumeKey);
    if (!record) throw new Error("SESSION_REVOKED");
    if (Number(record.expiresAt || 0) <= now ||
        Number(record.absoluteExpiresAt || 0) <= now) {
      props.deleteProperty(resumeKey);
      throw new Error("SESSION_EXPIRED");
    }
    var identity = cskLabIdentityForEmail_(props, session.email);
    if (!identity || identity.role !== session.role ||
        !cskLabConstantTimeEquals_(String(record.credentialHash || ""), String(session.credentialHash || ""))) {
      props.deleteProperty(resumeKey);
      throw new Error("SESSION_REVOKED");
    }
    var currentHash = String(props.getProperty(identity.prefix + "_PIN_HASH") || "");
    if (!currentHash || !cskLabConstantTimeEquals_(currentHash, session.credentialHash)) {
      props.deleteProperty(resumeKey);
      throw new Error("SESSION_REVOKED");
    }
    record.lastActivityAt = now;
    record.expiresAt = Math.min(now + CSK_LAB_SESSION_TTL_SECONDS_ * 1000, Number(record.absoluteExpiresAt));
    props.setProperty(resumeKey, JSON.stringify(record));
  } finally {
    lock.releaseLock();
  }
}

function cskLabRequireSession_(sessionId) {
  var cache = CacheService.getScriptCache();
  var key = cskLabSessionKey_(sessionId);
  var raw = cache.get(key);
  if (!raw) throw new Error("SESSION_EXPIRED");
  var session;
  try {
    session = JSON.parse(raw);
  } catch (err) {
    cache.remove(key);
    throw new Error("SESSION_INVALID");
  }

  var props = PropertiesService.getScriptProperties();
  var identity = cskLabIdentityForEmail_(props, session.email);
  if (!identity) {
    cache.remove(key);
    throw new Error("AUTH_EMAIL_NOT_ALLOWED");
  }
  var currentHash = String(props.getProperty(identity.prefix + "_PIN_HASH") || "");
  if (!currentHash || !cskLabConstantTimeEquals_(currentHash, session.credentialHash) ||
      (session.role && session.role !== identity.role)) {
    cache.remove(key);
    throw new Error("SESSION_REVOKED");
  }
  if (session.resumeKey) cskLabTouchResumeTicket_(session.resumeKey, session);
  cache.put(key, JSON.stringify(session), CSK_LAB_SESSION_TTL_SECONDS_);
  return { email: identity.email, role: identity.role };
}

/** Revoke the access session and its durable ticket, even if CacheService evicted the session. */
function cskLabLogout_(sessionId, resumeTicket) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var cache = CacheService.getScriptCache();
    var props = PropertiesService.getScriptProperties();
    var session = null;
    if (sessionId) {
      var sessionKey = cskLabSessionKey_(sessionId);
      var raw = cache.get(sessionKey);
      if (raw) {
        try { session = JSON.parse(raw); } catch (_) { session = null; }
      }
      cache.remove(sessionKey);
    }
    if (session && session.resumeKey) props.deleteProperty(String(session.resumeKey));
    if (resumeTicket) {
      props.deleteProperty(cskLabResumeKey_(resumeTicket));
    }
    return { status: "success", message: "Sesi ditutup." };
  } finally {
    lock.releaseLock();
  }
}

var CSK_LAB_RESUME_MAX_RECORDS_ = 200;
var CSK_LAB_RESUME_ABSOLUTE_SECONDS_ = 43200;

/* ==================== LabRequestGuard.gs ==================== */

/**
 * CSK Business OS — LAB TEST ONLY, NOT PRODUCTION.
 *
 * The private Google Apps Script LAB Web App currently uses Code.gs doGet/doPost.
 * This file is an allowlist guard; copying this file ALONE does not activate it.
 * The LAB doGet calls cskLabGuardRead_() but returns POST_REQUIRED without data.
 * The LAB doPost calls cskLabGuardPost_(payload) after JSON.parse; authenticated
 * action "read" is read-only and limited to the exact dummy spreadsheet. Keep the LAB Web App
 * set to "Only myself" until BOTH guards and live readback checks pass.
 *
 * This code must never be copied to the production Apps Script project.
 */
var CSK_LAB_WRITE_KEYS_ = {
  leads: "Leads", clients: "Clients", projects: "Projects",
  finance: "Finance", memory: "Memory", marketingSpend: "Marketing_Spend",
  costings: "Costings", projectCosts: "Project_Costs"
};

function cskLabGuardRead_() {
  // Function defined in LAB-only LabSelfTest.gs. Checks exact Spreadsheet ID,
  // filename, dummy ID prefixes and no won leads in existing LAB data.
  if (typeof cskLabRequireDummySheet_ !== "function") {
    throw new Error("LAB guard missing: LabSelfTest.gs must be installed.");
  }
  var sheet = cskLabRequireDummySheet_();
  var token = getApiToken_();
  if (!token || token.length < 20 ||
      token === "GANTI-DENGAN-TOKEN-RAHASIA-ANDA") {
    throw new Error("LAB guard: API_TOKEN LAB must be configured first.");
  }
  return sheet;
}

function cskLabGuardDummyId_(id) {
  var text = String(id == null ? "" : id).trim();
  // Both prefixes are reserved for synthetic QA data only.
  if (!/^(TEST-|QA-LAB-)[A-Za-z0-9_-]{1,120}$/.test(text)) {
    throw new Error("LAB guard: only synthetic TEST- / QA-LAB- IDs are permitted.");
  }
}

function cskLabGuardPost_(payload) {
  cskLabGuardRead_();
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("LAB guard: invalid request body.");
  }
  if (Number(payload.protocolVersion) !== 2) {
    throw new Error("LAB guard: client protocol version unsupported.");
  }
  if (!isAuthorized_(payload)) {
    throw new Error("LAB guard: missing or incorrect API token.");
  }
  var action = String(payload.action || "").toLowerCase();
  if (action === "read") {
    ["action", "token", "protocolVersion"].forEach(function(k) {
      if (!Object.prototype.hasOwnProperty.call(payload, k)) throw new Error("LAB guard: read request is incomplete.");
    });
    Object.keys(payload).forEach(function(k) {
      if (["action", "token", "protocolVersion"].indexOf(k) === -1) throw new Error("LAB guard: unknown read field.");
    });
    return;
  }
  if (action !== "sync_all" && action !== "delete") {
    throw new Error("LAB guard: only read, sync_all and delete are allowed.");
  }
  if (action === "delete") {
    Object.keys(payload).forEach(function(k) {
      if (["action", "token", "protocolVersion", "sheet", "id", "expectedFingerprint"].indexOf(k) === -1) {
        throw new Error("LAB guard: unknown delete field.");
      }
    });
    if (Object.keys(CSK_LAB_WRITE_KEYS_).map(function(k) {
      return CSK_LAB_WRITE_KEYS_[k];
    }).indexOf(payload.sheet) === -1) {
      throw new Error("LAB guard: unsupported sheet.");
    }
    cskLabGuardDummyId_(payload.id);
    if (typeof payload.expectedFingerprint !== "string" || !payload.expectedFingerprint) {
      throw new Error("LAB guard: delete requires expectedFingerprint.");
    }
    return;
  }

  // sync_all: write only eight known domains; never allow opaque extra actions.
  var permittedKeys = ["action", "token", "protocolVersion", "expectedRecords"].concat(Object.keys(CSK_LAB_WRITE_KEYS_));
  Object.keys(payload).forEach(function(k) {
    if (permittedKeys.indexOf(k) === -1) {
      throw new Error("LAB guard: unknown sync payload key.");
    }
  });
  var expectedRecords = payload.expectedRecords;
  if (!expectedRecords || typeof expectedRecords !== "object" || Array.isArray(expectedRecords)) {
    throw new Error("LAB guard: expectedRecords is required.");
  }
  var records = 0;
  Object.keys(CSK_LAB_WRITE_KEYS_).forEach(function(area) {
    if (!(area in payload)) return;
    var rows = payload[area];
    if (!Array.isArray(rows)) {
      throw new Error("LAB guard: " + area + " must be an array.");
    }
    var versions = expectedRecords[CSK_LAB_WRITE_KEYS_[area]];
    if (rows.length && (!versions || typeof versions !== "object" || Array.isArray(versions))) {
      throw new Error("LAB guard: expected version map missing for " + area + ".");
    }
    rows.forEach(function(row) {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        throw new Error("LAB guard: record format invalid.");
      }
      cskLabGuardDummyId_(row.id);
      var recordId = String(row.id);
      if (!Object.prototype.hasOwnProperty.call(versions, recordId)) {
        throw new Error("LAB guard: expected version missing for " + recordId + ".");
      }
      var expected = versions[recordId];
      if (expected !== null && (typeof expected !== "string" || !expected)) {
        throw new Error("LAB guard: expected version format invalid.");
      }
      if (area === "leads") {
        var status = String(row.status || "").toLowerCase().replace(/[\s_-]/g, "");
        if (status === "won" || status === "dealmenang" || status === "dealwin") {
          // Avoid automatic Finance/Projects entries in autoTriggerPillars.
          throw new Error("LAB guard: won leads are forbidden.");
        }
      }
      records++;
    });
  });
  if (records < 1 || records > 40) {
    throw new Error("LAB guard: expected 1-40 dummy records.");
  }
}


/**
 * Manual LAB-only negative tests. Non-mutating:
 * calls the request GUARD directly, never doPost or MailApp.
 * Rejected actions are simulated without invoking backend handlers.
 */
function cskLabRunGuardNegativeTests_() {
  var ss = cskLabGuardRead_();
  var token = getApiToken_();
  var beforeRows = {};
  var areas = Object.keys(CSK_LAB_WRITE_KEYS_);
  areas.forEach(function (area) {
    var name = CSK_LAB_WRITE_KEYS_[area];
    beforeRows[name] = ss.getSheetByName(name).getLastRow();
  });

  // Read is authenticated and restricted to the exact dummy spreadsheet.
  cskLabGuardPost_({ action: "read", token: token, protocolVersion: 2 });

  // Accepted write request shapes are validated, but never submitted.
  cskLabGuardPost_({
    action: "sync_all", token: token, protocolVersion: 2,
    expectedRecords: {Leads: {"QA-LAB-GUARD-PASS": null}},
    leads: [{
      id: "QA-LAB-GUARD-PASS", date: "2026-10-31",
      name: "LAB GUARD DRY RUN", status: "new"
    }]
  });
  cskLabGuardPost_({
    action: "delete", token: token, protocolVersion: 2,
    sheet: "Leads", id: "QA-LAB-GUARD-PASS", expectedFingerprint: "LAB-TEST-FINGERPRINT"
  });

  var forbidden = [
    { action: "send_email", protocolVersion: 2, token: token },
    { action: "update_status", protocolVersion: 2, token: token, id: "TEST-LEAD-001" },
    { action: "insert", protocolVersion: 2, token: token, sheet: "Leads" },
    { action: "sync_all", protocolVersion: 2, token: "",
      expectedRecords: {Leads: {"QA-LAB-INVALID-TOKEN": null}},
      leads: [{id:"QA-LAB-INVALID-TOKEN", status:"new"}] },
    { action: "sync_all", protocolVersion: 2, token: token,
      expectedRecords: {Leads: {"REAL-CLIENT-123": null}},
      leads: [{id:"REAL-CLIENT-123", status:"new"}] },
    { action: "sync_all", protocolVersion: 2, token: token,
      expectedRecords: {Leads: {"QA-LAB-FORBIDDEN-WON": null}},
      leads: [{id:"QA-LAB-FORBIDDEN-WON", status:"won"}] },
    { action: "sync_all", protocolVersion: 2, token: token,
      expectedRecords: {Leads: {"QA-LAB-FORBIDDEN-DEAL": null}},
      leads: [{id:"QA-LAB-FORBIDDEN-DEAL", status:"Deal Menang"}] },
    { action: "sync_all", protocolVersion: 2, token: token,
      expectedRecords: {Leads: {"QA-LAB-FORBIDDEN-HYPHEN": null}},
      leads: [{id:"QA-LAB-FORBIDDEN-HYPHEN", status:"deal-menang"}] },
    { action: "sync_all", protocolVersion: 2, token: token,
      expectedRecords: {Leads: {"QA-LAB-FORBIDDEN-WIN": null}},
      leads: [{id:"QA-LAB-FORBIDDEN-WIN", status:"dealwin"}] },
    { action: "sync_all", protocolVersion: 2, token: token,
      expectedRecords: {Leads: {"QA-LAB-OK": null}},
      leads: [{id:"QA-LAB-OK", status:"new"}], extra: "not_allowed" },
    { action: "delete", protocolVersion: 2, token: token, sheet:"Unknown",
      id: "QA-LAB-OK", expectedFingerprint: "LAB-TEST-FINGERPRINT" },
    { action: "delete", protocolVersion: 2, token: token, sheet:"Leads",
      id: "REAL-CLIENT-123", expectedFingerprint: "LAB-TEST-FINGERPRINT" },
    { action: "delete", protocolVersion: 2, token: token, sheet:"Leads",
      id: "QA-LAB-OK", expectedFingerprint: "LAB-TEST-FINGERPRINT", extra: "not_allowed" },
    { action: "sync_all", protocolVersion: 2, token: token, expectedRecords: {}, leads: [] },
    { action: "sync_all", protocolVersion: 2, token: token,
      expectedRecords: {Leads: {"QA-LAB-OTHER-BASELINE": null}},
      leads: [{id:"QA-LAB-MISSING-VERSION", status:"new"}] },
    { action: "sync_all", protocolVersion: 2, token: token,
      leads: [{id:"QA-LAB-MISSING-EXPECTED", status:"new"}] },
    { action: "sync_all", protocolVersion: 2, token: token,
      expectedRecords: {Leads: {}},
      leads: [{id:"QA-LAB-EXPECTED-ID-MISSING", status:"new"}] },
    { action: "delete", protocolVersion: 2, token: token,
      sheet:"Leads", id:"QA-LAB-DELETE-NO-VERSION" }
  ];
  var blocked = 0;
  forbidden.forEach(function (payload, index) {
    var denied = false;
    try {
      // No network, email or sheet mutations are made in this test.
      cskLabGuardPost_(payload);
    } catch (err) {
      denied = true;
    }
    if (!denied) {
      throw new Error("LAB GUARD GAGAL: kasus berbahaya tidak ditolak #" +
        (index + 1));
    }
    blocked++;
  });
  areas.forEach(function (area) {
    var name = CSK_LAB_WRITE_KEYS_[area];
    if (ss.getSheetByName(name).getLastRow() !== beforeRows[name]) {
      throw new Error("LAB GUARD GAGAL: jumlah baris berubah pada " + name);
    }
  });
  var result = {
    status: "LAB_GUARD_PASS",
    labIdVerified: ss.getId() === CSK_LAB_SHEET_ID,
    blockedUnsafeRequests: blocked,
    databaseWritesPerformed: 0,
    emailSendsPerformed: 0
  };
  Logger.log(JSON.stringify(result));
  return result;
}

/* ==================== LabSelfTest.gs ==================== */

/**
 * CSK BUSINESS OS — LAB ONLY integration smoke test.
 * Install this file only in the private Apps Script project configured for
 * "TEST ONLY - CSK BUSINESS OS - DATA DUMMY - JANGAN PAKAI PRODUKSI".
 *
 * This file MUST NOT be deployed or copied into the production script.
 * No web app is created. No email is sent. No production data is accessed.
 */
var CSK_LAB_SHEET_ID = "1HLqHoCR2S3JGWzxi4C2VIGAIqhPez3uGgtcF8eEnFrg";
var CSK_LAB_TABLES = [
  "Leads", "Clients", "Projects", "Finance", "Memory", "Marketing_Spend",
  "Costings", "Project_Costs", "Materials", "Cost_Sheets", "Services",
  "Purchase_Orders", "Sales_Orders", "Inventory_Transactions",
  "Inventory_Reservations", "Quotations", "Commercial_Quotations",
  "Invoices", "Invoice_Payments"
];

function cskLabOpenDummySpreadsheet_() {
  var ss = SpreadsheetApp.openById(CSK_LAB_SHEET_ID);
  if (!ss || ss.getId() !== CSK_LAB_SHEET_ID) {
    throw new Error("DIBATALKAN: bukan spreadsheet LAB CSK yang benar.");
  }
  if (String(ss.getName() || "").indexOf("TEST ONLY - CSK BUSINESS OS") !== 0) {
    throw new Error("DIBATALKAN: nama database uji tidak cocok.");
  }
  return ss;
}

function cskLabRequireDummySheet_() {
  var ss = cskLabOpenDummySpreadsheet_();
  CSK_LAB_TABLES.forEach(function (name) {
    var sheet = ss.getSheetByName(name);
    if (!sheet) throw new Error("DIBATALKAN: tab LAB tidak ada: " + name);
    var lastRow = sheet.getLastRow();
    if (lastRow === 0) throw new Error("DIBATALKAN: tab tanpa header: " + name);
    if (lastRow > 1) {
      var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      ids.forEach(function (r) {
        var id = String(r[0] == null ? "" : r[0]).trim();
        if (id && id.indexOf("TEST-") !== 0 &&
            id.indexOf("QA-LAB-") !== 0) {
          throw new Error("DIBATALKAN: ID bukan dummy pada " + name + ".");
        }
      });
    }
  });
  // Sync_all calls autoTriggerPillars; refuse to run if ANY won leads exist.
  var leads = typeof readSheetData_ === "function"
    ? readSheetData_(ss, "Leads") : [];
  if (leads.some(function (l) {
    var status = String(l.status || "").toLowerCase().replace(/[\s_-]/g, "");
    return status === "won" || status === "dealmenang" || status === "dealwin";
  })) {
    throw new Error("DIBATALKAN: ada Lead WON di LAB. Tidak aman untuk tes.");
  }
  return ss;
}

/** Read-only preflight; never prints or changes an API token. */
/**
 * Public, read-only entry point for the LAB readiness check.
 * Safe to select from the Apps Script editor function dropdown.
 * Returns status flags only; never returns PINs, hashes, or API tokens.
 */
function cskLabReadinessCheck() {
  return cskLabCheckReadiness_();
}

function cskLabCheckReadiness_() {
  var ss = cskLabRequireDummySheet_();
  if (typeof doGet !== "function" || typeof doPost !== "function" ||
      typeof getApiToken_ !== "function" ||
      typeof isAuthorized_ !== "function" ||
      typeof findRowById_ !== "function") {
    throw new Error("Handler backend wajib tidak ditemukan di Code.gs.");
  }
  var tokens = getApiTokens_();
  var ownerSecure = !!tokens.owner && tokens.owner.length >= 20 &&
    tokens.owner !== "GANTI-DENGAN-TOKEN-RAHASIA-ANDA";
  var teamSecure = !!tokens.team && tokens.team.length >= 20 &&
    tokens.team !== "GANTI-DENGAN-TOKEN-RAHASIA-ANDA";
  var props = PropertiesService.getScriptProperties();
  var pinCredentialsConfigured = !!(
    props.getProperty("CSK_OWNER_EMAIL") &&
    props.getProperty("CSK_OWNER_PIN_SALT") &&
    props.getProperty("CSK_OWNER_PIN_HASH") &&
    props.getProperty("CSK_TEAM_EMAILS") &&
    props.getProperty("CSK_TEAM_PIN_SALT") &&
    props.getProperty("CSK_TEAM_PIN_HASH")
  );
  var status = {
    labIdVerified: ss.getId() === CSK_LAB_SHEET_ID,
    backendPresent: true,
    apiTokenConfigured: ownerSecure,
    ownerApiTokenConfigured: ownerSecure,
    teamApiTokenConfigured: teamSecure,
    sessionAuthModulePresent: typeof cskLabLogin_ === "function" &&
      typeof cskLabRequireSession_ === "function" && typeof cskLabLogout_ === "function",
    pinCredentialsConfigured: pinCredentialsConfigured,
    externalWebAppRequired: false
  };
  Logger.log(JSON.stringify(status));
  return status;
}

/** Strong random LAB token, generated and stored ONLY in LAB Script Properties. */
function cskLabEnsurePrivateToken_() {
  cskLabRequireDummySheet_();
  var props = PropertiesService.getScriptProperties();
  var owner = String(props.getProperty("OWNER_API_TOKEN") || "").trim();
  var legacyOwner = String(props.getProperty("API_TOKEN") || "").trim();
  var team = String(props.getProperty("TEAM_API_TOKEN") || "").trim();
  var createdOwner = false;
  var createdTeam = false;

  // Preserve a valid existing Owner secret during migration; never rotate it
  // merely because the Team secret is absent.
  if ((!owner || owner.length < 20) && legacyOwner.length >= 20) {
    owner = legacyOwner;
    props.setProperty("OWNER_API_TOKEN", owner);
    props.deleteProperty("API_TOKEN");
  }
  if (!owner || owner.length < 20) {
    owner = generateApiToken_();
    props.setProperty("OWNER_API_TOKEN", owner);
    createdOwner = true;
  }
  if (!team || team.length < 20) {
    team = generateApiToken_();
    props.setProperty("TEAM_API_TOKEN", team);
    createdTeam = true;
  }
  if (owner.length < 20 || team.length < 20 || owner === team) {
    throw new Error("DIBATALKAN: token Owner/Tim LAB belum berhasil disiapkan.");
  }
  return {
    created: createdOwner || createdTeam,
    createdOwner: createdOwner,
    createdTeam: createdTeam,
    configured: true,
    rolesConfigured: 2
  };
}


/**
 * Public Apps Script editor entry point for LAB-only token provisioning.
 * Preserves an existing Owner token, creates only missing LAB tokens, and
 * returns configuration flags only. Never returns secret values.
 */
function cskLabProvisionTokens() {
  var provisioned = cskLabEnsurePrivateToken_();
  var tokens = getApiTokens_();
  if (!tokens.owner || !tokens.team || tokens.owner === tokens.team) {
    throw new Error("LAB_TOKEN_PROVISIONING_FAILED");
  }
  var status = {
    status: "success",
    ownerApiTokenConfigured: true,
    teamApiTokenConfigured: true,
    createdOwner: !!provisioned.createdOwner,
    createdTeam: !!provisioned.createdTeam
  };
  Logger.log(JSON.stringify(status));
  return status;
}

function cskLabParseOutput_(output) {
  if (!output || typeof output.getContent !== "function") {
    throw new Error("Apps Script tidak mengembalikan respons TextOutput.");
  }
  var value = JSON.parse(output.getContent());
  if (value.status !== "success") {
    throw new Error("API LAB menolak request: " + (value.message || "unknown"));
  }
  return value;
}

/** Authenticated read through POST; bearer token is never sent in a URL. */
function cskLabReadPost_(token) {
  return doPost({
    postData: {
      contents: JSON.stringify({
        action: "read",
        token: token || "",
        protocolVersion: 2
      })
    }
  });
}

/**
 * Runs real POST read/write handlers against TEST-ONLY spreadsheet, then cleans up.
 * - Ensure LAB-bound spreadsheet + all IDs dummy.
 * - Requires Owner and Team API tokens to be provisioned beforehand; does not mutate Script Properties.
 * - Reject unauthenticated requests.
 * - Insert, read back, update, read back, delete, read back.
 * - Finally cleanup a single QA-LAB- temporary ID even after an exception.
 * No deployment and no real client data.
 */
function cskLabRunIsolatedSmokeTest_() {
  var ss = cskLabRequireDummySheet_();
  cskLabCheckReadiness_();
  var tokens = getApiTokens_();
  if (!tokens.owner || !tokens.team) {
    throw new Error("LAB API token properties must be explicitly provisioned before running the smoke test.");
  }
  var token = tokens.owner;
  var teamToken = tokens.team;
  if (!token || !teamToken || token === teamToken ||
      !isAuthorized_({token:token}) || !isAuthorized_({token:teamToken}) ||
      isAuthorized_({token:""}) || isAuthorized_({token:"INVALID-TEST-TOKEN"})) {
    throw new Error("DIBATALKAN: autentikasi API LAB Owner/Tim belum aman.");
  }

  // GET never returns data; all authenticated reads must use POST.
  var getDisabled = JSON.parse(doGet().getContent());
  if (getDisabled.code !== "POST_REQUIRED" || getDisabled.data !== undefined) {
    throw new Error("DIBATALKAN: GET tidak menolak pembacaan data.");
  }
  // A POST read without a valid token must be denied.
  var denied = JSON.parse(cskLabReadPost_("").getContent());
  if (denied.status !== "error") {
    throw new Error("DIBATALKAN: POST read tanpa token masih dapat membaca data.");
  }

  // Team read must never include private business modules.
  var teamRead = JSON.parse(cskLabReadPost_(teamToken).getContent());
  var privateAreas = ["finance","memory","marketingSpend","costings","projectCosts"];
  if (teamRead.status !== "success" || !teamRead.data || teamRead.data.role !== "team") {
    throw new Error("DIBATALKAN: role Team tidak diverifikasi oleh backend.");
  }
  privateAreas.forEach(function(area) {
    if (!Array.isArray(teamRead.data[area]) || teamRead.data[area].length !== 0) {
      throw new Error("DIBATALKAN: Team menerima data privat " + area + ".");
    }
  });
  if (getRequestRole_({token:teamToken,role:"owner"}) !== "team") {
    throw new Error("DIBATALKAN: payload role browser dapat menaikkan hak akses.");
  }

  var id = "QA-LAB-" + new Date().getTime() + "-" +
    Utilities.getUuid().slice(0, 8);
  var first = {
    id: id, date: Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd"),
    name: "QA LAB GENERATED - BUAT", phone: "000000000",
    source: "QA LAB", value: 100, status: "new",
    notes: "SIMULASI - AUTO DELETE AFTER TEST",
    email: "", website: "", industry: "", pic: "",
    picTitle: "", linkedin: "", score: 0
  };
  var done = {inserted:false, updated:false, deleted:false, verified:false};
  var firstVersions = {}; firstVersions[id] = null;
  try {
    cskLabParseOutput_(doPost({
      postData: { contents: JSON.stringify({
        action: "sync_all", token: token, protocolVersion: 2,
        expectedRecords: {Leads: firstVersions}, leads: [first]
      }) }
    }));
    var afterInsert = cskLabParseOutput_(cskLabReadPost_(token)).data.leads.filter(function (r) { return String(r.id) === id; });
    if (afterInsert.length !== 1 || afterInsert[0].name !== first.name) {
      throw new Error("Readback gagal setelah INSERT.");
    }
    done.inserted = true;

    var updated = {};
    Object.keys(first).forEach(function (key) { updated[key] = first[key]; });
    updated.name = "QA LAB GENERATED - DIPERBARUI";
    updated.notes = "QA LAB UPDATE TEST";
    var updateVersions = {}; updateVersions[id] = stableRecordFingerprint_(afterInsert[0]);
    cskLabParseOutput_(doPost({
      postData: { contents: JSON.stringify({
        action: "sync_all", token: token, protocolVersion: 2,
        expectedRecords: {Leads: updateVersions}, leads: [updated]
      }) }
    }));
    var afterUpdate = cskLabParseOutput_(cskLabReadPost_(token)).data.leads.filter(function (r) { return String(r.id) === id; });
    if (afterUpdate.length !== 1 ||
        afterUpdate[0].name !== updated.name) {
      throw new Error("Readback gagal setelah UPDATE.");
    }
    done.updated = true;

    cskLabParseOutput_(doPost({
      postData: { contents: JSON.stringify({
        action: "delete", token: token, protocolVersion: 2, sheet: "Leads", id: id,
        expectedFingerprint: stableRecordFingerprint_(afterUpdate[0])
      }) }
    }));
    var afterDelete = cskLabParseOutput_(cskLabReadPost_(token)).data.leads.filter(function (r) { return String(r.id) === id; });
    if (afterDelete.length) {
      throw new Error("Readback gagal setelah DELETE.");
    }
    done.deleted = true;
    done.verified = true;
    Logger.log(JSON.stringify({
      status:"LAB_TEST_PASS", labSheet:CSK_LAB_SHEET_ID,
      authenticationRequired:true, ownerAndTeamTokensConfigured:true,
      teamPrivateReadFiltered:true,
      test:done
    }));
    return done;
  } finally {
    // Cleanup ONLY the newly-generated dummy ID in THIS verified LAB sheet.
    // Never delete any TEST- leads already present before the test.
    var labSheet = ss.getSheetByName("Leads");
    var rowToRemove = findRowById_(labSheet, id);
    if (rowToRemove > 1) labSheet.deleteRow(rowToRemove);
  }
}


/**
 * Non-mutating Owner/Team isolation test against the actual guarded LAB handlers.
 * It checks Team read filtering and rejects Team writes/deletes to private sheets.
 */
function cskLabRunRoleIsolationTests_() {
  var ss = cskLabRequireDummySheet_();
  var tokens = getApiTokens_();
  if (!tokens.owner || !tokens.team || tokens.owner === tokens.team) {
    throw new Error("LAB_ROLE_TEST_FAIL: separate Owner/Team tokens are required.");
  }

  var privateCases = [
    {sheet:"Finance", key:"finance"},
    {sheet:"Memory", key:"memory"},
    {sheet:"Marketing_Spend", key:"marketingSpend"},
    {sheet:"Costings", key:"costings"},
    {sheet:"Project_Costs", key:"projectCosts"}
  ];
  var publicAreas = ["leads", "clients", "projects"];
  var beforeRows = {};
  privateCases.forEach(function(testCase) {
    var sheet = ss.getSheetByName(testCase.sheet);
    if (!sheet) throw new Error("LAB_ROLE_TEST_FAIL: missing sheet " + testCase.sheet);
    beforeRows[testCase.sheet] = sheet.getLastRow();
  });

  var ownerRead = JSON.parse(cskLabReadPost_(tokens.owner).getContent());
  if (ownerRead.status !== "success" || !ownerRead.data || ownerRead.data.role !== "owner") {
    throw new Error("LAB_ROLE_TEST_FAIL: Owner read was not authorized.");
  }
  publicAreas.concat(privateCases.map(function(testCase) { return testCase.key; }))
    .forEach(function(area) {
      if (!Array.isArray(ownerRead.data[area])) {
        throw new Error("LAB_ROLE_TEST_FAIL: Owner response missing array " + area + ".");
      }
    });

  var teamRead = JSON.parse(cskLabReadPost_(tokens.team).getContent());
  if (teamRead.status !== "success" || !teamRead.data || teamRead.data.role !== "team") {
    throw new Error("LAB_ROLE_TEST_FAIL: Team read was not authorized.");
  }
  publicAreas.forEach(function(area) {
    if (!Array.isArray(teamRead.data[area])) {
      throw new Error("LAB_ROLE_TEST_FAIL: Team response missing permitted area " + area + ".");
    }
  });
  privateCases.forEach(function(testCase) {
    if (!Array.isArray(teamRead.data[testCase.key]) || teamRead.data[testCase.key].length !== 0) {
      throw new Error("LAB_ROLE_TEST_FAIL: Team read exposed " + testCase.sheet + ".");
    }
  });
  if (getRequestRole_({token:tokens.team,role:"owner"}) !== "team") {
    throw new Error("LAB_ROLE_TEST_FAIL: browser-supplied role elevated Team privileges.");
  }

  // Every Team write test supplies a valid synthetic ID and expected version.
  // This ensures the request guard passes and the live doPost role check is tested.
  privateCases.forEach(function(testCase) {
    var id = "QA-LAB-ROLE-DENY-" + testCase.key.toUpperCase().replace(/[^A-Z0-9]/g, "");
    var versions = {};
    versions[testCase.sheet] = {};
    versions[testCase.sheet][id] = null;
    var payload = {
      action:"sync_all",
      token:tokens.team,
      protocolVersion:2,
      expectedRecords:versions
    };
    var row = {id:id, description:"MUST NOT WRITE - synthetic role test"};
    payload[testCase.key] = [row];
    var response = JSON.parse(doPost({postData:{contents:JSON.stringify(payload)}}).getContent());
    var expectedMessage = "Role team tidak boleh menyinkronkan " + testCase.sheet + ".";
    if (response.status === "success" ||
        String(response.message || "").indexOf(expectedMessage) === -1) {
      throw new Error("LAB_ROLE_TEST_FAIL: Team sync restriction was not reached for " + testCase.sheet + ".");
    }
  });

  // Team deletion is denied by the live handler before any row lookup or mutation.
  privateCases.forEach(function(testCase) {
    var id = "QA-LAB-ROLE-DENY-DELETE-" + testCase.key.toUpperCase().replace(/[^A-Z0-9]/g, "");
    var response = JSON.parse(doPost({postData:{contents:JSON.stringify({
      action:"delete",
      token:tokens.team,
      protocolVersion:2,
      sheet:testCase.sheet,
      id:id,
      expectedFingerprint:"LAB-NEGATIVE-TEST-FINGERPRINT"
    })}}).getContent());
    if (response.status !== "error" || response.code !== "FORBIDDEN") {
      throw new Error("LAB_ROLE_TEST_FAIL: Team delete restriction was not enforced for " + testCase.sheet + ".");
    }
  });

  privateCases.forEach(function(testCase) {
    if (ss.getSheetByName(testCase.sheet).getLastRow() !== beforeRows[testCase.sheet]) {
      throw new Error("LAB_ROLE_TEST_FAIL: private sheet row count changed: " + testCase.sheet);
    }
  });

  var result = {
    status:"LAB_ROLE_ISOLATION_PASS",
    labIdVerified:ss.getId() === CSK_LAB_SHEET_ID,
    ownerReadAllowed:true,
    teamReadAllowed:true,
    teamPrivateAreasFiltered:privateCases.length,
    teamPrivateSyncRejected:privateCases.length,
    teamPrivateDeleteRejected:privateCases.length,
    forgedTeamRoleRejected:true,
    privateSheetRowsUnchanged:true
  };
  Logger.log(JSON.stringify(result));
  return result;
}

/* ==================== LabHandlerVerification.gs ==================== */

/**
 * CSK Business OS — LAB ONLY: safe handler integration check.
 * Non-mutating real doPost rejection test; no email actions and no writes.
 * DO NOT use in production Apps Script.
 */
function cskLabVerifyActiveHandlers_() {
  var ss = cskLabGuardRead_();
  // Check the actual functions compiled in this Apps Script project,
  // not merely that the helper functions are defined.
  var getCode = String(doGet);
  var postCode = String(doPost);
  var readWired = getCode.indexOf("cskLabGuardRead_()") !== -1;
  var postWired = postCode.indexOf("cskLabGuardPost_(payload)") !== -1;

  if (!readWired || !postWired) {
    throw new Error(
      "LAB_HANDLER_GUARD_FAIL: doGet/doPost belum memanggil guard di Code.gs."
    );
  }

  var token = getApiToken_();
  if (!token || token.length < 20) {
    throw new Error("LAB_HANDLER_GUARD_FAIL: token LAB belum siap.");
  }

  var table = ss.getSheetByName("Leads");
  var impossibleId = "GUARD-NEGATIVE-NOT-DUMMY";
  // Strictly ensure an unguarded backend would not delete anything.
  if (findRowById_(table, impossibleId) !== -1) {
    throw new Error("LAB_HANDLER_GUARD_FAIL: sentinel ID ternyata ada.");
  }
  var beforeRows = table.getLastRow();

  var body = {
    action: "delete",
    token: token,
    protocolVersion: 2,
    sheet: "Leads",
    id: impossibleId
  };
  // IMPORTANT: only a delete for a verified NON-EXISTENT ID is used here.
  // Even if the guard were not active, the backend would make no changes.
  var output = doPost({ postData: { contents: JSON.stringify(body) } });
  var parsed = JSON.parse(output.getContent());

  var rejectedByLabGuard =
    parsed.status === "error" &&
    String(parsed.message || "").indexOf("LAB guard:") !== -1;
  if (!rejectedByLabGuard) {
    throw new Error(
      "LAB_HANDLER_GUARD_FAIL: doPost tidak menolak ID terlarang. " +
      "status=" + String(parsed.status || "unknown")
    );
  }

  if (table.getLastRow() !== beforeRows ||
      findRowById_(table, impossibleId) !== -1) {
    throw new Error("LAB_HANDLER_GUARD_FAIL: data Leads berubah.");
  }

  var result = {
    status: "LAB_HANDLER_GUARD_PASS",
    labIdVerified: ss.getId() === CSK_LAB_SHEET_ID,
    guardReadWired: readWired,
    guardPostWired: postWired,
    unsafeDeleteRejectedByLiveHandler: true,
    leadRowCountUnchanged: true,
    externalHttpRequests: 0,
    emailSends: 0
  };
  Logger.log(JSON.stringify(result));
  return result;
}

/* ==================== TinyFishService.gs ==================== */

/**
 * CSK Business OS — TinyFish server-side integration.
 *
 * LAB ONLY. The TinyFish API key is read from Apps Script Script Properties:
 *   TINYFISH_API_KEY
 * It is never returned to the browser, logged, or written to Google Sheets.
 *
 * Public research only:
 * - Search: ranked public web results.
 * - Fetch: extracts public page content.
 * - Agent: async, read-only public browsing. No logins, form submissions,
 *   messages, purchases, account changes, or downloads are permitted.
 *
 * Do not copy this file into production until the production auth migration
 * and a separate TinyFish key have been reviewed.
 */

var CSK_TINYFISH_ENDPOINTS_ = {
  search: "https://api.search.tinyfish.ai",
  fetch: "https://api.fetch.tinyfish.ai",
  agent: "https://agent.tinyfish.ai"
};

function cskLabTinyFishRequest(request) {
  try {
    if (!request || typeof request !== "object" || Array.isArray(request)) {
      throw cskTinyFishError_("INVALID_REQUEST", "Permintaan TinyFish tidak valid.");
    }

    // Authenticate and authorize before touching LAB configuration or data.
    // API credentials must be provisioned deliberately by the Owner, never by a request.
    var identity = cskLabRequireSession_(request.sessionId);
    if (identity.role !== "owner") {
      throw cskTinyFishError_("FORBIDDEN", "Fitur riset web hanya tersedia untuk Owner.");
    }
    cskLabGuardRead_();
    var action = String(request.action || "").toLowerCase();
    if (["status", "configure", "test", "search", "fetch", "agent_start", "agent_status"].indexOf(action) === -1) {
      throw cskTinyFishError_("ACTION_NOT_ALLOWED", "Aksi TinyFish tidak diizinkan.");
    }

    if (action === "status") return cskTinyFishStatus_();
    if (action === "configure") return cskTinyFishConfigure_(request);
    if (action === "test") return cskTinyFishTestConnection_();
    if (action === "search") return cskTinyFishSearch_(request);
    if (action === "fetch") return cskTinyFishFetch_(request);
    if (action === "agent_start") return cskTinyFishAgentStart_(request);
    if (action === "agent_status") return cskTinyFishAgentStatus_(request);
    throw cskTinyFishError_("ACTION_NOT_ALLOWED", "Aksi TinyFish tidak diizinkan.");
  } catch (err) {
    var message = String(err && err.message ? err.message : err);
    var sessionCodes = ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_INVALID", "AUTH_EMAIL_NOT_ALLOWED"];
    return {
      status: "error",
      code: err && err.cskCode ? err.cskCode :
        (sessionCodes.indexOf(message) !== -1 ? message : "TINYFISH_REQUEST_FAILED"),
      message: message
    };
  }
}

function cskTinyFishError_(code, message) {
  var err = new Error(message);
  err.cskCode = code;
  return err;
}

function cskTinyFishStatus_() {
  var key = PropertiesService.getScriptProperties().getProperty("TINYFISH_API_KEY") || "";
  return {
    status: "success",
    configured: key.trim().length >= 20,
    provider: "TinyFish",
    capabilities: ["search", "fetch", "read_only_agent"],
    keyExposure: "server_only",
    dataBoundary: "public_web_research_only"
  };
}

function cskTinyFishConfigure_(request) {
  var key = String(request.apiKey || "").trim();
  if (key.length < 20 || key.length > 512 || /[\\r\\n\\t ]/.test(key)) {
    throw cskTinyFishError_("INVALID_API_KEY", "API key tidak valid. Periksa kembali key dari dashboard TinyFish.");
  }
  // The key arrives only over the owner-only google.script.run channel.
  // Never log it, return it, or persist it in the browser or a Sheet.
  PropertiesService.getScriptProperties().setProperty("TINYFISH_API_KEY", key);
  return {
    status: "success",
    action: "configure",
    configured: true,
    keyStoredServerSide: true,
    message: "API key tersimpan di Script Properties server. Nilai key tidak dikembalikan."
  };
}

function cskTinyFishTestConnection_() {
  cskTinyFishRateLimit_("TINYFISH_LAST_TEST_MS", 2200);
  var url = CSK_TINYFISH_ENDPOINTS_.search +
    "?query=" + encodeURIComponent("CSK TinyFish connection test") +
    "&location=ID&language=id";
  var data = cskTinyFishHttp_(url, "get");
  return {
    status: "success",
    action: "test",
    configured: true,
    connectionOk: true,
    resultCount: Array.isArray(data.results) ? data.results.length : 0,
    message: "Koneksi TinyFish berhasil diverifikasi melalui Search API."
  };
}

function cskTinyFishRequireKey_() {
  var key = String(PropertiesService.getScriptProperties().getProperty("TINYFISH_API_KEY") || "").trim();
  if (key.length < 20) {
    throw cskTinyFishError_(
      "TINYFISH_NOT_CONFIGURED",
      "TinyFish belum dikonfigurasi. Simpan API key melalui kartu TinyFish pada aplikasi privat."
    );
  }
  return key;
}

function cskTinyFishRateLimit_(propertyName, minimumIntervalMs) {
  var lock = LockService.getUserLock();
  if (!lock.tryLock(5000)) {
    throw cskTinyFishError_("TINYFISH_BUSY", "Permintaan TinyFish lain sedang diproses. Coba lagi sebentar.");
  }
  try {
    var props = PropertiesService.getScriptProperties();
    var now = Date.now();
    var previous = Number(props.getProperty(propertyName) || 0);
    if (previous && now - previous < minimumIntervalMs) {
      throw cskTinyFishError_("TINYFISH_RATE_LIMIT", "Terlalu cepat. Tunggu sebentar sebelum mengirim permintaan berikutnya.");
    }
    props.setProperty(propertyName, String(now));
  } finally {
    lock.releaseLock();
  }
}

function cskTinyFishSafePublicUrl_(value) {
  var url = String(value || "").trim();
  if (!url || url.length > 2048 || /[\s\\]/.test(url)) {
    throw cskTinyFishError_("INVALID_URL", "URL kosong, terlalu panjang, atau mengandung karakter yang tidak diizinkan.");
  }
  var match = /^https?:\/\/([a-z0-9.-]+)(?:[/?#]|$)/i.exec(url);
  if (!match || /@/.test(url.split("/").slice(0, 3).join("/"))) {
    throw cskTinyFishError_("INVALID_URL", "Gunakan URL publik berawalan http:// atau https:// tanpa kredensial.");
  }
  var host = match[1].toLowerCase();
  if (host.indexOf(".") === -1 || host.indexOf("..") !== -1 ||
      host.charAt(0) === "." || host.charAt(host.length - 1) === "." ||
      /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host) ||
      /^(localhost|metadata\.google\.internal)(\.|$)/.test(host) ||
      /\.(local|internal|localhost|test|invalid|example)$/.test(host)) {
    throw cskTinyFishError_("URL_NOT_PUBLIC", "URL lokal, alamat IP, atau domain khusus tidak diizinkan. Gunakan situs publik.");
  }
  return url;
}

function cskTinyFishHttp_(url, method, payload) {
  var key = cskTinyFishRequireKey_();
  var options = {
    method: method,
    headers: { "X-API-Key": key },
    muteHttpExceptions: true,
    followRedirects: true
  };
  if (payload) {
    options.contentType = "application/json";
    options.payload = JSON.stringify(payload);
  }
  var response = UrlFetchApp.fetch(url, options);
  var code = response.getResponseCode();
  var text = response.getContentText();
  var body = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch (_) {
    body = { message: "Respons TinyFish bukan JSON yang valid." };
  }
  if (code < 200 || code >= 300) {
    var providerCode = body && body.error && body.error.code ? String(body.error.code) : "";
    var detail = providerCode ? " (" + providerCode + ")" : "";
    if (code === 401) detail = " (API key tidak valid atau belum aktif)";
    if (code === 402 || code === 403) detail = " (akses atau kredit akun perlu diperiksa)";
    if (code === 429) detail = " (batas permintaan tercapai)";
    throw cskTinyFishError_("TINYFISH_HTTP_" + code, "TinyFish mengembalikan HTTP " + code + detail + ".");
  }
  return body;
}

function cskTinyFishSearch_(request) {
  var query = String(request.query || "").trim();
  if (!query || query.length > 300) {
    throw cskTinyFishError_("INVALID_QUERY", "Kata kunci pencarian wajib diisi dan maksimal 300 karakter.");
  }
  var domainType = String(request.domainType || "web").toLowerCase();
  if (["web", "news"].indexOf(domainType) === -1) {
    throw cskTinyFishError_("INVALID_DOMAIN_TYPE", "Jenis pencarian hanya web atau news.");
  }
  cskTinyFishRateLimit_("TINYFISH_LAST_SEARCH_MS", 2200);
  var url = CSK_TINYFISH_ENDPOINTS_.search +
    "?query=" + encodeURIComponent(query) +
    "&location=ID&language=id&domain_type=" + encodeURIComponent(domainType);
  var data = cskTinyFishHttp_(url, "get");
  var results = Array.isArray(data.results) ? data.results.slice(0, 10) : [];
  return {
    status: "success",
    action: "search",
    query: query,
    totalResults: Number(data.total_results || results.length),
    results: results.map(function (item) {
      var safeUrl = "";
      try { safeUrl = cskTinyFishSafePublicUrl_(item.url); } catch (_) {}
      return {
        position: Number(item.position || 0),
        siteName: String(item.site_name || ""),
        title: String(item.title || "").slice(0, 300),
        snippet: String(item.snippet || "").slice(0, 1200),
        url: safeUrl
      };
    }).filter(function (item) { return !!item.url; })
  };
}

function cskTinyFishFetch_(request) {
  var url = cskTinyFishSafePublicUrl_(request.url);
  cskTinyFishRateLimit_("TINYFISH_LAST_FETCH_MS", 1500);
  var data = cskTinyFishHttp_(CSK_TINYFISH_ENDPOINTS_.fetch, "post", {
    urls: [url],
    format: "markdown",
    links: true,
    image_links: false,
    ttl: 0,
    per_url_timeout_ms: 45000,
    purpose: "Riset bisnis publik untuk Cahaya Selatan Kreasindo; ekstrak informasi faktual dan sumber."
  });
  var item = data.results && data.results[0] ? data.results[0] : null;
  if (!item) {
    var issue = data.errors && data.errors[0] ? String(data.errors[0].error || "Halaman tidak dapat diambil.") : "Halaman tidak menghasilkan konten.";
    throw cskTinyFishError_("TINYFISH_FETCH_EMPTY", issue.slice(0, 300));
  }
  return {
    status: "success",
    action: "fetch",
    url: String(item.final_url || item.url || url),
    title: String(item.title || "").slice(0, 300),
    description: String(item.description || "").slice(0, 500),
    text: String(item.text || "").slice(0, 16000),
    links: Array.isArray(item.links) ? item.links.slice(0, 30) : []
  };
}

function cskTinyFishValidateReadOnlyGoal_(goal) {
  var value = String(goal || "").trim();
  if (!value || value.length > 1500) {
    throw cskTinyFishError_("INVALID_GOAL", "Instruksi wajib diisi dan maksimal 1.500 karakter.");
  }
  var forbidden = /\b(login|log\s*in|sign\s*in|password|credential|checkout|purchase|buy|pay|payment|submit|send|message|delete|remove|edit|update|book|reserve|booking|register|upload|download|transfer|place\s+order|beli|membeli|bayar|membayar|pembayaran|kirim|mengirim|hapus|menghapus|ubah|mengubah|sunting|mengedit|perbarui|memperbarui|pesan|memesan|pemesanan|transaksi|transfer|masuk\s+akun|buat\s+akun|membuat\s+akun|mendaftar|unggah|mengunggah|unduh|mengunduh|formulir|form)\b/i;
  if (forbidden.test(value)) {
    throw cskTinyFishError_(
      "READ_ONLY_GOAL_REQUIRED",
      "Agent hanya boleh melakukan riset publik yang bersifat baca-saja. Instruksi login, transaksi, pengiriman, pengubahan, atau penghapusan diblokir."
    );
  }
  return value + "\n\nBATASAN WAJIB: lakukan riset baca-saja pada halaman publik. Jangan login, jangan meminta atau memasukkan kredensial, jangan mengirim atau mengisi formulir, jangan mengirim pesan/email, jangan membeli atau membayar, jangan membuat/mengubah/menghapus akun atau data, dan jangan mengunduh file. Jangan mengirimkan data pribadi. Berhenti jika situs meminta login atau tindakan yang mengubah data. Kembalikan ringkasan faktual, URL sumber, dan ketidakpastian.";
}

function cskTinyFishAgentDailyLimit_() {
  var lock = LockService.getUserLock();
  if (!lock.tryLock(5000)) {
    throw cskTinyFishError_("TINYFISH_BUSY", "Permintaan TinyFish lain sedang diproses. Coba lagi sebentar.");
  }
  try {
    var props = PropertiesService.getScriptProperties();
    var today = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd");
    var usage = {};
    try {
      usage = JSON.parse(props.getProperty("TINYFISH_AGENT_DAILY_USAGE") || "{}");
    } catch (_) {
      usage = {};
    }
    var count = usage.date === today ? Number(usage.count || 0) : 0;
    if (count >= 10) {
      throw cskTinyFishError_("TINYFISH_DAILY_AGENT_LIMIT", "Batas awal Agent tercapai: maksimal 10 pekerjaan per hari. Search dan Fetch tetap dapat digunakan.");
    }
    props.setProperty("TINYFISH_AGENT_DAILY_USAGE", JSON.stringify({
      date: today,
      count: count + 1
    }));
  } finally {
    lock.releaseLock();
  }
}

function cskTinyFishAgentStart_(request) {
  var url = cskTinyFishSafePublicUrl_(request.url);
  var goal = cskTinyFishValidateReadOnlyGoal_(request.goal);
  cskTinyFishRateLimit_("TINYFISH_LAST_AGENT_MS", 30000);
  cskTinyFishAgentDailyLimit_();
  var data = cskTinyFishHttp_(CSK_TINYFISH_ENDPOINTS_.agent + "/v1/automation/run-async", "post", {
    url: url,
    goal: goal,
    browser_profile: "lite",
    agent_config: { max_duration_seconds: 120 }
  });
  if (!data.run_id) {
    throw cskTinyFishError_("TINYFISH_RUN_ID_MISSING", "TinyFish tidak mengembalikan ID pekerjaan.");
  }
  return {
    status: "success",
    action: "agent_start",
    runId: String(data.run_id),
    message: "Riset dimulai. Periksa status untuk mengambil hasil."
  };
}

function cskTinyFishAgentStatus_(request) {
  var runId = String(request.runId || "").trim();
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(runId)) {
    throw cskTinyFishError_("INVALID_RUN_ID", "ID pekerjaan TinyFish tidak valid.");
  }
  var data = cskTinyFishHttp_(CSK_TINYFISH_ENDPOINTS_.agent + "/v1/runs/" + encodeURIComponent(runId), "get");
  var result = data.result;
  if (result !== null && result !== undefined) {
    var serialized = JSON.stringify(result);
    if (serialized.length > 16000) result = serialized.slice(0, 16000) + "…";
  }
  var steps = Array.isArray(data.steps) ? data.steps.slice(-8).map(function (step) {
    return {
      purpose: String(step.purpose || step.action || step.type || "").slice(0, 300),
      status: String(step.status || "")
    };
  }) : [];
  return {
    status: "success",
    action: "agent_status",
    runId: String(data.run_id || runId),
    runStatus: String(data.status || "UNKNOWN"),
    result: result === undefined ? null : result,
    error: data.error ? {
      code: String(data.error.code || ""),
      message: String(data.error.message || "").slice(0, 500)
    } : null,
    steps: steps
  };
}
