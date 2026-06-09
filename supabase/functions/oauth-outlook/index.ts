import { getEnv } from "../_shared/serverKeys.ts"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-firebase-authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
}

function redirect(url: string, status: 302 | 303 = 302) {
  return new Response(null, {
    status,
    headers: { ...corsHeaders, Location: url },
  })
}

function resolveFallbackReturn(req: Request): string {
  const u = new URL(req.url)
  const returnUrl = String(u.searchParams.get("return_url") || "").trim()
  if (returnUrl) return returnUrl
  const returnPath = String(u.searchParams.get("return_path") || "/Bookings/Settings").trim()
  const safePath = returnPath.startsWith("/") && !returnPath.startsWith("//") ? returnPath : "/Bookings/Settings"
  const rawOrigin = String(u.searchParams.get("return_origin") || req.headers.get("origin") || req.headers.get("referer") || "").trim()
  try {
    const origin = rawOrigin ? new URL(rawOrigin).origin : ""
    return `${origin}${safePath}`
  } catch {
    return safePath
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "GET") return json({ ok: false, error: "Method not allowed" }, 405)

  // Outlook OAuth migration is pending. Keep the endpoint so SPA routes don't hard-fail.
  // Once implemented, this function should mirror the old Firebase `oauthOutlook` / `oauthCallbackOutlook`.
  const url = new URL(req.url)
  const pathOp = url.pathname.replace(/\/+$/, "").split("/").pop() === "callback" ? "callback" : ""
  const op = String(url.searchParams.get("op") || pathOp || "oauth").trim()
  const ret = resolveFallbackReturn(req)
  const sep = ret.includes("?") ? "&" : "?"
  const msg = encodeURIComponent(
    getEnv("OAUTH_OUTLOOK_MIGRATION_MESSAGE") ||
      "Outlook OAuth is not migrated yet. Please use Gmail or contact support.",
  )
  if (op === "callback") return redirect(`${ret}${sep}error=oauth_not_migrated&provider=outlook&message=${msg}`, 302)
  return redirect(`${ret}${sep}error=oauth_not_migrated&provider=outlook&message=${msg}`, 302)
})
