# CSK Business OS — LAB acceptance checklist

This checklist is for the isolated TEST ONLY Apps Script project. It is not permission to deploy, change Script Properties, rotate credentials, or modify production.

## 1. Safety preflight

- [ ] Confirm the active repository branch is `lab/session-auth-bridge-20261129`.
- [ ] Confirm `apps-script-lab/.clasp.json` points to the documented LAB Script ID.
- [ ] Confirm `apps-script-lab/appsscript.json` remains `MYSELF` / `USER_DEPLOYING`.
- [ ] Confirm the LAB backend opens the exact TEST ONLY spreadsheet ID through `SpreadsheetApp.openById()` and that it contains synthetic QA records only. The script must not rely on whichever spreadsheet happens to be active.
- [ ] Confirm no production Script ID, production spreadsheet, production API token, or production customer record is in use.
- [ ] Confirm `OWNER_API_TOKEN` and `TEAM_API_TOKEN` already exist in LAB Script Properties before first login. API requests fail closed if either is missing; the request path does not create, migrate, or rotate them.
- [ ] If either LAB API token is missing, run the public editor function `cskLabProvisionTokens()`. It preserves a valid Owner token, creates only missing LAB tokens, and returns status flags only. Never run it in production.
- [ ] Do not run `setupApiTokens_` during routine acceptance; it intentionally rotates both API tokens and deletes the legacy `API_TOKEN` property.
- [ ] Verify the required Owner/Team email, PIN salt, and PIN hash Script Properties exist in the LAB project. For a fresh LAB project, use the setup page below before running readiness. If PIN hashes/salts are absent, open the private LAB Web App URL with `?view=pin-setup` in the Owner's iPhone Safari session. The form verifies the exact LAB Apps Script ID via `ScriptApp.getScriptId()`, confirms the Owner email against `Session.getEffectiveUser()`, accepts Team email(s) and distinct PINs, stores salted hashes only, and refuses to overwrite existing/partial credentials. The old editor entry point intentionally fails with mobile Web App guidance; it does not call `SpreadsheetApp.getUi()`. Do not paste PINs, salts, hashes, or API tokens into logs, screenshots, GitHub issues, or chat.
- [ ] After first-time setup, run the read-only `cskLabReadinessCheck()` from the LAB Apps Script editor and confirm the TEST ONLY spreadsheet, Owner/Team API tokens, PIN configuration, and session-auth module are ready. The function returns status flags only and never exposes credentials.
- [ ] Inspect installable triggers. Confirm no automatic project-conversion or email-outreach triggers are active. If legacy handlers exist, run removeLegacyOutreachTriggers_() in the LAB editor only, then verify they are gone.
- [ ] Do not edit, reset, or rotate existing PIN hashes as part of this acceptance test. The setup helper is first-time-only and refuses existing/partial PIN credentials.

## 2. Source and deployment gate

- [ ] Run the default LAB preflight from `apps-script-lab`: `.\deploy-lab.ps1`.
- [ ] Confirm the script reports the expected LAB Script ID and private manifest.
- [ ] Review the complete source diff and latest GitHub Actions result.
- [ ] Obtain explicit approval before running `.\deploy-lab.ps1 -Push`.
- [ ] Obtain separate explicit approval before running `.\deploy-lab.ps1 -Deploy`.
- [ ] Do not merge this Draft PR or deploy to production as part of LAB acceptance.

## 3. Data-scope boundary

- [ ] Confirm the current `sync_all` allowlist is limited to Leads, Clients, Projects, Finance, Memory, Marketing Spend, Costings, and Project Costs.
- [ ] Treat Materials, Cost Sheets, Services, Purchase Orders, Sales Orders, Inventory Transactions, Inventory Reservations, Quotations, Commercial Quotations, Invoices, and Invoice Payments as out of scope for this LAB acceptance; do not assume they are active or synchronized.
- [ ] Confirm the additional Leads/Projects columns remain intact after a supported-record update; do not overwrite them through manual test edits.

## 4. Owner authentication

- [ ] Open the LAB Web App using the Owner's Google account and `?view=app`.
- [ ] Confirm the login gate appears before business data is initialized.
- [ ] Log in using the existing Owner email and PIN.
- [ ] Confirm the server returns the Owner role and the UI displays Owner-only Finance, Marketing, Costings, Project Costs, Memory, and Analysis views.
- [ ] Confirm the browser never receives or persists the internal Owner API token.
- [ ] Confirm the Owner can read and write only synthetic QA records in the TEST ONLY spreadsheet.

## 5. Team authentication and authorization

The deployment remains `MYSELF`. Therefore, Team-role testing must be performed inside the Owner-accessible LAB shell using the configured Team email/PIN. A separate Team Google account cannot open this Web App under the current manifest.

Automated regression coverage now executes the real `doPost` handler with the real LAB request guard and synthetic in-memory Sheets adapters. It verifies Owner/Team read filtering, permitted Team Leads writes, denial of Team writes/deletes to Owner-only sheets, forged-role rejection, and invalid-token rejection. This is source-level simulation, not proof of the deployed Apps Script or live spreadsheet configuration. Complete the manual steps below before accepting the LAB.

