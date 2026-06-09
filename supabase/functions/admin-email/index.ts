import { createClient } from "npm:@supabase/supabase-js@2"
import nodemailer from "npm:nodemailer@6.9.13"
import { ImapFlow } from "npm:imapflow"
import { simpleParser } from "npm:mailparser"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import {
  getDefaultMailboxAccount,
  getMailboxAccountWithSecret,
  listMailboxAccounts,
} from "../_shared/mailboxAccounts.ts"
import { SERVER_KEYS, requireEnv } from "../_shared/serverKeys.ts"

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

async function getGmailAccessToken(tokenId: string): Promise<{ accessToken: string; fromEmail: string | null }> {
  const { data: tok, error } = await supabaseAdmin.from("oauth_tokens").select("*").eq("id", tokenId).maybeSingle()
  if (error) throw error
  if (!tok) throw new Error("Gmail OAuth not connected")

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

  if (!accessToken) throw new Error("Missing Gmail access token; reconnect")
  await supabaseAdmin.from("oauth_tokens").update({ last_used_at: now, updated_at: now }).eq("id", tokenId)
  return { accessToken, fromEmail: (tok as any)?.email ? String((tok as any).email) : null }
}

async function gmailFetch(accessToken: string, url: string): Promise<any> {
  const res = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
  })
  const text = await res.text().catch(() => "")
  const payload = text ? JSON.parse(text) : null
  if (!res.ok) {
    const msg = payload?.error?.message || `Gmail API failed (${res.status})`
    throw new Error(msg)
  }
  return payload
}

function headerValue(headers: any[], name: string): string {
  const n = name.toLowerCase()
  for (const h of Array.isArray(headers) ? headers : []) {
    if (String(h?.name || "").toLowerCase() === n) return String(h?.value || "")
  }
  return ""
}

function parseEmailAddress(raw: string): { name?: string; email?: string } {
  const s = String(raw || "").trim()
  // Very lightweight parse: Name <email@x>
  const m = s.match(/^(.*?)<([^>]+)>$/)
  if (m) {
    const name = m[1].trim().replace(/^"|"$/g, "")
    const email = m[2].trim()
    return { name: name || undefined, email: email || undefined }
  }
  if (s.includes("@")) return { email: s }
  return { name: s || undefined }
}

type EmailMessage = {
  id: string
  threadId?: string
  direction: "inbound" | "outbound"
  from: string
  fromName?: string
  to: string
  subject: string
  bodyPreview?: string
  body?: string
  bodyHtml?: string
  cc?: string
  bcc?: string
  receivedAt?: number
  createdAt: number
  updatedAt: number
  read?: boolean
  starred?: boolean
  important?: boolean
  labels?: string[]
  inReplyTo?: string
  parentMessageId?: string
}

type OutboxItem = {
  id: string
  to: string
  cc?: string
  bcc?: string
  subject: string
  body: string
  bodyHtml?: string
  status: "queued" | "sent" | "failed" | "draft"
  createdAt: number
  updatedAt: number
  createdBy?: string
  error?: string
  inReplyTo?: string
  parentMessageId?: string
  senderAccountId?: string
  senderProvider?: "gmail"
  senderEmail?: string
  senderDisplayName?: string
  senderSignature?: string
  senderAuthMethod?: "gmailAppPassword" | "oauth"
  messageId?: string
}

function kvPathForMessages(uid: string): string {
  return `admin/email/users/${uid}/messages`
}

function kvPathForOutbox(uid: string): string {
  return `admin/email/users/${uid}/outbox`
}

async function loadMessages(uid: string): Promise<Record<string, EmailMessage>> {
  const path = kvPathForMessages(uid)
  const { data, error } = await supabaseAdmin.from("admin_kv").select("value").eq("path", path).maybeSingle()
  if (error) throw error
  const v = (data as any)?.value
  return v && typeof v === "object" ? (v as Record<string, EmailMessage>) : {}
}

async function saveMessages(uid: string, messages: Record<string, EmailMessage>): Promise<void> {
  const now = Date.now()
  const path = kvPathForMessages(uid)
  const row = { path, value: messages, updated_at: now, created_at: now }
  const { error } = await supabaseAdmin.from("admin_kv").upsert(row, { onConflict: "path" })
  if (error) throw error
}

