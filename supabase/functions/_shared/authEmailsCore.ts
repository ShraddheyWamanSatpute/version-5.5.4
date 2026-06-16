import nodemailer from "npm:nodemailer@6.9.13"
import { createClient } from "npm:@supabase/supabase-js@2"
import { getGoogleAccessTokenFromServiceAccountJson, parseServiceAccountJson } from "./googleAccessToken.ts"
import { rtdbGetJson, rtdbPutJson } from "./firebaseRtdbRest.ts"
import { getEnv, SERVER_KEYS } from "./serverKeys.ts"

export type AuthEmailTemplateKey = "verifyEmail" | "passwordReset" | "magicLink"

export type AuthEmailSettings = {
  defaultContinueUrl?: string
  appName?: string
  supportEmail?: string
  logoUrl?: string
  updatedAt?: number
  updatedBy?: { uid?: string; email?: string }
}

export type AuthEmailTemplate = {
  key: AuthEmailTemplateKey
  enabled: boolean
  subject: string
  html: string
  text?: string
  updatedAt?: number
  updatedBy?: { uid?: string; email?: string }
}

export type AuthEmailSenderConfig = {
  provider: "gmailAppPassword" | "smtp"
  email?: string
  senderName?: string
  appPassword?: string
  updatedAt?: number
  updatedBy?: { uid?: string; email?: string }
}

export type AuthEmailSenderPublic = {
  provider: "gmailAppPassword" | "smtp"
  email?: string
  senderName?: string
  appPasswordSet?: boolean
  updatedAt?: number
  updatedBy?: { uid?: string; email?: string }
}

const SETTINGS_PATH = "admin/ops/authEmails/settings"
const TEMPLATES_PATH = "admin/ops/authEmails/templates"
const SENDER_PATH = "admin/ops/authEmails/sender"
const AUDIT_PATH = "admin/ops/authEmails/audit"
const CONFIG_TABLE = "ops_auth_emails_config"
const CONFIG_ID = "default"

type ConfigRow = {
  settings: AuthEmailSettings
  templates: Partial<Record<AuthEmailTemplateKey, Partial<AuthEmailTemplate>>>
  sender: AuthEmailSenderConfig
}

function supabaseAdmin() {
  return createClient(SERVER_KEYS.supabase.url, SERVER_KEYS.supabase.serviceRoleKey, {
    auth: { persistSession: false },
  })
}

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  const code = String(error?.code || "")
  const msg = String(error?.message || "").toLowerCase()
  return code === "42P01" || code === "PGRST205" || msg.includes("does not exist") || msg.includes("schema cache")
}

function normalizeSenderRow(raw: unknown): AuthEmailSenderConfig {
  const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const provider = (normStr(v?.provider) as AuthEmailSenderConfig["provider"]) || "gmailAppPassword"
  return {
    provider: provider === "smtp" ? "smtp" : "gmailAppPassword",
    email: normStr(v?.email) || undefined,
    senderName: normStr(v?.senderName) || undefined,
    appPassword: normStr(v?.appPassword) || undefined,
    updatedAt: typeof v?.updatedAt === "number" ? v.updatedAt : undefined,
    updatedBy: (v?.updatedBy as AuthEmailSenderConfig["updatedBy"]) || undefined,
  }
}

async function loadLegacyRtdbConfig(): Promise<ConfigRow | null> {
  const opts = rtdbOptsOrNull()
  if (!opts) return null
  try {
    parseServiceAccountJson(opts.serviceAccountJson)
    const settingsRaw = (await rtdbGetJson({ ...opts, path: SETTINGS_PATH })) as Record<string, unknown> | null
    const templatesRaw = (await rtdbGetJson({ ...opts, path: TEMPLATES_PATH })) as ConfigRow["templates"] | null
    const senderRaw = (await rtdbGetJson({ ...opts, path: SENDER_PATH })) as Record<string, unknown> | null
    const hasData = Boolean(settingsRaw || templatesRaw || senderRaw)
    if (!hasData) return null
    return {
      settings: {
        defaultContinueUrl: normStr(settingsRaw?.defaultContinueUrl) || undefined,
        appName: normStr(settingsRaw?.appName) || undefined,
        supportEmail: normStr(settingsRaw?.supportEmail) || undefined,
        logoUrl: normStr(settingsRaw?.logoUrl) || undefined,
        updatedAt: typeof settingsRaw?.updatedAt === "number" ? settingsRaw.updatedAt : undefined,
        updatedBy: (settingsRaw?.updatedBy as AuthEmailSettings["updatedBy"]) || undefined,
      },
      templates: templatesRaw || {},
      sender: normalizeSenderRow(senderRaw),
    }
  } catch {
    return null
  }
}

