"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from "@mui/material"
import { Delete as DeleteIcon, Edit as EditIcon, NoteAlt as NoteIcon } from "@mui/icons-material"
import { useLocation, useNavigate } from "react-router-dom"
import DataHeader from "../../../app/frontend/components/reusable/DataHeader"
import CRUDModal, {
  type CRUDModalCloseReason,
  isCrudModalHardDismiss,
  removeWorkspaceFormDraft,
} from "../../../app/frontend/components/reusable/CRUDModal"
import EmptyStateCard from "../../../app/frontend/components/reusable/EmptyStateCard"
import RichTextEditor from "../../../app/frontend/components/reusable/RichTextEditor"
import { useAdmin } from "../../backend/context/AdminContext"
import type { Note, NoteBlock } from "../../backend/interfaces/Notes"
import { subscribeUnderPrefix } from "../shared/adminCollection"

type NoteCategory = Note["category"]
type NoteStatus = NonNullable<Note["status"]>
type NoteTemplate = NonNullable<Note["template"]>

const NOTE_TEMPLATE_CONTENT: Record<NoteTemplate, string> = {
  blank: "",
  meeting_notes: `Agenda\n- \n\nDecisions\n- \n\nActions\n- \n\nRisks / blockers\n- `,
  project_brief: `Goal\n\nScope\n- \n\nDeliverables\n- \n\nOwners\n- \n\nMilestones\n- `,
  retrospective: `What went well\n- \n\nWhat did not go well\n- \n\nActions for next cycle\n- `,
  sop: `Purpose\n\nWhen to use this\n\nSteps\n1. \n2. \n3. \n\nChecks\n- `,
}

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

function blocksToHtml(blocks: NoteBlock[]): string {
  return (blocks || [])
    .map((block) => {
      const text = escapeHtml(String(block.text || ""))
      if (block.type === "heading") return `<h3>${text}</h3>`
      if (block.type === "checklist") return `<p>${block.checked ? "☑" : "☐"} ${text}</p>`
      return `<p>${text.replace(/\r?\n/g, "<br>")}</p>`
    })
    .join("")
}

function templateToHtml(template: NoteTemplate): string {
  const raw = NOTE_TEMPLATE_CONTENT[template] || ""
  if (!raw.trim()) return ""
  return raw
    .split(/\r?\n\r?\n/)
    .map((para) => `<p>${escapeHtml(para).replace(/\r?\n/g, "<br>")}</p>`)
    .join("")
}

function noteContentToHtml(note: { content?: string; blocks?: NoteBlock[] }): string {
  const content = String(note.content || "").trim()
  if (content && /<[a-z][\s\S]*>/i.test(content)) return content
  if (Array.isArray(note.blocks) && note.blocks.length) return blocksToHtml(note.blocks)
  if (!content) return ""
  return content
    .split(/\r?\n\r?\n/)
    .map((para) => `<p>${escapeHtml(para).replace(/\r?\n/g, "<br>")}</p>`)
    .join("")
}

function htmlToPlainPreview(html: string, maxLen = 120): string {
  const text = String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  if (text.length <= maxLen) return text
  return `${text.slice(0, maxLen)}…`
}

type NoteView = {
  id: string
  name: string
  config: {
    search?: string
    categories?: NoteCategory[]
    statuses?: NoteStatus[]
    sortValue?: "updatedAt" | "title" | "category"
    sortDirection?: "asc" | "desc"
  }
  createdAt: number
  updatedAt: number
}

