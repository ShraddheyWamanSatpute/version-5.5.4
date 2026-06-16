# 1Stop v5.5.4 — Platform Architecture Overview

*Canonical onboarding doc. Synthesized from 10 file-verified subsystem maps. All paths are relative to the repo root unless noted.*

> Generated 2026-06-16 from a full-repo read. Trust this and `docs/data-layer-coverage.generated.md`
> over the stale `app/backend/migration-report.json` / `psql-verification-report.json` (which show 0% and contradict the live code).

---

## What 1Stop Is

**1Stop** (package `onestop-solutions`, v5.5.4) is a multi-tenant **restaurant/hospitality management SaaS**. A single company (the tenant) runs its operations across modules — **Bookings, POS, Stock/Inventory, HR & Payroll, Finance, Supply, Messenger, Company/tenant admin, Analytics/Dashboards, and an in-app Assistant** — scoped down a company → site → subsite tree. It ships UK-specific compliance (HMRC PAYE RTI payroll submissions), hospitality POS/aggregator integrations (Lightspeed, Square, Deliverect, etc.), an offline LAN bridge for card terminals and receipt printers, and a back-office admin console for running the SaaS business itself.

It is a **multi-app monorepo** that, despite per-app Vite configs, builds and serves as **one SPA on one origin**, split by URL prefix into shells:

| Shell | URL prefix | Entry | Purpose |
|---|---|---|---|
| **main-site** | `/` (default) | `main-site/main.tsx` | Marketing site + lead capture |
| **app** | `/App`, `/Tools` | `app/main.tsx` | The main product |
| **admin** | `/Admin` | `admin/main.tsx` | Internal SaaS back-office console |
| **mobile** | `/Mobile`, `/ESS` | `mobile/main.tsx` | Staff Employee-Self-Service PWA |
| **yourstop** | (alias only) | — | Customer-facing stub, **not built/wired** |
| **pos-hub** | n/a (standalone Node) | `pos-hub/server.mjs` | Offline LAN bridge (port 8787) |

---

## System Architecture (high level)

The platform has **already cut over to Supabase** as the default and only live data provider. Firebase is narrowly scoped to **Auth + Hosting**. The signature pattern of the whole system: **Firebase ID token proves *identity*, Supabase service-role edge functions enforce *authorization* in code** (RLS is essentially not used) — the token rides in a custom `x-firebase-authorization` header so the Supabase gateway doesn't strip it.

```
 ┌─────────────────────────────────────────────────────────────────────┐
 │  ONE SPA  (index.html → /main.tsx, prefix router picks a shell)      │
 │  main-site /   ·  app /App  ·  admin /Admin  ·  mobile /Mobile,/ESS  │
 └───────────────┬──────────────────────────────────┬──────────────────┘
                 │ React context hooks               │ Firebase Auth SDK
                 │ (useStock / usePOS / useCompany…) │ (identity only)
                 ▼                                   ▼
   app/backend/context/<Module>Context  ──────►  Firebase Auth
                 │  imports                         (ID token)
                 ▼
   app/backend/data/<Module>.ts        ← generated facade (15 modules)
                 │  resolveImplementation() via
                 ▼
   app/backend/data/providerRegistry   → "supabase" (firebase branch THROWS)
                 │
                 ▼
   app/backend/providers/supabase/<Module>.ts
                 │  authedDataFetch()  (http.ts)
                 │  + x-firebase-authorization: Bearer <FB id token>
                 │  + Authorization/apikey: <Supabase anon key>
                 ▼
 ┌─────────────────────────────────────────────────────────────────────┐
 │  SUPABASE  (one project)                                             │
 │                                                                     │
 │   ~37 Edge Functions (Deno, run as SERVICE ROLE → bypass RLS)       │
 │     ┌── ops-router  ── generic data gateway (RTDB-path → table)     │
 │     ├── *-k connectors (lightspeed/square/deliverect/…)            │
 │     ├── oauth-*/gmail-send/calendar-api/admin-email (Google/IMAP)   │
 │     ├── hmrc-* (UK PAYE RTI)  ·  rota-generate (local solver)       │
 │     └── admin-* / web-push-send / lead-capture / storage-upload     │
 │         │  verifyFirebaseIdToken() + authz.ts company-scope gate    │
 │         ▼                                                            │
 │   Postgres (~44 migrations, mostly payload-jsonb landing tables)    │
 │   Storage bucket: app-files                                         │
 └─────────────────────────────────────────────────────────────────────┘

   STILL FIREBASE: Auth (Firebase ID tokens) · Hosting (firebase.json, dist/ SPA)
   STILL RTDB:     pos-hub/sync.mjs replays offline queue → RTDB (only writer left)
```

