import { createClient } from "npm:@supabase/supabase-js@2"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import { SERVER_KEYS, requireEnv, getEnv } from "../_shared/serverKeys.ts"
import { readAuthzMode, enforceCompanyAccess, enforcePlatformAdmin } from "../_shared/authz.ts"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-firebase-authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
}

const supabaseAdmin = createClient(
  SERVER_KEYS.supabase.url,
  SERVER_KEYS.supabase.serviceRoleKey,
)

function googleClientId(): string {
  return requireEnv("GOOGLE_OAUTH_CLIENT_ID")
}
function googleClientSecret(): string {
  return requireEnv("GOOGLE_OAUTH_CLIENT_SECRET")
}

async function refreshAccessToken(refreshToken: string): Promise<{
  access_token: string
  expires_in?: number
  scope?: string
  token_type?: string
}> {
  const body = new URLSearchParams({
    client_id: googleClientId(),
    client_secret: googleClientSecret(),
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  })
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  })
  const text = await res.text().catch(() => "")
  const payload = text ? JSON.parse(text) : {}
  if (!res.ok) throw new Error(payload?.error_description || payload?.error || `Token refresh failed (${res.status})`)
  const at = String(payload?.access_token || "").trim()
  if (!at) throw new Error("Missing refreshed access_token")
  return payload
}

async function getGoogleCalendarAccessToken(tokenId: string): Promise<{ accessToken: string }> {
  const { data: tok, error } = await supabaseAdmin.from("oauth_tokens").select("*").eq("id", tokenId).maybeSingle()
  if (error) throw error
  if (!tok) throw new Error("Calendar OAuth not connected")

  let accessToken = String((tok as any)?.access_token || "").trim()
  const refreshToken = String((tok as any)?.refresh_token || "").trim()
  const expiresAt = typeof (tok as any)?.expires_at === "number" ? Number((tok as any).expires_at) : null
  const now = Date.now()

  if ((!accessToken || (expiresAt && expiresAt <= now + 30_000)) && refreshToken) {
    const refreshed = await refreshAccessToken(refreshToken)
    accessToken = String(refreshed.access_token || "").trim()
    const nextExpiresAt = typeof refreshed.expires_in === "number" ? now + refreshed.expires_in * 1000 : null
    await supabaseAdmin.from("oauth_tokens").update({
      access_token: accessToken,
      token_type: refreshed.token_type || (tok as any)?.token_type || null,
      scope: refreshed.scope || (tok as any)?.scope || null,
      expires_at: nextExpiresAt,
      updated_at: now,
      last_used_at: now,
    }).eq("id", tokenId)
  }

  if (!accessToken) throw new Error("Missing calendar access token; reconnect")
  await supabaseAdmin.from("oauth_tokens").update({ last_used_at: now, updated_at: now }).eq("id", tokenId)
  return { accessToken }
}

async function gcalFetch(accessToken: string, url: string, init?: RequestInit): Promise<any> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  })
  const text = await res.text().catch(() => "")
  const payload = text ? JSON.parse(text) : null
  if (!res.ok) {
    const msg = payload?.error?.message || `Google Calendar API failed (${res.status})`
    throw new Error(msg)
  }
  return payload
}

type Action = "listCalendars" | "listEvents" | "upsertEvent" | "deleteEvent"

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)

  try {
    const token = getFirebaseBearerToken(req)
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401)
    const user = await verifyFirebaseIdToken(token, { projectId: SERVER_KEYS.firebase.projectId })

    const raw = await req.json().catch(() => ({}))
    const data = raw && typeof raw === "object" && "data" in raw ? (raw as any).data : raw
    const action = String((data as any)?.action || "").trim() as Action
    const provider = String((data as any)?.provider || "google").trim()
    if (provider !== "google") return json({ success: false, error: "Only google provider is supported" }, 400)

    const companyId = String((data as any)?.company_id || (data as any)?.companyId || "admin").trim() || "admin"
    const siteId = String((data as any)?.site_id || (data as any)?.siteId || "default").trim() || "default"
    const subsiteId = String((data as any)?.subsite_id || (data as any)?.subsiteId || "default").trim() || "default"
    const tokenId = `${companyId}_${siteId}_${subsiteId}_google_calendar`

    // `companyId` defaults to the platform-level "admin" calendar; otherwise it
    // is a real company and the caller must belong to it.
    const authzMode = readAuthzMode(getEnv)
    if (companyId === "admin") {
      await enforcePlatformAdmin(supabaseAdmin, user.uid, authzMode, "calendar-api admin")
    } else {
      await enforceCompanyAccess(supabaseAdmin, user.uid, companyId, authzMode, `calendar-api ${action}`)
    }

    const { accessToken } = await getGoogleCalendarAccessToken(tokenId)

    if (action === "listCalendars") {
      const payload = await gcalFetch(accessToken, "https://www.googleapis.com/calendar/v3/users/me/calendarList")
      const items = Array.isArray(payload?.items) ? payload.items : []
      const calendars = items.map((c: any) => ({
        id: String(c?.id || ""),
        name: String(c?.summary || c?.id || ""),
        primary: Boolean(c?.primary),
      })).filter((c: any) => c.id)
      return json({ success: true, calendars })
    }

    if (action === "listEvents") {
      const calendarId = String((data as any)?.calendar_id || (data as any)?.calendarId || "").trim()
      if (!calendarId) return json({ success: false, error: "calendar_id is required" }, 400)
      const timeMin = String((data as any)?.timeMin || "").trim()
      const timeMax = String((data as any)?.timeMax || "").trim()
      const u = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`)
      u.searchParams.set("singleEvents", "true")
      u.searchParams.set("orderBy", "startTime")
      u.searchParams.set("maxResults", "2500")
      if (timeMin) u.searchParams.set("timeMin", timeMin)
      if (timeMax) u.searchParams.set("timeMax", timeMax)
      const payload = await gcalFetch(accessToken, u.toString(), { method: "GET" })
      const items = Array.isArray(payload?.items) ? payload.items : []
      return json({ success: true, events: items })
    }

    if (action === "upsertEvent") {
      const calendarId = String((data as any)?.calendar_id || (data as any)?.calendarId || "").trim()
      const event = (data as any)?.event && typeof (data as any).event === "object" ? (data as any).event : null
      if (!calendarId || !event) return json({ success: false, error: "calendar_id and event are required" }, 400)
      const eventId = String((event as any)?.id || "").trim()

      if (eventId) {
        const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`
        const payload = await gcalFetch(accessToken, url, { method: "PATCH", body: JSON.stringify(event) })
        return json({ success: true, event: payload })
      }

      const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`
      const payload = await gcalFetch(accessToken, url, { method: "POST", body: JSON.stringify(event) })
      return json({ success: true, event: payload })
    }

    if (action === "deleteEvent") {
      const calendarId = String((data as any)?.calendar_id || (data as any)?.calendarId || "").trim()
      const eventId = String((data as any)?.event_id || (data as any)?.eventId || "").trim()
      if (!calendarId || !eventId) return json({ success: false, error: "calendar_id and event_id are required" }, 400)
      const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`
      await gcalFetch(accessToken, url, { method: "DELETE" })
      return json({ success: true })
    }

    return json({ success: false, error: "Unknown action" }, 400)
  } catch (e) {
    const status =
      (e as { status?: number })?.status === 403 ||
      (e instanceof Error && e.message === "Forbidden")
        ? 403
        : 500
    return json({ success: false, error: e instanceof Error ? e.message : String(e) }, status)
  }
})

