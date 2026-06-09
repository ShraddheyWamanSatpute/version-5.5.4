import React from "react"
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material"
import { callCallableProxy } from "../../../app/backend/services/callableProxy"
import { authedFetch } from "./opsApi"

type AuthEmailTemplateKey = "verifyEmail" | "passwordReset" | "magicLink"

type AuthEmailSettings = {
  defaultContinueUrl?: string
  appName?: string
  supportEmail?: string
}

type AuthEmailTemplate = {
  key: AuthEmailTemplateKey
  enabled: boolean
  subject: string
  html: string
  text?: string
}

type AuthEmailSenderProvider = "gmailAppPassword" | "smtp"

type AuthEmailSenderPublic = {
  provider: AuthEmailSenderProvider
  email?: string
  senderName?: string
  appPasswordSet?: boolean
}

function templateLabel(k: AuthEmailTemplateKey): string {
  if (k === "verifyEmail") return "Verify email"
  if (k === "passwordReset") return "Password reset"
  return "Magic link"
}

function CompactSection({
  title,
  helper,
  action,
  children,
}: {
  title: string
  helper?: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Card variant="outlined" sx={{ height: "100%" }}>
      <CardContent sx={{ p: 1.25, "&:last-child": { pb: 1.25 } }}>
        <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" gap={0.75} sx={{ mb: 1 }}>
          <Box>
            <Typography fontWeight={900} sx={{ fontSize: "0.9rem" }}>
              {title}
            </Typography>
            {helper ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25 }}>
                {helper}
              </Typography>
            ) : null}
          </Box>
          {action ? <Box>{action}</Box> : null}
        </Stack>
        {children}
      </CardContent>
    </Card>
  )
}

