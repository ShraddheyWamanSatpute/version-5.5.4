import { themeConfig } from "../../../theme/AppTheme";
import { alpha } from "@mui/material/styles";
import React, { useCallback, useMemo, useRef, useState, type RefObject } from "react"
import { useHR } from "../../../backend/context/HRContext"
import CRUDModal, {
  isCrudModalHardDismiss,
  removeWorkspaceFormDraft,
  type CRUDModalFormRef,
} from "../reusable/CRUDModal"
import PerformanceCRUDForm, { type PerformanceCRUDFormHandle } from "./forms/PerformanceCRUDForm"
import QualificationPerformanceCRUDForm, {
  type QualificationPerformanceCRUDFormHandle,
} from "./forms/QualificationPerformanceCRUDForm"
import DataHeader from "../reusable/DataHeader"
import { useLocation } from "react-router-dom"
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  IconButton,
  Paper,
  Rating,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
  Avatar,
  Snackbar,
  Alert
} from "@mui/material"
import { Edit as EditIcon, Delete as DeleteIcon, School as SchoolIcon } from "@mui/icons-material"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import type { PerformanceReviewForm, PerformanceReviewEntry } from "../../../backend/interfaces/HRs"
import { usePermission } from "../../hooks/usePermission"
import EmptyStateCard from "../reusable/EmptyStateCard"
import { Assessment as AssessmentIcon } from "@mui/icons-material"
import { exportReportContainerToCsv } from "../../utils/reportExport"

function mapUiStatusToEntryStatus(status?: string): PerformanceReviewEntry["status"] {
  switch (status) {
    case "Completed":
      return "completed"
    case "In Progress":
    case "Overdue":
      return "in_progress"
    case "Draft":
    case "Scheduled":
    default:
      return "draft"
  }
}

const RATING_CATEGORY_KEYS = [
  "workQuality",
  "productivity",
  "communication",
  "teamwork",
  "punctuality",
  "initiative",
  "problemSolving",
  "adaptability",
] as const

const DEFAULT_RATING_CATEGORY_OPTIONS = [
  { id: "workQuality", label: "Work Quality" },
  { id: "productivity", label: "Productivity" },
  { id: "communication", label: "Communication" },
  { id: "teamwork", label: "Teamwork" },
  { id: "punctuality", label: "Punctuality" },
  { id: "initiative", label: "Initiative" },
  { id: "problemSolving", label: "Problem Solving" },
  { id: "adaptability", label: "Adaptability" },
] as const

/** Map stored performance review row → PerformanceCRUDForm model */
function entryToRatingForm(entry: any): any {
  const ratingOptions =
    Array.isArray(entry.ratingCategoryOptions) && entry.ratingCategoryOptions.length > 0
      ? entry.ratingCategoryOptions
      : DEFAULT_RATING_CATEGORY_OPTIONS

  const categories: Record<string, number> = {}
  for (const opt of ratingOptions) {
    const id = String(opt?.id ?? "").trim()
    if (id) categories[id] = 3
  }

  if (entry.ratingCategories && typeof entry.ratingCategories === "object") {
    for (const id of Object.keys(categories)) {
      const v = Number(entry.ratingCategories[id])
      if (!Number.isNaN(v)) categories[id] = v
    }
  } else if (Array.isArray(entry.answers)) {
    for (const a of entry.answers) {
      const id = String(a?.questionId || "")
      if (id && id in categories) categories[id] = Number(a.value) || 3
    }
  }
  const goalsRaw = Array.isArray(entry.performanceGoals) ? entry.performanceGoals : []
  const goals = goalsRaw.map((g: any, i: number) => ({
    id: String(g.id || `goal-${i}-${entry.id || "new"}`),
    title: g.title || "",
    description: g.description || "",
    targetDate: g.targetDate ? new Date(g.targetDate) : new Date(),
    status: (g.status || "not_started") as "not_started" | "in_progress" | "completed",
    priority: (g.priority || "medium") as "low" | "medium" | "high",
  }))
  const statusUi =
    entry.status === "completed"
      ? "completed"
      : entry.status === "in_progress"
        ? "acknowledged"
        : "draft"
  return {
    id: entry.id,
    employeeId: entry.employeeId || "",
    reviewerId: entry.reviewerId || "",
    reviewPeriodStart: new Date(entry.ratingPeriodStart || entry.reviewDate || Date.now()),
    reviewPeriodEnd: new Date(entry.ratingPeriodEnd || entry.reviewDate || Date.now()),
    reviewDate: new Date(entry.reviewDate || Date.now()),
    nextReviewDate: entry.nextReviewDate ? new Date(entry.nextReviewDate) : undefined,
    overallRating: typeof entry.overallRating === "number" ? entry.overallRating : 3,
    ratingOptions,
    categories,
    strengths: multilineFieldToStringArray(entry.strengths),
    areasForImprovement: multilineFieldToStringArray(entry.areasForImprovement),
    actionPlan: String(entry.actionPlan ?? ""),
    employeeComments: String(entry.employeeComments ?? ""),
    reviewerComments: String(entry.reviewerComments ?? ""),
    goals,
    status: statusUi,
  }
}