function configRowIsEmpty(row: ConfigRow): boolean {
  const s = row.settings || {}
  const hasSettings = Boolean(s.appName || s.defaultContinueUrl || s.supportEmail || s.logoUrl)
  const hasTemplates = Object.keys(row.templates || {}).length > 0
  const hasSender = Boolean(row.sender?.email || row.sender?.appPassword)
  return !hasSettings && !hasTemplates && !hasSender
}

async function loadConfigRow(): Promise<ConfigRow> {
  const { data, error } = await supabaseAdmin()
    .from(CONFIG_TABLE)
    .select("settings, templates, sender")
    .eq("id", CONFIG_ID)
    .maybeSingle()

  if (error) {
    if (isMissingTableError(error)) {
      throw Object.assign(
        new Error("ops_auth_emails_config table is missing. Run: npx supabase db push"),
        { status: 503 },
      )
    }
    throw Object.assign(new Error(error.message), { status: 500 })
  }

  let row: ConfigRow = {
    settings: ((data?.settings as AuthEmailSettings) || {}) as AuthEmailSettings,
    templates: ((data?.templates as ConfigRow["templates"]) || {}) as ConfigRow["templates"],
    sender: normalizeSenderRow(data?.sender),
  }

  if (configRowIsEmpty(row)) {
    const legacy = await loadLegacyRtdbConfig()
    if (legacy && !configRowIsEmpty(legacy)) {
      await persistConfigRow({ uid: "migration" }, legacy)
      row = legacy
    }
  }

  return row
}

async function persistConfigRow(
  actor: { uid?: string; email?: string },
  patch: Partial<ConfigRow>,
): Promise<ConfigRow> {
  const existing = await loadConfigRow().catch(async (e) => {
    if ((e as { status?: number })?.status === 503) {
      return { settings: {}, templates: {}, sender: { provider: "gmailAppPassword" as const } }
    }
    throw e
  })

  const next: ConfigRow = {
    settings: patch.settings !== undefined ? patch.settings : existing.settings,
    templates: patch.templates !== undefined ? patch.templates : existing.templates,
    sender: patch.sender !== undefined ? patch.sender : existing.sender,
  }

  const { error } = await supabaseAdmin().from(CONFIG_TABLE).upsert({
    id: CONFIG_ID,
    settings: next.settings,
    templates: next.templates,
    sender: next.sender,
    updated_at: new Date().toISOString(),
    updated_by: { uid: actor.uid || null, email: actor.email || null },
  })

  if (error) {
    if (isMissingTableError(error)) {
      throw Object.assign(
        new Error("ops_auth_emails_config table is missing. Run: npx supabase db push"),
        { status: 503 },
      )
    }
    throw Object.assign(new Error(error.message), { status: 500 })
  }

  mirrorConfigToRtdb(next).catch(() => {})
  return next
}

