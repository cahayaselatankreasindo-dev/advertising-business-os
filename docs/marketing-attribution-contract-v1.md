# CSK Marketing Attribution Contract v1

**Status:** Design proposal / Draft for Owner review  
**Version:** 1.0-draft  
**Date:** 8 December 2026  
**Source baseline:** `main` at `87a7aef386c8cc83b1eb70e9bdb2e380a1b59af7`  
**Scope:** Campaign → CRM Lead → Commercial Quotation → Invoice → Invoice Payment → Finance  
**Implementation status:** Documentation only. No backend, sheet schema, frontend, connector, credential, live data, or deployment changes are included in this proposal.

---

## 1. Executive decision

CSK already has stable internal IDs for important parts of the sales and cash chain:

- `Commercial_Quotations.leadId`
- `Invoices.leadId`
- `Invoices.sourceQuotationId` / `quotationId`
- `Invoice_Payments.invoiceId`
- `Invoice_Payments.financeId`

The missing relationship is the acquisition source: current Marketing Spend rows use a platform and campaign name, while Leads retain a broad source label. There is no verified canonical campaign ID or UTM-to-Lead contract joining those records.

**Proposed design:** create a canonical campaign registry and an auditable Lead-attribution record. Preserve the existing Lead → Quotation → Invoice → Payment foreign-key chain. Attribute campaign cash only from confirmed Lead links and verified payment-ledger rows. Do not infer links from client names, quotation values, Lead Won status, or free-text campaign names.

The v1 model is **first eligible non-direct touch**. It assigns one primary acquisition source to each Lead; it does not split revenue across several campaigns. Proposed starting windows are 90 days from the first eligible non-direct touch to Lead creation, and 180 days from Lead creation to payment collection. These are design parameters, not measured CSK sales-cycle facts. Owner approval and later calibration are required before implementation or KPI activation.

This contract does **not** authorize a ROAS display or a data migration. It defines what would have to be implemented and tested first.

## 2. Verified source findings

All findings below are source-code observations from the stated `main` commit. They do not prove that the live Apps Script deployment, active spreadsheet headers, historical data, or external ad accounts contain the same values.

| Record | Current source fields / behavior | Attribution implication |
|---|---|---|
| `Marketing_Spend` | `id, date, platform, campaign, budget, spent, leadsGenerated, notes` | No canonical `campaignId`, external platform campaign ID, ad-account ID, spend source key, or explicit period grain. Campaign name is display text, not a safe join key. |
| `Leads` | `id, date, name, phone, source, value, status, notes`, plus B2B and follow-up fields | `source` is a small human-entered dropdown value. There are no UTM fields, campaign ID, or exact acquisition timestamp in the current mapping. |
| `Commercial_Quotations` | Includes `id, projectId, leadId, docNo, status, convertedInvoiceId, createdAt, updatedAt` | A quotation can be linked to a Lead by stable ID. |
| `Invoices` | Includes `id, projectId, leadId, quotationId, sourceQuotationId, docNo, status` | Invoice can retain the Lead ID and exact source quotation ID. |
| `Invoice_Payments` | Includes `id, invoiceId, paymentDate, paymentType, amount, method, reference, financeId, createdAt, createdBy` | Payment ledger has the exact invoice link and an idempotency ID. |
| `Finance` | Includes `id, date, type, category, amount, description` | Confirmed invoice payments generate linked Finance income. Finance income is not a second independent payment for ROAS. |

### 2.1 Source behaviors that matter

