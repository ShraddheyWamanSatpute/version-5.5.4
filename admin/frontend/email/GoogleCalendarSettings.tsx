import React, { useState } from "react"
import {
  Alert,
  Box,
  Button,
  Chip,
  MenuItem,
  Paper,
  Select,
  Switch,
  TextField,
  Typography,
  FormControl,
  InputLabel,
  Stack,
  CircularProgress,
  FormControlLabel,
} from "@mui/material"
import {
  CalendarMonth as CalendarIcon,
  Sync as SyncIcon,
  Edit as EditIcon,
  Refresh as RefreshIcon,
  LinkOff as UnlinkIcon,
  Link as LinkIcon,
} from "@mui/icons-material"
import type { GoogleCalendarConfig } from "./types"
import { DEFAULT_ACCOUNT_COLORS } from "./types"

interface GoogleCalendarSettingsProps {
  config: GoogleCalendarConfig | null
  onSave: (config: GoogleCalendarConfig) => Promise<void>
  onDisconnect: () => Promise<void>
  onTestConnection: (config: GoogleCalendarConfig) => Promise<{ success: boolean; message: string }>
  onSyncNow: () => Promise<void>
  oauthConnected: boolean
  connectedEmail?: string
  calendars: Array<{ id: string; name: string; primary?: boolean }>
  calendarsLoading?: boolean
  onConnectOAuth: () => void
  onRefreshCalendars: () => Promise<void>
}

