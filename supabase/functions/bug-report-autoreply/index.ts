import { createClient } from "npm:@supabase/supabase-js@2"
import nodemailer from "npm:nodemailer@6.9.13"
import {
  getDefaultMailboxAccount,
  getMailboxAccountWithSecret,
} from "../_shared/mailboxAccounts.ts"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import { SERVER_KEYS, getEnv } from "../_shared/serverKeys.ts"
import { readAuthzMode } from "../_shared/authz.ts"

declare const Deno: {
  serve(handler: (req: Request) => Response | Promise<Response>): void
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
}

const supabaseAdmin = createClient(SERVER_KEYS.supabase.url, SERVER_KEYS.supabase.serviceRoleKey)

function norm(value: unknown): string {
  return String(value ?? "").trim()
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
}

function firstNameFromName(fullName: string): string {
  const token = norm(fullName).split(/\s+/).filter(Boolean)[0]
  return token || "there"
}

async function getSender(companyId: string, siteId?: string, subsiteId?: string) {
  const scoped = await getDefaultMailboxAccount(supabaseAdmin, {
    companyId,
    siteId: siteId || "default",
    subsiteId: subsiteId || "default",
    configType: "admin",
  })
  const def = scoped || await getDefaultMailboxAccount(supabaseAdmin, {
    companyId: "admin",
    siteId: "default",
    subsiteId: "default",
    configType: "admin",
  })
  if (!def?.id) return null
  return getMailboxAccountWithSecret(supabaseAdmin, def.id)
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)

  try {
    // Authorization (staged via OPS_AUTHZ_ENFORCE): require a verified Firebase
    // token. Logged-out users have no reporter email and are skipped downstream
    // anyway, so requiring auth does not regress the legitimate widget flow.
    const authzMode = readAuthzMode(getEnv)
    const fbToken = getFirebaseBearerToken(req)
    let callerUid = ""
    if (fbToken) {
      try {
        const verified = await verifyFirebaseIdToken(fbToken, { projectId: SERVER_KEYS.firebase.projectId })
        callerUid = String(verified.uid || "").trim()
      } catch {
        callerUid = ""
      }
    }
    if (authzMode !== "off" && !callerUid) {
      console.warn(`bug-report-autoreply authz ${authzMode === "on" ? "DENY" : "WOULD-DENY"} (unauthenticated)`)
      if (authzMode === "on") return json({ ok: false, error: "Unauthorized" }, 401)
    }

    const raw = await req.json().catch(() => ({}))
    const input = raw && typeof raw === "object" && "data" in raw ? (raw as any).data : raw
    const report = (input?.report || input || {}) as Record<string, unknown>

    const reportId = norm(report.id)
    const companyId = norm(report.companyId)
    const siteId = norm(report.siteId) || "default"
    const subsiteId = norm(report.subsiteId) || "default"
    const toEmail = norm(report.reportedByEmail)
    const title = norm(report.title) || "Bug report"
    const reporterName = norm(report.reportedByName)

    if (!reportId) return json({ ok: false, error: "report.id is required" }, 400)
    if (!companyId) return json({ ok: false, error: "report.companyId is required" }, 400)
    if (!toEmail || !isValidEmail(toEmail)) return json({ ok: true, skipped: "missing-reporter-email" })

    const { data: existing, error: existingError } = await supabaseAdmin
      .from("bug_reports")
      .select("value")
      .eq("id", reportId)
      .maybeSingle()
    if (existingError) throw existingError
    const existingValue = ((existing as any)?.value || {}) as Record<string, unknown>
    if ((existingValue as any)?.autoReply?.sentAt) return json({ ok: true, skipped: "already-sent" })

    const mailbox = await getSender(companyId, siteId, subsiteId)
    if (!mailbox?.email || !mailbox.appPassword) {
      return json({ ok: false, error: "Admin default mailbox is not configured for bug report replies." }, 404)
    }
    if (!mailbox.sendEnabled) return json({ ok: false, error: "Admin default mailbox is not enabled for sending." }, 400)

    const appName = "1Stop"
    const firstName = firstNameFromName(reporterName)
    const subject = `We received your bug report: ${title}`
    const text = [
      `Hi ${firstName},`,
      "",
      "Thanks for taking the time to report this. We've received your bug report and our team is looking into it.",
      "",
      `Reference: ${reportId}`,
      `Summary: ${title}`,
      "",
      "We'll follow up if we need any more details.",
      "",
      `Thanks,`,
      `${appName} Team`,
    ].join("\n")
    const html = `
      <div style="font-family: Arial, sans-serif; line-height: 1.55; color: #17233c;">
        <p>Hi ${escapeHtml(firstName)},</p>
        <p>Thanks for taking the time to report this. We've received your bug report and our team is looking into it.</p>
        <table style="border-collapse: collapse; margin: 16px 0;">
          <tbody>
            <tr><td style="font-weight: bold; padding: 4px 12px 4px 0;">Reference</td><td style="padding: 4px 0;">${escapeHtml(reportId)}</td></tr>
            <tr><td style="font-weight: bold; padding: 4px 12px 4px 0;">Summary</td><td style="padding: 4px 0;">${escapeHtml(title)}</td></tr>
          </tbody>
        </table>
        <p>We'll follow up if we need any more details.</p>
        <p>Thanks,<br/>${escapeHtml(appName)} Team</p>
      </div>
    `

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user: mailbox.email, pass: mailbox.appPassword },
    })
    const from = `"${mailbox.senderName || `${appName} Support`}" <${mailbox.email}>`
    const info = await transporter.sendMail({ from, to: toEmail, subject, text, html })

    const now = Date.now()
    const value = {
      ...existingValue,
      ...report,
      autoReply: {
        sentAt: now,
        messageId: info.messageId || null,
        toEmail,
        fromEmail: mailbox.email,
      },
    }
    const { error: updateError } = await supabaseAdmin
      .from("bug_reports")
      .update({ value, updated_at: now })
      .eq("id", reportId)
    if (updateError) throw updateError

    return json({ ok: true, messageId: info.messageId || null })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    const authFailed = /auth|EAUTH|invalid login/i.test(msg)
    return json({ ok: false, error: authFailed ? "Authentication failed. Check the Gmail app password for the admin mailbox." : msg }, authFailed ? 401 : 500)
  }
})
