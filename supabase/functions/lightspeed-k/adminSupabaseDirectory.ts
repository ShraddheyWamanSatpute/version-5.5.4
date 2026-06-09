import type { SupabaseClient } from "npm:@supabase/supabase-js@2"

export async function listCompaniesFromSupabase(supabase: SupabaseClient): Promise<Array<{ id: string; name: string }>> {
  const ids = new Set<string>()

  const collect = (rows: Array<{ company_id?: string }> | null) => {
    for (const r of rows || []) {
      const id = String(r?.company_id || "").trim()
      if (id) ids.add(id)
    }
  }

  {
    const { data, error } = await supabase.from("company_sites").select("company_id")
    if (error) throw new Error(error.message)
    collect(data as any)
  }
  {
    const { data, error } = await supabase.from("company_user_memberships").select("company_id")
    if (error) throw new Error(error.message)
    collect(data as any)
  }
  {
    const { data, error } = await supabase.from("company_subsites").select("company_id")
    if (error) throw new Error(error.message)
    collect(data as any)
  }

  const sorted = [...ids].sort((a, b) => a.localeCompare(b))
  const nameMap = new Map<string, string>()
  if (sorted.length) {
    const { data: dir, error: dErr } = await supabase.from("companies_directory").select("id, display_name").in("id", sorted)
    if (dErr) throw new Error(dErr.message)
    for (const r of dir || []) {
      const id = String((r as any).id || "").trim()
      if (!id) continue
      nameMap.set(id, String((r as any).display_name || id))
    }
  }

  return sorted.map((id) => ({ id, name: nameMap.get(id) || id }))
}

export async function listSitesFromSupabase(
  supabase: SupabaseClient,
  companyId: string,
): Promise<Array<{ id: string; name: string }>> {
  const { data, error } = await supabase.from("company_sites").select("id, payload").eq("company_id", companyId)
  if (error) throw new Error(error.message)
  const sites = (data || []).map((row: any) => {
    const p = row.payload && typeof row.payload === "object" ? row.payload : {}
    return {
      id: String(row.id),
      name: String((p as any).name || (p as any).siteName || row.id),
    }
  })
  sites.sort((a, b) => a.name.localeCompare(b.name))
  return sites
}

export async function listSubsitesFromSupabase(
  supabase: SupabaseClient,
  companyId: string,
  siteId: string,
): Promise<Array<{ id: string; name: string }>> {
  const { data, error } = await supabase.from("company_subsites").select("id, payload").eq("company_id", companyId).eq(
    "site_id",
    siteId,
  )
  if (error) throw new Error(error.message)
  const subsites = (data || []).map((row: any) => {
    const p = row.payload && typeof row.payload === "object" ? row.payload : {}
    return {
      id: String(row.id),
      name: String((p as any).name || (p as any).subsiteName || row.id),
    }
  })
  subsites.sort((a, b) => a.name.localeCompare(b.name))
  return subsites
}
