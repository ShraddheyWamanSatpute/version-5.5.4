# Edge Function Reconciliation / Drift Report

> Generated 2026-06-17 by auditing all live edge functions on project `ggduppgucudyehetalcu`
> against this repo. **Key finding: the repo and production have diverged BIDIRECTIONALLY** —
> for many functions the repo is *ahead* (undeployed security hardening); for a few, *live* is
> ahead (newer business logic, and in square-k/lightspeed-k, stronger security). Neither a
> wholesale "pull live into repo" nor a wholesale "deploy repo to live" is safe. Treat this as
> a per-function MERGE map, not a one-directional sync.

---

## Edge Function Reconciliation Report

**36 functions audited** — 0 identical to live, 32 drifted, plus 3 newly pulled (assistant-gateway, auth-email, stripe-terminal) + public-admin-profile already pulled separately = 4 previously-missing functions now reconciled.

### Pulled into the repo

| Function | Fn files | Bytes | New _shared deps to add |
|---|---|---|---|
| assistant-gateway | 1 (`assistant-gateway/index.ts`) | 6354 | none (all deps already in repo) |
| auth-email | 1 (`auth-email/index.ts`) | 4727 | none (all 6 deps identical in repo) |
| stripe-terminal | 1 (`stripe-terminal/index.ts`) | 11117 | none (dir was new; deps already in repo) |

No bundled `sharedDeps` had `repoExists=false`, so no NEW _shared files need creating. `stripe-terminal/index.ts` lives in a directory that did not previously exist in the repo and is now written byte-exact (sha256 `7550c9ca…2c9251`).

### Drifted functions (repo is behind live)

Re-fetch live source for these before editing/redeploying. Note the direction of drift varies — for several, the repo is *ahead* (hardening), but a handful have **live ahead** on real business logic.

