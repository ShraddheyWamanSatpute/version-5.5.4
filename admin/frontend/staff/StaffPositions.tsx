import React, { useCallback, useMemo, useState } from "react"
import { useLocation } from "react-router-dom"
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Chip,
  Divider,
  FormControlLabel,
  Grid,
  IconButton,
  Paper,
  Stack,
  Switch,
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
  Delete as DeleteIcon,
  Edit as EditIcon,
  ExpandMore as ExpandMoreIcon,
  WorkOutline as PositionIcon,
} from "@mui/icons-material"
import DataHeader from "../../../app/frontend/components/reusable/DataHeader"
import CRUDModal, { isCrudModalHardDismiss, removeWorkspaceFormDraft } from "../../../app/frontend/components/reusable/CRUDModal"
import EmptyStateCard from "../../../app/frontend/components/reusable/EmptyStateCard"
import { removeCollectionItem, setCollectionItem } from "../shared/adminCollection"
import type { AdminPageKey } from "../../backend/AdminAccess"

const POSITIONS_PREFIX = "admin/staffPositions"

export type StaffPositionPermissions = {
  pages: Record<string, boolean>
  opsPerms: Record<string, boolean>
}

export type StaffPositionRow = {
  id: string
  name: string
  pages: Record<string, boolean>
  opsPerms: Record<string, boolean>
  createdAt: number
  updatedAt: number
}

type StaffPositionRawValue = {
  id?: string
  name?: string
  pages?: Record<string, boolean>
  opsPerms?: Record<string, boolean>
  createdAt?: number
  updatedAt?: number
}

type Props = {
  positions: Record<string, StaffPositionRawValue>
}

const COLS = [
  { key: "name", label: "Position title" },
  { key: "pages", label: "Admin pages" },
  { key: "ops", label: "Ops" },
  { key: "actions", label: "Actions" },
]

// Mirrors `AdminPageKey` modules so the form looks like the company permissions page.
type PageGroup = { title: string; pages: Array<{ key: AdminPageKey; label: string }> }

const PAGE_GROUPS: PageGroup[] = [
  {
    title: "Core",
    pages: [
      { key: "viewer", label: "Viewer" },
      { key: "dashboard", label: "Dashboard" },
      { key: "profile", label: "Profile" },
      { key: "notes", label: "Notes" },
    ],
  },
  {
    title: "CRM & Tasks",
    pages: [
      { key: "crm", label: "CRM" },
      { key: "clients", label: "Clients" },
      { key: "projects", label: "Projects" },
      { key: "tasks", label: "Tasks" },
      { key: "calendar", label: "Calendar" },
    ],
  },
  {
    title: "Communications & Marketing",
    pages: [
      { key: "email", label: "Email" },
      { key: "content", label: "Content" },
      { key: "marketing", label: "Marketing" },
      { key: "social", label: "Social" },
      { key: "qr", label: "QR Codes" },
    ],
  },
  {
    title: "Integrations & Analytics",
    pages: [
      { key: "integrations", label: "Integrations" },
      { key: "referrals", label: "Referrals" },
      { key: "analytics", label: "Analytics" },
      { key: "reports", label: "Reports" },
    ],
  },
  {
    title: "Companies & Admin",
    pages: [
      { key: "companyViewer", label: "Company viewer" },
      { key: "createCompany", label: "Create company" },
      { key: "createAdmin", label: "Create admin" },
      { key: "staff", label: "Staff" },
      { key: "contracts", label: "Contracts" },
      { key: "ops", label: "Ops" },
    ],
  },
]

const OPS_PERMISSIONS: Array<{ key: string; label: string; description: string }> = [
  { key: "request", label: "Request release", description: "Submit deploy / release requests." },
  { key: "approveTest", label: "Approve to test", description: "Promote a release into the test environment." },
  { key: "approveProd", label: "Approve to production", description: "Promote a release into production." },
  { key: "process", label: "Process releases", description: "Run release pipelines and post-deploy actions." },
  { key: "syncProviders", label: "Sync providers", description: "Trigger cross-provider sync jobs (Stripe, HMRC, etc.)." },
  { key: "manageAuthEmails", label: "Manage auth emails", description: "Edit and resend account verification / reset emails." },
]

const ALL_PAGE_KEYS: AdminPageKey[] = PAGE_GROUPS.flatMap((g) => g.pages.map((p) => p.key))