- [ ] Log out from Owner and log in using the Team email/PIN inside the Owner Google session.
- [ ] Confirm the server returns the Team role; do not rely on a browser-selected role.
- [ ] Confirm Finance, Memory, Marketing Spend, Costings, Project Costs, and Analysis are hidden and not rendered.
- [ ] Confirm Team reads return only Leads, Clients, and Projects.
- [ ] Confirm Team writes are accepted only for the permitted areas and rejected for Owner-only areas.
- [ ] Confirm the Operations module receives no Owner Finance or Marketing arrays.
- [ ] Confirm photo-uploader URL settings and launch controls are hidden and blocked for Team.
- [ ] Confirm a Team request to the TinyFish endpoint is rejected.

## 6. Local storage isolation

Use synthetic test records only. The browser storage namespace is role-and-email scoped, but browser `localStorage` is not a confidentiality boundary against someone with access to the same browser profile.

- [ ] As Owner, create one HPP draft/history item, one Email Marketing draft/consent-ledger entry, and one Operations test record.
- [ ] Log out and log in as Team.
- [ ] Confirm none of the Owner-only local items appear in the Team session.
- [ ] Create separate Team test items and log back in as Owner.
- [ ] Confirm Team items do not appear in the Owner namespace.
- [ ] Confirm a second Team email receives a separate namespace.
- [ ] Confirm logout and page reload return to the login gate.
- [ ] Confirm session expiry clears the in-memory session and reloads the app; the role-specific pending queue remains in that account's own namespace.

## 7. Legacy data migration and recovery

- [ ] Confirm legacy local data explicitly marked with `role: "owner"` migrates only into the matching Owner/email namespace.
- [ ] Confirm legacy data marked Team, missing a role, malformed, or conflicting is quarantined rather than loaded automatically.
- [ ] Confirm old HPP, Email Marketing, Operations, photo-uploader, Safe Sync, backup, and conflict-recovery keys follow the same migration/quarantine decision.
- [ ] Do not delete quarantined values during acceptance. Record their presence and preserve them for a separately approved recovery procedure.

## 8. Session, logout, and PIN compatibility

- [ ] Confirm a successful server request refreshes the 30-minute inactivity window and durable resume-ticket idle expiry.
- [ ] Log in as Owner, then use Ctrl+Shift+R in the same tab. Confirm the app restores the Owner session automatically without asking for the PIN again.
- [ ] Repeat the hard-refresh test as Team and confirm the restored identity remains Team; no Owner-only modules or records appear.
- [ ] Refresh twice in succession and confirm the resume ticket rotates each time; an already-consumed ticket cannot be replayed.
- [ ] Confirm closing the browser tab ends that tab's resume capability; opening a fresh tab requires a new PIN login.
- [ ] Confirm a 30-minute idle timeout clears the sessionStorage ticket and requires a fresh PIN rather than silently restoring an idle session.
- [ ] Confirm the absolute resume limit is 12 hours from the original PIN login and is not extended by repeated refreshes.
- [ ] Confirm a changed PIN hash invalidates outstanding resume tickets for that account.
- [ ] Confirm an expired or revoked session clears the client session ID and returns the user to the login gate.
- [ ] Confirm logout revokes the server session and durable resume ticket, including when CacheService has evicted the access session; a subsequent resume attempt must fail.
- [ ] Confirm no PIN, raw resume ticket, or internal API token appears in localStorage or in the browser-visible response payloads.
- [ ] Record the sessionStorage XSS limitation: the opaque ticket is accessible to same-origin JavaScript and is not an HttpOnly cookie.
- [ ] Confirm existing 4-digit legacy PINs and 8–12 digit PINs remain accepted according to the configured account; do not change their hashes.
- [ ] If testing the five-failure lockout, use only a designated LAB test account and allow the 15-minute lockout to expire. Avoid locking out the Owner account.
- [ ] Do not change a real PIN hash merely to simulate revocation; revocation behavior is covered by automated tests.

## 9. Mobile browser acceptance

- [ ] Test the login gate and role views in iPhone Safari.
- [ ] Confirm buttons, forms, scrolling, and navigation remain usable at mobile width.
- [ ] Confirm session expiry and logout return to the login gate without exposing the prior role's module UI.
- [ ] Confirm the pinned HPP, Email Marketing, and Operations assets load successfully.

## 10. Acceptance record

Record the result without including credentials or customer data.

| Item | Result |
|---|---|
| Tested source commit | |
| LAB deployment version | |
| Tester / date | |
| Owner login | Pass / Fail |
| Team login | Pass / Fail |
| Owner-only data restrictions | Pass / Fail |
| Local storage isolation | Pass / Fail |
| Legacy migration/quarantine | Pass / Fail |
| Session expiry and logout | Pass / Fail |
| iPhone Safari | Pass / Fail |
| Outstanding issues | |

**Release gate:** Keep PR #58 Draft until automated checks pass and the Owner completes the LAB acceptance above. Production merge or deployment requires a separate explicit approval.
