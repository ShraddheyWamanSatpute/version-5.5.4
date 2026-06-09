// Shared authorization helpers for Edge Functions.
//
// Background: these functions run with the Supabase service-role key, which
// bypasses RLS. Authentication (Firebase ID token) only proves *who* the caller
// is; it does NOT prove they may act within a given company. Company-scope
// authorization therefore has to be enforced in code. This module centralizes
// the small, pure, unit-testable pieces of that logic plus one reusable
// "does this user have access to this company" check.
//
// Rollout is staged via the OPS_AUTHZ_ENFORCE env var so enforcement can be
// turned on without a code change:
//   - "log"  (default): compute the decision and console.warn would-be denials,
//             but ALLOW the request (no behavior change — safe to deploy).
//   - "on"   : enforce (throw "Forbidden" on denial).
//   - "off"  : skip the checks entirely.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2"

export type AuthzMode = "on" | "log" | "off"

/** Read the staged-rollout enforcement mode. Defaults to "log" (compute + log, allow). */
export function readAuthzMode(getEnv: (k: string) => string | undefined): AuthzMode {
  const raw = String(getEnv("OPS_AUTHZ_ENFORCE") || "log").trim().toLowerCase()
  if (raw === "on" || raw === "enforce" || raw === "true" || raw === "1") return "on"
  if (raw === "off" || raw === "disabled" || raw === "false" || raw === "0") return "off"
  return "log"
}

/** First non-empty, trimmed string among the candidates, else null. */
export function firstCompanyId(...candidates: Array<unknown>): string | null {
  for (const c of candidates) {
    if (c == null) continue
    const s = String(c).trim()
    if (s) return s
  }
  return null
}

/**
 * True when the request targets the caller's OWN per-user record (login bootstrap:
 * own profile / personal settings / preferences / memberships / notifications),
 * which must never be blocked by company-scope gating.
 *
 * IMPORTANT: self-scope only applies when NO company scope is present. If a
 * companyId is resolvable from the request, the company gate takes precedence —
 * this prevents a `userId=<self>&basePath=<victim company>` bypass.
 */
export function isSelfUserScoped(opts: {
  uid: string
  companyId: string | null
  requestUserId?: string | null
  rowId?: string | null
  userScopedTable?: boolean
}): boolean {
  if (opts.companyId) return false
  const uid = String(opts.uid || "").trim()
  if (!uid) return false
  const ru = String(opts.requestUserId || "").trim()
  if (ru && ru === uid) return true
  if (opts.userScopedTable) {
    const rid = String(opts.rowId || "").trim()
    if (rid && rid === uid) return true
  }
  return false
}

/**
 * Pure: is a `site_invites` row currently usable for `companyId`?
 * Usable = same company, not expired, and status is empty/"pending".
 */
export function isSiteInviteUsable(
  row: { company_id?: unknown; expires_at?: unknown; status?: unknown } | null | undefined,
  companyId: string,
  nowMs: number,
): boolean {
  if (!row || !companyId) return false
  if (String(row.company_id || "") !== companyId) return false
  const exp = Number(row.expires_at || 0)
  if (exp && exp <= nowMs) return false
  const status = String(row.status || "").toLowerCase()
  if (status && status !== "pending") return false
  return true
}

/**
 * Pure: is an `employee_join_codes` row currently usable for `companyId`?
 * Usable = same company, not revoked, not expired.
 */
export function isEmployeeJoinCodeUsable(
  row: { company_id?: unknown; expires_at?: unknown; revoked?: unknown } | null | undefined,
  companyId: string,
  nowMs: number,
): boolean {
  if (!row || !companyId) return false
  if (String(row.company_id || "") !== companyId) return false
  if (row.revoked) return false
  const exp = Number(row.expires_at || 0)
  if (exp && exp <= nowMs) return false
  return true
}

/** Recognizes Postgres/PostgREST "table does not exist" style errors. */
export function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  const e = error as { message?: unknown; code?: unknown }
  const msg = String(e.message || "").toLowerCase()
  const code = String(e.code || "")
  return (
    msg.includes("not find the table") ||
    (msg.includes("relation") && msg.includes("does not exist")) ||
    code === "PGRST205" ||
    code === "42P01"
  )
}

/**
 * Whether `uid` may act within `companyId`.
 *
 * Allowed when ANY of:
 *  - platform super-admin / active integration-staff (integration_staff_users),
 *  - a membership row exists (company_user_memberships),
 *  - the user created the company (companies.created_by).
 *
 * Missing-table errors are treated as "table absent" (skipped) so partial /
 * migration-window schemas don't hard-fail the check.
 */
