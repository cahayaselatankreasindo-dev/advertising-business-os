# Business OS CSK — Roadmap & Completion Criteria

Updated: 2026-11-29

## Objective
Make the existing CSK Business OS dependable for daily operations and decision-making. Improve the current system; do not rebuild it or introduce duplicate data stores/modules without a demonstrated need.

## Guardrails
- Preserve existing Google Sheets data and merge/upsert behavior. Never use destructive full-table overwrite sync.
- Do not write to live business data, alter live Apps Script deployment, or change permissions without explicit owner approval.
- Treat repository code and deployed Apps Script as separate versions; verify before deploying.
- Avoid exposing credentials, tokens, PINs, client data, or financial records.
- Prefer free/minimal-cost solutions and mobile usability.
- No feature expansion until reliability and data integrity are established.

## Work sequence

### Phase 0 — Baseline & safety (active)
- [ ] Map modules, data schema, frontend/backend routes, tests, deployment flow.
- [ ] Compare current repo backend with Apps Script deployment (requires owner access or deployment evidence).
- [ ] Review authentication, role enforcement, session handling, secrets, and logs.
- [ ] Review sync behavior, duplicate handling, conflict handling, backups and recovery.
- [ ] Establish smoke tests and a safe test dataset.

### Phase 1 — Operational reliability
- [ ] Verify Leads/CRM create, edit, follow-up, conversion, and search.
- [ ] Verify quotations/invoices, payment ledger, project conversion and integrity.
- [ ] Verify Finance journal and project/client linkage.
- [ ] Verify production status, PIC, deadlines and SOP checklist.
- [ ] Verify HPP/pricing and purchase/order modules if present.
- [ ] Verify mobile flows and offline/PWA behavior.
- [ ] Document defects and fix high-risk issues first.

### Phase 2 — Marketing Intelligence
- [ ] Establish reliable Meta Ads data ingestion (daily spend, campaign, ad, impressions, clicks, leads, results; define metric meanings).
- [ ] Establish GA4 data ingestion (traffic, landing pages, source/medium, key events, WhatsApp clicks).
- [ ] Reconcile attribution with CRM lead records where possible; clearly label estimates and unknowns.
- [ ] Calculate CPL and funnel conversion with consistent denominators and periods.
- [ ] Provide diagnostics and prioritized actions, not merely charts.

### Phase 3 — Sales & client intelligence
- [ ] Track source-to-lead-to-contact-to-quotation-to-won/lost.
- [ ] Capture lost reasons and follow-up latency.
- [ ] Report conversion, pipeline, quote value, win rate and repeat clients with definitions.

### Phase 4 — Business decision reports
- [ ] Produce weekly owner report: trends, anomalies, risks, likely causes, next actions.
- [ ] Separate observed facts from hypotheses and recommendations.
- [ ] Include evidence, data freshness and confidence/limitations.

### Phase 5 — Final readiness
- [ ] Regression suite passes.
- [ ] Security review and backup/recovery check.
- [ ] Owner acceptance of critical workflows.
- [ ] Runbook for everyday use and troubleshooting.
- [ ] Deployment changes staged and explicitly approved.

## Definition of ready
The owner can reliably manage leads, follow-ups, commercial documents, confirmed payments, projects and client history; marketing/sales data is sufficiently reliable to guide decisions; system changes are recoverable; and the app is usable from a phone.