/** Load stored string or string[] into editable list rows (newline-separated legacy strings split into rows). */
function multilineFieldToStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    const rows = value.map((x) => String(x).trim()).filter(Boolean)
    return rows.length > 0 ? rows : [""]
  }
  const s = String(value ?? "").trim()
  if (!s) return [""]
  const lines = s
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  return lines.length > 0 ? lines : [""]
}

/** Persist list rows as newline-separated string for API / legacy fields. */
function listFieldToStoredString(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((x) => String(x).trim()).filter(Boolean).join("\n")
  }
  return String(value ?? "").trim()
}

function toTimestamp(value: unknown, fallback: number): number {
  if (value instanceof Date) return value.getTime()
  if (typeof value === "number" && !Number.isNaN(value)) return value
  const n = Number(value)
  return !Number.isNaN(n) ? n : fallback
}

function ratingFormToEntryPayload(
  data: any,
  opts: {
    now: number
    createdAt?: number
    employeeName: string
    reviewerName: string
  },
): Omit<PerformanceReviewEntry, "id"> & Record<string, unknown> {
  const optionIds: string[] =
    Array.isArray(data.ratingOptions) && data.ratingOptions.length > 0
      ? data.ratingOptions.map((o: any) => String(o?.id ?? "").trim()).filter(Boolean)
      : Array.from(RATING_CATEGORY_KEYS)

  const answers = optionIds.map((k) => ({
    questionId: k,
    value: Number(data.categories?.[k] ?? 3),
  }))
  let status: PerformanceReviewEntry["status"] = "draft"
  if (data.status === "completed") status = "completed"
  else if (data.status === "acknowledged") status = "in_progress"
  const goalsStored = (data.goals || []).map((g: any) => ({
    ...g,
    targetDate: g.targetDate instanceof Date ? g.targetDate.getTime() : Number(g.targetDate) || opts.now,
  }))
  const reviewDate = toTimestamp(data.reviewDate, opts.now)
  const nextReview = data.nextReviewDate != null ? toTimestamp(data.nextReviewDate, opts.now) : undefined
  const strengthsText = listFieldToStoredString(data.strengths)
  const areasText = listFieldToStoredString(data.areasForImprovement)
  return {
    employeeId: data.employeeId,
    reviewerId: data.reviewerId || "",
    reviewDate,
    dueDate: nextReview,
    status,
    answers,
    comments: [strengthsText, areasText, data.actionPlan].filter(Boolean).join("\n\n---\n\n") || "",
    createdAt: opts.createdAt ?? opts.now,
    templateName: "Rating",
    employeeName: opts.employeeName,
    reviewerName: opts.reviewerName,
    overallRating: data.overallRating,
    ratingPeriodStart: toTimestamp(data.reviewPeriodStart, reviewDate),
    ratingPeriodEnd: toTimestamp(data.reviewPeriodEnd, reviewDate),
    nextReviewDate: nextReview,
    ratingCategoryOptions: Array.isArray(data.ratingOptions) ? data.ratingOptions : undefined,
    ratingCategories: data.categories,
    strengths: strengthsText,
    areasForImprovement: areasText,
    actionPlan: data.actionPlan,
    employeeComments: data.employeeComments,
    reviewerComments: data.reviewerComments,
    performanceGoals: goalsStored,
  }
}

function entryStatusToQualificationUiStatus(status: string | undefined): string {
  const s = String(status ?? "").toLowerCase()
  if (s === "completed") return "Completed"
  if (s === "in_progress") return "In Progress"
  if (s === "overdue") return "Overdue"
  if (s === "scheduled") return "Scheduled"
  return "Draft"
}

/** Map stored performance review row → QualificationPerformanceCRUDForm model */
function entryToQualificationForm(entry: any): Partial<PerformanceReviewForm> {
  const reviewDateRaw = entry.reviewDate
  const dueDateRaw = entry.dueDate
  const toIso = (value: unknown) => {
    if (value == null || value === "") return ""
    if (typeof value === "number" && !Number.isNaN(value)) return new Date(value).toISOString()
    const d = new Date(value as string | number)
    return Number.isNaN(d.getTime()) ? String(value) : d.toISOString()
  }
  const goalsRaw = Array.isArray(entry.goals)
    ? entry.goals
    : Array.isArray(entry.performanceGoals)
      ? entry.performanceGoals
      : []
  return {
    id: entry.id,
    employeeId: entry.employeeId || "",
    employeeName: entry.employeeName || "",
    reviewerId: entry.reviewerId || "",
    reviewerName: entry.reviewerName || "",
    reviewType: entry.reviewType || "Annual",
    reviewDate: toIso(reviewDateRaw),
    dueDate: toIso(dueDateRaw),
    status: entryStatusToQualificationUiStatus(entry.status),
    qualificationAssessment: entry.qualificationAssessment,
    lengthOfServiceBonus: entry.lengthOfServiceBonus,
    strengths: multilineFieldToStringArray(entry.strengths),
    areasForImprovement: multilineFieldToStringArray(entry.areasForImprovement),
    goals: goalsRaw.length
      ? goalsRaw
      : [{ description: "", status: "not_started" as const }],
    comments: String(entry.comments ?? ""),
    overallRating: typeof entry.overallRating === "number" ? entry.overallRating : 0,
    createdAt: entry.createdAt,
  }
}

