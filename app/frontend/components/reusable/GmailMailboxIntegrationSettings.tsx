"use client"

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  Grid,
  IconButton,
  Stack,
  Tab,
  Tooltip,
  Tabs,
  TextField,
  Typography,
} from "@mui/material"
import { alpha } from "@mui/material/styles"
import {
  Add as AddIcon,
  Check as CheckIcon,
  Close as CloseIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
} from "@mui/icons-material"
import { callCallableProxy } from "../../../backend/services/callableProxy"
import { themeConfig } from "../../../theme/AppTheme"
import GmailConnectionGuide from "./GmailConnectionGuide"

export type MailboxConfigType = "bookings" | "hr" | "stock" | "admin"

export type MailboxAccount = {
  id: string
  email: string
  senderName: string
  isDefault: boolean
  sendEnabled: boolean
  receiveEnabled: boolean
  hasAppPassword: boolean
  updatedAt: number
}

type Props = {
  configType: MailboxConfigType
  companyId: string
  siteId?: string
  subsiteId?: string
  defaultSenderName: string
  onAccountsChange?: (accounts: MailboxAccount[]) => void
  /** Hide the Guide/Mailboxes tab strip and render only the mailbox list. */
  hideTabs?: boolean
}

type RowSnapshot = {
  email: string
  senderName: string
  sendEnabled: boolean
  receiveEnabled: boolean
  makeDefault: boolean
  hasAppPassword: boolean
}

type MailboxRow = {
  key: string
  id: string | null
  email: string
  senderName: string
  appPassword: string
  sendEnabled: boolean
  receiveEnabled: boolean
  makeDefault: boolean
  hasAppPassword: boolean
  saved: RowSnapshot | null
  isEditing: boolean
}

