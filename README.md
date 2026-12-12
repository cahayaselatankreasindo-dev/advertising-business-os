# Advertising Business OS — 5 Pilar Terpadu (v2)

Operating System Manajemen Bisnis & Pencatatan Terpadu — **The Scales Advertising / CSK**

> **Versi 2.0** — Arsitektur 5 Pilar Bisnis Terpadu dengan otomasi antar-tab dan UI berjenjang hak akses.

---

## 📱 Fitur Utama Aplikasi

### Pilar 1 — Leads CRM
- Pencatatan calon klien dari WhatsApp, Instagram Ads, TikTok, dan Referensi
- Pencarian Lead berdasarkan nama, WhatsApp, email, PIC, industri, dan catatan
- Jadwal follow-up, catatan tindak lanjut, tanggal kontak terakhir, serta antrean follow-up terlambat/hari ini
- Tombol **Direct WhatsApp Chat** dan konversi 1-klik menjadi Klien + Proyek
- Status: Baru → Dihubungi → Negosiasi → **Deal Menang** → Batal

### Pilar 2 — Financial Journal
- Pencatatan DP Proyek, Pelunasan, Retainer Iklan, Expense, dll
- **Pencatatan kas berbasis penerimaan aktual**: DP, cicilan, dan pelunasan dicatat ke Finance hanya setelah pembayaran benar-benar diterima dan dikonfirmasi melalui Invoice Payment Ledger. Status Deal Menang hanya membuat antrean proyek; tidak membuat pendapatan Finance.

### Pilar 3 — Production Projects
- Pelacakan deadline, status Brief/Pengerjaan/Review/Selesai, PIC, dan pencarian proyek
- Filter status serta deadline; indikator proyek terlambat dan persentase penyelesaian SOP
- **SOP Checklist interaktif** per proyek: Brief → Produksi → Review → Revisi → Delivery
- **Auto-trigger**: saat lead Deal Menang, baris antrean kerja baru dibuat otomatis di tab Projects (status *plan*, deadline +14 hari)

### Pilar 4 — Product-Market Fit (Clients)
- Database klien tetap dengan riwayat kerja sama & LTV
- **Rating bintang (1–5)** dan **review teks** per klien
- Indikator PMF melalui repeat order dan kepuasan

### Pilar 5 — Marketing Spend
- Catatan biaya iklan per platform (Meta Ads, TikTok, Google, LinkedIn)
- Kalkulasi **CPL tercatat** dari spend ÷ leadsGenerated yang dilaporkan platform (tidak sama dengan qualified CRM lead)
- Ringkasan spend, budget, leads platform, dan CPL dengan label sumber yang jelas
- **ROAS, laba, dan margin belum ditampilkan sebagai KPI tervalidasi** sampai atribusi campaign-to-payment dan biaya proyek direkonsiliasi
- Ringkasan performa campaign langsung di dashboard

---

## Commercial Document Center

- Quotation dan Invoice dapat dibuat mandiri tanpa proyek.
- Nama, WhatsApp, email, dan PIC dapat dipanggil dari Lead; informasi lain dapat diedit manual.
- Material/Jasa dapat dipilih dari master atau ditambahkan manual; kuantitas, satuan, deskripsi, dan harga dapat diedit.
- Tanggal, jatuh tempo, diskon, pajak, DP, ketentuan pembayaran, syarat, dan catatan dapat diubah.
- Quotation berstatus Disetujui dapat dikonversi menjadi Invoice. Quotation yang belum disetujui tidak dapat menjadi sumber Invoice atau proyek. Quotation maupun Invoice dapat membuat atau menghubungkan proyek tanpa duplikasi.
- Saat aksi **Buat / Hubungkan Proyek** dijalankan ulang, judul, klien, nilai kontrak, dan tenggat proyek diperbarui dari dokumen sumber tanpa mengubah status pengerjaan atau progres SOP. Jika Quotation dan Invoice terhubung pada proyek yang sama, Invoice aktif menjadi sumber nilai komersial utama.
- Masa berlaku Quotation, jatuh tempo Invoice, dan deadline penyelesaian proyek disimpan terpisah. Default masa berlaku penawaran 14 hari dan jatuh tempo Invoice 7 hari; keduanya dapat diedit. Deadline proyek bersifat opsional dan hanya diperbarui dari kolom khusus tersebut.
- Nomor Quotation dan Invoice divalidasi unik di backend, bukan hanya di browser.
- Percobaan pembayaran yang belum terverifikasi mempertahankan ID dan payload sementara pada sesi tab agar retry memakai transaksi yang sama; data sementara dihapus setelah verifikasi berhasil.
- Invoice tidak otomatis dicatat sebagai kas masuk; Finance hanya mencatat pembayaran yang benar-benar diterima.
- Backend menolak perubahan nilai total atau pembatalan Invoice yang sudah memiliki pembayaran, serta melindungi jurnal Finance terkait dari penghapusan generik.
- HPP quotation snapshots tetap berada di tab `Quotations`; dokumen komersial disimpan terpisah di `Commercial_Quotations` dan `Invoices`.
- Dokumen komersial dibatasi untuk Owner di antarmuka dan backend.

