"use client"

import { themeConfig } from "../../../app/backend/context/AppTheme"
import { useCallback, useEffect, useMemo, useState } from "react"
import {
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from "@mui/material"
import {
  Add as AddSubtaskIcon,
  Assignment as TaskIcon,
  Delete as DeleteIcon,
  Done as DoneIcon,
  Edit as EditIcon,
  ExpandLess as ExpandLessIcon,
  ExpandMore as ExpandMoreIcon,
  ViewColumn as KanbanIcon,
  ViewList as ListIcon,
} from "@mui/icons-material"
import { useLocation, useNavigate } from "react-router-dom"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import { adminSet, adminSubscribe } from "../../frontend/shared/adminStore"
import { collectionItemPath, setCollectionItem, subscribeUnderPrefix } from "../../frontend/shared/adminCollection"
import DataHeader from "../../../app/frontend/components/reusable/DataHeader"
import CRUDModal, { isCrudModalHardDismiss, removeWorkspaceFormDraft } from "../../../app/frontend/components/reusable/CRUDModal"
import EmptyStateCard from "../../../app/frontend/components/reusable/EmptyStateCard"
import DateSelectField from "../../../app/frontend/components/reusable/DateSelectField"
import CustomFieldsSection, { formatCustomFieldForTable } from "./components/CustomFieldsSection"
import type { CustomFieldDefinition, TaskCategory, TaskPriority, TaskStatus } from "./types"
import type { StaffProfile } from "../shared/models"
import { createActivity, createUserNotifications, indexPath, nowMs, rootUpdate } from "../shared/rtdb"
import ActivityComposer from "../shared/ActivityComposer"
import ActivityTimeline from "../shared/ActivityTimeline"
import { useAdmin } from "../../backend/context/AdminContext"
import { chipSxFromBg, normalizeHexColor } from "../shared/colorUtils"

const TASKS_PREFIX = "admin/tasks"
const CATEGORIES_PREFIX = "admin/tasks/categories"
const VIEWS_PREFIX = "admin/tasks/views"
const TASK_COLORS_PATH = "admin/ui/colors/tasks"

function parseAdminTask(id: string, raw: any): AdminTask {
  return {
    id,
    title: raw?.title || "",
    status: (raw?.status as TaskStatus) || "todo",
    priority: (raw?.priority as TaskPriority) || "medium",
    dueDate: raw?.dueDate || "",
    projectId: raw?.projectId || "",
    clientId: raw?.clientId || "",
    categoryId: raw?.categoryId || "",
    description: raw?.description || "",
    tags: Array.isArray(raw?.tags) ? raw.tags : [],
    assignee: raw?.assignee || "",
    assigneeUserIds: Array.isArray(raw?.assigneeUserIds) ? raw.assigneeUserIds : [],
    parentTaskId: raw?.parentTaskId || "",
    dependencyTaskIds: Array.isArray(raw?.dependencyTaskIds) ? raw.dependencyTaskIds : [],
    estimatedHours: typeof raw?.estimatedHours === "number" ? raw.estimatedHours : undefined,
    timeLoggedHours: typeof raw?.timeLoggedHours === "number" ? raw.timeLoggedHours : undefined,
    watcherUserIds: Array.isArray(raw?.watcherUserIds) ? raw.watcherUserIds : [],
    sprintName: raw?.sprintName || "",
    workingNotes: raw?.workingNotes || "",
    completionNotes: raw?.completionNotes || "",
    custom: raw?.custom && typeof raw.custom === "object" ? raw.custom : {},
    createdAt: raw?.createdAt || Date.now(),
    updatedAt: raw?.updatedAt || Date.now(),
  }
}

function parseTaskCategory(id: string, raw: any): TaskCategory {
  return {
    id,
    name: raw?.name || "",
    color: raw?.color ? String(raw.color) : "",
    order: typeof raw?.order === "number" ? raw.order : 0,
    createdAt: raw?.createdAt || Date.now(),
    updatedAt: raw?.updatedAt || Date.now(),
  }
}

function parseTaskView(id: string, raw: any): TaskView {
  return {
    id,
    name: raw?.name || "Untitled view",
    config: raw?.config || {},
    createdAt: raw?.createdAt || Date.now(),
    updatedAt: raw?.updatedAt || Date.now(),
  }
}

const parseDateString = (value: string): Date | null => {
  const raw = String(value || "").trim()
  if (!raw) return null
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return null
  return d
}

const formatDateForStorage = (date: Date | null): string => {
  if (!date) return ""
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, "0")
  const dd = String(date.getDate()).padStart(2, "0")
  return `${yyyy}-${mm}-${dd}`
}

export type TaskView = {
  id: string
  name: string
  config: {
    taskSearch?: string
    statusFilter?: TaskStatus[]
    priorityFilter?: TaskPriority[]
    projectFilter?: string[]
    sprintFilter?: string[]
    sortValue?: "updatedAt" | "dueDate" | "title"
    sortDirection?: "asc" | "desc"
  }
  createdAt: number
  updatedAt: number
}

export type AdminTask = {
  id: string
  title: string
  status: TaskStatus
  priority: TaskPriority
  dueDate?: string
  projectId?: string
  clientId?: string
  categoryId?: string
  description?: string
  tags?: string[]
  assignee?: string // legacy/display
  assigneeUserIds?: string[]
  parentTaskId?: string
  dependencyTaskIds?: string[]
  estimatedHours?: number
  timeLoggedHours?: number
  watcherUserIds?: string[]
  sprintName?: string
  workingNotes?: string
  completionNotes?: string
  custom?: Record<string, any>
  createdAt: number
  updatedAt: number
}

type AdminProjectLite = { id: string; name: string }
type ClientLite = { id: string; name: string }

interface TasksProps {
  fields: CustomFieldDefinition[]
  projects: AdminProjectLite[]
  clients: ClientLite[]
  staff: Array<Pick<StaffProfile, "uid" | "email" | "displayName">>
}