| Function | What changed | Drifted files |
|---|---|---|
| admin-email | repo adds base64 SA fallback + parseJsonSecret; live has Authz back-compat fallback; secretsCrypto CRLF/LF only | firebaseAuth.ts, secretsCrypto.ts, serverKeys.ts |
| admin-kv | repo ahead: adds authz.ts per-path gating; firebaseAuth header-only; serverKeys base64 SA | admin-kv/index.ts, firebaseAuth.ts, serverKeys.ts |
| admin-social | **repo rewrote live social engine into a stripped stub** + platform-admin authz; firebaseAuth/serverKeys drift | admin-social/index.ts, firebaseAuth.ts, serverKeys.ts |
| admin-staff-invites | index identical; repo ahead on both shared (one-line token return, base64 SA) | firebaseAuth.ts, serverKeys.ts |
| analytics-usage | **live index COUNT_TABLES ~84 tables vs repo's 12** (live ahead); shared base64/parseJsonSecret drift | analytics-usage/index.ts, firebaseAuth.ts, googleAccessToken.ts, serverKeys.ts |
| bug-report-autoreply | **live predates auth-hardening** (no Firebase auth/authz); serverKeys base64; secretsCrypto CRLF/LF | bug-report-autoreply/index.ts, secretsCrypto.ts, serverKeys.ts |
| calendar-api | repo ahead: adds authz layer; firebaseAuth header-only; serverKeys base64 SA | calendar-api/index.ts, firebaseAuth.ts, serverKeys.ts |
| deliverect-k | repo ahead on shared (base64 SA, no Authz fallback); secretsCrypto CRLF/LF | firebaseAuth.ts, serverKeys.ts, secretsCrypto.ts |
| fourth-k | repo ahead on 3 shared; secretsCrypto CRLF/LF | secretsCrypto.ts, firebaseAuth.ts, serverKeys.ts |
| gmail-send | repo ahead: company-access authz; firebaseAuth header-only; serverKeys base64 SA | gmail-send/index.ts, firebaseAuth.ts, serverKeys.ts |
| harri-k | repo ahead on 2 shared; secretsCrypto CRLF/LF | firebaseAuth.ts, serverKeys.ts, secretsCrypto.ts |
| hmrc-secure-tokens | **bidirectional**: repo adds company-access authz + base64 SA; live has Authz back-compat fallback | hmrc-secure-tokens/index.ts, firebaseAuth.ts, serverKeys.ts |
| hmrc-tests | index identical; repo ahead on shared; secretsCrypto CRLF/LF | firebaseAuth.ts, secretsCrypto.ts, serverKeys.ts |
| hr-employee-invite-email | index/mailbox identical; serverKeys base64 SA; firebaseAuth back-compat; secretsCrypto CRLF/LF | firebaseAuth.ts, secretsCrypto.ts, serverKeys.ts |
| hr-secure-data | **live authz is broken (allows everyone)**; repo adds real 403 deny via authz.ts; serverKeys/firebaseAuth drift | hr-secure-data/index.ts, serverKeys.ts, firebaseAuth.ts |
| lead-capture | index identical; serverKeys base64 SA only | serverKeys.ts |
| lightspeed-k | **8/16 differ**: repo adds SERVER_KEYS.lightspeed fallbacks + **drops secret encryption (plaintext secrets)**, base64 SA, no Authz fallback; 4 files CRLF/LF only | serverKeys.ts, lightspeed-k/router.ts, secretsCrypto.ts, firebaseAuth.ts, scopeNormalize.ts, lightspeedHttp.ts, syncRun.ts, tokenStore.ts |
| mailbox-secret-settings | repo ahead: enforceCompanyAccess authz; serverKeys base64 SA; firebaseAuth back-compat; secretsCrypto trailing-newline only | mailbox-secret-settings/index.ts, firebaseAuth.ts, secretsCrypto.ts, serverKeys.ts |
| mapal-one-k | repo ahead: serverKeys base64 SA, firebaseAuth simplified; secretsCrypto CRLF/LF | firebaseAuth.ts, serverKeys.ts, secretsCrypto.ts |
| marketman-k | repo ahead on 2 shared; secretsCrypto CRLF/LF | firebaseAuth.ts, serverKeys.ts, secretsCrypto.ts |
| oauth-disconnect | repo ahead: company-access authz; firebaseAuth header-only; serverKeys base64 SA | oauth-disconnect/index.ts, firebaseAuth.ts, serverKeys.ts |
| oauth-google | repo ahead: authenticated `op=begin` + HMAC-signed state (oauthState.ts/authz.ts); serverKeys base64 SA | oauth-google/index.ts, serverKeys.ts |
| oauth-google-calendar | repo ahead: authenticated `begin` + signed-state verify; serverKeys base64 SA | oauth-google-calendar/index.ts, serverKeys.ts |
| oauth-outlook | index identical; serverKeys base64 SA only | serverKeys.ts |
| oauth-status | repo ahead: enforceCompanyAccess authz; firebaseAuth header-only; serverKeys base64 SA | oauth-status/index.ts, firebaseAuth.ts, serverKeys.ts |
| rekki-k | repo ahead on 2 shared; secretsCrypto CRLF/LF | firebaseAuth.ts, serverKeys.ts |
| rota-generate | **6/7 differ; LIVE is AHEAD on the rota engine** (configurable dayParts/roles, min-days-off/hours, contracts); repo ahead only on the 2 shared auth files | rota-generate/index.ts, firebaseAuth.ts, serverKeys.ts, config.ts, helpers.ts, demand.ts |
| square-k | **7 differ; LIVE is MORE hardened** — live encrypts Square secrets/tokens at rest + verifies webhook HMAC; repo falls back to SERVER_KEYS defaults + plaintext secrets; secretsCrypto CRLF/LF | serverKeys.ts, square-k/router.ts, secretsCrypto.ts, firebaseAuth.ts, square-k/adminOps.ts, square-k/tokenStore.ts, square-k/webhook.ts |
| stock-order-email | index/mailbox identical; serverKeys base64 SA; firebaseAuth back-compat; secretsCrypto CRLF/LF | firebaseAuth.ts, secretsCrypto.ts, serverKeys.ts |
| storage-upload | repo ahead: company-access authz (authz.ts); firebaseAuth header-only + LF; serverKeys base64 SA | storage-upload/index.ts, firebaseAuth.ts, serverKeys.ts |
| vitamojo-k | index identical; repo ahead on 2 shared; secretsCrypto CRLF/LF | firebaseAuth.ts, serverKeys.ts, secretsCrypto.ts |
| web-push-send | repo ahead: adds authz layer (Firebase ID-token verify + service-role detection, staged via OPS_AUTHZ_ENFORCE) | web-push-send/index.ts |

### Identical to live

_(none — 0 functions are byte-identical to live)_

### _shared reconciliation needed

