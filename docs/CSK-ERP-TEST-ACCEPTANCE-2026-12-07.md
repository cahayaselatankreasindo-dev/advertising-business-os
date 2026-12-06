# CSK Business OS — ERP Test Acceptance Checklist

**Tanggal dokumen:** 7 Desember 2026  
**Status:** INTERNAL DEVELOPMENT / TEST ONLY  
**Target branch:** `feature/csk-release-package-20261126`  
**Versi kandidat yang menjadi baseline:** PWA 3.2.32

Dokumen ini adalah lembar penerimaan (acceptance) untuk menguji alur ERP secara menyeluruh. Dokumen ini tidak memberi izin untuk merge ke `main`, mengubah Apps Script produksi, menjalankan migrasi database produksi, atau menerbitkan aplikasi ke website publik.

## 1. Tujuan dan aturan pengujian

Tujuan pengujian adalah membuktikan bahwa data dan status tetap konsisten ketika satu transaksi bergerak dari Lead sampai proyek selesai, pembayaran tercatat, stok diperbarui, dan laporan direkonsiliasi.

Aturan wajib:

1. Gunakan hanya spreadsheet dan Apps Script TEST yang terpisah dari produksi.
2. Gunakan data sintetis. Jangan menyalin nama, nomor telepon, email, quotation, invoice, harga supplier, atau transaksi pelanggan produksi.
3. Awali setiap data uji dengan kode unik, misalnya `TST-20261207-A01`, agar mudah ditemukan dan dibersihkan setelah pengujian disetujui.
4. Catat commit SHA, versi PWA, URL Web App TEST, identitas spreadsheet TEST, tanggal, browser, perangkat, dan akun/peran penguji pada lembar hasil terpisah. Jangan memasukkan PIN, token, session ID, atau kredensial ke dokumen.
5. Setiap pengujian berstatus **PASS**, **FAIL**, atau **BLOCKED**. BLOCKED berarti prasyarat belum tersedia; bukan berarti fitur lulus.
6. Simpan bukti seperlunya: tangkapan layar yang tidak memuat rahasia, nomor record TEST, hasil audit skema, hasil PDF, dan catatan kesalahan. Jangan mengunggah data rahasia ke issue publik.
7. Hentikan pengujian bila aplikasi menunjuk ke spreadsheet atau deployment yang bukan TEST.

### Prasyarat minimum

- Paket frontend dan backend berasal dari commit yang sama.
- GitHub Actions untuk commit kandidat lulus seluruh workflow wajib.
- `google_apps_script.js` dan `apps-script/Code.gs` identik.
- Ada backup awal spreadsheet TEST.
- Script ID dan Deployment ID TEST telah diverifikasi oleh Owner.
- URL Web App yang dimasukkan ke frontend adalah URL TEST.
- Audit skema read-only telah ditinjau; migrasi hanya dilakukan pada TEST setelah backup dan persetujuan Owner.
- Data Master Material/Services untuk kasus uji sudah diverifikasi. Template Draft/Template dengan harga kosong atau nol tidak boleh dijadikan harga transaksi.

**Peringatan deployment:** `deploy-backend.ps1` melakukan `clasp push` sebelum meminta konfirmasi `PIN-READY`. Menjawab selain `PIN-READY` mencegah pembaruan deployment, tetapi tidak membatalkan kode yang sudah di-push ke project Apps Script tersebut. Jalankan hanya setelah Script ID lokal dan Deployment ID sudah dipastikan menunjuk ke project TEST. Jangan gunakan konfigurasi `.clasp.json` produksi untuk pengujian.

## 2. Catatan lingkungan uji

Isi sebelum memulai:

