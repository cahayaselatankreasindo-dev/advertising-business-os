# CSK Business OS — private LAB app shell

This folder is the ONLY Clasp working directory for the isolated CSK TEST ONLY Apps Script project.

- `.clasp.json` targets the exact LAB Script ID, not production.
- All backend database access uses `SpreadsheetApp.openById()` with the exact approved LAB spreadsheet ID. It does not depend on the Apps Script project's active/container spreadsheet.
- `appsscript.json` is locked to `MYSELF` / `USER_DEPLOYING`.
- `Code.gs` serves the owner-only UI at `.../exec?view=app`.
- The UI calls `cskLabApiRequest` through `google.script.run`; the server selects the role-specific internal API token and never returns it to browser code.
- Login/API requests never create, migrate, or rotate API-token or PIN-credential properties. They may update short-lived login lockout counters for rate limiting. Owner must explicitly provision both LAB API tokens before testing; `cskLabEnsurePrivateToken_` remains a separate owner-run maintenance helper and is not called by the request path.
- If token provisioning is needed, the Owner should run the public editor function `cskLabProvisionTokens()` in the LAB Apps Script editor after reviewing existing properties. It preserves an existing valid Owner token, creates only missing LAB tokens, verifies that Owner and Team tokens are distinct, and returns status flags only. Do not run `setupApiTokens_` during routine acceptance because it intentionally rotates both tokens.
- Secret-returning token helpers and private token-provisioning internals end with `_`. The public editor wrappers expose status only and never return token values or PINs.
- Internal sheet helpers, setup routines, trigger handlers, and self-tests are also private. The public server functions are `doGet`, `doPost`, `cskLabApiRequest`, `cskLabTinyFishRequest`, and the read-only `cskLabReadinessCheck` function-dropdown wrapper. The readiness wrapper exposes status flags only and never returns credentials; browser-facing API requests still require the authenticated session.
- Existing 4-digit and 8–12 digit PIN hashes are verified as-is during login. A separate first-time-only Owner setup page may create missing salted PIN hashes after confirming the executing Google account; it refuses to overwrite any existing or partially configured PIN hashes. Login/API requests never create, reset, rotate, or rewrite credentials.
- Local DB, Safe Sync queue, backups and conflict-recovery state are namespaced by verified role + email; Team sessions discard Owner-only collections from browser state.
- HPP history/drafts, Email Marketing campaign and consent ledger, Operations records, and photo-uploader settings also use the same role-and-email storage namespace. Legacy module data migrates only when the old database is explicitly marked Owner; ambiguous data is quarantined.
- The photo-uploader URL and launch controls are hidden and blocked for Team sessions. A session expiry reloads the app to clear module-level caches before another account can log in.
- The browser bridge enforces a 30-minute inactivity window. Valid server activity slides the access-session cache and the durable resume-ticket idle expiry. The resume ticket has a 12-hour absolute lifetime from the initial PIN login.
- A same-tab hard refresh (including Ctrl+Shift+R) attempts a server-side session restore before the Business OS initializes. The browser keeps only a high-entropy, one-time resume ticket in tab-scoped `sessionStorage`; every successful restore consumes that ticket and rotates to a new one. Closing the tab ends this resume capability.
- Script Properties store only the SHA-256 hash of each resume ticket, bound to the verified Owner/Team email, role, current PIN hash, 30-minute idle expiry, and 12-hour absolute expiry. Records are pruned and capped at 200. Access-session IDs remain in memory and CacheService; raw resume tickets, PINs, and internal API tokens are never stored in localStorage.
- A 30-minute client-side inactivity timeout clears the tab's resume ticket and returns the user to the login gate, requiring a fresh PIN. A server CacheService eviction while the ticket is still valid triggers a reload and automatic restore instead of forcing a fresh PIN.
- Logout revokes the access session and its resume ticket, even when CacheService has already evicted the access session. A changed Owner/Team PIN hash invalidates any outstanding resume ticket for that account.
- Logout or a server-rejected expired/revoked session clears in-memory business data and returns to the login gate. Pending changes remain in that account's scoped local storage.
- Security boundary: `sessionStorage` survives same-tab refresh but is readable by same-origin JavaScript. It is safer than persistent `localStorage` for this limited refresh requirement, but it is not an HttpOnly cookie and cannot protect a ticket from a successful same-origin XSS. Keep deployed third-party scripts pinned and review CSP/XSS exposure. A future Cloudflare Worker auth gateway with Secure/HttpOnly/SameSite cookies is the stronger option for longer-lived sessions.
- The LAB deployment script verifies the previously supplied deployment ID against `clasp deployments` and redeploys that same ID. If it is not listed under the exact LAB Script ID, deployment stops instead of silently creating a second Web App URL.
- The manifest remains `MYSELF` / `USER_DEPLOYING`: only the Owner's Google account can open this LAB. Team PIN validates role isolation inside the Owner-accessible test shell; it does not grant Google-account access to Team members.
- Private browser data and Safe Sync queues use separate role-and-email namespaces. Only legacy data explicitly marked as Owner migrates into the Owner namespace; Team, unknown-role, or conflicting legacy data is quarantined for manual recovery and never loaded automatically.
- Browser `localStorage` is not a confidentiality boundary against someone with access to the same browser profile. Use separate browser profiles/devices for different people; the LAB Web App remains `MYSELF` only.
- The current client `sync_all` contract is intentionally limited to eight areas: `Leads`, `Clients`, `Projects`, `Finance`, `Memory`, `Marketing_Spend`, `Costings`, and `Project_Costs`.
- As verified from the current LAB spreadsheet metadata on 2 December 2026, the target contains nine tabs: the instruction tab `00 - BACA DULU - LAB TEST` and eight active data tabs: `Leads`, `Clients`, `Projects`, `Finance`, `Memory`, `Marketing_Spend`, `Costings`, and `Project_Costs`. Module names such as `Materials`, `Cost_Sheets`, `Services`, `Purchase_Orders`, `Sales_Orders`, `Inventory_Transactions`, `Inventory_Reservations`, `Quotations`, `Commercial_Quotations`, `Invoices`, and `Invoice_Payments` are not present in this verified target and are not in `CSK_SYNC_PAYLOAD_AREAS_`; do not treat those modules as active or ready until separately implemented and tested.
- Existing extra columns on the supported `Leads` and `Projects` sheets are preserved during updates even when the current UI does not map them; do not treat them as editable fields in the LAB UI.
- The API GET route without `view=app` continues to return `POST_REQUIRED`.
- All writes remain guarded to the exact TEST ONLY spreadsheet and synthetic IDs.
- The visible banner warns that this is dummy LAB data, not a production workspace.
- First-time PIN setup is available through the private Web App route `?view=pin-setup`, which is designed for iPhone Safari and does not call `SpreadsheetApp.getUi()`. The page-render route is gated by the `MYSELF` deployment manifest and deliberately does not call backend guard helpers, so it can render before the API-token guard is ready. On submit, `cskLabConfigurePinCredentialsFromWeb` verifies the exact LAB Apps Script ID with `ScriptApp.getScriptId()` and derives the Owner email from `Session.getEffectiveUser()` before storing salted PIN hashes. Deploy the complete Apps Script project (all `.gs` and `.html` files) through the LAB Clasp folder; copying `Code.gs` alone omits required server functions.
- Manual Owner/Team, session, storage-isolation, migration, and iPhone Safari acceptance steps are documented in [ACCEPTANCE-CHECKLIST.md](./ACCEPTANCE-CHECKLIST.md).

