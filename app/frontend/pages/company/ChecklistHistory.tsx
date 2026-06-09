"use client"
import { useLocation } from "react-router-dom"

import React, { useEffect, useState, useCallback, useMemo } from "react"
import {
  Box,
  Card,
  CardContent,
  Typography,
  Alert,
  Chip,
  Grid,
  Stack,
  Divider,
  Link,
  Button,
  IconButton,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from "@mui/material"
import {
  Assignment as AssignmentIcon,
  CheckCircle as CheckCircleIcon,
  Warning as WarningIcon,
  Close as CloseIcon,
  AccessTime as AccessTimeIcon,
  ExpandMore as ExpandMoreIcon,
} from "@mui/icons-material"
import { useCompany } from "../../../backend/context/CompanyContext"
import type { CompanyChecklist, ChecklistCompletion, ItemResponse, UserProfile } from "../../../backend/interfaces/Company"
import { formatDateTime } from "../../../backend/utils/checklistUtils"
import {
  startOfDay,
  endOfDay,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
  format,
} from "date-fns"
import DataHeader from "../../components/reusable/DataHeader"
import EmptyStateCard from "../../components/reusable/EmptyStateCard"
import CRUDModal, { isCrudModalHardDismiss, removeWorkspaceFormDraft } from "../../components/reusable/CRUDModal"

type StatusFilter = "all" | "completed" | "in_progress" | "overdue" | "late" | "expired"
type SortOption = "completedAt" | "title" | "status" | "score" | "by"

// Status filter options. The shared DataHeader component keys its selection by
// option.name (not option.id), so we always map id <-> name when round-tripping.
const STATUS_FILTER_OPTIONS: { id: StatusFilter; name: string }[] = [
  { id: "all", name: "All Statuses" },
  { id: "completed", name: "Completed" },
  { id: "late", name: "Late" },
  { id: "overdue", name: "Overdue" },
  { id: "expired", name: "Expired" },
  { id: "in_progress", name: "In Progress" },
]

// Simple in-memory cache for user profiles to avoid refetching
const userProfileCache: Record<string, UserProfile> = {}

const isLogSection = (section: { sectionType?: string }) => (section.sectionType || "normal") === "logs"

const formatChecklistFieldValue = (item: { type?: string } | undefined, value: unknown): string => {
  if (value === undefined || value === null || value === "") return "—"
  switch (item?.type) {
    case "checkbox":
    case "yesno":
      if (value === true || value === "yes") return "Yes"
      if (value === false || value === "no") return "No"
      return String(value)
    case "number":
      return String(value)
    default:
      return String(value)
  }
}

const resolveLogFieldValue = (entry: Record<string, any>, itemId: string) => {
  const sanitizedId = itemId.replace(/[.#$\[\]/]/g, "_")
  return entry.fields?.[itemId] ?? entry.fields?.[sanitizedId]
}

const resolveLogFieldExplanation = (entry: Record<string, any>, itemId: string) => {
  const sanitizedId = itemId.replace(/[.#$\[\]/]/g, "_")
  const raw = entry.explanations?.[itemId] ?? entry.explanations?.[sanitizedId]
  return typeof raw === "string" ? raw.trim() : ""
}

const getScheduleTypeLabel = (type?: string) => {
  switch (String(type || "")) {
    case "once":
      return "One-time"
    case "daily":
      return "Daily"
    case "weekly":
      return "Weekly"
    case "monthly":
      return "Monthly"
    case "continuous":
      return "Continuous"
    case "4week":
      return "4-Week Cycle"
    default:
      return type ? String(type) : ""
  }
}

const looksLikeId = (value: unknown): boolean => {
  const s = String(value ?? "").trim()
  if (!s) return false
  if (/^[-A-Za-z0-9_]{16,}$/.test(s)) return true
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return true
  return false
}

// Utility to ensure unique, non-empty keys
const ensureUniqueKey = (baseKey: string | undefined | null, prefix: string, index?: number): string => {
  // Handle empty/null/undefined keys
  if (!baseKey || String(baseKey).trim() === '') {
    const uniqueSuffix = index !== undefined ? index : `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    return `${prefix}-${uniqueSuffix}`
  }
  
  // Ensure key is a string and sanitize it
  let key = String(baseKey).trim()
  
  // If key is still empty after sanitization, generate one
  if (key === '') {
    const uniqueSuffix = index !== undefined ? index : `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    return `${prefix}-${uniqueSuffix}`
  }
  
  // Check if key already starts with the prefix to avoid double-prefixing
  const alreadyPrefixed = key.startsWith(`${prefix}-`)
  
  // Always prefix the key to ensure uniqueness and avoid conflicts with common words
  // Include index if provided to ensure uniqueness within arrays
  if (index !== undefined) {
    // If already prefixed, just append index, otherwise add full prefix
    key = alreadyPrefixed ? `${key}-${index}` : `${prefix}-${key}-${index}`
  } else {
    // For non-array items, prefix to avoid conflicts with common words like "status"
    // But only if not already prefixed
    if (!alreadyPrefixed && (key === 'status' || key === 'id' || key === 'key' || key.length < 3 || !key.includes('-'))) {
      key = `${prefix}-${key}`
    }
  }
  
  return key
}

const ChecklistHistoryPage: React.FC = () => {
  const location = useLocation()
  const {
    state: companyState,
    fetchChecklists,
    getChecklistCompletions,
    fetchUserProfile,
  } = useCompany()

  // Use checklists and completions from context (pre-loaded for instant UI)
  // But also load directly to ensure we have the latest data, especially after new completions
  const [checklists, setChecklists] = useState<CompanyChecklist[]>(companyState.checklists || [])
  const [completions, setCompletions] = useState<ChecklistCompletion[]>(companyState.checklistCompletions || [])
  const [loading, setLoading] = useState(false)
  const [userProfiles, setUserProfiles] = useState<Record<string, UserProfile>>(() => ({ ...userProfileCache }))
  const [error, setError] = useState<string | null>(null)

  // Load data directly to ensure we have the latest completions
  // This is especially important after new completions are created
  // Uses the same company context methods as MyChecklist to ensure consistency
  const loadData = useCallback(async () => {
    if (!companyState.companyID || !companyState.selectedSiteID) {
      return
    }

    try {
      setLoading(true)
      setError(null)

      // Use the same methods as MyChecklist: fetchChecklists() and getChecklistCompletions()
      // Always fetch fresh data to ensure we have the latest completions
      const [checklistsData, completionsData] = await Promise.all([
        fetchChecklists(),
        getChecklistCompletions(undefined, true)
      ])

      setChecklists(checklistsData || [])
      setCompletions(completionsData || [])
    } catch (err) {
      console.error("ERROR - ChecklistHistory: Error loading data:", err)
      setError("Failed to load checklist history")
      // Fallback to context data if direct load fails
      setChecklists(companyState.checklists || [])
      setCompletions(companyState.checklistCompletions || [])
    } finally {
      setLoading(false)
    }
  }, [companyState.companyID, companyState.selectedSiteID, companyState.selectedSubsiteID, fetchChecklists, getChecklistCompletions, companyState.checklists, companyState.checklistCompletions])

  // Load data on mount and when company/site changes
  useEffect(() => {
    loadData()
  }, [loadData])

  // Also sync with context updates (for when context refreshes)
  useEffect(() => {
    if (companyState.checklists && companyState.checklists.length > 0) {
      setChecklists(companyState.checklists)
    }
  }, [companyState.checklists])

  useEffect(() => {
    if (companyState.checklistCompletions && companyState.checklistCompletions.length > 0) {
      setCompletions(companyState.checklistCompletions)
    }
  }, [companyState.checklistCompletions])

  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [userFilter, setUserFilter] = useState<string>("all")
  const [sortBy, setSortBy] = useState<SortOption>("completedAt")
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc")
  const [selectedCompletion, setSelectedCompletion] = useState<ChecklistCompletion | null>(null)
  const [detailsDialogOpen, setDetailsDialogOpen] = useState(false)
  const [visibleCount, setVisibleCount] = useState<number>(50)

  // Date range controls. Defaults to "all" so the page behaves as before until
  // the user picks a day/week/month/year/custom range from the header.
  const [dateType, setDateType] = useState<"day" | "week" | "month" | "year" | "all" | "custom">("all")
  const [currentDate, setCurrentDate] = useState<Date>(new Date())
  const [customStartDate, setCustomStartDate] = useState<Date>(() => startOfDay(new Date()))
  const [customEndDate, setCustomEndDate] = useState<Date>(() => endOfDay(new Date()))

  // Resolve the active date window into [startMs, endMs] (inclusive start, exclusive end).
  // Returns null when filtering by date is disabled ("all").
  const dateWindow = useMemo<{ startMs: number; endMs: number } | null>(() => {
    if (dateType === "all") return null
    if (dateType === "custom") {
      return {
        startMs: startOfDay(customStartDate).getTime(),
        endMs: endOfDay(customEndDate).getTime() + 1,
      }
    }
    if (dateType === "day") {
      return { startMs: startOfDay(currentDate).getTime(), endMs: endOfDay(currentDate).getTime() + 1 }
    }
    if (dateType === "week") {
      return {
        startMs: startOfWeek(currentDate, { weekStartsOn: 1 }).getTime(),
        endMs: endOfWeek(currentDate, { weekStartsOn: 1 }).getTime() + 1,
      }
    }
    if (dateType === "month") {
      return { startMs: startOfMonth(currentDate).getTime(), endMs: endOfMonth(currentDate).getTime() + 1 }
    }
    if (dateType === "year") {
      return { startMs: startOfYear(currentDate).getTime(), endMs: endOfYear(currentDate).getTime() + 1 }
    }
    return null
  }, [dateType, currentDate, customStartDate, customEndDate])
  const [filtersExpanded, setFiltersExpanded] = useState(false)

  // Fast case-insensitive lookup map (avoids Object.keys scans for each completion)
  const checklistsByIdLower = useMemo(() => {
    const map: Record<string, CompanyChecklist> = {}
    ;(checklists || []).forEach((cl) => {
      const ids = [
        (cl as any)?.id,
        (cl as any)?.checklistId,
        (cl as any)?.checklistID,
        (cl as any)?.key,
      ]
      ids.forEach((raw) => {
        const id = String(raw ?? "").trim()
        if (!id) return
        map[id.toLowerCase()] = cl
      })
    })
    return map
  }, [checklists])

  const itemTitleByIdLower = useMemo(() => {
    const map: Record<string, string> = {}
    ;(checklists || []).forEach((cl) => {
      ;((cl as any)?.sections || []).forEach((section: any) => {
        ;(section?.items || []).forEach((item: any) => {
          const title = String(item?.title || item?.name || item?.label || "").trim()
          if (!title || looksLikeId(title)) return
          const ids = [item?.id, item?.itemId, item?.itemID, item?.key]
          ids.forEach((raw) => {
            const id = String(raw ?? "").trim()
            if (!id) return
            map[id.toLowerCase()] = title
            map[id.replace(/[.#$\[\]/]/g, "_").toLowerCase()] = title
          })
        })
      })
    })
    return map
  }, [checklists])

  const getChecklistForCompletion = useCallback((checklistId: unknown): CompanyChecklist | undefined => {
    const id = String(checklistId ?? "").trim().toLowerCase()
    if (!id) return undefined
    return checklistsByIdLower[id]
  }, [checklistsByIdLower])

  const getChecklistTitleForCompletion = useCallback((completion: ChecklistCompletion): string => {
    const checklist = getChecklistForCompletion(completion.checklistId)
    const candidates = [
      checklist?.title,
      (completion as any)?.checklistTitle,
      (completion as any)?.checklistName,
      (completion as any)?.title,
      (completion as any)?.name,
    ]
    for (const candidate of candidates) {
      const label = String(candidate || "").trim()
      if (label && !looksLikeId(label)) return label
    }
    return `Checklist ${String(completion.checklistId || "Unknown")}`
  }, [getChecklistForCompletion])

  const getItemTitleForId = useCallback((itemId: unknown, response?: Partial<ItemResponse> | null): string => {
    const snapshotTitle = String((response as any)?.itemTitle || (response as any)?.title || (response as any)?.name || "").trim()
    if (snapshotTitle && !looksLikeId(snapshotTitle)) return snapshotTitle
    const id = String(itemId ?? "").trim()
    if (!id) return snapshotTitle || "Item"
    return itemTitleByIdLower[id.toLowerCase()] || id
  }, [itemTitleByIdLower])

  const getUserDisplayName = (userId: string): string => {
    const profile = userProfiles[userId] || userProfileCache[userId]
    if (!profile) return userId || "Unknown"
    const p = profile as any
    const first = String(profile.firstName || p.first_name || "").trim()
    const last = String(profile.lastName || p.last_name || "").trim()
    const combined = `${first} ${last}`.trim()
    if (combined) return combined
    const dn = String(profile.displayName || p.display_name || "").trim()
    if (dn) return dn
    const em = String(profile.email || p.primaryEmail || "").trim()
    if (em) return em
    return userId || "Unknown"
  }

  const getCompletedByLabel = useCallback(
    (userId: string) => {
      if (!userId) return "—"
      const hasProfile = Boolean(userProfiles[userId] || userProfileCache[userId])
      return hasProfile ? getUserDisplayName(userId) : "Loading…"
    },
    [getUserDisplayName, userProfiles],
  )

  const getUserFilterLabel = useCallback(
    (userId: string) => {
      if (!userId) return "Unknown"
      const profile = userProfiles[userId] || userProfileCache[userId]
      if (!profile) return "Loading…"
      return getUserDisplayName(userId)
    },
    [getUserDisplayName, userProfiles],
  )

  const getStatusColor = (status: string) => {
    switch (status) {
      case "completed":
        return "success"
      case "late":
        return "warning"
      case "overdue":
      case "expired":
        return "error"
      case "in_progress":
        return "info"
      default:
        return "default"
    }
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed":
        return <CheckCircleIcon />
      case "late":
      case "in_progress":
        return <AccessTimeIcon />
      case "overdue":
        return <WarningIcon />
      case "expired":
        return <CloseIcon />
      default:
        return <AssignmentIcon />
    }
  }

  const getDisplayStatus = useCallback((completion: ChecklistCompletion): StatusFilter => {
    const raw = String((completion as any)?.status || "").trim().toLowerCase()
    if (raw === "completed" || raw === "in_progress" || raw === "overdue" || raw === "late" || raw === "expired") {
      return raw as StatusFilter
    }
    // Legacy flag
    if ((completion as any)?.isLate) return "late"
    // Safe fallback so UI never crashes on bad records
    return "completed"
  }, [])

  const renderResponseCard = (checklist: CompanyChecklist | undefined, itemId: string, response: ItemResponse) => {
    // Prefer the item title in the current checklist definition, then the
    // snapshot saved with the response, then the raw item ID as a last resort.
    const snapshotTitle = String((response as any)?.itemTitle || "").trim()

    if (!checklist) {
      const headerLabel = getItemTitleForId(itemId, response)
      return (
        <Box
          sx={{
            px: 1,
            py: 0.5,
            border: 1,
            borderColor: "divider",
            borderRadius: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            {headerLabel}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ textAlign: "right", whiteSpace: "nowrap" }}>
            {String(response.value ?? "")}
          </Typography>
        </Box>
      )
    }

    // Find the matching item by ID (taking into account sanitised IDs in responses)
    const sections = checklist.sections || []
    const allItems = sections.flatMap((s) => s.items || [])
    const item = allItems.find((i) => {
      if (!i.id) return false
      const sanitisedId = i.id.replace(/[.#$\[\]/]/g, "_")
      return i.id === itemId || sanitisedId === itemId
    })

    const label = getItemTitleForId(itemId, { ...response, itemTitle: item?.title || snapshotTitle })

    const getAcceptableText = () => {
      const opts: any = (item as any)?.options
      if (!opts || typeof opts !== "object") return ""
      const unit = opts.unit ? ` ${String(opts.unit)}` : ""
      const min = opts.minValue
      const max = opts.maxValue
      if (min !== undefined && max !== undefined) return `Acceptable: ${min}–${max}${unit}`
      if (min !== undefined) return `Acceptable: ≥${min}${unit}`
      if (max !== undefined) return `Acceptable: ≤${max}${unit}`
      return ""
    }

    let valueDisplay: React.ReactNode = ""
    let hasWarning = false
    let warningMessage = ""

    switch (response.type) {
      case "checkbox":
      case "yesno":
        valueDisplay =
          response.value === true || response.value === "yes"
            ? "Yes"
            : response.value === false || response.value === "no"
              ? "No"
              : "Not answered"
        break
      case "number":
        valueDisplay = response.value ?? ""
        if (response.isOutOfRange) {
          hasWarning = true
          warningMessage = `Out of acceptable range`
        } else if (response.warningLevel === "critical") {
          hasWarning = true
          warningMessage = "Critical threshold reached"
        } else if (response.warningLevel === "warning") {
          hasWarning = true
          warningMessage = "Warning threshold reached"
        }
        break
      case "text":
        valueDisplay = response.value ?? ""
        break
      case "file":
      case "photo":
        valueDisplay = `${response.photos?.length || 0} photo(s)`
        break
      case "multiple_entry": {
        const entries = Array.isArray(response.value) ? response.value : []
        valueDisplay = `${entries.length} log entr${entries.length === 1 ? "y" : "ies"}`
        break
      }
      default:
        valueDisplay = String(response.value ?? "")
    }

    const explanation = response.explanation?.trim() || ""

    return (
      <Box
        sx={{
          border: 1,
          borderColor: "divider",
          borderRadius: 1,
          overflow: "hidden",
        }}
      >
        <Box
          sx={{
            px: 1,
            py: 0.5,
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "minmax(220px, 1.2fr) minmax(0, 1fr)" },
            alignItems: "center",
            gap: 1,
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1.2, minWidth: 0 }}>
            {label}
          </Typography>
          <Typography
            variant="body2"
            color={hasWarning ? "warning.main" : "text.secondary"}
            sx={{
              textAlign: { xs: "left", sm: "right" },
              whiteSpace: { xs: "normal", sm: "nowrap" },
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
            title={`${String(valueDisplay ?? "")}${
              hasWarning
                ? ` (${warningMessage}${getAcceptableText() ? ` — ${getAcceptableText()}` : ""})`
                : ""
            }`}
          >
            {String(valueDisplay ?? "")}
            {hasWarning
              ? ` (${warningMessage}${getAcceptableText() ? ` — ${getAcceptableText()}` : ""})`
              : ""}
          </Typography>
        </Box>
        {explanation ? (
          <Box sx={{ px: 1, py: 0.5, bgcolor: "action.hover", borderTop: 1, borderColor: "divider" }}>
            <Typography variant="caption" color="text.secondary">
              <Box component="span" sx={{ fontWeight: 700 }}>
                Reason:
              </Box>{" "}
              {explanation}
            </Typography>
          </Box>
        ) : null}
        {(response.type === "file" || response.type === "photo") && response.photos && response.photos.length > 0 ? (
          <Box sx={{ px: 1, py: 0.75, display: "flex", flexWrap: "wrap", gap: 0.75, borderTop: 1, borderColor: "divider" }}>
            {response.photos.map((photo, photoIdx) => (
              <Box
                key={`${photo}-${photoIdx}`}
                component="img"
                src={photo}
                alt={`${label} photo ${photoIdx + 1}`}
                sx={{ width: 72, height: 54, objectFit: "cover", borderRadius: 0.5, border: 1, borderColor: "divider" }}
              />
            ))}
          </Box>
        ) : null}
      </Box>
    )
  }

  const renderLogsSectionTable = (
    section: { title?: string; description?: string; items?: any[] },
    entries: any[],
    dialogUniqueKey: string,
    sIdx: number,
  ) => {
    const items = Array.isArray(section.items) ? section.items : []
    return (
      <Accordion
        key={ensureUniqueKey(`${dialogUniqueKey}-section-logs-${sIdx}`, "dialog-section", sIdx)}
        defaultExpanded={sIdx === 0}
        disableGutters
        elevation={0}
        sx={{
          border: 1,
          borderColor: "divider",
          borderRadius: 1,
          "&:before": { display: "none" },
        }}
      >
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Box sx={{ minWidth: 0, width: "100%", display: "flex", alignItems: "center", gap: 1 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 800, minWidth: 0 }}>
              {section.title || `Section ${sIdx + 1}`}
            </Typography>
            <Chip label="Logs" size="small" color="secondary" sx={{ height: 22 }} />
            <Box sx={{ flex: 1 }} />
            <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>
              {entries.length} log entr{entries.length === 1 ? "y" : "ies"}
            </Typography>
          </Box>
        </AccordionSummary>
        <AccordionDetails sx={{ pt: 0 }}>
          {section.description ? (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              {section.description}
            </Typography>
          ) : null}
          {entries.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No log entries recorded.
            </Typography>
          ) : (
            <TableContainer sx={{ border: 1, borderColor: "divider", borderRadius: 1 }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>Timestamp</TableCell>
                    {items.map((item: any) => (
                      <TableCell key={String(item.id)} sx={{ fontWeight: 700 }}>
                        {getItemTitleForId(item.id, item)}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {entries.map((entry: any, entryIdx: number) => (
                    <TableRow key={ensureUniqueKey(String(entry.id || entryIdx), "log-entry", entryIdx)}>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>
                        {entry.timestamp
                          ? format(new Date(entry.timestamp), "dd MMM yyyy HH:mm")
                          : "—"}
                      </TableCell>
                      {items.map((item: any) => {
                        const itemId = String(item.id || "")
                        const value = resolveLogFieldValue(entry, itemId)
                        const reason = resolveLogFieldExplanation(entry, itemId)
                        return (
                          <TableCell key={itemId}>
                            <Typography variant="body2">
                              {formatChecklistFieldValue(item, value)}
                            </Typography>
                            {reason ? (
                              <Typography
                                variant="caption"
                                color="warning.main"
                                sx={{ display: "block", mt: 0.25 }}
                              >
                                <Box component="span" sx={{ fontWeight: 700 }}>
                                  Reason:
                                </Box>{" "}
                                {reason}
                              </Typography>
                            ) : null}
                          </TableCell>
                        )
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </AccordionDetails>
      </Accordion>
    )
  }

  // Process completions exactly like MyChecklist - use useMemo directly, no deferring
  const processedCompletions = useMemo(() => {
    if (!completions || completions.length === 0) return []
    
    try {
      // Normalize completions (same pattern as MyChecklist)
      const normalized = completions.map((completion) => {
        const responses = completion.responses || (completion as any).fields || (completion as any).items || {};
        return {
          ...completion,
          responses: typeof responses === 'object' && responses !== null ? responses : {},
        };
      });

      // Filter and sort
      let list = [...normalized]

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        list = list.filter((completion) => {
          const checklist = getChecklistForCompletion(completion.checklistId)
          const title = getChecklistTitleForCompletion(completion).toLowerCase()
          const description = checklist?.description?.toLowerCase() || ""
          const category = checklist?.category?.toLowerCase() || ""
          const completedByName = getUserDisplayName(completion.completedBy).toLowerCase()
          return (
            title.includes(q) ||
            description.includes(q) ||
            category.includes(q) ||
            completedByName.includes(q) ||
            completion.completedBy?.toLowerCase().includes(q)
          )
        })
      }

      if (statusFilter !== "all") {
        list = list.filter((c) => getDisplayStatus(c) === statusFilter)
      }

      if (categoryFilter !== "all") {
        list = list.filter((c) => {
          const checklist = getChecklistForCompletion(c.checklistId)
          return (checklist?.category || "") === categoryFilter
        })
      }

      if (userFilter !== "all") {
        list = list.filter((c) => c.completedBy === userFilter)
      }

      // Date window filter (day/week/month/year/custom). Skipped when dateType is "all".
      if (dateWindow) {
        list = list.filter((c) => {
          const t = Number(c.completedAt || 0)
          if (!t) return false
          return t >= dateWindow.startMs && t < dateWindow.endMs
        })
      }

      list.sort((a, b) => {
        const dir = sortOrder === "asc" ? 1 : -1

        switch (sortBy) {
          case "title":
            return getChecklistTitleForCompletion(a).localeCompare(getChecklistTitleForCompletion(b)) * dir
          case "status":
            return getDisplayStatus(a).localeCompare(getDisplayStatus(b)) * dir
          case "score":
            return ((a.completionScore || 0) - (b.completionScore || 0)) * dir
          case "by":
            return String(a.completedBy || "").localeCompare(String(b.completedBy || "")) * dir
          case "completedAt":
          default:
            return (a.completedAt - b.completedAt) * dir
        }
      })

      return list
    } catch (error) {
      console.error("Error processing completions:", error)
      return []
    }
  }, [completions, getChecklistForCompletion, getDisplayStatus, searchQuery, statusFilter, categoryFilter, userFilter, sortBy, sortOrder, dateWindow, userProfiles])

  // Windowed rendering: keep initial DOM tiny so refresh/navigation never freezes
  useEffect(() => {
    setVisibleCount(50)
  }, [searchQuery, statusFilter, categoryFilter, userFilter, sortBy, sortOrder, dateWindow, completions.length])

  const visibleCompletions = useMemo(() => {
    return processedCompletions.slice(0, visibleCount)
  }, [processedCompletions, visibleCount])

  const exportToCsv = useCallback(() => {
    const rows = processedCompletions.map((completion) => {
      const checklist = getChecklistForCompletion(completion.checklistId)
      const title = getChecklistTitleForCompletion(completion)
      const category = checklist?.category || ""
      const scheduleType = getScheduleTypeLabel(checklist?.schedule?.type)
      const status = getDisplayStatus(completion)
      const completedAtIso = completion.completedAt ? new Date(completion.completedAt).toISOString() : ""
      const completedBy = getUserDisplayName(completion.completedBy)
      const score = typeof completion.completionScore === "number" ? String(completion.completionScore) : ""

      return {
        title,
        category,
        scheduleType,
        status,
        completedAt: completedAtIso,
        completedBy,
        score,
      }
    })

    const header = ["Checklist", "Category", "Schedule Type", "Status", "Completed At", "Completed By", "Score"]
    const escapeCsv = (value: unknown) => {
      const s = String(value ?? "")
      if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
      return s
    }

    const csv = [header, ...rows.map((r) => [r.title, r.category, r.scheduleType, r.status, r.completedAt, r.completedBy, r.score])]
      .map((line) => line.map(escapeCsv).join(","))
      .join("\n")

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `checklist-history-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }, [processedCompletions, getChecklistForCompletion, getChecklistTitleForCompletion, getDisplayStatus, getUserDisplayName])

  // Load user profiles in background - completely non-blocking, UI renders instantly
  useEffect(() => {
    // Only fetch profiles for visible rows to avoid massive background churn
    if (!visibleCompletions || visibleCompletions.length === 0) return

    const uniqueUserIds = [...new Set(visibleCompletions.map((c) => c.completedBy).filter(Boolean))]
    if (uniqueUserIds.length === 0) return
    
    // Defer ALL profile loading to next tick - UI renders first
    setTimeout(() => {
      const cachedProfiles: Record<string, UserProfile> = {}
      const uncachedUserIds: string[] = []
      
      uniqueUserIds.forEach((userId) => {
        if (userProfileCache[userId]) {
          cachedProfiles[userId] = userProfileCache[userId]
        } else if (!userProfiles[userId]) {
          uncachedUserIds.push(userId)
        }
      })
      
      // Set cached profiles (non-blocking)
      if (Object.keys(cachedProfiles).length > 0) {
        setUserProfiles((prev) => ({ ...prev, ...cachedProfiles }))
      }
      
      // Fetch uncached profiles in background (batched, non-blocking)
      if (uncachedUserIds.length > 0) {
        const BATCH_SIZE = 10
        const batches = []
        for (let i = 0; i < uncachedUserIds.length; i += BATCH_SIZE) {
          batches.push(uncachedUserIds.slice(i, i + BATCH_SIZE))
        }
        
        batches.forEach((batch, batchIndex) => {
          setTimeout(() => {
            Promise.all(
              batch.map(async (userId) => {
                try {
                  const profile = await fetchUserProfile(userId)
                  if (profile) {
                    userProfileCache[userId] = profile
                    setUserProfiles((prev) => ({ ...prev, [userId]: profile }))
                  }
                } catch (err) {
                  // Silent fail - profiles load progressively
                }
              })
            )
          }, batchIndex * 50) // Stagger batches to avoid blocking
        })
      }
    }, 0) // Defer to next tick - UI renders first
  }, [visibleCompletions, userProfiles])

  // Category options for the filter dropdown. Note: category ids and names are
  // identical here (we use the category string itself for both), so DataHeader's
  // name-based selection round-trips cleanly without an extra lookup.
  const categoryFilterOptions = useMemo(() => {
    if (!checklists || checklists.length === 0) return [{ id: "all", name: "All Categories" }]
    const categories = Array.from(new Set(checklists.map(c => c.category).filter(Boolean)))
    return [
      { id: "all", name: "All Categories" },
      ...categories.map(cat => ({ id: cat, name: cat })),
    ]
  }, [checklists])

  // User options for the filter dropdown. id = user UID, name = display label,
  // so the parent must map between them when DataHeader hands back the name.
  const userFilterOptions = useMemo(() => {
    if (!completions || completions.length === 0) return [{ id: "all", name: "All Users" }]
    const userIds = Array.from(new Set(completions.map(c => c.completedBy).filter(Boolean)))
    return [
      { id: "all", name: "All Users" },
      ...userIds.map(uid => ({ id: uid, name: getUserFilterLabel(uid) })),
    ]
  }, [completions, userProfiles, getUserFilterLabel])

  // When the filters panel is opened, prefetch profiles for the full user list so the dropdown shows names (not ids).
  useEffect(() => {
    if (!filtersExpanded) return
    if (!completions || completions.length === 0) return

    const uniqueUserIds = [...new Set(completions.map((c) => c.completedBy).filter(Boolean))]
    if (uniqueUserIds.length === 0) return

    setTimeout(() => {
      const uncachedUserIds = uniqueUserIds.filter((uid) => !userProfileCache[uid] && !userProfiles[uid])
      if (uncachedUserIds.length === 0) return

      const batches: string[][] = []
      for (let i = 0; i < uncachedUserIds.length; i += 50) {
        batches.push(uncachedUserIds.slice(i, i + 50))
      }

      batches.forEach((batch, batchIndex) => {
        setTimeout(() => {
          Promise.all(
            batch.map(async (userId) => {
              try {
                const profile = await fetchUserProfile(userId)
                if (profile) {
                  userProfileCache[userId] = profile
                  setUserProfiles((prev) => ({ ...prev, [userId]: profile }))
                }
              } catch {
                // ignore
              }
            }),
          )
        }, batchIndex * 50)
      })
    }, 0)
  }, [filtersExpanded, completions, fetchUserProfile, userProfiles])

  // Render UI instantly like ScheduleManager - no blocking
  return (
    <Box sx={{ p: 0 }}>
      <DataHeader
        onRefresh={loadData}
        showDateControls
        showDateTypeSelector
        availableDateTypes={["all", "day", "week", "month", "year", "custom"]}
        dateType={dateType}
        onDateTypeChange={(next) => {
          setDateType(next)
          // When switching to a single-day view, snap to "today" so "Day" feels
          // intuitive even if the previously selected currentDate was a long time ago.
          if (next === "day") setCurrentDate(new Date())
        }}
        currentDate={currentDate}
        onDateChange={setCurrentDate}
        customStartDate={customStartDate}
        customEndDate={customEndDate}
        onCustomDateRangeChange={(start, end) => {
          setCustomStartDate(start)
          setCustomEndDate(end)
        }}
        searchTerm={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search by checklist, category, description or user..."
        filtersExpanded={filtersExpanded}
        onFiltersToggle={() => setFiltersExpanded((v) => !v)}
        filters={[
          {
            label: "Status",
            // DataHeader uses option.name as the selection value, so we map id <-> name here.
            options: STATUS_FILTER_OPTIONS,
            selectedValues:
              statusFilter !== "all"
                ? [STATUS_FILTER_OPTIONS.find((o) => o.id === statusFilter)?.name || ""].filter(Boolean)
                : [],
            onSelectionChange: (values) => {
              const picked = values.length ? values[values.length - 1] : ""
              const opt = STATUS_FILTER_OPTIONS.find((o) => o.name === picked)
              const nextId = (opt?.id as StatusFilter) || "all"
              setStatusFilter(nextId)
            }
          },
          {
            label: "Category",
            options: categoryFilterOptions,
            // Category ids and names are identical (the category string itself),
            // so we can pass the name directly as the selection value.
            selectedValues: categoryFilter !== "all" ? [categoryFilter] : [],
            onSelectionChange: (values) => {
              const picked = values.length ? values[values.length - 1] : ""
              setCategoryFilter(picked || "all")
            }
          },
          {
            label: "User",
            options: userFilterOptions,
            // DataHeader keys selection by option.name, so map user UID <-> display name here.
            selectedValues:
              userFilter !== "all"
                ? [userFilterOptions.find((o) => o.id === userFilter)?.name || ""].filter(Boolean)
                : [],
            onSelectionChange: (values) => {
              const picked = values.length ? values[values.length - 1] : ""
              const opt = userFilterOptions.find((o) => o.name === picked)
              setUserFilter(opt?.id || "all")
            }
          }
        ]}
        sortOptions={[
          { value: "completedAt", label: "Completed Date" },
          { value: "title", label: "Checklist Title" },
          { value: "status", label: "Status" },
          { value: "score", label: "Score" },
          { value: "by", label: "Completed By" },
        ]}
        sortValue={sortBy}
        sortDirection={sortOrder}
        onSortChange={(value, direction) => {
          setSortBy(value as SortOption)
          setSortOrder(direction)
        }}
        onExportCSV={exportToCsv}
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2, mx: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Show loading state if initial load */}
      {loading && completions.length === 0 ? (
        <Box sx={{ p: 3, textAlign: "center" }}>
          <Typography>Loading checklist history...</Typography>
        </Box>
      ) : processedCompletions.length === 0 ? (
        <EmptyStateCard
          icon={AssignmentIcon}
          title="No checklist completions found"
          description="Try adjusting your search or filters."
        />
      ) : (
        <Stack spacing={1}>
          {visibleCompletions.map((completion, index) => {
            const checklist = getChecklistForCompletion(completion.checklistId)
            const checklistTitle = getChecklistTitleForCompletion(completion)
            const checklistCategory = checklist?.category || ""
            const checklistDescription = checklist?.description || ""
            const checklistScheduleType = getScheduleTypeLabel(checklist?.schedule?.type)
            const displayStatus = getDisplayStatus(completion)
            // Ensure we have a unique key - use completion.id if available, otherwise use index + timestamp
            const baseKey = completion.id || `completion-${index}-${completion.completedAt || Date.now()}`
            const uniqueKey = ensureUniqueKey(baseKey, 'completion', index)

            return (
              <Card
                key={uniqueKey}
                variant="outlined"
                sx={{ cursor: "pointer" }}
                onClick={() => {
                  setSelectedCompletion(completion)
                  setDetailsDialogOpen(true)
                }}
              >
                <CardContent sx={{ py: 0.75, "&:last-child": { pb: 0.75 } }}>
                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: {
                        xs: "1fr auto",
                        md: "minmax(420px, 2.2fr) minmax(260px, 1fr) 200px",
                      },
                      gap: 0.75,
                      alignItems: "center",
                    }}
                  >
                    {/* Column 1: Title/meta */}
                    <Box sx={{ minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center" }}>
                      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 0.75 }}>
                        <Typography variant="subtitle1" sx={{ mb: 0, fontWeight: 700, lineHeight: 1.2 }}>
                          {checklistTitle}
                        </Typography>
                        <Chip
                          size="small"
                          variant="outlined"
                          label={checklistCategory || "Uncategorised"}
                          sx={{
                            height: 22,
                            "& .MuiChip-label": {
                              px: 0.75,
                              fontSize: "0.7rem",
                              fontWeight: 800,
                              color: "text.secondary",
                            },
                          }}
                        />
                        {checklistScheduleType ? (
                          <Chip
                            size="small"
                            variant="outlined"
                            label={checklistScheduleType}
                            sx={{
                              height: 22,
                              "& .MuiChip-label": {
                                px: 0.75,
                                fontSize: "0.7rem",
                                fontWeight: 800,
                                color: "text.secondary",
                              },
                            }}
                          />
                        ) : null}
                      </Box>
                      {checklistDescription ? (
                        <Typography
                          variant="body2"
                          color="text.secondary"
                          sx={{
                            mb: 0.25,
                            whiteSpace: "normal",
                            overflowWrap: "anywhere",
                          }}
                        >
                          {checklistDescription}
                        </Typography>
                      ) : null}
                    </Box>

                    {/* Column 2: Schedule window */}
                    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Box
                        sx={{
                          display: "grid",
                          gridTemplateColumns: "auto auto",
                          rowGap: 0.35,
                          columnGap: 1,
                          width: "fit-content",
                          justifyItems: "center",
                        }}
                      >
                        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 800, textAlign: "right" }}>
                          Done
                        </Typography>
                        <Typography variant="caption" sx={{ color: "text.primary", fontWeight: 700, textAlign: "left" }}>
                          {formatDateTime(completion.completedAt)}
                        </Typography>

                        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 800, textAlign: "right" }}>
                          By
                        </Typography>
                        <Typography variant="caption" sx={{ color: "text.primary", fontWeight: 700, textAlign: "left" }}>
                          {getCompletedByLabel(completion.completedBy)}
                        </Typography>

                        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 800, textAlign: "right" }}>
                          Score
                        </Typography>
                        <Typography variant="caption" sx={{ color: "text.primary", fontWeight: 700, textAlign: "left" }}>
                          {typeof completion.completionScore === "number" ? `${completion.completionScore}%` : "—"}
                        </Typography>
                      </Box>
                    </Box>

                    {/* Column 3: Actions */}
                    <Box sx={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 0.5 }}>
                      <Chip
                        icon={getStatusIcon(displayStatus)}
                        label={displayStatus.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                        color={getStatusColor(displayStatus) as any}
                        size="medium"
                        sx={{
                          height: 32,
                          px: 1.25,
                          fontWeight: 800,
                          fontSize: "0.85rem",
                          "& .MuiChip-icon": { fontSize: 18 },
                        }}
                      />
                    </Box>
                  </Box>
                </CardContent>
              </Card>
            )
          })}
          {processedCompletions.length > visibleCount && (
            <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
              <Button variant="outlined" onClick={() => setVisibleCount((c) => c + 50)}>
                Load more ({processedCompletions.length - visibleCount} remaining)
              </Button>
            </Box>
          )}
        </Stack>
      )}

      {/* Details Modal */}
                        <CRUDModal
              open={detailsDialogOpen}
              onClose={(reason) => {
                setDetailsDialogOpen(false)
                if (isCrudModalHardDismiss(reason)) {
                  const __workspaceOnClose = (_reason?: unknown) => setDetailsDialogOpen(false)
                  if (typeof __workspaceOnClose === "function") {
                    __workspaceOnClose(reason)
                  }
                }
              }}
              workspaceFormShortcut={{
                crudEntity: "checklistHistoryModal1",
                crudMode: "view",
              }}
              title={selectedCompletion
            ? getChecklistTitleForCompletion(selectedCompletion)
            : ""}
              subtitle={selectedCompletion ? `Completed ${formatDateTime(selectedCompletion.completedAt)}` : undefined}
              mode="view"
              maxWidth="md"
              dialogSx={{ zIndex: 1500 }}
            >
        {selectedCompletion && (() => {
          const completionId = ensureUniqueKey(selectedCompletion.id, 'completion', selectedCompletion.completedAt)
          const dialogUniqueKey = completionId || `dialog-${selectedCompletion.completedAt || Date.now()}-${Math.random()}`
          return (
            <Box>
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", md: "repeat(4, minmax(0, 1fr))" },
                  gap: 1,
                  mb: 1,
                  alignItems: "start",
                }}
              >
                <Box key={ensureUniqueKey(`${dialogUniqueKey}-completed-by`, "dialog-completed-by")}>
                  <Typography variant="caption" color="text.secondary">Completed By</Typography>
                  <Typography variant="body2" sx={{ mt: 0.5 }}>
                    {getUserDisplayName(selectedCompletion.completedBy)}
                  </Typography>
                </Box>
                <Box key={ensureUniqueKey(`${dialogUniqueKey}-completed-date`, "dialog-completed-date")}>
                  <Typography variant="caption" color="text.secondary">Completed Date</Typography>
                  <Typography variant="body2" sx={{ mt: 0.5 }}>
                    {format(new Date(selectedCompletion.completedAt), "dd MMM yyyy")}
                  </Typography>
                </Box>
                <Box key={ensureUniqueKey(`${dialogUniqueKey}-completed-time`, "dialog-completed-time")}>
                  <Typography variant="caption" color="text.secondary">Completed Time</Typography>
                  <Typography variant="body2" sx={{ mt: 0.5 }}>
                    {format(new Date(selectedCompletion.completedAt), "HH:mm")}
                  </Typography>
                </Box>
                <Box key={ensureUniqueKey(`${dialogUniqueKey}-score`, "dialog-score")}>
                  <Typography variant="caption" color="text.secondary">Score</Typography>
                  <Typography variant="body2" sx={{ mt: 0.5 }}>
                    {selectedCompletion.completionScore || 0}%
                  </Typography>
                </Box>
              </Box>
              {selectedCompletion.overallNotes ? (
                <Box sx={{ mb: 1 }}>
                  <Typography variant="caption" color="text.secondary">Notes</Typography>
                  <Typography variant="body2" sx={{ mt: 0.5 }}>
                    {selectedCompletion.overallNotes}
                  </Typography>
                </Box>
              ) : null}
              {selectedCompletion.location ? (
                <Box sx={{ mb: 1 }}>
                  <Typography variant="caption" color="text.secondary">Location</Typography>
                  <Typography variant="body2" sx={{ mt: 0.5 }}>
                    {selectedCompletion.location.latitude.toFixed(6)}, {selectedCompletion.location.longitude.toFixed(6)}
                    {selectedCompletion.location.accuracy != null
                      ? ` (±${Math.round(selectedCompletion.location.accuracy)}m)`
                      : ""}
                  </Typography>
                </Box>
              ) : null}
              {Array.isArray(selectedCompletion.completionPhotos) && selectedCompletion.completionPhotos.length > 0 ? (
                <Box sx={{ mb: 1 }}>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
                    Completion photos
                  </Typography>
                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                    {selectedCompletion.completionPhotos.map((photo: string, idx: number) => (
                      <Box
                        key={`${photo}-${idx}`}
                        component="img"
                        src={photo}
                        alt={`Completion photo ${idx + 1}`}
                        sx={{ width: 96, height: 72, objectFit: "cover", borderRadius: 1, border: 1, borderColor: "divider" }}
                      />
                    ))}
                  </Box>
                </Box>
              ) : null}
              {selectedCompletion.signature?.trim() ? (
                <Box sx={{ mb: 1 }}>
                  <Typography variant="caption" color="text.secondary">Signature</Typography>
                  <Typography variant="body2" sx={{ mt: 0.5 }}>
                    {selectedCompletion.signature}
                  </Typography>
                </Box>
              ) : null}

              <Divider sx={{ my: 1.5 }} />

              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                Sections & Responses
              </Typography>
              {(() => {
                const checklist = getChecklistForCompletion(selectedCompletion.checklistId)
                const sections = checklist?.sections || []
                const responses: Record<string, ItemResponse> =
                  ((selectedCompletion.responses as any) || (selectedCompletion as any).fields || (selectedCompletion as any).items || {}) || {}

                const getResponseForItem = (itemId: string) => {
                  const direct = responses[itemId]
                  if (direct) return { responseId: itemId, response: direct }
                  const sanitised = itemId.replace(/[.#$\[\]/]/g, "_")
                  const sanitisedHit = responses[sanitised]
                  if (sanitisedHit) return { responseId: sanitised, response: sanitisedHit }
                  return null
                }

                const getLogEntriesForSection = (sectionItems: any[]) => {
                  for (const item of sectionItems) {
                    const id = String(item?.id || "")
                    if (!id) continue
                    const hit = getResponseForItem(id)
                    const value = hit?.response?.value
                    if (Array.isArray(value) && value.length > 0) return value
                    if (Array.isArray(value)) return value
                  }
                  return []
                }

                if (!checklist || sections.length === 0) {
                  return (
                    <Box sx={{ p: 1, border: 1, borderColor: "divider", borderRadius: 1 }}>
                      <Typography variant="body2" color="text.secondary">
                        Checklist definition not found (cannot render section structure). Showing raw responses instead.
                      </Typography>
                      <Box sx={{ mt: 1 }}>
                        {Object.entries(responses).map(([itemId, response], idx) => {
                          const typed = response as ItemResponse
                          if (typed.type === "multiple_entry" && Array.isArray(typed.value)) {
                            return (
                              <Box key={ensureUniqueKey(`${dialogUniqueKey}-${itemId}`, "dialog-logs", idx)} sx={{ mb: 1 }}>
                                {renderLogsSectionTable(
                                  { title: `Logs (${getItemTitleForId(itemId, typed)})`, items: [] },
                                  typed.value,
                                  dialogUniqueKey,
                                  idx,
                                )}
                              </Box>
                            )
                          }
                          return (
                            <Box key={ensureUniqueKey(`${dialogUniqueKey}-${itemId}`, "dialog-response", idx)} sx={{ mb: 0.5 }}>
                              {renderResponseCard(undefined, itemId, typed)}
                            </Box>
                          )
                        })}
                      </Box>
                    </Box>
                  )
                }

                return (
                  <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                    {sections
                      .slice()
                      .sort((a: any, b: any) => Number(a?.order ?? 0) - Number(b?.order ?? 0))
                      .map((section: any, sIdx: number) => {
                        const items = Array.isArray(section.items) ? section.items : []

                        if (isLogSection(section)) {
                          const entries = getLogEntriesForSection(items)
                          return renderLogsSectionTable(section, entries, dialogUniqueKey, sIdx)
                        }

                        const answeredCount = items.filter((it: any) => Boolean(getResponseForItem(String(it?.id || "")))).length

                        return (
                          <Accordion
                            key={ensureUniqueKey(`${dialogUniqueKey}-section-${section.id || section.title || sIdx}`, "dialog-section", sIdx)}
                            defaultExpanded={sIdx === 0}
                            disableGutters
                            elevation={0}
                            sx={{
                              border: 1,
                              borderColor: "divider",
                              borderRadius: 1,
                              "&:before": { display: "none" },
                            }}
                          >
                            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                              <Box sx={{ minWidth: 0, width: "100%", display: "flex", alignItems: "center", gap: 1 }}>
                                <Typography variant="subtitle2" sx={{ fontWeight: 800, minWidth: 0 }}>
                                  {section.title || `Section ${sIdx + 1}`}
                                </Typography>
                                <Box sx={{ flex: 1 }} />
                                <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>
                                  {answeredCount}/{items.length} answered
                                </Typography>
                              </Box>
                            </AccordionSummary>
                            <AccordionDetails sx={{ pt: 0 }}>
                              {section.description ? (
                                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                                  {section.description}
                                </Typography>
                              ) : null}

                              <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
                                {items
                                  .slice()
                                  .sort((a: any, b: any) => Number(a?.order ?? 0) - Number(b?.order ?? 0))
                                  .map((item: any, iIdx: number) => {
                                    const id = String(item?.id || "")
                                    const hit = id ? getResponseForItem(id) : null
                                    const fallback: ItemResponse = {
                                      itemId: id,
                                      type: (item?.type as any) || "text",
                                      value: undefined,
                                      completed: false,
                                    }

                                    if (hit?.response?.type === "multiple_entry") {
                                      return null
                                    }

                                    return (
                                      <Box
                                        key={ensureUniqueKey(`${dialogUniqueKey}-item-${id || iIdx}`, "dialog-item", iIdx)}
                                        sx={{ display: "flex", flexDirection: "column", gap: 0.35 }}
                                      >
                                        {renderResponseCard(
                                          checklist,
                                          hit?.responseId || id || `item-${iIdx}`,
                                          (hit?.response as ItemResponse) || fallback,
                                        )}
                                        {!hit ? (
                                          <Typography variant="caption" color="text.secondary" sx={{ ml: 0.25 }}>
                                            Not answered
                                          </Typography>
                                        ) : null}
                                      </Box>
                                    )
                                  })}
                              </Box>
                            </AccordionDetails>
                          </Accordion>
                        )
                      })}
                  </Box>
                )
              })()}
            </Box>
          )
        })()}
      </CRUDModal>
    </Box>
  )
}

export default ChecklistHistoryPage
