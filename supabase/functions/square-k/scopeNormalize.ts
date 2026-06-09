/**
 * Canonical OAuth scopes for Square read-only stock + POS sync.
 * Keep in sync with `app/frontend/constants/squareK.ts`.
 */
export const SQUARE_K_DEFAULT_SCOPES =
  "MERCHANT_PROFILE_READ ITEMS_READ INVENTORY_READ ORDERS_READ PAYMENTS_READ"

const BASE_SCOPES = SQUARE_K_DEFAULT_SCOPES.split(/\s+/).filter(Boolean)

export function normalizeSquareKOauthScopes(raw: string): string {
  const MAX = 512
  const trimmed = String(raw ?? "").trim().slice(0, MAX)
  const parts = trimmed.length ? trimmed.split(/\s+/).filter(Boolean) : []
  const seen = new Set<string>()
  const ordered: string[] = []
  const add = (t: string) => {
    const k = t.toUpperCase()
    if (seen.has(k)) return
    seen.add(k)
    ordered.push(t)
  }
  for (const t of BASE_SCOPES) add(t)
  for (const t of parts) add(t)
  return ordered.join(" ")
}