## Preflight and deployment

Run from Windows PowerShell:

```powershell
cd apps-script-lab
.\deploy-lab.ps1
```

The default command is preflight only: it checks the exact LAB target/private manifest, parses Apps Script sources, and runs PIN/session authentication, private bridge routing, real `doPost` Owner/Team data-isolation, role-storage, deployment-contract, and TinyFish regression suites. The backend isolation test uses synthetic in-memory Sheets adapters and does not contact a live spreadsheet. Node.js 22 or newer is required.

To upload source to the isolated LAB project:

```powershell
.\deploy-lab.ps1 -Push
```

To create a private Web App deployment after reviewing the diff:

```powershell
.\deploy-lab.ps1 -Deploy
```

The script validates the exact LAB Script ID and private manifest before calling Clasp. It refuses mismatched targets. After a successful deployment, open the URL first with `?view=pin-setup` to configure missing Owner/Team PINs, then use `?view=app` to open the LAB shell. The manual single-file bundles are excluded by `.claspignore`, so Clasp uploads the individual source files only and cannot compile duplicate backend definitions. Never run Clasp from the legacy `apps-script/` folder; that folder's `.clasp.json` points to production.

After the Owner has reviewed and approved the LAB push/deployment, open the private deployment URL with `?view=pin-setup` for first-time PIN setup, then run the read-only `cskLabReadinessCheck()` from the LAB Apps Script editor. Then complete the manual Owner/Team login, role separation, session-expiry, logout, and iPhone Safari checks in the acceptance checklist. The deeper request-guard and handler regression suites run in CI with synthetic adapters; they are not exposed as browser-callable functions.

