import { createClient } from "npm:@supabase/supabase-js@2"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import {
  deleteMailboxAccount,
  listMailboxAccounts,
  setDefaultMailboxAccount,
  upsertMailboxAccount,
  type MailboxConfigType,
} from "../_shared/mailboxAccounts.ts"
import { SERVER_KEYS, getEnv } from "../_shared/serverKeys.ts"
import { readAuthzMode, enforceCompanyAccess } from "../_shared/authz.ts"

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

type Action = "getStatus" | "list" | "save" | "delete" | "setDefault"

function parseConfigType(v: unknown): MailboxConfigType {
  if (v === "bookings" || v === "hr" || v === "stock" || v === "admin") return v
  throw new Error("Invalid configType (bookings|hr|stock|admin)")
}

function parseAction(v: unknown): Action {
  const a = String(v || "").trim()
  if (a === "getStatus" || a === "list" || a === "save" || a === "delete" || a === "setDefault") return a
  throw new Error("Invalid action")
}

function scopeFromBody(data: Record<string, unknown>) {
  const companyId = String(data.companyId || "").trim()
  const siteId = String(data.siteId ?? "default").trim() || "default"
  const subsiteId = String(data.subsiteId ?? "default").trim() || "default"
  if (!companyId) throw new Error("companyId is required")
  return { companyId, siteId, subsiteId, configType: parseConfigType(data.configType) }
}

function statusPayload(
  mailboxes: Awaited<ReturnType<typeof listMailboxAccounts>>,
  configType: MailboxConfigType,
) {
  const def = mailboxes.find((m) => m.isDefault) || mailboxes[0] || null
  return {
    ok: true,
    configType,
    mailboxes,
    defaultMailboxId: def?.id || null,
    email: def?.email || "",
    senderName: def?.senderName || "",
    updatedAt: def?.updatedAt ?? null,
    hasAppPassword: Boolean(def?.hasAppPassword),
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)

  try {
    const token = getFirebaseBearerToken(req)
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401)
    const user = await verifyFirebaseIdToken(token, { projectId: SERVER_KEYS.firebase.projectId })

    const body = await req.json().catch(() => ({}))
    const data = (body?.data && typeof body.data === "object" ? body.data : body) as Record<string, unknown>
    const action = parseAction(data.action)
    const scope = scopeFromBody(data)
    await enforceCompanyAccess(
      supabaseAdmin,
      user.uid,
      scope.companyId,
      readAuthzMode(getEnv),
      `mailbox-secret-settings ${action}`,
    )

    if (action === "list" || action === "getStatus") {
      const mailboxes = await listMailboxAccounts(supabaseAdmin, scope)
      return json(statusPayload(mailboxes, scope.configType))
    }

    if (action === "save") {
      const email = String(data.email || "").trim()
      if (!email) return json({ ok: false, error: "email is required" }, 400)
      const saved = await upsertMailboxAccount(supabaseAdmin, {
        ...scope,
        mailboxId: String(data.mailboxId || "").trim() || undefined,
        email,
        senderName: String(data.senderName || "").trim() || undefined,
        appPasswordPlain: String(data.appPassword || "").trim() || undefined,
        sendEnabled: data.sendEnabled !== false,
        receiveEnabled: data.receiveEnabled !== false,
        makeDefault: data.makeDefault === true,
      })
      const mailboxes = await listMailboxAccounts(supabaseAdmin, scope)
      return json({ ...statusPayload(mailboxes, scope.configType), saved })
    }

    if (action === "delete") {
      const mailboxId = String(data.mailboxId || "").trim()
      if (!mailboxId) return json({ ok: false, error: "mailboxId is required" }, 400)
      await deleteMailboxAccount(supabaseAdmin, mailboxId)
      const mailboxes = await listMailboxAccounts(supabaseAdmin, scope)
      return json(statusPayload(mailboxes, scope.configType))
    }

    if (action === "setDefault") {
      const mailboxId = String(data.mailboxId || "").trim()
      if (!mailboxId) return json({ ok: false, error: "mailboxId is required" }, 400)
      await setDefaultMailboxAccount(supabaseAdmin, mailboxId)
      const mailboxes = await listMailboxAccounts(supabaseAdmin, scope)
      return json(statusPayload(mailboxes, scope.configType))
    }

    return json({ ok: false, error: "Invalid action" }, 400)
  } catch (e) {
    const status =
      (e as { status?: number })?.status === 403 ||
      (e instanceof Error && e.message === "Forbidden")
        ? 403
        : 500
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, status)
  }
})
