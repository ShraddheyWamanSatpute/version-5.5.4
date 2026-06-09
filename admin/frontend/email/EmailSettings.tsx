import React, { useState } from "react"
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material"
import {
  Close as CloseIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  Star as DefaultIcon,
  StarBorder as NotDefaultIcon,
} from "@mui/icons-material"
import type { EmailAccountConfig, GmailAppPasswordConfig } from "./types"
import { DEFAULT_ACCOUNT_COLORS } from "./types"
import GmailMailboxIntegrationSettings, {
  type MailboxAccount,
} from "../../../app/frontend/components/reusable/GmailMailboxIntegrationSettings"

interface EmailSettingsProps {
  uid: string
  accounts: EmailAccountConfig[]
  onMailboxesChange?: (rows: MailboxAccount[]) => void
  onUpdateAccount: (account: EmailAccountConfig) => Promise<void>
  onDeleteAccount: (id: string) => Promise<void>
  onSetDefaultAccount: (id: string) => Promise<void>
  /** Reserved to keep the legacy single-mailbox API stable; not rendered in the new layout. */
  gmailMailbox?: GmailAppPasswordConfig
  onSaveGmailMailbox?: (config: GmailAppPasswordConfig) => Promise<void>
}

const EmailSettings: React.FC<EmailSettingsProps> = ({
  uid,
  accounts,
  onMailboxesChange,
  onUpdateAccount,
  onDeleteAccount,
  onSetDefaultAccount,
}) => {
  const [editingAccount, setEditingAccount] = useState<EmailAccountConfig | null>(null)
  const [editDialog, setEditDialog] = useState(false)
  const [editColor, setEditColor] = useState("")
  const [editDisplayName, setEditDisplayName] = useState("")
  const [editSignature, setEditSignature] = useState("")

  const openEditAccount = (acc: EmailAccountConfig) => {
    setEditingAccount(acc)
    setEditColor(acc.color)
    setEditDisplayName(acc.displayName)
    setEditSignature(acc.signature || "")
    setEditDialog(true)
  }

  const saveEditAccount = async () => {
    if (!editingAccount) return
    await onUpdateAccount({
      ...editingAccount,
      color: editColor,
      displayName: editDisplayName,
      signature: editSignature,
    })
    setEditDialog(false)
    setEditingAccount(null)
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 3, p: 2, overflow: "auto" }}>
      <Paper variant="outlined" sx={{ p: 2.5 }}>
        <Typography variant="h6" fontWeight={800} sx={{ mb: 0.5 }}>
          Gmail
        </Typography>
        <GmailMailboxIntegrationSettings
          configType="admin"
          companyId="admin"
          siteId={uid || "default"}
          subsiteId="default"
          defaultSenderName="1Stop Admin"
          onAccountsChange={onMailboxesChange}
          hideTabs
        />
      </Paper>

      <Paper variant="outlined" sx={{ p: 2.5 }}>
        <Typography variant="h6" fontWeight={800} sx={{ mb: 0.5 }}>
          Customisation
        </Typography>

        {accounts.length === 0 ? (
          <Alert severity="info">No accounts configured yet. Add a Gmail mailbox with an app password above.</Alert>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Color</TableCell>
                  <TableCell>Display name</TableCell>
                  <TableCell>Email</TableCell>
                  <TableCell>Provider</TableCell>
                  <TableCell>Default</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {accounts.map((acc) => (
                  <TableRow key={acc.id} hover>
                    <TableCell>
                      <Box
                        sx={{
                          width: 28,
                          height: 28,
                          borderRadius: "50%",
                          bgcolor: acc.color || "#4285f4",
                          border: "2px solid",
                          borderColor: "divider",
                          cursor: "pointer",
                        }}
                        onClick={() => openEditAccount(acc)}
                      />
                    </TableCell>
                    <TableCell>
                      <Typography fontWeight={600}>{acc.displayName || acc.email}</Typography>
                    </TableCell>
                    <TableCell>{acc.email}</TableCell>
                    <TableCell sx={{ textTransform: "capitalize" }}>{acc.provider}</TableCell>
                    <TableCell>
                      <IconButton
                        size="small"
                        onClick={() => onSetDefaultAccount(acc.id)}
                        sx={{ color: acc.isDefault ? "#f4b400" : "text.disabled" }}
                      >
                        {acc.isDefault ? <DefaultIcon fontSize="small" /> : <NotDefaultIcon fontSize="small" />}
                      </IconButton>
                    </TableCell>
                    <TableCell align="right">
                      <Box sx={{ display: "flex", gap: 0.5, justifyContent: "flex-end" }}>
                        <Tooltip title="Customise">
                          <IconButton size="small" onClick={() => openEditAccount(acc)}>
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Remove">
                          <IconButton size="small" onClick={() => onDeleteAccount(acc.id)} color="error">
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      <Dialog open={editDialog} onClose={() => setEditDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>
          Customise account
          <IconButton onClick={() => setEditDialog(false)} sx={{ position: "absolute", right: 8, top: 8 }}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          {editingAccount && (
            <Box sx={{ display: "grid", gap: 2, pt: 1 }}>
              <TextField
                label="Display name"
                value={editDisplayName}
                onChange={(e) => setEditDisplayName(e.target.value)}
                fullWidth
                size="small"
              />

              <Box>
                <Typography variant="body2" fontWeight={600} sx={{ mb: 1 }}>
                  Account color
                </Typography>
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                  {DEFAULT_ACCOUNT_COLORS.map((c) => (
                    <Box
                      key={c}
                      onClick={() => setEditColor(c)}
                      sx={{
                        width: 36,
                        height: 36,
                        borderRadius: "50%",
                        bgcolor: c,
                        cursor: "pointer",
                        border: editColor === c ? "3px solid" : "2px solid transparent",
                        borderColor: editColor === c ? "text.primary" : "transparent",
                        transition: "all 0.15s",
                        "&:hover": { transform: "scale(1.15)" },
                      }}
                    />
                  ))}
                </Box>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 1 }}>
                  <Typography variant="caption" color="text.secondary">
                    Custom:
                  </Typography>
                  <input
                    type="color"
                    value={editColor || "#4285f4"}
                    onChange={(e) => setEditColor(e.target.value)}
                    style={{ width: 36, height: 28, border: "none", cursor: "pointer", padding: 0 }}
                  />
                  <Typography variant="caption" color="text.secondary">
                    {editColor}
                  </Typography>
                </Box>
              </Box>

              <TextField
                label="Email signature"
                value={editSignature}
                onChange={(e) => setEditSignature(e.target.value)}
                fullWidth
                multiline
                minRows={4}
                size="small"
                placeholder="Your email signature (supports plain text)"
                helperText="This signature will be appended to emails sent from this account."
              />
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditDialog(false)}>Cancel</Button>
          <Button variant="contained" onClick={saveEditAccount}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}

export default EmailSettings