export default function Tasks({ fields, projects, clients, staff }: TasksProps) {
  const { state } = useAdmin()
  const currentUid = state.user?.uid || ""
  const staffIdSet = useMemo(() => new Set((staff || []).map((member) => String(member.uid || "")).filter(Boolean)), [staff])
  const location = useLocation()
  const navigate = useNavigate()

  const [tasks, setTasks] = useState<AdminTask[]>([])

  const [categories, setCategories] = useState<TaskCategory[]>([])

  // View mode
  const [viewMode, setViewMode] = useState<"list" | "kanban">("list")
  const [groupBy, setGroupBy] = useState<"status" | "priority" | "project" | "sprint" | "parent">("status")
  const [parentFilter, setParentFilter] = useState<"all" | "top-level" | "subtasks">("all")
  const [collapsedParents, setCollapsedParents] = useState<Set<string>>(new Set())

  // Header controls
  const [taskSearch, setTaskSearch] = useState("")
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [statusFilter, setStatusFilter] = useState<TaskStatus[]>([])
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority[]>([])
  const [projectFilter, setProjectFilter] = useState<string[]>([])
  const [sprintFilter, setSprintFilter] = useState<string[]>([])
  const [clientFilter, setClientFilter] = useState<string>("all") // all | clientId
  const [assigneeFilter, setAssigneeFilter] = useState<string>("all") // all | mine | unassigned | uid
  const [sortValue, setSortValue] = useState<"updatedAt" | "dueDate" | "title">("updatedAt")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc")

  // Views (keep existing functionality)
  const [views, setViews] = useState<TaskView[]>([])
  const [activeViewId, setActiveViewId] = useState<string>("")

  // Table
  const [page, setPage] = useState(0)
  const [rowsPerPage, setRowsPerPage] = useState(25)

  // CRUD
  const [crudOpen, setCrudOpen] = useState(false)
  const [crudMode, setCrudMode] = useState<"create" | "edit" | "view">("create")
  const [selected, setSelected] = useState<AdminTask | null>(null)
  const [formTab, setFormTab] = useState<"details" | "progress" | "finalise">("details")
  const [draft, setDraft] = useState<{
    title: string
    status: TaskStatus
    priority: TaskPriority
    dueDate: string
    projectId: string
    clientId: string
    categoryId: string
    description: string
    tags: string[]
    assigneeUserId: string
    parentTaskId: string
    dependencyTaskIds: string[]
    estimatedHours: string
    timeLoggedHours: string
    workingNotes: string
    completionNotes: string
  }>({
    title: "",
    status: "todo",
    priority: "medium",
    dueDate: "",
    projectId: "",
    clientId: "",
    categoryId: "",
    description: "",
    tags: [],
    assigneeUserId: "",
    parentTaskId: "",
    dependencyTaskIds: [],
    estimatedHours: "",
    timeLoggedHours: "",
    workingNotes: "",
    completionNotes: "",
  })
  const [customDraft, setCustomDraft] = useState<Record<string, any>>({})
  const validDraftAssigneeUserId = draft.assigneeUserId && staffIdSet.has(draft.assigneeUserId) ? draft.assigneeUserId : ""

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [toDelete, setToDelete] = useState<AdminTask | null>(null)

  const [taskColors, setTaskColors] = useState<{
    status: Partial<Record<TaskStatus, string>>
    priority: Partial<Record<TaskPriority, string>>
  }>({ status: {}, priority: {} })
  const [taskCustomFieldColors, setTaskCustomFieldColors] = useState<Record<string, Record<string, string>>>({})
  const [rowColoring, setRowColoring] = useState<{ mode: "none" | "status" | "priority" | "customField"; fieldId?: string }>({
    mode: "status",
    fieldId: "",
  })

  useEffect(() => {
    return subscribeUnderPrefix(TASKS_PREFIX, (items) => {
      const rows = items.map(({ id, value }) => parseAdminTask(id, value))
      rows.sort((a, b) => b.updatedAt - a.updatedAt)
      setTasks(rows)
    })
  }, [])

  useEffect(() => {
    return subscribeUnderPrefix(CATEGORIES_PREFIX, (items) => {
      const rows = items.map(({ id, value }) => parseTaskCategory(id, value))
      rows.sort((a, b) => {
        const ao = typeof a.order === "number" ? a.order : 9999
        const bo = typeof b.order === "number" ? b.order : 9999
        if (ao !== bo) return ao - bo
        return String(a.name || "").localeCompare(String(b.name || ""))
      })
      setCategories(rows)
    })
  }, [])

  const categoryById = useMemo(() => {
    const map = new Map<string, TaskCategory>()
    categories.forEach((c) => map.set(c.id, c))
    return map
  }, [categories])

  useEffect(() => {
    return adminSubscribe(TASK_COLORS_PATH, (val) => {
      const colors = val && typeof val === "object" ? val : {}
      setTaskColors({
        status: (colors?.status || {}) as any,
        priority: (colors?.priority || {}) as any,
      })
      setTaskCustomFieldColors(((colors?.customFields || {}) as any) || {})
      const rc = (colors?.rowColoring || {}) as any
      setRowColoring({
        mode: (rc?.mode as any) || "status",
        fieldId: String(rc?.fieldId || ""),
      })
    })
  }, [])

  useEffect(() => {
    return subscribeUnderPrefix(VIEWS_PREFIX, (items) => {
      const rows = items.map(({ id, value }) => parseTaskView(id, value))
      rows.sort((a, b) => String(a.name).localeCompare(String(b.name)))
      setViews(rows)
    })
  }, [])

  const projectNameById = useMemo(() => {
    const map = new Map<string, string>()
    projects.forEach((p) => map.set(p.id, p.name))
    return map
  }, [projects])

  const taskTitleById = useMemo(() => {
    const map = new Map<string, string>()
    tasks.forEach((task) => map.set(task.id, task.title || task.id))
    return map
  }, [tasks])

  const childTasksByParentId = useMemo(() => {
    const map = new Map<string, AdminTask[]>()
    tasks.forEach((task) => {
      const parentId = String(task.parentTaskId || "").trim()
      if (!parentId) return
      const current = map.get(parentId) || []
      current.push(task)
      map.set(parentId, current)
    })
    return map
  }, [tasks])

  const taskById = useMemo(() => {
    const map = new Map<string, AdminTask>()
    tasks.forEach((task) => map.set(task.id, task))
    return map
  }, [tasks])

  const customTableFields = useMemo(() => (fields || []).filter((f) => f.showInTable), [fields])
  const sprintOptions = useMemo(
    () =>
      Array.from(new Set(tasks.map((task) => String(task.sprintName || "").trim()).filter(Boolean)))
        .sort((a, b) => a.localeCompare(b)),
    [tasks],
  )

  const columns = useMemo(() => {
    const base = [
      { key: "title", label: "Title" },
      { key: "project", label: "Project" },
      { key: "status", label: "Status" },
      { key: "priority", label: "Priority" },
      { key: "dueDate", label: "Due" },
      { key: "assignee", label: "Assignee" },
      { key: "updatedAt", label: "Updated" },
      { key: "actions", label: "Actions" },
    ]
    const customs = customTableFields.map((f) => ({ key: `custom:${f.id}`, label: f.label }))
    // insert customs after Priority
    const idx = base.findIndex((x) => x.key === "priority")
    return [...base.slice(0, idx + 1), ...customs, ...base.slice(idx + 1)]
  }, [customTableFields])

  const [columnVisibility, setColumnVisibility] = useState<Record<string, boolean>>({})
  useEffect(() => {
    setColumnVisibility((prev) => {
      const next = { ...prev }
      for (const c of columns) {
        if (next[c.key] === undefined) next[c.key] = true
      }
      return next
    })
  }, [columns])

  const filtered = useMemo(() => {
    const q = taskSearch.trim().toLowerCase()
    const base = tasks.filter((t) => {
      if (statusFilter.length > 0 && !statusFilter.includes(t.status)) return false
      if (priorityFilter.length > 0 && !priorityFilter.includes(t.priority)) return false
      if (projectFilter.length > 0 && !projectFilter.includes(t.projectId || "")) return false
      if (sprintFilter.length > 0 && !sprintFilter.includes(String(t.sprintName || ""))) return false
      if (clientFilter !== "all" && String(t.clientId || "") !== clientFilter) return false
      if (assigneeFilter === "mine") {
        if (!currentUid) return false
        if (!(t.assigneeUserIds || []).includes(currentUid)) return false
      }
      if (assigneeFilter === "unassigned") {
        if ((t.assigneeUserIds || []).length > 0) return false
      }
      if (assigneeFilter !== "all" && assigneeFilter !== "mine" && assigneeFilter !== "unassigned") {
        if (!(t.assigneeUserIds || []).includes(assigneeFilter)) return false
      }
      if (parentFilter === "top-level" && t.parentTaskId) return false
      if (parentFilter === "subtasks" && !t.parentTaskId) return false

      if (!q) return true
      const projectName = projectNameById.get(t.projectId || "") || ""
      const tagsText = (t.tags || []).join(" ").toLowerCase()
      const assigneeText = String(t.assignee || "").toLowerCase()
      const customText = Object.values(t.custom || {})
        .map((v) => (typeof v === "string" || typeof v === "number" ? String(v) : ""))
        .join(" ")
        .toLowerCase()
      return (
        t.title.toLowerCase().includes(q) ||
        (t.description || "").toLowerCase().includes(q) ||
        t.status.toLowerCase().includes(q) ||
        t.priority.toLowerCase().includes(q) ||
        projectName.toLowerCase().includes(q) ||
        tagsText.includes(q) ||
        assigneeText.includes(q) ||
        customText.includes(q)
      )
    })

    const dir = sortDirection === "asc" ? 1 : -1
    return [...base].sort((a, b) => {
      if (sortValue === "title") return a.title.localeCompare(b.title) * dir
      if (sortValue === "dueDate") return String(a.dueDate || "").localeCompare(String(b.dueDate || "")) * dir
      return (Number(a.updatedAt || 0) - Number(b.updatedAt || 0)) * dir
    })
  }, [
    tasks,
    taskSearch,
    projectNameById,
    statusFilter,
    priorityFilter,
    projectFilter,
    sprintFilter,
    sortValue,
    sortDirection,
    clientFilter,
    assigneeFilter,
    currentUid,
    parentFilter,
  ])

  const paginated = useMemo(() => {
    if (groupBy === "parent" && parentFilter === "all") {
      // When grouped by parent, show parent tasks with their sub-tasks nested
      const result: (AdminTask | { isSubtaskRow: boolean; parentId: string; task: AdminTask })[] = []
      const seenSubtasks = new Set<string>()
      
      for (const task of filtered) {
        if (!task.parentTaskId) {
          // This is a parent task
          result.push(task)
          const subtasks = childTasksByParentId.get(task.id) || []
          if (!collapsedParents.has(task.id)) {
            for (const subtask of subtasks) {
              if (!seenSubtasks.has(subtask.id)) {
                seenSubtasks.add(subtask.id)
                result.push({ isSubtaskRow: true, parentId: task.id, task: subtask })
              }
            }
          }
        }
      }
      
      // Also show subtasks whose parents are not in the filtered list
      for (const task of filtered) {
        if (task.parentTaskId && !seenSubtasks.has(task.id)) {
          const parent = taskById.get(task.parentTaskId)
          if (!parent || !filtered.includes(parent)) {
            result.push(task)
          }
        }
      }
      
      const start = page * rowsPerPage
      return result.slice(start, start + rowsPerPage)
    }
    
    const start = page * rowsPerPage
    return filtered.slice(start, start + rowsPerPage)
  }, [filtered, page, rowsPerPage, groupBy, parentFilter, childTasksByParentId, collapsedParents, taskById])

  const applyView = (v: TaskView | null) => {
    if (!v) return
    const cfg = v.config || {}
    setTaskSearch(String(cfg.taskSearch || ""))
    setStatusFilter(Array.isArray(cfg.statusFilter) ? (cfg.statusFilter as TaskStatus[]) : [])
    setPriorityFilter(Array.isArray(cfg.priorityFilter) ? (cfg.priorityFilter as TaskPriority[]) : [])
    setProjectFilter(Array.isArray(cfg.projectFilter) ? (cfg.projectFilter as string[]) : [])
    setSprintFilter(Array.isArray(cfg.sprintFilter) ? (cfg.sprintFilter as string[]) : [])
    // Keep new filters independent from saved views for now (safe default)
    setSortValue((cfg.sortValue as any) || "updatedAt")
    setSortDirection((cfg.sortDirection as any) || "desc")
  }

  const openCreate = useCallback(
    (overrides?: { parentTaskId?: string; projectId?: string; clientId?: string }) => {
      const parentTask = overrides?.parentTaskId ? taskById.get(overrides.parentTaskId) : null
      setSelected(null)
      setDraft({
        title: "",
        status: "todo",
        priority: "medium",
        dueDate: "",
        projectId: String(overrides?.projectId || parentTask?.projectId || ""),
        clientId: String(overrides?.clientId || parentTask?.clientId || ""),
        categoryId: "",
        description: "",
        tags: [],
        assigneeUserId: currentUid,
        parentTaskId: String(overrides?.parentTaskId || ""),
        dependencyTaskIds: [],
        estimatedHours: "",
        timeLoggedHours: "",
        workingNotes: "",
        completionNotes: "",
      })
      setCustomDraft({})
      setCrudMode("create")
      setFormTab("details")
      setCrudOpen(true)
    },
    [currentUid, taskById],
  )

  const openView = useCallback((t: AdminTask) => {
    setSelected(t)
    setDraft({
      title: t.title || "",
      status: t.status || "todo",
      priority: t.priority || "medium",
      dueDate: t.dueDate || "",
      projectId: t.projectId || "",
      clientId: t.clientId || "",
      categoryId: t.categoryId || "",
      description: t.description || "",
      tags: Array.isArray(t.tags) ? t.tags.filter(Boolean) : [],
      assigneeUserId: (t.assigneeUserIds || [])[0] || "",
      parentTaskId: t.parentTaskId || "",
      dependencyTaskIds: Array.isArray(t.dependencyTaskIds) ? t.dependencyTaskIds : [],
      estimatedHours: t.estimatedHours === undefined ? "" : String(t.estimatedHours),
      timeLoggedHours: t.timeLoggedHours === undefined ? "" : String(t.timeLoggedHours),
      workingNotes: t.workingNotes || "",
      completionNotes: t.completionNotes || "",
    })
    setCustomDraft(t.custom && typeof t.custom === "object" ? t.custom : {})
    setCrudMode("view")
    setFormTab("details")
    setCrudOpen(true)
  }, [])

  const openEdit = useCallback((t: AdminTask) => {
    setSelected(t)
    setDraft({
      title: t.title || "",
      status: t.status || "todo",
      priority: t.priority || "medium",
      dueDate: t.dueDate || "",
      projectId: t.projectId || "",
      clientId: t.clientId || "",
      categoryId: t.categoryId || "",
      description: t.description || "",
      tags: Array.isArray(t.tags) ? t.tags.filter(Boolean) : [],
      assigneeUserId: (t.assigneeUserIds || [])[0] || "",
      parentTaskId: t.parentTaskId || "",
      dependencyTaskIds: Array.isArray(t.dependencyTaskIds) ? t.dependencyTaskIds : [],
      estimatedHours: t.estimatedHours === undefined ? "" : String(t.estimatedHours),
      timeLoggedHours: t.timeLoggedHours === undefined ? "" : String(t.timeLoggedHours),
      workingNotes: t.workingNotes || "",
      completionNotes: t.completionNotes || "",
    })
    setCustomDraft(t.custom && typeof t.custom === "object" ? t.custom : {})
    setCrudMode("edit")
    setFormTab("details")
    setCrudOpen(true)
  }, [])

  const closeCrud = useCallback(() => {
    setCrudOpen(false)
    setSelected(null)
    setCrudMode("create")
  }, [])

  const save = useCallback(async () => {
    if (!draft.title.trim()) return
    const modeSnapshot = crudMode
    const selectedSnapshot = selected
    const now = nowMs()
    const tags = Array.from(new Set((draft.tags || []).map((t) => String(t || "").trim()).filter(Boolean)))

    const assigneeUserId = staffIdSet.has(String(draft.assigneeUserId || "")) ? String(draft.assigneeUserId || "") : ""
    const assigneeUserIds = assigneeUserId ? [assigneeUserId] : []
    const assigneeLabel =
      assigneeUserId ? (staff.find((s) => s.uid === assigneeUserId)?.displayName || staff.find((s) => s.uid === assigneeUserId)?.email || "") : ""
    const parentTaskId = String(draft.parentTaskId || "").trim()
    const dependencyTaskIds = Array.from(new Set((draft.dependencyTaskIds || []).map((id) => String(id || "").trim()).filter(Boolean)))
      .filter((id) => id !== (selected?.id || ""))
      .filter((id) => id !== parentTaskId)
    const estimatedHours = Number(draft.estimatedHours || 0)
    const timeLoggedHours = Number(draft.timeLoggedHours || 0)

    const payload = {
      title: draft.title.trim(),
      status: draft.status,
      priority: draft.priority,
      dueDate: draft.dueDate || "",
      projectId: draft.projectId || "",
      clientId: draft.clientId || "",
      categoryId: draft.categoryId || "",
      description: draft.description,
      tags,
      assignee: assigneeLabel,
      assigneeUserIds,
      parentTaskId,
      dependencyTaskIds,
      estimatedHours: Number.isFinite(estimatedHours) && estimatedHours > 0 ? estimatedHours : null,
      timeLoggedHours: Number.isFinite(timeLoggedHours) && timeLoggedHours > 0 ? timeLoggedHours : null,
      workingNotes: String(draft.workingNotes || ""),
      completionNotes: String(draft.completionNotes || ""),
      custom: customDraft || {},
      updatedAt: now,
    }

    if (selected?.id && crudMode === "edit") {
      const updated = { ...(selected as any), ...payload }
      const updates: Record<string, any> = {
        [collectionItemPath(TASKS_PREFIX, selected.id)]: updated,
      }

      const oldClientId = String(selected.clientId || "")
      const newClientId = String(draft.clientId || "")
      if (oldClientId && oldClientId !== newClientId) updates[indexPath("tasksByClient", oldClientId, selected.id)] = null
      if (newClientId) updates[indexPath("tasksByClient", newClientId, selected.id)] = true

      const oldProjectId = String(selected.projectId || "")
      const newProjectId = String(draft.projectId || "")
      if (oldProjectId && oldProjectId !== newProjectId) updates[indexPath("tasksByProject", oldProjectId, selected.id)] = null
      if (newProjectId) updates[indexPath("tasksByProject", newProjectId, selected.id)] = true

      const oldAssignees = Array.isArray((selected as any).assigneeUserIds) ? ((selected as any).assigneeUserIds as string[]) : []
      const newAssignees = Array.isArray(assigneeUserIds) ? assigneeUserIds : []
      for (const uid of oldAssignees) {
        if (!newAssignees.includes(uid)) updates[indexPath("tasksByAssignee", uid, selected.id)] = null
      }
      for (const uid of newAssignees) {
        updates[indexPath("tasksByAssignee", uid, selected.id)] = true
      }

      await rootUpdate(updates)

      await createActivity({
        type: "task_updated",
        title: "Task updated",
        body: payload.title,
        taskId: selected.id,
        projectId: newProjectId || undefined,
        clientId: newClientId || undefined,
        createdAt: now,
        updatedAt: now,
      } as any)
      await createUserNotifications({
        userIds: newAssignees.filter((uid) => uid && uid !== currentUid),
        type: "task_updated",
        title: payload.title,
        body: "A task you are following was updated.",
        links: {
          taskId: selected.id,
          projectId: newProjectId || undefined,
          clientId: newClientId || undefined,
        },
      })
      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "tasksModal1",
        crudMode: modeSnapshot,
        id: selectedSnapshot?.id,
        itemLabel: selectedSnapshot?.title || payload.title,
      })
      closeCrud()
      return
    }

    const id =
      typeof crypto !== "undefined" && typeof (crypto as any).randomUUID === "function"
        ? (crypto as any).randomUUID()
        : `${Date.now()}_${Math.random().toString(36).slice(2)}`
    if (!id) return
    const updates: Record<string, any> = {
      [collectionItemPath(TASKS_PREFIX, id)]: { ...payload, createdAt: now },
    }
    if (draft.clientId) updates[indexPath("tasksByClient", draft.clientId, id)] = true
    if (draft.projectId) updates[indexPath("tasksByProject", draft.projectId, id)] = true
    for (const uid of assigneeUserIds) {
      updates[indexPath("tasksByAssignee", uid, id)] = true
    }
    await rootUpdate(updates)

    await createActivity({
      type: "task_created",
      title: "Task created",
      body: payload.title,
      taskId: id,
      projectId: payload.projectId || undefined,
      clientId: payload.clientId || undefined,
      createdAt: now,
      updatedAt: now,
    } as any)
    await createUserNotifications({
      userIds: assigneeUserIds.filter((uid) => uid && uid !== currentUid),
      type: "task_created",
      title: payload.title,
      body: "You were added to a new task.",
      links: {
        taskId: id,
        projectId: payload.projectId || undefined,
        clientId: payload.clientId || undefined,
      },
    })
    removeWorkspaceFormDraft(location.pathname, {
      crudEntity: "tasksModal1",
      crudMode: modeSnapshot,
      id,
      itemLabel: payload.title,
    })
    closeCrud()
  }, [closeCrud, crudMode, currentUid, customDraft, draft, location.pathname, selected, staff, staffIdSet])

  const askDelete = useCallback((t: AdminTask) => {
    setToDelete(t)
    setDeleteConfirmOpen(true)
  }, [])

  const confirmDelete = useCallback(async () => {
    if (!toDelete?.id) return
    const updates: Record<string, any> = {
      [collectionItemPath(TASKS_PREFIX, toDelete.id)]: null,
    }
    const clientId = String(toDelete.clientId || "")
    const projectId = String(toDelete.projectId || "")
    if (clientId) updates[indexPath("tasksByClient", clientId, toDelete.id)] = null
    if (projectId) updates[indexPath("tasksByProject", projectId, toDelete.id)] = null
    for (const uid of Array.isArray(toDelete.assigneeUserIds) ? toDelete.assigneeUserIds : []) {
      if (uid) updates[indexPath("tasksByAssignee", uid, toDelete.id)] = null
    }
    await rootUpdate(updates)
    setDeleteConfirmOpen(false)
    setToDelete(null)
  }, [toDelete])

  const quickSetStatus = async (task: AdminTask, nextStatus: TaskStatus) => {
    if (!task?.id) return
    await setCollectionItem(TASKS_PREFIX, task.id, { ...(task as any), status: nextStatus, updatedAt: Date.now() })
  }

  const statusChipColor = (s: TaskStatus) => {
    if (s === "done") return "success"
    if (s === "blocked") return "warning"
    if (s === "in_progress") return "info"
    return "default"
  }

  const statusBg = (s: TaskStatus) => normalizeHexColor((taskColors.status as any)?.[s] || "")
  const priorityBg = (p: TaskPriority) => normalizeHexColor((taskColors.priority as any)?.[p] || "")
  const customOptBg = (fieldId: string, opt: string) => normalizeHexColor(taskCustomFieldColors?.[fieldId]?.[opt] || "")

  const rowAccentBg = (t: AdminTask): string => {
    if (rowColoring.mode === "none") return ""
    if (rowColoring.mode === "status") return statusBg(t.status)
    if (rowColoring.mode === "priority") return priorityBg(t.priority)
    if (rowColoring.mode === "customField") {
      const fid = String(rowColoring.fieldId || "").trim()
      if (!fid) return ""
      const def = (fields || []).find((f) => f.id === fid) || null
      if (!def || (def.type !== "select" && def.type !== "multiselect")) return ""
      const raw = (t.custom || {})[fid]
      const opt =
        def.type === "select"
          ? String(raw || "").trim()
          : Array.isArray(raw) && raw.length
            ? String(raw[0] || "").trim()
            : ""
      return opt ? customOptBg(fid, opt) : ""
    }
    return ""
  }

  const unresolvedDependencyCount = (task: AdminTask) =>
    (task.dependencyTaskIds || []).filter((id) => {
      const dep = taskById.get(id)
      return dep && dep.status !== "done"
    }).length

  return (
    <Box sx={{ p: 0 }}>
      <DataHeader
        showDateControls={false}
        showDateTypeSelector={false}
        searchTerm={taskSearch}
        onSearchChange={(t) => {
          setTaskSearch(t)
          setPage(0)
        }}
        searchPlaceholder="Search title, description, status, priority, project, tags…"
        filtersExpanded={filtersExpanded}
        onFiltersToggle={() => setFiltersExpanded((p) => !p)}
        filters={[
          {
            label: "Status",
            options: [
              { id: "todo", name: "todo" },
              { id: "in_progress", name: "in_progress" },
              { id: "blocked", name: "blocked" },
              { id: "done", name: "done" },
            ],
            selectedValues: statusFilter,
            onSelectionChange: (values) => {
              setStatusFilter(values as TaskStatus[])
              setPage(0)
            },
          },
          {
            label: "Priority",
            options: [
              { id: "low", name: "low" },
              { id: "medium", name: "medium" },
              { id: "high", name: "high" },
            ],
            selectedValues: priorityFilter,
            onSelectionChange: (values) => {
              setPriorityFilter(values as TaskPriority[])
              setPage(0)
            },
          },
          {
            label: "Project",
            options: projects.map((p) => ({ id: p.id, name: p.name })),
            selectedValues: projectFilter,
            onSelectionChange: (values) => {
              setProjectFilter(values)
              setPage(0)
            },
          },
          {
            label: "Sprint",
            options: sprintOptions.map((name) => ({ id: name, name })),
            selectedValues: sprintFilter,
            onSelectionChange: (values) => {
              setSprintFilter(values)
              setPage(0)
            },
          },
          {
            label: "Client",
            options: clients.map((c) => ({ id: c.id, name: c.name })),
            selectedValues: clientFilter !== "all" ? [clientFilter] : [],
            onSelectionChange: (values) => {
              const v = Array.isArray(values) && values.length ? String(values[0]) : ""
              setClientFilter(v || "all")
              setPage(0)
            },
          },
          {
            label: "Assignee",
            options: [
              { id: "mine", name: "Me" },
              { id: "unassigned", name: "Unassigned" },
              ...staff.map((s) => ({ id: s.uid, name: s.displayName || s.email || s.uid })),
            ],
            selectedValues: assigneeFilter !== "all" ? [assigneeFilter] : [],
            onSelectionChange: (values) => {
              const v = Array.isArray(values) && values.length ? String(values[0]) : ""
              setAssigneeFilter(v || "all")
              setPage(0)
            },
          },
          {
            label: "Parent",
            options: [
              { id: "all", name: "All Tasks" },
              { id: "top-level", name: "Top Level Only" },
              { id: "subtasks", name: "Subtasks Only" },
            ],
            selectedValues: [parentFilter],
            onSelectionChange: (values) => {
              const v = Array.isArray(values) && values.length ? String(values[0]) : "all"
              setParentFilter(v as any)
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
          { value: "dueDate", label: "Due Date" },
          { value: "title", label: "Title" },
        ]}
        sortValue={sortValue}
        sortDirection={sortDirection}
        onSortChange={(value, direction) => {
          setSortValue(value as any)
          setSortDirection(direction)
          setPage(0)
        }}
        columns={columns}
        columnVisibility={columnVisibility}
        onColumnVisibilityChange={setColumnVisibility}
        onCreateNew={openCreate}
        createButtonLabel="Add Task"
        additionalControls={
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, ml: 1, flexWrap: "wrap" }}>
            <Button
              size="small"
              variant={groupBy === "status" && parentFilter === "all" ? "contained" : "outlined"}
              onClick={() => {
                setGroupBy("status")
                setParentFilter("all")
                setPage(0)
              }}
              sx={{
                color: themeConfig.brandColors.offWhite,
                borderColor: themeConfig.brandColors.offWhite,
                bgcolor: groupBy === "status" && parentFilter === "all" ? "rgba(255,255,255,0.18)" : "transparent",
                "&:hover": { borderColor: themeConfig.brandColors.offWhite, bgcolor: "rgba(255,255,255,0.14)" },
              }}
            >
              All Tasks
            </Button>
            <Button
              size="small"
              variant={groupBy === "parent" ? "contained" : "outlined"}
              onClick={() => {
                setGroupBy("parent")
                setParentFilter("all")
                setPage(0)
              }}
              sx={{
                color: themeConfig.brandColors.offWhite,
                borderColor: themeConfig.brandColors.offWhite,
                bgcolor: groupBy === "parent" ? "rgba(255,255,255,0.18)" : "transparent",
                "&:hover": { borderColor: themeConfig.brandColors.offWhite, bgcolor: "rgba(255,255,255,0.14)" },
              }}
            >
              Parent Group
            </Button>
            <Select
              size="small"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as any)}
              sx={{
                minWidth: 120,
                color: themeConfig.brandColors.offWhite,
                "& .MuiSvgIcon-root": { color: themeConfig.brandColors.offWhite },
                "& .MuiOutlinedInput-notchedOutline": { borderColor: themeConfig.brandColors.offWhite },
                "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: themeConfig.brandColors.offWhite },
              }}
            >
              <MenuItem value="status">By Status</MenuItem>
              <MenuItem value="priority">By Priority</MenuItem>
              <MenuItem value="project">By Project</MenuItem>
              <MenuItem value="sprint">By Sprint</MenuItem>
              <MenuItem value="parent">Parent Group</MenuItem>
            </Select>
            <IconButton
              size="small"
              title="List view"
              onClick={() => setViewMode("list")}
              sx={{ color: themeConfig.brandColors.offWhite, opacity: viewMode === "list" ? 1 : 0.5 }}
            >
              <ListIcon fontSize="small" />
            </IconButton>
            <IconButton
              size="small"
              title="Kanban view"
              onClick={() => setViewMode("kanban")}
              sx={{ color: themeConfig.brandColors.offWhite, opacity: viewMode === "kanban" ? 1 : 0.5 }}
            >
              <KanbanIcon fontSize="small" />
            </IconButton>
          </Box>
        }
      />

      {viewMode === "kanban" ? (
        <Box sx={{ display: "flex", gap: 2, overflowX: "auto", pb: 2, px: 1, minHeight: 400 }}>
          {(() => {
            const groups: { key: string; label: string; items: typeof filtered }[] = []
            if (groupBy === "status") {
              for (const s of ["todo", "in_progress", "blocked", "done"] as TaskStatus[]) {
                groups.push({ key: s, label: s.replace("_", " "), items: filtered.filter((t) => t.status === s) })
              }
            } else if (groupBy === "priority") {
              for (const p of ["high", "medium", "low"] as TaskPriority[]) {
                groups.push({ key: p, label: p, items: filtered.filter((t) => t.priority === p) })
              }
            } else if (groupBy === "project") {
              const seen = new Set<string>()
              for (const t of filtered) {
                const pid = t.projectId || "__none__"
                if (!seen.has(pid)) {
                  seen.add(pid)
                  groups.push({
                    key: pid,
                    label: pid === "__none__" ? "No Project" : (projectNameById.get(pid) || pid),
                    items: filtered.filter((x) => (x.projectId || "__none__") === pid),
                  })
                }
              }
              if (groups.length === 0) groups.push({ key: "__none__", label: "No Project", items: [] })
            } else if (groupBy === "sprint") {
              const seen = new Set<string>()
              for (const t of filtered) {
                const sprint = String(t.sprintName || "").trim() || "__none__"
                if (!seen.has(sprint)) {
                  seen.add(sprint)
                  groups.push({
                    key: sprint,
                    label: sprint === "__none__" ? "Backlog" : sprint,
                    items: filtered.filter((x) => (String(x.sprintName || "").trim() || "__none__") === sprint),
                  })
                }
              }
              if (groups.length === 0) groups.push({ key: "__none__", label: "Backlog", items: [] })
            } else if (groupBy === "parent") {
              const seen = new Set<string>()
              for (const t of filtered) {
                const parentId = t.parentTaskId || "__none__"
                if (!seen.has(parentId)) {
                  seen.add(parentId)
                  groups.push({
                    key: parentId,
                    label: parentId === "__none__" ? "No Parent" : (taskTitleById.get(parentId) || parentId),
                    items: filtered.filter((x) => (x.parentTaskId || "__none__") === parentId),
                  })
                }
              }
              if (groups.length === 0) groups.push({ key: "__none__", label: "No Parent", items: [] })
            }
            return groups.map((g) => (
              <Paper key={g.key} sx={{ minWidth: 300, maxWidth: 360, p: 1.5, flexShrink: 0 }}>
                <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1 }}>
                  <Typography fontWeight={900} sx={{ textTransform: "capitalize" }}>{g.label}</Typography>
                  <Chip size="small" label={g.items.length} />
                </Box>
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                  {g.items.map((t) => {
                    const accent = rowAccentBg(t)
                    return (
                      <Paper
                        key={t.id}
                        variant="outlined"
                        sx={{
                          p: 1.5,
                          cursor: "pointer",
                          borderLeft: accent ? `4px solid ${accent}` : undefined,
                          "&:hover": { bgcolor: "action.hover" },
                        }}
                        onClick={() => openView(t)}
                      >
                        <Typography fontWeight={700} variant="body2">{t.title}</Typography>
                        <Box sx={{ display: "flex", gap: 0.5, mt: 0.5, flexWrap: "wrap" }}>
                          <Chip
                            size="small"
                            label={t.priority}
                            sx={{ textTransform: "capitalize", ...(chipSxFromBg(priorityBg(t.priority)) as any) }}
                          />
                          {t.dueDate ? <Chip size="small" label={t.dueDate} variant="outlined" /> : null}
                          {t.assignee ? <Chip size="small" label={t.assignee} variant="outlined" /> : null}
                          {t.parentTaskId ? <Chip size="small" label={`Subtask of ${taskTitleById.get(t.parentTaskId) || t.parentTaskId}`} variant="outlined" /> : null}
                          {childTasksByParentId.get(t.id)?.length ? <Chip size="small" label={`${childTasksByParentId.get(t.id)?.length} subtasks`} variant="outlined" /> : null}
                          {unresolvedDependencyCount(t) ? <Chip size="small" color="warning" label={`${unresolvedDependencyCount(t)} blockers`} /> : null}
                          {t.estimatedHours ? <Chip size="small" variant="outlined" label={`${t.timeLoggedHours || 0}/${t.estimatedHours}h`} /> : null}
                        </Box>
                        {t.projectId && groupBy !== "project" ? (
                          <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: "block" }}>
                            {projectNameById.get(t.projectId) || t.projectId}
                          </Typography>
                        ) : null}
                      </Paper>
                    )
                  })}
                  {g.items.length === 0 ? (
                    <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: "center" }}>
                      No tasks
                    </Typography>
                  ) : null}
                </Box>
              </Paper>
            ))
          })()}
        </Box>
      ) : (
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
                {columns
                  .filter((c) => columnVisibility[c.key] !== false)
                  .map((c) => (
                    <TableCell key={c.key}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                        {c.label}
                      </Typography>
                    </TableCell>
                  ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {paginated.map((item) => {
                const isSubtaskRow = typeof item === "object" && "isSubtaskRow" in item
                const task = isSubtaskRow ? (item as { isSubtaskRow: boolean; parentId: string; task: AdminTask }).task : item as AdminTask
                const accent = rowAccentBg(task)
                const hasSubtasks = childTasksByParentId.get(task.id)?.length || 0
                const isCollapsed = collapsedParents.has(task.id)

                return (
                <TableRow
                  key={isSubtaskRow ? `sub-${task.id}` : task.id}
                  hover
                  sx={{
                    cursor: "pointer",
                    borderLeft: accent ? `4px solid ${accent}` : undefined,
                    bgcolor: isSubtaskRow ? "action.hover" : undefined,
                  }}
                  onClick={() => openView(task)}
                >
                  {columnVisibility["title"] !== false ? (
                    <TableCell>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        {groupBy === "parent" && parentFilter === "all" && !isSubtaskRow && hasSubtasks > 0 ? (
                          <IconButton
                            size="small"
                            onClick={(e) => {
                              e.stopPropagation()
                              setCollapsedParents((prev) => {
                                const next = new Set(prev)
                                if (next.has(task.id)) {
                                  next.delete(task.id)
                                } else {
                                  next.add(task.id)
                                }
                                return next
                              })
                            }}
                          >
                            {isCollapsed ? <ExpandMoreIcon fontSize="small" /> : <ExpandLessIcon fontSize="small" />}
                          </IconButton>
                        ) : isSubtaskRow ? (
                          <Box sx={{ width: 32 }} />
                        ) : null}
                        <Typography fontWeight={800}>{task.title || "—"}</Typography>
                      </Box>
                      {task.description ? (
                        <Typography variant="caption" color="text.secondary">
                          {task.description}
                        </Typography>
                      ) : null}
                      {task.parentTaskId || childTasksByParentId.get(task.id)?.length || unresolvedDependencyCount(task) ? (
                        <Box sx={{ display: "flex", gap: 0.5, mt: 0.75, flexWrap: "wrap" }}>
                          {task.parentTaskId && !isSubtaskRow ? <Chip size="small" variant="outlined" label={`Parent: ${taskTitleById.get(task.parentTaskId) || task.parentTaskId}`} /> : null}
                          {childTasksByParentId.get(task.id)?.length && !isSubtaskRow ? (
                            <Chip size="small" variant="outlined" label={`${childTasksByParentId.get(task.id)?.length} subtasks`} />
                          ) : null}
                          {unresolvedDependencyCount(task) ? <Chip size="small" color="warning" label={`${unresolvedDependencyCount(task)} blockers`} /> : null}
                          {task.estimatedHours ? <Chip size="small" variant="outlined" label={`${task.timeLoggedHours || 0}/${task.estimatedHours}h`} /> : null}
                        </Box>
                      ) : null}
                    </TableCell>
                  ) : null}
                  {columnVisibility["project"] !== false ? (
                    <TableCell>{projectNameById.get(task.projectId || "") || "—"}</TableCell>
                  ) : null}
                  {columnVisibility["status"] !== false ? (
                    <TableCell>
                      <Chip
                        size="small"
                        label={task.status}
                        color={statusBg(task.status) ? "default" : (statusChipColor(task.status) as any)}
                        sx={{ textTransform: "capitalize", ...(chipSxFromBg(statusBg(task.status)) as any) }}
                      />
                    </TableCell>
                  ) : null}
                  {columnVisibility["priority"] !== false ? (
                    <TableCell>
                      <Chip
                        size="small"
                        label={task.priority}
                        color="default"
                        sx={{ textTransform: "capitalize", ...(chipSxFromBg(priorityBg(task.priority)) as any) }}
                      />
                    </TableCell>
                  ) : null}

                  {customTableFields.map((f) => {
                    if (columnVisibility[`custom:${f.id}`] === false) return null
                    const v = (task.custom || {})[f.id]
                    if (f.type === "select") {
                      const s = String(v || "").trim()
                      const c = s ? customOptBg(f.id, s) : ""
                      return (
                        <TableCell key={f.id}>
                          {s ? <Chip size="small" label={s} sx={{ ...(chipSxFromBg(c) as any) }} /> : "—"}
                        </TableCell>
                      )
                    }
                    if (f.type === "multiselect") {
                      const arr = Array.isArray(v) ? v : []
                      return (
                        <TableCell key={f.id}>
                          {arr.length ? (
                            <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap" }}>
                              {arr.map((x: any) => {
                                const s = String(x || "").trim()
                                if (!s) return null
                                const c = customOptBg(f.id, s)
                                return <Chip key={s} size="small" label={s} sx={{ ...(chipSxFromBg(c) as any) }} />
                              })}
                            </Box>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                      )
                    }
                    return (
                      <TableCell key={f.id}>
                        {formatCustomFieldForTable(f.type, v) || "—"}
                      </TableCell>
                    )
                  })}

                  {columnVisibility["dueDate"] !== false ? <TableCell>{task.dueDate || "—"}</TableCell> : null}
                  {columnVisibility["assignee"] !== false ? <TableCell>{task.assignee || "—"}</TableCell> : null}
                  {columnVisibility["updatedAt"] !== false ? <TableCell>{new Date(task.updatedAt).toLocaleString()}</TableCell> : null}
                  {columnVisibility["actions"] !== false ? (
                    <TableCell align="center" onClick={(e) => e.stopPropagation()}>
                      <Box sx={{ display: "inline-flex", gap: 0.5 }}>
                        <IconButton size="small" title="Mark done" onClick={() => void quickSetStatus(task, "done")}>
                          <DoneIcon fontSize="small" />
                        </IconButton>
                        <IconButton size="small" title="Edit" onClick={() => openEdit(task)}>
                          <EditIcon fontSize="small" />
                        </IconButton>
                        <IconButton size="small" color="error" title="Delete" onClick={() => askDelete(task)}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Box>
                    </TableCell>
                  ) : null}
                </TableRow>
                )
              })}

              {paginated.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={columns.filter((c) => columnVisibility[c.key] !== false).length} align="center" sx={{ py: 4 }}>
                    <EmptyStateCard
                      icon={TaskIcon}
                      title="No tasks found"
                      description="Create your first task, or adjust your search/filters."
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
      )}

                        <CRUDModal
              open={crudOpen}
              onClose={(reason) => {
                setCrudOpen(false)
                if (isCrudModalHardDismiss(reason)) {
                  closeCrud()
                }
              }}
              workspaceFormShortcut={{
                crudEntity: "tasksModal1",
                crudMode: crudMode,
                id: selected?.id,
                itemLabel: selected?.title || draft.title || undefined,
              }}
              title={crudMode === "create" ? "Create task" : crudMode === "edit" ? "Edit task" : "View task"}
              subtitle={selected?.id ? `Task: ${selected.id}` : undefined}
              icon={<TaskIcon />}
              mode={crudMode}
              onEdit={crudMode === "view" && selected ? () => setCrudMode("edit") : undefined}
              onSave={crudMode === "view" ? undefined : save}
            >
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          {draft.parentTaskId ? (
            <Chip
              sx={{ mb: 2 }}
              size="small"
              variant="outlined"
              label={`Subtask of: ${taskTitleById.get(draft.parentTaskId) || draft.parentTaskId}`}
            />
          ) : null}

          <Tabs
            value={formTab}
            onChange={(_e, v) => setFormTab(v as "details" | "progress" | "finalise")}
            sx={{ borderBottom: 1, borderColor: "divider", mb: 2, "& .MuiTab-root": { textTransform: "none", fontWeight: 600 } }}
          >
            <Tab value="details" label="Details" />
            <Tab value="progress" label="Progress" />
            <Tab value="finalise" label="Finalise" />
          </Tabs>

          {/* ── Details Tab ── */}
          {formTab === "details" ? (
            <Stack spacing={2}>
              <TextField
                label="Title"
                required
                fullWidth
                value={draft.title}
                disabled={crudMode === "view"}
                onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
              />

              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr 1fr" }, gap: 2 }}>
                <FormControl fullWidth disabled={crudMode === "view"}>
                  <InputLabel>Status</InputLabel>
                  <Select
                    value={draft.status}
                    label="Status"
                    onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value as TaskStatus }))}
                  >
                    <MenuItem value="todo">Todo</MenuItem>
                    <MenuItem value="in_progress">In Progress</MenuItem>
                    <MenuItem value="blocked">Blocked</MenuItem>
                    <MenuItem value="done">Done</MenuItem>
                  </Select>
                </FormControl>
                <FormControl fullWidth disabled={crudMode === "view"}>
                  <InputLabel>Priority</InputLabel>
                  <Select
                    value={draft.priority}
                    label="Priority"
                    onChange={(e) => setDraft((d) => ({ ...d, priority: e.target.value as TaskPriority }))}
                  >
                    <MenuItem value="low">Low</MenuItem>
                    <MenuItem value="medium">Medium</MenuItem>
                    <MenuItem value="high">High</MenuItem>
                  </Select>
                </FormControl>
                <LocalizationProvider dateAdapter={AdapterDateFns}>
                  <DateSelectField
                    label="Due Date"
                    value={parseDateString(draft.dueDate)}
                    disabled={crudMode === "view"}
                    onChange={(date) => setDraft((d) => ({ ...d, dueDate: formatDateForStorage(date) }))}
                  />
                </LocalizationProvider>
              </Box>

              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
                <FormControl fullWidth disabled={crudMode === "view"}>
                  <InputLabel>Category</InputLabel>
                  <Select
                    value={draft.categoryId}
                    label="Category"
                    onChange={(e) => setDraft((d) => ({ ...d, categoryId: String(e.target.value || "") }))}
                  >
                    <MenuItem value="">
                      <em>None</em>
                    </MenuItem>
                    {categories.map((cat) => (
                      <MenuItem key={cat.id} value={cat.id}>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                          {cat.color ? (
                            <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: cat.color, flexShrink: 0 }} />
                          ) : null}
                          {cat.name}
                        </Box>
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <FormControl fullWidth disabled={crudMode === "view"}>
                  <InputLabel>Assignee</InputLabel>
                  <Select
                    value={validDraftAssigneeUserId}
                    label="Assignee"
                    onChange={(e) => setDraft((d) => ({ ...d, assigneeUserId: String(e.target.value || "") }))}
                  >
                    <MenuItem value="">
                      <em>None</em>
                    </MenuItem>
                    {staff.map((s) => (
                      <MenuItem key={s.uid} value={s.uid}>
                        {s.displayName || s.email || s.uid}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Box>

              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
                <FormControl fullWidth disabled={crudMode === "view"}>
                  <InputLabel>Project</InputLabel>
                  <Select
                    value={draft.projectId && projects.some((p) => p.id === draft.projectId) ? draft.projectId : ""}
                    label="Project"
                    onChange={(e) => setDraft((d) => ({ ...d, projectId: String(e.target.value || "") }))}
                  >
                    <MenuItem value="">
                      <em>None</em>
                    </MenuItem>
                    {projects.map((p) => (
                      <MenuItem key={p.id} value={p.id}>
                        {p.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <FormControl fullWidth disabled={crudMode === "view"}>
                  <InputLabel>Client</InputLabel>
                  <Select
                    value={draft.clientId && clients.some((c) => c.id === draft.clientId) ? draft.clientId : ""}
                    label="Client"
                    onChange={(e) => setDraft((d) => ({ ...d, clientId: String(e.target.value || "") }))}
                  >
                    <MenuItem value="">
                      <em>None</em>
                    </MenuItem>
                    {clients.map((c) => (
                      <MenuItem key={c.id} value={c.id}>
                        {c.name || c.id}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Box>

              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
                <FormControl fullWidth disabled={crudMode === "view" || Boolean(draft.parentTaskId && crudMode === "create")}>
                  <InputLabel>Parent Task</InputLabel>
                  <Select
                    value={draft.parentTaskId}
                    label="Parent Task"
                    onChange={(e) => setDraft((d) => ({ ...d, parentTaskId: String(e.target.value || "") }))}
                  >
                    <MenuItem value="">
                      <em>None</em>
                    </MenuItem>
                    {tasks
                      .filter((task) => task.id !== selected?.id && !task.parentTaskId)
                      .map((task) => (
                        <MenuItem key={task.id} value={task.id}>
                          {task.title || task.id}
                        </MenuItem>
                      ))}
                  </Select>
                </FormControl>
                <FormControl fullWidth disabled={crudMode === "view"}>
                  <InputLabel>Blocked By</InputLabel>
                  <Select
                    multiple
                    value={draft.dependencyTaskIds}
                    label="Blocked By"
                    onChange={(e) => {
                      const next = Array.isArray(e.target.value) ? e.target.value : String(e.target.value || "").split(",")
                      setDraft((d) => ({ ...d, dependencyTaskIds: next.map((id) => String(id || "")) }))
                    }}
                    renderValue={(selectedIds) => {
                      const ids = Array.isArray(selectedIds) ? selectedIds : []
                      return ids.map((id) => taskTitleById.get(String(id)) || String(id)).join(", ")
                    }}
                  >
                    {tasks
                      .filter((task) => task.id !== selected?.id && task.id !== draft.parentTaskId)
                      .map((task) => (
                        <MenuItem key={task.id} value={task.id}>
                          {task.title || task.id}
                        </MenuItem>
                      ))}
                  </Select>
                </FormControl>
              </Box>

              <Autocomplete
                multiple
                freeSolo
                options={[]}
                value={draft.tags}
                disabled={crudMode === "view"}
                onChange={(_e, value) => {
                  const next = value.map((v) => String(v || "").trim()).filter(Boolean)
                  setDraft((d) => ({ ...d, tags: Array.from(new Set(next)) }))
                }}
                renderTags={(value, getTagProps) =>
                  value.map((option, index) => {
                    const { key, ...tagProps } = getTagProps({ index })
                    return <Chip key={key} label={option} size="small" {...tagProps} />
                  })
                }
                renderInput={(params) => (
                  <TextField {...params} label="Tags" placeholder={crudMode === "view" ? "" : "Press Enter to add"} />
                )}
              />

              <TextField
                label="Description"
                fullWidth
                multiline
                minRows={3}
                value={draft.description}
                disabled={crudMode === "view"}
                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
              />

              <CustomFieldsSection
                fields={fields}
                value={customDraft}
                disabled={crudMode === "view"}
                onChange={setCustomDraft}
                optionColorsByFieldId={taskCustomFieldColors}
              />
            </Stack>
          ) : null}

          {/* ── Progress Tab ── */}
          {formTab === "progress" ? (
            <Stack spacing={2}>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
                <TextField
                  label="Estimated Hours"
                  fullWidth
                  type="number"
                  value={draft.estimatedHours}
                  disabled={crudMode === "view"}
                  onChange={(e) => setDraft((d) => ({ ...d, estimatedHours: e.target.value }))}
                  inputProps={{ min: 0, step: 0.5 }}
                />
                <TextField
                  label="Time Logged (Hours)"
                  fullWidth
                  type="number"
                  value={draft.timeLoggedHours}
                  disabled={crudMode === "view"}
                  onChange={(e) => setDraft((d) => ({ ...d, timeLoggedHours: e.target.value }))}
                  inputProps={{ min: 0, step: 0.25 }}
                />
              </Box>

              <TextField
                label="Working Notes"
                fullWidth
                multiline
                minRows={6}
                value={draft.workingNotes}
                disabled={crudMode === "view"}
                onChange={(e) => setDraft((d) => ({ ...d, workingNotes: e.target.value }))}
                placeholder="Progress updates, blockers, decisions…"
              />

              {selected?.id && !selected.parentTaskId ? (
                <Box>
                  <Divider sx={{ mb: 1.5 }} />
                  <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, mb: 1.5 }}>
                    <Typography variant="subtitle2" fontWeight={800}>
                      Subtasks
                      {(childTasksByParentId.get(selected.id) || []).length
                        ? ` (${(childTasksByParentId.get(selected.id) || []).length})`
                        : ""}
                    </Typography>
                    {crudMode !== "view" ? (
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<AddSubtaskIcon />}
                        onClick={() => {
                          setCrudOpen(false)
                          openCreate({
                            parentTaskId: selected.id,
                            projectId: draft.projectId,
                            clientId: draft.clientId,
                          })
                        }}
                      >
                        Add Subtask
                      </Button>
                    ) : null}
                  </Box>
                  {(childTasksByParentId.get(selected.id) || []).length ? (
                    <Stack spacing={1}>
                      {(childTasksByParentId.get(selected.id) || []).map((task) => (
                        <Box
                          key={task.id}
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 1,
                            p: 1,
                            borderRadius: 1,
                            border: 1,
                            borderColor: "divider",
                            cursor: "pointer",
                            "&:hover": { bgcolor: "action.hover" },
                          }}
                          onClick={() => openView(task)}
                        >
                          <Typography variant="body2" fontWeight={700}>
                            {task.title || task.id}
                          </Typography>
                          <Chip size="small" label={task.status} sx={{ textTransform: "capitalize" }} />
                        </Box>
                      ))}
                    </Stack>
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      No subtasks yet. Use &quot;Add Subtask&quot; to create one under this task.
                    </Typography>
                  )}
                </Box>
              ) : null}

              {selected?.id ? (
                <Box sx={{ display: "grid", gap: 2 }}>
                  <Divider />
                  <ActivityComposer entityType="task" entityId={selected.id} defaultTitle={selected.title || "Task update"} />
                  <ActivityTimeline entityType="task" entityId={selected.id} title="Task activity" />
                </Box>
              ) : null}
            </Stack>
          ) : null}

          {/* ── Finalise Tab ── */}
          {formTab === "finalise" ? (
            <Stack spacing={2}>
              <FormControl fullWidth disabled={crudMode === "view"}>
                <InputLabel>Status</InputLabel>
                <Select
                  value={draft.status}
                  label="Status"
                  onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value as TaskStatus }))}
                >
                  <MenuItem value="todo">Todo</MenuItem>
                  <MenuItem value="in_progress">In Progress</MenuItem>
                  <MenuItem value="blocked">Blocked</MenuItem>
                  <MenuItem value="done">Done</MenuItem>
                </Select>
              </FormControl>

              <TextField
                label="Completion Notes"
                fullWidth
                multiline
                minRows={8}
                value={draft.completionNotes}
                disabled={crudMode === "view"}
                onChange={(e) => setDraft((d) => ({ ...d, completionNotes: e.target.value }))}
                placeholder="Summary when done, handover notes, outcomes…"
              />

              {crudMode !== "view" && draft.status !== "done" ? (
                <Button
                  variant="contained"
                  startIcon={<DoneIcon />}
                  color="success"
                  onClick={() => setDraft((d) => ({ ...d, status: "done" }))}
                  sx={{ alignSelf: "flex-start" }}
                >
                  Mark as Done
                </Button>
              ) : null}
            </Stack>
          ) : null}
        </Box>
      </CRUDModal>

      <Dialog open={deleteConfirmOpen} onClose={() => setDeleteConfirmOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Confirm Delete</DialogTitle>
        <DialogContent>
          <Typography>
            Delete task <strong>{toDelete?.title || "—"}</strong>? This cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteConfirmOpen(false)}>Close</Button>
          <Button variant="contained" color="error" onClick={confirmDelete} disabled={!toDelete?.id}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>

      {/* Settings moved to the Settings tab */}
    </Box>
  )
}