---

## How Data Flows

### A concrete READ — Stock product list
1. A Stock page renders inside `StockContext` (`app/backend/context/StockContext.tsx`). The context builds a **scope string** from `CompanyContext`: `basePath = "companies/<cid>/sites/<sid>/data/stock"`.
2. Context calls `StockDB.fetchStockProducts(basePath)`, imported from `app/backend/data/Stock.ts`.
3. That **generated facade** runs `resolveImplementation("fetchStockProducts")` → `getModuleProvider("Stock")` returns `"supabase"` (the Firebase branch `throw`s) → dispatches to `app/backend/providers/supabase/Stock.ts`.
4. The Supabase provider calls `authedDataFetch("/stock/products?basePath=...")` (`app/backend/providers/supabase/http.ts`). `http.ts` grabs a Firebase ID token (`auth.currentUser.getIdToken()`), resolves `stock/products → stock_products` via its client-side `TABLE_MAP`, and `POST`s to `${SUPABASE_URL}/functions/v1/ops-router/data/stock/products?basePath=...` with `apikey`/`Authorization: Bearer <anonKey>` **plus** `x-firebase-authorization: Bearer <FB id token>`.
5. **`ops-router`** (`supabase/functions/ops-router/index.ts`) calls `verifyFirebaseIdToken()` → `uid`, parses `basePath` → `company_id`, runs `hasCompanyAccess(uid, company_id)` (checks `company_user_memberships`, `companies.created_by`, or platform-admin), then `supabaseAdmin.from("stock_products").select().eq("company_id", cid)` (service role, RLS bypassed) and returns `{ ok:true, rows:[...] }`.
6. The provider `normalizeRecord`s each row (flattens the `payload` jsonb, injects `id`) → typed `StockItem[]` flows back up to the context and UI. (GET errors are swallowed → empty arrays; writes throw.)

### A concrete WRITE
Same chain, but the provider POSTs the mutated record; `ops-router` `upsert`s into the target table keyed by `company_id`/`site_id`/`subsite_id` (or `base_path`). Writes **throw** on failure rather than returning empty. Auth via Firebase ID token is identical.

### A third-party integration's data landing (e.g. Lightspeed sales)
This is a **separate server-driven path** from the data layer:
1. **Connector edge fn** pulls/receives data: `lightspeed-k`/`square-k` (full bespoke OAuth connectors with `router.ts`/`tokenStore.ts`/`syncRun.ts`) or one of the 7 thin connectors (`deliverect-k`, `fourth-k`, `harri-k`, `vitamojo-k`, `rekki-k`, `mapal-one-k`, `marketman-k`) that all delegate to `_shared/hospitalityConnectorRoutes.ts`. Data arrives via `webhook` (HMAC/shared-secret validated, no Firebase auth), server-initiated `pull`, app-pushed `ingest`, or a cron `schedule-tick`.
2. **Mirror tables**: bespoke connectors write dedicated tables (`lightspeed_stock_products`, `lightspeed_pos_bills`, `square_stock_products`, `square_pos_bills`); the 7 generic ones write the universal landing table `integration_mirror_records`, with every run audited in `integration_sync_runs`. Credentials are AES-GCM-encrypted (`_shared/secretsCrypto.ts`, key `EDGE_SECRETS_MASTER_KEY`) in `hospitality_integration_secrets` / `*_operator_oauth` / `pos_oauth_tokens`.
3. **Data layer reads the mirror**: back in `ops-router`, helpers resolve a Lightspeed/Square scope from `basePath` and read `lightspeed_*`/`square_*` tables — so the app surfaces POS-sync output through the **same** `useStock`/`usePOS` → `ops-router` read path as native data. The app never calls the connector functions to read; it only calls them to manage credentials/trigger syncs (`app/frontend/components/stock/hospitalityConnectorClient.ts`).