The pulled functions bundled these `_shared` files that **differ from the repo** (staged only, repo left untouched — repo is intentionally newer/hardened):

| _shared file | Pulled by | Bundle vs repo | Resolution |
|---|---|---|---|
| `_shared/firebaseAuth.ts` | assistant-gateway, stripe-terminal | Bundle is OLDER (Authorization back-compat fallback in `getFirebaseBearerToken`); repo is hardened (header-only, returns null) | **Keep repo** |
| `_shared/serverKeys.ts` | assistant-gateway, stripe-terminal | Bundle is OLDER (raw `JSON.parse`, has top-level lightspeed + square clientId/secret/redirectUri); repo adds `resolveFirebaseServiceAccountJson` (base64 SA), `parseJsonSecret`/`jsonSecret.ts`, `stripeTerminal.resolveSecret`, `square.webhookNotificationUrl` | **Keep repo** |
| `_shared/secretsCrypto.ts` | stripe-terminal | Identical content; bundle CRLF vs repo LF only | **Keep repo (no real change)** |

All other bundled `_shared` deps (auth-email's 6 deps, stripe-terminal's `lightspeed-k/authz.ts`) are **byte-identical** to the repo. No `_shared` file needs creating; none should be overwritten from the live bundle.

### How to use this

The standing rule is to **re-fetch the live source for any function before editing or redeploying it**, because every audited function has drifted from the repo (0 are byte-identical to live). The 3 newly pulled functions (assistant-gateway, auth-email, stripe-terminal) plus public-admin-profile are now reconciled into the repo and safe to work from. For the 32 drifted functions, pay special attention to the ones where **live is ahead on real logic** — `analytics-usage` (84 vs 12 tables), `rota-generate` (richer rota engine), `square-k` (encrypted secrets + webhook HMAC), `admin-social` (full social engine vs repo stub), and `bug-report-autoreply`/`hr-secure-data` (live predates/breaks authz) — since blindly deploying the repo copy would regress live behavior or security. For the rest, the repo is generally ahead on auth hardening (header-only token extraction, base64 service-account support, per-path/company authz), so refresh, merge the live logic, then re-apply the repo's hardening before redeploying.


---

## Verified Findings (direct code inspection — 2026-06-17)

These three claims were verified by reading the actual LIVE source vs the REPO source (not agent summaries):

### 1. hr-secure-data — CONFIRMED live vulnerability (HIGH)
- **Live** `assertCompanyAccess(uid, companyId)` queries `company_permissions`; on empty result OR error it just `return`s → it **never throws/denies**. The handler `await`s it and proceeds. => Any authenticated Firebase user can read/write **any company's** `employees` and `payroll_runs` by supplying any `companyId` in `hrPath`. Cross-tenant HR/payroll/PII exposure.
- **Repo** fixes the bug: imports `_shared/authz.ts`, `assertCompanyAccess` calls `userHasCompanyAccess` (super-admin / `company_user_memberships` / creator). BUT it is **staged behind `OPS_AUTHZ_ENFORCE`** (`AUTHZ_MODE`): default `"log"` computes + logs would-be denials but **still allows**; only `"on"` returns 403.
- **To actually close the hole:** deploy the repo's `hr-secure-data` + `_shared/authz.ts`, then set `OPS_AUTHZ_ENFORCE=on` after impact analysis (the var is project-wide).

### 2. square-k / lightspeed-k — CONFIRMED live is MORE secure; do NOT deploy repo
- `square-k/webhook.ts`: **live** computes + constant-time-compares the Square HMAC and 403s on mismatch; **repo** only checks the signature header is present (stubbed; "Full HMAC verification can be added...").
- `square-k/tokenStore.ts` & `lightspeed-k/tokenStore.ts`: **live** `encryptSecret(access_token/refresh_token)` (AES-GCM via `EDGE_SECRETS_MASTER_KEY`); **repo** writes them plaintext and falls back to `SERVER_KEYS.{square,lightspeed}` defaults. The repo ships `_shared/secretsCrypto.ts` but the connectors never import it.
- => Deploying the repo's `square-k`/`lightspeed-k` would regress production (plaintext secrets + unverified Square webhook). Reconcile these by pulling LIVE into the repo.

### 3. Divergent lineages
Repo `main` = undeployed hardening lineage; production = a different lineage with its own hardening + business logic not in the repo. Production is almost certainly deployed from a different source than this snapshot — the canonical deploy source needs to be identified.