| Item | Nilai yang dicatat |
|---|---|
| Tanggal dan waktu pengujian | |
| Penguji / Owner | |
| Commit SHA | |
| Versi PWA | |
| Spreadsheet TEST (nama + ID internal di catatan privat) | |
| Apps Script TEST (nama project) | |
| Deployment TEST (URL /exec disimpan privat) | |
| Browser dan versi | |
| Perangkat / OS | |
| Backup TEST tersedia | PASS / FAIL |
| Audit skema read-only ditinjau | PASS / FAIL |
| Source backend identik | PASS / FAIL |

Jangan memasukkan URL deployment privat, Script ID, Spreadsheet ID, PIN, atau session ID ke laporan yang dibagikan secara publik.

## 3. Gerbang A — Isolasi, skema, dan autentikasi

| ID | Skenario | Langkah | Hasil yang wajib terlihat | Status |
|---|---|---|---|---|
| A-01 | Isolasi spreadsheet | Bandingkan spreadsheet ID yang dibuka dengan catatan target TEST sebelum melakukan perubahan. | Target adalah spreadsheet TEST yang disetujui; bukan database produksi. | |
| A-02 | Isolasi Apps Script | Periksa `apps-script/.clasp.json` lokal dan Deployment ID yang diberikan ke script deploy. | Keduanya milik project/deployment TEST yang sama. File konfigurasi aktual tidak masuk Git. | |
| A-03 | Audit skema read-only | Jalankan `auditCSKSchemaReadOnly()`. | Laporan menunjukkan tab, jumlah baris, header hilang/duplikat, dan tab tambahan; tidak ada data atau skema yang berubah. | |
| A-04 | Setup skema TEST | Setelah backup dan persetujuan, jalankan `setupSheet()` hanya di spreadsheet TEST. Jalankan audit read-only ulang. | Tab/header yang dibutuhkan tersedia; kolom lama dan data TEST tidak hilang. Tidak ada perubahan ke produksi. | |
| A-05 | Login Owner valid | Login dengan email dan PIN Owner TEST. | Login berhasil dan hanya sesi Owner TEST yang terbentuk. | |
| A-06 | Login Team valid | Login dengan email Team terdaftar dan PIN Team TEST. | Login berhasil dengan hak akses Team. | |
| A-07 | PIN salah | Lakukan percobaan dengan PIN TEST yang salah. | Login ditolak; tidak ada sesi yang dibuat. Mekanisme pembatasan percobaan tetap berlaku. | |
| A-08 | Sesi kedaluwarsa | Biarkan sesi melewati batas idle yang ditetapkan, lalu lakukan aksi yang memerlukan autentikasi. | Backend menolak sesi kedaluwarsa dan meminta login kembali. | |
| A-09 | Batas akses Team di UI | Login sebagai Team dan periksa navigasi. | Team hanya melihat Leads, Clients, dan Projects. Modul Owner tidak tampil/terbuka. | |
| A-10 | Batas akses Team di backend | Dengan sesi Team, uji pemanggilan endpoint Owner-only tanpa mengubah data produksi atau memakai kredensial Owner. | Backend menolak akses. Menyembunyikan menu saja tidak cukup sebagai bukti keamanan. | |
| A-11 | Larangan hapus oleh Team | Sebagai Team, uji penghapusan record TEST di Leads, Clients, dan Projects. | Backend menolak penghapusan. Record tetap ada. | |
| A-12 | Penulisan gagal saat skema tidak valid | Pada salinan TEST khusus, hilangkan satu header wajib setelah backup, lalu uji sync. | Seluruh sync terkait ditolak dengan error skema yang jelas; tidak ada penulisan parsial. Pulihkan dari backup atau jalankan setup yang disetujui. | |

**Gerbang A lulus** bila seluruh uji A-01 sampai A-12 PASS atau setiap pengecualian memiliki keputusan tertulis Owner. A-12 harus diuji pada salinan TEST terpisah agar tidak merusak dataset uji utama.

## 4. Gerbang B — CRM dan konversi komersial

