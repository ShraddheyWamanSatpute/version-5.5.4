"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { alpha } from "@mui/material/styles"
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Divider,
  FormControl,
  FormControlLabel,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material"
import { Send as SendIcon } from "@mui/icons-material"
import { useCompany } from "../../../backend/context/CompanyContext"
import { useStock } from "../../../backend/context/StockContext"
import type { Purchase } from "../../../backend/interfaces/Stock"
import { themeConfig } from "../../../backend/context/AppTheme"
import { callCallableProxy } from "../../../backend/services/callableProxy"
import type { MailboxAccount } from "../reusable/GmailMailboxIntegrationSettings"
import FormSection from "../reusable/FormSection"

export type StockEmailOrderPanelProps = {
  purchaseIds: string[]
}

type ContactOption = {
  key: string
  name: string
  email: string
  label: string
}

type SupplierOrderDraft = {
  purchaseId: string
  supplierId: string
  supplierName: string
  contactKey: string
  contactName: string
  contactEmail: string
  subject: string
  body: string
  selectedForSend: boolean
}

function safeString(v: unknown): string {
  return typeof v === "string" ? v : v == null ? "" : String(v)
}

function formatSubjectSegment(value: unknown): string {
  return safeString(value).trim().replace(/\s+/g, " ").toUpperCase()
}

function buildDefaultEmail(purchase: any, signOffName: string, venueName: string, locationName: string) {
  const supplierName = safeString(purchase?.supplierName || purchase?.supplier || "")
  const deliveryDate = safeString(purchase?.deliveryDate || purchase?.expectedDeliveryDate || purchase?.dateUK || "")
  const purchaseId = safeString(purchase?.id || "")

  const subjectParts = [formatSubjectSegment(venueName)]
  const normalizedLocation = formatSubjectSegment(locationName)
  if (normalizedLocation) subjectParts.push(normalizedLocation)
  if (purchaseId) subjectParts.push(`ORDER ${purchaseId}`)
  const subject = subjectParts.filter(Boolean).join(" - ")

  const items: any[] = Array.isArray(purchase?.items) ? purchase.items : []
  const lines = items
    .map((it) => {
      const name = safeString(it?.productName || it?.name || it?.itemName || "")
      const qty = Number(it?.quantity || 0) || 0
      const unitPrice = Number(it?.unitPrice || 0) || 0
      const total = Number(it?.totalPrice || qty * unitPrice || 0) || 0
      return `- ${qty} x ${name} @ £${unitPrice.toFixed(2)} = £${total.toFixed(2)}`
    })
    .join("\n")

  const totalAmount = Number(purchase?.totalAmount ?? purchase?.totalValue ?? 0) || 0
  const body = [
    `Hello${supplierName ? ` ${supplierName}` : ""},`,
    ``,
    `Please find our purchase order details below:`,
    ``,
    purchaseId ? `Order ID: ${purchaseId}` : null,
    deliveryDate ? `Requested delivery date: ${deliveryDate}` : null,
    ``,
    `Items:`,
    lines || `- (no items)`,
    ``,
    `Total: £${totalAmount.toFixed(2)}`,
    ``,
    `Kind regards,`,
    signOffName || `1Stop`,
  ]
    .filter((x) => x !== null)
    .join("\n")

  return { subject, body }
}

function contactOptionsForSupplier(supplier: any, supplierName: string): ContactOption[] {
  const options: ContactOption[] = []
  const primaryEmail = safeString(supplier?.email || "").trim()
  if (primaryEmail) {
    options.push({
      key: "primary",
      name: safeString(supplier?.name || supplierName),
      email: primaryEmail,
      label: `${safeString(supplier?.name || supplierName)} (primary) — ${primaryEmail}`,
    })
  }
  const contacts = Array.isArray(supplier?.contacts) ? supplier.contacts : []
  contacts.forEach((c: any, i: number) => {
    const email = safeString(c?.email || "").trim()
    if (!email) return
    const name = safeString(c?.name || c?.role || `Contact ${i + 1}`)
    options.push({
      key: `contact-${i}`,
      name,
      email,
      label: `${name} — ${email}`,
    })
  })
  options.push({ key: "custom", name: "", email: "", label: "Custom contact…" })
  return options
}