1. The Lead form writes `source` using the current values `WhatsApp`, `Instagram Ads`, `TikTok`, `Referensi`, and `Lainnya`. It does not capture UTM parameters or a canonical campaign ID.
2. The Marketing form creates a record with a local `Date.now()`-based ID, date, platform, free-text campaign name, budget, spend, and platform-reported leads. It does not establish daily spend grain or an external source-record key.
3. The commercial document editor has a Lead selector. Selecting a Lead writes its exact `leadId` into the document.
4. The current `defaultDoc(k, pid)` helper can prefill `leadId` by comparing a project's client name with a Lead name. That is a convenience heuristic, not attribution evidence. A name match must not qualify for campaign cash attribution until an Owner confirms the exact Lead relationship.
5. Converting an approved quotation to an invoice copies the quotation data, sets `quotationId` and `sourceQuotationId`, and preserves `leadId`. Backend source guards prevent duplicate invoices from the same quotation.
6. `recordInvoicePayment_` validates payment ID, invoice, date, method, amount, balance, and payment type. It uses the payment ID for idempotency, writes one `Invoice_Payments` row and one linked Finance income row with ID `FIN-PAY-<paymentId>`. A retry with the same ID is checked against the original payment values.

### 2.2 Confirmed gaps

- No deterministic `Marketing_Spend → Lead` link.
- No UTM/campaign-ID capture in the current Business OS Lead form.
- No stable internal campaign registry or external platform campaign identifier in the current spend schema.
- Current spend rows do not state whether `spent` is a daily value or a total for a multi-day period.
- A Lead-to-document ID can be prefilled by client-name matching; this link is not inherently verified.
- No refund / reversal ledger contract was found in the inspected payment schema.
- GA4 is recorded as connected in the 8 December project context, while Meta Ads and Search Console were not verified as connected in the same context. This design does not assume that campaign APIs are available.

## 3. Canonical relationship contract

The required chain is:

```text
Marketing_Campaigns
        │ campaignId
        ├──────── Marketing_Spend (one record per campaign and spend period)
        │
        └──────── Lead_Attributions (one primary attribution version per Lead)
                                │ leadId
                                ▼
                              Leads
                                │ exact leadId
                                ▼
                     Commercial_Quotations
                                │ sourceQuotationId / quotationId
                                ▼
                             Invoices
                                │ invoiceId
                                ▼
                         Invoice_Payments
                                │ financeId
                                ▼
                         Finance (derived income journal)
```

**Join rules:**

- Campaign joins to attribution and spend by canonical `campaignId`, never by campaign name.
- Attribution joins to Lead by exact `leadId`.
- Quotation joins to Lead by exact `leadId` plus a confirmed link method.
- Invoice joins to Quotation by exact `sourceQuotationId` (or the existing `quotationId` fallback where the source record is known) and retains the same `leadId`.
- Payment joins to Invoice by exact `invoiceId`.
- Finance is linked to a payment by exact `financeId`; it is a reconciliation target, not an extra amount to add to the payment ledger.

A blank, conflicting, or unverified foreign key means **unattributed**. Do not repair it by matching names, phone numbers, amounts, dates, or campaign labels.

## 4. Proposed additive data model

The field names below are a proposal only. They are not present in the current production contract and must not be added to Apps Script or Google Sheets until separately approved.

### 4.1 `Marketing_Campaigns` — canonical campaign registry

| Field | Purpose |
|---|---|
| `campaignId` | Immutable internal primary key, generated once (for example, `CMP-<opaque-id>`). |
| `platform` | Controlled source: `meta_ads`, `google_ads`, `tiktok_ads`, `organic_social`, `website`, `outbound`, `referral`, `other`. |
| `adAccountId` | External ad account identifier, nullable until verified. |
| `platformCampaignId` | Native platform campaign ID, nullable for manually managed or non-paid sources. |
| `campaignName` | Display name snapshot; never used alone as a relational key. |
| `utmSource`, `utmMedium`, `utmCampaign`, `utmId` | Exact, normalized UTM mapping. `utmId` should carry the internal `campaignId` when CSK controls the URL. |
| `objective` | Controlled business objective, not a performance result. |
| `startDate`, `endDate` | Campaign operating dates when known. |
| `status` | `draft`, `active`, `paused`, `ended`, or `archived`. |
| `createdAt`, `updatedAt` | Audit timestamps. |

**Identity rules**