| ID | Skenario | Langkah | Hasil yang wajib terlihat | Status |
|---|---|---|---|---|
| B-01 | Buat Lead | Buat Lead sintetis dengan nama, kontak uji, sumber, estimasi nilai, dan catatan. | Record tersimpan dan tetap ada setelah refresh/pull. | |
| B-02 | Follow-up CRM | Isi jadwal follow-up, catatan tindak lanjut, dan kontak terakhir. | Nilai tersimpan dan tampil konsisten setelah data ditarik ulang. | |
| B-03 | Deal Menang | Ubah Lead TEST ke status Deal Menang. | Satu antrean Project dan satu Client yang sesuai dibuat/dihubungkan. Tidak ada duplikasi saat aksi diulang. | |
| B-04 | Deal bukan kas masuk | Setelah B-03, periksa Finance. | Nilai kontrak Lead/Project tidak otomatis menjadi pemasukan Finance. | |
| B-05 | Konversi berulang | Ulangi konversi Lead yang sama. | Tidak membuat Client atau Project duplikat; ID/token sumber tetap konsisten. | |
| B-06 | Quotation mandiri | Buat Quotation untuk Client TEST tanpa membuat Project terlebih dahulu. | Dokumen tersimpan tanpa membutuhkan Project yang tidak relevan. | |
| B-07 | Quotation dari HPP | Buat Quotation dari snapshot HPP Project TEST. | Material, jasa, kuantitas, satuan, metode costing, dan referensi snapshot tetap sesuai sumber. | |
| B-08 | Validasi nilai Quotation | Uji kuantitas/harga tidak valid, diskon melebihi subtotal, pajak di luar rentang, dan DP di luar rentang yang diizinkan. | Backend menolak nilai tidak valid; total tidak dapat dimanipulasi dari browser. | |
| B-09 | Quotation belum disetujui | Coba membuat Invoice atau Sales Order dari Quotation Draft/Belum Disetujui. | Konversi ditolak. | |
| B-10 | Quotation disetujui | Setujui Quotation TEST, lalu buat Sales Order satu kali. | Sales Order terhubung ke Quotation/Project dan menyimpan snapshot komersial/HPP. | |
| B-11 | Cegah Sales Order duplikat | Ulangi pembuatan Sales Order dari Quotation yang sama. | Sistem menolak order kedua atau mengembalikan order yang sama; tidak ada duplikasi. | |
| B-12 | Buat Invoice | Buat Invoice mandiri atau konversikan dari Quotation yang disetujui. | Nomor unik dan snapshot baris sesuai dokumen sumber. | |
| B-13 | Invoice tanpa pembayaran | Simpan Invoice tetapi jangan konfirmasi pembayaran. | Invoice tercatat sebagai piutang/tagihan; Finance tidak menganggap seluruh nilai Invoice sebagai kas masuk. | |
| B-14 | Kunci Invoice setelah pembayaran | Setelah ada pembayaran, uji perubahan nomor, pelanggan, item, total, dan ketentuan finansial. | Perubahan finansial yang dilarang ditolak; catatan operasional yang memang diizinkan tetap dapat diperbarui. | |

## 5. Gerbang C — HPP, Master Material, dan supplier