export default function StockEmailOrderPanel({ purchaseIds }: StockEmailOrderPanelProps) {
  const { state: companyState } = useCompany()
  const { state: stockState, fetchAllPurchases, refreshSuppliers } = useStock()

  const [loading, setLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [drafts, setDrafts] = useState<Record<string, SupplierOrderDraft>>({})
  const [activeTab, setActiveTab] = useState(0)
  const [mailboxes, setMailboxes] = useState<MailboxAccount[]>([])
  const [selectedMailboxId, setSelectedMailboxId] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const companyId = companyState.companyID
  const siteId = companyState.selectedSiteID || "default"
  const subsiteId = companyState.selectedSubsiteID || "default"

  const suppliersById = useMemo(() => {
    const m = new Map<string, any>()
    ;(stockState.suppliers || []).forEach((s: any) => {
      const id = safeString(s?.id || s?.supplierId || s?.supplierID || s?.ref || "").trim()
      if (id) m.set(id, s)
    })
    return m
  }, [stockState.suppliers])

  const purchaseList = useMemo(
    () =>
      [...purchases].sort((a: any, b: any) =>
        safeString(a?.supplierName).localeCompare(safeString(b?.supplierName)),
      ),
    [purchases],
  )

  const sendTabIndex = purchaseList.length

  const signOff = useMemo(() => {
    const locationName =
      safeString(companyState.selectedSubsiteName) || safeString(companyState.selectedSiteName) || ""
    const venueName = safeString(companyState.companyName) || locationName || "1Stop"
    return locationName || venueName || "1Stop"
  }, [companyState.companyName, companyState.selectedSiteName, companyState.selectedSubsiteName])

  const venueName = safeString(companyState.companyName) || signOff
  const locationName =
    safeString(companyState.selectedSubsiteName) || safeString(companyState.selectedSiteName) || ""

  const initDraftForPurchase = useCallback(
    (purchase: any): SupplierOrderDraft => {
      const purchaseId = safeString(purchase?.id)
      const supplierId = safeString(purchase?.supplierId || "")
      const supplierName = safeString(purchase?.supplierName || purchase?.supplier || "Supplier")
      const sup = suppliersById.get(supplierId)
      const contacts = contactOptionsForSupplier(sup, supplierName)
      const first = contacts.find((c) => c.key !== "custom" && c.email) || contacts[0]
      const defaults = buildDefaultEmail(purchase, signOff, venueName, locationName)
      const contactName = first?.name || supplierName
      const contactEmail =
        first?.email ||
        safeString(
          (Array.isArray(sup?.contacts) ? sup.contacts.find((c: any) => c?.email)?.email : null) ||
            sup?.email ||
            "",
        )

      return {
        purchaseId,
        supplierId,
        supplierName,
        contactKey: first?.key || "custom",
        contactName,
        contactEmail,
        subject: defaults.subject,
        body: defaults.body,
        selectedForSend: Boolean(contactEmail),
      }
    },
    [locationName, signOff, suppliersById, venueName],
  )

  useEffect(() => {
    if (stockState.suppliers?.length === 0) refreshSuppliers().catch(() => {})
  }, [refreshSuppliers, stockState.suppliers?.length])

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      if (!companyId || !purchaseIds?.length) return
      setLoading(true)
      setError(null)
      try {
        const all = await fetchAllPurchases()
        const setIds = new Set(purchaseIds.map((x) => safeString(x)))
        const filtered = (all || []).filter((p: any) => setIds.has(safeString(p?.id)))
        if (cancelled) return
        setPurchases(filtered as Purchase[])
        const next: Record<string, SupplierOrderDraft> = {}
        filtered.forEach((p: any) => {
          const id = safeString(p.id)
          next[id] = initDraftForPurchase(p)
        })
        setDrafts(next)
        setActiveTab(0)
      } catch (e: unknown) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load orders")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [companyId, fetchAllPurchases, purchaseIds, initDraftForPurchase])

  useEffect(() => {
    if (!purchaseList.length || suppliersById.size === 0) return
    setDrafts((prev) => {
      let changed = false
      const next = { ...prev }
      purchaseList.forEach((p: any) => {
        const id = safeString(p.id)
        if (!prev[id]?.contactEmail?.trim()) {
          next[id] = initDraftForPurchase(p)
          changed = true
        }
      })
      return changed ? next : prev
    })
  }, [purchaseList, suppliersById, initDraftForPurchase])

  useEffect(() => {
    let cancelled = false
    const loadMailboxes = async () => {
      if (!companyId) return
      try {
        const result = await callCallableProxy("listMailboxAccounts", {
          companyId,
          siteId,
          subsiteId,
          configType: "stock",
        })
        if (cancelled) return
        const data = (result.data || {}) as { mailboxes?: MailboxAccount[] }
        const list = (Array.isArray(data.mailboxes) ? data.mailboxes : []).filter(
          (m) => m.sendEnabled !== false && m.hasAppPassword,
        )
        setMailboxes(list)
        const def = list.find((m) => m.isDefault) || list[0]
        setSelectedMailboxId(def?.id || "")
      } catch {
        if (!cancelled) setMailboxes([])
      }
    }
    void loadMailboxes()
    return () => {
      cancelled = true
    }
  }, [companyId, siteId, subsiteId])

  const updateDraft = (purchaseId: string, patch: Partial<SupplierOrderDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [purchaseId]: { ...prev[purchaseId], ...patch },
    }))
  }

  const applyContactSelection = (purchaseId: string, contactKey: string) => {
    const draft = drafts[purchaseId]
    if (!draft) return
    const sup = suppliersById.get(draft.supplierId)
    const options = contactOptionsForSupplier(sup, draft.supplierName)
    const opt = options.find((o) => o.key === contactKey)
    if (contactKey === "custom") {
      updateDraft(purchaseId, { contactKey, contactName: draft.contactName, contactEmail: draft.contactEmail })
      return
    }
    if (opt) {
      updateDraft(purchaseId, {
        contactKey,
        contactName: opt.name,
        contactEmail: opt.email,
        selectedForSend: Boolean(opt.email),
      })
    }
  }

  const selectedToSend = useMemo(
    () => Object.values(drafts).filter((d) => d.selectedForSend && d.contactEmail.trim()),
    [drafts],
  )

  const handleSendAll = async () => {
    setError(null)
    setSuccess(null)
    if (!companyId) {
      setError("Company not selected")
      return
    }
    if (!selectedMailboxId) {
      setError("Select a sending mailbox from Stock → Settings → Gmail integration.")
      return
    }
    if (selectedToSend.length === 0) {
      setError("Select at least one supplier order to send.")
      return
    }

    setSending(true)
    const failures: string[] = []
    let sent = 0

    try {
      for (const draft of selectedToSend) {
        if (!draft.subject.trim() || !draft.body.trim()) {
          failures.push(`${draft.supplierName}: missing subject or body`)
          continue
        }
        try {
          const result = await callCallableProxy("sendStockOrderEmail", {
            companyId,
            siteId,
            subsiteId,
            purchaseId: draft.purchaseId,
            supplierId: draft.supplierId,
            mailboxId: selectedMailboxId,
            to: draft.contactEmail.trim(),
            subject: draft.subject.trim(),
            body: draft.body,
          })
          const data = (result.data || {}) as { success?: boolean; error?: string }
          if (!data?.success) throw new Error(data?.error || "Send failed")
          sent += 1
        } catch (e: unknown) {
          failures.push(
            `${draft.supplierName}: ${e instanceof Error ? e.message : "Failed to send"}`,
          )
        }
      }

      if (sent > 0 && failures.length === 0) {
        setSuccess(`Sent ${sent} email${sent === 1 ? "" : "s"} successfully.`)
      } else if (sent > 0) {
        setSuccess(`Sent ${sent} email(s). Some failed: ${failures.join("; ")}`)
      } else {
        setError(failures.join("; ") || "Failed to send emails")
      }
    } finally {
      setSending(false)
    }
  }

  if (!purchaseIds?.length) {
    return <Alert severity="warning">No purchase orders to email. Place an email order from checkout first.</Alert>
  }

  return (
    <Box>
      {error ? (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      ) : null}
      {success ? (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess(null)}>
          {success}
        </Alert>
      ) : null}

      {loading ? (
        <Alert severity="info" sx={{ mb: 2 }}>
          Loading supplier orders…
        </Alert>
      ) : null}

      <Tabs
        value={activeTab}
        onChange={(_, v) => setActiveTab(v)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{ mb: 1, borderBottom: 1, borderColor: "divider" }}
      >
        {purchaseList.map((p: any) => (
          <Tab key={safeString(p.id)} label={safeString(p.supplierName || "Supplier")} />
        ))}
        <Tab label="Send" />
      </Tabs>

      {activeTab < purchaseList.length ? (
        (() => {
          const purchase = purchaseList[activeTab] as any
          const purchaseId = safeString(purchase?.id)
          const draft = drafts[purchaseId]
          if (!draft) return null
          const sup = suppliersById.get(draft.supplierId)
          const contactOptions = contactOptionsForSupplier(sup, draft.supplierName)
          const isCustom = draft.contactKey === "custom"

          return (
            <FormSection
              title={draft.supplierName}
              subtitle={`Purchase ${purchaseId}`}
              variant="plain"
            >
              <Grid container spacing={2}>
                <Grid item xs={12} md={6}>
                  <FormControl fullWidth size="small">
                    <InputLabel>Supplier contact</InputLabel>
                    <Select
                      label="Supplier contact"
                      value={draft.contactKey}
                      onChange={(e) => applyContactSelection(purchaseId, String(e.target.value))}
                    >
                      {contactOptions.map((o) => (
                        <MenuItem key={o.key} value={o.key}>
                          {o.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Contact name"
                    value={draft.contactName}
                    onChange={(e) => updateDraft(purchaseId, { contactName: e.target.value })}
                    disabled={!isCustom}
                  />
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    size="small"
                    label="To email"
                    value={draft.contactEmail}
                    onChange={(e) => updateDraft(purchaseId, { contactEmail: e.target.value })}
                    disabled={!isCustom}
                  />
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Subject"
                    value={draft.subject}
                    onChange={(e) => updateDraft(purchaseId, { subject: e.target.value })}
                  />
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Email body"
                    multiline
                    minRows={12}
                    value={draft.body}
                    onChange={(e) => updateDraft(purchaseId, { body: e.target.value })}
                  />
                </Grid>
              </Grid>
            </FormSection>
          )
        })()
      ) : (
        <FormSection
          title="Review and send"
          subtitle="Select orders, choose your Stock Gmail mailbox, then send."
          variant="plain"
        >
          {mailboxes.length === 0 ? (
            <Alert severity="warning" sx={{ mb: 2 }}>
              No sending mailboxes configured. Add one in <strong>Stock → Settings → Integrations → Gmail</strong>.
            </Alert>
          ) : (
            <FormControl fullWidth size="small" sx={{ mb: 2, maxWidth: 480 }}>
              <InputLabel>Send from mailbox</InputLabel>
              <Select
                label="Send from mailbox"
                value={selectedMailboxId}
                onChange={(e) => setSelectedMailboxId(String(e.target.value))}
              >
                {mailboxes.map((m) => (
                  <MenuItem key={m.id} value={m.id}>
                    {m.email}
                    {m.isDefault ? " (default)" : ""}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}

          <Box sx={{ display: "flex", flexDirection: "column", gap: 1, mb: 2 }}>
            {Object.values(drafts).map((draft) => (
              <Box
                key={draft.purchaseId}
                sx={{
                  p: 1.5,
                  borderRadius: 1,
                  border: 1,
                  borderColor: "divider",
                  bgcolor: draft.selectedForSend ? alpha(themeConfig.brandColors.navy, 0.03) : undefined,
                }}
              >
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={draft.selectedForSend}
                      onChange={(e) => updateDraft(draft.purchaseId, { selectedForSend: e.target.checked })}
                      disabled={!draft.contactEmail.trim()}
                    />
                  }
                  label={
                    <Box>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                        {draft.supplierName}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block">
                        To: {draft.contactEmail.trim() || "— add contact email"}
                        {draft.contactName ? ` · ${draft.contactName}` : ""}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block" noWrap>
                        Subject: {draft.subject}
                      </Typography>
                    </Box>
                  }
                />
              </Box>
            ))}
          </Box>

          <Divider sx={{ my: 2 }} />

          <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 1 }}>
            <Button
              variant="contained"
              startIcon={<SendIcon />}
              onClick={() => void handleSendAll()}
              disabled={sending || mailboxes.length === 0 || selectedToSend.length === 0}
              sx={{
                bgcolor: themeConfig.brandColors.navy,
                color: themeConfig.brandColors.offWhite,
                "&:hover": { bgcolor: themeConfig.brandColors.navy },
              }}
            >
              {sending ? "Sending…" : `Send ${selectedToSend.length} email${selectedToSend.length === 1 ? "" : "s"}`}
            </Button>
          </Box>
        </FormSection>
      )}
    </Box>
  )
}