export async function userHasCompanyAccess(
  supabase: SupabaseClient,
  uid: string,
  companyId: string,
  opts?: { allowCreator?: boolean; isMissingTable?: (e: unknown) => boolean },
): Promise<boolean> {
  if (!uid || !companyId) return false
  const missing = opts?.isMissingTable ?? isMissingTableError

  {
    const { data, error } = await supabase
      .from("integration_staff_users")
      .select("is_super_admin,staff_active")
      .eq("user_uid", uid)
      .maybeSingle()
    if (error && !missing(error)) throw error
    if (data && ((data as Record<string, unknown>).is_super_admin || (data as Record<string, unknown>).staff_active)) {
      return true
    }
  }

  {
    const { data, error } = await supabase
      .from("company_user_memberships")
      .select("company_id")
      .eq("company_id", companyId)
      .eq("user_id", uid)
      .limit(1)
    if (error && !missing(error)) throw error
    if (Array.isArray(data) && data.length > 0) return true
  }

  if (opts?.allowCreator !== false) {
    const { data, error } = await supabase
      .from("companies")
      .select("created_by")
      .eq("id", companyId)
      .maybeSingle()
    if (error && !missing(error)) throw error
    if (data && (data as Record<string, unknown>).created_by === uid) return true
  }

  return false
}

/**
 * Company-scope gate for standalone edge functions (mirrors ops-router's
 * enforceCompanyScope). Honors `mode`:
 *  - "off": no-op.
 *  - "log": compute; on would-be denial console.warn but ALLOW (no behavior change).
 *  - "on" : throw a 403 "Forbidden" on denial.
 * The caller resolves `companyId` from its own request shape.
 */
export async function enforceCompanyAccess(
  supabase: SupabaseClient,
  uid: string,
  companyId: string | null | undefined,
  mode: AuthzMode,
  ctx: string,
): Promise<void> {
  if (mode === "off") return
  if (!companyId) {
    console.warn(`authz: unscoped request (no companyId) uid=${uid} ${ctx}`)
    return
  }
  let allowed = false
  try {
    allowed = await userHasCompanyAccess(supabase, uid, companyId)
  } catch (e) {
    if (mode === "on") throw e
    console.warn(
      `authz: check error (allowing in log mode) uid=${uid} companyId=${companyId} ${ctx}: ${e instanceof Error ? e.message : String(e)}`,
    )
    return
  }
  if (allowed) return
  if (mode === "on") {
    console.warn(`authz DENY uid=${uid} companyId=${companyId} ${ctx}`)
    const err = new Error("Forbidden") as Error & { status?: number }
    err.status = 403
    throw err
  }
  console.warn(`authz WOULD-DENY uid=${uid} companyId=${companyId} ${ctx}`)
}

/** True if `uid` is a platform super-admin or active integration staff. */
export async function userIsPlatformAdmin(
  supabase: SupabaseClient,
  uid: string,
): Promise<boolean> {
  if (!uid) return false
  const { data, error } = await supabase
    .from("integration_staff_users")
    .select("is_super_admin,staff_active")
    .eq("user_uid", uid)
    .maybeSingle()
  if (error && !isMissingTableError(error)) throw error
  return Boolean(
    data &&
      ((data as Record<string, unknown>).is_super_admin ||
        (data as Record<string, unknown>).staff_active),
  )
}

/** Platform-admin gate (for admin/cron-style operations). Honors `mode`. */
export async function enforcePlatformAdmin(
  supabase: SupabaseClient,
  uid: string,
  mode: AuthzMode,
  ctx: string,
): Promise<void> {
  if (mode === "off") return
  let ok = false
  try {
    ok = await userIsPlatformAdmin(supabase, uid)
  } catch (e) {
    if (mode === "on") throw e
    console.warn(
      `authz: admin-check error (allowing in log mode) uid=${uid} ${ctx}: ${e instanceof Error ? e.message : String(e)}`,
    )
    return
  }
  if (ok) return
  if (mode === "on") {
    console.warn(`authz DENY (not platform admin) uid=${uid} ${ctx}`)
    const err = new Error("Forbidden") as Error & { status?: number }
    err.status = 403
    throw err
  }
  console.warn(`authz WOULD-DENY (not platform admin) uid=${uid} ${ctx}`)
}