async function mirrorConfigToRtdb(row: ConfigRow): Promise<void> {
  const opts = rtdbOptsOrNull()
  if (!opts) return
  try {
    parseServiceAccountJson(opts.serviceAccountJson)
    await rtdbPutJson({
      ...opts,
      path: SETTINGS_PATH,
      body: {
        defaultContinueUrl: normStr(row.settings.defaultContinueUrl) || null,
        appName: normStr(row.settings.appName) || null,
        supportEmail: normStr(row.settings.supportEmail) || null,
        logoUrl: normStr(row.settings.logoUrl) || null,
        updatedAt: row.settings.updatedAt || nowMs(),
        updatedBy: row.settings.updatedBy || null,
      },
    })
    for (const key of ["verifyEmail", "passwordReset", "magicLink"] as AuthEmailTemplateKey[]) {
      const t = row.templates?.[key]
      if (!t) continue
      await rtdbPutJson({
        ...opts,
        path: `${TEMPLATES_PATH}/${key}`,
        body: {
          key,
          enabled: typeof t.enabled === "boolean" ? t.enabled : true,
          subject: normStr(t.subject),
          html: normStr(t.html),
          text: normStr(t.text) || "",
          updatedAt: t.updatedAt || nowMs(),
          updatedBy: t.updatedBy || null,
        },
      })
    }
    await rtdbPutJson({
      ...opts,
      path: SENDER_PATH,
      body: {
        provider: row.sender.provider || "gmailAppPassword",
        email: row.sender.email || null,
        senderName: row.sender.senderName || null,
        appPassword: row.sender.appPassword || null,
        updatedAt: row.sender.updatedAt || nowMs(),
        updatedBy: row.sender.updatedBy || null,
      },
    })
  } catch {
    // optional mirror only
  }
}

function rtdbOptsOrNull() {
  const databaseUrl = SERVER_KEYS.firebaseRtdb.databaseUrl
  const serviceAccountJson = SERVER_KEYS.firebaseRtdb.serviceAccountJson
  if (!databaseUrl || !serviceAccountJson) return null
  return { databaseUrl, serviceAccountJson }
}

function nowMs(): number {
  return Date.now()
}

function normStr(v: unknown): string {
  return String(v ?? "").trim()
}

function isValidEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)
}

function safeContinueUrl(maybeUrl: string): string | null {
  const raw = normStr(maybeUrl)
  if (!raw || raw.includes("@")) return null
  try {
    const u = new URL(raw.includes("://") ? raw : `https://${raw}`)
    if (u.protocol !== "https:" && u.protocol !== "http:") return null
    if (u.username || u.password) return null
    return u.toString()
  } catch {
    return null
  }
}

function renderTemplate(input: string, vars: Record<string, string>): string {
  return String(input ?? "").replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key) => {
    const v = vars[String(key)]
    return v == null ? "" : String(v)
  })
}

function safeAssetUrl(raw: string): string | null {
  const s = normStr(raw)
  if (!s) return null
  try {
    const u = new URL(s)
    if (u.protocol !== "https:" && u.protocol !== "http:") return null
    if (u.username || u.password) return null
    return u.toString()
  } catch {
    return null
  }
}

const DEFAULT_AUTH_EMAIL_CONTINUE_URL = "https://1stop-solutions.com/App"
const DEFAULT_EMAIL_LOGO_PATH = "/logo-navy.png"
const DEFAULT_EMAIL_LOGO_FALLBACK = "https://1stop-solutions.com/logo-navy.png"

function hostingOrigin(raw: string): string {
  const s = normStr(raw)
  if (!s) return ""
  try {
    const origin = new URL(s).origin
    if (origin.includes("localhost") || origin.includes("127.0.0.1")) return ""
    return origin
  } catch {
    return ""
  }
}

function resolveLogoUrl(settings: AuthEmailSettings, continueUrl: string): string {
  const explicit =
    safeAssetUrl(normStr(settings.logoUrl)) ||
    safeAssetUrl(normStr(getEnv("AUTH_EMAIL_LOGO_URL") || ""))
  if (explicit) return explicit

  const fromContinue = hostingOrigin(continueUrl)
  if (fromContinue) return `${fromContinue}${DEFAULT_EMAIL_LOGO_PATH}`

  const fromSettings =
    hostingOrigin(normStr(settings.defaultContinueUrl)) ||
    hostingOrigin(normStr(getEnv("AUTH_EMAIL_DEFAULT_CONTINUE_URL") || ""))
  if (fromSettings) return `${fromSettings}${DEFAULT_EMAIL_LOGO_PATH}`

  return DEFAULT_EMAIL_LOGO_FALLBACK
}

function buildTemplateVars(base: {
  actionLink: string
  email: string
  continueUrl: string
  appName: string
  supportEmail: string
  firstName: string
  logoUrl: string
}): Record<string, string> {
  return {
    actionLink: base.actionLink,
    email: base.email,
    continueUrl: base.continueUrl,
    appName: base.appName,
    supportEmail: base.supportEmail,
    firstName: base.firstName,
    logoUrl: base.logoUrl,
    first_name: base.firstName,
    verification_link: base.actionLink,
    support_email: base.supportEmail,
    year: String(new Date().getUTCFullYear()),
  }
}

