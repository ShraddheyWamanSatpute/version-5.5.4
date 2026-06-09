// Admin now uses Supabase for DB/storage and keeps Firebase for Auth only.
// We keep a small RTDB-compat shim so existing admin code can migrate incrementally
// without pulling in firebase/database at all.

import { auth, app } from "../../firebase/config"
import type { User } from "firebase/auth"
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut,
} from "firebase/auth"
import { useAuthState } from "react-firebase-hooks/auth"

import { adminGet, adminPush, adminRemove, adminRootUpdate, adminSet, adminSubscribe } from "../../frontend/shared/adminStore"
import { listUnderPrefix, subscribeUnderPrefix } from "../../frontend/shared/adminCollection"

export { auth, app }
export type { User }
export { useAuthState, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, sendEmailVerification, signOut }

// ---------------------------------------------------------------------------
// Minimal RTDB API compatibility layer (path-based)
// ---------------------------------------------------------------------------

export type DatabaseReference = { path: string }
export const db: null = null

export function ref(_db: any, path?: string): DatabaseReference {
  const p = String(path ?? "").trim().replace(/^\/+/, "").replace(/\/+$/, "")
  return { path: p }
}

function itemsToMap(items: Array<{ id: string; value: any }>): Record<string, any> {
  const out: Record<string, any> = {}
  for (const { id, value } of items) out[id] = value
  return out
}

/**
 * RTDB-compat read.
 *
 * Returns the value stored exactly at `r.path` when present. If the path has no
 * direct value but Supabase has child collection rows under it (e.g. saved via
 * `setCollectionItem` to `<path>/items/{id}`), returns a `{ [id]: value }` map
 * so legacy callers that expect the RTDB tree shape keep working.
 */
export async function get(r: DatabaseReference): Promise<{ exists: () => boolean; val: () => any }> {
  const exact = await adminGet(r.path)
  if (exact !== null && typeof exact !== "undefined") {
    return { exists: () => true, val: () => exact }
  }
  try {
    const items = await listUnderPrefix(r.path)
    if (items.length) {
      const map = itemsToMap(items)
      return { exists: () => true, val: () => map }
    }
  } catch {
    // ignore
  }
  return { exists: () => false, val: () => null }
}

export function onValue(
  r: DatabaseReference,
  cb: (snap: { exists: () => boolean; val: () => any }) => void,
  // Optional error callback to match Firebase's real `onValue` signature.
  // Currently unused — the Supabase-backed admin stores swallow errors and
  // emit `null` snapshots — but kept so existing call sites type-check.
  _onError?: (error: Error) => void,
): () => void {
  let exactValue: any = null
  let hasExactValue = false
  let collectionItems: Array<{ id: string; value: any }> = []
  let exactInitialReceived = false
  let prefixInitialReceived = false

  const emit = () => {
    // Wait until both initial reads have arrived to avoid a transient empty value
    // wiping out collection items (or vice versa) on first paint.
    if (!exactInitialReceived || !prefixInitialReceived) return
    if (hasExactValue) {
      cb({ exists: () => exactValue !== null, val: () => exactValue })
      return
    }
    if (collectionItems.length > 0) {
      const map = itemsToMap(collectionItems)
      cb({ exists: () => true, val: () => map })
      return
    }
    cb({ exists: () => false, val: () => null })
  }

  const offExact = adminSubscribe(r.path, (v) => {
    exactValue = v
    hasExactValue = v !== null && typeof v !== "undefined"
    exactInitialReceived = true
    emit()
  })
  const offPrefix = subscribeUnderPrefix(r.path, (items) => {
    collectionItems = items
    prefixInitialReceived = true
    emit()
  })

  return () => {
    offExact()
    offPrefix()
  }
}

export async function set(r: DatabaseReference, value: any): Promise<void> {
  return adminSet(r.path, value)
}

export async function remove(r: DatabaseReference): Promise<void> {
  return adminRemove(r.path)
}

export async function update(r: DatabaseReference, value: any): Promise<void> {
  // update(ref(db), { "a/b": 1, "c/d": null }) is used for multi-path root updates
  if (!r.path) return adminRootUpdate(value || {})

  const current = (await adminGet(r.path)) || {}
  const next = typeof current === "object" && current ? { ...(current as any), ...(value || {}) } : value
  return adminSet(r.path, next)
}

export type ThenableReference = DatabaseReference & { key: string }

/**
 * RTDB compatibility: `push(ref)` returns a new reference immediately (not a Promise).
 * If you pass a value, we persist it asynchronously.
 */
export function push(r: DatabaseReference, value?: any): ThenableReference {
  const key = adminPushId()
  const path = r.path ? `${r.path}/${key}` : key
  if (typeof value !== "undefined") {
    // fire-and-forget to match RTDB behavior (callers usually `await set()` anyway)
    void adminSet(path, value)
  }
  return { path, key }
}

function adminPushId(): string {
  return `${Date.now()}_${crypto.randomUUID().replace(/-/g, "")}`
}

