/**
 * Company access via Postgres (Supabase REST), replacing RTDB
 * users/{uid}/companies/{companyId} checks in Cloud Functions.
 */

function restConfig(): { baseUrl: string; headers: Record<string, string> } {
  const baseUrl = String(process.env.SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "")
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim()
  if (!baseUrl || !key) {
    throw Object.assign(new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY"), { status: 500 })
  }
  return {
    baseUrl,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
  }
}

export async function restGetRows(pathAndQuery: string): Promise<any[]> {
  const { baseUrl, headers } = restConfig()
  const res = await fetch(`${baseUrl}/rest/v1/${pathAndQuery}`, { method: "GET", headers })
  const text = await res.text().catch(() => "")
  if (!res.ok) {
    throw Object.assign(new Error(text || `Supabase REST ${res.status}`), { status: 502 })
  }
  return text ? (JSON.parse(text) as any[]) : []
}

export async function restPatch(pathAndQuery: string, patch: Record<string, unknown>): Promise<void> {
  const { baseUrl, headers } = restConfig()
  const res = await fetch(`${baseUrl}/rest/v1/${pathAndQuery}`, {
    method: "PATCH",
    headers: { ...headers, Prefer: "return=minimal" },
    body: JSON.stringify(patch),
  })
  const text = await res.text().catch(() => "")
  if (!res.ok) {
    throw Object.assign(new Error(text || `Supabase REST PATCH ${res.status}`), { status: 502 })
  }
}

export async function restPost(pathOnly: string, body: Record<string, unknown>): Promise<void> {
  const { baseUrl, headers } = restConfig()
  const res = await fetch(`${baseUrl}/rest/v1/${pathOnly}`, {
    method: "POST",
    headers: { ...headers, Prefer: "return=minimal" },
    body: JSON.stringify(body),
  })
  const text = await res.text().catch(() => "")
  if (!res.ok) {
    throw Object.assign(new Error(text || `Supabase REST POST ${res.status}`), { status: 502 })
  }
}

/** POST with merge on unique constraint (e.g. composite PK upsert). */
export async function restUpsertMerge(table: string, onConflictColumnsCsv: string, row: Record<string, unknown>): Promise<void> {
  const { baseUrl, headers } = restConfig()
  const q = `?on_conflict=${encodeURIComponent(onConflictColumnsCsv)}`
  const res = await fetch(`${baseUrl}/rest/v1/${table}${q}`, {
    method: "POST",
    headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(row),
  })
  const text = await res.text().catch(() => "")
  if (!res.ok) {
    throw Object.assign(new Error(text || `Supabase REST UPSERT ${res.status}`), { status: 502 })
  }
}

/** Distinct company IDs the user belongs to (Postgres source of truth for membership listing). */
export async function listUserMembershipCompanyIds(uid: string): Promise<string[]> {
  if (!uid) return []
  const params = new URLSearchParams({
    select: "company_id",
    user_id: `eq.${uid}`,
  })
  const rows = await restGetRows(`company_user_memberships?${params.toString()}`)
  const ids = new Set<string>()
  for (const r of rows || []) {
    const id = String((r as any)?.company_id ?? "").trim()
    if (id) ids.add(id)
  }
  return [...ids]
}

/** True if this user has a row in company_user_memberships for the company. */
export async function hasCompanyMembership(uid: string, companyId: string): Promise<boolean> {
  if (!uid || !companyId) return false
  const params = new URLSearchParams({
    select: "company_id",
    company_id: `eq.${companyId}`,
    user_id: `eq.${uid}`,
    limit: "1",
  })
  const rows = await restGetRows(`company_user_memberships?${params.toString()}`)
  return Array.isArray(rows) && rows.length > 0
}

export async function assertCompanyMembership(uid: string, companyId: string): Promise<void> {
  const ok = await hasCompanyMembership(uid, companyId)
  if (!ok) throw Object.assign(new Error("Forbidden"), { status: 403 })
}

/** Role column from memberships, if present. */
export async function getCompanyMembershipRole(uid: string, companyId: string): Promise<string | undefined> {
  if (!uid || !companyId) return undefined
  const params = new URLSearchParams({
    select: "role,data",
    company_id: `eq.${companyId}`,
    user_id: `eq.${uid}`,
    limit: "1",
  })
  const rows = await restGetRows(`company_user_memberships?${params.toString()}`)
  const row = Array.isArray(rows) && rows[0] ? rows[0] : null
  if (!row) return undefined
  const d = row.data && typeof row.data === "object" ? row.data : {}
  const accountRole = (d as any).accountRole ?? (d as any).account_role
  if (typeof accountRole === "string" && accountRole.trim()) return accountRole.trim()
  if (typeof row.role === "string" && row.role.trim()) return row.role.trim()
  const r = (d as any).role ?? (d as any).userPermission ?? (d as any).user_permission
  return typeof r === "string" && r.trim() ? r.trim() : undefined
}

export async function userSharesCompany(actorUid: string, targetUid: string): Promise<boolean> {
  if (actorUid === targetUid) return true

  async function idsFor(uid: string): Promise<Set<string>> {
    const params = new URLSearchParams({
      select: "company_id",
      user_id: `eq.${uid}`,
    })
    const rows = await restGetRows(`company_user_memberships?${params.toString()}`)
    const set = new Set<string>()
    for (const row of rows || []) {
      const id = row?.company_id != null ? String(row.company_id) : ""
      if (id) set.add(id)
    }
    return set
  }

  const [actor, target] = await Promise.all([idsFor(actorUid), idsFor(targetUid)])
  for (const id of target) {
    if (actor.has(id)) return true
  }
  return false
}

/** Row from integration_staff_users (Firebase uid in user_uid). */
export type IntegrationStaffRecord = {
  is_super_admin: boolean
  staff_active: boolean
  staff_payload: Record<string, unknown>
}

/** Load integration staff row, or null. Used instead of RTDB users/{uid} for ops / integrations gates. */
export async function getIntegrationStaffRecord(uid: string): Promise<IntegrationStaffRecord | null> {
  if (!uid) return null
  const params = new URLSearchParams({
    select: "is_super_admin,staff_active,staff_payload",
    user_uid: `eq.${uid}`,
    limit: "1",
  })
  try {
    const rows = await restGetRows(`integration_staff_users?${params.toString()}`)
    const raw = Array.isArray(rows) && rows[0] ? rows[0] : null
    if (!raw) return null
    const sp =
      raw.staff_payload && typeof raw.staff_payload === "object" ? (raw.staff_payload as Record<string, unknown>) : {}
    return {
      is_super_admin: Boolean(raw.is_super_admin),
      staff_active: Boolean(raw.staff_active),
      staff_payload: sp,
    }
  } catch {
    return null
  }
}

/** Upserts integration_staff_users (primary key user_uid). Used when admin staff RTDB profiles are written. */
export async function upsertIntegrationStaffUser(input: {
  user_uid: string
  is_super_admin?: boolean
  staff_active?: boolean
  staff_payload?: Record<string, unknown>
}): Promise<void> {
  const uid = String(input.user_uid || "").trim()
  if (!uid) return
  const { baseUrl, headers } = restConfig()
  const row = {
    user_uid: uid,
    is_super_admin: Boolean(input.is_super_admin),
    staff_active: Boolean(input.staff_active),
    staff_payload: input.staff_payload && typeof input.staff_payload === "object" ? input.staff_payload : {},
  }
  const res = await fetch(`${baseUrl}/rest/v1/integration_staff_users?on_conflict=user_uid`, {
    method: "POST",
    headers: {
      ...headers,
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify(row),
  })
  const text = await res.text().catch(() => "")
  if (!res.ok) {
    throw Object.assign(new Error(text || `Supabase REST upsert ${res.status}`), { status: 502 })
  }
}

function hasIntegrationsPageFromPayload(staffPayload: Record<string, unknown>): boolean {
  const adminStaff = staffPayload?.adminStaff as Record<string, unknown> | undefined
  if (adminStaff && typeof adminStaff === "object") {
    if ((adminStaff as any).active === false) return false
    const pages =
      (adminStaff as any).pages ??
      (adminStaff as any).permissions?.pages ??
      (adminStaff as any).permissions
    if (Array.isArray(pages)) return pages.includes("integrations")
    if (pages && typeof pages === "object") {
      const v = (pages as any).integrations
      if (typeof v === "boolean") return v
      if (v && typeof v === "object" && typeof (v as any).view === "boolean") return Boolean((v as any).view)
    }
  }
  return false
}

/** Platform operator mirrored in Postgres: super-admin or any active integration_staff_users row (replaces loose RTDB isAdmin/adminStaff.active for migration paths). */
export async function hasIntegrationStaffElevatedAccess(uid: string): Promise<boolean> {
  const row = await getIntegrationStaffRecord(uid)
  if (!row) return false
  if (row.is_super_admin) return true
  return Boolean(row.staff_active)
}

/** Mirrors Edge function integration_staff_users gate (Firebase uid in user_uid). */
export async function isIntegrationsSupportActor(uid: string): Promise<boolean> {
  const row = await getIntegrationStaffRecord(uid)
  if (!row) return false
  if (row.is_super_admin) return true
  if (row.staff_active && hasIntegrationsPageFromPayload(row.staff_payload)) return true
  return false
}

/** Global integrations/support actor OR member of company (Lightspeed OAuth, etc.). */
export async function assertCompanyMemberOrIntegrationsSupport(uid: string, companyId: string): Promise<void> {
  if (await isIntegrationsSupportActor(uid)) return
  await assertCompanyMembership(uid, companyId)
}

/** For callable routes that previously used RTDB global admin + company membership (HMRC, mailbox, etc.). */
export async function membershipWithPlatformSupport(
  uid: string,
  companyId: string,
): Promise<{ role?: string; isAdmin: boolean; isAdminStaff: boolean }> {
  const role = await getCompanyMembershipRole(uid, companyId)
  if (await isIntegrationsSupportActor(uid)) return { role, isAdmin: true, isAdminStaff: true }
  if (await hasCompanyMembership(uid, companyId)) return { role, isAdmin: false, isAdminStaff: false }
  const err = new Error("Forbidden")
  ;(err as any).status = 403
  throw err
}