function formatFromHeader(email: string, senderName?: string): string {
  const safeName = normStr(senderName)
  if (!safeName) return email
  const escaped = safeName.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
  return `"${escaped}" <${email}>`
}

function defaultTemplates(appName: string): Record<AuthEmailTemplateKey, AuthEmailTemplate> {
  const name = appName || "1Stop"
  return {
    verifyEmail: {
      key: "verifyEmail",
      enabled: true,
      subject: `Verify your email for ${name}`,
      text: `Hi {{first_name}},\n\nWelcome to ${name}. Please verify your email address:\n\n{{verification_link}}\n\nThis link expires in 24 hours.\n\nIf you didn't create a ${name} account, you can ignore this email.\n\nNeed help? {{support_email}}\n\n© {{year}} ${name}`,
      html: `<html>
  <body style="margin:0; padding:0; background:#f6f7f9; font-family:Arial, sans-serif; color:#1f2937;">
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f6f7f9; padding:32px 16px;">
      <tr>
        <td align="center">
          <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px; background:#ffffff; border-radius:14px; overflow:hidden;">
            <tr>
              <td style="padding:32px 32px 16px; text-align:center;">
                <img src="{{logoUrl}}" alt="${name}" height="56" style="display:block;margin:0 auto;width:auto;height:56px;max-width:160px;" />
                <p style="margin:8px 0 0; color:#64748b; font-size:14px;">Hospitality Simplified</p>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 32px;">
                <h2 style="margin:0 0 16px; font-size:22px; color:#111827;">Verify your email address</h2>
                <p style="margin:0 0 16px; font-size:16px; line-height:1.6;">Hi {{first_name}},</p>
                <p style="margin:0 0 24px; font-size:16px; line-height:1.6;">
                  Welcome to <strong>${name}</strong>, your all-in-one hospitality management platform.
                  Please verify your email address to complete your account setup.
                </p>
                <table cellpadding="0" cellspacing="0" style="margin:24px 0;">
                  <tr>
                    <td style="background:#0f172a; border-radius:8px;">
                      <a href="{{verification_link}}" style="display:inline-block; padding:14px 24px; color:#ffffff; text-decoration:none; font-size:16px; font-weight:bold;">
                        Verify My Email
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 16px; font-size:14px; line-height:1.6; color:#64748b;">
                  This link will expire in 24 hours for security reasons.
                </p>
                <p style="margin:0; font-size:14px; line-height:1.6; color:#64748b;">
                  If you didn't create a ${name} account, you can safely ignore this email.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 32px; background:#f8fafc; text-align:center;">
                <p style="margin:0 0 8px; font-size:13px; color:#64748b;">
                  Need help? Contact us at
                  <a href="mailto:{{support_email}}" style="color:#0f172a;">{{support_email}}</a>
                </p>
                <p style="margin:0; font-size:12px; color:#94a3b8;">
                  © {{year}} ${name}. All rights reserved.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`,
    },
    passwordReset: {
      key: "passwordReset",
      enabled: true,
      subject: `Reset your password for ${name}`,
      text: `Hello {{firstName}},\n\nYou can reset your password using the link below:\n\n{{actionLink}}\n\nIf you did not request this, you can ignore this email.\n\nThanks,\n${name} Team`,
      html: `<div style="font-family: Arial, sans-serif; line-height: 1.5;">
  <p>Hello {{firstName}},</p>
  <p>You can reset your password using the button below.</p>
  <p>
    <a href="{{actionLink}}" style="display:inline-block;padding:10px 14px;background:#1976d2;color:#fff;text-decoration:none;border-radius:6px;">
      Reset password
    </a>
  </p>
  <p style="word-break: break-all;">
    Or paste this link into your browser:<br/>
    <a href="{{actionLink}}">{{actionLink}}</a>
  </p>
  <p>If you did not request this, you can ignore this email.</p>
  <p>Thanks,<br/>${name} Team</p>
</div>`,
    },
    magicLink: {
      key: "magicLink",
      enabled: false,
      subject: `Sign in to ${name}`,
      text: `Hello {{firstName}},\n\nUse the link below to sign in:\n\n{{actionLink}}\n\nIf you did not request this, you can ignore this email.\n\nThanks,\n${name} Team`,
      html: `<div style="font-family: Arial, sans-serif; line-height: 1.5;">
  <p>Hello {{firstName}},</p>
  <p>Use the button below to sign in.</p>
  <p>
    <a href="{{actionLink}}" style="display:inline-block;padding:10px 14px;background:#1976d2;color:#fff;text-decoration:none;border-radius:6px;">
      Sign in
    </a>
  </p>
  <p style="word-break: break-all;">
    Or paste this link into your browser:<br/>
    <a href="{{actionLink}}">{{actionLink}}</a>
  </p>
  <p>If you did not request this, you can ignore this email.</p>
  <p>Thanks,<br/>${name} Team</p>
</div>`,
    },
  }
}