| ID | Skenario | Langkah | Hasil yang wajib terlihat | Status |
|---|---|---|---|---|
| C-01 | Material template | Pilih SKU berstatus Draft/Template dan harga kosong/nol. | SKU tidak diperlakukan sebagai bahan siap transaksi atau dasar HPP yang valid. | |
| C-02 | Kelengkapan supplier | Lengkapi SKU uji dengan supplier, spesifikasi, satuan beli/pakai, faktor konversi, harga, tanggal/sumber harga, dan waste. | Data dapat ditinjau dan diverifikasi oleh Owner sebelum SKU diaktifkan. | |
| C-03 | Impor harga supplier CSV | Impor file uji yang valid dan berisi SKU uji yang dikenal. | Hanya baris yang lolos validasi yang diproses; hasil impor dapat ditinjau. | |
| C-04 | CSV tidak valid | Uji SKU tidak dikenal/duplikat, nilai harga salah, tanggal harga kedaluwarsa, konversi/waste tidak sesuai, dan formula injection. | Baris bermasalah ditolak dengan alasan; tidak ada nilai harga yang dikarang atau disimpan diam-diam. | |
| C-05 | HPP material | Buat HPP dengan satu atau lebih material yang sudah diverifikasi. | Kuantitas, satuan, harga dasar, waste, konversi, dan subtotal dapat ditelusuri. | |
| C-06 | HPP jasa | Tambahkan jasa dengan harga/biaya dasar yang telah diverifikasi. | Jasa tampil terpisah dan tidak memakai biaya nol sebagai bukti HPP valid. | |
| C-07 | Snapshot HPP | Simpan HPP, buat Quotation/Sales Order, lalu ubah HPP sumber. | Snapshot dokumen lama tidak ikut berubah. | |
| C-08 | Faktor konversi berubah | Ubah satuan dasar stok pada SKU yang telah memiliki snapshot/riwayat. | Sistem meminta peninjauan dan memblokir kalkulasi yang tidak aman. | |

## 6. Gerbang D — Pembayaran, Sales Order, persediaan, dan produksi

Gunakan sedikitnya dua Sales Order uji untuk memeriksa konflik reservasi. Kuantitas, harga, dan stok harus ditentukan dari dataset TEST yang sudah disiapkan; jangan memakai asumsi stok awal.

| ID | Skenario | Langkah | Hasil yang wajib terlihat | Status |
|---|---|---|---|---|
| D-01 | Pembayaran belum terverifikasi | Buat percobaan pembayaran Invoice tanpa konfirmasi valid. | Tidak ada pembayaran final dan tidak ada pemasukan Finance yang dianggap sah. | |
| D-02 | DP terverifikasi | Catat DP melalui Invoice Payment Ledger setelah penerimaan dana uji dikonfirmasi. | Satu baris Invoice_Payments dan satu jurnal Finance yang cocok tercatat. | |
| D-03 | Idempotensi pembayaran | Kirim ulang ID pembayaran uji yang sama. | Tidak menggandakan ledger pembayaran atau jurnal Finance. | |
| D-04 | Retry jurnal | Pada TEST terisolasi, simulasikan kondisi ledger tersimpan tetapi jurnal Finance belum ada, lalu ulangi retry yang didukung. | Jurnal yang hilang dipulihkan sesuai ledger tanpa duplikasi. | |
| D-05 | DP gate produksi | Coba melepas Sales Order yang mewajibkan DP sebelum DP terverifikasi. | Status produksi tetap tertahan; tidak ada reservasi yang dilepas secara tidak sah. | |
| D-06 | Stok awal | Catat saldo awal untuk SKU TEST melalui pergerakan stok yang didukung. | Saldo berasal dari transaksi ledger; tidak diedit langsung pada angka saldo. | |
| D-07 | Kebutuhan material | Bandingkan kebutuhan Sales Order dengan snapshot HPP dan satuan stok. | Kebutuhan sesuai snapshot order; konversi hanya dilakukan bila faktor terverifikasi. | |
| D-08 | Reservasi stok | Lepas satu Sales Order yang memenuhi DP dan stok. | Reservasi tercatat dan mengurangi stok tersedia; stok fisik ditampilkan terpisah dari stok bebas. | |
| D-09 | Konflik reservasi | Jalankan dua order uji yang meminta stok bebas yang sama hingga totalnya melebihi stok tersedia. | Hanya kuantitas yang tersedia dapat direservasi; tidak ada saldo negatif atau double booking. | |
| D-10 | Pengeluaran sebagian | Catat material keluar sebagian dengan referensi Sales Order dan reservasi yang sama. | Pengeluaran mengurangi sisa reservasi dan stok sesuai kuantitas. | |
| D-11 | Pengeluaran berlebih | Coba keluarkan material melebihi sisa reservasi/jumlah yang diizinkan. | Backend menolak transaksi berlebih. | |
| D-12 | Retur sebagian | Catat retur yang merujuk ke Sales Order/reservasi dan transaksi keluar yang benar. | Stok kembali sesuai kuantitas retur; riwayat transaksi tetap dapat ditelusuri. | |
| D-13 | Retur berlebih | Coba retur melebihi jumlah yang telah dikeluarkan dan belum diretur. | Backend menolak transaksi berlebih. | |
| D-14 | Draft PO dari shortage | Buat Draft PO dari kekurangan material yang dihitung sistem. | PO mengelompokkan supplier/material sesuai data; tidak dikirim otomatis. | |
| D-15 | Penerimaan PO sebagian | Terima sebagian kuantitas pada PO dan catat konversi satuan. | Penerimaan terhubung ke PO, material, satuan, faktor konversi, dan sisa jumlah PO. | |
| D-16 | Penerimaan melebihi PO | Coba menerima lebih dari sisa kuantitas yang dipesan. | Backend menolak kelebihan penerimaan. | |
| D-17 | Status PO setelah penerimaan | Coba membatalkan PO yang sudah memiliki penerimaan atau menandai Received sebelum seluruh kuantitas tercatat. | Pembatalan/penutupan yang tidak valid ditolak. | |
| D-18 | Tahap produksi | Jalankan transisi Awaiting DP → Ready Production → In Production → Quality Control → Ready Delivery → Delivered → Closed. | Hanya transisi yang memenuhi prasyarat yang diterima; progres dan audit tetap konsisten. | |
| D-19 | Rework QC | Kembalikan order dari QC ke tahap produksi untuk rework. | Status berpindah sesuai aturan, tanpa membuat Sales Order baru. | |
| D-20 | Penutupan Sales Order | Coba menutup Sales Order saat invoice terkait belum lunas. | Penutupan ditolak. | |
| D-21 | Penutupan selesai | Lunasi seluruh Invoice terkait, selesaikan pengiriman, dan tutup Sales Order. | Status Closed diterima; reservasi tersisa dilepas dan riwayat ledger dipertahankan. | |

