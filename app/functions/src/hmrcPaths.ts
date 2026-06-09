export type HMRCLevel = "company" | "site" | "subsite"

export function getHMRCSettingsPath(params: {
  companyId: string
  siteId?: string | null
  subsiteId?: string | null
  level: HMRCLevel
}): string {
  const { companyId, siteId, subsiteId, level } = params
  if (level === "subsite" && siteId && subsiteId) {
    return `companies/${companyId}/sites/${siteId}/subsites/${subsiteId}/data/company/hmrcSettings`
  }
  if (level === "site" && siteId) {
    return `companies/${companyId}/sites/${siteId}/data/company/hmrcSettings`
  }
  return `companies/${companyId}/data/company/hmrcSettings`
}

export function getHMRCSecretsPath(params: {
  companyId: string
  siteId?: string | null
  subsiteId?: string | null
  level: HMRCLevel
}): string {
  const { companyId, siteId, subsiteId, level } = params
  if (level === "subsite" && siteId && subsiteId) {
    return `companies/${companyId}/sites/${siteId}/subsites/${subsiteId}/data/company/hmrcSecrets`
  }
  if (level === "site" && siteId) {
    return `companies/${companyId}/sites/${siteId}/data/company/hmrcSecrets`
  }
  return `companies/${companyId}/data/company/hmrcSecrets`
}