async function readSettings(): Promise<AuthEmailSettings> {
  try {
    const row = await loadConfigRow()
    return row.settings || {}
  } catch {
    return {}
  }
}

async function writeSettings(
  actor: { uid?: string; email?: string },
  patch: Partial<AuthEmailSettings>,
): Promise<AuthEmailSettings> {
  const existing = await readSettings()
  const updatedAt = nowMs()
  const next: AuthEmailSettings = {
    defaultContinueUrl:
      patch.defaultContinueUrl !== undefined ? patch.defaultContinueUrl : existing.defaultContinueUrl,
    appName: patch.appName !== undefined ? patch.appName : existing.appName,
    supportEmail: patch.supportEmail !== undefined ? patch.supportEmail : existing.supportEmail,
    logoUrl: patch.logoUrl !== undefined ? patch.logoUrl : existing.logoUrl,
    updatedAt,
    updatedBy: { uid: actor.uid || undefined, email: actor.email || undefined },
  }

  const row = await persistConfigRow(actor, { settings: next })
  return row.settings
}

async function readStoredTemplates(): Promise<Partial<Record<AuthEmailTemplateKey, Partial<AuthEmailTemplate>>>> {
  try {
    const row = await loadConfigRow()
    return row.templates || {}
  } catch {
    return {}
  }
}

async function readSenderSecret(): Promise<AuthEmailSenderConfig> {
  try {
    const row = await loadConfigRow()
    return row.sender || { provider: "gmailAppPassword" }
  } catch {
    return { provider: "gmailAppPassword" }
  }
}

function senderToPublic(s: AuthEmailSenderConfig): AuthEmailSenderPublic {
  return {
    provider: s.provider,
    email: s.email,
    senderName: s.senderName,
    appPasswordSet: Boolean(s.appPassword),
    updatedAt: s.updatedAt,
    updatedBy: s.updatedBy,
  }
}

function normalizeTemplate(key: AuthEmailTemplateKey, raw: unknown, fallback: AuthEmailTemplate): AuthEmailTemplate {
  const row = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const enabled = typeof row.enabled === "boolean" ? Boolean(row.enabled) : Boolean(fallback.enabled)
  const subject = normStr(row.subject) || fallback.subject
  const html = normStr(row.html) || fallback.html
  const text = normStr(row.text) || fallback.text || ""
  return {
    key,
    enabled,
    subject,
    html,
    text,
    updatedAt: typeof row.updatedAt === "number" ? row.updatedAt : undefined,
    updatedBy: (row.updatedBy as AuthEmailTemplate["updatedBy"]) || undefined,
  }
}

export async function opsAuthEmailsGetConfig(): Promise<{
  settings: AuthEmailSettings
  templates: Record<AuthEmailTemplateKey, AuthEmailTemplate>
  sender: AuthEmailSenderPublic
}> {
  const settings = await readSettings()
  const appName = settings.appName || "1Stop"
  const defaults = defaultTemplates(appName)
  const stored = await readStoredTemplates()
  const templates: Record<AuthEmailTemplateKey, AuthEmailTemplate> = {
    verifyEmail: normalizeTemplate("verifyEmail", stored.verifyEmail, defaults.verifyEmail),
    passwordReset: normalizeTemplate("passwordReset", stored.passwordReset, defaults.passwordReset),
    magicLink: normalizeTemplate("magicLink", stored.magicLink, defaults.magicLink),
  }
  const sender = senderToPublic(await readSenderSecret())
  return { settings, templates, sender }
}

