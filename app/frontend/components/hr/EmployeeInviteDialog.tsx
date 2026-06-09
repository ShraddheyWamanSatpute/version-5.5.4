"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  Alert,
  Box,
  Button,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  TextField,
} from "@mui/material"
import { ContentCopy as CopyIcon, Email as EmailIcon, Link as LinkIcon } from "@mui/icons-material"
import type { Employee } from "../../../backend/interfaces/HRs"
import { callCallableProxy } from "../../../backend/services/callableProxy"
import type { MailboxAccount } from "../reusable/GmailMailboxIntegrationSettings"
import CRUDModal from "../reusable/CRUDModal"
import FormSection from "../reusable/FormSection"

export type EmployeeInviteDialogProps = {
  open: boolean
  onClose: () => void
  employee: Employee | null
  companyId: string
  companyName: string
  siteId: string
  subsiteId: string
  generateJoinCode: (roleId: string, employeeId: string) => Promise<string>
}

function buildInviteLinks(code: string) {
  const origin = window.location.origin
  const basePath = "/app"
  return {
    joinLink: `${origin}${basePath}/JoinCompany?code=${encodeURIComponent(code)}`,
    onboardingLink: `${origin}${basePath}/EmployeeOnboarding?code=${encodeURIComponent(code)}`,
  }
}

function buildInviteEmail(employee: Employee, companyName: string, joinLink: string, onboardingLink: string) {
  const first = employee.firstName || "there"
  const subject = `You're invited to join ${companyName || "our company"}`
  const body = [
    `Hello ${first},`,
    ``,
    `You've been invited to join ${companyName || "our company"} as an employee.`,
    ``,
    `Sign in (or create an account) and use this link to connect your user to your employee profile:`,
    joinLink,
    ``,
    `Alternatively, complete onboarding with document upload here:`,
    onboardingLink,
    ``,
    `If you did not expect this email, you can ignore it.`,
    ``,
    `Thank you,`,
    companyName || "HR Team",
  ].join("\n")
  return { subject, body }
}

