import { APP_KEYS } from "../config/keys"
import { auth } from "./Firebase"

type UploadResult = { url: string; path: string; bucket: string }

const getEdgeBaseUrl = (): string => {
  const root = String(APP_KEYS.supabase.url || "").trim().replace(/\/+$/, "")
  if (!root) throw new Error("Missing Supabase URL")
  return `${root}/functions/v1`
}

export async function uploadFile(file: File, folder = "files"): Promise<string> {
  const token = await auth.currentUser?.getIdToken()
  if (!token) throw new Error("Not signed in")

  const form = new FormData()
  form.set("file", file)
  form.set("folder", folder)

  const res = await fetch(`${getEdgeBaseUrl()}/storage-upload`, {
    method: "POST",
    headers: {
      apikey: String(APP_KEYS.supabase.anonKey || ""),
      Authorization: `Bearer ${token}`,
    },
    body: form,
  })

  const payload = await res.json().catch(() => ({}))
  if (!res.ok || payload?.ok === false) {
    throw new Error(payload?.error || `Upload failed (${res.status})`)
  }

  const data = payload as UploadResult & { ok?: boolean }
  if (!data?.url) throw new Error("Upload succeeded but missing URL")
  return data.url
}

