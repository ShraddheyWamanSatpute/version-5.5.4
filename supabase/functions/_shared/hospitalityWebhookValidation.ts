import { getEnv } from "./serverKeys.ts"
import type { HospitalityMirrorProvider } from "./hospitalityMirror.ts"

const PROVIDER_SECRET_ENV: Record<HospitalityMirrorProvider, string> = {
  lightspeed: "LIGHTSPEED_HOSPITALITY_WEBHOOK_SECRET",
  square: "SQUARE_HOSPITALITY_WEBHOOK_SECRET",
  deliverect: "DELIVERECT_WEBHOOK_SECRET",
  fourth: "FOURTH_WEBHOOK_SECRET",
  harri: "HARRI_WEBHOOK_SECRET",
  mapal: "MAPAL_WEBHOOK_SECRET",
  rekki: "REKKI_WEBHOOK_SECRET",
  vitamojo: "VITAMOJO_WEBHOOK_SECRET",
  marketman: "MARKETMAN_WEBHOOK_SECRET",
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let out = 0
  for (let i = 0; i < a.length; i++) out |= a[i]! ^ b[i]!
  return out === 0
}

function normalizeSignature(raw: string): string {
  return String(raw || "").trim().replace(/^sha256=/i, "").replace(/^hmac-sha256=/i, "").toLowerCase()
}

function hexToBytes(hex: string): Uint8Array | null {
  const clean = normalizeSignature(hex)
  if (!/^[0-9a-f]+$/i.test(clean) || clean.length % 2 !== 0) return null
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  return out
}

function b64ToBytes(input: string): Uint8Array | null {
  try {
    const bin = atob(String(input || "").trim())
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

async function hmacSha256(secret: string, rawBody: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)))
}

export function hospitalityWebhookSecretFor(provider: HospitalityMirrorProvider): string {
  return (
    getEnv(PROVIDER_SECRET_ENV[provider]) ||
    getEnv(`${provider.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_WEBHOOK_SECRET`) ||
    getEnv("HOSPITALITY_WEBHOOK_SECRET") ||
    ""
  ).trim()
}

export async function validateHospitalityWebhook(input: {
  provider: HospitalityMirrorProvider
  req: Request
  rawBody: string
  secretOverride?: string
}): Promise<{ ok: true; mode: "shared-secret" | "hmac" } | { ok: false; status: number; error: string }> {
  const secret = (input.secretOverride || hospitalityWebhookSecretFor(input.provider)).trim()
  if (!secret) return { ok: false, status: 503, error: `Missing webhook secret for ${input.provider}` }

  const directSecret = String(
    input.req.headers.get("x-1stop-webhook-secret") ||
      input.req.headers.get("x-webhook-secret") ||
      "",
  ).trim()
  if (directSecret && bytesEqual(new TextEncoder().encode(directSecret), new TextEncoder().encode(secret))) {
    return { ok: true, mode: "shared-secret" }
  }

  const rawSignature = String(
    input.req.headers.get("x-1stop-signature") ||
      input.req.headers.get("x-hub-signature-256") ||
      input.req.headers.get("x-signature") ||
      input.req.headers.get("x-webhook-signature") ||
      "",
  ).trim()
  if (!rawSignature) return { ok: false, status: 401, error: "Missing webhook signature" }

  const expected = await hmacSha256(secret, input.rawBody)
  const provided = hexToBytes(rawSignature) || b64ToBytes(rawSignature)
  if (!provided || !bytesEqual(provided, expected)) {
    return { ok: false, status: 401, error: "Invalid webhook signature" }
  }
  return { ok: true, mode: "hmac" }
}
