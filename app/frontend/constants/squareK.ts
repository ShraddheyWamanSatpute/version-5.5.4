/**
 * Canonical OAuth scopes for Square read-only stock + POS sync.
 * Keep in sync with `supabase/functions/square-k/scopeNormalize.ts`.
 */
export const SQUARE_K_DEFAULT_SCOPES =
  "MERCHANT_PROFILE_READ ITEMS_READ INVENTORY_READ ORDERS_READ PAYMENTS_READ"

/** Known Square OAuth scopes for UI multiselect (read + common write scopes for push). */
export const SQUARE_K_KNOWN_SCOPES = [
  "MERCHANT_PROFILE_READ",
  "ITEMS_READ",
  "ITEMS_WRITE",
  "INVENTORY_READ",
  "INVENTORY_WRITE",
  "ORDERS_READ",
  "ORDERS_WRITE",
  "PAYMENTS_READ",
  "PAYMENTS_WRITE",
  "CUSTOMERS_READ",
  "EMPLOYEES_READ",
] as const

const BASE_SCOPES = SQUARE_K_DEFAULT_SCOPES.split(/\s+/).filter(Boolean)

export function parseSquareKOauthScopeList(raw: string): string[] {
  return normalizeSquareKOauthScopes(raw).split(/\s+/).filter(Boolean)
}

export function squareKOauthScopesToString(scopes: string[]): string {
  return normalizeSquareKOauthScopes(scopes.join(" "))
}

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
