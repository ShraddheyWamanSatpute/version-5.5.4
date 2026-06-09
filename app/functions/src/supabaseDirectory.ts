/**
 * Company/site/subsite listing for Cloud Functions via Supabase REST (mirrors Edge adminSupabaseDirectory).
 */

import { restGetRows } from "./supabaseMembership"

async function upsertCompaniesFromMembershipTables(ids: Set<string>): Promise<void> {
  const tables = ["company_sites", "company_user_memberships", "company_subsites"] as const
  for (const table of tables) {
    const rows = await restGetRows(`${table}?select=company_id`)
    for (const r of rows || []) {
      const id = String((r as any)?.company_id || "").trim()
      if (id) ids.add(id)
    }
  }
}

function quoteInClauseToken(id: string): string {
  return `"${String(id).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`
}

/** Union of distinct company IDs known to Postgres, with display names from companies_directory where present. */
export async function listAdminIntegrationCompanies(): Promise<Array<{ id: string; name: string }>> {
  const ids = new Set<string>()
  await upsertCompaniesFromMembershipTables(ids)
  const sorted = [...ids].sort((a, b) => a.localeCompare(b))
  const nameMap = new Map<string, string>()
  const chunkSize = 150
  for (let i = 0; i < sorted.length; i += chunkSize) {
    const chunk = sorted.slice(i, i + chunkSize)
    const inClause = `(${chunk.map(quoteInClauseToken).join(",")})`
    const rows = await restGetRows(`companies_directory?select=id,display_name&id=in.${inClause}`)
    for (const r of rows || []) {
      const id = String((r as any)?.id || "").trim()
      if (!id) continue
      nameMap.set(id, String((r as any)?.display_name || id))
    }
  }
  return sorted.map((id) => ({ id, name: nameMap.get(id) || id }))
}

export async function listAdminIntegrationSites(companyId: string): Promise<Array<{ id: string; name: string }>> {
  const cid = String(companyId || "").trim()
  if (!cid) return []
  const rows = await restGetRows(`company_sites?select=id,payload&company_id=eq.${encodeURIComponent(cid)}`)
  const sites = (rows || []).map((row: any) => {
    const p = row.payload && typeof row.payload === "object" ? row.payload : {}
    return {
      id: String(row.id),
      name: String((p as any).name || (p as any).siteName || row.id),
    }
  })
  sites.sort((a, b) => a.name.localeCompare(b.name))
  return sites
}

export async function listAdminIntegrationSubsites(
  companyId: string,
  siteId: string,
): Promise<Array<{ id: string; name: string }>> {
  const cid = String(companyId || "").trim()
  const sid = String(siteId || "").trim()
  if (!cid || !sid) return []
  const rows = await restGetRows(
    `company_subsites?select=id,payload&company_id=eq.${encodeURIComponent(cid)}&site_id=eq.${encodeURIComponent(sid)}`,
  )
  const subsites = (rows || []).map((row: any) => {
    const p = row.payload && typeof row.payload === "object" ? row.payload : {}
    return {
      id: String(row.id),
      name: String((p as any).name || (p as any).subsiteName || row.id),
    }
  })
  subsites.sort((a, b) => a.name.localeCompare(b.name))
  return subsites
}
