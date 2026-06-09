import { SERVER_KEYS } from "./serverKeys.ts"

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function b64(bytes: Uint8Array): string {
  let s = ""
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}

function b64ToBytes(s: string): Uint8Array {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function keyFromMaster(): Promise<CryptoKey> {
  const raw = SERVER_KEYS.secrets.masterKey
  // Accept either base64 or raw string; normalize to 32 bytes via SHA-256.
  let bytes: Uint8Array
  try {
    bytes = b64ToBytes(raw)
  } catch {
    bytes = encoder.encode(raw)
  }
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
  return await crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"])
}

export async function encryptSecret(plaintext: string): Promise<string> {
  const key = await keyFromMaster()
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = encoder.encode(String(plaintext))
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data))
  // Format: v1:<b64(iv)>:<b64(cipher)>
  return `v1:${b64(iv)}:${b64(cipher)}`
}

export async function decryptSecret(blob: string): Promise<string> {
  const s = String(blob || "").trim()
  if (!s) return ""
  const parts = s.split(":")
  if (parts.length !== 3 || parts[0] !== "v1") throw new Error("Unknown secret format")
  const iv = b64ToBytes(parts[1])
  const cipher = b64ToBytes(parts[2])
  const key = await keyFromMaster()
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher)
  return decoder.decode(plain)
}

