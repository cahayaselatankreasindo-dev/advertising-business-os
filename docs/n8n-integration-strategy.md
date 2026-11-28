# n8n Integration Strategy — CSK Business OS

## Decision
Use n8n as a selectively deployed integration/orchestration layer, not a second CRM, database, analytics truth, or replacement for the existing Business OS. Integrations are staged and read-only initially. Google Sheets and the existing Apps Script Business OS remain the operational source of truth.

## Where n8n adds value
- Connect external sources and APIs that are difficult to connect directly from Apps Script.
- Schedule collection, retries, normalization, and alert delivery.
- Produce small, auditable integration logs and staging records.
- Notify the owner of meaningful events, without copying entire databases or sending noisy alerts.
- Orchestrate workflows across external services while preserving approval gates.

## Keep out of n8n
- Core lead/project/client/invoice/payment records as a second authoritative database.
- Direct bulk writes into existing Sheets tabs or sync_all.
- Automated deal conversion, financial confirmation, invoice payment, project status, cost or quote edits without owner approval.
- Automated outreach/spam, messaging clients without review, or unattended campaign budget changes.
- Credentials, secrets or personal data in Git, workflow exports, logs or notifications.

## Candidate integrations — staged priorities

### Tier 1 — Read-only collection and alerting
1. GA4: scheduled snapshots of traffic, source/medium, landing pages, key events and campaign signals. Use definitions consistent with GA4; never treat click-to-WhatsApp as a verified lead.
2. Meta Ads: campaign/ad spend, impressions, clicks, results and delivery data where API permissions and tokens are available. Verify account, timezone, currency and attribution window. No campaign writes.
3. Website signals: monitor uptime, form or WA-link events and errors; avoid collecting sensitive visitor data.
4. Calendar/reminders: follow-up, quote validity, invoice due date, production milestones. Only connect a calendar if owner approves which records/events should be exposed.
5. Email: optionally detect/label inbound business inquiry signals, but do not auto-send outreach or process attachments with sensitive data without explicit controls.

### Tier 2 — Controlled enrichment and reconciliation
6. Normalize source/campaign parameters and map identifiable web inquiry events to CRM records where reliable matching keys and consent/legitimate basis exist.
7. Supplier/market information capture from approved sources; store timestamp, URL and provenance. Do not scrape prohibited sites or use inferred data as verified facts.
8. Reconciliation exception reports: external spend vs recorded spend, event counts vs leads, invoices due vs confirmed ledger, workflow failure queue.

### Tier 3 — Later, only after Tier 1 trust
9. AI-assisted summaries and draft recommendations, using limited relevant data and explicit source citations inside the report.
10. Draft content/calendar or campaign suggestions for review; never auto-publish, send outreach, change spend or alter campaigns without approval.

## Architecture
External APIs/services -> n8n workflows -> validation/normalization -> staging/metrics snapshot or controlled API -> Business OS decision views/reporting.

- Use an isolated staging tab, dataset, or log for integration data. Keep it separate from authoritative operational tabs.
- Each integration record should include source, external ID, retrieved_at, date range, timezone, currency/units, schema version, freshness and status.
- Idempotency key: source + external record ID + reporting date/window (or a documented stable key).
- Prefer incremental fetch, rate limits, backoff/retries, and dead-letter/error queue.
- Reconcile totals; never silently overwrite.
- No secrets in workflow JSON committed to Git. Use credential stores/environment secrets. Redact logs.
- Use least-privilege permissions and rotate/revoke tokens.
- Separate read-only credentials from write credentials; no write credentials initially.
- Workflow backups/exports must be scrubbed of credentials and personally identifying data.
- Alerts must be actionable and throttled, not a stream of raw events.

## Proposed first workflows
1. Daily Meta + GA4 snapshot (read-only) with a freshness/status check and a concise owner report.
2. Daily/weekly exception digest: missing data, unusually high spend, no identifiable inquiries, broken tracking, overdue follow-ups, and failing integrations. Business OS CRM metrics remain authoritative for follow-up status.
3. Weekly performance briefing: campaign and channel metrics plus CRM quotation/deal outcomes, only where matching/attribution is valid. Clearly separate facts, hypotheses, and suggested actions.

## Approval boundaries
Owner approval required before:
- writing to authoritative CSK operational Sheets records;
- sending messages/emails to prospects or clients;
- changing ads/campaigns, budgets or bids;
- confirming invoice payments or changing finance records;
- changing project status, HPP, quotation or purchasing data;
- accessing or sharing private Drive content or photo reports.

## Rollout gates
- Start with a read-only prototype.
- Test with synthetic/sample data first.
- Verify token scopes, timezone, currency, date ranges, dedupe, retry, failure alerts and data retention.
- Show exactly what data is collected and where it is stored before connecting live accounts.
- Owner approves live account connection and deployment.
- Only expand to more workflows when first integration is reliable, useful and maintainable.

## Decision test
Adopt n8n only where it reduces manual work, connects sources unavailable or cumbersome in the current OS, improves freshness or reliability, and can be maintained cheaply. If the workflow is a simple internal calculation, reminder or feature already handled safely by Business OS/Apps Script, do not add n8n.