## 🔐 Autentikasi dan Hak Akses

Aplikasi menyediakan dua jalur akses. **Production (default):** pengguna memasukkan URL Web App Production, email, dan PIN pada halaman GitHub Pages. Frontend mengirim permintaan login ke API Production, lalu backend memverifikasi sesi dan RBAC. **Private LAB:** pengguna memilih tombol terpisah **Buka Aplikasi Privat LAB**. Tombol ini membuka deployment LAB yang telah ditetapkan dengan `?view=app`; pengguna memasukkan email dan PIN pada halaman Apps Script privat melalui `google.script.run`. Jalur LAB tidak mengirim kredensial melalui halaman GitHub Pages. Peran tetap ditentukan dan diverifikasi oleh backend; pilihan role pada antarmuka bukan mekanisme keamanan.

- **Owner** dapat mengakses seluruh modul dan data.
- **Tim** hanya dapat mengakses Leads, Clients, dan Projects untuk operasional.
- **Tim dapat membuat dan memperbarui** data bersama tersebut, tetapi **tidak dapat menghapus** Leads, Clients, atau Projects. Backend menolak penghapusan Tim; penghapusan hanya dapat dilakukan Owner dan diverifikasi ulang dari Google Sheets.
- Finance, Memory, Marketing, HPP, Purchase Orders, Quotations, Invoices, dan pengaturan backend hanya tersedia untuk Owner.
- Status Lead **Deal Won** hanya membuat antrean proyek; tidak mencatat pemasukan Finance. Pemasukan Finance dicatat setelah pembayaran benar-benar diterima dan dikonfirmasi.
- PIN disimpan sebagai hash bersalt di Script Properties. Lima kegagalan login memicu pembatasan sementara selama 15 menit.
- Sesi berlaku maksimal 30 menit sejak aktivitas terakhir. PIN dan session ID tidak disimpan di localStorage.
- Cold email otomatis maupun manual dinonaktifkan. Tidak ada email yang dikirim oleh fitur tersebut.

Isi kolom URL Web App dengan URL Production `/exec` untuk login standar. Tombol **Buka Aplikasi Privat LAB** menggunakan deployment ID LAB yang sudah diizinkan dan tidak membaca atau mengubah URL Production. Backend `apps-script/Code.gs` adalah API Production dan memang tidak menyajikan `?view=app`; halaman privat tersebut hanya tersedia pada backend LAB. Pertahankan akses LAB sesuai manifest privat dan jangan ubah menjadi `Anyone`. Jangan membagikan PIN Owner atau URL pengelolaan Apps Script.

---

## ⚡ Otomasi Intelligente (Auto-Trigger)

Ketika status Lead diubah menjadi **Deal Menang**, sistem akan secara otomatis:

1. Memastikan satu entri Klien tersedia dan memperbarui jumlah serta total nilai proyek.
2. Membuat satu antrean Proyek (status `plan`, deadline awal +14 hari) jika belum ada.
3. Menggunakan ID stabil dan token `[LEAD-{id}]` agar pengulangan trigger tidak membuat duplikasi.

**Penting:** Deal Won bukan bukti uang diterima. Sistem tidak mencatat pendapatan Finance dari nilai kontrak. Catat DP, cicilan, atau pelunasan hanya melalui konfirmasi pembayaran Invoice setelah dana benar-benar diterima.

### Cara Mengaktifkan Auto-Trigger (Sekali Setup)

