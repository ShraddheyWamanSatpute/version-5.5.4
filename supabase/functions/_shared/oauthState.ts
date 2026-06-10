// HMAC-signed OAuth `state` tokens.
//
// The OAuth callback binds a Google account to a company's token slot based on
// the `state`. If `state` is attacker-craftable, anyone can bind THEIR account
// to a VICTIM company (hijacking outbound mail). To prevent that, the authorize
// URL is built by an authenticated `begin` step (which checks company membership)
// that signs the state with a key derived from EDGE_SECRETS_MASTER_KEY. The
// callback then verifies the signature + expiry before trusting the state.
//
// Token format: `<base64url(json)>.<base64url(hmac_sha256)>`.
// (Legacy unsigned states are bare base64url(json) with no ".".)

function b64urlEncodeBytes(bytes: Uint8Array): string {
  let bin = ""
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}

function b64urlEncodeStr(s: string): string {
  return b64urlEncodeBytes(new TextEncoder().encode(s))
}

function b64urlDecodeBytes(s: string): Uint8Array | null {
  try {
    const padded = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)
    const bin = atob(padded)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let out = 0
  for (let i = 0; i < a.length; i++) out |= a[i]! ^ b[i]!
  return out === 0
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  )
}

/** True when `state` is in the signed `<b64>.<sig>` form (vs a legacy bare token). */
export function isSignedOAuthState(state: string): boolean {
  return typeof state === "string" && state.includes(".")
}

/** Sign an OAuth state payload. Adds a nonce + expiry. */
export async function signOAuthState(
  payload: Record<string, unknown>,
  secret: string,
  ttlMs = 600_000,
): Promise<string> {
  const body = { ...payload, nonce: crypto.randomUUID(), exp: Date.now() + Math.max(60_000, ttlMs) }
  const b64 = b64urlEncodeStr(JSON.stringify(body))
  const key = await hmacKey(secret)
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(b64)))
  return `${b64}.${b64urlEncodeBytes(sig)}`
}

/**
 * Verify a signed OAuth state. Returns the decoded payload when the signature is
 * valid and not expired, else null.
 */
export async function verifyOAuthState(
  token: string,
  secret: string,
): Promise<Record<string, unknown> | null> {
  if (!secret) return null
  const dot = token.indexOf(".")
  if (dot <= 0 || dot >= token.length - 1) return null
  const b64 = token.slice(0, dot)
  const provided = b64urlDecodeBytes(token.slice(dot + 1))
  if (!provided) return null
  const key = await hmacKey(secret)
  const expected = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(b64)))
  if (!timingSafeEqual(expected, provided)) return null
  const jsonBytes = b64urlDecodeBytes(b64)
  if (!jsonBytes) return null
  let obj: Record<string, unknown>
  try {
    obj = JSON.parse(new TextDecoder().decode(jsonBytes))
  } catch {
    return null
  }
  if (typeof obj.exp === "number" && obj.exp < Date.now()) return null
  return obj
}
