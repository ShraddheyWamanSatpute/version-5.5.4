import { getAuth } from "firebase/auth"
import { APP_KEYS } from "../../backend/config/keys"

/**
 * Base URL for the opsRouter HTTPS function.
 */
export function opsBaseUrl(): string {
  const root = String(APP_KEYS.supabase.url || "").trim().replace(/\/+$/, "")
  if (!root) throw new Error("Missing Supabase URL")
  return `${root}/functions/v1/ops-router`
}

async function authHeaders(init?: HeadersInit): Promise<Record<string, string>> {
  const auth = getAuth()
  const token = await auth.currentUser?.getIdToken(true)
  if (!token) throw new Error("Not authenticated")

  const anonKey = String(APP_KEYS.supabase.anonKey || "").trim()
  if (!anonKey) throw new Error("Missing Supabase anon key")

  const headers = new Headers(init)
  headers.set("Authorization", `Bearer ${anonKey}`)
  headers.set("apikey", anonKey)
  headers.set("X-Firebase-Authorization", `Bearer ${token}`)

  const out: Record<string, string> = {}
  headers.forEach((value, key) => {
    out[key] = value
  })
  return out
}

async function parseResponse(res: Response): Promise<any> {
  const text = await res.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

export async function authedFetch(path: string, init?: RequestInit) {
  const headers = await authHeaders(init?.headers)
  const res = await fetch(`${opsBaseUrl()}${path}`, {
    ...init,
    headers: {
      ...headers,
      "Content-Type": "application/json",
    },
  })
  const data = await parseResponse(res)
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`)
  return data
}

export async function authedBlobFetch(path: string, init?: RequestInit) {
  const headers = await authHeaders(init?.headers)
  const res = await fetch(`${opsBaseUrl()}${path}`, {
    ...init,
    headers,
  })
  if (!res.ok) {
    const data = await parseResponse(res)
    throw new Error(data?.error || `Request failed (${res.status})`)
  }
  return {
    blob: await res.blob(),
    contentDisposition: res.headers.get("content-disposition") || "",
    contentType: res.headers.get("content-type") || "",
  }
}