---

## Subsystem Guide

### App frontend (the product) — `app/`
- Entry `app/main.tsx` (`AppEntry`, `basename="/App"`) → lazy `app/App.tsx`. `RootProviders` picks a provider shell **by pathname** so unrelated areas don't pay boot cost (`/yourstop` = none; `/Login` = Settings only; `/Admin*`/`/Staff*` = `AdminProvider`; default = `CompanyProvider` → `LazyContextProvider`).
- All authenticated routes nest under one guard: `ProtectedRoute` (`app/backend/functions/ProtectedRoute.tsx`, gates on `useSettings().auth.isLoggedIn`) → `MainLayout` (`app/frontend/layouts/MainLayout.tsx`).
- **Per-tenant feature gating** via `getCompanyLayout(companyType)` (`app/frontend/layouts/companyLayout.ts`): `hospitality | supplier | other` toggle Bookings/POS vs Supply modules and sidebar visibility.
- Each module page (`app/frontend/pages/<Module>.tsx`) is a self-contained sub-app of lazy child views; module contexts in `app/backend/context/` are **lazily mounted** by `LazyProviders`/`LazyContextProvider` based on route.
- Pages never call the backend directly — always **page → `use<Module>()` context → `backend/data/<Module>` → provider**.

### Admin console — `admin/`
- Separate Vite build (`/Admin`), heavily reusing `app/`'s auth/theme/Settings. Modules: Dashboard, CRM (+ Client360/Pipeline/Companies/QR/Bug reports), Marketing hub, Tasks/Projects/Notes, Calendar, Integrations, Email, **Viewer** (impersonate any tenant in an iframe), Staff, Analytics, **Ops** (internal DevOps console), Reports, Referrals.
- Its data layer is a **parallel, Supabase-only copy** of the app pattern — `admin/backend/providers/supabase/http.ts` (`authedAdminDataFetch`) hits `ops-router/data/admin{path}`; the firebase registry branch is vestigial (`data/*.ts` re-export supabase directly).
- Auth/permissions via `AdminContext` → `admin-staff-invites` edge fn → `integration_staff_users` (source of truth). Two tiers: **super admin** (`is_super_admin`, all pages) and **per-page-gated internal staff** (`AdminAccess.ts`, `hasAdminPageAccess`).
- ⚠️ **Known gap:** `ops-router`'s `TABLE_MAP` only maps `admin → { profiles: "admin_profiles" }`; the dedicated `admin_notes`/`admin_marketing_events`/`admin_content_*`/`admin_qr_*` tables are **not** mapped, so Admin Notes/Marketing/Content/QR reads resolve to `kind:"unknown"` and return empty stubs — wired in the UI but silently no-op through `ops-router`.