## 7. Gerbang E — Rekonsiliasi dan laporan

| ID | Skenario | Langkah | Hasil yang wajib terlihat | Status |
|---|---|---|---|---|
| E-01 | Finance versus payment ledger | Cocokkan seluruh Invoice_Payments dengan jurnal Finance terkait. | Nominal, tanggal, tipe, dan referensi konsisten; tidak ada pembayaran ganda. | |
| E-02 | Deal dan pendapatan | Bandingkan Lead Deal Menang, Invoice, pembayaran, dan Finance. | Nilai deal/Invoice tidak dianggap sebagai kas diterima sebelum pembayaran diverifikasi. | |
| E-03 | Marketing Spend | Catat biaya pemasaran terpisah dan periksa dashboard/analysis. | Pengeluaran pemasaran tidak dikurangkan dua kali dari pergerakan kas Finance. | |
| E-04 | ROAS dan atribusi | Periksa tampilan ROAS sebelum relasi campaign → lead → invoice/payment terverifikasi. | ROAS tampil belum tersedia, bukan angka rasio agregat yang tidak didukung atribusi. | |
| E-05 | Win rate | Uji dataset tanpa status Won/Lost terminal, lalu dataset dengan Won dan Lost. | Tanpa hasil terminal tampil "—"; saat ada hasil terminal, denominator adalah Won + Lost. | |
| E-06 | Profitabilitas proyek | Periksa proyek dengan HPP estimasi dan biaya aktual yang belum lengkap. | Laba/margin tidak diberi label tervalidasi; keterbatasan biaya tercatat/valuasi stok terlihat. | |
| E-07 | Rekomendasi reorder | Bandingkan stok fisik, reservasi, komitmen order aktif, dan Draft/Ordered PO. | Shortage informatif; sistem tidak membuat atau mengirim PO tanpa tindakan Owner. | |