export async function opsAuthEmailsUpsertSettings(
  actor: { uid?: string; email?: string },
  body: Record<string, unknown>,
): Promise<AuthEmailSettings> {
  const existing = await readSettings()
  const raw =
    body?.defaultContinueUrl !== undefined
      ? normStr(body.defaultContinueUrl)
      : normStr(existing.defaultContinueUrl) ||
        normStr(getEnv("AUTH_EMAIL_DEFAULT_CONTINUE_URL") || "") ||
        DEFAULT_AUTH_EMAIL_CONTINUE_URL

  if (raw && !safeContinueUrl(raw)) {
    throw Object.assign(new Error("Invalid defaultContinueUrl (must be http/https URL)"), { status: 400 })
  }

  return writeSettings(actor, {
    defaultContinueUrl: safeContinueUrl(raw) || undefined,
    appName: body?.appName !== undefined ? normStr(body.appName) || undefined : existing.appName,
    supportEmail:
      body?.supportEmail !== undefined ? normStr(body.supportEmail) || undefined : existing.supportEmail,
    logoUrl:
      body?.logoUrl !== undefined
        ? safeAssetUrl(normStr(body.logoUrl)) || undefined
        : existing.logoUrl,
  })
}

export async function opsAuthEmailsUpsertTemplate(
  actor: { uid?: string; email?: string },
  body: Record<string, unknown>,
): Promise<{ templates: Record<AuthEmailTemplateKey, AuthEmailTemplate> }> {
  const key = normStr(body?.key) as AuthEmailTemplateKey
  if (key !== "verifyEmail" && key !== "passwordReset" && key !== "magicLink") {
    throw Object.assign(new Error("Invalid template key"), { status: 400 })
  }

  const enabled = typeof body?.enabled === "boolean" ? Boolean(body.enabled) : undefined
  const subject = normStr(body?.subject)
  const html = normStr(body?.html)
  const text = normStr(body?.text)

  if (!subject) throw Object.assign(new Error("Subject is required"), { status: 400 })
  if (!html) throw Object.assign(new Error("HTML body is required"), { status: 400 })

  const templatePayload = {
    key,
    enabled: typeof enabled === "boolean" ? enabled : true,
    subject,
    html,
    text: text || "",
    updatedAt: nowMs(),
    updatedBy: { uid: actor.uid || undefined, email: actor.email || undefined },
  }

  const row = await loadConfigRow()
  const templates = { ...(row.templates || {}), [key]: templatePayload }
  await persistConfigRow(actor, { templates })

  const cfg = await opsAuthEmailsGetConfig()
  return { templates: cfg.templates }
}

export async function opsAuthEmailsUpsertSender(
  actor: { uid?: string; email?: string },
  body: Record<string, unknown>,
): Promise<{ sender: AuthEmailSenderPublic }> {
  const providerRaw = normStr(body?.provider)
  const provider: AuthEmailSenderConfig["provider"] = providerRaw === "smtp" ? "smtp" : "gmailAppPassword"

  const email = normStr(body?.email)
  const senderName = normStr(body?.senderName)
  const appPassword = normStr(body?.appPassword)

  const existing = await readSenderSecret()

  const next: AuthEmailSenderConfig = {
    provider,
    email: email || existing.email,
    senderName: senderName || existing.senderName,
    appPassword: appPassword ? appPassword : existing.appPassword,
    updatedAt: nowMs(),
    updatedBy: { uid: actor.uid || undefined, email: actor.email || undefined },
  }

  if (provider === "gmailAppPassword") {
    if (!next.email || !isValidEmail(next.email)) {
      throw Object.assign(new Error("Valid sender email is required"), { status: 400 })
    }
    if (!next.appPassword) {
      throw Object.assign(new Error("App password is required (Gmail App Password)"), { status: 400 })
    }
  }

  await persistConfigRow(actor, { sender: next })

  return { sender: senderToPublic(next) }
}

