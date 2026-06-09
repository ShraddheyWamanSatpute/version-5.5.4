export { LIGHTSPEED_K_DEFAULT_SCOPES, normalizeLightspeedKOauthScopes } from "./scopeNormalize.ts"

export const K_OPERATOR_TABLE = "lightspeed_k_operator_oauth"
export const POS_OAUTH_TABLE = "pos_oauth_tokens"
export const POS_SETTINGS_TABLE = "pos_integration_settings"

export function operatorOAuthDocId(companyId: string, siteId?: string, subsiteId?: string): string {
  return `${String(companyId).trim()}__${String(siteId || "default").trim()}__${String(subsiteId || "default").trim()}`
}

export function tokenDocId(companyId: string, siteId?: string, subsiteId?: string): string {
  const s = siteId || "default"
  const ss = subsiteId || "default"
  return `${companyId}_${s}_${ss}_lightspeedk`
}

export function normalizeSite(siteId?: string, subsiteId?: string): { site?: string; subsite?: string } {
  const s = String(siteId ?? "").trim()
  const ss = String(subsiteId ?? "").trim()
  return {
    site: !s || s === "default" ? undefined : s,
    subsite: !ss || ss === "default" ? undefined : ss,
  }
}

export function lightspeedPosRowMeta(companyId: string, siteId?: string, subsiteId?: string) {
  const { site, subsite } = normalizeSite(siteId, subsiteId)
  const idSid = site || "company"
  const idSsid = subsite || "none"
  return {
    rowId: `lightspeed:${String(companyId).trim()}:${idSid}:${idSsid}`,
    company_id: String(companyId).trim(),
    site_id: site ?? null,
    subsite_id: subsite ?? null,
  }
}