1. Buka [Google Apps Script Editor](https://script.google.com) → Spreadsheet Anda
2. Pilih fungsi **`installAutoTrigger`** di dropdown atas → klik **Run**
3. Berikan izin akses Google Account Anda
4. Selesai! Otomasi akan berjalan otomatis setiap kali Anda mengedit tab Leads, maupun terjadwal per jam

---

## 🔄 Sinkronisasi Dua Arah

Aplikasi kini mendukung **tarik-tambah** data antara HP dan PC:

- **Kirim (Push)**: setiap perubahan di aplikasi otomatis tersinkron ke Google Sheets (sync_all)
- **Tarik (Pull)**: tombol **"Tarik Data"** menggabungkan data cloud dan lokal berdasarkan ID.
- **Catatan**: sinkronisasi memakai merge/upsert. Data lama yang tidak dikirim tidak dihapus.

---

## 🚀 Cara Membuka di HP (via GitHub Pages — Gratis)

1. Buka repositori ini di browser: https://github.com/cahayaselatankreasindo-dev/advertising-business-os
2. Klik tab **Settings** → bilah sisi kiri klik **Pages**
3. Source: **Deploy from a branch** → Branch: **main**, folder: **/ (root)** → Save
4. Tunggu 1–2 menit → link publik: 👉 `https://cahayaselatankreasindo-dev.github.io/advertising-business-os/`
5. **Pasang sebagai app di HP:**
   - **Android (Chrome)**: titik tiga kanan atas → **"Tambahkan ke Layar Utama"**
   - **iPhone (Safari)**: tombol Share → **"Tambahkan ke Layar Utama"**

---

## 📊 Konfigurasi Production Backend (Google Sheets + Apps Script)

> **Catatan:** Langkah 1–11 di bawah mengonfigurasi API Production dan login email/PIN standar. Pengaturan akses **Anyone** hanya berlaku untuk endpoint API Production yang tetap memverifikasi PIN, sesi, dan RBAC. Jangan menerapkan pengaturan ini pada deployment LAB privat. Tombol **Buka Aplikasi Privat LAB** memakai deployment LAB yang telah diizinkan secara terpisah dan tidak mengubah URL Production.

1. Gunakan Google Spreadsheet database CSK yang sudah ada. **Jangan buat spreadsheet baru jika database lama masih dipakai.** Jika belum ada, buat spreadsheet bernama `Database CSK Business OS`.
2. Buka **Extensions → Apps Script**.
3. Ganti kode editor dengan seluruh isi file [`apps-script/Code.gs`](apps-script/Code.gs) atau [`google_apps_script.js`](google_apps_script.js).
4. Simpan kode.
5. Jalankan fungsi **`setupSheet`** sekali dan berikan izin yang diminta. Fungsi ini memvalidasi header dan menambahkan tab/kolom yang belum ada tanpa menghapus data lama. Cadangkan Spreadsheet sebelum perubahan skema.
6. Kembali ke Google Spreadsheet dan muat ulang halaman agar menu **CSK Security** muncul.
7. Pilih **CSK Security → Setup PIN Owner & Tim**. Masukkan dua PIN berbeda (masing-masing 8–12 digit). **Jangan jalankan fungsi dialog ini melalui tombol Run di Apps Script Editor** karena dialog Spreadsheet memerlukan konteks UI.
8. Klik **Deploy → New deployment → Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone** *(khusus API Production; jangan gunakan pengaturan ini untuk deployment LAB privat).*
9. Deploy dan salin URL Web App Production yang berakhiran `/exec`, lalu simpan pada kolom URL Web App di halaman login GitHub Pages.
10. Buka GitHub Pages. Masukkan URL Production, email terdaftar, dan PIN, lalu klik **Masuk**. Untuk menguji LAB, klik tombol terpisah **Buka Aplikasi Privat LAB**; tombol ini membuka deployment LAB yang telah ditetapkan tanpa mengubah URL Production.
11. Opsional: jalankan **`installAutoTrigger`** sekali untuk otomasi Deal Menang.

**Pemisahan deployment:** GitHub Pages menerbitkan frontend dari branch `main`. Backend Production menggunakan API pada `apps-script/Code.gs`; private LAB memakai project Apps Script terpisah dari branch `lab/session-auth-bridge-20261129` dan deployment privat yang menyajikan `?view=app`. Perubahan file di GitHub tidak otomatis memperbarui deployment mana pun. Perbarui LAB hanya melalui workflow LAB yang disiapkan. Jangan mengubah deployment Production saat menguji LAB.

**Tidak memerlukan Google Cloud OAuth, domain, hosting berbayar, atau API token bersama.** Jangan bagikan PIN Owner. Untuk mengganti PIN yang sudah terpasang, gunakan `rotateCSKPinCredentialsFromPrompt`. Data Owner tidak disimpan permanen di browser; Google Sheets menjadi sumber data utama. Pastikan sinkronisasi berhasil sebelum keluar dari aplikasi.

---

## 📂 Struktur Database (5 Pilar)

| Pilar | Tab Google Sheets | Kolom Kunci |
|-------|-------------------|-------------|
| **Leads CRM** | Leads | ID, Tanggal, Nama, WA, Sumber, EstimasiNilai, Status, Catatan, NextFollowUp, LastContactAt, FollowUpNote |
| **Financial Journal** | Finance | ID, Tanggal, Tipe, Kategori, Nominal, Keterangan |
| **Production Projects** | Projects | ID, NamaProyek, Klien, Nilai, Status, Deadline, Catatan, **SOP_Checklist** |
| **Product-Market Fit** | Clients | ID, NamaKlien, WA, TotalProyek, TotalBelanja, Catatan, **Rating_Review** |
| **Marketing Spend** | Marketing_Spend *(baru)* | ID, Tanggal, Platform, Kampanye, Budget, Terpakai, LeadsDihasilkan, Catatan |

---

## 🔧 Changelog v2.0

- ✅ Tab **Marketing_Spend** baru ditambahkan
- ✅ Kolom **SOP_Checklist** otomatis ditambahkan ke tab Projects
- ✅ Kolom **Rating_Review** otomatis ditambahkan ke tab Clients
- ✅ Fungsi **autoTriggerPillars()** — idempoten via token `[LEAD-{id}]`
- ✅ Fungsi **installAutoTrigger()** — pasang onEdit + time-driven trigger
- ✅ doPost mendukung aksi: `sync_all`, `insert`, `update_status`
- ✅ doGet mengembalikan semua tab termasuk Marketing_Spend & lastSynced
- ✅ UI 5 pilar terpadu dengan badge penanda pilar
- ✅ Dropdown **Hak Akses** (Owner / Tim Kreatif)
- ✅ **SOP Checklist interaktif** per proyek (Brief → Delivery)
- ✅ **Rating bintang & review** per klien
- ✅ View **Marketing Spend** dengan kalkulasi CPL tercatat; ROAS ditahan sampai atribusi tervalidasi
- ✅ Tombol **"Tarik Data"** (pull server overwrites local) di dashboard
- ✅ Versi PWA bumped ke **v2.0.0** (service worker cache baru)


### Invoice Payment Ledger

- Pembayaran Invoice dicatat melalui endpoint Owner-only yang menulis satu baris ke `Invoice_Payments` dan satu pemasukan ke `Finance`.
- Jenis pembayaran: DP, cicilan, dan pelunasan. Nominal harus sesuai sisa tagihan; pelunasan wajib sama dengan saldo terutang.
- ID pembayaran menjadi kunci idempotensi. Pengiriman ulang ID yang sama tidak menggandakan jurnal; jika penulisan Finance gagal setelah ledger tersimpan, retry akan memperbaiki jurnal.
- `Invoice_Payments` dibaca oleh Owner dan tidak dapat ditulis melalui `sync_all` atau endpoint CRUD generik.
- Jurnal Finance dengan ID `FIN-PAY-*` divalidasi terhadap ledger; sinkronisasi umum tidak boleh mengubah tanggal, kategori, nominal, atau deskripsinya. Pemulihan jurnal yang hilang hanya diizinkan jika cocok dengan ledger.
- Invoice dan Quotation komersial hanya dibuat melalui jalur sinkronisasi tervalidasi; endpoint insert generik ditolak. Quotation yang sudah menjadi sumber Invoice tidak dapat dihapus.
- Setelah Invoice menerima pembayaran, nomor dokumen, identitas pelanggan, rincian item, nilai, dan ketentuan pembayaran dikunci. Jatuh tempo, deadline proyek, dan catatan operasional tetap dapat diperbarui.


### Pusat Tindakan CRM

- Dashboard menampilkan jumlah follow-up terlambat, follow-up hari ini, Lead tanpa jadwal, dan proyek terlambat.
- Lead, Klien, dan Proyek dapat dicari serta difilter tanpa menghapus data dari sumber.
- Perubahan follow-up, kontak terakhir, dan PIC proyek disimpan melalui sinkronisasi terverifikasi.
- Nilai proyek pada profil Klien adalah nilai kontrak/proyek, bukan kas yang sudah diterima.


## Deployment Backend yang Aman (Windows)

Backend dikirim melalui `clasp` dan deployment Web App yang sudah ada diperbarui tanpa mengganti URL. Gunakan folder repo aktif, bukan folder lama.

1. Checkout branch fitur yang sudah lolos CI dan pastikan perubahan lokal sudah disimpan.
2. Pastikan `clasp login` pernah dijalankan dengan akun Google pemilik Apps Script.
3. Jalankan dari PowerShell di root repo:

```powershell
.\deploy-backend.ps1 -DeploymentId "<ID dari URL /exec>"
```

Script memeriksa login PIN/RBAC, lalu memastikan Deployment ID yang diberikan memang terdaftar pada Script ID di `apps-script/.clasp.json` **sebelum** melakukan push. Jika project atau Deployment ID tidak cocok, proses berhenti tanpa mengirim kode. Setelah push, script meminta konfirmasi `PIN-READY` dan hanya memperbarui deployment yang ditentukan; tidak membuat deployment baru dan tidak menyentuh data Google Sheets.

Jangan menaruh file `.clasprc.json`, PIN, session ID, atau kredensial Google ke repository.