async function identityAccessToken(): Promise<string> {
  const saJson = SERVER_KEYS.firebaseRtdb.serviceAccountJson
  if (!saJson) {
    throw Object.assign(new Error("Missing FIREBASE_SERVICE_ACCOUNT_JSON (required to generate auth links)"), {
      status: 503,
    })
  }
  try {
    return await getGoogleAccessTokenFromServiceAccountJson(saJson, [
      "https://www.googleapis.com/auth/identitytoolkit",
      "https://www.googleapis.com/auth/cloud-platform",
    ])
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    const looksLikeBadSecret =
      /invalid json|firebase_service_account_json|missing client_email|private_key/i.test(msg)
    throw Object.assign(
      new Error(
        looksLikeBadSecret
          ? `Firebase service account secret is invalid: ${msg}. Re-upload with: .\\app\\backend\\scripts\\upload-firebase-sa-secret.ps1 -KeyPath C:\\path\\to\\key.json`
          : `Firebase service account auth failed: ${msg}`,
      ),
      { status: 503 },
    )
  }
}

async function lookupDisplayName(email: string): Promise<string> {
  const projectId = SERVER_KEYS.firebase.projectId
  const accessToken = await identityAccessToken()
  const url = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:lookup`
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: [email] }),
  })
  const text = await res.text()
  if (!res.ok) return "there"
  const body = text ? JSON.parse(text) : {}
  const displayName = normStr(body?.users?.[0]?.displayName)
  if (!displayName) return "there"
  const token = displayName.split(/\s+/).filter(Boolean)[0]
  return token || "there"
}

async function generateOobLink(opts: {
  requestType: "VERIFY_EMAIL" | "PASSWORD_RESET" | "EMAIL_SIGNIN"
  email: string
  continueUrl: string
}): Promise<string> {
  const projectId = SERVER_KEYS.firebase.projectId
  const accessToken = await identityAccessToken()
  const url = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:sendOobCode`
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      requestType: opts.requestType,
      email: opts.email,
      continueUrl: opts.continueUrl,
      canHandleCodeInApp: false,
      returnOobLink: true,
    }),
  })
  const text = await res.text()
  if (!res.ok) {
    let message = text.slice(0, 300)
    let code = ""
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string } }
      message = String(parsed?.error?.message || message)
      if (/EMAIL_NOT_FOUND|USER_NOT_FOUND/i.test(message)) code = "user-not-found"
    } catch {
      // ignore
    }
    throw Object.assign(new Error(message || `sendOobCode failed (${res.status})`), { code })
  }
  const body = text ? JSON.parse(text) : {}
  const link = normStr(body?.oobLink)
  if (!link) throw new Error("Missing oobLink in Identity Toolkit response")
  return link
}

async function sendMailWithOpsSender(params: {
  to: string
  subject: string
  text: string
  html?: string
  replyTo?: string
}) {
  const sender = await readSenderSecret()
  const provider = sender.provider || "gmailAppPassword"

  if (provider === "gmailAppPassword") {
    if (!sender.email || !sender.appPassword) {
      throw new Error("Ops sender is not configured. Set Ops → Auth Emails → Sender with Gmail App Password.")
    }
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user: sender.email, pass: sender.appPassword },
    })
    return transporter.sendMail({
      from: formatFromHeader(sender.email, sender.senderName || "1Stop"),
      to: params.to,
      replyTo: params.replyTo || undefined,
      subject: params.subject,
      text: params.text,
      html: params.html || params.text.replace(/\n/g, "<br>"),
    })
  }

  const host = getEnv("MAIL_HOST")
  const user = getEnv("MAIL_USER")
  const pass = getEnv("MAIL_PASS")
  const from = getEnv("MAIL_FROM")
  if (!host || !user || !pass || !from) {
    throw new Error("Ops sender is set to SMTP but MAIL_HOST/MAIL_USER/MAIL_PASS/MAIL_FROM are not configured.")
  }

  const transporter = nodemailer.createTransport({
    host,
    port: Number(getEnv("MAIL_PORT") || "587"),
    secure: String(getEnv("MAIL_SECURE") || "").toLowerCase() === "true",
    auth: { user, pass },
  })

  return transporter.sendMail({
    from,
    to: params.to,
    replyTo: params.replyTo || undefined,
    subject: params.subject,
    text: params.text,
    html: params.html || params.text.replace(/\n/g, "<br>"),
  })
}