async function loadOutbox(uid: string): Promise<Record<string, OutboxItem>> {
  const path = kvPathForOutbox(uid)
  const { data, error } = await supabaseAdmin.from("admin_kv").select("value").eq("path", path).maybeSingle()
  if (error) throw error
  const v = (data as any)?.value
  return v && typeof v === "object" ? (v as Record<string, OutboxItem>) : {}
}

async function saveOutbox(uid: string, outbox: Record<string, OutboxItem>): Promise<void> {
  const now = Date.now()
  const path = kvPathForOutbox(uid)
  const row = { path, value: outbox, updated_at: now, created_at: now }
  const { error } = await supabaseAdmin.from("admin_kv").upsert(row, { onConflict: "path" })
  if (error) throw error
}

function decodeMessageSource(source: unknown): string {
  if (!source) return ""
  if (typeof source === "string") return source
  if (source instanceof Uint8Array) return new TextDecoder().decode(source)
  if (source instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(source))
  const maybeBuffer = source as { buffer?: ArrayBuffer; byteOffset?: number; byteLength?: number }
  if (maybeBuffer?.buffer instanceof ArrayBuffer) {
    return new TextDecoder().decode(new Uint8Array(maybeBuffer.buffer, maybeBuffer.byteOffset || 0, maybeBuffer.byteLength))
  }
  return ""
}

