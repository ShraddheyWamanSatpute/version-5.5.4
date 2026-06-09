import React, { useCallback, useEffect, useMemo, useState } from "react"
import { Box } from "@mui/material"
import {
  Inbox as InboxIcon,
  Outbox as OutboxIcon,
  Settings as SettingsIcon,
  Help as GuideIcon,
} from "@mui/icons-material"
import { useAdmin } from "../backend/context/AdminContext"
import { APP_KEYS } from "../backend/config/keys"
import { db, onValue, push, ref, remove, set, update } from "../backend/services/Firebase"
import { getAuth } from "firebase/auth"
import CollapsibleTabHeader from "../../app/frontend/components/reusable/CollapsibleTabHeader"
import EmailInbox from "./email/EmailInbox"
import EmailOutbox from "./email/EmailOutbox"
import EmailCompose from "./email/EmailCompose"
import EmailMessageView from "./email/EmailMessageView"
import EmailSettings from "./email/EmailSettings"
import EmailSetupGuide from "./email/EmailSetupGuide"
import { AdminPageShell, AdminSectionCard } from "./shared/AdminPageShell"
import type {
  EmailMessage,
  OutboxItem,
  EmailProvider,
  EmailDirection,
  OutboxStatus,
  GmailAppPasswordConfig,
  EmailAccountConfig,
  ComposeState,
} from "./email/types"
import type { MailboxAccount } from "../../app/frontend/components/reusable/GmailMailboxIntegrationSettings"

type TabKey = "inbox" | "outbox" | "settings" | "guide"