- `campaignId` is immutable and unique.
- Where a native platform ID exists, `(platform, adAccountId, platformCampaignId)` must be unique.
- UTM matching first uses exact `utmId` / internal `campaignId`. A secondary exact tuple match on normalized `utmSource + utmMedium + utmCampaign` is permitted only when it maps to exactly one registry row.
- A display-name match, substring match, fuzzy match, or match across two ad accounts is not allowed.
- A campaign without a verified external platform ID may still have an internal ID for manual tracking, but it must be labeled as manually registered.

### 4.2 `Marketing_Spend` — spend facts

Keep current fields for backward compatibility and add the following proposed fields:

| Field | Purpose |
|---|---|
| `campaignId` | Canonical `Marketing_Campaigns.campaignId`. |
| `adAccountId`, `platformCampaignId` | Source identity snapshot for reconciliation. |
| `periodStart`, `periodEnd` | Explicit spend coverage. |
| `spendGrain` | `daily` or `period_total`. |
| `spendSource` | `platform_reported`, `manual_owner_entry`, or `imported_file`. |
| `sourceRecordKey` | Stable idempotency key for the source fact. |
| `ingestionBatchId` | Import/audit batch reference where applicable. |
| `currency` | Currency code; v1 reporting requires IDR on both spend and payment sides. |

**Spend grain rule:** the first ROAS-capable release requires daily spend facts or an equally precise, non-overlapping source grain. A legacy row with only one `date` and no defined grain is not assumed to be daily. A multi-day campaign total must not be divided evenly across days or used in a daily/cohort ROAS calculation.

**Idempotency rule:** an imported spend fact is unique by its stable `sourceRecordKey` (derived from platform/account/campaign/date/metric/source row). Re-importing the same key and same values is a no-op. The same key with changed values is a conflict requiring reconciliation, not a second spend row.

### 4.3 `Leads` — required timestamp addition

Add an immutable `createdAt` ISO timestamp to new Lead records. Keep the existing `date` field unchanged for backward compatibility. The timestamp anchors the proposed 90-day touch-to-Lead window and must be captured as an ISO timestamp, with calendar-date reporting normalized to Asia/Jakarta. The current Lead form uses a date-only UTC ISO slice; do not derive precise creation time from that date-only field or from the numeric portion of the Lead ID. Legacy Leads that only have a date are date-precision records and must not be represented as exact timestamp evidence.

### 4.4 `Lead_Attributions` — primary acquisition evidence

One current attribution version is allowed per Lead. Corrections create a new version and preserve the previous record for audit.

| Field | Purpose |
|---|---|
| `attributionId` | Immutable attribution-record ID. |
| `leadId` | Exact `Leads.id`; required and unique within an active version. |
| `campaignId` | Nullable FK to `Marketing_Campaigns`; required for paid campaign attribution. |
| `sourceType` | `paid`, `organic`, `referral`, `outbound`, `direct`, `other`, or `unknown`. |
| `source`, `medium` | Normalized source/medium values. |
| `utmSource`, `utmMedium`, `utmCampaign`, `utmId` | Allowlisted, sanitized UTM evidence. |
| `firstTouchAt` | Timestamp of the first eligible non-direct touch. |
| `capturedAt` | Timestamp at which the attribution evidence was recorded. |
| `captureMethod` | `website_form`, `owner_manual`, or `verified_import`. |
| `evidenceStatus` | `verified`, `manual_confirmed`, `unmapped`, or `unknown`. |
| `modelVersion` | Fixed model/version used to assign the source. |
| `landingPath`, `referrerHost` | Optional path/host only; never store a full URL with query string. |
| `version`, `supersedesAttributionId` | Immutable correction history. |
| `createdAt`, `createdBy` | Audit provenance. |

Rules:

- A paid attribution requires a verified `campaignId` and evidence status `verified` or `manual_confirmed`.
- Organic, referral, outbound, and direct Leads may be recorded without a paid campaign. Their source type must be explicit; missing data is `unknown`, not automatically `direct`.
- `Leads.source` remains as a legacy display field during transition. Do not overwrite it with a guessed UTM value or treat its current free-text/dropdown value as a canonical campaign join.
- Attribution versions are append-only. A correction must identify who confirmed it, why, and which version it supersedes. Issued invoices retain their attribution snapshot as described below.

### 4.5 Commercial Lead-link confirmation

The existing `leadId` fields remain the join keys. The following confirmation metadata is proposed for `Commercial_Quotations` and `Invoices`:

- `leadLinkMethod`: `owner_selected`, `inherited_from_quotation`, `legacy_owner_confirmed`, `unverified_suggestion`, or `unlinked`.
- `leadLinkConfirmedAt`
- `leadLinkConfirmedBy`
- `leadAttributionId`: immutable attribution snapshot ID copied from the Lead when the commercial document is created/confirmed.

Requirements:

- A new quotation must be linked through the exact Lead selector or explicitly saved as unlinked.
- An invoice converted from a quotation inherits the exact `leadId`, `sourceQuotationId`, and `leadAttributionId`.
- A direct invoice may be attributed only after an Owner explicitly selects and confirms the Lead.
- The current project-client-name matching helper must be treated as a suggestion only. It must not silently produce an attribution-eligible Lead link.
- Historical links produced by the name-matching helper remain `unverified_suggestion` until an Owner confirms them.
- After the invoice has payments, existing backend protections already make `leadId`, `sourceQuotationId`, and other key commercial fields immutable. The attribution snapshot must receive the same protection.

### 4.6 Invoice Payments and Finance

No new payment table is proposed. Preserve the current `Invoice_Payments` ledger and its rules:

- `Invoice_Payments.id` is the idempotency key.
- Each payment is tied to one exact `invoiceId`. The current handler validates and records an Owner-entered payment; it does not independently verify bank settlement or query a payment gateway.
- The backend creates one linked Finance income row with `financeId = FIN-PAY-<paymentId>`.
- A same-ID retry with identical values is idempotent; conflicting values are rejected.
- Generic sync, insert, or delete must not bypass the payment-ledger controls.

For attribution, use `Invoice_Payments.amount` once. Use Finance only to verify the linked journal via `financeId`. Never add both the payment and its Finance journal to attributed cash.

## 5. Attribution policy proposed for v1

### 5.1 Primary touch model

**Proposed model: first eligible non-direct touch.**

The current Lead form records a date-only `date` value using an ISO UTC date slice. A reliable 90-day window therefore requires an additive `Leads.createdAt` ISO timestamp, captured at Lead creation and normalized to Asia/Jakarta for reporting. Preserve the existing `date` field for backward compatibility; do not derive a precise timestamp from the existing date-only field or from the numeric portion of the Lead ID.



- Select the earliest eligible non-direct touch recorded within the proposed 90-day window before Lead creation.
- A later direct visit does not overwrite the first non-direct source.
- The chosen touch maps to exactly one `campaignId` or one non-paid `sourceType`.
- Do not split fractional credit among several campaigns in v1.
- Do not add an assisted conversion or multi-touch ROAS metric in v1.
- If there is no qualifying touch, use a verified manual source category if the Owner has evidence; otherwise classify as `unknown`.

The 90-day lookback is a **proposed configurable default**, not a verified CSK sales-cycle benchmark. It must be approved and later calibrated against real lead-to-quote timing before the KPI is enabled.

### 5.2 Capture behavior

- Website/form integration may capture only allowlisted UTM parameters and the first eligible non-direct touch using first-party storage.
- The captured evidence is attached to the Lead at creation and then frozen in `Lead_Attributions`.
- A manual CRM Lead may receive a source/campaign only when the Owner chooses it explicitly and records a short evidence note or source reference.
- Outbound, referral, WhatsApp-direct, organic, and unknown must remain distinct categories. Do not convert every non-paid source into `direct`.
- An unmapped `utm_id` or ambiguous UTM tuple is `unmapped` / `unknown`; it must not fall back to a campaign-name guess.

