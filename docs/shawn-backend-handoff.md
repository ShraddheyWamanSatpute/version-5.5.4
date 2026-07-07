# 1Stop backend hand-off — for Shawn

*Updated 2026-07-07. All fixes below are **merged into `KSoSmmc/1Stop` `Version_5.5.5`**. Production Supabase edge functions deploy manually (Supabase CLI) from your local copy, which is **ahead of 5.5.5** — so merging the branch is not enough; you need to pull each change into your deploy copy and `supabase functions deploy` it. Nothing here is live until you deploy.*

## What's merged & ready to deploy
| PR | Area | Functions |
|---|---|---|
| [#1](https://github.com/KSoSmmc/1Stop/pull/1) | 🔴 Security | `hr-secure-data` |
| [#3](https://github.com/KSoSmmc/1Stop/pull/3) | 🔴 Security | `hmrc-tests`, `hmrc-secure-tokens`, `gmail-send`, `calendar-api`, `hr-employee-invite-email`, `stock-order-email`, `mailbox-secret-settings`, `rota-generate`, `oauth-status` (+ new `_shared/companyAccess.ts`) |
| [#2](https://github.com/KSoSmmc/1Stop/pull/2) | Feature | `ops-router` (admin console data) |

---

## 🔴 Priority 1 — SECURITY (live cross-tenant holes)

**The class:** these functions verify a Firebase token (so the caller is *some* logged-in user) but take `companyId`/`basePath` from the request and act on that company's data/credentials **without checking membership** — so **any logged-in user can act on any other company** by passing a different `companyId`. All are **live in production now.** Full write-up: `docs/edge-function-security-audit.md`.

**What each hole allowed (to any company):**
- `hmrc-tests` — file a **real EPS tax return to HMRC** as the victim; read their PAYE history *(CRITICAL)*
- `hmrc-secure-tokens` — hijack their **HMRC OAuth secret + tokens**
- `gmail-send` — **send email from their Gmail mailbox**
- `calendar-api` — read/write/delete their **Google Calendar**
- `hr-employee-invite-email` / `stock-order-email` — send from their HR / **supplier** mailbox (or any mailbox by `mailboxId`)
- `mailbox-secret-settings` — read/inject/hijack **mailbox credentials**
- `rota-generate` — read their **employee names + hourly pay**
- `oauth-status` — enumerate their connected accounts *(recon)*
- `hr-secure-data` — read/write their **employees + payroll** *(PR #1)*

**The fix (all merged):** new `_shared/companyAccess.ts` → `requireCompanyAccess(uid, companyId)` (super-admin/staff **or** `company_user_memberships` **or** `companies.created_by`, else **403**, fail-closed). Each function captures the verified `uid` and gates before the sensitive op. Verified against current prod data: **no company is locked out.**

**Deploy (include `_shared/companyAccess.ts`), suggested order:**
```
supabase functions deploy hr-secure-data          --no-verify-jwt   # PR #1
supabase functions deploy hmrc-tests              --no-verify-jwt   # PR #3 ↓
supabase functions deploy hmrc-secure-tokens      --no-verify-jwt
supabase functions deploy gmail-send              --no-verify-jwt
supabase functions deploy calendar-api            --no-verify-jwt
supabase functions deploy hr-employee-invite-email --no-verify-jwt
supabase functions deploy stock-order-email       --no-verify-jwt
supabase functions deploy mailbox-secret-settings --no-verify-jwt
supabase functions deploy rota-generate           --no-verify-jwt
supabase functions deploy oauth-status            --no-verify-jwt
```
⚠️ **Behavior change:** `oauth-status` now **requires** a `company_id` query param — confirm the client sends it. (Minor residual noted in PR #3 on its `tokenDocId` prefix check.)

---

## Priority 2 — admin console feature (PR #2)
`/data/admin/*` had no handler in `ops-router`, so admin **Notes / Marketing / Content / QR** silently returned empty and dropped writes. PR #2 adds a self-contained `handleAdminModule` (+272, additive). Your production `ops-router` is a newer lineage than 5.5.5, so apply the two additions (the `handleAdminModule` fn + the `if (segments[0] === "admin")` dispatch block) to your prod `ops-router`, then `supabase functions deploy ops-router --no-verify-jwt`.

---

## ⚠️ Do NOT pull these from the fork (production is ahead/better)
The fork (`ShraddheyWamanSatpute/version-5.5.4`) branched off 5.5.4; its versions of these would **regress** you — keep yours:
- **`square-k` / `lightspeed-k`** — your prod **encrypts** connector secrets/tokens + (`square-k`) **verifies the webhook HMAC**; the fork is plaintext.
- **`analytics-usage`** (your ~84-table version), **`rota-generate` engine** (your richer solver — note: the PR #3 *security gate* for rota-generate is safe to take, but not the fork's engine changes), **`admin-social`** (your full engine vs a fork stub).

Full per-function fork-vs-prod drift: `docs/edge-function-drift-report.md`.

---

## Deploy reference
- One function: `supabase functions deploy <name> --no-verify-jwt`
- All: `npm run deploy` (deploys every `supabase/functions/*`, `--no-verify-jwt` except `lead-capture`)
- DB migrations: `supabase db push --linked`
