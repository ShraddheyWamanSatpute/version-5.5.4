import { auth } from "../../services/Firebase"
import { APP_KEYS } from "../../config/keys"

const dataBaseUrl = () => {
  const root = String(APP_KEYS.supabase.url || "").trim().replace(/\/+$/, "")
  if (!root) throw new Error("Missing Supabase URL")
  return `${root}/functions/v1/ops-router/data/admin`
}

const authHeaders = async (init?: HeadersInit): Promise<Record<string, string>> => {
  const token = await auth.currentUser?.getIdToken(true)
  if (!token) throw new Error("Not authenticated")

  const anonKey = String(APP_KEYS.supabase.anonKey || "").trim()
  if (!anonKey) throw new Error("Missing Supabase anon key")

  const headers = new Headers(init)
  // Supabase edge gateway validates Authorization as a Supabase JWT; Firebase ID token goes here.
  headers.set("Authorization", `Bearer ${anonKey}`)
  headers.set("apikey", anonKey)
  headers.set("X-Firebase-Authorization", `Bearer ${token}`)

  const output: Record<string, string> = {}
  headers.forEach((value, key) => {
    output[key] = value
  })
  return output
}

const parseResponse = async (res: Response): Promise<any> => {
  const text = await res.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

export const authedAdminDataFetch = async (path: string, init?: RequestInit) => {
  const headers = await authHeaders(init?.headers)
  const response = await fetch(`${dataBaseUrl()}${path}`, {
    ...init,
    headers: {
      ...headers,
      "Content-Type": "application/json",
    },
  })

  const data = await parseResponse(response)
  if (!response.ok) throw new Error(data?.error || `Request failed (${response.status})`)
  return data
}