const AdminEmail: React.FC = () => {
  const { state } = useAdmin()
  const companyId = "admin"
  const uid = state.user?.uid || ""

  // --- Tab state ---
  const [tab, setTab] = useState<TabKey>("inbox")
  const [isTabsExpanded, setIsTabsExpanded] = useState(true)

  // --- Data state ---
  const [messages, setMessages] = useState<EmailMessage[]>([])
  const [outbox, setOutbox] = useState<OutboxItem[]>([])
  const [oauthStatus, setOauthStatus] = useState<{ gmail?: any; outlook?: any } | null>(null)
  const [storedAccounts, setStoredAccounts] = useState<EmailAccountConfig[]>([])
  const [gmailMailbox, setGmailMailbox] = useState<GmailAppPasswordConfig>({
    email: "",
    senderName: "1Stop Admin",
    appPassword: "",
  })
  const [gmailMailboxes, setGmailMailboxes] = useState<MailboxAccount[]>([])
  const [inboxAccountFilter, setInboxAccountFilter] = useState<string>("all")
  const [outboxAccountFilter, setOutboxAccountFilter] = useState<string>("all")

  const edgeBase = useMemo(() => {
    const root = String(APP_KEYS.supabase?.url || "").trim().replace(/\/+$/, "")
    return root ? `${root}/functions/v1` : ""
  }, [])

  const edgeAuthHeaders = useCallback(async () => {
    const token = await getAuth().currentUser?.getIdToken()
    if (!token) throw new Error("Not authenticated")
    return {
      apikey: String(APP_KEYS.supabase?.anonKey || ""),
      Authorization: `Bearer ${String(APP_KEYS.supabase?.anonKey || "")}`,
      "x-firebase-authorization": `Bearer ${token}`,
    } as Record<string, string>
  }, [])

  const isLocalProxy = false

  const loadEdgeMessages = useCallback(async () => {
    if (!uid || APP_KEYS.dataProvider !== "supabase" || !edgeBase || isLocalProxy) return
    try {
      const resp = await fetch(`${edgeBase}/admin-email`, {
        method: "POST",
        headers: { ...(await edgeAuthHeaders()), "Content-Type": "application/json" },
        body: JSON.stringify({ data: { action: "listMessages" } }),
      })
      if (!resp.ok) return
      const data = await resp.json().catch(() => ({}))
      const rows: EmailMessage[] = Array.isArray(data?.messages) ? data.messages : []
      setMessages(rows)
    } catch {
      // admin-email edge function may not be deployed yet; fall back silently
    }
  }, [uid, edgeBase, edgeAuthHeaders, isLocalProxy])

  const loadEdgeOutbox = useCallback(async () => {
    if (!uid || APP_KEYS.dataProvider !== "supabase" || !edgeBase || isLocalProxy) return
    try {
      const resp = await fetch(`${edgeBase}/admin-email`, {
        method: "POST",
        headers: { ...(await edgeAuthHeaders()), "Content-Type": "application/json" },
        body: JSON.stringify({ data: { action: "listOutbox" } }),
      })
      if (!resp.ok) return
      const data = await resp.json().catch(() => ({}))
      const rows: OutboxItem[] = Array.isArray(data?.outbox) ? data.outbox : []
      setOutbox(rows)
    } catch {
      // admin-email edge function may not be deployed yet; fall back silently
    }
  }, [uid, edgeBase, edgeAuthHeaders, isLocalProxy])

  // --- Compose state ---
  const [composeOpen, setComposeOpen] = useState(false)
  const [composeMode, setComposeMode] = useState<"compose" | "reply" | "forward">("compose")
  const [composeInitial, setComposeInitial] = useState<Partial<ComposeState>>({})
  const [composeReplyTo, setComposeReplyTo] = useState<EmailMessage | null>(null)
  const [composeForwardFrom, setComposeForwardFrom] = useState<EmailMessage | null>(null)
  const [selectedAccount, setSelectedAccount] = useState<string>("")

  // --- Message view state ---
  const [viewingMessageId, setViewingMessageId] = useState<string | null>(null)
  const [viewingSource, setViewingSource] = useState<"inbox" | "outbox">("inbox")

  // Keep the viewed message always in sync with the live data arrays
  const viewingMessage = useMemo((): EmailMessage | null => {
    if (!viewingMessageId) return null
    if (viewingSource === "inbox") {
      return messages.find((m) => m.id === viewingMessageId) || null
    }
    // For outbox items, derive from live outbox array
    const item = outbox.find((o) => o.id === viewingMessageId)
    if (!item) return null
      const fromEmail = item.senderEmail || gmailMailbox.email || ""
      return {
        id: item.id,
        direction: "outbound" as EmailDirection,
        from: fromEmail,
        fromName: item.senderDisplayName || "",
        to: item.to,
        cc: item.cc,
        bcc: item.bcc,
      subject: item.subject,
      body: item.body,
      bodyHtml: item.bodyHtml,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    }
  }, [viewingMessageId, viewingSource, messages, outbox, gmailMailbox.email])

  const accounts = useMemo(() => {
    const byId = new Map(storedAccounts.map((account) => [account.id, account]))
    const byProviderEmail = new Map(
      storedAccounts.map((account) => [`${account.provider}:${account.email.toLowerCase()}`, account]),
    )

    const sources: EmailAccountConfig[] = []
    for (const mb of gmailMailboxes) {
      const email = String(mb.email || "").trim()
      if (!email || !mb.hasAppPassword) continue
      sources.push({
        id: `gmail-app:${mb.id}`,
        provider: "gmail",
        email,
        displayName: String(mb.senderName || "").trim() || email,
        color: "#4285f4",
        connected: true,
        appPasswordConfigured: true,
        authMethod: "gmailAppPassword",
        sendEnabled: mb.sendEnabled,
        receiveEnabled: mb.receiveEnabled,
        isDefault: mb.isDefault,
      })
    }
    return sources.map((source) => {
      const existing = byId.get(source.id) || byProviderEmail.get(`${source.provider}:${source.email.toLowerCase()}`)
      return {
        ...source,
        ...existing,
        id: source.id,
        provider: source.provider,
        email: source.email,
        connected: source.connected,
        appPasswordConfigured: source.appPasswordConfigured,
        authMethod: source.authMethod,
        displayName: existing?.displayName || source.displayName,
        color: existing?.color || source.color,
      }
    })
  }, [gmailMailboxes, storedAccounts])

  const inboxAccountOptions = useMemo(
    () => [
      { id: "all", label: "All mailboxes" },
      ...accounts
        .filter((a) => a.receiveEnabled !== false && (a.connected || a.appPasswordConfigured))
        .map((a) => ({ id: a.id, label: a.displayName || a.email })),
    ],
    [accounts],
  )

  const outboxAccountOptions = useMemo(
    () => [
      { id: "all", label: "All mailboxes" },
      ...accounts
        .filter((a) => a.sendEnabled !== false && (a.connected || a.appPasswordConfigured))
        .map((a) => ({ id: a.id, label: a.displayName || a.email })),
    ],
    [accounts],
  )

  const filteredInboxMessages = useMemo(() => {
    const inbound = messages.filter((m) => m.direction !== "outbound")
    if (inboxAccountFilter === "all") return inbound
    const acc = accounts.find((a) => a.id === inboxAccountFilter)
    if (!acc) return inbound
    const mailbox = acc.email.trim().toLowerCase()
    return inbound.filter((m) => String(m.to || "").toLowerCase().includes(mailbox))
  }, [messages, inboxAccountFilter, accounts])

  const filteredOutboxItems = useMemo(() => {
    if (outboxAccountFilter === "all") return outbox
    const acc = accounts.find((a) => a.id === outboxAccountFilter)
    if (!acc) return outbox
    const mailbox = acc.email.trim().toLowerCase()
    return outbox.filter(
      (o) =>
        o.senderAccountId === acc.id ||
        String(o.senderEmail || "").trim().toLowerCase() === mailbox,
    )
  }, [outbox, outboxAccountFilter, accounts])

  // --- Account colors (derived) ---
  const accountColors = useMemo(() => {
    const map: Record<string, string> = {}
    accounts.forEach((a) => { map[a.email] = a.color })
    return map
  }, [accounts])

  // ========== FIREBASE SUBSCRIPTIONS ==========

  useEffect(() => {
    if (!uid) return
    if (APP_KEYS.dataProvider === "supabase") {
      loadEdgeMessages().catch(() => null)
      loadEdgeOutbox().catch(() => null)
      return
    }
    const msgRef = ref(db, `admin/email/users/${uid}/messages`)
    const outRef = ref(db, `admin/email/users/${uid}/outbox`)
    const accRef = ref(db, `admin/email/users/${uid}/emailAccounts`)

    const unsubMsg = onValue(msgRef, (snap) => {
      const val = snap.val() || {}
      const rows: EmailMessage[] = Object.entries(val).map(([id, raw]: any) => ({
        id,
        threadId: raw?.threadId || undefined,
        direction: (raw?.direction as EmailDirection) || "inbound",
        from: raw?.from || "",
        fromName: raw?.fromName || "",
        to: raw?.to || "",
        cc: raw?.cc || "",
        bcc: raw?.bcc || "",
        replyTo: raw?.replyTo || "",
        subject: raw?.subject || "",
        bodyPreview: raw?.bodyPreview || "",
        body: raw?.body || "",
        bodyHtml: raw?.bodyHtml || "",
        receivedAt: raw?.receivedAt || undefined,
        createdAt: raw?.createdAt || Date.now(),
        updatedAt: raw?.updatedAt || Date.now(),
        read: raw?.read ?? false,
        starred: raw?.starred ?? false,
        important: raw?.important ?? false,
        labels: raw?.labels || [],
        attachments: raw?.attachments || [],
        inReplyTo: raw?.inReplyTo || "",
        parentMessageId: raw?.parentMessageId || "",
      }))
      rows.sort((a, b) => (b.receivedAt || b.updatedAt) - (a.receivedAt || a.updatedAt))
      setMessages(rows)
    })

    const unsubOut = onValue(outRef, (snap) => {
      const val = snap.val() || {}
      const rows: OutboxItem[] = Object.entries(val).map(([id, raw]: any) => ({
        id,
        to: raw?.to || "",
        cc: raw?.cc || "",
        bcc: raw?.bcc || "",
        subject: raw?.subject || "",
        body: raw?.body || "",
        bodyHtml: raw?.bodyHtml || "",
        status: (raw?.status as OutboxStatus) || "queued",
        createdAt: raw?.createdAt || Date.now(),
        updatedAt: raw?.updatedAt || Date.now(),
        createdBy: raw?.createdBy || "",
        error: raw?.error || "",
        attachments: raw?.attachments || [],
        inReplyTo: raw?.inReplyTo || "",
        parentMessageId: raw?.parentMessageId || "",
        scheduledAt: raw?.scheduledAt || undefined,
        senderAccountId: raw?.senderAccountId || "",
        senderProvider: raw?.senderProvider || undefined,
        senderEmail: raw?.senderEmail || "",
        senderDisplayName: raw?.senderDisplayName || "",
        senderSignature: raw?.senderSignature || "",
        senderAuthMethod: raw?.senderAuthMethod || undefined,
      }))
      rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      setOutbox(rows)
    })

    const unsubAcc = onValue(accRef, (snap) => {
      const val = snap.val() || {}
      const rows: EmailAccountConfig[] = Object.entries(val).map(([id, raw]: any) => ({
        id,
        provider: raw?.provider || "gmail",
        email: raw?.email || "",
        displayName: raw?.displayName || "",
        color: raw?.color || "#4285f4",
        signature: raw?.signature || "",
        isDefault: raw?.isDefault ?? false,
        connected: raw?.connected ?? false,
        lastSyncAt: raw?.lastSyncAt || undefined,
        appPasswordConfigured: raw?.appPasswordConfigured ?? false,
        authMethod: raw?.authMethod || undefined,
      }))
      setStoredAccounts(rows)
    })

    return () => { unsubMsg(); unsubOut(); unsubAcc() }
  }, [uid, loadEdgeMessages, loadEdgeOutbox])

  useEffect(() => {
    if (!accounts.length) {
      if (selectedAccount) setSelectedAccount("")
      return
    }
    const hasSelected = accounts.some((account) => account.id === selectedAccount)
    if (hasSelected) return
    const def = accounts.find((account) => account.isDefault) || accounts[0]
    if (def?.id) setSelectedAccount(def.id)
  }, [accounts, selectedAccount])

  // Load Gmail App Password config
  useEffect(() => {
    if (!uid) return
    if (APP_KEYS.dataProvider === "supabase") return
    const cfgRef = ref(db, `admin/email/users/${uid}/gmailAppPasswordConfig`)
    const unsub = onValue(cfgRef, (snap) => {
      const v = snap.val() || {}
      setGmailMailbox((prev) => ({
        email: String(v?.email || prev.email || ""),
        senderName: String(v?.senderName || prev.senderName || "1Stop Admin"),
        appPassword: "",
        updatedAt: typeof v?.updatedAt === "number" ? v.updatedAt : prev.updatedAt,
      }))
    })
    return () => unsub()
  }, [uid])

  // ========== OAuth / Sync ==========

  const refreshOAuth = useCallback(async () => {
    if (isLocalProxy) {
      setOauthStatus(null)
      return
    }
    try {
      if (APP_KEYS.dataProvider === "supabase" && edgeBase) {
        const url = new URL(`${edgeBase}/oauth-status`)
        url.searchParams.set("company_id", companyId)
        url.searchParams.set("site_id", "default")
        url.searchParams.set("subsite_id", "default")
        if (uid) url.searchParams.set("user_id", uid)
        const resp = await fetch(url.toString(), { method: "GET", headers: await edgeAuthHeaders() })
        const data = await resp.json()
        setOauthStatus(data)
        return
      }

      const fnBase = getFunctionsFetchBaseUrl({
        projectId: APP_KEYS.firebase.projectId,
        region: APP_KEYS.firebase.functionsRegion,
      })
      const url = new URL(`${fnBase}/checkOAuthStatus`, window.location.origin)
      url.searchParams.set("company_id", companyId)
      url.searchParams.set("site_id", "default")
      url.searchParams.set("subsite_id", "default")
      if (uid) url.searchParams.set("user_id", uid)
      const resp = await fetch(url.toString())
      const data = await resp.json()
      setOauthStatus(data)
    } catch {
      setOauthStatus(null)
    }
  }, [companyId, uid, isLocalProxy, edgeBase, edgeAuthHeaders])

  useEffect(() => {
    refreshOAuth()
  }, [refreshOAuth])

  const beginOAuth = useCallback((provider: EmailProvider) => {
    if (APP_KEYS.dataProvider === "supabase" && edgeBase) {
      const endpoint = provider === "gmail" ? "oauth-google" : "oauth-outlook"
      const url = new URL(`${edgeBase}/${endpoint}`)
      url.searchParams.set("op", "oauth")
      url.searchParams.set("company_id", companyId)
      url.searchParams.set("site_id", "default")
      url.searchParams.set("subsite_id", "default")
      if (uid) url.searchParams.set("user_id", uid)
      url.searchParams.set("return_url", `${window.location.origin}/Email`)
      url.searchParams.set("return_origin", window.location.origin)
      window.location.href = url.toString()
      return
    }

    const fnBase = getFunctionsBaseUrl({
      projectId: APP_KEYS.firebase.projectId,
      region: APP_KEYS.firebase.functionsRegion,
    })
    const endpoint = provider === "gmail" ? "oauthGoogle" : "oauthOutlook"
    const url = new URL(`${fnBase}/${endpoint}`)
    url.searchParams.set("company_id", companyId)
    url.searchParams.set("site_id", "default")
    url.searchParams.set("subsite_id", "default")
    if (uid) url.searchParams.set("user_id", uid)
    // Send full origin so the callback can redirect back to this app, not the Cloud Functions host
    url.searchParams.set("return_url", `${window.location.origin}/Email`)
    window.location.href = url.toString()
  }, [companyId, uid])

  const disconnectProvider = useCallback(async (provider: EmailProvider) => {
    if (isLocalProxy) return
    if (APP_KEYS.dataProvider === "supabase" && edgeBase) {
      const tokenDocId = `${companyId}_default_default_${uid || "default"}_${provider}`
      const resp = await fetch(`${edgeBase}/oauth-disconnect`, {
        method: "POST",
        headers: {
          ...(await edgeAuthHeaders()),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ data: { tokenDocId } }),
      })
      await resp.json().catch(() => null)
    } else {
      const fnBase = getFunctionsFetchBaseUrl({
        projectId: APP_KEYS.firebase.projectId,
        region: APP_KEYS.firebase.functionsRegion,
      })
      const url = new URL(`${fnBase}/disconnectOAuth`, window.location.origin)
      url.searchParams.set("company_id", companyId)
      url.searchParams.set("site_id", "default")
      url.searchParams.set("subsite_id", "default")
      url.searchParams.set("provider", provider)
      if (uid) url.searchParams.set("user_id", uid)
      await fetch(url.toString())
    }
    await refreshOAuth()
  }, [companyId, uid, refreshOAuth, isLocalProxy, edgeBase, edgeAuthHeaders])

  const syncInbox = useCallback(async (provider: EmailProvider) => {
    if (isLocalProxy) return
    if (APP_KEYS.dataProvider === "supabase" && edgeBase) {
      const resp = await fetch(`${edgeBase}/admin-email`, {
        method: "POST",
        headers: { ...(await edgeAuthHeaders()), "Content-Type": "application/json" },
        body: JSON.stringify({ data: { action: "syncEmailInbox", provider } }),
      })
      const data = await resp.json().catch(() => ({}))
      if (!resp.ok || data?.ok === false) throw new Error(data?.error || `Failed to sync Gmail (${resp.status})`)
      await loadEdgeMessages().catch(() => null)
      await loadEdgeOutbox().catch(() => null)
      return
    }

    const fnBase = getFunctionsFetchBaseUrl({
      projectId: APP_KEYS.firebase.projectId,
      region: APP_KEYS.firebase.functionsRegion,
    })
    const url = new URL(`${fnBase}/syncEmailInbox`, window.location.origin)
    url.searchParams.set("company_id", companyId)
    url.searchParams.set("site_id", "default")
    url.searchParams.set("subsite_id", "default")
    url.searchParams.set("provider", provider)
    if (uid) url.searchParams.set("user_id", uid)
    await fetch(url.toString())
  }, [companyId, uid, isLocalProxy, edgeBase, edgeAuthHeaders, loadEdgeMessages, loadEdgeOutbox])

  const syncAllInboxes = useCallback(async () => {
    await syncInbox("gmail")
  }, [syncInbox])

  // ========== MESSAGE ACTIONS ==========

  const patchEdgeMessages = useCallback(async (ids: string[], patch: Record<string, any>) => {
    if (!uid || APP_KEYS.dataProvider !== "supabase" || !edgeBase || isLocalProxy) return false
    const resp = await fetch(`${edgeBase}/admin-email`, {
      method: "POST",
      headers: { ...(await edgeAuthHeaders()), "Content-Type": "application/json" },
      body: JSON.stringify({ data: { action: "patchMessages", ids, patch } }),
    })
    const data = await resp.json().catch(() => ({}))
    if (data?.ok === false) throw new Error(data?.error || "Failed to update messages")
    return true
  }, [uid, edgeBase, edgeAuthHeaders, isLocalProxy])

  const deleteEdgeMessages = useCallback(async (ids: string[]) => {
    if (!uid || APP_KEYS.dataProvider !== "supabase" || !edgeBase || isLocalProxy) return false
    const resp = await fetch(`${edgeBase}/admin-email`, {
      method: "POST",
      headers: { ...(await edgeAuthHeaders()), "Content-Type": "application/json" },
      body: JSON.stringify({ data: { action: "deleteMessages", ids } }),
    })
    const data = await resp.json().catch(() => ({}))
    if (data?.ok === false) throw new Error(data?.error || "Failed to delete messages")
    return true
  }, [uid, edgeBase, edgeAuthHeaders, isLocalProxy])

  const handleToggleStar = useCallback(async (id: string, starred: boolean) => {
    if (!uid) return
    if (APP_KEYS.dataProvider === "supabase") {
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, starred, updatedAt: Date.now() } : m)))
      await patchEdgeMessages([id], { starred }).catch(async () => {
        // Re-fetch to heal any divergence
        await loadEdgeMessages().catch(() => null)
      })
      return
    }
    await update(ref(db, `admin/email/users/${uid}/messages/${id}`), { starred, updatedAt: Date.now() })
  }, [uid, patchEdgeMessages, loadEdgeMessages])

  const handleToggleRead = useCallback(async (ids: string[], read: boolean) => {
    if (!uid) return
    const now = Date.now()
    if (APP_KEYS.dataProvider === "supabase") {
      setMessages((prev) => prev.map((m) => (ids.includes(m.id) ? { ...m, read, updatedAt: now } : m)))
      await patchEdgeMessages(ids, { read }).catch(async () => {
        await loadEdgeMessages().catch(() => null)
      })
      return
    }
    const updates: Record<string, any> = {}
    ids.forEach((id) => { updates[`admin/email/users/${uid}/messages/${id}/read`] = read; updates[`admin/email/users/${uid}/messages/${id}/updatedAt`] = now })
    await update(ref(db), updates)
  }, [uid, patchEdgeMessages, loadEdgeMessages])

  const handleDeleteMessages = useCallback(async (ids: string[]) => {
    if (!uid) return
    if (APP_KEYS.dataProvider === "supabase") {
      setMessages((prev) => prev.filter((m) => !ids.includes(m.id)))
      await deleteEdgeMessages(ids).catch(async () => {
        await loadEdgeMessages().catch(() => null)
      })
      return
    }
    for (const id of ids) {
      await remove(ref(db, `admin/email/users/${uid}/messages/${id}`))
    }
  }, [uid, deleteEdgeMessages, loadEdgeMessages])

  const handleArchiveMessages = useCallback(async (ids: string[]) => {
    if (!uid) return
    const now = Date.now()
    if (APP_KEYS.dataProvider === "supabase") {
      setMessages((prev) => prev.map((m) => (ids.includes(m.id) ? { ...m, labels: ["archived"], updatedAt: now } : m)))
      await patchEdgeMessages(ids, { labels: ["archived"] }).catch(async () => {
        await loadEdgeMessages().catch(() => null)
      })
      return
    }
    const updates: Record<string, any> = {}
    ids.forEach((id) => {
      updates[`admin/email/users/${uid}/messages/${id}/labels`] = ["archived"]
      updates[`admin/email/users/${uid}/messages/${id}/updatedAt`] = now
    })
    await update(ref(db), updates)
  }, [uid, patchEdgeMessages, loadEdgeMessages])

  const handleLabelMessages = useCallback(async (ids: string[], label: string) => {
    if (!uid) return
    if (APP_KEYS.dataProvider === "supabase") {
      const now = Date.now()
      setMessages((prev) => prev.map((m) => {
        if (!ids.includes(m.id)) return m
        const existing = m.labels || []
        const nextLabels = existing.includes(label) ? existing : [...existing, label]
        return { ...m, labels: nextLabels, updatedAt: now }
      }))
      // best-effort: compute labels per message and patch individually
      for (const id of ids) {
        const msg = messages.find((m) => m.id === id)
        const existing = msg?.labels || []
        const newLabels = existing.includes(label) ? existing : [...existing, label]
        await patchEdgeMessages([id], { labels: newLabels }).catch(async () => {
          await loadEdgeMessages().catch(() => null)
        })
      }
      return
    }
    for (const id of ids) {
      const msg = messages.find((m) => m.id === id)
      const existing = msg?.labels || []
      const newLabels = existing.includes(label) ? existing : [...existing, label]
      await update(ref(db, `admin/email/users/${uid}/messages/${id}`), { labels: newLabels, updatedAt: Date.now() })
    }
  }, [uid, messages, patchEdgeMessages, loadEdgeMessages])

  const handleMarkSpam = useCallback(async (ids: string[]) => {
    if (!uid) return
    const now = Date.now()
    if (APP_KEYS.dataProvider === "supabase") {
      setMessages((prev) => prev.map((m) => (ids.includes(m.id) ? { ...m, labels: ["spam"], updatedAt: now } : m)))
      await patchEdgeMessages(ids, { labels: ["spam"] }).catch(async () => {
        await loadEdgeMessages().catch(() => null)
      })
      return
    }
    const updates: Record<string, any> = {}
    ids.forEach((id) => {
      updates[`admin/email/users/${uid}/messages/${id}/labels`] = ["spam"]
      updates[`admin/email/users/${uid}/messages/${id}/updatedAt`] = now
    })
    await update(ref(db), updates)
  }, [uid, patchEdgeMessages, loadEdgeMessages])

  // ========== COMPOSE / OUTBOX ACTIONS ==========

  const openComposeNew = useCallback(() => {
    setComposeMode("compose")
    setComposeInitial({})
    setComposeReplyTo(null)
    setComposeForwardFrom(null)
    setComposeOpen(true)
  }, [])

  const openReply = useCallback((m: EmailMessage) => {
    setComposeMode("reply")
    const to = m.direction === "inbound" ? m.from : m.to
    const subj = m.subject?.startsWith("Re:") ? m.subject : `Re: ${m.subject || ""}`
    const quotedBody = `\n\n--- Original message ---\nFrom: ${m.from}\nDate: ${new Date(m.receivedAt || m.updatedAt).toLocaleString()}\n\n${m.body || m.bodyPreview || ""}`
    setComposeInitial({ to, subject: subj, body: quotedBody, inReplyTo: m.id, parentMessageId: m.id })
    setComposeReplyTo(m)
    setComposeForwardFrom(null)
    setViewingMessageId(null)
    setComposeOpen(true)
  }, [])

  const openReplyAll = useCallback((m: EmailMessage) => {
    setComposeMode("reply")
    const to = m.direction === "inbound" ? m.from : m.to
    const subj = m.subject?.startsWith("Re:") ? m.subject : `Re: ${m.subject || ""}`
    const quotedBody = `\n\n--- Original message ---\nFrom: ${m.from}\nDate: ${new Date(m.receivedAt || m.updatedAt).toLocaleString()}\n\n${m.body || m.bodyPreview || ""}`
    setComposeInitial({ to, cc: m.cc || "", subject: subj, body: quotedBody, showCc: Boolean(m.cc), inReplyTo: m.id, parentMessageId: m.id })
    setComposeReplyTo(m)
    setComposeForwardFrom(null)
    setViewingMessageId(null)
    setComposeOpen(true)
  }, [])

  const openForward = useCallback((m: EmailMessage) => {
    setComposeMode("forward")
    const subj = m.subject?.startsWith("Fwd:") ? m.subject : `Fwd: ${m.subject || ""}`
    const fwdBody = `\n\n--- Forwarded message ---\nFrom: ${m.from}\nTo: ${m.to}\nDate: ${new Date(m.receivedAt || m.updatedAt).toLocaleString()}\nSubject: ${m.subject || ""}\n\n${m.body || m.bodyPreview || ""}`
    setComposeInitial({ subject: subj, body: fwdBody, parentMessageId: m.id })
    setComposeForwardFrom(m)
    setComposeReplyTo(null)
    setViewingMessageId(null)
    setComposeOpen(true)
  }, [])

  const handleSendEmail = useCallback(async (compose: ComposeState) => {
    if (!compose.to.trim()) return
    if (!uid) return
    const sender = accounts.find((account) => account.id === selectedAccount) || accounts.find((account) => account.isDefault) || accounts[0]
    if (APP_KEYS.dataProvider === "supabase" && edgeBase && !isLocalProxy) {
      const now = Date.now()
      const optimisticId = `tmp_${now}_${Math.random().toString(36).slice(2)}`
      const optimistic: OutboxItem = {
        id: optimisticId,
        to: compose.to.trim(),
        cc: compose.cc?.trim() || "",
        bcc: compose.bcc?.trim() || "",
        subject: compose.subject.trim(),
        body: compose.body,
        bodyHtml: compose.bodyHtml || "",
        status: "queued",
        createdAt: now,
        updatedAt: now,
        createdBy: uid,
        error: "",
        attachments: [],
        inReplyTo: compose.inReplyTo || "",
        parentMessageId: compose.parentMessageId || "",
        senderAccountId: sender?.id || "",
        senderProvider: "gmail",
        senderEmail: sender?.email || "",
        senderDisplayName: sender?.displayName || "",
        senderSignature: sender?.signature || "",
        senderAuthMethod: sender?.authMethod || "gmailAppPassword",
      }
      setOutbox((prev) => [optimistic, ...prev])
      try {
        const resp = await fetch(`${edgeBase}/admin-email`, {
          method: "POST",
          headers: { ...(await edgeAuthHeaders()), "Content-Type": "application/json" },
          body: JSON.stringify({ data: { action: "enqueueOutbox", item: optimistic } }),
        })
        const data = await resp.json().catch(() => ({}))
        if (data?.ok === false) throw new Error(data?.error || "Failed to enqueue")
        const realId = String(data?.id || "")
        if (realId) {
          setOutbox((prev) => prev.map((o) => (o.id === optimisticId ? { ...o, id: realId } : o)))
          const sendResp = await fetch(`${edgeBase}/admin-email`, {
            method: "POST",
            headers: { ...(await edgeAuthHeaders()), "Content-Type": "application/json" },
            body: JSON.stringify({ data: { action: "sendOutboxItems", ids: [realId] } }),
          })
          const sendData = await sendResp.json().catch(() => ({}))
          if (!sendResp.ok || sendData?.ok === false) throw new Error(sendData?.error || `Failed to send (${sendResp.status})`)
          const itemResult = sendData?.results?.[realId]
          if (itemResult?.ok === false) throw new Error(itemResult.error || "Failed to send")
          await loadEdgeMessages().catch(() => null)
        }
      } finally {
        await loadEdgeOutbox().catch(() => null)
      }
      return
    }

    const now = Date.now()
    const outRef = ref(db, `admin/email/users/${uid}/outbox`)
    const newRef = push(outRef)
    await set(newRef, {
      to: compose.to.trim(),
      cc: compose.cc?.trim() || "",
      bcc: compose.bcc?.trim() || "",
      subject: compose.subject.trim(),
      body: compose.body,
      bodyHtml: compose.bodyHtml || "",
      status: "queued",
      createdAt: now,
      updatedAt: now,
      createdBy: uid,
      inReplyTo: compose.inReplyTo || "",
      parentMessageId: compose.parentMessageId || "",
      senderAccountId: sender?.id || "",
      senderProvider: sender?.provider || "gmail",
      senderEmail: sender?.email || "",
      senderDisplayName: sender?.displayName || "",
      senderSignature: sender?.signature || "",
      senderAuthMethod: sender?.authMethod || "",
    })
  }, [accounts, selectedAccount, uid, edgeBase, edgeAuthHeaders, isLocalProxy, loadEdgeOutbox])

  const handleSaveDraft = useCallback(async (compose: ComposeState) => {
    if (!uid) return
    const sender = accounts.find((account) => account.id === selectedAccount) || accounts.find((account) => account.isDefault) || accounts[0]
    if (APP_KEYS.dataProvider === "supabase" && edgeBase && !isLocalProxy) {
      const now = Date.now()
      const optimisticId = `tmp_${now}_${Math.random().toString(36).slice(2)}`
      const optimistic: OutboxItem = {
        id: optimisticId,
        to: compose.to.trim(),
        cc: compose.cc?.trim() || "",
        bcc: compose.bcc?.trim() || "",
        subject: compose.subject.trim(),
        body: compose.body,
        bodyHtml: compose.bodyHtml || "",
        status: "draft",
        createdAt: now,
        updatedAt: now,
        createdBy: uid,
        error: "",
        attachments: [],
        senderAccountId: sender?.id || "",
        senderProvider: "gmail",
        senderEmail: sender?.email || "",
        senderDisplayName: sender?.displayName || "",
        senderSignature: sender?.signature || "",
        senderAuthMethod: sender?.authMethod || "gmailAppPassword",
      }
      setOutbox((prev) => [optimistic, ...prev])
      try {
        const resp = await fetch(`${edgeBase}/admin-email`, {
          method: "POST",
          headers: { ...(await edgeAuthHeaders()), "Content-Type": "application/json" },
          body: JSON.stringify({ data: { action: "enqueueOutbox", item: optimistic } }),
        })
        const data = await resp.json().catch(() => ({}))
        if (data?.ok === false) throw new Error(data?.error || "Failed to save draft")
      } finally {
        await loadEdgeOutbox().catch(() => null)
      }
      return
    }

    const now = Date.now()
    const outRef = ref(db, `admin/email/users/${uid}/outbox`)
    const newRef = push(outRef)
    await set(newRef, {
      to: compose.to.trim(),
      cc: compose.cc?.trim() || "",
      bcc: compose.bcc?.trim() || "",
      subject: compose.subject.trim(),
      body: compose.body,
      bodyHtml: compose.bodyHtml || "",
      status: "draft",
      createdAt: now,
      updatedAt: now,
      createdBy: uid,
      senderAccountId: sender?.id || "",
      senderProvider: sender?.provider || "gmail",
      senderEmail: sender?.email || "",
      senderDisplayName: sender?.displayName || "",
      senderSignature: sender?.signature || "",
      senderAuthMethod: sender?.authMethod || "",
    })
  }, [accounts, selectedAccount, uid, edgeBase, edgeAuthHeaders, isLocalProxy, loadEdgeOutbox])

  const handleDiscardCompose = useCallback(() => {
    setComposeOpen(false)
  }, [])

  // --- Outbox actions ---
  const handleDeleteOutboxItems = useCallback(async (ids: string[]) => {
    if (!uid) return
    if (APP_KEYS.dataProvider === "supabase" && edgeBase && !isLocalProxy) {
      setOutbox((prev) => prev.filter((o) => !ids.includes(o.id)))
      try {
        const resp = await fetch(`${edgeBase}/admin-email`, {
          method: "POST",
          headers: { ...(await edgeAuthHeaders()), "Content-Type": "application/json" },
          body: JSON.stringify({ data: { action: "deleteOutboxItems", ids } }),
        })
        const data = await resp.json().catch(() => ({}))
        if (data?.ok === false) throw new Error(data?.error || "Failed to delete outbox items")
      } finally {
        await loadEdgeOutbox().catch(() => null)
      }
      return
    }
    for (const id of ids) {
      await remove(ref(db, `admin/email/users/${uid}/outbox/${id}`))
    }
  }, [uid, edgeBase, edgeAuthHeaders, isLocalProxy, loadEdgeOutbox])

  const handleRetryOutboxItems = useCallback(async (ids: string[]) => {
    if (!uid) return
    const now = Date.now()
    if (APP_KEYS.dataProvider === "supabase" && edgeBase && !isLocalProxy) {
      setOutbox((prev) => prev.map((o) => (ids.includes(o.id) ? { ...o, status: "queued", error: "", updatedAt: now } : o)))
      try {
        const resp = await fetch(`${edgeBase}/admin-email`, {
          method: "POST",
          headers: { ...(await edgeAuthHeaders()), "Content-Type": "application/json" },
          body: JSON.stringify({ data: { action: "retryOutboxItems", ids } }),
        })
        const data = await resp.json().catch(() => ({}))
        if (data?.ok === false) throw new Error(data?.error || "Failed to retry outbox items")
        await fetch(`${edgeBase}/admin-email`, {
          method: "POST",
          headers: { ...(await edgeAuthHeaders()), "Content-Type": "application/json" },
          body: JSON.stringify({ data: { action: "sendOutboxItems", ids } }),
        }).catch(() => null)
      } finally {
        await loadEdgeOutbox().catch(() => null)
      }
      return
    }
    for (const id of ids) {
      await update(ref(db, `admin/email/users/${uid}/outbox/${id}`), { status: "queued", updatedAt: now, error: "" })
    }
  }, [uid, edgeBase, edgeAuthHeaders, isLocalProxy, loadEdgeOutbox])

  const handleEditDraft = useCallback((item: OutboxItem) => {
    setComposeMode("compose")
    setComposeInitial({
      to: item.to,
      cc: item.cc || "",
      bcc: item.bcc || "",
      subject: item.subject,
      body: item.body,
      bodyHtml: item.bodyHtml || "",
      showCc: Boolean(item.cc),
      showBcc: Boolean(item.bcc),
    })
    setComposeReplyTo(null)
    setComposeForwardFrom(null)
    if (item.senderAccountId) {
      setSelectedAccount(item.senderAccountId)
    }
    // Delete the old draft so sending creates a new outbox entry
    if (APP_KEYS.dataProvider === "supabase" && edgeBase && uid && !isLocalProxy) {
      setOutbox((prev) => prev.filter((o) => o.id !== item.id))
      void (async () => {
        try {
          await fetch(`${edgeBase}/admin-email`, {
            method: "POST",
            headers: { ...(await edgeAuthHeaders()), "Content-Type": "application/json" },
            body: JSON.stringify({ data: { action: "deleteOutboxItems", ids: [item.id] } }),
          })
        } catch {
          // ignore; UI will refresh on next outbox reload
        }
      })()
    } else if (uid) {
      remove(ref(db, `admin/email/users/${uid}/outbox/${item.id}`))
    }
    setComposeOpen(true)
  }, [uid, edgeBase, isLocalProxy, edgeAuthHeaders])

  // ========== SETTINGS ACTIONS ==========

  const handleSaveGmailMailbox = useCallback(async (config: GmailAppPasswordConfig) => {
    if (!uid) return
    await set(ref(db, `admin/email/users/${uid}/gmailAppPasswordConfig`), {
      email: config.email,
      senderName: config.senderName,
      appPassword: config.appPassword,
      updatedAt: config.updatedAt || Date.now(),
    })
  }, [uid])

  const handleUpdateAccount = useCallback(async (account: EmailAccountConfig) => {
    if (!uid) return
    await set(ref(db, `admin/email/users/${uid}/emailAccounts/${account.id}`), account)
  }, [uid])

  const handleDeleteAccount = useCallback(async (id: string) => {
    if (!uid) return
    await remove(ref(db, `admin/email/users/${uid}/emailAccounts/${id}`))
  }, [uid])

  const handleSetDefaultAccount = useCallback(async (id: string) => {
    if (!uid) return
    const updates: Record<string, any> = {}
    accounts.forEach((a) => {
      updates[`admin/email/users/${uid}/emailAccounts/${a.id}/isDefault`] = a.id === id
    })
    await update(ref(db), updates)
  }, [uid, accounts])

  // ========== MESSAGE VIEW ==========

  const handleOpenMessage = useCallback((m: EmailMessage) => {
    setViewingMessageId(m.id)
    setViewingSource("inbox")
    // Mark as read
    if (!m.read && uid) {
      if (APP_KEYS.dataProvider === "supabase") {
        setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, read: true, updatedAt: Date.now() } : x)))
        patchEdgeMessages([m.id], { read: true }).catch(async () => {
          await loadEdgeMessages().catch(() => null)
        })
      } else {
        update(ref(db, `admin/email/users/${uid}/messages/${m.id}`), { read: true, updatedAt: Date.now() })
      }
    }
  }, [uid, patchEdgeMessages, loadEdgeMessages])

  const handleOpenOutboxItem = useCallback((item: OutboxItem) => {
    setViewingMessageId(item.id)
    setViewingSource("outbox")
  }, [])

  const handleBackToList = useCallback(() => {
    setViewingMessageId(null)
  }, [])

  // ========== TAB CONFIG ==========

  const tabs = useMemo(() => [
    { label: "Inbox", slug: "inbox", icon: <InboxIcon /> },
    { label: "Outbox", slug: "outbox", icon: <OutboxIcon /> },
    { label: "Settings", slug: "settings", icon: <SettingsIcon /> },
    { label: "Setup Guide", slug: "guide", icon: <GuideIcon /> },
  ], [])

  const tabIndex = tab === "inbox" ? 0 : tab === "outbox" ? 1 : tab === "settings" ? 2 : 3

  const senderAccounts = useMemo(() => {
    return accounts
      .filter((a) => a.connected || a.appPasswordConfigured)
      .map((a) => ({ id: a.id, email: a.email, displayName: a.displayName || a.email, color: a.color }))
  }, [accounts])

  const toggleTabsExpanded = useCallback(() => {
    setIsTabsExpanded((p) => !p)
  }, [])

  return (
    <AdminPageShell title="Emails" sx={{ height: "100%" }}>
      <AdminSectionCard flush sx={{ flex: 1, minHeight: 0 }}>
        <CollapsibleTabHeader
          layout="dataHeaderGap"
          tabs={tabs}
          activeTab={tabIndex}
          onTabChange={(_e, v) => {
            const keys: TabKey[] = ["inbox", "outbox", "settings", "guide"]
            setTab(keys[v] || "inbox")
            setViewingMessageId(null)
          }}
          isExpanded={isTabsExpanded}
          onToggleExpanded={toggleTabsExpanded}
        />

        <Box sx={{ flexGrow: 1, overflow: "hidden", display: "flex", flexDirection: "column", minHeight: 0 }}>
          {tab === "inbox" && !viewingMessage && (
            <EmailInbox
              messages={filteredInboxMessages}
              accountFilterOptions={inboxAccountOptions}
              accountFilter={inboxAccountFilter}
              onAccountFilterChange={setInboxAccountFilter}
              onOpenMessage={handleOpenMessage}
              onComposeNew={openComposeNew}
              onSyncInboxes={syncAllInboxes}
              onToggleStar={handleToggleStar}
              onToggleRead={handleToggleRead}
              onDeleteMessages={handleDeleteMessages}
              onArchiveMessages={handleArchiveMessages}
              onLabelMessages={handleLabelMessages}
              onMarkSpam={handleMarkSpam}
              accountColors={accountColors}
            />
          )}

          {(tab === "inbox" || tab === "outbox") && viewingMessage && (
            <EmailMessageView
              message={viewingMessage}
              onBack={handleBackToList}
              onReply={openReply}
              onReplyAll={openReplyAll}
              onForward={openForward}
              onToggleStar={handleToggleStar}
              onToggleRead={handleToggleRead}
              onDelete={(ids) => { handleDeleteMessages(ids); handleBackToList() }}
              onArchive={(ids) => { handleArchiveMessages(ids); handleBackToList() }}
              onMarkSpam={(ids) => { handleMarkSpam(ids); handleBackToList() }}
              accountColors={accountColors}
            />
          )}

          {tab === "outbox" && !viewingMessage && (
            <EmailOutbox
              outbox={filteredOutboxItems}
              accountFilterOptions={outboxAccountOptions}
              accountFilter={outboxAccountFilter}
              onAccountFilterChange={setOutboxAccountFilter}
              onComposeNew={openComposeNew}
              onViewItem={handleOpenOutboxItem}
              onEditDraft={handleEditDraft}
              onDeleteItems={handleDeleteOutboxItems}
              onRetryItems={handleRetryOutboxItems}
              onRefresh={() => {
                void loadEdgeOutbox()
                void loadEdgeMessages()
              }}
            />
          )}

          {tab === "settings" && (
            <Box sx={{ overflow: "auto", flex: 1 }}>
              <EmailSettings
                uid={uid}
                accounts={accounts}
                onMailboxesChange={setGmailMailboxes}
                onUpdateAccount={handleUpdateAccount}
                onDeleteAccount={handleDeleteAccount}
                onSetDefaultAccount={handleSetDefaultAccount}
              />
            </Box>
          )}

          {tab === "guide" && (
            <EmailSetupGuide
              gmailConfigured={gmailMailboxes.length > 0 || Boolean(gmailMailbox.email.trim())}
            />
          )}
        </Box>
      </AdminSectionCard>

      {/* Floating Compose Window */}
      <EmailCompose
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        onSend={handleSendEmail}
        onSaveDraft={handleSaveDraft}
        onDiscard={handleDiscardCompose}
        initialData={composeInitial}
        replyTo={composeReplyTo}
        forwardFrom={composeForwardFrom}
        mode={composeMode}
        senderAccounts={senderAccounts}
        selectedAccount={selectedAccount}
        onAccountChange={setSelectedAccount}
      />
    </AdminPageShell>
  )
}

export default AdminEmail