/** Qualification UI stores extended fields; backend accepts merged objects on performanceReviews. */
function qualificationFormToEntryPayload(
  data: Partial<PerformanceReviewForm> & { id?: string; createdAt?: number },
): Omit<PerformanceReviewEntry, "id"> & Record<string, unknown> {
  const now = Date.now()
  const reviewDateNum = data.reviewDate ? new Date(data.reviewDate).getTime() : now
  const dueNum = data.dueDate ? new Date(data.dueDate).getTime() : undefined
  return {
    employeeId: data.employeeId || "",
    reviewerId: data.reviewerId || "",
    reviewDate: reviewDateNum,
    dueDate: dueNum,
    status: mapUiStatusToEntryStatus(data.status),
    answers: [],
    comments: data.comments || "",
    createdAt: data.createdAt ?? now,
    templateName: "Qualification",
    employeeName: data.employeeName,
    reviewerName: data.reviewerName,
    reviewType: data.reviewType,
    qualificationAssessment: data.qualificationAssessment,
    lengthOfServiceBonus: data.lengthOfServiceBonus,
    strengths: data.strengths,
    areasForImprovement: data.areasForImprovement,
    goals: data.goals,
    overallRating: data.overallRating ?? 0,
  }
}

function displayReviewStatus(status: string | undefined): string {
  const s = String(status ?? "").toLowerCase()
  if (s === "draft") return "Draft"
  if (s === "in_progress") return "In Progress"
  if (s === "completed") return "Completed"
  return String(status ?? "Draft")
}

function formatReviewTs(value: unknown): string {
  if (value == null || value === "") return "—"
  const n = typeof value === "number" ? value : Number(value)
  if (!Number.isNaN(n) && n > 0) {
    try {
      return new Date(n).toLocaleDateString()
    } catch {
      return String(value)
    }
  }
  return String(value)
}

