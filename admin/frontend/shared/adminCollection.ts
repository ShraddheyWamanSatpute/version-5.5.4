/**
 * Admin collection helpers — direct Supabase `admin_kv` access.
 * Firebase Auth only; no RTDB, no admin-kv edge function required.
 */
import { adminSupabase } from "../../backend/services/Supabase"
import { adminGet, adminListPrefix, adminRemove, adminSet, onAdminKvChange } from "./adminStore"

export type AdminKvRow = {
  path: string
  value: any
  updated_at?: number
  created_at?: number
}

export type AdminCollectionItem = { id: string; value: any }

function normalizePath(path: string): string {
  return String(path || "")
    .trim()
    .replace(/^\/+/, "")
    .replace(/\/+$/, "")
}

function directChildId(prefix: string, fullPath: string): string | null {
  const p = normalizePath(prefix)
  const fp = normalizePath(fullPath)
  if (!fp.startsWith(`${p}/`)) return null
  const rest = fp.slice(p.length + 1)
  if (!rest || rest.includes("/")) return null
  return rest
}

/** List rows under a prefix (flat children, `…/items/{id}`, or nested object at prefix). */
export async function listUnderPrefix(prefix: string): Promise<AdminCollectionItem[]> {
  const p = normalizePath(prefix)

  const itemsPrefix = `${p}/items`
  const itemRows = await adminListPrefix(itemsPrefix)
  if (itemRows.length) {
    return itemRows
      .map((row) => {
        const id = row.path.split("/").pop() || ""
        return id ? { id, value: row.value } : null
      })
      .filter((x): x is AdminCollectionItem => Boolean(x))
  }

  const flatRows = await adminListPrefix(p)
  const direct = flatRows
    .map((row) => {
      const id = directChildId(p, row.path)
      return id ? { id, value: row.value } : null
    })
    .filter((x): x is AdminCollectionItem => Boolean(x))
  if (direct.length) return direct

  const nested = await adminGet(p)
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    return Object.entries(nested).map(([id, value]) => ({ id, value }))
  }
  return []
}

export function collectionItemPath(prefix: string, id: string): string {
  const p = normalizePath(prefix)
  return `${p}/items/${id}`
}

/** Upsert one collection document (canonical `…/items/{id}` path). */
export async function setCollectionItem(prefix: string, id: string, value: any): Promise<void> {
  await adminSet(collectionItemPath(prefix, id), value)
}

export async function removeCollectionItem(prefix: string, id: string): Promise<void> {
  await adminRemove(collectionItemPath(prefix, id))
}

let collectionSubscribeSeq = 0

/** Live subscription for a collection prefix (reloads on any matching admin_kv change). */
export function subscribeUnderPrefix(prefix: string, onItems: (items: AdminCollectionItem[]) => void): () => void {
  const p = normalizePath(prefix)
  const itemsPrefix = `${p}/items`
  let unsubscribed = false

  const emit = async () => {
    if (unsubscribed) return
    try {
      onItems(await listUnderPrefix(p))
    } catch {
      if (!unsubscribed) onItems([])
    }
  }

  void emit()

  const sb = adminSupabase()
  const channelName = `admin_kv_prefix:${p}:${++collectionSubscribeSeq}`
  const channel = sb
    .channel(channelName)
    .on("postgres_changes", { event: "*", schema: "public", table: "admin_kv" }, (payload: any) => {
      const path = String(payload?.new?.path || payload?.old?.path || "")
      if (
        path.startsWith(`${itemsPrefix}/`) ||
        path === itemsPrefix ||
        path.startsWith(`${p}/`) ||
        path === p
      ) {
        void emit()
      }
    })
    .subscribe()

  const offLocal = onAdminKvChange((changed) => {
    if (
      changed.startsWith(`${itemsPrefix}/`) ||
      changed === itemsPrefix ||
      changed.startsWith(`${p}/`) ||
      changed === p
    ) {
      void emit()
    }
  })

  return () => {
    unsubscribed = true
    offLocal()
    void sb.removeChannel(channel)
  }
}