const GoogleCalendarSettings: React.FC<GoogleCalendarSettingsProps> = ({
  config,
  onSave,
  onDisconnect,
  onTestConnection,
  onSyncNow,
  oauthConnected,
  connectedEmail,
  calendars,
  calendarsLoading,
  onConnectOAuth,
  onRefreshCalendars,
}) => {
  const [editing, setEditing] = useState(!config)
  const [form, setForm] = useState<GoogleCalendarConfig>(
    config || {
      email: connectedEmail || "",
      appPassword: "",
      calendarId: "",
      syncEnabled: true,
      syncInterval: 15,
      color: "#4285f4",
    }
  )
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null)
  const [syncing, setSyncing] = useState(false)

  React.useEffect(() => {
    setForm((prev) => ({
      ...(config || prev),
      email: connectedEmail || config?.email || prev.email || "",
      appPassword: "",
    }))
    if (!config && oauthConnected) setEditing(true)
  }, [config, connectedEmail, oauthConnected])

  const handleSave = async () => {
    if (!oauthConnected) return
    setSaving(true)
    try {
      await onSave({
        ...form,
        email: connectedEmail || form.email,
        appPassword: "",
        updatedAt: Date.now(),
      })
      setEditing(false)
    } finally {
      setSaving(false)
    }
  }

  const handleTest = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const result = await onTestConnection(form)
      setTestResult(result)
    } catch (err: any) {
      setTestResult({ success: false, message: err?.message || "Connection test failed" })
    } finally {
      setTesting(false)
    }
  }

  const handleSync = async () => {
    setSyncing(true)
    try {
      await onSyncNow()
    } finally {
      setSyncing(false)
    }
  }

  return (
    <Paper variant="outlined" sx={{ p: 2.5 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
        <CalendarIcon color="primary" />
        <Typography variant="h6" fontWeight={800}>
          Google Calendar Integration
        </Typography>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Connect your Google Calendar with Google OAuth, choose the calendar to use, then test and sync through the live calendar API.
      </Typography>

      {/* Status Indicator */}
      {oauthConnected && config && !editing && (
        <Box sx={{ mb: 2, display: "flex", alignItems: "center", gap: 1.5 }}>
          <Chip
            size="small"
            label={
              config.syncStatus === "pending"
                ? "Sync Requested"
                : config.syncEnabled
                  ? "Sync Active"
                  : "Sync Paused"
            }
            color={config.syncStatus === "pending" ? "warning" : config.syncEnabled ? "success" : "default"}
            icon={<SyncIcon />}
          />
          {config.lastSyncAt && (
            <Typography variant="caption" color="text.secondary">
              Last synced: {new Date(config.lastSyncAt).toLocaleString()}
              {typeof config.lastSyncedEventCount === "number" ? ` • ${config.lastSyncedEventCount} events fetched` : ""}
            </Typography>
          )}
          {!config.lastSyncAt && config.lastSyncRequestedAt && (
            <Typography variant="caption" color="text.secondary">
              Last sync request: {new Date(config.lastSyncRequestedAt).toLocaleString()}
            </Typography>
          )}
          <Box sx={{ flex: 1 }} />
          <Button size="small" variant="outlined" startIcon={<SyncIcon />} onClick={handleSync} disabled={syncing}>
            {syncing ? "Syncing..." : "Sync Now"}
          </Button>
        </Box>
      )}

      {!oauthConnected ? (
        <Box>
          <Alert severity="info" sx={{ mb: 2 }}>
            Google Calendar is not connected yet. Use Google OAuth to link the admin calendar account first.
          </Alert>
          <Button variant="contained" startIcon={<LinkIcon />} onClick={onConnectOAuth}>
            Connect Google Calendar
          </Button>
        </Box>
      ) : null}

      {/* Configuration Form */}
      {oauthConnected && editing ? (
        <Box sx={{ display: "grid", gap: 2, maxWidth: 500 }}>
          <TextField
            size="small"
            label="Connected Google Account"
            value={connectedEmail || form.email || ""}
            disabled
            fullWidth
            helperText="This comes from the connected Google Calendar OAuth account."
          />

          <Stack direction={{ xs: "column", sm: "row" }} gap={1}>
            <FormControl size="small" fullWidth>
              <InputLabel>Calendar</InputLabel>
              <Select
                value={form.calendarId || ""}
                label="Calendar"
                onChange={(e) => setForm((p) => ({ ...p, calendarId: String(e.target.value || "") }))}
                displayEmpty
              >
                {calendars.map((calendar) => (
                  <MenuItem key={calendar.id} value={calendar.id}>
                    {calendar.name} {calendar.primary ? "(primary)" : ""}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <Button
              variant="outlined"
              startIcon={calendarsLoading ? <CircularProgress size={16} /> : <RefreshIcon />}
              onClick={onRefreshCalendars}
              disabled={Boolean(calendarsLoading)}
            >
              Refresh
            </Button>
          </Stack>

          {!calendars.length ? (
            <Alert severity="warning">
              No calendars are loaded yet. Click Refresh to fetch calendars from Google before saving.
            </Alert>
          ) : null}

          <FormControl size="small" fullWidth>
            <InputLabel>Sync Interval</InputLabel>
            <Select
              value={form.syncInterval || 15}
              label="Sync Interval"
              onChange={(e) => setForm((p) => ({ ...p, syncInterval: Number(e.target.value) }))}
            >
              <MenuItem value={5}>Every 5 minutes</MenuItem>
              <MenuItem value={15}>Every 15 minutes</MenuItem>
              <MenuItem value={30}>Every 30 minutes</MenuItem>
              <MenuItem value={60}>Every hour</MenuItem>
            </Select>
          </FormControl>

          <FormControlLabel
            control={
              <Switch
                checked={form.syncEnabled}
                onChange={(e) => setForm((p) => ({ ...p, syncEnabled: e.target.checked }))}
              />
            }
            label="Enable automatic sync"
          />

          {/* Calendar Color */}
          <Box>
            <Typography variant="body2" fontWeight={600} sx={{ mb: 1 }}>
              Calendar Color
            </Typography>
            <Box sx={{ display: "flex", gap: 0.75, flexWrap: "wrap" }}>
              {DEFAULT_ACCOUNT_COLORS.map((c) => (
                <Box
                  key={c}
                  onClick={() => setForm((p) => ({ ...p, color: c }))}
                  sx={{
                    width: 32,
                    height: 32,
                    borderRadius: "50%",
                    bgcolor: c,
                    cursor: "pointer",
                    border: form.color === c ? "3px solid" : "2px solid transparent",
                    borderColor: form.color === c ? "text.primary" : "transparent",
                    transition: "all 0.15s",
                    "&:hover": { transform: "scale(1.15)" },
                  }}
                />
              ))}
            </Box>
          </Box>

          {/* Test Result */}
          {testResult && (
            <Alert severity={testResult.success ? "success" : "error"} sx={{ mt: 1 }}>
              {testResult.message}
            </Alert>
          )}

          {/* Actions */}
          <Box sx={{ display: "flex", gap: 1, justifyContent: "flex-end", mt: 1 }}>
            <Button size="small" variant="outlined" onClick={handleTest} disabled={testing || !form.calendarId}>
              {testing ? "Testing..." : "Test Connection"}
            </Button>
            {config && (
              <Button size="small" variant="outlined" onClick={() => { setEditing(false); setForm(config) }}>
                Cancel
              </Button>
            )}
            <Button
              size="small"
              variant="contained"
              onClick={handleSave}
              disabled={saving || !form.calendarId}
            >
              {saving ? "Saving..." : "Save Configuration"}
            </Button>
          </Box>
        </Box>
      ) : oauthConnected && config ? (
        <Box sx={{ display: "grid", gap: 1.5 }}>
          <Box sx={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: 1, alignItems: "center" }}>
            <Typography variant="body2" color="text.secondary" fontWeight={600}>Email:</Typography>
            <Typography variant="body2">{connectedEmail || config.email}</Typography>

            <Typography variant="body2" color="text.secondary" fontWeight={600}>Calendar:</Typography>
            <Typography variant="body2">
              {calendars.find((calendar) => calendar.id === config.calendarId)?.name || config.calendarId || "Not selected"}
            </Typography>

            <Typography variant="body2" color="text.secondary" fontWeight={600}>Sync Interval:</Typography>
            <Typography variant="body2">{config.syncInterval || 15} minutes</Typography>

            <Typography variant="body2" color="text.secondary" fontWeight={600}>Color:</Typography>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Box sx={{ width: 20, height: 20, borderRadius: "50%", bgcolor: config.color || "#4285f4" }} />
              <Typography variant="body2">{config.color || "#4285f4"}</Typography>
            </Box>
          </Box>

          <Box sx={{ display: "flex", gap: 1, mt: 1 }}>
            <Button size="small" variant="outlined" startIcon={<EditIcon />} onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button size="small" variant="outlined" startIcon={<RefreshIcon />} onClick={onRefreshCalendars} disabled={Boolean(calendarsLoading)}>
              Refresh Calendars
            </Button>
            <Button size="small" variant="outlined" startIcon={<SyncIcon />} onClick={handleTest} disabled={testing || !config.calendarId}>
              {testing ? "Testing..." : "Test Connection"}
            </Button>
            <Button size="small" variant="outlined" startIcon={<SyncIcon />} onClick={handleSync} disabled={syncing}>
              {syncing ? "Syncing..." : "Sync Now"}
            </Button>
            <Button size="small" variant="outlined" color="error" startIcon={<UnlinkIcon />} onClick={onDisconnect}>
              Disconnect
            </Button>
          </Box>
        </Box>
      ) : oauthConnected ? (
        <Box>
          <Alert severity="info" sx={{ mb: 2 }}>
            Google Calendar is connected. Choose a calendar and save the sync settings to finish linking it.
          </Alert>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
            <Button variant="contained" startIcon={<CalendarIcon />} onClick={() => setEditing(true)}>
              Configure Calendar
            </Button>
            <Button variant="outlined" startIcon={<RefreshIcon />} onClick={onRefreshCalendars} disabled={Boolean(calendarsLoading)}>
              Refresh Calendars
            </Button>
          </Box>
        </Box>
      ) : null}

      {oauthConnected && !connectedEmail ? (
        <Alert severity="warning" sx={{ mt: 2 }}>
          Google Calendar is connected but the connected email could not be read back yet. Refresh the page and retry if this persists.
        </Alert>
      ) : null}

      {oauthConnected && connectedEmail ? (
        <Alert severity="success" sx={{ mt: 2 }}>
          Connected Google Calendar account: <strong>{connectedEmail}</strong>
        </Alert>
      ) : null}

      {oauthConnected && !config?.calendarId && !editing ? (
        <Alert severity="warning" sx={{ mt: 2 }}>
          The Google account is connected, but no calendar has been selected yet. Click <strong>Configure Calendar</strong> to finish the link.
        </Alert>
      ) : null}

      {oauthConnected && config?.calendarId && !editing && testResult ? (
        <Alert severity={testResult.success ? "success" : "error"} sx={{ mt: 2 }}>
          {testResult.message}
        </Alert>
      ) : null}

      {oauthConnected && config?.calendarId && !editing && calendars.length === 0 ? (
        <Alert severity="info" sx={{ mt: 2 }}>
          Calendar metadata has not been loaded yet. Use <strong>Refresh Calendars</strong> if you want the latest calendar list.
        </Alert>
      ) : null}

      {oauthConnected && config?.calendarId && !editing && calendars.find((calendar) => calendar.id === config.calendarId) == null ? (
        <Alert severity="warning" sx={{ mt: 2 }}>
          The saved calendar ID is no longer in the current Google calendar list. Reopen the config and choose a valid calendar.
        </Alert>
      ) : null}

      {oauthConnected && config?.calendarId && !editing && config.syncEnabled === false ? (
        <Alert severity="info" sx={{ mt: 2 }}>
          Automatic sync is currently paused for this calendar.
        </Alert>
      ) : null}

      {oauthConnected && config?.calendarId && !editing && config.syncEnabled ? (
        <Alert severity="info" sx={{ mt: 2 }}>
          This setup now uses the live Google OAuth calendar endpoints rather than the previous local-only validation path.
        </Alert>
      ) : null}

      {oauthConnected && !config && editing && calendarsLoading ? (
        <Alert severity="info" sx={{ mt: 2 }}>
          Loading calendars from Google.
        </Alert>
      ) : null}

      {oauthConnected && !config && editing && !calendarsLoading && calendars.length > 0 ? (
        <Alert severity="success" sx={{ mt: 2 }}>
          Calendar connection is live. Choose the calendar you want to use, test it, then save.
        </Alert>
      ) : null}

      {oauthConnected && !config && editing && !calendarsLoading && calendars.length === 0 ? (
        <Alert severity="warning" sx={{ mt: 2 }}>
          Google is connected, but no calendars have been loaded yet. Refresh the calendars list before saving.
        </Alert>
      ) : null}

      {oauthConnected && editing ? (
        <Box sx={{ mt: 2 }}>
          <Button variant="text" startIcon={<UnlinkIcon />} color="error" onClick={onDisconnect}>
            Disconnect Google Calendar
          </Button>
        </Box>
      ) : null}
    </Paper>
  )
}

export default GoogleCalendarSettings