### 5.3 Lead-to-cash window

**Proposed model: 180 days from Lead creation to payment date.**

- Count a payment only if its exact invoice link resolves to an eligible Lead and a frozen `leadAttributionId`.
- Include each unique payment-ledger record once, including valid DP and installment payments.
- Count only the amount actually recorded in `Invoice_Payments`, on its `paymentDate`.
- Exclude payments after the configured cash window from the v1 acquisition-cohort cash-ROAS numerator; keep them visible in ordinary Finance/cash reporting.
- The 180-day window is also a proposed parameter requiring Owner approval and calibration. No existing source data establishes that it is the right CSK conversion horizon.

### 5.4 Special cases

| Case | Contract behavior |
|---|---|
| Organic search | Record `sourceType=organic`; no paid campaign spend is assigned. |
| Referral | Record `sourceType=referral` and a non-sensitive source note if known. |
| Outbound / buyer hunting | Record `sourceType=outbound`; optionally attach an internal outreach campaign ID if the initiative is registered. |
| Direct WhatsApp | Record `sourceType=direct` only when the source is explicitly selected/verified. |
| Unknown or missing source | Record `unknown`; do not infer from phone number, brand name, or timing. |
| UTM campaign not mapped | Exclude from paid campaign attribution and surface an unmapped-source diagnostic. |
| Multiple possible campaigns | Mark ambiguous; require Owner review. Never divide credit by guess. |
| Lead without a quotation | It remains a Lead; no cash attribution is possible. |
| Quotation without a verified Lead | Keep commercial document operationally valid but exclude it from campaign attribution. |
| Direct invoice with no Lead | Cash remains valid Finance data but is unattributed to a marketing campaign. |
| One Lead with multiple quotations/invoices | Each payment is counted once; every invoice must carry the same confirmed Lead attribution snapshot or be excluded as ambiguous. |
| Payment retry | Same payment ID and same values count once; conflicting retry is rejected by the existing payment handler. |
| Refund, reversal, credit note | No current refund ledger was verified. Until a reversal contract exists, label the metric **recorded gross-cash ROAS before refunds/reversals** and do not describe it as net revenue or profit. |

## 6. Metric definitions and double-counting rules

### 6.1 Platform-reported lead count

Use the campaign platform's own `leadsGenerated` metric only as a platform-reported delivery metric. It is not a CRM Lead count, qualified Lead count, or attributed sale. Do not add it to the CRM Leads table.

### 6.2 Owner-recorded attributed cash receipts

For a campaign and acquisition cohort:

`Owner-recorded attributed cash = SUM(Invoice_Payments.amount)`

Include only unique payment rows whose invoice:
1. has an exact, confirmed Lead link;
2. carries a valid `leadAttributionId` for the campaign;
3. is inside the approved Lead-to-cash window; and
4. is not ambiguous, orphaned, or conflicted.

Do not substitute `Leads.value`, `Projects.value`, quotation total, invoice total, Won status, or Finance aggregate income for payment-ledger amounts.

### 6.3 Campaign spend

Use only eligible, non-duplicated `Marketing_Spend.spent` facts linked to the canonical `campaignId` and selected cohort period. The facts must have a verified daily/period grain and IDR currency.

Legacy campaign rows with undefined period grain, no campaign ID, or no source provenance may remain visible as historical spend but are excluded from a validated cohort ROAS calculation until explicitly reconciled.

### 6.4 Proposed recorded gross-cash ROAS

`Recorded gross-cash ROAS = Attributed recorded gross cash receipts / eligible campaign media spend`

This is **recorded gross-cash ROAS**, not independently bank-verified revenue, profit, margin, contribution, or net revenue. It includes the gross amount recorded in Owner-confirmed payment entries; tax/refund treatment must be separately resolved before any net metric is considered.

