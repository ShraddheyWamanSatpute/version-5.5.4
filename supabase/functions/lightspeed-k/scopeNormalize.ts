/**
 * Canonical OAuth scopes for Lightspeed Restaurant (K-Series) sync.
 * Keep in sync with `app/frontend/constants/lightspeedK.ts`.
 */
export const LIGHTSPEED_K_DEFAULT_SCOPES = "items orders-api financial-api offline_access"

const BASE_SCOPES = LIGHTSPEED_K_DEFAULT_SCOPES.split(/\s+/).filter(Boolean)

/**
 * Normalizes scope string: trims, length cap, dedupes case-insensitively, always includes base scopes required for sync + refresh.
 */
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
