"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material"
import { alpha } from "@mui/material/styles"
import { Add as AddIcon, Delete as DeleteIcon, Edit as EditIcon, Check as CheckIcon, Close as CloseIcon } from "@mui/icons-material"
import { db, onValue, push, ref, remove, set, update } from "../../backend/services/Firebase"
import type { AdminGmailMailboxRecord } from "./types"

type Props = {
  uid: string
  onMailboxesChange?: (rows: AdminGmailMailboxRecord[]) => void
  /** "card" wraps the section in its own Paper; "embedded" renders inline (no Paper). */
  variant?: "card" | "embedded"
}

type RowState = AdminGmailMailboxRecord & {
  appPassword: string
  isEditing: boolean
}

const fieldLabelSx = {
  display: "block",
  fontSize: "0.65rem",
  fontWeight: 700,
  textTransform: "uppercase" as const,
  letterSpacing: "0.06em",
  color: "text.secondary",
  mb: 0.5,
}

const AdminGmailMailboxesSettings: React.FC<Props> = ({ uid, onMailboxesChange, variant = "card" }) => {
  const [rows, setRows] = useState<RowState[]>([])
  const [loading, setLoading] = useState(true)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const onMailboxesChangeRef = useRef(onMailboxesChange)
  onMailboxesChangeRef.current = onMailboxesChange

  useEffect(() => {
    if (!uid) {
      setRows([])
      setLoading(false)
      return
    }
    const mailRef = ref(db, `admin/email/users/${uid}/gmailMailboxes`)
    const unsub = onValue(mailRef, (snap) => {
      const val = snap.val() || {}
      const next: RowState[] = Object.entries(val).map(([id, raw]: [string, any]) => ({
        id,
        email: String(raw?.email || "").trim(),
        senderName: String(raw?.senderName || "1Stop Admin").trim() || "1Stop Admin",
        isDefault: raw?.isDefault === true,
        sendEnabled: raw?.sendEnabled !== false,
        receiveEnabled: raw?.receiveEnabled !== false,
        hasAppPassword: raw?.hasAppPassword === true || Boolean(String(raw?.appPassword || "").trim()),
        updatedAt: Number(raw?.updatedAt) || 0,
        appPassword: "",
        isEditing: false,
      }))
      next.sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0) || b.updatedAt - a.updatedAt)
      setRows(next)
      onMailboxesChangeRef.current?.(next.map(({ appPassword: _a, isEditing: _e, ...rest }) => rest))
      setLoading(false)
    })
    return () => unsub()
  }, [uid])

  const patchRow = (id: string, patch: Partial<RowState>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  }

  const addMailbox = () => {
    setRows((prev) => [
      ...prev,
      {
        id: `new-${Date.now()}`,
        email: "",
        senderName: "1Stop Admin",
        isDefault: prev.length === 0,
        sendEnabled: true,
        receiveEnabled: true,
        hasAppPassword: false,
        updatedAt: 0,
        appPassword: "",
        isEditing: true,
      },
    ])
  }

  const saveRow = useCallback(
    async (row: RowState) => {
      if (!uid) return
      const email = row.email.trim()
      if (!email) return
      const needsPassword = !row.hasAppPassword
      if (needsPassword && !row.appPassword.trim()) return

      setSavingKey(row.id)
      try {
        const isNew = row.id.startsWith("new-")
        const targetRef = isNew
          ? push(ref(db, `admin/email/users/${uid}/gmailMailboxes`))
          : ref(db, `admin/email/users/${uid}/gmailMailboxes/${row.id}`)

        const payload: Record<string, unknown> = {
          email,
          senderName: row.senderName.trim() || "1Stop Admin",
          sendEnabled: row.sendEnabled,
          receiveEnabled: row.receiveEnabled,
          isDefault: row.isDefault,
          hasAppPassword: true,
          updatedAt: Date.now(),
        }
        if (row.appPassword.trim()) payload.appPassword = row.appPassword.trim()

        await set(targetRef, payload)

        if (row.isDefault) {
          const updates: Record<string, unknown> = {}
          rows.forEach((r) => {
            if (r.id !== row.id && !r.id.startsWith("new-")) {
              updates[`admin/email/users/${uid}/gmailMailboxes/${r.id}/isDefault`] = false
            }
          })
          if (Object.keys(updates).length) await update(ref(db), updates)
        }
      } finally {
        setSavingKey(null)
      }
    },
    [rows, uid],
  )

  const deleteRow = async (row: RowState) => {
    if (!uid || row.id.startsWith("new-")) {
      setRows((prev) => prev.filter((r) => r.id !== row.id))
      return
    }
    if (!window.confirm(`Remove mailbox ${row.email}?`)) return
    await remove(ref(db, `admin/email/users/${uid}/gmailMailboxes/${row.id}`))
  }

  if (!uid) {
    return <Alert severity="info">Sign in to configure Gmail mailboxes.</Alert>
  }

  const headerRow = (
    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 2, mb: 2 }}>
      <Box>
        <Typography variant={variant === "embedded" ? "subtitle2" : "h6"} fontWeight={800}>
          Mailboxes
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Add one or more Gmail accounts with app passwords. Enable Send for outbox and Receive for inbox filtering.
        </Typography>
      </Box>
      <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={addMailbox} disabled={loading}>
        Add mailbox
      </Button>
    </Box>
  )

  const body = (
    <>
      {loading ? (
        <Typography variant="body2" color="text.secondary">
          Loading mailboxes…
        </Typography>
      ) : rows.length === 0 ? (
        <Alert severity="info">No Gmail mailboxes yet. Add a mailbox to send and receive from the admin Emails section.</Alert>
      ) : (
        <Stack spacing={2} divider={<Divider />}>
          {rows.map((row) => (
            <Box key={row.id}>
              {row.isEditing ? (
                <Stack spacing={1.5}>
                  <TextField
                    size="small"
                    label="Gmail address"
                    value={row.email}
                    onChange={(e) => patchRow(row.id, { email: e.target.value })}
                    fullWidth
                  />
                  <TextField
                    size="small"
                    label="Sender name"
                    value={row.senderName}
                    onChange={(e) => patchRow(row.id, { senderName: e.target.value })}
                    fullWidth
                  />
                  <Box>
                    <Typography sx={fieldLabelSx}>Gmail app password</Typography>
                    <TextField
                      size="small"
                      type="password"
                      fullWidth
                      placeholder={row.hasAppPassword ? "Leave blank to keep" : "16-character app password"}
                      value={row.appPassword}
                      onChange={(e) => patchRow(row.id, { appPassword: e.target.value })}
                    />
                  </Box>
                  <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                    <Chip
                      size="small"
                      label="Default"
                      color={row.isDefault ? "primary" : "default"}
                      variant={row.isDefault ? "filled" : "outlined"}
                      clickable
                      onClick={() => patchRow(row.id, { isDefault: !row.isDefault })}
                    />
                    <Chip
                      size="small"
                      label="Send"
                      variant="outlined"
                      clickable
                      onClick={() => patchRow(row.id, { sendEnabled: !row.sendEnabled })}
                      color={row.sendEnabled ? "primary" : "default"}
                    />
                    <Chip
                      size="small"
                      label="Receive"
                      variant="outlined"
                      clickable
                      onClick={() => patchRow(row.id, { receiveEnabled: !row.receiveEnabled })}
                      color={row.receiveEnabled ? "primary" : "default"}
                    />
                  </Stack>
                  <Stack direction="row" spacing={1}>
                    <Button
                      size="small"
                      variant="contained"
                      startIcon={<CheckIcon />}
                      disabled={savingKey === row.id}
                      onClick={() => void saveRow(row)}
                    >
                      Save
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<CloseIcon />}
                      onClick={() => {
                        if (row.id.startsWith("new-")) {
                          setRows((prev) => prev.filter((r) => r.id !== row.id))
                        } else {
                          patchRow(row.id, { isEditing: false, appPassword: "" })
                        }
                      }}
                    >
                      Cancel
                    </Button>
                  </Stack>
                </Stack>
              ) : (
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 2,
                    flexWrap: "wrap",
                    p: 1.5,
                    borderRadius: 1,
                    border: 1,
                    borderColor: alpha("#000", 0.08),
                  }}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="subtitle2" fontWeight={700} noWrap>
                      {row.email}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      {row.senderName}
                    </Typography>
                    <Stack direction="row" spacing={0.5} sx={{ mt: 0.75 }} flexWrap="wrap" useFlexGap>
                      {row.isDefault ? <Chip size="small" label="Default" color="primary" /> : null}
                      {row.sendEnabled ? <Chip size="small" label="Send" variant="outlined" /> : null}
                      {row.receiveEnabled ? <Chip size="small" label="Receive" variant="outlined" /> : null}
                      {row.hasAppPassword ? (
                        <Chip size="small" label="App password saved" color="success" variant="outlined" />
                      ) : (
                        <Chip size="small" label="Needs app password" color="warning" variant="outlined" />
                      )}
                    </Stack>
                  </Box>
                  <Stack direction="row" spacing={0.5}>
                    <IconButton size="small" aria-label="Edit mailbox" onClick={() => patchRow(row.id, { isEditing: true })}>
                      <EditIcon fontSize="small" />
                    </IconButton>
                    <IconButton size="small" aria-label="Delete mailbox" onClick={() => void deleteRow(row)}>
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                </Box>
              )}
            </Box>
          ))}
        </Stack>
      )}
    </>
  )

  if (variant === "embedded") {
    return (
      <Box>
        {headerRow}
        {body}
      </Box>
    )
  }

  return (
    <Paper variant="outlined" sx={{ p: 2.5 }}>
      {headerRow}
      {body}
    </Paper>
  )
}

export default AdminGmailMailboxesSettings