function stripHtml(input: string): string {
  return String(input || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function bodyPreviewFromSource(source: string): string {
  const split = source.split(/\r?\n\r?\n/)
  const body = split.length > 1 ? split.slice(1).join("\n\n") : source
  return stripHtml(body).slice(0, 500)
}

async function parseBodyFromSource(source: string): Promise<{ body: string; bodyHtml: string; bodyPreview: string }> {
  if (!source) return { body: "", bodyHtml: "", bodyPreview: "" }
  try {
    const parsed = await simpleParser(source)
    const body = String(parsed.text || "").trim()
    const bodyHtml = typeof parsed.html === "string" ? parsed.html : ""
    const previewSource = body || bodyHtml || bodyPreviewFromSource(source)
    return {
      body: body || stripHtml(bodyHtml),
      bodyHtml,
      bodyPreview: stripHtml(previewSource).slice(0, 500),
    }
  } catch {
    const bodyPreview = bodyPreviewFromSource(source)
    return { body: bodyPreview, bodyHtml: "", bodyPreview }
  }
}

function base64UrlDecodeToString(value: string): string {
  const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/")
  if (!normalized) return ""
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")
  try {
    const binary = atob(padded)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    return new TextDecoder("utf-8").decode(bytes)
  } catch {
    return ""
  }
}

function collectGmailBodyParts(part: any, acc: { text: string[]; html: string[] }) {
  if (!part || typeof part !== "object") return
  const mimeType = String(part.mimeType || "").toLowerCase()
  const data = String(part.body?.data || "")
  if (data && mimeType === "text/plain") acc.text.push(base64UrlDecodeToString(data))
  if (data && mimeType === "text/html") acc.html.push(base64UrlDecodeToString(data))
  for (const child of Array.isArray(part.parts) ? part.parts : []) collectGmailBodyParts(child, acc)
}

function parseBodyFromGmailPayload(payload: any, snippet: string): { body: string; bodyHtml: string; bodyPreview: string } {
  const parts = { text: [] as string[], html: [] as string[] }
  collectGmailBodyParts(payload, parts)
  const body = parts.text.join("\n\n").trim()
  const bodyHtml = parts.html.join("\n\n").trim()
  const fallback = String(snippet || "")
  const previewSource = body || bodyHtml || fallback
  return {
    body: body || stripHtml(bodyHtml) || fallback,
    bodyHtml,
    bodyPreview: stripHtml(previewSource).slice(0, 500),
  }
}

function envelopeAddress(value: unknown): { name?: string; email?: string } {
  const v = value as { name?: string; address?: string }
  return {
    name: typeof v?.name === "string" ? v.name : undefined,
    email: typeof v?.address === "string" ? v.address : undefined,
  }
}

function envelopeAddresses(values: unknown): string {
  const rows = Array.isArray(values) ? values : []
  return rows
    .map((x) => envelopeAddress(x).email || "")
    .filter(Boolean)
    .join(", ")
}

async function openFirstMailbox(client: ImapFlow, names: string[]) {
  let lastError: unknown = null
  for (const name of names) {
    try {
      return await client.mailboxOpen(name)
    } catch (e) {
      lastError = e
    }
  }
  throw lastError || new Error(`Mailbox not found: ${names.join(", ")}`)
}

async function fetchMailboxMessages(opts: {
  mailbox: Awaited<ReturnType<typeof getMailboxAccountWithSecret>>
  mailboxNames: string[]
  direction: "inbound" | "outbound"
  labels: string[]
  limit?: number
}): Promise<{ messages: EmailMessage[]; outboxItems: OutboxItem[] }> {
  const mailbox = opts.mailbox
  if (!mailbox?.email || !mailbox.appPassword) return { messages: [], outboxItems: [] }

  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: mailbox.email, pass: mailbox.appPassword },
    logger: false,
  })

  await client.connect()
  try {
    const opened = await openFirstMailbox(client, opts.mailboxNames)
    const exists = Number(opened?.exists || 0)
    if (!exists) return { messages: [], outboxItems: [] }
    const limit = Math.max(1, opts.limit || 250)
    const start = Math.max(1, exists - limit + 1)
    const range = `${start}:*`
    const now = Date.now()
    const messages: EmailMessage[] = []
    const outboxItems: OutboxItem[] = []

    for await (const msg of client.fetch(range, { envelope: true, flags: true, uid: true, source: true })) {
      const envelope = (msg as any)?.envelope || {}
      const uid = String((msg as any)?.uid || "")
      if (!uid) continue
      const from = envelopeAddress(Array.isArray(envelope.from) ? envelope.from[0] : null)
      const to = envelopeAddresses(envelope.to)
      const cc = envelopeAddresses(envelope.cc)
      const bcc = envelopeAddresses(envelope.bcc)
      const source = decodeMessageSource((msg as any)?.source)
      const dateMs = envelope.date ? new Date(envelope.date).getTime() : NaN
      const receivedAt = Number.isFinite(dateMs) ? dateMs : now
      const flags = Array.from(((msg as any)?.flags || []) as Iterable<string>).map((x) => String(x).toLowerCase())
      const mailboxKey = opts.labels.includes("sent") ? "sent" : "inbox"
      const id = `gmail_${mailbox.id}_${mailboxKey}_${uid}`
      const subject = String(envelope.subject || "")
      const parsedBody = await parseBodyFromSource(source)
      const item: EmailMessage = {
        id,
        threadId: String(envelope.messageId || id),
        direction: opts.direction,
        from: from.email || (opts.direction === "outbound" ? mailbox.email : ""),
        fromName: from.name || (opts.direction === "outbound" ? mailbox.senderName : ""),
        to: to || (opts.direction === "inbound" ? mailbox.email : ""),
        cc,
        bcc,
        subject,
        bodyPreview: parsedBody.bodyPreview,
        body: parsedBody.body,
        bodyHtml: parsedBody.bodyHtml,
        receivedAt,
        createdAt: receivedAt,
        updatedAt: now,
        read: !flags.includes("\\seen".toLowerCase()),
        starred: flags.includes("\\flagged".toLowerCase()),
        important: false,
        labels: opts.labels,
      }
      messages.push(item)

      if (opts.direction === "outbound") {
        outboxItems.push({
          id,
          to: item.to,
          cc,
          bcc,
          subject,
          body: parsedBody.body,
          bodyHtml: parsedBody.bodyHtml,
          status: "sent",
          createdAt: receivedAt,
          updatedAt: now,
          createdBy: "",
          error: "",
          senderAccountId: `gmail-app:${mailbox.id}`,
          senderProvider: "gmail",
          senderEmail: mailbox.email,
          senderDisplayName: mailbox.senderName || "",
          senderAuthMethod: "gmailAppPassword",
          messageId: String(envelope.messageId || ""),
        })
      }
    }

    return { messages, outboxItems }
  } finally {
    await client.logout().catch(() => null)
  }
}

