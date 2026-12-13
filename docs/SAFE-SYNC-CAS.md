# CSK Safe Sync: Session-authenticated CAS API

This document describes the server contract consumed by the browser Safe Sync queue. It applies to the Apps Script backend in the session-CAS branch.

## Security model

- The browser authenticates with the existing PIN login flow and receives a session ID.
- Every read and write after login uses that session ID. The CAS API does not use a shared API token.
- The server resolves the user's identity and role from the session. Client-supplied role values are not authorization.
- Team may write only `leads`, `clients`, and `projects`.
- Owner may write the current ERP collections listed below.
- `invoicePayments` remains server-owned and must be changed only through the dedicated invoice-payment action.
- Legacy `legacyCostings` and `projectCosts` remain read-only archives. They are not CAS collections.

## 1. Read a snapshot and its revisions

Use the authenticated GET endpoint:

```text
GET <Apps-Script-Web-App-URL>?action=get_data&sessionId=<session-id>
```

A successful response includes:

- `identity`: server-resolved email and role.
- `data`: the collections visible to that role.
- `revisions`: an opaque SHA-256 revision for each visible writable collection.

Example response shape:

```json
{
  "status": "success",
  "identity": { "email": "owner@example.com", "role": "owner" },
  "data": {
    "leads": [],
    "clients": [],
    "projects": [],
    "finance": [],
    "invoices": []
  },
  "revisions": {
    "leads": "64-character-hex-revision",
    "clients": "64-character-hex-revision",
    "projects": "64-character-hex-revision",
    "finance": "64-character-hex-revision",
    "invoices": "64-character-hex-revision"
  }
}
```

Treat each revision as opaque. Do not calculate or edit it in the browser. Use the exact revision returned for the collection being changed.

## 2. Submit a compare-and-set write

Send one collection per request through POST. The POST response is intentionally not used by the browser because the request uses the no-CORS transport.

```json
{
  "action": "sync_compare_and_set",
  "sessionId": "<session-id>",
  "collection": "leads",
  "expectedRevision": "<revision-from-get_data>",
  "operationId": "<unique-id-for-this-exact-request>",
  "records": [
    { "id": "LEAD-001", "name": "Example", "status": "contacted" }
  ],
  "deleteIds": []
}
```

Contract:

- `collection` must be one of the writable collection names below.
- `expectedRevision` must be the 64-character revision returned by the latest authenticated snapshot.
- `operationId` must be unique for each distinct request. A retry of the same request must reuse the same ID. The server binds the ID to a request fingerprint and rejects reuse with a different payload.
- `records` contains upserts for the selected collection. The server validates and merges them by record ID.
- `deleteIds` is optional. Only Owner may submit a non-empty deletion list.
- A stale revision returns a conflict. The server does not apply the write.
- The server serializes application writes with Apps Script ScriptLock, checks the revision while holding the lock, applies the merge/deletions, and verifies the result by reading the collection again.
- The server returns success only after read-back verification.

## 3. Read the operation status

After POST, poll the authenticated status endpoint:

```text
GET <Apps-Script-Web-App-URL>?action=sync_status&sessionId=<session-id>&operationId=<operation-id>
```

The top-level response is successful when the status lookup itself succeeds. Inspect `result.status`:

- `success`: server write and read-back verification completed.
- `conflict`: the collection revision changed before the write. Read a fresh snapshot and compare the affected records before retrying.
- `pending`: the server has accepted the operation but has not stored a final result yet.
- `not_found`: no cached operation result is available yet.
- `error`: the operation failed. Inspect `result.code`.

A successful status result includes the collection, operation ID, new revision, merge summary, deletion summary, and verification time.

## Writable collection names

The current CAS collection map is:

| API collection | Google Sheet |
|---|---|
| `leads` | `Leads` |
| `clients` | `Clients` |
| `projects` | `Projects` |
| `finance` | `Finance` |
| `memory` | `Memory` |
| `marketingSpend` | `Marketing_Spend` |
| `materials` | `Materials` |
| `suppliers` | `Suppliers` |
| `projectActualCosts` | `Project_Actual_Costs` |
| `costSheets` | `Cost_Sheets` |
| `services` | `Services` |
| `purchaseOrders` | `Purchase_Orders` |
| `quotationSnapshots` | `Quotations` |
| `quotations` | `Commercial_Quotations` |
| `invoices` | `Invoices` |

Team access is restricted to the first three operational collections. Owner has access to the remaining writable collections, subject to the server-side validation rules.

## Deletion safeguards

- Team cannot delete through CAS.
- Owner deletions are revision-checked and verified by read-back.
- The server blocks deletion of invoices with payment-ledger rows.
- The server blocks deletion of commercial quotations linked to invoices.
- Finance rows generated from invoice payments remain protected.
- `Invoice_Payments` is not a writable CAS collection.

## Required browser workflow

1. Read `get_data` and capture the selected collection's revision.
2. Compare queued local changes with the remote records and the last known per-record baseline.
3. Display conflicts before writing. Do not silently choose local or cloud when both changed.
4. Submit one CAS request with a unique operation ID.
5. Poll `sync_status`.
6. Read `get_data` again and verify every upsert and deletion.
7. Remove only the exact verified queue entries. Keep unverified changes queued.

## Concurrency boundary

ScriptLock serializes Apps Script application writes. It does not lock the Google Sheets UI against a person editing cells directly. The revision check detects sheet changes observed before the CAS comparison, but direct manual edits are not part of the Apps Script lock protocol. For critical records, avoid editing the same rows manually while an application sync is in progress.

## Regression coverage

The backend contract is exercised by `backend-auth.test.cjs`. Tests cover session authorization, role-scoped collection access, stale-revision conflicts, operation-ID idempotency, Owner-only deletion, protected server-owned collections, and read-back verification.