export default function OpsAuthEmails() {
  const [loading, setLoading] = React.useState(true)
  const [working, setWorking] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [ok, setOk] = React.useState<string | null>(null)

  const [settings, setSettings] = React.useState<AuthEmailSettings>({})
  const [sender, setSender] = React.useState<AuthEmailSenderPublic>({
    provider: "gmailAppPassword",
    email: "",
    senderName: "",
    appPasswordSet: false,
  })
  const [senderAppPassword, setSenderAppPassword] = React.useState("")
  const [templates, setTemplates] = React.useState<Record<AuthEmailTemplateKey, AuthEmailTemplate> | null>(null)
  const [selected, setSelected] = React.useState<AuthEmailTemplateKey>("verifyEmail")

  const [testEmail, setTestEmail] = React.useState("")
  const [testContinueUrl, setTestContinueUrl] = React.useState("")

  const refresh = React.useCallback(async () => {
    setLoading(true)
    setError(null)
    setOk(null)
    try {
      const r = (await authedFetch("/authEmails/templates", { method: "GET" })) as any
      setSettings(r?.settings || {})
      setSender((prev) => ({ ...prev, ...(r?.sender || {}) }))
      setTemplates(r?.templates || null)
      setTestContinueUrl((cur) => cur || String(r?.settings?.defaultContinueUrl || ""))
    } catch (e: any) {
      setError(e?.message || "Failed to load")
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    refresh()
  }, [refresh])

  const active = templates?.[selected] || null

  const saveSettings = async () => {
    setWorking(true)
    setError(null)
    setOk(null)
    try {
      const r = (await authedFetch("/authEmails/settings", {
        method: "POST",
        body: JSON.stringify({
          defaultContinueUrl: settings.defaultContinueUrl || "",
          appName: settings.appName || "",
          supportEmail: settings.supportEmail || "",
        }),
      })) as any
      setSettings(r?.settings || settings)
      setOk("Settings saved.")
      await refresh()
    } catch (e: any) {
      setError(e?.message || "Failed to save settings")
    } finally {
      setWorking(false)
    }
  }

  const saveTemplate = async () => {
    if (!active) return
    setWorking(true)
    setError(null)
    setOk(null)
    try {
      const r = (await authedFetch("/authEmails/templates/upsert", {
        method: "POST",
        body: JSON.stringify({
          key: active.key,
          enabled: Boolean(active.enabled),
          subject: active.subject || "",
          html: active.html || "",
          text: active.text || "",
        }),
      })) as any
      setTemplates(r?.templates || templates)
      setOk("Template saved.")
    } catch (e: any) {
      setError(e?.message || "Failed to save template")
    } finally {
      setWorking(false)
    }
  }

  const saveSender = async () => {
    setWorking(true)
    setError(null)
    setOk(null)
    try {
      const r = (await authedFetch("/authEmails/sender", {
        method: "POST",
        body: JSON.stringify({
          provider: sender.provider,
          email: sender.email || "",
          senderName: sender.senderName || "",
          appPassword: senderAppPassword ? senderAppPassword : "",
        }),
      })) as any
      if (sender.provider === "gmailAppPassword" && sender.email && senderAppPassword) {
        await callCallableProxy("saveMailboxSecretSettings", {
          companyId: "admin",
          siteId: "default",
          subsiteId: "default",
          configType: "admin",
          email: sender.email,
          senderName: sender.senderName || settings.appName || "1Stop",
          appPassword: senderAppPassword,
          sendEnabled: true,
          receiveEnabled: true,
          makeDefault: true,
        })
      }
      setSender(r?.sender || sender)
      setSenderAppPassword("")
      setOk("Sender saved.")
      await refresh()
    } catch (e: any) {
      setError(e?.message || "Failed to save sender")
    } finally {
      setWorking(false)
    }
  }

  const sendTest = async () => {
    setWorking(true)
    setError(null)
    setOk(null)
    try {
      const r = (await authedFetch("/authEmails/send", {
        method: "POST",
        body: JSON.stringify({
          type: selected,
          email: testEmail,
          continueUrl: testContinueUrl || settings.defaultContinueUrl || "",
        }),
      })) as any
      setOk(`Sent. ${r?.messageId ? `Message ID: ${r.messageId}` : ""}`.trim())
    } catch (e: any) {
      setError(e?.message || "Failed to send")
    } finally {
      setWorking(false)
    }
  }

  const updateActive = (patch: Partial<AuthEmailTemplate>) => {
    if (!templates || !active) return
    setTemplates({ ...templates, [selected]: { ...active, ...patch } as AuthEmailTemplate })
  }

  return (
    <Box>
      <Card variant="outlined" sx={{ mb: 2 }}>
        <CardContent sx={{ p: 1.25, "&:last-child": { pb: 1.25 } }}>
          <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" gap={1} alignItems={{ xs: "stretch", md: "center" }}>
            <Box>
              <Typography fontWeight={900} sx={{ fontSize: "0.95rem" }}>
                Auth emails
              </Typography>
              <Stack direction="row" gap={0.75} flexWrap="wrap" sx={{ mt: 0.75 }}>
                <Chip size="small" label={templateLabel(selected)} />
                <Chip size="small" variant="outlined" label={sender.provider === "smtp" ? "SMTP" : "Gmail"} />
                <Chip size="small" variant="outlined" label={sender.appPasswordSet ? "Password set" : "No password"} />
              </Stack>
            </Box>
            <Stack direction="row" gap={1} flexWrap="wrap">
              <Button size="small" variant="outlined" onClick={refresh} disabled={loading || working}>
                Refresh
              </Button>
              <Button size="small" variant="contained" onClick={saveTemplate} disabled={loading || working || !active}>
                Save template
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      {error ? (
        <Card variant="outlined" sx={{ mb: 2 }}>
          <CardContent sx={{ p: 1.25, "&:last-child": { pb: 1.25 } }}>
            <Typography color="error" variant="body2">
              {error}
            </Typography>
          </CardContent>
        </Card>
      ) : null}

      {ok ? (
        <Card variant="outlined" sx={{ mb: 2 }}>
          <CardContent sx={{ p: 1.25, "&:last-child": { pb: 1.25 } }}>
            <Typography variant="body2">{ok}</Typography>
          </CardContent>
        </Card>
      ) : null}

      <Card variant="outlined" sx={{ mb: 2 }}>
        <CardContent sx={{ p: 1.25, "&:last-child": { pb: 1.25 } }}>
          <Stack gap={1}>
            <Box>
              <Typography fontWeight={900} sx={{ fontSize: "0.9rem" }}>
                Admin Ops auth email linking guide
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25 }}>
                Use this order to fully link auth emails so verify email, password reset, magic link, lead capture, company invites, and bug auto-replies all send from the same admin-managed sender.
              </Typography>
            </Box>

            <Divider />

            <Stack gap={0.75}>
              <Typography variant="body2">
                1. Save <strong>Settings</strong> first. Set the app name, support email, and default continue URL. The continue URL must already be allowed in Firebase Auth authorized domains.
              </Typography>
              <Typography variant="body2">
                2. Save the <strong>Sender</strong>. For the recommended path, choose <strong>Gmail App Password</strong>, enter the Gmail address that should send these emails, set the sender name, then paste the 16-character app password.
              </Typography>
              <Typography variant="body2">
                3. Click <strong>Save</strong> on Sender. After that, the password field can stay blank on future edits unless you are rotating the password.
              </Typography>
              <Typography variant="body2">
                4. Pick each <strong>Template</strong>, check that it is enabled, and confirm the subject/body content. Available variables are <code>{"{{actionLink}}"}</code>, <code>{"{{email}}"}</code>, <code>{"{{continueUrl}}"}</code>, <code>{"{{appName}}"}</code>, and <code>{"{{supportEmail}}"}</code>.
              </Typography>
              <Typography variant="body2">
                5. Use <strong>Send test</strong> for each template. Send a verify email, password reset, and any magic-link template you plan to use. This confirms the saved sender and template path are actually working.
              </Typography>
              <Typography variant="body2">
                6. If you want every Ops-driven email to match, keep this same sender current. The app now uses this Ops sender for auth emails, company invites, and bug-report auto-replies.
              </Typography>
            </Stack>

            <Divider />

            <Stack gap={0.5}>
              <Typography variant="caption" color="text.secondary">
                Recommended: use one dedicated mailbox such as <code>noreply@...</code> or <code>support@...</code> so these emails stay consistent.
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Important: if the Gmail password changes or the app password is revoked in Google, sending will stop until the sender is updated here again.
              </Typography>
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      <Grid container spacing={1.5}>
        <Grid item xs={12} xl={6}>
          <CompactSection
            title="Settings"
            helper="App, support, and default continue URL."
            action={
              <Button size="small" variant="contained" onClick={saveSettings} disabled={loading || working}>
                Save
              </Button>
            }
          >
            <Stack direction={{ xs: "column", md: "row" }} gap={1} sx={{ mb: 1 }}>
              <TextField
                size="small"
                fullWidth
                label="App name"
                value={settings.appName || ""}
                onChange={(e) => setSettings((p) => ({ ...p, appName: e.target.value }))}
                placeholder="1Stop"
              />
              <TextField
                size="small"
                fullWidth
                label="Support email"
                value={settings.supportEmail || ""}
                onChange={(e) => setSettings((p) => ({ ...p, supportEmail: e.target.value }))}
                placeholder="support@yourdomain.com"
              />
            </Stack>
            <TextField
              size="small"
              fullWidth
              label="Default continue URL"
              value={settings.defaultContinueUrl || ""}
              onChange={(e) => setSettings((p) => ({ ...p, defaultContinueUrl: e.target.value }))}
              placeholder="https://your-site.web.app"
            />
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
              Continue URL domains must be allowed in Firebase Auth authorized domains.
            </Typography>
          </CompactSection>
        </Grid>

        <Grid item xs={12} xl={6}>
          <CompactSection
            title="Sender"
            helper="Sender identity and password."
            action={
              <Button variant="contained" size="small" onClick={saveSender} disabled={loading || working}>
                Save
              </Button>
            }
          >
            <Stack direction={{ xs: "column", md: "row" }} gap={1} sx={{ mb: 1 }} alignItems={{ xs: "stretch", md: "center" }}>
              <FormControl size="small" sx={{ minWidth: 200 }}>
                <InputLabel>Provider</InputLabel>
                <Select
                  label="Provider"
                  value={sender.provider}
                  onChange={(e) => setSender((p) => ({ ...p, provider: e.target.value as AuthEmailSenderProvider }))}
                  disabled={loading || working}
                >
                  <MenuItem value="gmailAppPassword">Gmail App Password</MenuItem>
                  <MenuItem value="smtp">SMTP env fallback</MenuItem>
                </Select>
              </FormControl>
              <TextField
                size="small"
                fullWidth
                label="Sender name"
                value={sender.senderName || ""}
                onChange={(e) => setSender((p) => ({ ...p, senderName: e.target.value }))}
                disabled={loading || working}
                placeholder={settings.appName || "1Stop"}
              />
            </Stack>
            <Stack direction={{ xs: "column", md: "row" }} gap={1}>
              <TextField
                size="small"
                fullWidth
                label="Sender email"
                value={sender.email || ""}
                onChange={(e) => setSender((p) => ({ ...p, email: e.target.value }))}
                disabled={loading || working}
                placeholder="no-reply@yourdomain.com"
              />
              <TextField
                size="small"
                fullWidth
                type="password"
                label={sender.appPasswordSet ? "App password (blank keeps current)" : "App password"}
                value={senderAppPassword}
                onChange={(e) => setSenderAppPassword(e.target.value)}
                disabled={loading || working}
                placeholder={sender.appPasswordSet ? "****************" : ""}
              />
            </Stack>
          </CompactSection>
        </Grid>

        <Grid item xs={12} lg={7}>
          <CompactSection title="Template" helper="Edit the selected template.">
            <Stack direction={{ xs: "column", md: "row" }} gap={1} sx={{ mb: 1 }} alignItems={{ xs: "stretch", md: "center" }}>
              <FormControl size="small" sx={{ minWidth: 220 }}>
                <InputLabel>Template</InputLabel>
                <Select label="Template" value={selected} onChange={(e) => setSelected(e.target.value as AuthEmailTemplateKey)} disabled={loading || working}>
                  <MenuItem value="verifyEmail">{templateLabel("verifyEmail")}</MenuItem>
                  <MenuItem value="passwordReset">{templateLabel("passwordReset")}</MenuItem>
                  <MenuItem value="magicLink">{templateLabel("magicLink")}</MenuItem>
                </Select>
              </FormControl>
              <Stack direction="row" gap={1} alignItems="center" sx={{ flexGrow: 1 }}>
                <Typography variant="body2" color="text.secondary">
                  Enabled
                </Typography>
                <Switch checked={Boolean(active?.enabled)} onChange={(_e, v) => updateActive({ enabled: v })} disabled={loading || working || !active} />
              </Stack>
            </Stack>
            <TextField
              size="small"
              fullWidth
              label="Subject"
              value={active?.subject || ""}
              onChange={(e) => updateActive({ subject: e.target.value })}
              disabled={loading || working || !active}
              sx={{ mb: 1 }}
            />
            <TextField
              size="small"
              fullWidth
              multiline
              minRows={6}
              label="HTML body"
              value={active?.html || ""}
              onChange={(e) => updateActive({ html: e.target.value })}
              disabled={loading || working || !active}
              sx={{ mb: 1 }}
            />
            <TextField
              size="small"
              fullWidth
              multiline
              minRows={3}
              label="Text body"
              value={active?.text || ""}
              onChange={(e) => updateActive({ text: e.target.value })}
              disabled={loading || working || !active}
            />
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
              Variables: <code>{"{{actionLink}}"}</code>, <code>{"{{email}}"}</code>, <code>{"{{continueUrl}}"}</code>, <code>{"{{appName}}"}</code>, <code>{"{{supportEmail}}"}</code>
            </Typography>
          </CompactSection>
        </Grid>

        <Grid item xs={12} lg={5}>
          <CompactSection
            title="Send test"
            helper="Sends the selected template."
            action={
              <Button variant="contained" size="small" onClick={sendTest} disabled={loading || working || !testEmail.trim()}>
                Send {templateLabel(selected)}
              </Button>
            }
          >
            <Stack gap={1}>
              <Typography variant="caption" color="text.secondary">
                Active template: {templateLabel(selected)}
              </Typography>
              <TextField
                size="small"
                fullWidth
                label="Recipient email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="user@example.com"
              />
              <TextField
                size="small"
                fullWidth
                label="Continue URL override"
                value={testContinueUrl}
                onChange={(e) => setTestContinueUrl(e.target.value)}
                placeholder={String(settings.defaultContinueUrl || "")}
              />
              <Divider />
              <Typography variant="caption" color="text.secondary">
                This sends the current template with the latest saved sender settings.
              </Typography>
            </Stack>
          </CompactSection>
        </Grid>
      </Grid>
    </Box>
  )
}