### Mobile / main-site / pos-hub / yourstop
- **mobile/** — Staff ESS PWA (internally `ESS*`; brand "1Stop Mobile"). A thin, **read-mostly skin over the app's contexts** — mounts the app's `SettingsProvider`/`CompanyProvider`/`HRProvider`/etc.; `MobileContext` (`ESSProvider`) only derives/filters HR data already loaded, writes via the app's HR mutators. Firebase Auth only; uploads via `storage-upload`. Has "emulate employee" mode.
- **main-site/** — Marketing SPA, default shell. Lead capture POSTs to `lead-capture` edge fn → `admin_kv` at `public/leads/{uuid}`. Realtime `site_settings` table. Auth/signup context exists but is **not mounted** — the site captures leads but doesn't sign users into the product.
- **pos-hub/** — Standalone Node service (`server.mjs`), **not** in the SPA. Bridges LAN hardware (Dojo PDQ card terminals via `providers/dojo.mjs`, port-9100 receipt printers) and an **offline JSONL queue**. ⚠️ `sync.mjs` is the **only component still writing to Firebase RTDB** (`{basePath}/bills/*`).
- **yourstop/** — Empty customer-facing stub; source-only, compiled into the app bundle via the `@/` alias but **not mounted** anywhere. No backend.

### Data layer & provider registry — `app/backend/data` + `providers/supabase`
- 5 layers: generated facades `data/<Module>.ts` → type-only `providerContracts/<Module>.ts` → real impl `providers/supabase/<Module>.ts` → selector `data/providerRegistry.ts`/`providerTypes.ts` → server `ops-router`.
- 15 modules: Accounting, Bookings, Company, Finance, FinanceAccounting, FinanceJournals, HRs, Location, Messenger, Notifications, POS, Product, Settings, Stock, Supply. Base provider is always `"supabase"`; per-module overrides are disabled whenever base is supabase, so Firebase is unreachable.
- Transport: `authedDataFetch` (`http.ts`) → `ops-router` for almost everything; a few direct `@supabase/supabase-js` `.from(table)` calls (e.g. `providers/supabase/Company.ts` membership deletes). Distinct GoTrue `storageKey`s avoid client collisions. `createPollingSubscription` fakes realtime (RTDB listeners are gone).
- Generated by `scripts/generate-data-layer.cjs` (`data:generate`); audited by `audit-data-layer.cjs` (`data:audit`) → `docs/data-layer-coverage.generated.md` (authoritative: **15/15 app + 7/7 admin at full parity**). Unbacked resources have `null` `TABLE_MAP` entries → reads return empty, writes return `{success:true}` (migration stubs).

### App services & client integrations — `app/backend/services` + `functions`
- `services/Firebase.ts` = **auth only** (DB/Storage/Functions/AI hard-set to `null`). `services/callableProxy.ts` is the central Cloud-Functions replacement: maps logical callable names → edge-fn slugs (`opsRouter`→`ops-router`, `hrListEmployees`→`hr-secure-data`, `hmrc*`→`hmrc-secure-tokens`, `sendEmailWithGmail`→`gmail-send`, etc.) and attaches the Firebase token in `x-firebase-authorization`.
- **AI is currently all local/deterministic**: `AssistantGateway.ts` + `CustomAIService.ts` answer from an analytics snapshot, no LLM calls. Both Vertex paths (`VertexService.ts` disabled-by-throw, `VertexAI.ts` orphaned) are dead. The only real server-side intelligence is `rota-generate` (a **local solver**, despite "AI" naming) behind `functions/RotaAI.ts`.
- **HMRC** (`services/hmrc/*`) and **Lightspeed** (`services/pos-integration/*`) OOP clients make some third-party calls **direct from the browser**; a newer pattern moves credential storage + calls server-side (`hmrc-secure-tokens`, `*-k` connectors).
- PII encryption: `utils/EncryptionService.ts` (AES-256-GCM/PBKDF2) + `services/encryption/SensitiveDataService.ts` (field-level for employees/payroll/company). ⚠️ init keys come from `VITE_*` env, which **are not secret in production builds** — surfaced caveat.

### Edge — hospitality integrations
- 9 `-k` connectors in two tiers: **7 thin** (one shared router `_shared/hospitalityConnectorRoutes.ts`, config-driven, write `integration_mirror_records`) + **2 bespoke** (`lightspeed-k`, `square-k`, full OAuth, dedicated mirror tables, cron `schedule-tick`).
- Shared infra in `_shared/`: `hospitalityCredentialStore.ts` (encrypted creds in `hospitality_integration_secrets`), `hospitalityMirror.ts` (sync runs + mirror records), `hospitalityWebhookValidation.ts` (shared-secret or HMAC), `secretsCrypto.ts`.
- ⚠️ `square-k/webhook.ts` accepts events after only checking the signature header is **present** — HMAC body verification is a stubbed TODO, so any caller can trigger syncs / token-revocation by sending a non-empty `x-square-hmacsha256-signature`.

### Edge — platform / auth / comms
- Universal identity layer `_shared/firebaseAuth.ts` (`verifyFirebaseIdToken` against Google JWKS) + `_shared/authz.ts` (staged company-scope/platform-admin gate via `OPS_AUTHZ_ENFORCE` = `log`|`on`|`off`).
- **OAuth/identity**: `oauth-google` (Gmail, now with authenticated `begin` + signed state), `oauth-google-calendar`, `oauth-outlook` (**stub** — not migrated), `oauth-status`, `oauth-disconnect`. Tokens in `oauth_tokens`, lazy-refreshed on read.
- **Email/calendar**: `gmail-send`, `calendar-api`, `admin-email` (big inbox/outbox — OAuth Gmail + app-password via `nodemailer`/`imapflow`), `hr-employee-invite-email`, `stock-order-email`, `mailbox-secret-settings`.
- **Other**: `web-push-send` (VAPID, recently hardened), `hmrc-secure-tokens`/`hmrc-tests` (UK MTD/RTI), `admin-kv`/`admin-staff-invites`/`admin-social`/`analytics-usage`, `lead-capture` (**public**), `storage-upload`.

### DB schema — `supabase/migrations/` (~44 migrations)
- Dominant shape: `id text PK` + scope cols (`company_id`/`site_id`/`subsite_id`/`base_path`) + `payload jsonb` + `created_at`/`updated_at` as **bigint epoch-ms** — payload-jsonb landing tables mirroring legacy RTDB paths.
- **No central `companies` table is created by migrations** — `companies`, `user_profiles`, `personal_settings`, `preferences` are Firebase-export-seeded out-of-band. Tenancy tables that *are* created: `companies_directory`, `company_user_memberships` (the membership gate), `company_sites`/`company_subsites` (composite PKs), `integration_staff_users` (super-admin gate), `site_invites`/`employee_join_codes`.
- Domains: Admin core/KV, HR/payroll/contracts, rota engine, stock, finance, mailbox/messenger/push, integration OAuth/mirrors/secrets, HMRC, main-site, storage (`app-files` bucket), admin analytics RPCs.

### Firebase legacy
- **Live Firebase surfaces: Auth + Hosting only.** `app/frontend` has **0** `firebase/database` imports. `rtdatabase/*` are 3-line `export * from "../data/<Module>"` shims; the `"firebase"` provider branch throws everywhere.
- One-time migration tooling in `app/backend/scripts/` (canonical: `migrate-all-to-supabase.cjs`); `database.rules.json` is legacy. Stale artifacts (`migration-report.json`, `psql-verification-report.json` showing 0%) **contradict** the live code — do not trust them; trust `docs/data-layer-coverage.generated.md`.

---

## Tenancy, Auth & Security Model

- **Tenant = company** (`text company_id`), with a `company → site → subsite` tree. Active selection lives in React `CompanyContext` (persisted to `localStorage`), serialized into a `basePath` scope string passed on every data call, and parsed back into `company_id`/`site_id`/`subsite_id` by both `http.ts` and `ops-router`. **There is no Postgres tenant claim** — tenancy is application-level.
- **Membership / access**: `company_user_memberships` (composite PK `(company_id, user_id)`; role/department/access_level/assigned sites) is the gate `ops-router.hasCompanyAccess(uid, companyId)` derives authorization from (also accepts `companies.created_by`).
- **Super admin / platform admin**: `integration_staff_users` (PK `user_uid` = Firebase uid; `is_super_admin`, `staff_active`, `staff_payload.adminStaff.pages`). `hasPlatformAdminAccess(uid)` **short-circuits** per-company checks — platform admins see all tenants (drives the admin Viewer). Internal admin staff are gated **per page**.
- **Identity vs authorization**: Firebase Auth issues the ID token (identity, the `uid`); it travels in `x-firebase-authorization` (custom header so the Supabase gateway doesn't 401 on the preflight — also why `supabase/config.toml` sets `verify_jwt=false` for ~32 functions). Every edge fn runs with the **service-role key** (bypasses RLS) and calls `verifyFirebaseIdToken()` then an `authz.ts` gate. Exceptions: `lead-capture` (public), `storage-upload` (token in `Authorization`, not the custom header), connector `webhook` ops (HMAC/shared-secret instead).
- **RLS posture**: **zero `create policy` statements exist anywhere.** Most tables `disable row level security` (service-role-only by design); only a few (`company_sites`, `company_subsites`, `checklist_completions`, `settings_kv`) have RLS *enabled with no policy* → effectively deny-all to anon/authenticated. **All real authorization is in edge-function code**, staged behind `OPS_AUTHZ_ENFORCE` (default `"log"` = warn-but-allow).
- **Recent hardening** (git log): signed+expiring HMAC OAuth `state` (`_shared/oauthState.ts` + authenticated `begin` ops) closing an account-binding hijack; `web-push-send` + `bug-report-autoreply` now require a verified token (browser callers confined to own subscriptions); `ops-router` `enforceDataScope` made `personal_settings`/`preferences` owner-only and locked per-user tables.
- **Open security gaps** (high-confidence, load-bearing):
  - `square-k/webhook.ts` — signature only checked for *presence*; HMAC verify stubbed.
  - `hr-employee-invite-email`, `stock-order-email`, `hmrc-tests` — verify a token but **skip** `enforceCompanyAccess`, so any authenticated user can target an arbitrary `companyId`.
  - `admin-staff-invites` `founderBootstrap` — accepts a hardcoded `"1234"` fallback key.
  - Default `OPS_AUTHZ_ENFORCE="log"` means most scope checks **warn but allow** until flipped to `"on"`.
  - PII encryption keys sourced from `VITE_*` env are **not secret** in shipped browser bundles.

---

## Backend & Supabase: State of Play

**On Supabase (everything data):** all 15 app + 7 admin data modules; ~37 edge functions; ~44 SQL migrations; Storage (`app-files`). **Still Firebase:** Auth (ID tokens) + Hosting (`firebase.json` → `dist/` SPA, two targets `test`→`stop-test-8025f`, `live`→`onestop-f493a`). **Still RTDB:** only `pos-hub/sync.mjs` replaying its offline queue.

**Deploy split:** hosting via `scripts/deploy-firebase-hosting.cjs` (one unified `vite build --config vite.config.root.mjs`, hosting-only — no Functions/DB); Supabase via `scripts/deploy-supabase.cjs` (auto-discovers every `supabase/functions/*/index.ts`, deploys with `--no-verify-jwt` except `lead-capture`; `deploy:db` = `supabase db push`).

**Edge-function inventory (~37), grouped:**
- **Data gateway**: `ops-router` (the ~110KB hub — all app/admin CRUD, RTDB-path→table mapping, the central authz chokepoint).
- **Hospitality connectors**: `lightspeed-k`, `square-k` (bespoke OAuth) + `deliverect-k`, `fourth-k`, `harri-k`, `vitamojo-k`, `rekki-k`, `mapal-one-k`, `marketman-k` (thin/shared).
- **OAuth/identity**: `oauth-google`, `oauth-google-calendar`, `oauth-outlook` (stub), `oauth-status`, `oauth-disconnect`.
- **Email/calendar**: `gmail-send`, `calendar-api`, `admin-email`, `hr-employee-invite-email`, `stock-order-email`, `mailbox-secret-settings`.
- **HR/tax/ops**: `hr-secure-data`, `rota-generate`, `hmrc-secure-tokens`, `hmrc-tests`.
- **Admin/platform/comms**: `admin-kv`, `admin-staff-invites`, `admin-social`, `analytics-usage`, `web-push-send`, `bug-report-autoreply`, `lead-capture`, `storage-upload`.

**Punchlist / most likely surfaces for upcoming backend work:**
1. **Wire admin tables into `ops-router`** — add `admin_notes`/`admin_marketing_events`/`admin_content_*`/`admin_qr_*` to `TABLE_MAP` (currently silent no-ops).
2. **Close the security gaps above** — `square-k` HMAC verify; add `enforceCompanyAccess` to `hr-employee-invite-email`/`stock-order-email`/`hmrc-tests`; remove the `"1234"` founder fallback; flip `OPS_AUTHZ_ENFORCE` from `log`→`on` after validating the warn logs.
3. **Back the migration-stub resources** — many `TABLE_MAP` entries are `null` (e.g. `bookings.waitlist`, `hr.trainings`, `finance.journals`, `pos.discounts`); these need real tables before their features persist.
4. **Integration cron** — no committed self-installing pg_cron; `schedule-tick` jobs (Lightspeed/Square) must be wired in the Supabase dashboard with Vault secrets.
5. **`oauth-outlook`** is a stub — Microsoft Graph/Outlook OAuth is unimplemented.
6. **Decommission legacy Firebase data surface** — remove `rtdatabase/*` shims, `providerContracts/*`, the dead `"firebase"` provider branch, `database.rules.json`; consolidate the redundant migration scripts; regenerate stale `migration-report.json`/`psql-verification-report.json`.
7. **Last cross-app coupling** — `mobile/backend/utils/mobileEmployeeLookup.ts` still directly imports app `Company`/`HRs`.

---

## Map for Future Work — "where do I go to change X"

| Task | Where to go |
|---|---|
| **Add a DB table** | New migration in `supabase/migrations/` (follow the `id text PK` + scope cols + `payload jsonb` + bigint-ms shape; decide RLS — default is `disable row level security`, service-role-only). Then map module/resource → table in `ops-router`'s `TABLE_MAP` **and** the client `TABLE_MAP` in `app/backend/providers/supabase/http.ts`. |
| **Add a data-layer function / module** | Add the export to `app/backend/rtdatabase/<Module>.tsx` (source surface) + implement in `app/backend/providers/supabase/<Module>.ts`, then run `npm run data:generate` (regenerates `data/<Module>.ts` facade + `providerContracts/`). Audit with `npm run data:audit`. New module → register in `data/providerTypes.ts` `DATA_MODULES`. |
| **Change how a module reads/writes** | Edit `app/backend/providers/supabase/<Module>.ts` (the `authedDataFetch` calls) and/or the corresponding handler in `ops-router/index.ts`. The React-facing surface is `app/backend/context/<Module>Context.tsx`. |
| **Add an edge function** | Create `supabase/functions/<name>/index.ts` (it auto-deploys via `deploy-supabase.cjs`). Use `_shared/firebaseAuth.ts` `verifyFirebaseIdToken` + `_shared/authz.ts` for the company/platform gate. Add to `supabase/config.toml` (`verify_jwt=false`) if it reads the custom Firebase header. Wire a client callable name in `app/backend/services/callableProxy.ts` if the app calls it. |
| **Add a third-party (hospitality) integration** | If config-driven: add a `<provider>-k/index.ts` shim delegating to `_shared/hospitalityConnectorRoutes.ts` and add the provider + sections to `PROVIDER_SECTIONS`; data lands in `integration_mirror_records`. If bespoke (OAuth/custom mirror tables): model it on `lightspeed-k`/`square-k` (`router.ts`/`tokenStore.ts`/`*Http.ts`/`syncRun.ts`) + new mirror tables + `ops-router` read helpers. Client trigger UI: `app/frontend/components/stock/hospitalityConnectorClient.ts`. Credentials → `hospitality_integration_secrets` via `_shared/hospitalityCredentialStore.ts`. |
| **Adjust RLS / authorization** | Authorization is **in code, not RLS**. Edit `supabase/functions/_shared/authz.ts` (the gate) and/or the per-function checks; per-user scope lives in `ops-router`'s `enforceDataScope`. To actually enforce, set `OPS_AUTHZ_ENFORCE=on`. Membership data is in `company_user_memberships`; platform-admin status in `integration_staff_users`. |
| **Change auth / login** | Firebase Auth (`app/backend/services/Firebase.ts`, auth-only). Source-of-truth React state: `app/backend/context/SettingsContext.tsx` (`useSettings`). Admin auth: `admin/backend/context/AdminContext.tsx` + `admin-staff-invites` edge fn. |
| **Add a product page/module** | `app/frontend/pages/<Module>.tsx` + child views; register route in `app/App.tsx` (`MainAppContent`); gate via `getCompanyLayout` (`companyLayout.ts`) and `RequirePermission`; add a lazy context in `app/backend/context/` wired through `LazyProviders`. |
| **Change tenant feature gating** | `app/frontend/layouts/companyLayout.ts` (`getCompanyLayout`, `CompanyType` → enabled modules). |
| **Touch the admin console** | `admin/App.tsx` (routes), `admin/frontend/AdminLayout.tsx` (nav), `admin/backend/AdminAccess.ts` (page permissions), `admin/backend/providers/supabase/*` (data). |
| **Change marketing / lead capture** | `main-site/App.tsx` + `main-site/components/LeadForm.tsx` → `lead-capture` edge fn → `admin_kv`. |
| **Touch offline POS / card terminals / printers** | `pos-hub/server.mjs` + `pos-hub/providers/dojo.mjs` + `pos-hub/sync.mjs` (the standalone Node service; still RTDB). |
| **Change the build / shells / routing** | Root `main.tsx` (prefix router `getShellFromPathname`/`canonicalizeShellPath`), `vite.config.root.mjs` (the real prod build), `firebase.json` (hosting rewrites). |
