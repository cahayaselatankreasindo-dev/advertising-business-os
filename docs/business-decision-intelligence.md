# CSK Business Decision Intelligence

## Tujuan
Mengembangkan Advertising Business OS yang sudah ada menjadi sistem keputusan terintegrasi. Bukan membangun aplikasi baru atau mengganti database, melainkan menghubungkan indikator marketing, penjualan, komersial, produksi, pelanggan, dan cash flow untuk menghasilkan rekomendasi yang dapat ditindaklanjuti.

## Prinsip
- Google Sheets tetap sumber data operasional sampai ada alasan kuat untuk migrasi.
- Jangan menganggap metrik sebagai fakta jika sumber, definisi, atau freshness-nya tidak jelas.
- Pisahkan fakta, dugaan/hipotesis, rekomendasi, dan hasil tindakan.
- Keputusan harus memiliki owner, tindakan, tenggat, dan outcome yang bisa diukur.
- Data historis tidak boleh dibersihkan/diubah secara destruktif; sync tetap merge/upsert dan perubahan live memerlukan persetujuan.
- Prioritaskan fitur yang membantu pemilik mengambil keputusan, mobile-friendly, dan murah dioperasikan.

## Seven intelligence layers
1. Market intelligence: lead/proyek berdasarkan kategori layanan, industri, geografi, kebutuhan dan tren permintaan (gunakan data internal dahulu; jangan mengklaim market trend tanpa sumber).
2. Marketing intelligence: channel, campaign, spend, traffic, click-to-WA, lead qualified, quotation, won; atribusi harus mempertimbangkan missing/duplicate attribution.
3. Sales intelligence: response time, follow-up compliance, funnel conversion, stage age, alasan kalah, quotation win-rate, value dan pipeline aging.
4. Commercial intelligence: nilai quotation/kontrak, invoice outstanding, aging, pembayaran aktual, cash collection. Deal/Invoice bukan cash received.
5. Production intelligence: HPP estimate vs actual, material/labor/vendor, perubahan scope, deadline, quality/revision, project risk.
6. Customer intelligence: repeat rate, frequency, total spend, service mix, review, customer profitability (only if cost data is trustworthy).
7. Decision intelligence: prioritized action queue with evidence, confidence, expected impact, urgency, owner, due date, and outcome tracking.

## Priority sequence
### Stage A — Data integrity and trust
- Inventory all modules, endpoint and schema; reconcile repo frontend/backend copies.
- Review authentication, authorization, session, rate limiting, secrets, exposure, and API error handling.
- Verify sync merge/upsert, idempotency, deduplication, and data backup/restore.
- Define metric dictionary, source, timestamp, grain and data quality warnings.
- Avoid accessing or modifying live data without explicit approval.

### Stage B — Operational visibility
- Dashboard should show actionable due/overdue follow-ups, stalled leads, active projects, payment overdue and project risk.
- Establish a concise daily owner view and a weekly review.
- Every alert should link to the underlying record; no disconnected metric-only alerts.

### Stage C — Sales funnel intelligence
- Standardize lead source and service/category.
- Measure lead-to-contact, contact-to-qualified, qualified-to-quotation, quotation-to-won, loss reasons, time-to-first-response and time in stage.
- Avoid fabricated attribution or qualification; missing values should remain visible.

### Stage D — Marketing effectiveness
- Reconcile campaign spend and web traffic with leads and quotations where identifiable.
- Show CPL only when lead count is defined and deduplicated.
- Show CPQL, cost per quotation, cost per won deal and contribution/ROAS only after attribution and margin quality are adequate.
- Use click-to-WhatsApp as an intent signal, not a verified lead or sale.

### Stage E — Production and profitability
- Compare quotation HPP against actual project costs, using consistent material, labor, external vendor, installation, delivery and rework definitions.
- Flag undercosted scopes, cost overrun, overdue milestones, missing purchasing/cost records and revisions.
- Do not imply profit accuracy when cost completeness is poor.

### Stage F — Decision queue
Each recommendation must include:
- Priority and reason
- Evidence and relevant records/metrics
- Fact vs hypothesis
- Confidence and data freshness
- Recommended action and owner
- Deadline or review date
- Outcome/status

Initial rule-based recommendations are preferred to opaque AI conclusions. AI can summarize and explain, but calculations must be traceable to source data.

### Stage G — Review and improvement loop
- Weekly: campaign, lead quality, follow-up, quotation, cash, production risks and actions.
- Monthly: channel/service/customer profitability, repeat business, pricing and capacity.
- Track recommendation outcomes to improve decision rules over time.

## Minimum viable decision dashboard
1. Cash received and outstanding invoice (distinct metrics).
2. Pipeline value by stage with aging.
3. Follow-ups overdue and due today.
4. Quotation issued/accepted/lost and conversion rate (defined period/cohort).
5. Active projects at risk, overdue or blocked.
6. HPP estimate vs actual on projects with complete cost data.
7. Campaign spend, identifiable leads and qualified opportunities (with caveats).
8. Top 3 recommended owner actions.

## Readiness criteria
A feature is not considered complete until source fields are mapped, calculations documented, missing data visible, access controlled, mobile use checked, and tests cover non-destructive sync and idempotency. For live data or deployments, obtain approval first.