const PerformanceReviewManagement: React.FC = () => {
  const location = useLocation()
  const { state, refreshPerformanceReviews, addPerformanceReview, updatePerformanceReview, deletePerformanceReview } = useHR()
  const { canEdit, canDelete } = usePermission()
  const canMutate = canEdit("hr", "performance")
  const canRemove = canDelete("hr", "performance")

  // Main tab state
  const [mainTab, setMainTab] = useState(0)

  // New CRUD Modal state
  const [performanceCRUDModalOpen, setPerformanceCRUDModalOpen] = useState(false)
  const [selectedPerformanceForCRUD, setSelectedPerformanceForCRUD] = useState<any>(null)
  const [crudMode, setCrudMode] = useState<'create' | 'edit' | 'view'>('create')
  const performanceCRUDFormRef = useRef<PerformanceCRUDFormHandle | null>(null)

  const [qualificationCRUDModalOpen, setQualificationCRUDModalOpen] = useState(false)
  const [selectedQualificationForCRUD, setSelectedQualificationForCRUD] = useState<
    Partial<PerformanceReviewForm> | null
  >(null)
  const [qualificationCrudMode, setQualificationCrudMode] = useState<"create" | "edit" | "view">(
    "create",
  )
  const qualificationCRUDFormRef = useRef<QualificationPerformanceCRUDFormHandle | null>(null)

  // Common state
  const [loading, setLoading] = useState(false)
  const [searchTerm, setSearchTerm] = useState("")
  const [statusFilter, setStatusFilter] = useState<string[]>([])
  const [typeFilter, setTypeFilter] = useState<string[]>([])
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [sortBy, setSortBy] = useState<string>('reviewDate')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  const [snackbar, setSnackbar] = useState({
    open: false,
    message: "",
    severity: "success" as "success" | "error" | "warning" | "info"
  })
  const reportRef = React.useRef<HTMLDivElement | null>(null)

  // Use performance reviews from HR context state
  const reviews = state.performanceReviews || []

  const getEmployeeName = useCallback((employeeId: string) => {
    const employee = state.employees?.find((emp) => emp.id === employeeId)
    return employee ? `${employee.firstName} ${employee.lastName}` : "Unknown Employee"
  }, [state.employees])

  // Data is loaded centrally by HRContext on HR entry.
  // Avoid fetching-on-navigation here; use explicit refresh actions instead.

  // New CRUD Modal handlers
  const handleOpenPerformanceCRUD = (performance: any = null, mode: 'create' | 'edit' | 'view' = 'create') => {
    if ((mode === "create" || mode === "edit") && !canMutate) return
    setSelectedPerformanceForCRUD(performance)
    setCrudMode(mode)
    setPerformanceCRUDModalOpen(true)
  }

  const handleClosePerformanceCRUD = () => {
    setPerformanceCRUDModalOpen(false)
    setSelectedPerformanceForCRUD(null)
    setCrudMode('create')
  }

  const handleSavePerformanceCRUD = async (performanceData: any) => {
    if (!canMutate) return
    const saveAsDraft = Boolean(performanceData._saveAsDraft)
    const { _saveAsDraft: _sd, ...rest } = performanceData
    void _sd
    if (!saveAsDraft && (!rest.employeeId || !rest.reviewerId)) {
      setSnackbar({
        open: true,
        message: "Please select employee and reviewer",
        severity: "error",
      })
      return
    }
    if (saveAsDraft && !rest.employeeId) {
      setSnackbar({
        open: true,
        message: "Select an employee to save a draft",
        severity: "error",
      })
      return
    }
    const now = Date.now()
    const payloadData = saveAsDraft ? { ...rest, status: "draft" } : rest
    const createdAtForPayload =
      crudMode === "edit" && selectedPerformanceForCRUD?.createdAt != null
        ? Number(selectedPerformanceForCRUD.createdAt)
        : undefined
    const entryPayload = ratingFormToEntryPayload(payloadData, {
      now,
      createdAt: createdAtForPayload,
      employeeName: getEmployeeName(payloadData.employeeId),
      reviewerName: payloadData.reviewerId ? getEmployeeName(payloadData.reviewerId) : "TBD",
    })
    try {
      setLoading(true)
      if (crudMode === "create") {
        await addPerformanceReview(entryPayload as Omit<PerformanceReviewEntry, "id">)
        setSnackbar({
          open: true,
          message: saveAsDraft ? "Rating review saved as draft" : "Performance review created successfully",
          severity: "success",
        })
        try {
          removeWorkspaceFormDraft(location.pathname, {
            crudEntity: "performanceReviewManagementModal1",
            crudMode: "create",
          })
        } catch {
          // ignore
        }
        handleClosePerformanceCRUD()
      } else if (crudMode === "edit" && selectedPerformanceForCRUD?.id) {
        await updatePerformanceReview(
          selectedPerformanceForCRUD.id,
          entryPayload as Partial<PerformanceReviewEntry>,
        )
        setSnackbar({
          open: true,
          message: saveAsDraft ? "Draft updated" : "Performance review updated successfully",
          severity: "success",
        })
        try {
          removeWorkspaceFormDraft(location.pathname, {
            crudEntity: "performanceReviewManagementModal1",
            crudMode: "edit",
            id: selectedPerformanceForCRUD.id,
            itemLabel: selectedPerformanceForCRUD?.employeeName,
          })
        } catch {
          // ignore
        }
        handleClosePerformanceCRUD()
      }
      await refreshPerformanceReviews()
    } catch (error) {
      console.error("Error saving performance review:", error)
      setSnackbar({ open: true, message: "Failed to save performance review", severity: "error" })
    } finally {
      setLoading(false)
    }
  }

  const handleOpenQualificationCRUD = (
    review: Partial<PerformanceReviewForm> | null = null,
    mode: "create" | "edit" | "view" = "create",
  ) => {
    if ((mode === "create" || mode === "edit") && !canMutate) return
    if (review && review.id) {
      const mapped = entryToQualificationForm(review)
      if (mapped.employeeId && !mapped.employeeName) {
        mapped.employeeName = getEmployeeName(mapped.employeeId)
      }
      if (mapped.reviewerId && !mapped.reviewerName) {
        mapped.reviewerName = getEmployeeName(mapped.reviewerId)
      }
      setSelectedQualificationForCRUD(mapped)
    } else {
      setSelectedQualificationForCRUD(review)
    }
    setQualificationCrudMode(mode)
    setQualificationCRUDModalOpen(true)
  }

  const handleCloseQualificationCRUD = () => {
    setQualificationCRUDModalOpen(false)
    setSelectedQualificationForCRUD(null)
    setQualificationCrudMode("create")
  }

  const handleSaveQualificationCRUD = async (
    formPayload: Partial<PerformanceReviewForm> & { id?: string },
  ) => {
    if (!canMutate) return
    const { _saveAsDraft, ...formRest } = formPayload as Partial<PerformanceReviewForm> & {
      id?: string
      _saveAsDraft?: boolean
    }
    const saveAsDraft = Boolean(_saveAsDraft)
    if (!saveAsDraft && (!formRest.employeeId || !formRest.reviewerId)) {
      setSnackbar({
        open: true,
        message: "Please select employee and reviewer",
        severity: "error",
      })
      return
    }
    if (saveAsDraft && !formRest.employeeId) {
      setSnackbar({
        open: true,
        message: "Select an employee to save a draft",
        severity: "error",
      })
      return
    }
    const goalsProcessed = (formRest.goals || []).map((g) => {
      if (!g.reminder?.frequency) return g
      const now = new Date()
      const next = new Date(now)
      if (g.reminder.frequency === "weekly") next.setDate(now.getDate() + 7)
      if (g.reminder.frequency === "monthly") next.setMonth(now.getMonth() + 1)
      return {
        ...g,
        reminder: { ...g.reminder, lastSent: now.getTime(), nextSend: next.getTime() },
      }
    })
    const mergedForm = {
      ...formRest,
      goals: goalsProcessed,
      createdAt:
        (formRest as { createdAt?: number }).createdAt ??
        (qualificationCrudMode === "edit" && selectedQualificationForCRUD
          ? (selectedQualificationForCRUD as { createdAt?: number }).createdAt
          : undefined),
    }
    try {
      setLoading(true)
      if (qualificationCrudMode === "create") {
        const entryPayload = qualificationFormToEntryPayload(mergedForm)
        await addPerformanceReview(entryPayload as Omit<PerformanceReviewEntry, "id">)
        setSnackbar({
          open: true,
          message: saveAsDraft ? "Qualification review saved as draft" : "Qualification review created successfully",
          severity: "success",
        })
        try {
          removeWorkspaceFormDraft(location.pathname, {
            crudEntity: "performanceReviewQualificationModal1",
            crudMode: "create",
          })
        } catch {
          // ignore
        }
        handleCloseQualificationCRUD()
      } else if (qualificationCrudMode === "edit" && mergedForm.id) {
        const entryPayload = qualificationFormToEntryPayload(mergedForm)
        await updatePerformanceReview(mergedForm.id, entryPayload)
        setSnackbar({
          open: true,
          message: saveAsDraft ? "Draft updated" : "Qualification review updated successfully",
          severity: "success",
        })
        try {
          removeWorkspaceFormDraft(location.pathname, {
            crudEntity: "performanceReviewQualificationModal1",
            crudMode: "edit",
            id: mergedForm.id,
            itemLabel: mergedForm.employeeName,
          })
        } catch {
          // ignore
        }
        handleCloseQualificationCRUD()
      }
      await refreshPerformanceReviews()
    } catch (error) {
      console.error("Error saving qualification review:", error)
      setSnackbar({ open: true, message: "Failed to save qualification review", severity: "error" })
    } finally {
      setLoading(false)
    }
  }

  const handleSnackbarClose = () => {
    setSnackbar({ ...snackbar, open: false })
  }

  const handleDeleteReview = async (reviewId: string) => {
    if (!canRemove) return
    try {
      const deleted = await deletePerformanceReview(reviewId)
      if (!deleted) {
        throw new Error("Delete returned false")
      }
      setSnackbar({ open: true, message: 'Review deleted successfully', severity: 'success' })
      await refreshPerformanceReviews()
    } catch (error) {
      console.error('Error deleting review:', error)
      setSnackbar({ open: true, message: 'Failed to delete review', severity: 'error' })
    }
  }

  // DataHeader handlers
  const handleSortChange = (value: string, direction: 'asc' | 'desc') => {
    setSortBy(value)
    setSortOrder(direction)
  }

  const handleRefresh = () => {
    refreshPerformanceReviews()
  }

  const handleExportCSV = () => {
    exportReportContainerToCsv(reportRef.current, "performance-reviews.csv")
  }

  const getStatusColor = (status: string) => {
    const s = String(status ?? "").toLowerCase()
    switch (status) {
      case "Completed":
      case "completed":
        return "success"
      case "In Progress":
      case "in_progress":
        return "warning"
      case "Draft":
      case "draft":
        return "default"
      case "Scheduled":
      case "scheduled":
        return "info"
      case "Overdue":
      case "overdue":
        return "error"
      default:
        if (s === "draft") return "default"
        if (s === "in_progress") return "warning"
        if (s === "completed") return "success"
        return "default"
    }
  }

  const filteredReviews = useMemo(() => {
    const statusKey = (review: { status?: string }) => {
      const s = String(review.status ?? "").toLowerCase()
      if (s === "draft") return "Draft"
      if (s === "in_progress") return "In Progress"
      if (s === "completed") return "Completed"
      return String(review.status ?? "")
    }
    const tabSource = reviews.filter((r: any) =>
      mainTab === 0 ? r.templateName !== "Qualification" : r.templateName === "Qualification",
    )
    return tabSource.filter((review: any) => {
      const employeeName = review.employeeName || getEmployeeName(review.employeeId) || ""
      const reviewerName = review.reviewerName || getEmployeeName(review.reviewerId) || ""
      const matchesSearch =
        employeeName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        reviewerName.toLowerCase().includes(searchTerm.toLowerCase())
      const matchesStatus =
        statusFilter.length === 0 || statusFilter.includes(statusKey(review))
      const matchesType = typeFilter.length === 0 || typeFilter.includes(review.reviewType)
      return matchesSearch && matchesStatus && matchesType
    })
  }, [reviews, mainTab, searchTerm, statusFilter, typeFilter, getEmployeeName])

  const sortedReviews = useMemo(() => {
    const list = [...filteredReviews]
    list.sort((a: any, b: any) => {
      let cmp = 0
      switch (sortBy) {
        case "reviewDate": {
          const an = typeof a.reviewDate === "number" ? a.reviewDate : Number(a.reviewDate) || 0
          const bn = typeof b.reviewDate === "number" ? b.reviewDate : Number(b.reviewDate) || 0
          cmp = an - bn
          break
        }
        case "dueDate": {
          const an = typeof a.dueDate === "number" ? a.dueDate : Number(a.dueDate) || 0
          const bn = typeof b.dueDate === "number" ? b.dueDate : Number(b.dueDate) || 0
          cmp = an - bn
          break
        }
        case "status":
          cmp = String(a.status ?? "").localeCompare(String(b.status ?? ""))
          break
        case "reviewType":
          cmp = String(a.reviewType ?? "").localeCompare(String(b.reviewType ?? ""))
          break
        case "overallRating":
          cmp = (Number(a.overallRating) || 0) - (Number(b.overallRating) || 0)
          break
        default: {
          const an = typeof a.reviewDate === "number" ? a.reviewDate : Number(a.reviewDate) || 0
          const bn = typeof b.reviewDate === "number" ? b.reviewDate : Number(b.reviewDate) || 0
          cmp = an - bn
        }
      }
      return sortOrder === "asc" ? cmp : -cmp
    })
    return list
  }, [filteredReviews, sortBy, sortOrder])

  // DataHeader configuration
  const filters = [
    {
      label: "Status",
      options: [
        { id: "Draft", name: "Draft", color: "#9e9e9e" },
        { id: "Scheduled", name: "Scheduled", color: "#2196f3" },
        { id: "In Progress", name: "In Progress", color: "#ff9800" },
        { id: "Completed", name: "Completed", color: "#4caf50" },
        { id: "Overdue", name: "Overdue", color: "#f44336" },
      ],
      selectedValues: statusFilter,
      onSelectionChange: setStatusFilter,
    },
    {
      label: "Type",
      options: [
        { id: "Annual", name: "Annual", color: themeConfig.colors.primary.light },
        { id: "Quarterly", name: "Quarterly", color: "#3f51b5" },
        { id: "Monthly", name: "Monthly", color: "#00bcd4" },
        { id: "Probation", name: "Probation", color: "#ff5722" },
      ],
      selectedValues: typeFilter,
      onSelectionChange: setTypeFilter,
    },
  ]

  const sortOptions = [
    { value: "reviewDate", label: "Review Date" },
    { value: "dueDate", label: "Due Date" },
    { value: "status", label: "Status" },
    { value: "reviewType", label: "Type" },
    { value: "overallRating", label: "Rating" },
  ]

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns}>
      <Box ref={reportRef} sx={{ width: "100%", p: 0 }}>
        <DataHeader
          onCreateNew={() =>
            mainTab === 0
              ? handleOpenPerformanceCRUD(null, "create")
              : handleOpenQualificationCRUD(null, "create")
          }
          onExportCSV={handleExportCSV}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          searchPlaceholder="Search performance reviews..."
          showDateControls={false}
          filters={filters}
          filtersExpanded={filtersExpanded}
          onFiltersToggle={() => setFiltersExpanded(!filtersExpanded)}
          sortOptions={sortOptions}
          sortValue={sortBy}
          sortDirection={sortOrder}
          onSortChange={handleSortChange}
          onRefresh={handleRefresh}
          createDisabled={!canMutate}
          createDisabledTooltip="You don't have permission to create or edit performance reviews."
          additionalControls={
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <Button
                variant={mainTab === 0 ? "contained" : "outlined"}
                size="small"
                onClick={() => setMainTab(0)}
                sx={
                  mainTab === 0
                    ? { 
                        bgcolor: "white", 
                        color: themeConfig.brandColors.navy, 
                        "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
                        whiteSpace: "nowrap"
                      }
                    : { 
                        color: "white", 
                        borderColor: alpha(themeConfig.brandColors.offWhite, 0.5), 
                        "&:hover": { borderColor: "white", bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1) },
                        whiteSpace: "nowrap"
                      }
                }
              >
                Rating
              </Button>
              <Button
                variant={mainTab === 1 ? "contained" : "outlined"}
                size="small"
                onClick={() => setMainTab(1)}
                sx={
                  mainTab === 1
                    ? { 
                        bgcolor: "white", 
                        color: themeConfig.brandColors.navy, 
                        "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
                        whiteSpace: "nowrap"
                      }
                    : { 
                        color: "white", 
                        borderColor: alpha(themeConfig.brandColors.offWhite, 0.5), 
                        "&:hover": { borderColor: "white", bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1) },
                        whiteSpace: "nowrap"
                      }
                }
              >
                Qualification
              </Button>
            </Box>
          }
        />


        {/* Rating System Tab */}
        {mainTab === 0 && (
          <>
          {/* Reviews Table */}
          <TableContainer component={Paper}>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', userSelect: 'none' }}><Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Employee</Typography></TableCell>
                  <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', userSelect: 'none' }}><Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Reviewer</Typography></TableCell>
                  <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', userSelect: 'none' }}><Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Type</Typography></TableCell>
                  <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', userSelect: 'none' }}><Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Review Date</Typography></TableCell>
                  <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', userSelect: 'none' }}><Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Due Date</Typography></TableCell>
                  <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', userSelect: 'none' }}><Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Status</Typography></TableCell>
                  <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', userSelect: 'none' }}><Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Overall Rating</Typography></TableCell>
                  <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', userSelect: 'none' }}><Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Actions</Typography></TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {sortedReviews.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} align="center">
                      <EmptyStateCard
                        icon={AssessmentIcon}
                        title={reviews.length === 0 ? "No reviews found" : "No reviews match your current filters"}
                        description={reviews.length === 0 ? "Create a review to get started." : "Try adjusting your search or filters."}
                        cardSx={{ maxWidth: 560, mx: "auto", boxShadow: "none" }}
                        contentSx={{ py: 2 }}
                      />
                    </TableCell>
                  </TableRow>
                ) : (
                  sortedReviews.map((review) => (
                    <TableRow
                      key={review.id}
                      hover
                      onClick={() =>
                        handleOpenPerformanceCRUD(
                          entryToRatingForm(review),
                          canMutate ? "edit" : "view",
                        )
                      }
                      sx={{ cursor: "pointer", "& > td": { paddingTop: 1, paddingBottom: 1 } }}
                    >
                      <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <Avatar sx={{ mr: 1, width: 32, height: 32 }}>
                            {(review.employeeName || getEmployeeName(review.employeeId) || 'U').charAt(0)}
                          </Avatar>
                          {review.employeeName || getEmployeeName(review.employeeId) || 'Unknown Employee'}
                        </Box>
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: 'middle' }}>{review.reviewerName || getEmployeeName(review.reviewerId) || 'Unknown Reviewer'}</TableCell>
                      <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                        {review.reviewType ?? review.templateName ?? "—"}
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                        {formatReviewTs(review.reviewDate)}
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                        {formatReviewTs(review.dueDate)}
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                        <Chip
                          label={displayReviewStatus(review.status)}
                          color={getStatusColor(review.status) as any}
                          size="small"
                        />
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                        <Rating value={review.overallRating} readOnly size="small" />
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                        <Box display="flex" gap={1} justifyContent="center">
                          <IconButton
                            size="small"
                            color="primary"
                            disabled={!canMutate}
                            onClick={(e) => {
                              e.stopPropagation()
                              handleOpenPerformanceCRUD(entryToRatingForm(review), "edit")
                            }}
                            title={canMutate ? "Edit" : "No permission to edit"}
                          >
                            <EditIcon />
                          </IconButton>
                          <IconButton
                            size="small"
                            color="error"
                            disabled={!canRemove}
                            onClick={(e) => { e.stopPropagation(); if (review.id) handleDeleteReview(review.id); }}
                            title={canRemove ? "Delete" : "No permission to delete"}
                          >
                            <DeleteIcon />
                          </IconButton>
                        </Box>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
          </>
        )}

        {/* Qualification System Tab */}
        {mainTab === 1 && (
          <>
          {/* Qualification Reviews Table */}
          <TableContainer component={Paper}>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Employee</TableCell>
                  <TableCell>Reviewer</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>Review Date</TableCell>
                  <TableCell>Due Date</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Qualification Progress</TableCell>
                  <TableCell>Length of Service Bonus</TableCell>
                  <TableCell>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {sortedReviews.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} align="center">
                      No reviews found
                    </TableCell>
                  </TableRow>
                ) : (
                  sortedReviews.map((review) => (
                    <TableRow
                      key={review.id}
                      hover
                      onClick={() =>
                        handleOpenQualificationCRUD(entryToQualificationForm(review), "view")
                      }
                      sx={{ cursor: "pointer", "& > td": { paddingTop: 1, paddingBottom: 1 } }}
                    >
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                        <Box sx={{ display: "flex", alignItems: "center" }}>
                          <Avatar sx={{ mr: 2, width: 32, height: 32 }}>
                            {(review.employeeName || getEmployeeName(review.employeeId) || 'U').charAt(0)}
                          </Avatar>
                          {review.employeeName || getEmployeeName(review.employeeId) || 'Unknown Employee'}
                        </Box>
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                        {review.reviewerName || getEmployeeName(review.reviewerId) || "Unknown Reviewer"}
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                        {review.reviewType ?? "—"}
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                        {formatReviewTs(review.reviewDate)}
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                        {formatReviewTs(review.dueDate)}
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                        <Chip
                          label={displayReviewStatus(review.status)}
                          color={getStatusColor(review.status) as any}
                          size="small"
                        />
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <Typography variant="body2">
                            {Array.isArray(review.qualificationAssessment) &&
                            review.qualificationAssessment.length > 0
                              ? `${Math.round(
                                  (review.qualificationAssessment.filter(
                                    (q: { currentLevel?: string; targetLevel?: string }) =>
                                      q.currentLevel && q.targetLevel && q.currentLevel === q.targetLevel,
                                  ).length /
                                    review.qualificationAssessment.length) *
                                    100,
                                )}%`
                              : "—"}
                          </Typography>
                        </Box>
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                        <Typography variant="body2">
                          {review.lengthOfServiceBonus?.bonusPercentage ?? 0}%
                        </Typography>
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                        <IconButton
                          size="small"
                          color="primary"
                          disabled={!canMutate}
                          onClick={(e) => {
                            e.stopPropagation()
                            handleOpenQualificationCRUD(entryToQualificationForm(review), "edit")
                          }}
                          title={canMutate ? "Edit" : "No permission to edit"}
                        >
                          <EditIcon />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
          </>
        )}

        {/* Snackbar */}
        <Snackbar
          open={snackbar.open}
          autoHideDuration={6000}
          onClose={handleSnackbarClose}
          anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        >
          <Alert onClose={handleSnackbarClose} severity={snackbar.severity}>
            {snackbar.message}
          </Alert>
        </Snackbar>
      </Box>

      {/* Rating system: CRUDModal + PerformanceCRUDForm */}
      <CRUDModal
        open={performanceCRUDModalOpen}
        onClose={(reason) => {
          setPerformanceCRUDModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            const __workspaceOnClose = handleClosePerformanceCRUD
            if (typeof __workspaceOnClose === "function") {
              __workspaceOnClose(reason)
            }
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "performanceReviewManagementModal1",
          crudMode,
          id: selectedPerformanceForCRUD?.id,
          itemLabel: selectedPerformanceForCRUD?.employeeName,
        }}
        title={
          crudMode === "create"
            ? "Add performance review"
            : crudMode === "edit"
              ? "Edit performance review"
              : "View performance review"
        }
        icon={<AssessmentIcon sx={{ color: "inherit" }} />}
        mode={crudMode}
        maxWidth="lg"
        formRef={performanceCRUDFormRef as RefObject<CRUDModalFormRef | null>}
        hideSaveButton={crudMode === "view"}
        onEdit={() => setCrudMode("edit")}
        onSave={crudMode !== "view" ? () => void performanceCRUDFormRef.current?.submit() : undefined}
        actions={
          crudMode !== "view" ? (
            <Button
              variant="outlined"
              size="small"
              onClick={() => void performanceCRUDFormRef.current?.submitDraft()}
              disabled={loading}
            >
              Save draft
            </Button>
          ) : undefined
        }
        loading={loading}
        disabled={(crudMode === "create" || crudMode === "edit") && !canMutate}
      >
        <PerformanceCRUDForm
          key={selectedPerformanceForCRUD?.id ?? "new"}
          ref={performanceCRUDFormRef}
          performanceReview={selectedPerformanceForCRUD}
          mode={crudMode}
          onSave={handleSavePerformanceCRUD}
        />
      </CRUDModal>

      {/* Qualification system: CRUDModal + QualificationPerformanceCRUDForm */}
      <CRUDModal
        open={qualificationCRUDModalOpen}
        onClose={(reason) => {
          setQualificationCRUDModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            const __workspaceOnClose = handleCloseQualificationCRUD
            if (typeof __workspaceOnClose === "function") {
              __workspaceOnClose(reason)
            }
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "performanceReviewQualificationModal1",
          crudMode: qualificationCrudMode,
          id: selectedQualificationForCRUD?.id,
          itemLabel: selectedQualificationForCRUD?.employeeName,
        }}
        title={
          qualificationCrudMode === "create"
            ? "Add qualification review"
            : qualificationCrudMode === "edit"
              ? "Edit qualification review"
              : "View qualification review"
        }
        icon={<SchoolIcon sx={{ color: "inherit" }} />}
        mode={qualificationCrudMode}
        maxWidth="lg"
        formRef={qualificationCRUDFormRef as RefObject<CRUDModalFormRef | null>}
        hideSaveButton
        onEdit={() => setQualificationCrudMode("edit")}
        onSave={
          qualificationCrudMode !== "view"
            ? () => void qualificationCRUDFormRef.current?.submit()
            : undefined
        }
        actions={
          qualificationCrudMode !== "view" ? (
            <>
              <Button
                variant="outlined"
                size="small"
                onClick={() => void qualificationCRUDFormRef.current?.submitDraft()}
                disabled={loading}
              >
                Save as draft
              </Button>
              <Button
                variant="contained"
                size="small"
                onClick={() => void qualificationCRUDFormRef.current?.submit()}
                disabled={loading}
                sx={{
                  bgcolor: themeConfig.brandColors.navy,
                  color: themeConfig.brandColors.offWhite,
                  "&:hover": { bgcolor: themeConfig.brandColors.navy },
                }}
              >
                Save
              </Button>
            </>
          ) : undefined
        }
        loading={loading}
        disabled={
          (qualificationCrudMode === "create" || qualificationCrudMode === "edit") && !canMutate
        }
      >
        <QualificationPerformanceCRUDForm
          key={selectedQualificationForCRUD?.id ?? "new"}
          ref={qualificationCRUDFormRef}
          review={selectedQualificationForCRUD}
          mode={qualificationCrudMode}
          onSave={handleSaveQualificationCRUD}
        />
      </CRUDModal>
    </LocalizationProvider>
  )
}

export default PerformanceReviewManagement