Do not display ROAS when:
- eligible campaign spend is zero, missing, duplicated, or has unknown period grain;
- a payment, invoice, Lead, attribution, or campaign join is missing or ambiguous;
- the selected cohort has not completed its approved cash window;
- an imported spend record or payment has a deduplication conflict; or
- the currency or source period is not comparable.

Show coverage and exception counts beside any future metric. If the required records do not reconcile, show **Belum tersedia / attribution incomplete**, not zero or an invented estimate.

### 6.5 Finance expense overlap

- `Marketing_Spend` is the media-performance spend source for the ROAS denominator.
- Finance expense rows remain Owner-recorded cash-outflow records.
- Do not add Finance advertising-category expenses to `Marketing_Spend.spent` for ROAS or profit calculations.
- An expense may represent settlement of media spend, an agency fee, a production cost, or another service. The current Finance fields do not prove which. A future reconciliation link may map a Finance expense ID to a spend fact, but it must mark the relationship and never create a second spend amount.
- Agency/management fees, production costs, and overhead are not part of the v1 media-ROAS denominator. They belong in separate cost/contribution analysis after verified allocation.

## 7. Privacy, security, and access controls

1. Capture only `utm_source`, `utm_medium`, `utm_campaign`, and `utm_id` (plus a campaign mapping key where available). Enforce length limits and normalize values.
2. Do not place names, phone numbers, email addresses, invoice numbers, or other personal data in UTM values.
3. Do not store full landing/referrer URLs or raw query strings. Retain only the path and referrer host needed for source diagnosis.
4. Do not introduce raw `gclid`, `fbclid`, IP address, device fingerprint, or other click/user identifiers in v1. Any later use needs a separate privacy and consent review.
5. Apply the current server-side role boundary: campaign registry, campaign spend, attribution evidence, invoices, payment ledger, and Finance remain Owner-controlled. Team access must not be broadened by adding attribution fields to generic sync.
6. Use authenticated server-side validation for inserts/updates; do not trust a client-supplied `campaignId` without checking that it exists and is allowed.
7. Define retention, access, correction, and deletion/anonymization handling before website capture is activated. No retention period is asserted in this design.
8. Keep payment references and notes as finance evidence; do not copy payment PII or sensitive banking information into campaign/UTM metadata.

## 8. Non-destructive migration and rollout plan

No phase below is authorized by this design document.

### Phase 0 — inventory and mapping (read-only)

- Export or inspect source records in the approved test environment without writing.
- Inventory campaign spend row IDs, platform, campaign text, dates, and source notes.
- Inventory Leads and existing Lead IDs; classify source labels without changing them.
- Inventory quote/invoice relations by exact Lead ID and SourceQuotationID.
- Verify payment ledger rows against invoice IDs and Finance IDs.
- Report missing, duplicate, ambiguous, and name-matched links separately.

### Phase 1 — additive schema proposal in LAB/TEST

Only after Owner approval:
- Add new campaign and attribution fields/tables additively.
- Preserve all current IDs, headers, historical rows, and existing values.
- Use a feature flag or Owner-only shadow mode; no attribution KPI is exposed yet.
- Keep new records separate from legacy rows until a validation report passes.

### Phase 2 — explicit mapping and dry-run

- Build an idempotent dry-run that emits proposed mappings without applying them.
- Map legacy campaign rows only through an Owner-confirmed exact campaign registry entry.
- Leave uncertain campaign names as `unmapped`.
- Leave old Lead source text untouched; create attribution only when evidence is available.
- Mark name-matched commercial Lead links as `unverified_suggestion` until the Owner checks the exact Lead.
- Never backfill campaign IDs by name similarity, phone number, invoice value, or date coincidence.
- Never rewrite Invoice_Payments or Finance journals. Payment IDs and finance IDs are immutable reconciliation anchors.

### Phase 3 — shadow verification

