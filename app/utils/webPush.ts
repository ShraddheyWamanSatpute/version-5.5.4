import { supabase } from "../backend/services/Supabase"
import { auth } from "../backend/services/Firebase"

export type PushShell = "app" | "admin" | "mobile"
export type PushSubscriptionContext = {
  shell?: PushShell
  userId?: string | null
  companyId?: string | null
  siteId?: string | null
  subsiteId?: string | null
}

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4)
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/")
  const raw = atob(base64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function getShellFromPathname(pathname: string): PushShell {
  const p = (pathname || "").toLowerCase()
  if (p.startsWith("/admin")) return "admin"
  if (p.startsWith("/mobile") || p.startsWith("/ess")) return "mobile"
  return "app"
}

export function getCurrentPushShell(): PushShell {
  if (typeof window === "undefined") return "app"
  return getShellFromPathname(window.location.pathname)
}

export async function isPushSupported(): Promise<boolean> {
  if (typeof window === "undefined") return false
  const hasSw = "serviceWorker" in navigator
  const hasPush = "PushManager" in window
  const hasNotif = "Notification" in window
  return Boolean(hasSw && hasPush && hasNotif)
}

export async function ensurePushPermission(): Promise<NotificationPermission> {
  if (typeof window === "undefined" || !("Notification" in window)) return "denied"
  if (Notification.permission === "granted" || Notification.permission === "denied") return Notification.permission
  return await Notification.requestPermission()
}

const upsertPushSubscription = async (
  sub: PushSubscription,
  opts?: PushSubscriptionContext,
): Promise<{ ok: boolean; reason?: string }> => {
  const json = sub.toJSON() as any
  const endpoint = String(json?.endpoint || "")
  const p256dh = String(json?.keys?.p256dh || "")
  const auth = String(json?.keys?.auth || "")
  if (!endpoint) return { ok: false, reason: "Missing subscription endpoint." }

  const shell = opts?.shell || getCurrentPushShell()
  const now = Date.now()
  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      shell,
      endpoint,
      p256dh: p256dh || null,
      auth: auth || null,
      user_id: opts?.userId ? String(opts.userId) : null,
      company_id: opts?.companyId ? String(opts.companyId) : null,
      site_id: opts?.siteId ? String(opts.siteId) : null,
      subsite_id: opts?.subsiteId ? String(opts.subsiteId) : null,
      user_agent: typeof navigator !== "undefined" ? navigator.userAgent : null,
      updated_at: now,
      last_seen_at: now,
    },
    { onConflict: "endpoint" },
  )

  if (error) return { ok: false, reason: error.message || "Failed to save push subscription." }
  return { ok: true }
}

export async function syncPushSubscriptionContext(opts?: PushSubscriptionContext): Promise<{
  ok: boolean
  synced?: boolean
  reason?: string
}> {
  if (!(await isPushSupported())) return { ok: false, reason: "Push not supported in this browser." }
  if (typeof window === "undefined" || !("Notification" in window) || Notification.permission !== "granted") {
    return { ok: true, synced: false }
  }

  const reg = await navigator.serviceWorker.ready
  const existing = await reg.pushManager.getSubscription()
  if (!existing) return { ok: true, synced: false }

  const result = await upsertPushSubscription(existing, opts)
  return { ...result, synced: result.ok }
}

export async function ensureDeviceNotifications(opts?: PushSubscriptionContext): Promise<{
  ok: boolean
  subscribed?: boolean
  synced?: boolean
  reason?: string
}> {
  if (!(await isPushSupported())) return { ok: false, reason: "Notifications are not supported in this browser." }
  if (typeof window === "undefined" || !("Notification" in window)) {
    return { ok: false, reason: "Notifications are not supported in this browser." }
  }

  if (Notification.permission === "denied") {
    return { ok: false, reason: "Notifications are blocked for this device." }
  }

  if (Notification.permission === "granted") {
    const synced = await syncPushSubscriptionContext(opts)
    if (synced.synced) return { ...synced, subscribed: true }
  }

  const subscribed = await subscribeToPushAndUpsert(opts)
  return { ...subscribed, subscribed: subscribed.ok }
}

export async function subscribeToPushAndUpsert(opts?: PushSubscriptionContext): Promise<{
  ok: boolean
  reason?: string
}> {
  if (!(await isPushSupported())) return { ok: false, reason: "Push not supported in this browser." }

  const permission = await ensurePushPermission()
  if (permission !== "granted") return { ok: false, reason: "Notifications permission not granted." }

  const publicVapid = String((import.meta as any)?.env?.VITE_WEB_PUSH_VAPID_PUBLIC_KEY || "").trim()
  if (!publicVapid) return { ok: false, reason: "Push notifications are not configured for this build." }

  const reg = await navigator.serviceWorker.ready
  const existing = await reg.pushManager.getSubscription()
  const sub =
    existing ||
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlToUint8Array(publicVapid),
    }))

  return upsertPushSubscription(sub, opts)
}

export async function unsubscribePushAndDelete(): Promise<{ ok: boolean; reason?: string }> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return { ok: false, reason: "No service worker." }

  const reg = await navigator.serviceWorker.ready
  const existing = await reg.pushManager.getSubscription()
  if (!existing) return { ok: true }

  const endpoint = existing.endpoint
  try {
    await existing.unsubscribe()
  } catch {
    // ignore
  }

  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint)
  if (error) return { ok: false, reason: error.message || "Failed to delete push subscription." }
  return { ok: true }
}

export async function sendTestPush(opts: {
  shell?: PushShell
  userId?: string | null
  companyId?: string | null
  siteId?: string | null
  subsiteId?: string | null
  title?: string
  body?: string
  url?: string
}): Promise<{ ok: boolean; reason?: string }> {
  const shell = opts.shell || getCurrentPushShell()
  try {
    let idToken: string | null = null
    try {
      idToken = (await auth.currentUser?.getIdToken()) || null
    } catch {
      idToken = null
    }
    const { data, error } = await supabase.functions.invoke("web-push-send", {
      headers: idToken ? { "x-firebase-authorization": `Bearer ${idToken}` } : undefined,
      body: {
        shell,
        userId: opts.userId || undefined,
        companyId: opts.companyId || undefined,
        siteId: opts.siteId || undefined,
        subsiteId: opts.subsiteId || undefined,
        payload: {
          title: opts.title || `Test notification (${shell})`,
          body: opts.body || "If you can read this, push is working.",
          url: opts.url || (shell === "admin" ? "/Admin" : shell === "mobile" ? "/Mobile" : "/App"),
        },
        limit: 5,
      },
    })
    if (error) return { ok: false, reason: error.message || "Failed to invoke push function." }
    if (data?.ok === false) return { ok: false, reason: data?.error || "Push failed." }
    return { ok: true }
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) }
  }
}
