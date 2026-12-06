# CSK Business Map — Data Contract & KPI Readiness

Updated: 2026-12-07
Status: Read-only source audit; no application or live data changes.

## Purpose
Define which existing Business OS records can safely support the first Business Map release. This document prevents the dashboard from presenting estimates as cash, unattributed revenue as campaign ROAS, or incomplete cost data as profit.

## Source records verified in repository

| Source | Confirmed fields | Safe first-use |
|---|---|---|
| Leads | id, date, name, phone, source, value, status, notes | Lead count by date/source; status counts; estimated active pipeline only after status mapping is verified |
| Projects | id, title, client, value, status, deadline, notes; app also uses SOP checklist and PIC | Active project count and overdue deadline only after active/done status mapping is verified |
| Finance | id, date, type, category, amount, description | Actual cash-in and cash-out by transaction date/type |
| Marketing Spend | id, date, platform, campaign, budget, spent, leadsGenerated, notes | Recorded spend, recorded lead count, and blended CPL within matching date windows |
| Clients | id, name, phone, projectsCount, totalSpend, notes | Client count and repeat-client candidates; validate how counters are maintained before lifetime value reporting |
| Invoice Payments | payment ledger with linked financeId | Payment reconciliation; Finance income is created from verified invoice payments |

## KPI readiness

### Safe to show after date-window filtering
- Lead volume by created date.
- Lead source distribution.
- Finance cash received and cash expenses.
- Net cash movement = cash received minus cash expenses.
- Marketing Spend by platform/campaign.
- Recorded CPL = campaign spend / recorded leadsGenerated, only when the lead count is greater than zero.
- Active and overdue projects, once project status values are mapped explicitly.

### Show with explicit labels and caveats
- Active lead value: estimated pipeline, never revenue.
- Won lead/project value: contract value, never cash received.
- Average won value: average recorded won-lead estimate, not average cash receipt.
- Marketing leadsGenerated: platform/campaign-reported leads; not necessarily verified CRM leads.
- Client totalSpend: stored aggregate; reconcile against completed project and payment records before using as lifetime value.

### Do not present as validated KPI yet
- Campaign ROAS: there is no confirmed campaign-to-invoice-payment attribution contract.
- Net profit or profit margin: current aggregate Finance expenses and Marketing Spend may overlap, and project-level cost completeness is not established.
- Win rate: must use resolved outcomes only (won / (won + lost)); first confirm all terminal status values and cohort rules.
- Lead response/follow-up SLA: follow-up date and last-contact fields are not part of the confirmed backend Leads field mapping.
- Marketing-to-CRM conversion: no verified deterministic link from campaign lead to CRM lead is established.

## Double-counting control
Marketing Spend is stored separately from Finance. Before combining them as expenses, reconcile whether Finance expense entries categorized as advertising include the same campaign payments. Until this is proven, do not sum both sources into a single profit, ad-cost ratio, or ROAS KPI.

## Business Map v1 display contract
Each metric must carry:
1. Name and plain-language definition.
2. Period and comparison period.
3. Source record(s).
4. Whether it is actual, estimated, or platform-reported.
5. Data-quality caveat when attribution, completeness, or status mapping is unknown.

Diagnostics must not fabricate thresholds. Start with transparent exception lists (overdue projects, unresolved lead statuses, missing campaign lead counts) and introduce trend thresholds only after sufficient history is available.

## Next implementation sequence
1. Add tests for date filtering, status mapping, cash-vs-contract distinction, zero-denominator CPL, and duplicate ad-cost exclusion.
2. Build a read-only Business Map view from the verified sources.
3. Add diagnostics with evidence and links to existing modules.
4. Add marketing attribution and project profitability only after their source contracts are implemented and reconciled.