export default function NotesPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { notes, fetchNotes, createNote, updateNote, deleteNote } = useAdmin()

  const [search, setSearch] = useState("")
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [categoryFilter, setCategoryFilter] = useState<NoteCategory[]>([])
  const [statusFilter, setStatusFilter] = useState<NoteStatus[]>([])
  const [sortValue, setSortValue] = useState<"updatedAt" | "title" | "category">("updatedAt")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc")

  const [views, setViews] = useState<NoteView[]>([])
  const [activeViewId, setActiveViewId] = useState("")

  const [page, setPage] = useState(0)
  const [rowsPerPage, setRowsPerPage] = useState(25)

  const [crudOpen, setCrudOpen] = useState(false)
  const [crudMode, setCrudMode] = useState<"create" | "edit" | "view">("create")
  const [selected, setSelected] = useState<Note | null>(null)
  const [draft, setDraft] = useState<{
    title: string
    category: NoteCategory
    status: NoteStatus
    template: NoteTemplate
    tags: string[]
    tagInput: string
    content: string
    clientId: string
    projectId: string
    taskId: string
  }>({
    title: "",
    category: "general",
    status: "active",
    template: "blank",
    tags: [],
    tagInput: "",
    content: "",
    clientId: "",
    projectId: "",
    taskId: "",
  })
  const [clients, setClients] = useState<Array<{ id: string; name: string }>>([])
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([])
  const [tasks, setTasks] = useState<Array<{ id: string; title: string }>>([])

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [toDelete, setToDelete] = useState<Note | null>(null)

  useEffect(() => {
    fetchNotes()
  }, [fetchNotes])

  useEffect(() => {
    return subscribeUnderPrefix("admin/notes/views", (items) => {
      const rows: NoteView[] = items.map(({ id, value: raw }) => ({
        id,
        name: raw?.name || "Untitled view",
        config: raw?.config || {},
        createdAt: raw?.createdAt || Date.now(),
        updatedAt: raw?.updatedAt || Date.now(),
      }))
      rows.sort((a, b) => String(a.name).localeCompare(String(b.name)))
      setViews(rows)
    })
  }, [])

  useEffect(() => {
    return subscribeUnderPrefix("admin/crm/clients", (items) => {
      const rows = items.map(({ id, value: raw }) => ({
        id,
        name: raw?.name || raw?.companyName || "Client",
      }))
      rows.sort((a, b) => String(a.name).localeCompare(String(b.name)))
      setClients(rows)
    })
  }, [])

  useEffect(() => {
    return subscribeUnderPrefix("admin/projects", (items) => {
      const rows = items.map(({ id, value: raw }) => ({
        id,
        name: raw?.name || "Project",
      }))
      rows.sort((a, b) => String(a.name).localeCompare(String(b.name)))
      setProjects(rows)
    })
  }, [])

  useEffect(() => {
    return subscribeUnderPrefix("admin/tasks", (items) => {
      const rows = items.map(({ id, value: raw }) => ({
        id,
        title: raw?.title || "Task",
      }))
      rows.sort((a, b) => String(a.title).localeCompare(String(b.title)))
      setTasks(rows)
    })
  }, [])


  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const base = (notes || []).filter((n) => {
      if (categoryFilter.length > 0 && !categoryFilter.includes(n.category)) return false
      if (statusFilter.length > 0 && !statusFilter.includes((n.status || "active") as NoteStatus)) return false
      if (!q) return true
      const tags = (n.tags || []).join(" ").toLowerCase()
      return (
        String(n.title || "").toLowerCase().includes(q) ||
        String(n.content || "").toLowerCase().includes(q) ||
        tags.includes(q) ||
        String(n.category || "").toLowerCase().includes(q) ||
        String(n.status || "").toLowerCase().includes(q) ||
        String(n.template || "").toLowerCase().includes(q)
      )
    })

    const dir = sortDirection === "asc" ? 1 : -1
    return [...base].sort((a, b) => {
      if (sortValue === "title") return String(a.title || "").localeCompare(String(b.title || "")) * dir
      if (sortValue === "category") return String(a.category || "").localeCompare(String(b.category || "")) * dir
      return (Number(a.timestamp || 0) - Number(b.timestamp || 0)) * dir
    })
  }, [categoryFilter, notes, search, sortDirection, sortValue, statusFilter])

  const paginated = useMemo(() => {
    const start = page * rowsPerPage
    return filtered.slice(start, start + rowsPerPage)
  }, [filtered, page, rowsPerPage])

  const applyView = (v: NoteView | null) => {
    if (!v) return
    const cfg = v.config || {}
    setSearch(String(cfg.search || ""))
    setCategoryFilter(Array.isArray(cfg.categories) ? (cfg.categories as NoteCategory[]) : [])
    setStatusFilter(Array.isArray(cfg.statuses) ? (cfg.statuses as NoteStatus[]) : [])
    setSortValue((cfg.sortValue as any) || "updatedAt")
    setSortDirection((cfg.sortDirection as any) || "desc")
  }

  const openCreate = useCallback(() => {
    setSelected(null)
    setDraft({ title: "", category: "general", status: "active", template: "blank", tags: [], tagInput: "", content: "", clientId: "", projectId: "", taskId: "" })
    setCrudMode("create")
    setCrudOpen(true)
  }, [])

  const openView = useCallback((n: Note) => {
    setSelected(n)
    setDraft({
      title: n.title || "",
      category: n.category || "general",
      status: n.status || "active",
      template: n.template || "blank",
      tags: Array.isArray(n.tags) ? n.tags : [],
      tagInput: "",
      content: noteContentToHtml(n),
      clientId: n.clientId || "",
      projectId: n.projectId || "",
      taskId: n.taskId || "",
    })
    setCrudMode("view")
    setCrudOpen(true)
  }, [])

  const openEdit = useCallback((n: Note) => {
    setSelected(n)
    setDraft({
      title: n.title || "",
      category: n.category || "general",
      status: n.status || "active",
      template: n.template || "blank",
      tags: Array.isArray(n.tags) ? n.tags : [],
      tagInput: "",
      content: noteContentToHtml(n),
      clientId: n.clientId || "",
      projectId: n.projectId || "",
      taskId: n.taskId || "",
    })
    setCrudMode("edit")
    setCrudOpen(true)
  }, [])

  const resetCrudState = useCallback(() => {
    setSelected(null)
    setCrudMode("create")
  }, [])

  const handleCrudModalClose = useCallback(
    (reason?: CRUDModalCloseReason) => {
      setCrudOpen(false)
      if (isCrudModalHardDismiss(reason)) {
        resetCrudState()
      }
    },
    [resetCrudState],
  )

  const save = useCallback(async () => {
    const title = draft.title.trim()
    if (!title) return
    const modeSnapshot = crudMode
    const tags = draft.tags.filter(Boolean)
    const content = String(draft.content || "").trim()

    if (selected?.id && crudMode === "edit") {
      await updateNote(selected.id, {
        title,
        category: draft.category,
        status: draft.status,
        template: draft.template,
        tags,
        content,
        clientId: draft.clientId || "",
        projectId: draft.projectId || "",
        taskId: draft.taskId || "",
        timestamp: Date.now(),
      })
      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "adminNote",
        crudMode: modeSnapshot,
        id: selected.id,
        itemLabel: title,
      })
      setCrudOpen(false)
      resetCrudState()
      return
    }

    await createNote({
      title,
      category: draft.category,
      status: draft.status,
      template: draft.template,
      tags,
      content,
      clientId: draft.clientId || "",
      projectId: draft.projectId || "",
      taskId: draft.taskId || "",
      createdBy: "Admin",
    } as any)
    removeWorkspaceFormDraft(location.pathname, {
      crudEntity: "adminNote",
      crudMode: modeSnapshot,
      id: undefined,
      itemLabel: title,
    })
    setCrudOpen(false)
    resetCrudState()
  }, [createNote, crudMode, draft, location.pathname, resetCrudState, selected?.id, updateNote])

  const askDelete = useCallback((n: Note) => {
    setToDelete(n)
    setDeleteConfirmOpen(true)
  }, [])

  const confirmDelete = useCallback(async () => {
    if (!toDelete?.id) return
    await deleteNote(toDelete.id)
    setDeleteConfirmOpen(false)
    setToDelete(null)
  }, [deleteNote, toDelete?.id])

  return (
    <Box sx={{ p: 0 }}>
      <DataHeader
        showDateControls={false}
        showDateTypeSelector={false}
        searchTerm={search}
        onSearchChange={(t) => {
          setSearch(t)
          setPage(0)
        }}
        searchPlaceholder="Search notes…"
        filtersExpanded={filtersExpanded}
        onFiltersToggle={() => setFiltersExpanded((p) => !p)}
        filters={[
          {
            label: "Category",
            options: ["meeting", "lead", "marketing", "general", "strategy"].map((c) => ({ id: c, name: c })),
            selectedValues: categoryFilter as any,
            onSelectionChange: (values) => {
              setCategoryFilter(values as any)
              setPage(0)
            },
          },
          {
            label: "Status",
            options: ["draft", "active", "archived"].map((status) => ({ id: status, name: status })),
            selectedValues: statusFilter as any,
            onSelectionChange: (values) => {
              setStatusFilter(values as any)
              setPage(0)
            },
          },
          {
            label: "View",
            options: views.map((v) => ({ id: v.id, name: v.name })),
            selectedValues: activeViewId ? [activeViewId] : [],
            onSelectionChange: (values) => {
              const id = Array.isArray(values) && values.length ? String(values[0]) : ""
              setActiveViewId(id)
              const v = views.find((x) => x.id === id) || null
              if (v) applyView(v)
              setPage(0)
            },
          },
        ]}
        sortOptions={[
          { value: "updatedAt", label: "Last Updated" },
          { value: "title", label: "Title" },
          { value: "category", label: "Category" },
        ]}
        sortValue={sortValue}
        sortDirection={sortDirection}
        onSortChange={(value, direction) => {
          setSortValue(value as any)
          setSortDirection(direction)
          setPage(0)
        }}
        onCreateNew={openCreate}
        createButtonLabel="Add Note"
      />

      <Paper
        sx={{
          width: "100%",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          height: "calc(100vh - 300px)",
          minHeight: 400,
        }}
      >
        <TableContainer sx={{ flex: 1, overflow: "auto" }}>
          <Table stickyHeader size="small">
            <TableHead>
              <TableRow>
                <TableCell>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                    Title
                  </Typography>
                </TableCell>
                <TableCell>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                    Category
                  </Typography>
                </TableCell>
                <TableCell>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                    Status
                  </Typography>
                </TableCell>
                <TableCell>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                    Tags
                  </Typography>
                </TableCell>
                <TableCell>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                    Updated
                  </Typography>
                </TableCell>
                <TableCell align="center">
                  <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                    Actions
                  </Typography>
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {paginated.map((n) => (
                <TableRow key={n.id || n.title} hover sx={{ cursor: "pointer" }} onClick={() => openView(n)}>
                  <TableCell>
                    <Typography fontWeight={800}>{n.title || "—"}</Typography>
                    {n.content || (n.blocks && n.blocks.length) ? (
                      <Typography variant="caption" color="text.secondary">
                        {htmlToPlainPreview(noteContentToHtml(n))}
                      </Typography>
                    ) : null}
                    {n.clientId || n.projectId || n.taskId ? (
                      <Box sx={{ display: "flex", gap: 0.5, mt: 0.75, flexWrap: "wrap" }}>
                        {n.clientId ? <Chip size="small" variant="outlined" label={clients.find((c) => c.id === n.clientId)?.name || n.clientId} /> : null}
                        {n.projectId ? <Chip size="small" variant="outlined" label={projects.find((p) => p.id === n.projectId)?.name || n.projectId} /> : null}
                        {n.taskId ? <Chip size="small" variant="outlined" label={tasks.find((t) => t.id === n.taskId)?.title || n.taskId} /> : null}
                      </Box>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <Chip size="small" label={n.category} sx={{ textTransform: "capitalize" }} />
                  </TableCell>
                  <TableCell>
                    <Chip size="small" label={n.status || "active"} sx={{ textTransform: "capitalize" }} />
                  </TableCell>
                  <TableCell>
                    <Typography noWrap sx={{ maxWidth: 360 }}>
                      {(n.tags || []).join(", ") || "—"}
                    </Typography>
                  </TableCell>
                  <TableCell>{n.timestamp ? new Date(n.timestamp).toLocaleString() : "—"}</TableCell>
                  <TableCell align="center" onClick={(e) => e.stopPropagation()}>
                    <Box sx={{ display: "inline-flex", gap: 0.5 }}>
                      <IconButton size="small" title="Edit" onClick={() => openEdit(n)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton size="small" color="error" title="Delete" onClick={() => askDelete(n)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Box>
                  </TableCell>
                </TableRow>
              ))}

              {paginated.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                    <EmptyStateCard
                      icon={NoteIcon}
                      title="No notes found"
                      description="Create your first note, or adjust your search/filters."
                      cardSx={{ maxWidth: 560, mx: "auto" }}
                    />
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </TableContainer>

        <Box sx={{ flexShrink: 0, borderTop: 1, borderColor: "divider" }}>
          <TablePagination
            rowsPerPageOptions={[10, 25, 50, 100]}
            component="div"
            count={filtered.length}
            rowsPerPage={rowsPerPage}
            page={page}
            onPageChange={(_e, newPage) => setPage(newPage)}
            onRowsPerPageChange={(event) => {
              setRowsPerPage(parseInt(event.target.value, 10))
              setPage(0)
            }}
          />
        </Box>
      </Paper>

      <CRUDModal
        open={crudOpen}
        onClose={handleCrudModalClose}
        workspaceFormShortcut={{
          crudEntity: "adminNote",
          crudMode,
          id: selected?.id,
          itemLabel: draft.title?.trim() || selected?.title || undefined,
        }}
        title={crudMode === "create" ? "Create Note" : crudMode === "edit" ? "Edit Note" : selected?.title || "Note"}
        subtitle={selected?.title && crudMode !== "view" ? selected.title : selected?.id ? `Selected: ${selected.id}` : undefined}
        icon={<NoteIcon />}
        mode={crudMode}
        onEdit={crudMode === "view" && selected ? () => setCrudMode("edit") : undefined}
        onSave={crudMode === "view" ? undefined : save}
        topBarActions={
          crudMode === "view" ? (
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
              {draft.clientId ? (
                <Button size="small" variant="outlined" onClick={() => navigate(`/CRM/Client360/${encodeURIComponent(draft.clientId)}`)}>
                  Client
                </Button>
              ) : null}
              {draft.projectId ? (
                <Button size="small" variant="outlined" onClick={() => navigate(`/Tasks/Projects?projectId=${encodeURIComponent(draft.projectId)}`)}>
                  Project
                </Button>
              ) : null}
              {draft.taskId ? (
                <Button size="small" variant="outlined" onClick={() => navigate(`/Tasks/Tasks?taskId=${encodeURIComponent(draft.taskId)}`)}>
                  Task
                </Button>
              ) : null}
            </Box>
          ) : undefined
        }
      >
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          {/* Row 1: Title | Type | Status */}
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr 1fr" }, gap: 2 }}>
            <TextField
              label="Title"
              required
              fullWidth
              value={draft.title}
              disabled={crudMode === "view"}
              onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
            />
            <FormControl fullWidth disabled={crudMode === "view"}>
              <InputLabel>Type</InputLabel>
              <Select
                value={draft.category}
                label="Type"
                onChange={(e) => setDraft((d) => ({ ...d, category: e.target.value as NoteCategory }))}
              >
                <MenuItem value="meeting">Meeting</MenuItem>
                <MenuItem value="lead">Lead</MenuItem>
                <MenuItem value="marketing">Marketing</MenuItem>
                <MenuItem value="strategy">Strategy</MenuItem>
                <MenuItem value="general">General</MenuItem>
              </Select>
            </FormControl>
            <FormControl fullWidth disabled={crudMode === "view"}>
              <InputLabel>Status</InputLabel>
              <Select
                value={draft.status}
                label="Status"
                onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value as NoteStatus }))}
              >
                <MenuItem value="draft">Draft</MenuItem>
                <MenuItem value="active">Active</MenuItem>
                <MenuItem value="archived">Archived</MenuItem>
              </Select>
            </FormControl>
          </Box>

          {/* Row 2: Template+Apply | Tags | Client | Project | Task */}
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "1fr",
                sm: "1fr 1fr",
                md: "repeat(5, minmax(0, 1fr))",
              },
              gap: 2,
              mt: 2,
            }}
          >
            <Box sx={{ display: "flex", gap: 1, minWidth: 0 }}>
              <FormControl fullWidth disabled={crudMode === "view"}>
                <InputLabel>Template</InputLabel>
                <Select
                  value={draft.template}
                  label="Template"
                  onChange={(e) => setDraft((d) => ({ ...d, template: e.target.value as NoteTemplate }))}
                >
                  <MenuItem value="blank">Blank</MenuItem>
                  <MenuItem value="meeting_notes">Meeting Notes</MenuItem>
                  <MenuItem value="project_brief">Project Brief</MenuItem>
                  <MenuItem value="retrospective">Retrospective</MenuItem>
                  <MenuItem value="sop">SOP</MenuItem>
                </Select>
              </FormControl>
              {crudMode !== "view" ? (
                <Button
                  variant="outlined"
                  sx={{ whiteSpace: "nowrap" }}
                  onClick={() => {
                    const html = templateToHtml(draft.template)
                    if (!html) return
                    setDraft((d) => ({
                      ...d,
                      content: d.content.trim() ? d.content : html,
                    }))
                  }}
                >
                  Apply
                </Button>
              ) : null}
            </Box>

            <Box sx={{ minWidth: 0 }}>
              <TextField
                label="Tags"
                placeholder="Press Enter to add"
                fullWidth
                value={draft.tagInput}
                disabled={crudMode === "view"}
                onChange={(e) => setDraft((d) => ({ ...d, tagInput: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    const val = draft.tagInput.trim()
                    if (val && !draft.tags.includes(val)) {
                      setDraft((d) => ({ ...d, tags: [...d.tags, val], tagInput: "" }))
                    }
                  }
                }}
              />
              {draft.tags.length ? (
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 1 }}>
                  {draft.tags.map((tag, i) => (
                    <Chip
                      key={`${tag}-${i}`}
                      label={tag}
                      size="small"
                      onDelete={
                        crudMode === "view"
                          ? undefined
                          : () => setDraft((d) => ({ ...d, tags: d.tags.filter((_, idx) => idx !== i) }))
                      }
                    />
                  ))}
                </Box>
              ) : null}
            </Box>

            <FormControl fullWidth disabled={crudMode === "view"}>
              <InputLabel>Client</InputLabel>
              <Select
                value={draft.clientId}
                label="Client"
                onChange={(e) => setDraft((d) => ({ ...d, clientId: String(e.target.value || "") }))}
              >
                <MenuItem value="">
                  <em>None</em>
                </MenuItem>
                {clients.map((client) => (
                  <MenuItem key={client.id} value={client.id}>
                    {client.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControl fullWidth disabled={crudMode === "view"}>
              <InputLabel>Project</InputLabel>
              <Select
                value={draft.projectId}
                label="Project"
                onChange={(e) => setDraft((d) => ({ ...d, projectId: String(e.target.value || "") }))}
              >
                <MenuItem value="">
                  <em>None</em>
                </MenuItem>
                {projects.map((project) => (
                  <MenuItem key={project.id} value={project.id}>
                    {project.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControl fullWidth disabled={crudMode === "view"}>
              <InputLabel>Task</InputLabel>
              <Select
                value={draft.taskId}
                label="Task"
                onChange={(e) => setDraft((d) => ({ ...d, taskId: String(e.target.value || "") }))}
              >
                <MenuItem value="">
                  <em>None</em>
                </MenuItem>
                {tasks.map((task) => (
                  <MenuItem key={task.id} value={task.id}>
                    {task.title}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Box>

          <Box
            sx={{
              mt: 2,
              "& .ql-container": {
                minHeight: { xs: "260px", sm: "34vh", md: "42vh" },
                maxHeight: { xs: "52vh", md: "58vh" },
                overflowY: "auto",
              },
            }}
          >
            <RichTextEditor
              value={draft.content}
              disabled={crudMode === "view"}
              onChange={(html) => setDraft((d) => ({ ...d, content: html }))}
              minHeight={{ xs: 260, sm: 320, md: 420, lg: 480 }}
            />
          </Box>
        </Box>
      </CRUDModal>

      <Dialog open={deleteConfirmOpen} onClose={() => setDeleteConfirmOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Confirm Delete</DialogTitle>
        <DialogContent>
          <Typography>
            Delete note <strong>{toDelete?.title || "—"}</strong>? This cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteConfirmOpen(false)}>Close</Button>
          <Button variant="contained" color="error" onClick={confirmDelete} disabled={!toDelete?.id}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>

    </Box>
  )
}

