# CSK Business Map v1 — Decision Layer

Status: Planning specification based on existing CSK Business OS data model. This document does not modify application behavior or Google Sheets.

## Objective
Turn existing operational records into a decision aid. Avoid vanity metrics and do not duplicate modules.

## Data inputs (existing sources)
- Leads: created date, source, status, estimated value, follow-up date, last contact, notes.
- Projects: client, contract/project value, status, deadline, SOP completion.
- Clients: total projects, total spend/value, rating/review.
- Finance: actual cash receipts and expenses (cash basis).
- Marketing Spend: platform, campaign, spend, leads generated.

## Metrics and definitions
### Acquisition
- Leads created: count by created-date cohort.
- Leads by source: count and share.
- Marketing spend by platform/campaign.
- CPL = platform/campaign spend divided by attributable leads generated. If denominator is zero, CPL is undefined, not zero.

### Conversion
- Win rate = won leads / leads whose outcome is resolved (won or lost/cancelled), within a cohort; report cohort window and avoid mixing immature leads.
- Pipeline value = sum of estimates for active leads; label as estimated, not revenue.
- Won value = value of won leads/projects; label as contract value, not cash.

### Follow-up discipline
- Overdue follow-ups: active leads with follow-up date before today.
- Due today: active leads due today.
- Unscheduled follow-ups: active leads without a next follow-up date.

### Delivery
- Active projects by status.
- Late projects: active project with deadline before today.
- SOP completion: completed checklist items / applicable checklist items, when checklist data is available.

### Finance and cash
- Cash received: Finance income entries based on actual received payments.
- Cash expenses: Finance expense entries.
- Net cash movement: cash received minus cash expenses over selected period.
- Do not treat won deals, invoice totals, or estimated pipeline as received cash.

### Client health
- Repeat clients: clients with more than one completed/won project, when data permits.
- Client lifetime contract value: sum of project/contract values, explicitly distinguished from receipts.
- Review/rating coverage: clients with recorded rating/review.

## Business Map diagnostic rules (v1)
- Lead volume declining: compare current period with prior comparable period; only flag when both periods have sufficient data.
- Conversion weak: compare resolved-cohort win rate; flag low/declining rate, not from raw lead totals alone.
- Follow-up risk: overdue and unscheduled leads are actionable lists, not just counts.
- Acquisition cost risk: CPL rising while attributable leads or conversion quality deteriorates; avoid judging platforms from CPL alone.
- Delivery risk: overdue projects or stalled statuses; prioritize deadline and project value context.
- Cash risk: net cash movement negative or cash receipt lagging expense; do not infer profitability without costs attributable to projects.
- Retention opportunity: clients with one project and no subsequent project, when enough history exists.

## Decision output
Each diagnostic must show: issue, supporting metric(s), period and comparison, confidence/data caveat, suggested action, and link/route to the source module if available.
Rank by urgency and potential business impact; do not auto-execute actions.

## Implementation sequence
1. Validate current field names, data sources and date handling in app/backend.
2. Implement reusable period selector and comparison logic.
3. Add compact Business Map panel with 5 domains: Market, Acquisition, Conversion, Delivery, Finance.
4. Add prioritized diagnostic cards and links to existing CRM/project/finance views.
5. Test empty data, partial data, date boundaries, duplicate sync, and cash-vs-contract distinctions.