async function syncGmailAppPasswordMailboxes(uid: string): Promise<{ messages: EmailMessage[]; outbox: OutboxItem[]; count: number }> {
  const existingMap = await loadMessages(uid).catch(() => ({} as Record<string, EmailMessage>))
  const existingOutbox = await loadOutbox(uid).catch(() => ({} as Record<string, OutboxItem>))
  const publicMailboxes = await listAdminMailboxes(uid)
  const nextMessages: Record<string, EmailMessage> = { ...existingMap }
  const nextOutbox: Record<string, OutboxItem> = { ...existingOutbox }
  let count = 0

  for (const publicMailbox of publicMailboxes) {
    if (!publicMailbox.hasAppPassword) continue
    const mailbox = await getMailboxAccountWithSecret(supabaseAdmin, publicMailbox.id)
    if (!mailbox?.appPassword) continue

    if (publicMailbox.receiveEnabled !== false) {
      const inbox = await fetchMailboxMessages({
        mailbox,
        mailboxNames: ["INBOX"],
        direction: "inbound",
        labels: ["inbox"],
      })
      for (const message of inbox.messages) {
        nextMessages[message.id] = message
        count += 1
      }
    }

    if (publicMailbox.sendEnabled !== false) {
      const sent = await fetchMailboxMessages({
        mailbox,
        mailboxNames: ["[Gmail]/Sent Mail", "[Google Mail]/Sent Mail", "Sent Mail", "Sent"],
        direction: "outbound",
        labels: ["sent"],
      })
      for (const message of sent.messages) {
        nextMessages[message.id] = message
        count += 1
      }
      for (const item of sent.outboxItems) nextOutbox[item.id] = { ...item, createdBy: uid }
    }
  }

  await saveMessages(uid, nextMessages)
  await saveOutbox(uid, nextOutbox)
  const messages = Object.values(nextMessages).sort((a, b) => (b.receivedAt || b.updatedAt) - (a.receivedAt || a.updatedAt))
  const outbox = Object.values(nextOutbox).sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))
  return { messages, outbox, count }
}

