type FirebaseJwtHeader = {
  alg?: string
  kid?: string
  typ?: string
  [k: string]: unknown
}

type FirebaseJwtPayload = {
  aud?: string
  iss?: string
  sub?: string
  user_id?: string
  uid?: string
  email?: string
  email_verified?: boolean
  exp?: number
  iat?: number
  auth_time?: number
  firebase?: {
    sign_in_provider?: string
    identities?: Record<string, unknown>
    [k: string]: unknown
  }
  [k: string]: unknown
}

export type VerifiedFirebaseUser = {
  uid: string
  email?: string
  claims: FirebaseJwtPayload
}

export type FirebaseVerifyOptions = {
  projectId: string
  clockSkewSeconds?: number
}

const GOOGLE_JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"

type Jwks = { keys: Array<Record<string, unknown>> }

let jwksCache:
  | {
      fetchedAtMs: number
      maxAgeMs: number
      byKid: Map<string, Record<string, unknown>>
    }
  | undefined

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000)
}

function parseCacheMaxAgeMs(headers: Headers): number {
  const raw = headers.get("cache-control") || headers.get("Cache-Control") || ""
  const m = raw.match(/max-age=(\d+)/i)
  const seconds = m?.[1] ? Number.parseInt(m[1], 10) : NaN
  if (!Number.isFinite(seconds) || seconds <= 0) return 60_000
  return Math.min(24 * 60 * 60_000, seconds * 1000)
}

function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/")
  const pad = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4))
  const b64 = normalized + pad
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

function decodeJson<T>(b64url: string): T {
  const bytes = base64UrlToBytes(b64url)
  const text = new TextDecoder().decode(bytes)
  return JSON.parse(text) as T
}

async function fetchJwks(force = false): Promise<Map<string, Record<string, unknown>>> {
  const cache = jwksCache
  if (!force && cache && Date.now() - cache.fetchedAtMs < cache.maxAgeMs) {
    return cache.byKid
  }

  const res = await fetch(GOOGLE_JWKS_URL, { method: "GET" })
  if (!res.ok) {
    const t = await res.text().catch(() => "")
    throw new Error(`Failed to fetch Firebase JWKS: ${res.status} ${t}`.trim())
  }

  const jwks = (await res.json()) as Jwks
  const byKid = new Map<string, Record<string, unknown>>()
  for (const k of Array.isArray(jwks?.keys) ? jwks.keys : []) {
    const kid = typeof (k as any)?.kid === "string" ? String((k as any).kid) : ""
    if (kid) byKid.set(kid, k)
  }

  jwksCache = {
    fetchedAtMs: Date.now(),
    maxAgeMs: parseCacheMaxAgeMs(res.headers),
    byKid,
  }

  return byKid
}

async function getPublicKeyForKid(kid: string): Promise<CryptoKey> {
  let keys = await fetchJwks(false)
  let jwk = keys.get(kid)
  if (!jwk) {
    keys = await fetchJwks(true)
    jwk = keys.get(kid)
  }
  if (!jwk) throw new Error("Unknown token key id (kid)")

  return await crypto.subtle.importKey(
    "jwk",
    jwk as JsonWebKey,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  )
}

export function getBearerToken(req: Request): string | null {
  const h = req.headers.get("authorization") || req.headers.get("Authorization") || ""
  const m = h.match(/^Bearer\s+(.+)$/i)
  return m?.[1] ? String(m[1]) : null
}

// Supabase Edge gateway expects `Authorization: Bearer <supabase_jwt_or_anon_key>`.
// We keep Firebase auth token in a separate header to avoid gateway 401s.
export function getFirebaseBearerToken(req: Request): string | null {
  const h =
    req.headers.get("x-firebase-authorization") ||
    req.headers.get("X-Firebase-Authorization") ||
    ""
  const m = String(h).match(/^Bearer\s+(.+)$/i)
  return m?.[1] ? String(m[1]) : null
}

export async function verifyFirebaseIdToken(
  token: string,
  opts: FirebaseVerifyOptions,
): Promise<VerifiedFirebaseUser> {
  const projectId = String(opts?.projectId || "").trim()
  if (!projectId) throw new Error("Missing Firebase project id")

  const parts = String(token || "").split(".")
  if (parts.length !== 3) throw new Error("Invalid token")
  const [h64, p64, s64] = parts

  const header = decodeJson<FirebaseJwtHeader>(h64)
  const payload = decodeJson<FirebaseJwtPayload>(p64)

  if (String(header.alg || "") !== "RS256") throw new Error("Unsupported token alg")
  const kid = String(header.kid || "").trim()
  if (!kid) throw new Error("Missing token kid")

  const iss = String(payload.iss || "").trim()
  const aud = String(payload.aud || "").trim()
  const expectedIss = `https://securetoken.google.com/${projectId}`
  if (iss !== expectedIss) throw new Error("Invalid token issuer")
  if (aud !== projectId) throw new Error("Invalid token audience")

  const skew = Number.isFinite(opts.clockSkewSeconds) ? Math.max(0, opts.clockSkewSeconds!) : 60
  const now = nowSeconds()
  const exp = typeof payload.exp === "number" ? payload.exp : 0
  const iat = typeof payload.iat === "number" ? payload.iat : 0
  if (!exp || now - skew >= exp) throw new Error("Token expired")
  if (iat && iat - skew > now) throw new Error("Token used before issued")

  const uid = String(payload.user_id || payload.uid || payload.sub || "").trim()
  if (!uid) throw new Error("Missing uid")

  const key = await getPublicKeyForKid(kid)
  const signingInput = new TextEncoder().encode(`${h64}.${p64}`)
  const sig = base64UrlToBytes(s64)
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, signingInput)
  if (!ok) throw new Error("Invalid token signature")

  const email = typeof payload.email === "string" ? payload.email : undefined
  return { uid, email, claims: payload }
}

