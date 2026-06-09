import type { SupabaseClient } from "npm:@supabase/supabase-js@2"

function hasIntegrationsPageFromPayload(staffPayload: Record<string, unknown>): boolean {
  const adminStaff = staffPayload?.adminStaff as Record<string, unknown> | undefined
  if (adminStaff && typeof adminStaff === "object") {
    if (Boolean((adminStaff as any).active) === false) return false
    const pages = (adminStaff as any).pages ?? (adminStaff as any).permissions?.pages ?? (adminStaff as any).permissions
    if (Array.isArray(pages)) return pages.includes("integrations")
    if (pages && typeof pages === "object") {
      const v = (pages as any).integrations
      if (typeof v === "boolean") return v
      if (v && typeof v === "object" && typeof (v as any).view === "boolean") return Boolean((v as any).view)
    }
  }
  return false
}

export async function requireCompanyMembership(
  supabase: SupabaseClient,
  uid: string,
  companyId: string,
): Promise<void> {
  const { data, error } = await supabase
    .from("company_user_memberships")
    .select("company_id")
    .eq("company_id", companyId)
    .eq("user_id", uid)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (data) return
  const err = new Error("Forbidden")
  ;(err as any).status = 403
  throw err
}

async function loadIntegrationStaff(
  supabase: SupabaseClient,
  uid: string,
): Promise<{ is_super_admin: boolean; staff_active: boolean; staff_payload: Record<string, unknown> } | null> {
  const { data, error } = await supabase.from("integration_staff_users").select("*").eq("user_uid", uid).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  return {
    is_super_admin: Boolean((data as any).is_super_admin),
    staff_active: Boolean((data as any).staff_active),
    staff_payload: ((data as any).staff_payload && typeof (data as any).staff_payload === "object")
      ? ((data as any).staff_payload as Record<string, unknown>)
      : {},
  }
}

export async function requireCompanyMemberOrAdminSupport(
  supabase: SupabaseClient,
  uid: string,
  companyId: string,
): Promise<void> {
  const staff = await loadIntegrationStaff(supabase, uid)
  if (staff?.is_super_admin) return
  if (staff?.staff_active && hasIntegrationsPageFromPayload(staff.staff_payload)) return
  await requireCompanyMembership(supabase, uid, companyId)
}

export async function requireIntegrationsActor(supabase: SupabaseClient, uid: string): Promise<void> {
  const staff = await loadIntegrationStaff(supabase, uid)
  if (!staff) {
    const err = new Error(
      "Forbidden: add this Firebase uid to integration_staff_users (is_super_admin or staff with integrations page).",
    )
    ;(err as any).status = 403
    throw err
  }
  if (staff.is_super_admin) return
  if (staff.staff_active && hasIntegrationsPageFromPayload(staff.staff_payload)) return
  const err = new Error("Forbidden")
  ;(err as any).status = 403
  throw err
}