const newRowKey = () => `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

const snapshotFromAccount = (account: MailboxAccount, defaultSenderName: string): RowSnapshot => ({
  email: account.email,
  senderName: account.senderName || defaultSenderName,
  sendEnabled: account.sendEnabled,
  receiveEnabled: account.receiveEnabled,
  makeDefault: account.isDefault,
  hasAppPassword: account.hasAppPassword,
})

const snapshotFromRow = (row: MailboxRow, defaultSenderName: string): RowSnapshot => ({
  email: row.email.trim(),
  senderName: row.senderName.trim() || defaultSenderName,
  sendEnabled: row.sendEnabled,
  receiveEnabled: row.receiveEnabled,
  makeDefault: row.makeDefault,
  hasAppPassword: row.hasAppPassword,
})

const rowFromAccount = (account: MailboxAccount, defaultSenderName: string): MailboxRow => {
  const saved = snapshotFromAccount(account, defaultSenderName)
  return {
    key: account.id,
    id: account.id,
    email: saved.email,
    senderName: saved.senderName,
    appPassword: "",
    sendEnabled: saved.sendEnabled,
    receiveEnabled: saved.receiveEnabled,
    makeDefault: saved.makeDefault,
    hasAppPassword: saved.hasAppPassword,
    saved,
    isEditing: false,
  }
}

const newMailboxRow = (defaultSenderName: string, makeDefault: boolean): MailboxRow => ({
  key: newRowKey(),
  id: null,
  email: "",
  senderName: defaultSenderName,
  appPassword: "",
  sendEnabled: true,
  receiveEnabled: true,
  makeDefault,
  hasAppPassword: false,
  saved: null,
  isEditing: true,
})

const rowsFromAccounts = (accounts: MailboxAccount[], defaultSenderName: string): MailboxRow[] =>
  accounts.map((a) => rowFromAccount(a, defaultSenderName))

const isRowDirty = (row: MailboxRow, defaultSenderName: string) => {
  if (!row.saved) {
    return (
      Boolean(row.email.trim()) ||
      Boolean(row.appPassword.trim()) ||
      row.senderName.trim() !== defaultSenderName ||
      !row.sendEnabled ||
      !row.receiveEnabled ||
      row.makeDefault
    )
  }
  if (row.appPassword.trim()) return true
  const current = snapshotFromRow(row, defaultSenderName)
  return (
    current.email !== row.saved.email ||
    current.senderName !== row.saved.senderName ||
    current.sendEnabled !== row.saved.sendEnabled ||
    current.receiveEnabled !== row.saved.receiveEnabled ||
    current.makeDefault !== row.saved.makeDefault
  )
}

const revertRow = (row: MailboxRow, defaultSenderName: string): MailboxRow => {
  if (!row.saved) return row
  return {
    ...row,
    email: row.saved.email,
    senderName: row.saved.senderName,
    appPassword: "",
    sendEnabled: row.saved.sendEnabled,
    receiveEnabled: row.saved.receiveEnabled,
    makeDefault: row.saved.makeDefault,
    isEditing: false,
  }
}

const fieldLabelSx = {
  display: "block",
  fontSize: "0.65rem",
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  color: "text.secondary",
  mb: 0.25,
} as const

const compactFieldSx = {
  "& .MuiOutlinedInput-root": {
    bgcolor: "background.paper",
    fontSize: "0.875rem",
    lineHeight: 1.43,
  },
  "& .MuiOutlinedInput-input": {
    py: 0.625,
    px: 1,
  },
  "& .MuiOutlinedInput-notchedOutline": {
    borderColor: alpha(themeConfig.brandColors.navy, 0.2),
  },
} as const

type MailboxOptionChipsProps = {
  row: MailboxRow
  disabled?: boolean
  editable?: boolean
  onSetDefault?: () => void
  onPatch?: (patch: Partial<MailboxRow>) => void
}

const MailboxOptionChips: React.FC<MailboxOptionChipsProps> = ({
  row,
  disabled,
  editable,
  onSetDefault,
  onPatch,
}) => {
  const toggleSx = {
    cursor: disabled ? "default" : "pointer",
    opacity: disabled ? 0.5 : 1,
    ...(!disabled ? { "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.06) } } : {}),
  }

  if (!editable) {
    return (
      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
        {row.makeDefault ? <Chip size="small" label="Default" color="primary" /> : null}
        {row.sendEnabled ? <Chip size="small" label="Send" variant="outlined" /> : null}
        {row.receiveEnabled ? <Chip size="small" label="Receive" variant="outlined" /> : null}
        {!row.sendEnabled && !row.receiveEnabled && !row.makeDefault ? (
          <Typography variant="caption" color="text.secondary">
            None enabled
          </Typography>
        ) : null}
      </Stack>
    )
  }

  return (
    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ pt: 0.25 }}>
      <Chip
        size="small"
        label="Default"
        color={row.makeDefault ? "primary" : "default"}
        variant={row.makeDefault ? "filled" : "outlined"}
        clickable={!disabled}
        onClick={
          disabled || row.makeDefault
            ? undefined
            : () => {
                onSetDefault?.()
              }
        }
        sx={toggleSx}
      />
      <Chip
        size="small"
        label="Send"
        variant="outlined"
        clickable={!disabled}
        onClick={disabled ? undefined : () => onPatch?.({ sendEnabled: !row.sendEnabled })}
        sx={{
          ...toggleSx,
          opacity: row.sendEnabled ? 1 : 0.42,
          borderColor: row.sendEnabled ? undefined : alpha(themeConfig.brandColors.navy, 0.2),
        }}
      />
      <Chip
        size="small"
        label="Receive"
        variant="outlined"
        clickable={!disabled}
        onClick={disabled ? undefined : () => onPatch?.({ receiveEnabled: !row.receiveEnabled })}
        sx={{
          ...toggleSx,
          opacity: row.receiveEnabled ? 1 : 0.42,
          borderColor: row.receiveEnabled ? undefined : alpha(themeConfig.brandColors.navy, 0.2),
        }}
      />
    </Stack>
  )
}

type MailboxRowEditorProps = {
  row: MailboxRow
  defaultSenderName: string
  disabled: boolean
  saving: boolean
  dirty: boolean
  onPatch: (patch: Partial<MailboxRow>) => void
  onSetDefault: () => void
  onSave: () => void
  onCancel: () => void
  onDelete: () => void
}

const MailboxRowEditor: React.FC<MailboxRowEditorProps> = ({
  row,
  defaultSenderName,
  disabled,
  saving,
  dirty,
  onPatch,
  onSetDefault,
  onSave,
  onCancel,
  onDelete,
}) => {
  const isNew = !row.id
  const canSave = dirty && row.email.trim() && (row.hasAppPassword || row.appPassword.trim())

  return (
    <Box sx={{ p: 1.5 }}>
      <Grid container spacing={1.5} alignItems="flex-start">
        <Grid item xs={12} sm={5}>
          <Typography component="span" sx={fieldLabelSx}>
            Email
          </Typography>
          <TextField
            fullWidth
            size="small"
            hiddenLabel
            value={row.email}
            onChange={(e) => onPatch({ email: e.target.value })}
            autoComplete="off"
            disabled={disabled}
            placeholder="name@gmail.com"
            sx={{ ...compactFieldSx, "& .MuiOutlinedInput-input": { fontWeight: 600 } }}
          />
        </Grid>
        <Grid item xs={12} sm={5}>
          <Typography component="span" sx={fieldLabelSx}>
            Name
          </Typography>
          <TextField
            fullWidth
            size="small"
            hiddenLabel
            value={row.senderName}
            onChange={(e) => onPatch({ senderName: e.target.value })}
            placeholder={defaultSenderName}
            disabled={disabled}
            sx={compactFieldSx}
          />
        </Grid>
        <Grid
          item
          xs={12}
          sm={2}
          sx={{ display: "flex", justifyContent: { xs: "flex-start", sm: "flex-end" }, gap: 0.25, pt: { sm: 2.25 } }}
        >
          <Tooltip title={saving ? "Saving…" : isNew ? "Add mailbox" : "Save"}>
            <span>
              <IconButton
                size="small"
                color="primary"
                onClick={onSave}
                disabled={disabled || saving || !canSave}
                aria-label={isNew ? "Add mailbox" : "Save mailbox"}
              >
                <CheckIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Cancel">
            <span>
              <IconButton
                size="small"
                onClick={onCancel}
                disabled={disabled || saving}
                aria-label="Cancel editing"
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title={isNew ? "Discard" : "Remove"}>
            <span>
              <IconButton
                size="small"
                color="error"
                onClick={onDelete}
                disabled={disabled || saving}
                aria-label={isNew ? "Discard new mailbox" : `Remove ${row.email}`}
              >
                <DeleteIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
        </Grid>

        <Grid item xs={12} sm={5}>
          <Typography component="span" sx={fieldLabelSx}>
            Password
          </Typography>
          <TextField
            fullWidth
            size="small"
            hiddenLabel
            type="password"
            value={row.appPassword}
            onChange={(e) => onPatch({ appPassword: e.target.value })}
            placeholder={row.hasAppPassword ? "Leave blank to keep" : "App password required"}
            autoComplete="new-password"
            disabled={disabled}
            sx={compactFieldSx}
          />
        </Grid>
        <Grid item xs={12} sm={7}>
          <Typography component="span" sx={fieldLabelSx}>
            Options
          </Typography>
          <MailboxOptionChips
            row={row}
            disabled={disabled}
            editable
            onSetDefault={onSetDefault}
            onPatch={onPatch}
          />
        </Grid>
      </Grid>
    </Box>
  )
}

type MailboxRowSummaryProps = {
  row: MailboxRow
  disabled: boolean
  onEdit: () => void
  onDelete: () => void
}

const MailboxRowSummary: React.FC<MailboxRowSummaryProps> = ({ row, disabled, onEdit, onDelete }) => (
  <Box sx={{ p: 1.5 }}>
    <Grid container spacing={1.5} alignItems="center">
      <Grid item xs={12} sm={5}>
        <Typography component="span" sx={fieldLabelSx}>
          Email
        </Typography>
        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap title={row.email}>
          {row.email}
        </Typography>
      </Grid>
      <Grid item xs={12} sm={5}>
        <Typography component="span" sx={fieldLabelSx}>
          Name
        </Typography>
        <Typography variant="body2" noWrap title={row.senderName}>
          {row.senderName}
        </Typography>
      </Grid>
      <Grid
        item
        xs={12}
        sm={2}
        sx={{ display: "flex", justifyContent: { xs: "flex-start", sm: "flex-end" }, gap: 0.5 }}
      >
        <Tooltip title="Edit">
          <span>
            <IconButton size="small" onClick={onEdit} disabled={disabled} aria-label={`Edit ${row.email}`}>
              <EditIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title="Remove">
          <span>
        <IconButton size="small" color="error" onClick={onDelete} disabled={disabled} aria-label={`Remove ${row.email}`}>
          <DeleteIcon fontSize="small" />
        </IconButton>
          </span>
        </Tooltip>
      </Grid>

      <Grid item xs={12} sm={5}>
        <Typography component="span" sx={fieldLabelSx}>
          Password
        </Typography>
        <Typography variant="body2" color={row.hasAppPassword ? "text.secondary" : "warning.main"}>
          {row.hasAppPassword ? "App password saved" : "Not set"}
        </Typography>
      </Grid>
      <Grid item xs={12} sm={7}>
        <Typography component="span" sx={fieldLabelSx}>
          Options
        </Typography>
        <MailboxOptionChips row={row} />
      </Grid>
    </Grid>
  </Box>
)

const GmailMailboxIntegrationSettings: React.FC<Props> = ({
  configType,
  companyId,
  siteId,
  subsiteId,
  defaultSenderName,
  onAccountsChange,
  hideTabs = false,
}) => {
  const [rows, setRows] = useState<MailboxRow[]>([])
  const [loading, setLoading] = useState(true)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<0 | 1>(0)
  const onAccountsChangeRef = useRef(onAccountsChange)
  const initialLoadRef = useRef(true)

  useEffect(() => {
    onAccountsChangeRef.current = onAccountsChange
  }, [onAccountsChange])

  const scopePayload = useMemo(
    () => ({
      companyId,
      siteId: siteId || "default",
      subsiteId: subsiteId || "default",
      configType,
    }),
    [companyId, siteId, subsiteId, configType],
  )

  const applyList = useCallback(
    (data: Record<string, unknown>) => {
      const list = Array.isArray(data.mailboxes) ? (data.mailboxes as MailboxAccount[]) : []
      setRows(rowsFromAccounts(list, defaultSenderName))
      onAccountsChangeRef.current?.(list)
    },
    [defaultSenderName],
  )

  const refresh = useCallback(async () => {
    if (!companyId) return
    const isInitial = initialLoadRef.current
    if (isInitial) setLoading(true)
    setError(null)
    try {
      const result = await callCallableProxy("listMailboxAccounts", scopePayload)
      applyList((result.data || {}) as Record<string, unknown>)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load mailboxes")
    } finally {
      if (isInitial) {
        setLoading(false)
        initialLoadRef.current = false
      }
    }
  }, [companyId, scopePayload, applyList])

  useEffect(() => {
    initialLoadRef.current = true
    void refresh()
  }, [refresh])

  const savedRows = useMemo(() => rows.filter((r) => r.id), [rows])
  const draftRow = useMemo(() => rows.find((r) => !r.id) ?? null, [rows])
  const isAdding = Boolean(draftRow)
  const isEditing = rows.some((r) => r.isEditing)

  const patchRow = (key: string, patch: Partial<MailboxRow>) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.key !== key) {
          if (patch.makeDefault === true) return { ...r, makeDefault: false }
          return r
        }
        return { ...r, ...patch }
      }),
    )
  }

  const setDefaultRow = (key: string) => {
    setRows((prev) => prev.map((r) => ({ ...r, makeDefault: r.key === key })))
  }

  const startAdd = () => {
    if (isAdding || isEditing) return
    setRows((prev) => [...prev, newMailboxRow(defaultSenderName, savedRows.length === 0)])
    setError(null)
    setSuccess(null)
  }

  const startEdit = (key: string) => {
    if (isAdding || isEditing) return
    setRows((prev) =>
      prev.map((r) => (r.key === key && r.id ? { ...r, isEditing: true, appPassword: "" } : r)),
    )
    setError(null)
    setSuccess(null)
  }

  const cancelEdit = (key: string) => {
    setRows((prev) => {
      const row = prev.find((r) => r.key === key)
      if (!row) return prev
      if (!row.id) return prev.filter((r) => r.id)
      return prev.map((r) => (r.key === key ? revertRow(r, defaultSenderName) : r))
    })
    setError(null)
  }

  const saveRow = async (row: MailboxRow) => {
    if (!row.email.trim()) {
      setError("Email is required")
      return
    }
    if (!row.appPassword.trim() && !row.hasAppPassword) {
      setError("App password is required on first save")
      return
    }
    if (!isRowDirty(row, defaultSenderName)) return

    setSavingKey(row.key)
    setError(null)
    setSuccess(null)
    try {
      const result = await callCallableProxy("saveMailboxSecretSettings", {
        ...scopePayload,
        mailboxId: row.id || undefined,
        email: row.email.trim(),
        senderName: row.senderName.trim() || defaultSenderName,
        appPassword: row.appPassword.trim() || undefined,
        sendEnabled: row.sendEnabled,
        receiveEnabled: row.receiveEnabled,
        makeDefault: row.makeDefault,
      })
      applyList((result.data || {}) as Record<string, unknown>)
      setSuccess(row.id ? "Mailbox saved" : "Mailbox added")
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save mailbox")
    } finally {
      setSavingKey(null)
    }
  }

  const deleteRow = async (row: MailboxRow) => {
    if (!row.id) {
      cancelEdit(row.key)
      return
    }
    if (!window.confirm(`Remove ${row.email}?`)) return

    setSavingKey(row.key)
    setError(null)
    setSuccess(null)
    try {
      const result = await callCallableProxy("deleteMailboxAccount", { ...scopePayload, mailboxId: row.id })
      applyList((result.data || {}) as Record<string, unknown>)
      setSuccess("Mailbox removed")
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to remove mailbox")
    } finally {
      setSavingKey(null)
    }
  }

  const globalBusy = loading || savingKey !== null
  const canAddNew = !globalBusy && !isAdding && !isEditing

  const showMailboxes = hideTabs || activeTab === 1

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      {!hideTabs ? (
        <Tabs
          value={activeTab}
          onChange={(_, v) => setActiveTab(v as 0 | 1)}
          sx={{
            borderBottom: 1,
            borderColor: "divider",
            "& .MuiTab-root": { textTransform: "none", minHeight: 40 },
          }}
        >
          <Tab label="Guide" />
          <Tab label="Mailboxes" />
        </Tabs>
      ) : null}

      {!hideTabs && activeTab === 0 ? <GmailConnectionGuide configType={configType} /> : null}

      {showMailboxes ? (
        <>
          {error ? (
            <Alert severity="error" onClose={() => setError(null)}>
              {error}
            </Alert>
          ) : null}
          {success ? (
            <Alert severity="success" onClose={() => setSuccess(null)}>
              {success}
            </Alert>
          ) : null}

          {loading && savedRows.length === 0 && !draftRow ? (
            <Typography variant="body2" color="text.secondary">
              Loading mailboxes…
            </Typography>
          ) : (
            <Box>
              {savedRows.length === 0 && !draftRow ? (
                <Typography variant="body2" color="text.secondary" sx={{ py: 0.5 }}>
                  No mailboxes yet.
                </Typography>
              ) : null}

              {rows.map((row, index) => {
                const dirty = isRowDirty(row, defaultSenderName)
                const rowBusy = savingKey === row.key
                const rowDisabled = globalBusy && !rowBusy
                const showEditor = row.isEditing
                const blockActions = globalBusy || (isEditing && !showEditor) || (isAdding && !showEditor)

                return (
                  <React.Fragment key={row.key}>
                    {index > 0 ? <Divider sx={{ borderColor: alpha(themeConfig.brandColors.navy, 0.12) }} /> : null}
                    <Box
                      sx={{
                        ...(showEditor
                          ? {
                              mx: -1,
                              px: 1,
                              py: 0.25,
                              borderRadius: 1,
                              bgcolor: alpha(themeConfig.brandColors.navy, 0.04),
                            }
                          : null),
                      }}
                    >
                      {showEditor ? (
                        <MailboxRowEditor
                          row={row}
                          defaultSenderName={defaultSenderName}
                          disabled={rowDisabled}
                          saving={rowBusy}
                          dirty={dirty}
                          onPatch={(patch) => patchRow(row.key, patch)}
                          onSetDefault={() => setDefaultRow(row.key)}
                          onSave={() => void saveRow(row)}
                          onCancel={() => cancelEdit(row.key)}
                          onDelete={() => void deleteRow(row)}
                        />
                      ) : (
                        <MailboxRowSummary
                          row={row}
                          disabled={blockActions}
                          onEdit={() => startEdit(row.key)}
                          onDelete={() => void deleteRow(row)}
                        />
                      )}
                    </Box>
                  </React.Fragment>
                )
              })}

              {rows.length > 0 ? (
                <Divider sx={{ my: 1.5, borderColor: alpha(themeConfig.brandColors.navy, 0.12) }} />
              ) : null}

              <Button
                variant="outlined"
                startIcon={<AddIcon />}
                onClick={startAdd}
                disabled={!canAddNew}
                fullWidth
                sx={{
                  py: 1.1,
                  borderStyle: "dashed",
                  borderColor: alpha(themeConfig.brandColors.navy, 0.35),
                  color: themeConfig.brandColors.navy,
                  "&:hover": {
                    borderStyle: "dashed",
                    bgcolor: alpha(themeConfig.brandColors.navy, 0.04),
                  },
                }}
              >
                Add new mailbox
              </Button>
            </Box>
          )}
        </>
      ) : null}
    </Box>
  )
}

export default GmailMailboxIntegrationSettings