const EmployeeInviteDialog: React.FC<EmployeeInviteDialogProps> = ({
  open,
  onClose,
  employee,
  companyId,
  companyName,
  siteId,
  subsiteId,
  generateJoinCode,
}) => {
  const [loading, setLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [inviteCode, setInviteCode] = useState("")
  const [joinLink, setJoinLink] = useState("")
  const [onboardingLink, setOnboardingLink] = useState("")
  const [primaryLinkKind, setPrimaryLinkKind] = useState<"join" | "onboarding">("join")
  const [toEmail, setToEmail] = useState("")
  const [subject, setSubject] = useState("")
  const [body, setBody] = useState("")
  const [mailboxes, setMailboxes] = useState<MailboxAccount[]>([])
  const [mailboxId, setMailboxId] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const primaryLink = primaryLinkKind === "onboarding" ? onboardingLink : joinLink

  const ensureInvite = useCallback(async () => {
    if (!employee?.id) return
    setLoading(true)
    setError(null)
    try {
      const code = await generateJoinCode(employee.roleId || "employee", employee.id)
      const links = buildInviteLinks(code)
      const emailDefaults = buildInviteEmail(employee, companyName, links.joinLink, links.onboardingLink)
      setInviteCode(code)
      setJoinLink(links.joinLink)
      setOnboardingLink(links.onboardingLink)
      setToEmail(String(employee.email || "").trim())
      setSubject(emailDefaults.subject)
      setBody(emailDefaults.body)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to generate invite link")
    } finally {
      setLoading(false)
    }
  }, [companyName, employee, generateJoinCode])

  useEffect(() => {
    if (!open || !employee?.id) return
    setSuccess(null)
    setError(null)
    void ensureInvite()
  }, [open, employee?.id, ensureInvite])

  useEffect(() => {
    if (!open || !companyId) return
    let cancelled = false
    const load = async () => {
      try {
        const result = await callCallableProxy("listMailboxAccounts", {
          companyId,
          siteId,
          subsiteId,
          configType: "hr",
        })
        if (cancelled) return
        const data = (result.data || {}) as { mailboxes?: MailboxAccount[] }
        const list = (Array.isArray(data.mailboxes) ? data.mailboxes : []).filter(
          (m) => m.sendEnabled !== false && m.hasAppPassword,
        )
        setMailboxes(list)
        const def = list.find((m) => m.isDefault) || list[0]
        setMailboxId(def?.id || "")
      } catch {
        if (!cancelled) setMailboxes([])
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [open, companyId, siteId, subsiteId])

  const copyPrimaryLink = async () => {
    if (!primaryLink) return
    try {
      await navigator.clipboard.writeText(primaryLink)
      setSuccess("Invite link copied to clipboard")
    } catch {
      setError("Failed to copy link")
    }
  }

  const sendInviteEmail = async () => {
    if (!employee?.id || !companyId) return
    if (!toEmail.trim()) {
      setError("Recipient email is required")
      return
    }
    if (!mailboxId) {
      setError("Configure an HR Gmail mailbox in Settings → Integrations")
      return
    }
    setSending(true)
    setError(null)
    setSuccess(null)
    try {
      const result = await callCallableProxy("sendHREmployeeStarterEmail", {
        companyId,
        siteId,
        subsiteId,
        employeeId: employee.id,
        inviteCode,
        mailboxId,
        to: toEmail.trim(),
        subject: subject.trim(),
        body,
      })
      const data = (result.data || {}) as { success?: boolean; error?: string; message?: string }
      if (!data?.success) throw new Error(data?.error || "Failed to send invite email")
      setSuccess(data.message || "Invite email sent")
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to send invite email")
    } finally {
      setSending(false)
    }
  }

  const linked = Boolean(employee?.userId || (employee as { userID?: string })?.userID)

  const title = useMemo(() => {
    if (!employee) return "Invite employee"
    return `Invite ${employee.firstName || ""} ${employee.lastName || ""}`.trim()
  }, [employee])

  const employeeLabel = employee
    ? `${employee.firstName || ""} ${employee.lastName || ""}`.trim() || employee.email || employee.id
    : undefined

  return (
    <CRUDModal
      open={open}
      onClose={() => onClose()}
      workspaceFormShortcut={
        employee?.id
          ? { crudEntity: "hrEmployeeInvite", crudMode: "edit", id: employee.id, itemLabel: employeeLabel }
          : undefined
      }
      title={title}
      subtitle="Generate a link to link this employee to a user account, or send the invite from your HR Gmail mailbox."
      icon={<LinkIcon />}
      mode="edit"
      maxWidth="md"
      fullWidth
      hideDefaultActions
      loading={loading || sending}
      topBarActions={
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
          <Button
            size="small"
            variant="outlined"
            startIcon={<CopyIcon />}
            onClick={() => void copyPrimaryLink()}
            disabled={!primaryLink || loading}
          >
            Copy link
          </Button>
          <Button size="small" variant="text" onClick={() => void ensureInvite()} disabled={loading}>
            Regenerate
          </Button>
        </Box>
      }
      actions={
        <>
          <Button
            variant="outlined"
            startIcon={<EmailIcon />}
            onClick={() => void sendInviteEmail()}
            disabled={sending || loading || mailboxes.length === 0 || !toEmail.trim()}
          >
            {sending ? "Sending…" : "Send invite email"}
          </Button>
          <Button variant="contained" onClick={onClose} disabled={sending}>
            Done
          </Button>
        </>
      }
    >
      {linked ? (
        <Alert severity="info" sx={{ mb: 2 }}>
          This employee already has a linked user account. You can still send a new link to re-link if needed.
        </Alert>
      ) : (
        <Alert severity="info" sx={{ mb: 2 }}>
          The invite link connects a signed-in user to this employee record (HR profile and permissions).
        </Alert>
      )}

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
          Generating invite link…
        </Alert>
      ) : null}

      <FormSection
        title="Invite link"
        subtitle="Choose which link to copy or include in the email."
        variant="plain"
      >
        <Grid container spacing={2}>
          <Grid item xs={12}>
            <FormControl fullWidth size="small">
              <InputLabel>Link to share</InputLabel>
              <Select
                label="Link to share"
                value={primaryLinkKind}
                onChange={(e) => setPrimaryLinkKind(e.target.value as "join" | "onboarding")}
              >
                <MenuItem value="join">Join company (link user account)</MenuItem>
                <MenuItem value="onboarding">Onboarding form (details + documents)</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12}>
            <TextField
              fullWidth
              size="small"
              label="Primary invite link"
              value={primaryLink}
              InputProps={{ readOnly: true }}
              helperText={
                primaryLinkKind === "join"
                  ? "Employee signs in, then accepts to link their user to this profile."
                  : "Includes onboarding form and document upload."
              }
            />
          </Grid>
          <Grid item xs={12}>
            <TextField
              fullWidth
              size="small"
              label="Onboarding form link"
              value={onboardingLink}
              InputProps={{ readOnly: true }}
            />
          </Grid>
        </Grid>
      </FormSection>

      <FormSection
        title="Send via HR Gmail"
        subtitle="Uses mailboxes configured under HR → Settings → Integrations → Gmail."
        variant="plain"
      >
        <Grid container spacing={2}>
          {mailboxes.length === 0 ? (
            <Grid item xs={12}>
              <Alert severity="warning">
                No HR sending mailboxes. Add one under <strong>HR → Settings → Integrations → Gmail</strong>.
              </Alert>
            </Grid>
          ) : (
            <Grid item xs={12}>
              <FormControl fullWidth size="small">
                <InputLabel>Send from</InputLabel>
                <Select label="Send from" value={mailboxId} onChange={(e) => setMailboxId(String(e.target.value))}>
                  {mailboxes.map((m) => (
                    <MenuItem key={m.id} value={m.id}>
                      {m.email}
                      {m.isDefault ? " (default)" : ""}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          )}
          <Grid item xs={12}>
            <TextField
              fullWidth
              size="small"
              label="To email"
              value={toEmail}
              onChange={(e) => setToEmail(e.target.value)}
            />
          </Grid>
          <Grid item xs={12}>
            <TextField
              fullWidth
              size="small"
              label="Subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </Grid>
          <Grid item xs={12}>
            <TextField
              fullWidth
              label="Message"
              multiline
              minRows={8}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </Grid>
        </Grid>
      </FormSection>
    </CRUDModal>
  )
}

export default EmployeeInviteDialog
