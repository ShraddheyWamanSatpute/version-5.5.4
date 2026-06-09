/**
 * Canonical OAuth scopes for Lightspeed Restaurant (K-Series) sync.
 * Keep in sync with `supabase/functions/lightspeed-k/scopeNormalize.ts`.
 */
export const LIGHTSPEED_K_DEFAULT_SCOPES = "items orders-api financial-api offline_access"

/** Known Lightspeed Restaurant (K-Series) OAuth scopes for UI multiselect. */
export const LIGHTSPEED_K_KNOWN_SCOPES = [
  "items",
  "orders-api",
  "financial-api",
  "offline_access",
  "staff-api",
  "propertymanagement",
  "reservations-api",
  "id-cards",
] as const

const BASE_SCOPES = LIGHTSPEED_K_DEFAULT_SCOPES.split(/\s+/).filter(Boolean)

export function parseLightspeedKOauthScopeList(raw: string): string[] {
  return normalizeLightspeedKOauthScopes(raw).split(/\s+/).filter(Boolean)
}

export function lightspeedKOauthScopesToString(scopes: string[]): string {
  return normalizeLightspeedKOauthScopes(scopes.join(" "))
}

export function normalizeLightspeedKOauthScopes(raw: string): string {
  const MAX = 512
  const trimmed = String(raw ?? "").trim().slice(0, MAX)
  const parts = trimmed.length ? trimmed.split(/\s+/).filter(Boolean) : []
  const seen = new Set<string>()
  const ordered: string[] = []
  const add = (t: string) => {
    const k = t.toLowerCase()
    if (seen.has(k)) return
    seen.add(k)
    ordered.push(t)
  }
  for (const t of BASE_SCOPES) add(t)
  for (const t of parts) add(t)
  return ordered.join(" ")
}
