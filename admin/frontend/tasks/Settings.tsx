"use client"
import { useLocation } from "react-router-dom"

import React, { useEffect, useMemo, useState } from "react"
import {
  Alert,
  Box,
  Button,
  Divider,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material"
import {
  Add as AddIcon,
  Category as CategoryIcon,
  Close as CloseIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  FormatPaint as TaskColorsIcon,
  Palette as ProjectColorsIcon,
  Save as SaveIcon,
  Settings as SettingsIcon,
} from "@mui/icons-material"
import type { CustomFieldDefinition, CustomFieldType, TaskCategory, TaskPriority, TaskStatus } from "./types"
import { normalizeHexColor } from "../shared/colorUtils"
import CRUDModal, { isCrudModalHardDismiss, removeWorkspaceFormDraft } from "../../../app/frontend/components/reusable/CRUDModal"
import ColorSelect from "../../../app/frontend/components/reusable/ColorSelect"
import { adminSet, adminSubscribe } from "../shared/adminStore"
import { removeCollectionItem, setCollectionItem, subscribeUnderPrefix } from "../shared/adminCollection"

type Props = {
  fields: CustomFieldDefinition[]
}


type FieldDraft = {
  label: string
  type: CustomFieldType
  optionsText: string
  required: boolean
  showInTable: boolean
  order: number
}

const FIELDS_PREFIX = "admin/tasks/fields"
const CATEGORIES_PREFIX = "admin/tasks/categories"
const TASK_COLORS_PATH = "admin/ui/colors/tasks"
const PROJECT_COLORS_PATH = "admin/ui/colors/projects"

function parseField(id: string, raw: any): CustomFieldDefinition {
  return {
    id,
    label: raw?.label || raw?.name || "",
    type: (raw?.type as CustomFieldType) || "text",
    options: Array.isArray(raw?.options) ? raw.options : [],
    required: Boolean(raw?.required),
    showInTable: Boolean(raw?.showInTable),
    order: typeof raw?.order === "number" ? raw.order : 0,
    createdAt: raw?.createdAt || Date.now(),
    updatedAt: raw?.updatedAt || Date.now(),
  }
}

function parseCategory(id: string, raw: any): TaskCategory {
  return {
    id,
    name: raw?.name || "",
    color: raw?.color ? String(raw.color) : "",
    order: typeof raw?.order === "number" ? raw.order : 0,
    createdAt: raw?.createdAt || Date.now(),
    updatedAt: raw?.updatedAt || Date.now(),
  }
}

function sortFields(rows: CustomFieldDefinition[]) {
  rows.sort((a, b) => {
    const ao = typeof a.order === "number" ? a.order : 9999
    const bo = typeof b.order === "number" ? b.order : 9999
    if (ao !== bo) return ao - bo
    return String(a.label || "").localeCompare(String(b.label || ""))
  })
}

function sortCategories(rows: TaskCategory[]) {
  rows.sort((a, b) => {
    const ao = typeof a.order === "number" ? a.order : 9999
    const bo = typeof b.order === "number" ? b.order : 9999
    if (ao !== bo) return ao - bo
    return String(a.name || "").localeCompare(String(b.name || ""))
  })
}

export default function TasksSettings({ fields }: Props) {
  const location = useLocation()
  const [colorsEditMode, setColorsEditMode] = useState(false)
  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Fields management state
  const [localFields, setLocalFields] = useState<CustomFieldDefinition[]>([])
  const [fieldSearch, setFieldSearch] = useState("")
  const [editOpen, setEditOpen] = useState(false)
  const [editMode, setEditMode] = useState<"create" | "edit">("create")
  const [editing, setEditing] = useState<CustomFieldDefinition | null>(null)
  const [fieldInlineOpen, setFieldInlineOpen] = useState(false)
  const [draft, setDraft] = useState<FieldDraft>({
    label: "",
    type: "text",
    optionsText: "",
    required: false,
    showInTable: false,
    order: 0,
  })

  // Categories management state
  const [categories, setCategories] = useState<TaskCategory[]>([])
  const [categorySearch, setCategorySearch] = useState("")
  const [categoryEditOpen, setCategoryEditOpen] = useState(false)
  const [categoryEditMode, setCategoryEditMode] = useState<"create" | "edit">("create")
  const [editingCategory, setEditingCategory] = useState<TaskCategory | null>(null)
  const [categoryInlineOpen, setCategoryInlineOpen] = useState(false)
  const [categoryDraft, setCategoryDraft] = useState<{ name: string; color: string; order: number }>({
    name: "",
    color: "#1976d2",
    order: 0,
  })

  const [taskColors, setTaskColors] = useState<{ status: Partial<Record<TaskStatus, string>>; priority: Partial<Record<TaskPriority, string>> }>({
    status: {},
    priority: {},
  })
  const [taskCustomFieldColors, setTaskCustomFieldColors] = useState<Record<string, Record<string, string>>>({})
  const [taskRowColoring, setTaskRowColoring] = useState<{ mode: "none" | "status" | "priority" | "customField"; fieldId?: string }>({
    mode: "status",
    fieldId: "",
  })

  const [projectColors, setProjectColors] = useState<{ status: Partial<Record<string, string>>; health: Partial<Record<string, string>> }>({
    status: {},
    health: {},
  })
  const [projectCustomFieldColors, setProjectCustomFieldColors] = useState<Record<string, Record<string, string>>>({})
  const [projectRowColoring, setProjectRowColoring] = useState<{ mode: "none" | "status" | "customField"; fieldId?: string }>({
    mode: "status",
    fieldId: "",
  })

  useEffect(() => {
    return subscribeUnderPrefix(FIELDS_PREFIX, (items) => {
      const rows = items.map(({ id, value }) => parseField(id, value))
      sortFields(rows)
      setLocalFields(rows)
    })
  }, [])

  useEffect(() => {
    return subscribeUnderPrefix(CATEGORIES_PREFIX, (items) => {
      const rows = items.map(({ id, value }) => parseCategory(id, value))
      sortCategories(rows)
      setCategories(rows)
    })
  }, [])

  useEffect(() => {
    return adminSubscribe(TASK_COLORS_PATH, (val) => {
      const t = val && typeof val === "object" ? val : {}
      setTaskColors({
        status: (t?.status || {}) as any,
        priority: (t?.priority || {}) as any,
      })
      setTaskCustomFieldColors(((t?.customFields || {}) as any) || {})
      const trc = (t?.rowColoring || {}) as any
      setTaskRowColoring({ mode: (trc?.mode as any) || "status", fieldId: String(trc?.fieldId || "") })
    })
  }, [])

  useEffect(() => {
    return adminSubscribe(PROJECT_COLORS_PATH, (val) => {
      const p = val && typeof val === "object" ? val : {}
      setProjectColors({
        status: (p?.status || {}) as any,
        health: (p?.health || {}) as any,
      })
      setProjectCustomFieldColors(((p?.customFields || {}) as any) || {})
      const prc = (p?.rowColoring || {}) as any
      setProjectRowColoring({ mode: (prc?.mode as any) || "status", fieldId: String(prc?.fieldId || "") })
    })
  }, [])

  // Local-only color setters (no RTDB write until Save)
  const setTaskColor = (kind: "status" | "priority", key: string, color: string) => {
    const hex = normalizeHexColor(color)
    if (kind === "status") {
      setTaskColors((prev) => ({ ...prev, status: { ...prev.status, [key]: hex || undefined } }))
    } else {
      setTaskColors((prev) => ({ ...prev, priority: { ...prev.priority, [key]: hex || undefined } }))
    }
  }

  const setTaskCustomFieldOptionColor = (fieldId: string, option: string, color: string) => {
    const hex = normalizeHexColor(color)
    setTaskCustomFieldColors((prev) => ({
      ...prev,
      [fieldId]: { ...(prev[fieldId] || {}), [option]: hex || "" },
    }))
  }

  const setTaskRowColoringLocal = (next: { mode: "none" | "status" | "priority" | "customField"; fieldId?: string }) => {
    setTaskRowColoring({ mode: next.mode, fieldId: next.fieldId || "" })
  }

  const setProjectColor = (kind: "status" | "health", key: string, color: string) => {
    const hex = normalizeHexColor(color)
    if (kind === "status") {
      setProjectColors((prev) => ({ ...prev, status: { ...prev.status, [key]: hex || undefined } }))
    } else {
      setProjectColors((prev) => ({ ...prev, health: { ...prev.health, [key]: hex || undefined } }))
    }
  }

  const setProjectCustomFieldOptionColor = (fieldId: string, option: string, color: string) => {
    const hex = normalizeHexColor(color)
    setProjectCustomFieldColors((prev) => ({
      ...prev,
      [fieldId]: { ...(prev[fieldId] || {}), [option]: hex || "" },
    }))
  }

  const setProjectRowColoringLocal = (next: { mode: "none" | "status" | "customField"; fieldId?: string }) => {
    setProjectRowColoring({ mode: next.mode, fieldId: next.fieldId || "" })
  }

  // Persist all color settings to RTDB
  const saveColors = async () => {
    try {
      setSaving(true)
      setError(null)

      const taskValue = {
        status: taskColors.status || {},
        priority: taskColors.priority || {},
        rowColoring: { mode: taskRowColoring.mode, fieldId: taskRowColoring.fieldId || "" },
        customFields: taskCustomFieldColors || {},
      }
      const projectValue = {
        status: projectColors.status || {},
        health: projectColors.health || {},
        rowColoring: { mode: projectRowColoring.mode, fieldId: projectRowColoring.fieldId || "" },
        customFields: projectCustomFieldColors || {},
      }
      await Promise.all([adminSet(TASK_COLORS_PATH, taskValue), adminSet(PROJECT_COLORS_PATH, projectValue)])
      setSuccess("Settings saved successfully")
      setColorsEditMode(false)
    } catch (e: any) {
      setError(e?.message || "Failed to save settings")
    } finally {
      setSaving(false)
    }
  }

  const taskStatusBg = (s: TaskStatus) => normalizeHexColor((taskColors.status as any)?.[s] || "")
  const taskPriorityBg = (p: TaskPriority) => normalizeHexColor((taskColors.priority as any)?.[p] || "")
  const taskCustomOptBg = (fieldId: string, opt: string) => normalizeHexColor(taskCustomFieldColors?.[fieldId]?.[opt] || "")

  const projectStatusBg = (s: string) => normalizeHexColor((projectColors.status as any)?.[s] || "")
  const projectHealthBg = (h: string) => normalizeHexColor((projectColors.health as any)?.[h] || "")
  const projectCustomOptBg = (fieldId: string, opt: string) => normalizeHexColor(projectCustomFieldColors?.[fieldId]?.[opt] || "")

  const selectLikeFields = useMemo(() => (fields || []).filter((f) => f.type === "select" || f.type === "multiselect"), [fields])

  // Fields CRUD
  const filteredFields = useMemo(() => {
    const q = fieldSearch.trim().toLowerCase()
    if (!q) return localFields
    return localFields.filter((f) => String(f.label || "").toLowerCase().includes(q) || String(f.type || "").toLowerCase().includes(q))
  }, [localFields, fieldSearch])

  const openCreateField = () => {
    setEditing(null)
    setEditMode("create")
    setDraft({ label: "", type: "text", optionsText: "", required: false, showInTable: false, order: localFields.length })
    setFieldInlineOpen(true)
    setEditOpen(false)
  }

  const openEditField = (f: CustomFieldDefinition) => {
    setEditing(f)
    setEditMode("edit")
    setDraft({
      label: f.label || "",
      type: f.type || "text",
      optionsText: (f.options || []).join(", "),
      required: Boolean(f.required),
      showInTable: Boolean(f.showInTable),
      order: typeof f.order === "number" ? f.order : 0,
    })
    setFieldInlineOpen(true)
    setEditOpen(false)
  }

  const saveField = async () => {
    const label = String(draft.label || "").trim()
    if (!label) return
    const now = Date.now()
    const options = String(draft.optionsText || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean)

    const payload = {
      label,
      type: draft.type,
      options: draft.type === "select" || draft.type === "multiselect" ? options : [],
      required: Boolean(draft.required),
      showInTable: Boolean(draft.showInTable),
      order: Number(draft.order || 0),
      updatedAt: now,
    }

    if (editing?.id) {
      await setCollectionItem(FIELDS_PREFIX, editing.id, payload)
    } else {
      const id =
        typeof crypto !== "undefined" && typeof (crypto as any).randomUUID === "function"
          ? (crypto as any).randomUUID()
          : `${Date.now()}_${Math.random().toString(36).slice(2)}`
      await setCollectionItem(FIELDS_PREFIX, id, { ...payload, createdAt: now })
    }

    removeWorkspaceFormDraft(location.pathname, {
      crudEntity: "settingsModal1",
      crudMode: editMode,
      id: editing?.id,
      itemLabel: editing?.label || label,
    })
    setEditOpen(false)
    setFieldInlineOpen(false)
    setEditing(null)
  }

  const cancelFieldInline = () => {
    setFieldInlineOpen(false)
    setEditing(null)
    setEditMode("create")
    setDraft({ label: "", type: "text", optionsText: "", required: false, showInTable: false, order: localFields.length })
  }

  const deleteField = async (f: CustomFieldDefinition) => {
    if (!f?.id) return
    if (!window.confirm(`Delete field "${f.label}"?`)) return
    await removeCollectionItem(FIELDS_PREFIX, f.id)
  }

  // Categories CRUD
  const filteredCategories = useMemo(() => {
    const q = categorySearch.trim().toLowerCase()
    if (!q) return categories
    return categories.filter((c) => String(c.name || "").toLowerCase().includes(q))
  }, [categories, categorySearch])

  const openCreateCategory = () => {
    setEditingCategory(null)
    setCategoryEditMode("create")
    setCategoryDraft({ name: "", color: "#1976d2", order: categories.length })
    setCategoryInlineOpen(true)
    setCategoryEditOpen(false)
  }

  const openEditCategory = (c: TaskCategory) => {
    setEditingCategory(c)
    setCategoryEditMode("edit")
    setCategoryDraft({
      name: c.name || "",
      color: c.color || "#1976d2",
      order: typeof c.order === "number" ? c.order : 0,
    })
    setCategoryInlineOpen(true)
    setCategoryEditOpen(false)
  }

  const saveCategory = async () => {
    const name = String(categoryDraft.name || "").trim()
    if (!name) return
    const now = Date.now()
    const payload = {
      name,
      color: normalizeHexColor(categoryDraft.color) || "",
      order: Number(categoryDraft.order || 0),
      updatedAt: now,
    }
    if (editingCategory?.id) {
      await setCollectionItem(CATEGORIES_PREFIX, editingCategory.id, { ...(editingCategory as any), ...payload })
    } else {
      const id =
        typeof crypto !== "undefined" && typeof (crypto as any).randomUUID === "function"
          ? (crypto as any).randomUUID()
          : `${Date.now()}_${Math.random().toString(36).slice(2)}`
      await setCollectionItem(CATEGORIES_PREFIX, id, { ...payload, createdAt: now })
    }
    removeWorkspaceFormDraft(location.pathname, {
      crudEntity: "categoriesModal1",
      crudMode: categoryEditMode,
      id: editingCategory?.id,
      itemLabel: editingCategory?.name || name,
    })
    setCategoryEditOpen(false)
    setCategoryInlineOpen(false)
    setEditingCategory(null)
  }

  const cancelCategoryInline = () => {
    setCategoryInlineOpen(false)
    setEditingCategory(null)
    setCategoryEditMode("create")
    setCategoryDraft({ name: "", color: "#1976d2", order: categories.length })
  }

  const deleteCategory = async (c: TaskCategory) => {
    if (!c?.id) return
    if (!window.confirm(`Delete category "${c.name}"?`)) return
    await removeCollectionItem(CATEGORIES_PREFIX, c.id)
  }


  return (
    <Box sx={{ width: "100%", px: { xs: 1.5, sm: 2, md: 3 }, py: 2, scrollBehavior: "smooth" }}>
      <Snackbar
        open={!!success}
        autoHideDuration={6000}
        onClose={() => setSuccess(null)}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert onClose={() => setSuccess(null)} severity="success">
          {success}
        </Alert>
      </Snackbar>

      <Snackbar
        open={!!error}
        autoHideDuration={6000}
        onClose={() => setError(null)}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert onClose={() => setError(null)} severity="error">
          {error}
        </Alert>
      </Snackbar>

      <Box>
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 1, mb: 1.5 }}>
          {colorsEditMode ? (
            <Button variant="contained" startIcon={<SaveIcon />} onClick={() => void saveColors()} disabled={saving}>
              {saving ? "Saving..." : "Save Colors"}
            </Button>
          ) : (
            <Button variant="outlined" startIcon={<EditIcon />} onClick={() => setColorsEditMode(true)}>
              Edit Colors
            </Button>
          )}
        </Box>

        {/* 2-Column Layout: Custom Fields and Categories */}
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2, mb: 2 }}>
          {/* Custom Fields */}
          <Box>
            <Typography variant="subtitle1" fontWeight={800} sx={{ mb: 1 }}>
              Custom Fields
            </Typography>
            <TextField
              size="small"
              placeholder="Search fields…"
              value={fieldSearch}
              onChange={(e) => setFieldSearch(e.target.value)}
              fullWidth
              sx={{ mb: 1 }}
            />
            <Box sx={{ width: "100%", overflow: "hidden", maxHeight: 320, overflowY: "auto", borderTop: 1, borderColor: "divider" }}>
              <TableContainer>
                <Table stickyHeader size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Label</TableCell>
                      <TableCell>Type</TableCell>
                      <TableCell align="center">Req</TableCell>
                      <TableCell align="center">Table</TableCell>
                      <TableCell align="center">Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {fieldInlineOpen && (
                      <TableRow hover>
                        <TableCell>
                          <TextField
                            size="small"
                            placeholder="Field label"
                            value={draft.label}
                            onChange={(e) => setDraft((p) => ({ ...p, label: e.target.value }))}
                            fullWidth
                          />
                        </TableCell>
                        <TableCell>
                          <FormControl size="small" fullWidth>
                            <Select
                              value={draft.type}
                              onChange={(e) => setDraft((p) => ({ ...p, type: e.target.value as CustomFieldType }))}
                            >
                              <MenuItem value="text">Text</MenuItem>
                              <MenuItem value="number">Number</MenuItem>
                              <MenuItem value="date">Date</MenuItem>
                              <MenuItem value="select">Select</MenuItem>
                              <MenuItem value="multiselect">Multiselect</MenuItem>
                              <MenuItem value="checkbox">Checkbox</MenuItem>
                              <MenuItem value="email">Email</MenuItem>
                              <MenuItem value="phone">Phone</MenuItem>
                              <MenuItem value="url">URL</MenuItem>
                            </Select>
                          </FormControl>
                        </TableCell>
                        <TableCell align="center">
                          <Switch size="small" checked={draft.required} onChange={(e) => setDraft((p) => ({ ...p, required: e.target.checked }))} />
                        </TableCell>
                        <TableCell align="center">
                          <Switch size="small" checked={draft.showInTable} onChange={(e) => setDraft((p) => ({ ...p, showInTable: e.target.checked }))} />
                        </TableCell>
                        <TableCell align="center">
                          <IconButton size="small" color="primary" title="Save" onClick={() => void saveField()}>
                            <SaveIcon fontSize="small" />
                          </IconButton>
                          <IconButton size="small" title="Cancel" onClick={cancelFieldInline}>
                            <CloseIcon fontSize="small" />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    )}
                    {fieldInlineOpen && (draft.type === "select" || draft.type === "multiselect") && (
                      <TableRow>
                        <TableCell colSpan={5} sx={{ borderBottom: 1, borderColor: "divider", pt: 0 }}>
                          <TextField
                            size="small"
                            placeholder="Options: Option 1, Option 2, Option 3"
                            value={draft.optionsText}
                            onChange={(e) => setDraft((p) => ({ ...p, optionsText: e.target.value }))}
                            fullWidth
                          />
                        </TableCell>
                      </TableRow>
                    )}
                    {filteredFields.filter((f) => !(fieldInlineOpen && editing?.id === f.id)).map((f) => (
                      <TableRow key={f.id} hover>
                        <TableCell>
                          <Typography fontWeight={700} fontSize="0.875rem">{f.label || "—"}</Typography>
                        </TableCell>
                        <TableCell sx={{ textTransform: "capitalize", fontSize: "0.875rem" }}>{String(f.type || "").replace("_", " ")}</TableCell>
                        <TableCell align="center" fontSize="0.875rem">{f.required ? "Yes" : "No"}</TableCell>
                        <TableCell align="center" fontSize="0.875rem">{f.showInTable ? "Yes" : "No"}</TableCell>
                        <TableCell align="center">
                          <IconButton size="small" title="Edit" onClick={() => openEditField(f)}>
                            <EditIcon fontSize="small" />
                          </IconButton>
                          <IconButton size="small" color="error" title="Delete" onClick={() => void deleteField(f)}>
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
            <Box sx={{ display: "flex", justifyContent: "center", mt: 1.25 }}>
              <Button size="small" variant="contained" startIcon={<AddIcon />} onClick={openCreateField} disabled={fieldInlineOpen}>
                Add Field
              </Button>
            </Box>
          </Box>

          {/* Categories */}
          <Box>
            <Typography variant="subtitle1" fontWeight={800} sx={{ mb: 1 }}>
              Categories
            </Typography>
            <TextField
              size="small"
              placeholder="Search categories…"
              value={categorySearch}
              onChange={(e) => setCategorySearch(e.target.value)}
              fullWidth
              sx={{ mb: 1 }}
            />
            <Box sx={{ width: "100%", overflow: "hidden", maxHeight: 320, overflowY: "auto", borderTop: 1, borderColor: "divider" }}>
              <TableContainer>
                <Table stickyHeader size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Name</TableCell>
                      <TableCell>Color</TableCell>
                      <TableCell align="center">Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {categoryInlineOpen && (
                      <TableRow hover>
                        <TableCell>
                          <TextField
                            size="small"
                            placeholder="Category name"
                            value={categoryDraft.name}
                            onChange={(e) => setCategoryDraft((p) => ({ ...p, name: e.target.value }))}
                            fullWidth
                          />
                        </TableCell>
                        <TableCell>
                          <ColorSelect
                            size="small"
                            label=""
                            value={categoryDraft.color || "#1976d2"}
                            onChange={(next) => setCategoryDraft((p) => ({ ...p, color: next }))}
                          />
                        </TableCell>
                        <TableCell align="center">
                          <IconButton size="small" color="primary" title="Save" onClick={() => void saveCategory()}>
                            <SaveIcon fontSize="small" />
                          </IconButton>
                          <IconButton size="small" title="Cancel" onClick={cancelCategoryInline}>
                            <CloseIcon fontSize="small" />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    )}
                    {filteredCategories.filter((c) => !(categoryInlineOpen && editingCategory?.id === c.id)).map((c) => (
                      <TableRow key={c.id} hover>
                        <TableCell>
                          <Typography fontWeight={700} fontSize="0.875rem">{c.name || "—"}</Typography>
                        </TableCell>
                        <TableCell>
                          {c.color ? (
                            <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
                              <Box sx={{ width: 16, height: 16, borderRadius: "50%", bgcolor: c.color, border: 1, borderColor: "divider" }} />
                              <Typography variant="body2" color="text.secondary" fontSize="0.75rem">{c.color}</Typography>
                            </Box>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell align="center">
                          <IconButton size="small" title="Edit" onClick={() => openEditCategory(c)}>
                            <EditIcon fontSize="small" />
                          </IconButton>
                          <IconButton size="small" color="error" title="Delete" onClick={() => void deleteCategory(c)}>
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
            <Box sx={{ display: "flex", justifyContent: "center", mt: 1.25 }}>
              <Button size="small" variant="contained" startIcon={<AddIcon />} onClick={openCreateCategory} disabled={categoryInlineOpen}>
                Add Category
              </Button>
            </Box>
          </Box>
        </Box>


        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", xl: "1fr 1fr" }, gap: 2 }}>
        {/* Task Colors */}
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Box>
            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
              Row coloring (Airtable-style)
            </Typography>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "180px 1fr" }, gap: 1, alignItems: "center", mb: 2 }}>
              <FormControl size="small" disabled={!colorsEditMode}>
                <InputLabel>Color By</InputLabel>
                <Select
                  value={taskRowColoring.mode}
                  label="Color By"
                  onChange={(e) => setTaskRowColoringLocal({ mode: e.target.value as any, fieldId: taskRowColoring.fieldId })}
                >
                  <MenuItem value="none">None</MenuItem>
                  <MenuItem value="status">By status</MenuItem>
                  <MenuItem value="priority">By priority</MenuItem>
                  <MenuItem value="customField">By custom field</MenuItem>
                </Select>
              </FormControl>
              <FormControl size="small" disabled={!colorsEditMode || taskRowColoring.mode !== "customField"}>
                <InputLabel>Custom Field</InputLabel>
                <Select
                  value={taskRowColoring.fieldId || ""}
                  label="Custom Field"
                  onChange={(e) => setTaskRowColoringLocal({ mode: "customField", fieldId: String(e.target.value || "") })}
                >
                  <MenuItem value="">
                    <em>None</em>
                  </MenuItem>
                  {selectLikeFields.map((f) => (
                    <MenuItem key={f.id} value={f.id}>
                      {f.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Box>

            <Divider sx={{ my: 2 }} />

            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
              Status colors
            </Typography>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 180px 72px" }, gap: 1, alignItems: "center", mb: 2 }}>
              {(["todo", "in_progress", "blocked", "done"] as TaskStatus[]).map((s) => (
                <React.Fragment key={s}>
                  <Typography sx={{ textTransform: "capitalize" }}>{s}</Typography>
                  <ColorSelect
                    size="small"
                    label=""
                    value={taskStatusBg(s) || ""}
                    onChange={(next) => setTaskColor("status", s, next)}
                    disabled={!colorsEditMode}
                  />
                  <Button size="small" variant="outlined" disabled={!colorsEditMode} onClick={() => setTaskColor("status", s, "")}>
                    Clear
                  </Button>
                </React.Fragment>
              ))}
            </Box>

            <Divider sx={{ my: 2 }} />

            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
              Priority colors
            </Typography>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 180px 72px" }, gap: 1, alignItems: "center", mb: 2 }}>
              {(["low", "medium", "high"] as TaskPriority[]).map((p) => (
                <React.Fragment key={p}>
                  <Typography sx={{ textTransform: "capitalize" }}>{p}</Typography>
                  <ColorSelect
                    size="small"
                    label=""
                    value={taskPriorityBg(p) || ""}
                    onChange={(next) => setTaskColor("priority", p, next)}
                    disabled={!colorsEditMode}
                  />
                  <Button size="small" variant="outlined" disabled={!colorsEditMode} onClick={() => setTaskColor("priority", p, "")}>
                    Clear
                  </Button>
                </React.Fragment>
              ))}
            </Box>

            {selectLikeFields.filter((f) => (f.options || []).length > 0).length ? (
              <>
                <Divider sx={{ my: 2 }} />
                <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
                  Custom field option colors
                </Typography>
                {selectLikeFields
                  .filter((f) => (f.options || []).length > 0)
                  .map((f) => (
                    <Box key={f.id} sx={{ mb: 2 }}>
                      <Typography fontWeight={700}>{f.label}</Typography>
                      <Box sx={{ mt: 1, display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 180px 72px" }, gap: 1, alignItems: "center" }}>
                        {(f.options || []).map((opt) => (
                          <React.Fragment key={opt}>
                            <Typography>{opt}</Typography>
                            <ColorSelect
                              size="small"
                              label=""
                              value={taskCustomOptBg(f.id, opt) || ""}
                              onChange={(next) => setTaskCustomFieldOptionColor(f.id, opt, next)}
                              disabled={!colorsEditMode}
                            />
                            <Button size="small" variant="outlined" disabled={!colorsEditMode} onClick={() => setTaskCustomFieldOptionColor(f.id, opt, "")}>
                              Clear
                            </Button>
                          </React.Fragment>
                        ))}
                      </Box>
                    </Box>
                  ))}
              </>
            ) : null}
          </Box>
        </Paper>

        {/* Project Colors */}
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Box>
            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
              Row coloring (Airtable-style)
            </Typography>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "180px 1fr" }, gap: 1, alignItems: "center", mb: 2 }}>
              <FormControl size="small" disabled={!colorsEditMode}>
                <InputLabel>Color By</InputLabel>
                <Select
                  value={projectRowColoring.mode}
                  label="Color By"
                  onChange={(e) => setProjectRowColoringLocal({ mode: e.target.value as any, fieldId: projectRowColoring.fieldId })}
                >
                  <MenuItem value="none">None</MenuItem>
                  <MenuItem value="status">By status</MenuItem>
                  <MenuItem value="customField">By custom field</MenuItem>
                </Select>
              </FormControl>
              <FormControl size="small" disabled={!colorsEditMode || projectRowColoring.mode !== "customField"}>
                <InputLabel>Custom Field</InputLabel>
                <Select
                  value={projectRowColoring.fieldId || ""}
                  label="Custom Field"
                  onChange={(e) => setProjectRowColoringLocal({ mode: "customField", fieldId: String(e.target.value || "") })}
                >
                  <MenuItem value="">
                    <em>None</em>
                  </MenuItem>
                  {selectLikeFields.map((f) => (
                    <MenuItem key={f.id} value={f.id}>
                      {f.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Box>

            <Divider sx={{ my: 2 }} />

            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
              Status colors
            </Typography>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 180px 72px" }, gap: 1, alignItems: "center", mb: 2 }}>
              {(["active", "on_hold", "completed"] as string[]).map((s) => (
                <React.Fragment key={s}>
                  <Typography sx={{ textTransform: "capitalize" }}>{s}</Typography>
                  <ColorSelect
                    size="small"
                    label=""
                    value={projectStatusBg(s) || ""}
                    onChange={(next) => setProjectColor("status", s, next)}
                    disabled={!colorsEditMode}
                  />
                  <Button size="small" variant="outlined" disabled={!colorsEditMode} onClick={() => setProjectColor("status", s, "")}>
                    Clear
                  </Button>
                </React.Fragment>
              ))}
            </Box>

            <Divider sx={{ my: 2 }} />

            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
              Health colors
            </Typography>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 180px 72px" }, gap: 1, alignItems: "center", mb: 2 }}>
              {(["green", "amber", "red"] as string[]).map((h) => (
                <React.Fragment key={h}>
                  <Typography sx={{ textTransform: "capitalize" }}>{h}</Typography>
                  <ColorSelect
                    size="small"
                    label=""
                    value={projectHealthBg(h) || ""}
                    onChange={(next) => setProjectColor("health", h, next)}
                    disabled={!colorsEditMode}
                  />
                  <Button size="small" variant="outlined" disabled={!colorsEditMode} onClick={() => setProjectColor("health", h, "")}>
                    Clear
                  </Button>
                </React.Fragment>
              ))}
            </Box>

            {selectLikeFields.filter((f) => (f.options || []).length > 0).length ? (
              <>
                <Divider sx={{ my: 2 }} />
                <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
                  Custom field option colors
                </Typography>
                {selectLikeFields
                  .filter((f) => (f.options || []).length > 0)
                  .map((f) => (
                    <Box key={f.id} sx={{ mb: 2 }}>
                      <Typography fontWeight={700}>{f.label}</Typography>
                      <Box sx={{ mt: 1, display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 180px 72px" }, gap: 1, alignItems: "center" }}>
                        {(f.options || []).map((opt) => (
                          <React.Fragment key={opt}>
                            <Typography>{opt}</Typography>
                            <ColorSelect
                              size="small"
                              label=""
                              value={projectCustomOptBg(f.id, opt) || ""}
                              onChange={(next) => setProjectCustomFieldOptionColor(f.id, opt, next)}
                              disabled={!colorsEditMode}
                            />
                            <Button size="small" variant="outlined" disabled={!colorsEditMode} onClick={() => setProjectCustomFieldOptionColor(f.id, opt, "")}>
                              Clear
                            </Button>
                          </React.Fragment>
                        ))}
                      </Box>
                    </Box>
                  ))}
              </>
            ) : null}
          </Box>
        </Paper>
        </Box>
      </Box>

      <CRUDModal
              open={editOpen}
              onClose={(reason) => {
                setEditOpen(false)
                if (isCrudModalHardDismiss(reason)) {
                  setEditing(null)
                }
              }}
              workspaceFormShortcut={{
                crudEntity: "settingsModal1",
                crudMode: editMode,
                id: editing?.id,
                itemLabel: editing?.label || draft.label || undefined,
              }}
              title={editMode === "create" ? "Add Field" : "Edit Field"}
              subtitle={editing?.id ? `Field: ${editing.id}` : undefined}
              icon={<SettingsIcon />}
              mode={editMode}
              onSave={saveField}
            >
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault()
            void saveField()
          }}
        >
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
            <TextField
              label="Label"
              required
              fullWidth
              value={draft.label}
              onChange={(e) => setDraft((p) => ({ ...p, label: e.target.value }))}
            />

            <FormControl fullWidth>
              <InputLabel>Type</InputLabel>
              <Select
                value={draft.type}
                label="Type"
                onChange={(e) => setDraft((p) => ({ ...p, type: e.target.value as CustomFieldType }))}
              >
                <MenuItem value="text">Text</MenuItem>
                <MenuItem value="number">Number</MenuItem>
                <MenuItem value="date">Date</MenuItem>
                <MenuItem value="select">Select</MenuItem>
                <MenuItem value="multiselect">Multiselect</MenuItem>
                <MenuItem value="checkbox">Checkbox</MenuItem>
                <MenuItem value="email">Email</MenuItem>
                <MenuItem value="phone">Phone</MenuItem>
                <MenuItem value="url">URL</MenuItem>
              </Select>
            </FormControl>

            <TextField
              label="Order"
              type="number"
              fullWidth
              value={draft.order}
              onChange={(e) => setDraft((p) => ({ ...p, order: Number(e.target.value) }))}
            />

            <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
              <FormControlLabel
                control={<Switch checked={draft.required} onChange={(e) => setDraft((p) => ({ ...p, required: e.target.checked }))} />}
                label="Required"
              />
              <FormControlLabel
                control={<Switch checked={draft.showInTable} onChange={(e) => setDraft((p) => ({ ...p, showInTable: e.target.checked }))} />}
                label="Show In Table"
              />
            </Box>
          </Box>

          {draft.type === "select" || draft.type === "multiselect" ? (
            <TextField
              sx={{ mt: 2 }}
              label="Options (Comma Separated)"
              fullWidth
              value={draft.optionsText}
              onChange={(e) => setDraft((p) => ({ ...p, optionsText: e.target.value }))}
              placeholder="Option 1, Option 2, Option 3"
            />
          ) : null}
        </Box>
      </CRUDModal>

      <CRUDModal
        open={categoryEditOpen}
        onClose={(reason) => {
          setCategoryEditOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            setEditingCategory(null)
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "categoriesModal1",
          crudMode: categoryEditMode,
          id: editingCategory?.id,
          itemLabel: editingCategory?.name || categoryDraft.name || undefined,
        }}
        title={categoryEditMode === "create" ? "Add Category" : "Edit Category"}
        subtitle={editingCategory?.id ? `Category: ${editingCategory.id}` : undefined}
        icon={<CategoryIcon />}
        mode={categoryEditMode}
        onSave={saveCategory}
      >
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault()
            void saveCategory()
          }}
        >
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 220px 120px" }, gap: 2 }}>
            <TextField
              label="Name"
              required
              fullWidth
              value={categoryDraft.name}
              onChange={(e) => setCategoryDraft((p) => ({ ...p, name: e.target.value }))}
            />
            <ColorSelect
              label="Color"
              value={categoryDraft.color || "#1976d2"}
              onChange={(next) => setCategoryDraft((p) => ({ ...p, color: next }))}
            />
            <TextField
              label="Order"
              type="number"
              fullWidth
              value={categoryDraft.order}
              onChange={(e) => setCategoryDraft((p) => ({ ...p, order: Number(e.target.value) }))}
            />
          </Box>
        </Box>
      </CRUDModal>
    </Box>
  )
}