- Compute attribution in a non-production environment.
- Produce counts for verified, manual-confirmed, unknown, unmapped, ambiguous, orphaned, duplicate, and out-of-window records.
- Compare each attributed payment against exactly one ledger row and its Finance link.
- Check daily spend uniqueness and campaign-period completeness.
- Obtain Owner sign-off on model, windows, mapped records, privacy rules, and coverage before any user-facing ROAS output.

### Phase 4 — controlled activation

Only after a separate explicit approval:
- Enable Owner-only attribution capture and reporting in a test environment first.
- Deploy schema/code using the approved isolated LAB/TEST process.
- Do not target Production or live spreadsheets as part of this task.
- Release a future ROAS tile only when all acceptance gates in Section 10 pass.

### Rollback

- Disable the feature flag and hide attribution metrics.
- Leave additive attribution tables as inert audit records; do not delete or rewrite legacy financial records.
- Restore prior application code without reverting legitimate invoice/payment records.
- Re-run payment-ledger integrity checks after any rollback involving commercial code.

## 9. Required regression and acceptance tests

These are required test cases for a future implementation; they are not claimed as executed by this design-only task.

| Test | Expected result |
|---|---|
| Campaign internal ID uniqueness | Duplicate `campaignId` is rejected. |
| Native campaign key uniqueness | Same platform/account/platformCampaignId cannot create a second campaign. |
| Exact UTM mapping | Exact `utm_id` resolves to one campaign. |
| Ambiguous UTM tuple | Multiple matching campaigns produce `unmapped/ambiguous`, never a fuzzy selection. |
| Campaign name collision | Two campaigns with the same name remain distinct by canonical ID. |
| UTM sanitization | Overlong or disallowed values are rejected; PII-like fields and raw query strings are not persisted. |
| First non-direct touch | Earliest eligible non-direct touch within 90 days is selected. |
| Lookback boundary | Touch just inside the 90-day boundary qualifies; touch outside does not. |
| Direct visit after paid touch | Direct does not overwrite first non-direct attribution. |
| No eligible touch | Lead is classified as verified manual non-paid source or `unknown`; not assigned to a paid campaign. |
| Manual source | Owner-selected referral/outbound/organic source is retained with method and evidence status. |
| One attribution per Lead version | Replaying the same lead attribution is idempotent; correction creates a new version and preserves the old one. |
| Explicit commercial Lead link | Owner-selected Lead ID is preserved into quotation. |
| Name-match suggestion | Unconfirmed client-name suggestion is ineligible for campaign reporting. |
| Quotation-to-Invoice | Invoice inherits exact Lead ID, SourceQuotationID, and attribution snapshot. |
| Direct Invoice without Lead | Invoice and payments remain valid financial records but are unattributed. |
| Duplicate quotation conversion | Existing backend guard continues to reject a second invoice from the same source quotation. |
| Payment idempotency | Same payment ID and values produce one payment and one Finance journal. |
| Payment ID conflict | Same payment ID with changed invoice/date/type/amount/method/reference is rejected. |
| Partial payment cohort | DP and installment amounts are each counted once on paymentDate. |
| Invoice total vs cash | Invoice total, Won Lead value, and project value are never counted as cash. |
| Cash window | Payment inside the approved window counts; payment outside is excluded from the acquisition cohort but remains in Finance reporting. |
| Spend period grain | Daily facts are eligible; period-total rows are excluded unless their grain exactly matches the cohort. |
| Spend source dedupe | Same sourceRecordKey is a no-op; a conflicting re-import is held for reconciliation. |
| Finance overlap | A Finance advertising expense is not added to Marketing_Spend denominator or attributed cash. |
| Orphan links | Payment without invoice, invoice without confirmed Lead, or Lead attribution without campaign mapping is excluded and reported. |
| Currency mismatch | Non-IDR or unknown currency cannot enter an IDR ROAS calculation. |
| Refund absence | Output is explicitly recorded gross cash before refunds; it is not labeled net revenue or profit. |
| Role enforcement | Team cannot read or modify Owner-only campaign spend, attribution registry, invoice, payment, or Finance data. |
| No mutation in preview | Shadow computation does not write, update, or delete any source record. |
| Non-production boundary | LAB/TEST tests cannot target Production spreadsheet or Apps Script IDs. |

