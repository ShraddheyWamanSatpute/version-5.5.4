import { createClient } from "npm:@supabase/supabase-js@2"
import nodemailer from "npm:nodemailer@6.9.13"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import {
  getDefaultMailboxAccount,
  getMailboxAccountWithSecret,
} from "../_shared/mailboxAccounts.ts"
import { SERVER_KEYS } from "../_shared/serverKeys.ts"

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed" }, 405)

  try {
    const token = getFirebaseBearerToken(req)
    if (!token) return json({ success: false, error: "Missing bearer token" }, 401)
    await verifyFirebaseIdToken(token, { projectId: SERVER_KEYS.firebase.projectId })

    const body = await req.json().catch(() => ({}))
    const data = body?.data && typeof body.data === "object" ? body.data : body

    const companyId = String(data?.companyId || "").trim()
    const siteId = String(data?.siteId ?? "default").trim() || "default"
    const subsiteId = String(data?.subsiteId ?? "default").trim() || "default"
    const purchaseId = String(data?.purchaseId || "").trim()
    const supplierId = String(data?.supplierId || "").trim()
    const to = String(data?.to || "").trim()
    const subject = String(data?.subject || "").trim()
    const bodyText = String(data?.body || "")
    const mailboxId = String(data?.mailboxId || "").trim()

    if (!companyId) return json({ success: false, error: "companyId is required" }, 400)
    if (!purchaseId) return json({ success: false, error: "purchaseId is required" }, 400)
    if (!to || !subject || !bodyText) {
      return json({ success: false, error: "to, subject, and body are required" }, 400)
    }

    const mailbox = mailboxId
      ? await getMailboxAccountWithSecret(supabaseAdmin, mailboxId)
      : await (async () => {
          const def = await getDefaultMailboxAccount(supabaseAdmin, {
            companyId,
            siteId,
            subsiteId,
            configType: "stock",
          })
          if (!def?.id) return null
          return getMailboxAccountWithSecret(supabaseAdmin, def.id)
        })()

    if (!mailbox?.email || !mailbox.appPassword) {
      return json({
        success: false,
        error: "Stock mailbox not configured. Add a Gmail mailbox in Stock → Settings → Integrations.",
      }, 404)
    }

    if (!mailbox.sendEnabled) {
      return json({ success: false, error: "Selected mailbox is not enabled for sending." }, 400)
    }

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user: mailbox.email, pass: mailbox.appPassword },
    })

    const from = `"${mailbox.senderName || "1Stop Stock"}" <${mailbox.email}>`
    const info = await transporter.sendMail({
      from,
      to,
      subject,
      text: bodyText,
      html: bodyText.replace(/\n/g, "<br>"),
    })

    return json({
      success: true,
      message: `Email sent to ${to}`,
      messageId: info.messageId || "",
      from: mailbox.email,
      purchaseId,
      supplierId,
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    const authFailed = /auth|EAUTH|invalid login/i.test(msg)
    return json(
      {
        success: false,
        error: authFailed
          ? "Authentication failed. Check the Gmail app password for the selected mailbox."
          : msg,
      },
      authFailed ? 401 : 500,
    )
  }
})