export function buildEmptyPagesMap(): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  for (const k of ALL_PAGE_KEYS) out[k] = false
  return out
}

export function buildEmptyOpsPermsMap(): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  for (const op of OPS_PERMISSIONS) out[op.key] = false
  return out
}

function normalizePagesMap(raw: any): Record<string, boolean> {
  const base = buildEmptyPagesMap()
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const k of Object.keys(raw)) base[k] = Boolean(raw[k])
  } else if (Array.isArray(raw)) {
    for (const k of raw) if (typeof k === "string") base[k] = true
  }
  return base
}

function normalizeOpsPermsMap(raw: any): Record<string, boolean> {
  const base = buildEmptyOpsPermsMap()
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const k of Object.keys(raw)) base[k] = Boolean(raw[k])
  }
  return base
}

export default function StaffPositions({ positions }: Props) {
  const location = useLocation()
  const [search, setSearch] = useState("")
  const [sortValue, setSortValue] = useState("name")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc")
  const [crudOpen, setCrudOpen] = useState(false)
  const [crudMode, setCrudMode] = useState<"create" | "edit" | "view">("create")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [nameDraft, setNameDraft] = useState("")
  const [pagesDraft, setPagesDraft] = useState<Record<string, boolean>>(buildEmptyPagesMap())
  const [opsDraft, setOpsDraft] = useState<Record<string, boolean>>(buildEmptyOpsPermsMap())

  const totalPageAccess = (pages: Record<string, boolean>) =>
    ALL_PAGE_KEYS.reduce((acc, k) => acc + (pages[k] ? 1 : 0), 0)
  const totalOpsAccess = (opsPerms: Record<string, boolean>) =>
    OPS_PERMISSIONS.reduce((acc, op) => acc + (opsPerms[op.key] ? 1 : 0), 0)

  const rows = useMemo<StaffPositionRow[]>(() => {
    return Object.entries(positions || {})
      .map(([id, raw]) => ({
        id,
        name: String(raw?.name || "").trim(),
        pages: normalizePagesMap(raw?.pages),
        opsPerms: normalizeOpsPermsMap(raw?.opsPerms),
        createdAt: Number(raw?.createdAt || 0),
        updatedAt: Number(raw?.updatedAt || 0),
      }))
      .filter((r) => r.name)
  }, [positions])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const next = q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : [...rows]
    const dir = sortDirection === "desc" ? -1 : 1
    return next.sort((a, b) => {
      if (sortValue === "pages") {
        const diff = totalPageAccess(a.pages) - totalPageAccess(b.pages)
        if (diff !== 0) return diff * dir
      }
      if (sortValue === "ops") {
        const diff = totalOpsAccess(a.opsPerms) - totalOpsAccess(b.opsPerms)
        if (diff !== 0) return diff * dir
      }
      if (sortValue === "updatedAt" || sortValue === "createdAt") {
        const diff = Number(a[sortValue] || 0) - Number(b[sortValue] || 0)
        if (diff !== 0) return diff * dir
      }
      return a.name.localeCompare(b.name) * dir
    })
  }, [rows, search, sortDirection, sortValue])

  const sortOptions = [
    { value: "name", label: "Position title" },
    { value: "pages", label: "Admin pages" },
    { value: "ops", label: "Ops" },
    { value: "updatedAt", label: "Updated" },
    { value: "createdAt", label: "Created" },
  ]

  const openCreate = useCallback(() => {
    setCrudMode("create")
    setSelectedId(null)
    setNameDraft("")
    setPagesDraft(buildEmptyPagesMap())
    setOpsDraft(buildEmptyOpsPermsMap())
    setCrudOpen(true)
  }, [])

  const openEdit = useCallback((row: StaffPositionRow) => {
    setCrudMode("edit")
    setSelectedId(row.id)
    setNameDraft(row.name)
    setPagesDraft(normalizePagesMap(row.pages))
    setOpsDraft(normalizeOpsPermsMap(row.opsPerms))
    setCrudOpen(true)
  }, [])

  const openView = useCallback((row: StaffPositionRow) => {
    setCrudMode("view")
    setSelectedId(row.id)
    setNameDraft(row.name)
    setPagesDraft(normalizePagesMap(row.pages))
    setOpsDraft(normalizeOpsPermsMap(row.opsPerms))
    setCrudOpen(true)
  }, [])

  const switchToEdit = useCallback(() => {
    setCrudMode("edit")
  }, [])

  const save = useCallback(async () => {
    const n = nameDraft.trim()
    if (!n) return
    const now = Date.now()
    const pages = pagesDraft
    const opsPerms = opsDraft

    if (crudMode === "edit" && selectedId) {
      const existing = positions?.[selectedId] || {}
      await setCollectionItem(POSITIONS_PREFIX, selectedId, {
        ...existing,
        id: selectedId,
        name: n,
        pages,
        opsPerms,
        updatedAt: now,
      })
    } else {
      const id =
        typeof crypto !== "undefined" && typeof (crypto as any).randomUUID === "function"
          ? (crypto as any).randomUUID()
          : `${Date.now()}_${Math.random().toString(36).slice(2)}`
      await setCollectionItem(POSITIONS_PREFIX, id, {
        id,
        name: n,
        pages,
        opsPerms,
        createdAt: now,
        updatedAt: now,
      })
    }
    removeWorkspaceFormDraft(location.pathname, {
      crudEntity: "staffPositionsModal1",
      crudMode: crudMode,
      id: selectedId || undefined,
      itemLabel: n,
    })
    setCrudOpen(false)
  }, [crudMode, nameDraft, pagesDraft, opsDraft, selectedId, positions, location.pathname])

  const del = useCallback(async (row: StaffPositionRow) => {
    if (!window.confirm(`Remove position "${row.name}"? Existing employees keep their current position text.`)) return
    await removeCollectionItem(POSITIONS_PREFIX, row.id)
  }, [])

  const togglePage = (key: AdminPageKey, value: boolean) => {
    setPagesDraft((prev) => ({ ...prev, [key]: value }))
  }
  const toggleGroup = (group: PageGroup, value: boolean) => {
    setPagesDraft((prev) => {
      const next = { ...prev }
      for (const p of group.pages) next[p.key] = value
      return next
    })
  }
  const groupAllOn = (group: PageGroup, source: Record<string, boolean>) =>
    group.pages.every((p) => Boolean(source[p.key]))

  return (
    <Box sx={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <DataHeader
        showDateControls={false}
        showDateTypeSelector={false}
        searchTerm={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search positions…"
        filters={[]}
        sortOptions={sortOptions}
        sortValue={sortValue}
        sortDirection={sortDirection}
        onSortChange={(value, direction) => {
          setSortValue(value)
          setSortDirection(direction)
        }}
        onCreateNew={openCreate}
        createButtonLabel="Add position"
      />

      <Paper
        sx={{
          width: "100%",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          flex: 1,
          minHeight: 0,
          mt: 2,
          boxShadow: "none",
          borderRadius: 0,
        }}
      >
        <TableContainer sx={{ flex: 1, overflow: "auto" }}>
          <Table stickyHeader size="small">
            <TableHead>
              <TableRow>
                {COLS.map((c) => (
                  <TableCell key={c.key}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                      {c.label}
                    </Typography>
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.map((row) => (
                <TableRow key={row.id} hover sx={{ cursor: "pointer" }} onClick={() => openView(row)}>
                  <TableCell>
                    <Typography fontWeight={700}>{row.name}</Typography>
                  </TableCell>
                  <TableCell>
                    <Chip size="small" label={`${totalPageAccess(row.pages)} / ${ALL_PAGE_KEYS.length}`} />
                  </TableCell>
                  <TableCell>
                    <Chip size="small" label={`${totalOpsAccess(row.opsPerms)} / ${OPS_PERMISSIONS.length}`} />
                  </TableCell>
                  <TableCell width={120} onClick={(e) => e.stopPropagation()}>
                    <Box sx={{ display: "flex", gap: 0.5 }}>
                      <IconButton size="small" title="Edit" onClick={() => openEdit(row)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton size="small" title="Delete" onClick={() => void del(row)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Box>
                  </TableCell>
                </TableRow>
              ))}
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={COLS.length} align="center" sx={{ py: 4 }}>
                    <EmptyStateCard
                      icon={PositionIcon}
                      title="No positions yet"
                      description="Add titles here so they appear as quick picks on employee records (you can still type a custom position)."
                      cardSx={{ maxWidth: 560, mx: "auto" }}
                    />
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <CRUDModal
        open={crudOpen}
        onClose={(reason) => {
          setCrudOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            setNameDraft("")
            setPagesDraft(buildEmptyPagesMap())
            setOpsDraft(buildEmptyOpsPermsMap())
            setSelectedId(null)
            setCrudMode("create")
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "staffPositionsModal1",
          crudMode: crudMode,
          id: selectedId || undefined,
          itemLabel: nameDraft,
        }}
        title={crudMode === "create" ? "Add position" : crudMode === "edit" ? "Edit position" : "Position"}
        icon={<PositionIcon />}
        mode={crudMode}
        onEdit={crudMode === "view" ? switchToEdit : undefined}
        onSave={save}
        maxWidth="md"
        fullWidth
      >
        <Stack spacing={2.5}>
          <TextField
            label="Position title"
            fullWidth
            autoFocus
            value={nameDraft}
            disabled={crudMode === "view"}
            onChange={(e) => setNameDraft(e.target.value)}
            placeholder="e.g. Operations Manager"
          />

          <Divider textAlign="left">
            <Typography variant="overline" color="text.secondary">
              Admin page access
            </Typography>
          </Divider>

          <Box>
            {PAGE_GROUPS.map((group) => {
              const allOn = groupAllOn(group, pagesDraft)
              const someOn = group.pages.some((p) => Boolean(pagesDraft[p.key]))
              const enabledCount = group.pages.filter((p) => Boolean(pagesDraft[p.key])).length
              return (
                <Accordion key={group.title} disableGutters elevation={0} sx={{ border: 1, borderColor: "divider", "&:before": { display: "none" }, mb: 1 }}>
                  <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", pr: 2 }}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <Typography fontWeight={700}>{group.title}</Typography>
                        <Chip size="small" label={`${enabledCount} / ${group.pages.length}`} variant={enabledCount ? "filled" : "outlined"} color={enabledCount ? "primary" : "default"} />
                      </Box>
                      <Tooltip title={allOn ? "Disable all in this group" : "Enable all in this group"}>
                        <FormControlLabel
                          onClick={(e) => e.stopPropagation()}
                          control={
                            <Switch
                              size="small"
                              checked={allOn}
                              disabled={crudMode === "view"}
                              onChange={(_e, v) => toggleGroup(group, v)}
                              onClick={(e) => e.stopPropagation()}
                            />
                          }
                          label={allOn ? "All on" : someOn ? "Some" : "All off"}
                          sx={{ m: 0, "& .MuiFormControlLabel-label": { fontSize: 12, color: "text.secondary" } }}
                        />
                      </Tooltip>
                    </Box>
                  </AccordionSummary>
                  <AccordionDetails sx={{ pt: 0 }}>
                    <Grid container spacing={1}>
                      {group.pages.map((p) => (
                        <Grid item xs={12} sm={6} md={4} key={p.key}>
                          <FormControlLabel
                            control={
                              <Switch
                                size="small"
                                checked={Boolean(pagesDraft[p.key])}
                                disabled={crudMode === "view"}
                                onChange={(_e, v) => togglePage(p.key, v)}
                              />
                            }
                            label={p.label}
                          />
                        </Grid>
                      ))}
                    </Grid>
                  </AccordionDetails>
                </Accordion>
              )
            })}
          </Box>

          <Divider textAlign="left">
            <Typography variant="overline" color="text.secondary">
              Ops permissions
            </Typography>
          </Divider>

          <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1 }}>
            {OPS_PERMISSIONS.map((op, idx) => (
              <Box
                key={op.key}
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr auto", md: "minmax(0, 1fr) auto" },
                  gap: 2,
                  alignItems: "center",
                  px: 2,
                  py: 1.25,
                  borderTop: idx === 0 ? 0 : 1,
                  borderColor: "divider",
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography fontWeight={700}>{op.label}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {op.description}
                  </Typography>
                </Box>
                <Switch
                  size="small"
                  checked={Boolean(opsDraft[op.key])}
                  disabled={crudMode === "view"}
                  onChange={(_e, v) => setOpsDraft((prev) => ({ ...prev, [op.key]: v }))}
                />
              </Box>
            ))}
          </Box>
        </Stack>
      </CRUDModal>
    </Box>
  )
}