async function syncGmailInbox(uid: string): Promise<{ messages: EmailMessage[]; count: number }> {
  try {
    const mailboxes = await listAdminMailboxes(uid)
    if (mailboxes.some((m) => m.hasAppPassword)) {
      const synced = await syncGmailAppPasswordMailboxes(uid)
      return { messages: synced.messages, count: synced.count }
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    throw new Error(`Gmail mailbox sync failed: ${msg}`)
  }

  const tokenId = `admin_default_default_${uid}_gmail`
  let accessToken = ""
  let fromEmail: string | null = null
  try {
    const auth = await getGmailAccessToken(tokenId)
    accessToken = auth.accessToken
    fromEmail = auth.fromEmail
  } catch {
    const existingMap = await loadMessages(uid).catch(() => ({} as Record<string, EmailMessage>))
    const messages = Object.values(existingMap).sort((a, b) => (b.receivedAt || b.updatedAt) - (a.receivedAt || a.updatedAt))
    return { messages, count: 0 }
  }

  const list = await gmailFetch(
    accessToken,
    "https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=50&labelIds=INBOX",
  )
  const ids = (Array.isArray(list?.messages) ? list.messages : []).map((m: any) => String(m?.id || "")).filter(Boolean)
  if (!ids.length) return { messages: [], count: 0 }

  const existingMap = await loadMessages(uid).catch(() => ({} as Record<string, EmailMessage>))
  const now = Date.now()

  const fetched = await Promise.all(ids.map(async (id) => {
    const msg = await gmailFetch(
      accessToken,
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=full&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`,
    )
    const headers = msg?.payload?.headers || []
    const fromRaw = headerValue(headers, "From")
    const toRaw = headerValue(headers, "To")
    const subject = headerValue(headers, "Subject")
    const dateRaw = headerValue(headers, "Date")
    const receivedAt = dateRaw ? Date.parse(dateRaw) : NaN
    const labelIds = Array.isArray(msg?.labelIds) ? msg.labelIds.map((x: any) => String(x)) : []
    const isUnread = labelIds.includes("UNREAD")
    const isStarred = labelIds.includes("STARRED")
    const isImportant = labelIds.includes("IMPORTANT")

    const fromParsed = parseEmailAddress(fromRaw)
    const toParsed = parseEmailAddress(toRaw)

    const prev = existingMap[id]
    const parsedBody = parseBodyFromGmailPayload(msg?.payload, String(msg?.snippet || ""))
    const merged: EmailMessage = {
      id,
      threadId: msg?.threadId ? String(msg.threadId) : prev?.threadId,
      direction: "inbound",
      from: fromParsed.email || fromRaw || "",
      fromName: fromParsed.name || prev?.fromName,
      to: toParsed.email || toRaw || (fromEmail || ""),
      subject: subject || prev?.subject || "",
      bodyPreview: parsedBody.bodyPreview || String(msg?.snippet || prev?.bodyPreview || ""),
      body: parsedBody.body || prev?.body || "",
      bodyHtml: parsedBody.bodyHtml || prev?.bodyHtml || "",
      receivedAt: Number.isFinite(receivedAt) ? receivedAt : prev?.receivedAt,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
      read: !isUnread,
      starred: isStarred,
      important: isImportant,
      labels: labelIds,
    }
    return merged
  }))

  const nextMap: Record<string, EmailMessage> = { ...existingMap }
  for (const m of fetched) nextMap[m.id] = m
  await saveMessages(uid, nextMap)

  const out = Object.values(nextMap).sort((a, b) => (b.receivedAt || b.updatedAt) - (a.receivedAt || a.updatedAt))
  return { messages: out, count: fetched.length }
}

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = ""
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}

function toRFC822(opts: { from: string; to: string; cc?: string; bcc?: string; subject: string; text: string }): string {
  const lines = [
    `From: ${opts.from}`,
    `To: ${opts.to}`,
    ...(opts.cc ? [`Cc: ${opts.cc}`] : []),
    ...(opts.bcc ? [`Bcc: ${opts.bcc}`] : []),
    `Subject: ${opts.subject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    opts.text,
  ]
  return lines.join("\r\n")
}

async function gmailSend(accessToken: string, rfc822: string): Promise<{ id?: string }> {
  const rawMsg = base64UrlEncodeBytes(new TextEncoder().encode(rfc822))
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ raw: rawMsg }),
  })
  const text = await res.text().catch(() => "")
  const payload = text ? JSON.parse(text) : {}
  if (!res.ok) {
    const msg = payload?.error?.message || `Gmail send failed (${res.status})`
    throw new Error(msg)
  }
  return payload
}

async function resolveAdminMailbox(item: OutboxItem): Promise<Awaited<ReturnType<typeof getMailboxAccountWithSecret>>> {
  const accountId = String(item.senderAccountId || "").trim()
  const mailboxId = accountId.startsWith("gmail-app:") ? accountId.slice("gmail-app:".length) : ""
  if (mailboxId && !mailboxId.includes("@")) {
    const selected = await getMailboxAccountWithSecret(supabaseAdmin, mailboxId)
    if (selected) return selected
  }

  const def = await getDefaultMailboxAccount(supabaseAdmin, {
    companyId: "admin",
    siteId: String(item.createdBy || "default").trim() || "default",
    subsiteId: "default",
    configType: "admin",
  })
  if (!def?.id) return null
  return getMailboxAccountWithSecret(supabaseAdmin, def.id)
}

async function listAdminMailboxes(uid: string) {
  return listMailboxAccounts(supabaseAdmin, {
    companyId: "admin",
    siteId: uid || "default",
    subsiteId: "default",
    configType: "admin",
  })
}

function appendSignature(body: string, signature?: string): string {
  const sig = String(signature || "").trim()
  if (!sig) return body
  return `${body || ""}${body ? "\n\n" : ""}${sig}`
}

type Action =
  | "listMessages"
  | "syncEmailInbox"
  | "patchMessages"
  | "deleteMessages"
  | "listOutbox"
  | "enqueueOutbox"
  | "deleteOutboxItems"
  | "retryOutboxItems"
  | "sendOutboxItems"

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)

  try {
    const token = getFirebaseBearerToken(req)
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401)
    const actor = await verifyFirebaseIdToken(token, { projectId: SERVER_KEYS.firebase.projectId })
    const uid = String(actor.uid || "").trim()
    if (!uid) return json({ ok: false, error: "Invalid user" }, 401)

    const raw = await req.json().catch(() => ({}))
    const data = raw && typeof raw === "object" && "data" in raw ? (raw as any).data : raw
    const action = String((data as any)?.action || "").trim() as Action

    if (action === "listMessages") {
      const map = await loadMessages(uid)
      const messages = Object.values(map).sort((a, b) => (b.receivedAt || b.updatedAt) - (a.receivedAt || a.updatedAt))
      return json({ ok: true, messages })
    }

    if (action === "syncEmailInbox") {
      const provider = String((data as any)?.provider || "gmail").trim()
      if (provider !== "gmail") return json({ ok: false, error: "Only gmail is supported" }, 400)
      const result = await syncGmailInbox(uid)
      const mailboxes = await listAdminMailboxes(uid).catch(() => [])
      return json({ ok: true, ...result, mailboxes })
    }

    if (action === "patchMessages") {
      const ids = Array.isArray((data as any)?.ids) ? (data as any).ids.map((x: any) => String(x)).filter(Boolean) : []
      const patch = (data as any)?.patch && typeof (data as any).patch === "object" ? (data as any).patch : {}
      if (!ids.length) return json({ ok: true, success: true })
      const map = await loadMessages(uid)
      const now = Date.now()
      for (const id of ids) {
        const prev = map[id]
        if (!prev) continue
        map[id] = { ...prev, ...(patch as any), id, updatedAt: now }
      }
      await saveMessages(uid, map)
      return json({ ok: true, success: true })
    }

    if (action === "deleteMessages") {
      const ids = Array.isArray((data as any)?.ids) ? (data as any).ids.map((x: any) => String(x)).filter(Boolean) : []
      if (!ids.length) return json({ ok: true, success: true })
      const map = await loadMessages(uid)
      for (const id of ids) delete map[id]
      await saveMessages(uid, map)
      return json({ ok: true, success: true })
    }

    if (action === "listOutbox") {
      const map = await loadOutbox(uid)
      const items = Object.values(map).sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))
      return json({ ok: true, outbox: items })
    }

    if (action === "enqueueOutbox") {
      const item = (data as any)?.item && typeof (data as any).item === "object" ? (data as any).item : null
      if (!item) return json({ ok: false, error: "Missing item" }, 400)
      const now = Date.now()
      const id = String(item.id || crypto.randomUUID?.() || `${now}`).trim()
      const next: OutboxItem = {
        id,
        to: String(item.to || "").trim(),
        cc: String(item.cc || "").trim() || "",
        bcc: String(item.bcc || "").trim() || "",
        subject: String(item.subject || "").trim(),
        body: String(item.body || ""),
        bodyHtml: item.bodyHtml ? String(item.bodyHtml) : "",
        status: (item.status === "draft" ? "draft" : "queued") as any,
        createdAt: typeof item.createdAt === "number" ? item.createdAt : now,
        updatedAt: now,
        createdBy: uid,
        inReplyTo: item.inReplyTo ? String(item.inReplyTo) : "",
        parentMessageId: item.parentMessageId ? String(item.parentMessageId) : "",
        senderProvider: "gmail",
        senderAuthMethod: item.senderAuthMethod === "oauth" ? "oauth" : "gmailAppPassword",
        senderEmail: item.senderEmail ? String(item.senderEmail) : "",
        senderDisplayName: item.senderDisplayName ? String(item.senderDisplayName) : "",
        senderSignature: item.senderSignature ? String(item.senderSignature) : "",
        senderAccountId: item.senderAccountId ? String(item.senderAccountId) : "",
        error: "",
      }
      const map = await loadOutbox(uid)
      map[id] = next
      await saveOutbox(uid, map)
      return json({ ok: true, id, item: next })
    }

    if (action === "deleteOutboxItems") {
      const ids = Array.isArray((data as any)?.ids) ? (data as any).ids.map((x: any) => String(x)).filter(Boolean) : []
      if (!ids.length) return json({ ok: true, success: true })
      const map = await loadOutbox(uid)
      for (const id of ids) delete map[id]
      await saveOutbox(uid, map)
      return json({ ok: true, success: true })
    }

    if (action === "retryOutboxItems") {
      const ids = Array.isArray((data as any)?.ids) ? (data as any).ids.map((x: any) => String(x)).filter(Boolean) : []
      if (!ids.length) return json({ ok: true, success: true })
      const map = await loadOutbox(uid)
      const now = Date.now()
      for (const id of ids) {
        const prev = map[id]
        if (!prev) continue
        map[id] = { ...prev, status: "queued", error: "", updatedAt: now }
      }
      await saveOutbox(uid, map)
      return json({ ok: true, success: true })
    }

    if (action === "sendOutboxItems") {
      const ids = Array.isArray((data as any)?.ids) ? (data as any).ids.map((x: any) => String(x)).filter(Boolean) : []
      if (!ids.length) return json({ ok: true, success: true })

      const map = await loadOutbox(uid)
      const messages = await loadMessages(uid).catch(() => ({} as Record<string, EmailMessage>))
      const now = Date.now()
      const results: Record<string, { ok: boolean; error?: string; messageId?: string }> = {}
      for (const id of ids) {
        const item = map[id]
        if (!item) continue
        if (item.status === "sent") continue
        if (!item.to || !item.subject) {
          map[id] = { ...item, status: "failed", error: "Missing to/subject", updatedAt: now }
          results[id] = { ok: false, error: "Missing to/subject" }
          continue
        }
        try {
          let sent: { id?: string } = {}
          if (item.senderAuthMethod === "oauth") {
            const tokenId = `admin_default_default_${uid}_gmail`
            const { accessToken, fromEmail } = await getGmailAccessToken(tokenId)
            const rfc822 = toRFC822({
              from: fromEmail || "me",
              to: item.to,
              cc: item.cc,
              bcc: item.bcc,
              subject: item.subject,
              text: appendSignature(item.body || "", item.senderSignature),
            })
            sent = await gmailSend(accessToken, rfc822)
          } else {
            const mailbox = await resolveAdminMailbox({ ...item, createdBy: uid })
            if (!mailbox?.email || !mailbox.appPassword) {
              throw new Error("Admin Gmail mailbox not configured. Add a Gmail mailbox with an app password in Emails settings.")
            }
            if (!mailbox.sendEnabled) {
              throw new Error("Selected Gmail mailbox is not enabled for sending.")
            }
            if (item.senderEmail && item.senderEmail.toLowerCase() !== mailbox.email.toLowerCase()) {
              throw new Error("Selected Gmail sender does not match the configured mailbox.")
            }
            const transporter = nodemailer.createTransport({
              service: "gmail",
              auth: { user: mailbox.email, pass: mailbox.appPassword },
            })
            const senderName = String(item.senderDisplayName || mailbox.senderName || "1Stop Admin").trim()
            const from = senderName ? `"${senderName}" <${mailbox.email}>` : mailbox.email
            const info = await transporter.sendMail({
              from,
              to: item.to,
              cc: item.cc || undefined,
              bcc: item.bcc || undefined,
              subject: item.subject,
              text: appendSignature(item.body || "", item.senderSignature),
              html: appendSignature(item.bodyHtml || item.body || "", item.senderSignature).replace(/\n/g, "<br>"),
            })
            sent = { id: String(info.messageId || "") }
          }
          const messageId = String(sent?.id || "")
          map[id] = { ...item, status: "sent", error: "", messageId, updatedAt: now }
          messages[`sent_${id}`] = {
            id: `sent_${id}`,
            threadId: item.parentMessageId || item.inReplyTo || undefined,
            direction: "outbound",
            from: item.senderEmail || "",
            fromName: item.senderDisplayName || "",
            to: item.to,
            cc: item.cc || "",
            bcc: item.bcc || "",
            subject: item.subject,
            bodyPreview: String(item.body || "").replace(/<[^>]+>/g, "").slice(0, 240),
            body: item.body,
            bodyHtml: item.bodyHtml || "",
            receivedAt: now,
            createdAt: item.createdAt || now,
            updatedAt: now,
            read: true,
            starred: false,
            important: false,
            labels: ["sent"],
            inReplyTo: item.inReplyTo || "",
            parentMessageId: item.parentMessageId || "",
          } as EmailMessage
          results[id] = { ok: true, messageId }
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e)
          map[id] = { ...item, status: "failed", error: msg, updatedAt: now }
          results[id] = { ok: false, error: msg }
        }
      }
      await saveOutbox(uid, map)
      await saveMessages(uid, messages)
      return json({ ok: true, success: true, results })
    }

    return json({ ok: false, error: "Unknown action" }, 400)
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500)
  }
})
