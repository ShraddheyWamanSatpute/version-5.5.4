import { adminSupabase } from "../../backend/services/Supabase"

export type AdminStoreValue = any

function nowMs(): number {
  return Date.now()
}

function normalizePath(path: string): string {
  const p = String(path || "").trim()
  if (!p) throw new Error("Missing admin store path")
  return p.replace(/^\/+/, "").replace(/\/+$/, "")
}

export function generateId(): string {
  // RTDB push IDs are sortable-ish; we just need uniqueness.
  return `${Date.now()}_${crypto.randomUUID().replace(/-/g, "")}`
}

export async function adminGet(path: string): Promise<AdminStoreValue | null> {
  const p = normalizePath(path)
  const sb = adminSupabase()
  const { data, error } = await sb.from("admin_kv").select("value").eq("path", p).maybeSingle()
  if (error) throw error
  return (data?.value ?? null) as any
}

export async function adminSet(path: string, value: AdminStoreValue): Promise<void> {
  const p = normalizePath(path)
  const sb = adminSupabase()
  const row = { path: p, value: value ?? null, updated_at: nowMs() }
  if (value === null || typeof value === "undefined") {
    const { error } = await sb.from("admin_kv").delete().eq("path", p)
    if (error) throw error
    notifyAdminKvChange(p)
    return
  }
  const { error } = await sb.from("admin_kv").upsert(row, { onConflict: "path" })
  if (error) throw error
  notifyAdminKvChange(p)
}

export async function adminRootUpdate(updates: Record<string, any>): Promise<void> {
  const sb = adminSupabase()
  const entries = Object.entries(updates || {})
  if (!entries.length) return

  // Apply sequentially; keeps logic simple and mirrors RTDB semantics.
  for (const [rawPath, v] of entries) {
    const p = normalizePath(rawPath)
    if (v === null || typeof v === "undefined") {
      const { error } = await sb.from("admin_kv").delete().eq("path", p)
      if (error) throw error
      notifyAdminKvChange(p)
      continue
    }
    const { error } = await sb.from("admin_kv").upsert({ path: p, value: v, updated_at: nowMs() }, { onConflict: "path" })
    if (error) throw error
    notifyAdminKvChange(p)
  }
}

export async function adminPush(prefixPath: string, value?: AdminStoreValue): Promise<{ key: string }> {
  const id = generateId()
  const p = `${normalizePath(prefixPath)}/${id}`
  if (typeof value !== "undefined") await adminSet(p, value)
  return { key: id }
}

export async function adminRemove(path: string): Promise<void> {
  return adminSet(path, null)
}

export type AdminKvRow = {
  path: string
  value: any
  updated_at?: number
  created_at?: number
}

export async function adminListPrefix(prefix: string): Promise<AdminKvRow[]> {
  const p = normalizePath(prefix)
  const sb = adminSupabase()
  const { data, error } = await sb
    .from("admin_kv")
    .select("path,value,updated_at,created_at")
    .like("path", `${p}%`)
  if (error) throw error
  return Array.isArray(data) ? (data as AdminKvRow[]) : []
}

// In-process change bus so that writes from this client refresh local
// subscribers immediately, even if the Supabase realtime publication does
// not include `admin_kv` (or the WebSocket is briefly disconnected).
type AdminKvChangeListener = (path: string) => void
const adminKvLocalListeners = new Set<AdminKvChangeListener>()

export function notifyAdminKvChange(path: string): void {
  const p = normalizePath(path)
  for (const listener of Array.from(adminKvLocalListeners)) {
    try {
      listener(p)
    } catch {
      // ignore listener errors
    }
  }
}

export function onAdminKvChange(listener: AdminKvChangeListener): () => void {
  adminKvLocalListeners.add(listener)
  return () => {
    adminKvLocalListeners.delete(listener)
  }
}

let adminKvSubscribeSeq = 0

export function adminSubscribe(path: string, onValue: (value: AdminStoreValue | null) => void): () => void {
  const p = normalizePath(path)
  const sb = adminSupabase()

  let unsubscribed = false
  adminGet(p)
    .then((v) => {
      if (!unsubscribed) onValue(v)
    })
    .catch(() => {
      if (!unsubscribed) onValue(null)
    })

  const channelName = `admin_kv:${p}:${++adminKvSubscribeSeq}`
  const channel = sb
    .channel(channelName)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "admin_kv", filter: `path=eq.${p}` },
      (payload: any) => {
        if (unsubscribed) return
        if (payload.eventType === "DELETE") onValue(null)
        else onValue(payload?.new?.value ?? null)
      },
    )
    .subscribe()

  const offLocal = onAdminKvChange((changed) => {
    if (unsubscribed) return
    if (changed !== p) return
    adminGet(p)
      .then((v) => {
        if (!unsubscribed) onValue(v)
      })
      .catch(() => {
        // ignore
      })
  })

  return () => {
    unsubscribed = true
    offLocal()
    void sb.removeChannel(channel)
  }
}