async function writeAudit(actor: { uid?: string; email?: string }, row: Record<string, unknown>) {
  try {
    const opts = rtdbOptsOrNull()
    if (!opts) return
    parseServiceAccountJson(opts.serviceAccountJson)
    const id = crypto.randomUUID()
    await rtdbPutJson({
      ...opts,
      path: `${AUDIT_PATH}/${id}`,
      body: {
        ...(row || {}),
        at: nowMs(),
        actor: { uid: actor.uid || null, email: actor.email || null },
      },
    })
  } catch {
    // non-blocking
  }
}

export async function sendAuthEmailInternal(
  actor: { uid?: string; email?: string },
  body: Record<string, unknown>,
  opts?: { suppressUserNotFound?: boolean },
): Promise<{ ok: true; messageId?: string }> {
  const type = normStr(body?.type) as AuthEmailTemplateKey
  const toEmail = normStr(body?.email)
  if (!toEmail || !isValidEmail(toEmail)) {
    throw Object.assign(new Error("Valid recipient email is required"), { status: 400 })
  }
  if (type !== "verifyEmail" && type !== "passwordReset" && type !== "magicLink") {
    throw Object.assign(new Error("Invalid auth email type"), { status: 400 })
  }

  const cfg = await opsAuthEmailsGetConfig()
  const settings = cfg.settings
  const t = cfg.templates[type]
  if (!t?.enabled) throw Object.assign(new Error("Template is disabled"), { status: 400 })

  const continueUrl =
    safeContinueUrl(normStr(body?.continueUrl)) ||
    safeContinueUrl(settings.defaultContinueUrl || "") ||
    safeContinueUrl(String(getEnv("AUTH_EMAIL_DEFAULT_CONTINUE_URL") || "")) ||
    safeContinueUrl(DEFAULT_AUTH_EMAIL_CONTINUE_URL)
  if (!continueUrl) {
    throw Object.assign(
      new Error("Missing continueUrl (set a default in Ops → Auth Emails or use a public app URL)"),
      { status: 400 },
    )
  }

  const requestType =
    type === "verifyEmail" ? "VERIFY_EMAIL" : type === "passwordReset" ? "PASSWORD_RESET" : "EMAIL_SIGNIN"

  let actionLink = ""
  let firstName = normStr(body?.firstName) || normStr(body?.first_name)
  try {
    if (!firstName) firstName = await lookupDisplayName(toEmail)
    actionLink = await generateOobLink({ requestType, email: toEmail, continueUrl })
  } catch (e: unknown) {
    const err = e as { code?: string; message?: string }
    if (opts?.suppressUserNotFound && String(err?.code || "").includes("user-not-found")) {
      await writeAudit(actor, { ok: true, type, toEmail, suppressed: "user-not-found" })
      return { ok: true }
    }
    await writeAudit(actor, { ok: false, type, toEmail, error: err?.message || "Failed to generate link" })
    throw Object.assign(new Error(err?.message || "Failed to generate action link"), { status: 400 })
  }

  const appName = settings.appName || "1Stop"
  const supportEmail = settings.supportEmail || ""
  const logoUrl = resolveLogoUrl(settings, continueUrl)
  const vars = buildTemplateVars({
    actionLink,
    email: toEmail,
    continueUrl,
    appName,
    supportEmail,
    firstName: firstName || "there",
    logoUrl,
  })
  const subject = renderTemplate(t.subject, vars)
  const html = renderTemplate(t.html, vars)
  const text = renderTemplate(t.text || "", vars) || subject

  const info = await sendMailWithOpsSender({ to: toEmail, subject, html, text })
  await writeAudit(actor, { ok: true, type, toEmail, messageId: (info as { messageId?: string })?.messageId || null })

  return { ok: true, messageId: (info as { messageId?: string })?.messageId }
}
