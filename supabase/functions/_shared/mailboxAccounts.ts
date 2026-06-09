import type { SupabaseClient } from "npm:@supabase/supabase-js@2"
import { decryptSecret, encryptSecret } from "./secretsCrypto.ts"

export type MailboxConfigType = "bookings" | "hr" | "stock" | "admin"

export type MailboxAccountRow = {
  id: string
  company_id: string
  site_id: string | null
  subsite_id: string | null
  config_type: MailboxConfigType
  email: string
  sender_name: string | null
  app_password_enc: string
  is_default: boolean
  send_enabled: boolean
  receive_enabled: boolean
  updated_at: number
}

export type MailboxAccountPublic = {
  id: string
  email: string
  senderName: string
  isDefault: boolean
  sendEnabled: boolean
  receiveEnabled: boolean
  hasAppPassword: boolean
  updatedAt: number
}

function scopeIds(siteId?: string, subsiteId?: string) {
  return {
    site_id: String(siteId ?? "default").trim() || "default",
    subsite_id: String(subsiteId ?? "default").trim() || "default",
  }
}

function toPublic(row: MailboxAccountRow): MailboxAccountPublic {
  return {
    id: row.id,
    email: row.email,
    senderName: String(row.sender_name || ""),
    isDefault: Boolean(row.is_default),
    sendEnabled: row.send_enabled !== false,
    receiveEnabled: row.receive_enabled !== false,
    hasAppPassword: Boolean(row.app_password_enc),
    updatedAt: typeof row.updated_at === "number" ? row.updated_at : Date.now(),
  }
}

export async function listMailboxAccounts(
  supabase: SupabaseClient,
  args: { companyId: string; siteId?: string; subsiteId?: string; configType: MailboxConfigType },
): Promise<MailboxAccountPublic[]> {
  const { site_id, subsite_id } = scopeIds(args.siteId, args.subsiteId)
  const { data, error } = await supabase
    .from("mailbox_secret_settings")
    .select("*")
    .eq("company_id", args.companyId)
    .eq("site_id", site_id)
    .eq("subsite_id", subsite_id)
    .eq("config_type", args.configType)
    .order("is_default", { ascending: false })
    .order("email", { ascending: true })
  if (error) throw new Error(error.message)
  return (data || []).map((r) => toPublic(r as MailboxAccountRow))
}

export async function getDefaultMailboxAccount(
  supabase: SupabaseClient,
  args: { companyId: string; siteId?: string; subsiteId?: string; configType: MailboxConfigType },
): Promise<MailboxAccountPublic | null> {
  const list = await listMailboxAccounts(supabase, args)
  return list.find((m) => m.isDefault) || list[0] || null
}

export async function getMailboxAccountWithSecret(
  supabase: SupabaseClient,
  mailboxId: string,
): Promise<(MailboxAccountPublic & { appPassword: string }) | null> {
  const { data, error } = await supabase.from("mailbox_secret_settings").select("*").eq("id", mailboxId).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  const row = data as MailboxAccountRow
  const secret = await decryptSecret(String(row.app_password_enc || ""))
  if (!secret) return null
  return { ...toPublic(row), appPassword: secret }
}