## 10. ROAS release gate

A future **Recorded gross-cash ROAS** display may be enabled only when every condition below is satisfied:

- Campaign identity is canonical and the UTM/native-platform mapping resolves exactly.
- Every denominator spend fact has a verified campaign ID, currency, source provenance, and non-overlapping spend period.
- Every numerator payment resolves through one immutable payment ID → invoice ID → confirmed Lead ID → frozen attribution ID → campaign ID chain.
- Invoice/quotation lead links are explicitly confirmed; name-match suggestions and unknown links are excluded.
- Payment IDs and linked Finance IDs reconcile one-to-one, with no orphan or duplicate conflicts.
- The attribution and cash windows are approved, fixed for the report, and fully elapsed for the cohort.
- Refund/reversal limitations are disclosed; until a reversal ledger exists the label says recorded gross cash before refunds and notes that the source is the Owner-confirmed payment ledger.
- The report surfaces coverage, unmatched, and excluded counts; incomplete data blocks aggregate ROAS instead of silently dropping records.
- Owner has reviewed the privacy controls, data migration report, and test evidence.
- The implementation has passed the complete regression suite in the approved non-production environment.

Even after this gate, ROAS is not profit, margin, or contribution. Profitability requires project-level direct cost, overhead, and non-media marketing cost allocation, which is a separate contract.

## 11. Open decisions requiring Owner approval

1. Confirm the proposed first-non-direct model and whether the starting 90-day touch-to-Lead window is appropriate.
2. Confirm the proposed 180-day Lead-to-cash window or provide CSK's measured sales-cycle evidence.
3. Confirm whether website form/WhatsApp acquisition capture should be integrated from the separate public website repository, the Business OS form, or both. These are separate codebases and must be reviewed independently.
4. Confirm which campaign platforms/accounts will be registered first; no current Meta Ads API connection is assumed.
5. Confirm treatment of agency fees, VAT/tax-inclusive payment amounts, refunds, and credit notes before any metric beyond recorded gross-cash ROAS.
6. Approve privacy wording, capture consent behavior, retention period, and who may see attribution details.

## 12. Source references

Reviewed at source baseline commit `87a7aef386c8cc83b1eb70e9bdb2e380a1b59af7`:

- `apps-script/Code.gs`: `FIELD_MAP.Leads`, `FIELD_MAP.Marketing_Spend`, `FIELD_MAP.Commercial_Quotations`, `FIELD_MAP.Invoices`, `FIELD_MAP.Invoice_Payments`, `rowToRecord`, `recordToRow`, `recordInvoicePayment_`, `mergeInvoicesSafely_`, `assertUniqueInvoiceQuotationSources_`, `assertPaidInvoiceChangesAllowed_`, and `doPost` action `record_invoice_payment`.
- `index.html`: `submitLead(e)`, `submitMarketing(e)`, current Lead source selector, and the Lead creation flow.
- `commercial-documents.js`: `defaultDoc(k, pid)`, `selectCommercialLead(id)`, `saveCommercialDocument()`, `createInvoiceFromQuotation(id)`, and `saveInvoicePayment()`.
- `docs/business-map-data-contract-2026-12-07.md`: existing KPI caveats and Finance/Marketing Spend double-counting warning.

The source references above are code contracts only. Invoice payment entries are Owner-recorded confirmations, not bank-feed verification. Active deployment parity, live spreadsheet headers, historical attribution completeness, platform-account IDs, and actual campaign/payment data remain unverified.

---

**Implementation boundary:** This proposal does not authorize adding columns, creating Sheets tabs, writing historical attribution, changing role access, connecting external ad accounts, changing GA4/website tracking, deploying Apps Script, or enabling ROAS in the live application. Those require a separate reviewed implementation task and explicit approval.