### GitHub Actions clasp credentials

The GitHub Actions environment `csk-appscript-lab` uses an environment secret named `CLASPRC_JSON`. Its value must be the complete contents of the owner's **`.clasprc.json`** session file produced by `clasp login`.

Do not use the project's **`.clasp.json`** file for this secret. These files serve different purposes:

- `.clasp.json` contains project targeting information such as `scriptId` and `rootDir`; it is safe project configuration and is already committed in this folder.
- `.clasprc.json` contains the local clasp OAuth session credentials; it must stay private and must only be stored in the GitHub environment secret.

The workflow validates the secret structure before running any Clasp command. If it detects `rootDir` and `scriptId`, it stops with an explicit message that the project config was supplied instead of the OAuth session. It does not print credential values. The helper unit tests cover modern and legacy clasp credential formats and this exact file-confusion case.

For a one-command correction from the Owner's Windows PowerShell machine, after pulling this branch run:

```powershell
.\\set-lab-clasp-secret.ps1
```

The script validates the local `$HOME\\.clasprc.json` without displaying tokens, updates the `CLASPRC_JSON` environment secret through GitHub CLI, then dispatches the LAB-only deploy workflow. To use a different file path, pass `-CredentialPath 'C:\\path\\to\\.clasprc.json'`. It requires Node.js 22+, GitHub CLI (`gh`) authenticated to the repository, and permission to manage Actions environment secrets. The local credential file is sent directly to GitHub CLI over standard input and is never put in a command-line argument, repository file, or chat.

To correct the environment, edit **Settings → Environments → csk-appscript-lab → Environment secrets → CLASPRC_JSON** and replace its value with the full contents of `.clasprc.json`. Never paste the contents into a repository file, issue, pull request, or chat. After saving, rerun the workflow on branch `lab/session-auth-bridge-20261129` with action `deploy`. The workflow targets only the isolated LAB Script ID and updates the previously approved deployment ID; it does not create a new URL or deploy Production.

## Access

After deploying from the owner's Google account, open the deployment URL with `?view=app`. Access remains `Only myself`. Use the Owner Google account to open the LAB shell; the Team role can be tested with Team email/PIN inside that Owner session. A separate Team Google account cannot open the web app until an access-policy change is explicitly reviewed and approved. See [ACCEPTANCE-CHECKLIST.md](./ACCEPTANCE-CHECKLIST.md) for the manual Owner/Team and iPhone Safari acceptance checklist; do not run the deployment flow until the LAB Script Properties precheck has been reviewed.

## Android tablet deployment

For a repeatable tablet-only deployment, use Termux and `deploy-lab.sh`. See `docs/tinyfish-integration.md` for the exact Termux setup and commands. The app itself runs in Chrome after the one-time private LAB deployment.