export async function upsertMailboxAccount(
  supabase: SupabaseClient,
  args: {
    companyId: string
    siteId?: string
    subsiteId?: string
    configType: MailboxConfigType
    mailboxId?: string
    email: string
    senderName?: string
    appPasswordPlain?: string
    sendEnabled?: boolean
    receiveEnabled?: boolean
    makeDefault?: boolean
  },
): Promise<MailboxAccountPublic> {
  const { site_id, subsite_id } = scopeIds(args.siteId, args.subsiteId)
  const email = String(args.email || "").trim().toLowerCase()
  if (!email) throw new Error("email is required")

  const now = Date.now()
  let existing: MailboxAccountRow | null = null
  if (args.mailboxId) {
    const { data, error } = await supabase.from("mailbox_secret_settings").select("*").eq("id", args.mailboxId).maybeSingle()
    if (error) throw new Error(error.message)
    existing = (data as MailboxAccountRow) || null
  } else {
    const { data, error } = await supabase
      .from("mailbox_secret_settings")
      .select("*")
      .eq("company_id", args.companyId)
      .eq("site_id", site_id)
      .eq("subsite_id", subsite_id)
      .eq("config_type", args.configType)
    if (error) throw new Error(error.message)
    existing =
      ((data || []) as MailboxAccountRow[]).find((row) => String(row.email || "").trim().toLowerCase() === email) ||
      null
  }

  let passwordPlain = String(args.appPasswordPlain || "").trim()
  if (!passwordPlain && existing?.app_password_enc) {
    passwordPlain = await decryptSecret(String(existing.app_password_enc))
  }
  if (!passwordPlain) throw new Error("appPassword is required")

  const enc = await encryptSecret(passwordPlain)
  const list = await listMailboxAccounts(supabase, {
    companyId: args.companyId,
    siteId: args.siteId,
    subsiteId: args.subsiteId,
    configType: args.configType,
  })
  const shouldDefault = args.makeDefault === true || list.length === 0 || Boolean(existing?.is_default)

  if (shouldDefault) {
    await supabase
      .from("mailbox_secret_settings")
      .update({ is_default: false, updated_at: now })
      .eq("company_id", args.companyId)
      .eq("site_id", site_id)
      .eq("subsite_id", subsite_id)
      .eq("config_type", args.configType)
  }

  const row = {
    id: existing?.id || args.mailboxId || crypto.randomUUID(),
    company_id: args.companyId,
    site_id,
    subsite_id,
    config_type: args.configType,
    email,
    sender_name: String(args.senderName || existing?.sender_name || "").trim() || null,
    app_password_enc: enc,
    is_default: shouldDefault,
    send_enabled: args.sendEnabled !== false,
    receive_enabled: args.receiveEnabled !== false,
    updated_at: now,
    created_at: typeof (existing as any)?.created_at === "number" ? (existing as any).created_at : now,
  }

  const { data, error } = await supabase.from("mailbox_secret_settings").upsert(row, { onConflict: "id" }).select("*").maybeSingle()
  if (error) throw new Error(error.message)
  return toPublic((data || row) as MailboxAccountRow)
}

export async function deleteMailboxAccount(supabase: SupabaseClient, mailboxId: string): Promise<void> {
  const { data: row, error: selErr } = await supabase.from("mailbox_secret_settings").select("*").eq("id", mailboxId).maybeSingle()
  if (selErr) throw new Error(selErr.message)
  if (!row) return
  const wasDefault = Boolean((row as MailboxAccountRow).is_default)
  const { error } = await supabase.from("mailbox_secret_settings").delete().eq("id", mailboxId)
  if (error) throw new Error(error.message)

  if (wasDefault) {
    const r = row as MailboxAccountRow
    const { data: rest } = await supabase
      .from("mailbox_secret_settings")
      .select("id")
      .eq("company_id", r.company_id)
      .eq("site_id", r.site_id || "default")
      .eq("subsite_id", r.subsite_id || "default")
      .eq("config_type", r.config_type)
      .order("updated_at", { ascending: false })
      .limit(1)
    const nextId = rest?.[0]?.id
    if (nextId) await setDefaultMailboxAccount(supabase, String(nextId))
  }
}

export async function setDefaultMailboxAccount(supabase: SupabaseClient, mailboxId: string): Promise<MailboxAccountPublic> {
  const { data: row, error: selErr } = await supabase.from("mailbox_secret_settings").select("*").eq("id", mailboxId).maybeSingle()
  if (selErr) throw new Error(selErr.message)
  if (!row) throw new Error("Mailbox not found")
  const r = row as MailboxAccountRow
  const now = Date.now()
  await supabase
    .from("mailbox_secret_settings")
    .update({ is_default: false, updated_at: now })
    .eq("company_id", r.company_id)
    .eq("site_id", r.site_id || "default")
    .eq("subsite_id", r.subsite_id || "default")
    .eq("config_type", r.config_type)
  const { data, error } = await supabase
    .from("mailbox_secret_settings")
    .update({ is_default: true, updated_at: now })
    .eq("id", mailboxId)
    .select("*")
    .maybeSingle()
  if (error) throw new Error(error.message)
  return toPublic((data || row) as MailboxAccountRow)
}
