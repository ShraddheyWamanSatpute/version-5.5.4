# Edge Function Security Audit — cross-tenant access

*2026-07-06. Audited the canonical/production lineage (`KSoSmmc/1Stop` `Version_5.5.5`). Every finding below is confirmed by reading the deployed code and quoting decisive lines. These are **live in production.***

## The vulnerability class
Several standalone edge functions:
1. verify a Firebase ID token (caller is *some* logged-in user of the project), then
2. take a **company scope from the request** (`companyId` / `basePath` — attacker-controlled), then
3. read/write that company's sensitive data or act with its credentials using the **service-role** client, but
4. **never verify the caller belongs to that company.**

In most, the verified `uid` is literally discarded. => **any logged-in user can act on any other company** by passing a different `companyId`. This is the same bug already fixed in `hr-secure-data` (PR [KSoSmmc/1Stop#1](https://github.com/KSoSmmc/1Stop/pull/1)).

A **fail-closed membership helper already exists** in the codebase — `lightspeed-k/authz.ts` `requireCompanyMembership` / `requireCompanyMemberOrAdminSupport` — and `square-k` / `stripe-terminal` already use it correctly. The vulnerable functions simply don't call any such check.

---

## Confirmed findings (severity-ranked)

| # | Function | Sev | Impact (what an authenticated attacker can do to *any* company) |
|---|---|---|---|
| 1 | **hmrc-tests** | 🔴 CRITICAL | Submit a **real EPS tax filing to HMRC** using the victim company's tax OAuth token, and read their PAYE submission history back. Transacts with a government tax authority as another entity. |
| 2 | **hmrc-secure-tokens** | 🔴 HIGH | Overwrite/hijack the victim's **HMRC OAuth client secret + access/refresh tokens**; enumerate which companies have HMRC connected. |
| 3 | **gmail-send** | 🔴 HIGH | **Send arbitrary email FROM the victim company's connected Gmail mailbox** (impersonation / phishing to any recipient). |
| 4 | **calendar-api** | 🔴 HIGH | **Read / write / delete the victim company's Google Calendar** using their OAuth token. |
| 5 | **hr-employee-invite-email** | 🔴 HIGH | Send email from the victim's **HR mailbox**; the direct `mailboxId` path sends through **any mailbox in the system**. |
| 6 | **stock-order-email** | 🔴 HIGH | Send email from the victim's **purchasing mailbox to their suppliers** (order/payment-redirect fraud). |
| 7 | **mailbox-secret-settings** | 🔴 HIGH | Cross-tenant read of email settings; **inject an attacker-controlled default sending mailbox**; delete/hijack any company's mailbox (by `mailboxId`, unscoped). |
| 8 | **rota-generate** | 🟠 MEDIUM | Read the victim company's **employee names + hourly pay rates** (PII/pay disclosure) via a crafted `basePath`. |
| 9 | **oauth-status** | 🟡 LOW–MED | Enumerate the victim's connected Gmail/Outlook **address + live-connection status** (recon for #3/#4; does not leak the raw token). |

**Already fixed:** `hr-secure-data` (PR #1, awaiting Shawn's deploy).

### Verified SAFE
- **admin-email** — uid-siloed (keys off the verified `uid`, not a client `companyId`). *Secondary caveat:* its `senderAccountId → getMailboxAccountWithSecret(mailboxId)` uses an id-only lookup with no ownership check — a hardening item, not the primary class.
- **square-k**, **stripe-terminal**, **lightspeed-k** — all gate company-scoped ops behind the fail-closed `requireCompanyMemberOrAdminSupport`; plaintext-secret paths are behind non-Firebase shared secrets.
- **ops-router**, **analytics-usage** — enforce access.

---

## Example exploits (all as an ordinary logged-in user)
- **hmrc-tests:** `POST {action:"testHMRCEPSSubmission", companyId:"<victim>", employerRef:"123/AB456", accountsOfficeRef:"…"}`
- **gmail-send:** `POST {recipientEmail:"…", subject, body, companyId:"<victim>"}` → email sent from victim's real Gmail.
- **calendar-api:** `POST {action:"deleteEvent", company_id:"<victim>", …}`
- **stock-order-email:** `POST {companyId:"<victim>", to:"<supplier>", …}`
- **mailbox-secret-settings:** `POST {action:"save", companyId:"<victim>", email:"attacker@evil.com", appPassword:"…", makeDefault:true}`
- **rota-generate:** `POST {data:{startDate:"…", basePath:"companies/<victim>/data/hr"}}` → returns victim employees' names + pay.

---

## Root cause & the fix (uniform)
Every fix is the same shape as the `hr-secure-data` fix:
1. **Capture the uid:** `const user = await verifyFirebaseIdToken(...)` (don't discard it).
2. **Gate every company-scoped action** behind a fail-closed check on the request's `companyId`/`basePath`, e.g. reuse the existing helper:
   ```ts
   await requireCompanyMembership(supabaseAdmin, user.uid, companyId) // throws 403 unless member/creator/super-admin
   ```
   (or the `hr-secure-data`-style `assertCompanyAccess`). Allow only: platform super-admin / active integration staff, a `company_user_memberships` row, or `companies.created_by`.
3. **Scope mailbox lookups by company:** `getMailboxAccountWithSecret` and mailbox `delete`/`setDefault` currently resolve by `mailboxId` alone — constrain them to the caller's authorized company (fixes the `mailboxId` bypass in #5/#7 and the admin-email caveat).

## Relationship to the fork's hardening
The fork (`ShraddheyWamanSatpute/version-5.5.4`) already contains staged `enforceCompanyAccess` fixes for **some** of these — `calendar-api`, `gmail-send`, `oauth-status`, `mailbox-secret-settings`, `hmrc-secure-tokens` — but (a) they were **never deployed**, and (b) they're staged behind `OPS_AUTHZ_ENFORCE` which defaults to `"log"` (compute-but-allow), so they must also be **enforced** (`"on"`). The fork does **not** cover `hmrc-tests`, `hr-employee-invite-email`, `stock-order-email`, or `rota-generate` — those need new fixes.

## Recommended priority
1. **hmrc-tests, hmrc-secure-tokens** (tax authority + credentials) — first.
2. **gmail-send, calendar-api, hr-employee-invite-email, stock-order-email, mailbox-secret-settings** (mailbox/impersonation + credential injection).
3. **rota-generate** (PII/pay read), **oauth-status** (recon).
4. Harden the shared `getMailboxAccountWithSecret` / mailbox id-only lookups.

All fixes belong in Shawn's canonical line + a deploy (same flow as PR #1).