## 8. Gerbang F — PDF, browser, dan perangkat

Uji setidaknya satu dokumen pendek dan satu dokumen multi-halaman, dengan nama pelanggan sintetis yang panjang, banyak baris item, angka besar, diskon, pajak, DP, ketentuan pembayaran, dan footer.

| ID | Perangkat | Langkah | Hasil yang wajib terlihat | Status |
|---|---|---|---|---|
| F-01 | Desktop Chrome/Edge | Buat Quotation dan Invoice PDF; unduh dan buka ulang file. | Tidak ada teks/kolom terpotong, halaman kosong, total salah, atau HPP/margin internal bocor ke dokumen pelanggan. | |
| F-02 | iPhone Safari | Generate PDF, buka pratinjau, pilih Bagikan → Simpan ke File, lalu buka ulang dari Files. | PDF tersimpan dan dapat dibuka; layout dan angka konsisten. | |
| F-03 | Android Chrome | Generate PDF, buka Downloads, lalu buka kembali. | File valid, layout tidak terpotong, angka sama dengan dokumen sumber. | |
| F-04 | Responsif | Coba navigasi, formulir, tabel, modal, dan tombol utama pada layar kecil. | Tidak ada kontrol penting yang tertutup atau tidak bisa digunakan. | |
| F-05 | Sinkronisasi ulang | Simpan data TEST, refresh aplikasi, login ulang, lalu tarik data. | Data persisten dan tidak terduplikasi. | |
| F-06 | Gangguan koneksi | Putuskan jaringan saat tindakan yang memerlukan server, lalu pulihkan dan retry sesuai instruksi aplikasi. | Status gagal terlihat jelas; retry tidak menggandakan transaksi. | |

## 9. Kriteria penerimaan keseluruhan

Kandidat dapat diajukan ke review berikutnya hanya jika:

- Gerbang A sampai F selesai dan hasilnya dicatat.
- Tidak ada FAIL terbuka pada keamanan, integritas transaksi, pembayaran, reservasi, stok, atau data pelanggan.
- Semua BLOCKED memiliki pemilik tindakan dan alasan yang jelas; fitur inti tidak boleh berstatus BLOCKED.
- Bukti PDF pada desktop, iPhone, dan Android tersedia.
- Audit skema akhir bersih atau seluruh perbedaan telah dijelaskan dan disetujui.
- Finance, Invoice Payment Ledger, Inventory Transactions, Sales Order, Purchase Orders, dan Projects dapat direkonsiliasi.
- Regression tests dan workflow CI lulus pada commit yang sama dengan paket yang diuji.
- Owner menandatangani hasil penerimaan.

**PASS pada checklist ini bukan persetujuan produksi.** Sesudah penerimaan TEST, masih diperlukan review perubahan, backup produksi, perencanaan migrasi, persetujuan target produksi, dan rencana rollback yang terpisah.

## 10. Template ringkasan hasil

Salin tabel ini ke laporan pengujian privat:

| Area | Total kasus | PASS | FAIL | BLOCKED | Catatan / bukti |
|---|---:|---:|---:|---:|---|
| A — Isolasi, skema, autentikasi | | | | | |
| B — CRM dan dokumen komersial | | | | | |
| C — HPP dan Master Material | | | | | |
| D — Pembayaran, stok, pengadaan, produksi | | | | | |
| E — Rekonsiliasi dan laporan | | | | | |
| F — PDF dan perangkat | | | | | |

**Keputusan TEST:** BELUM DIMULAI / LULUS BERSYARAT / GAGAL / LULUS TEST  
**Nama Owner yang menyetujui hasil:**  
**Tanggal keputusan:**  
**Commit SHA yang diuji:**  
**Tautan bukti privat:**  

