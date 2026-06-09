"use client"
import type React from "react"
import {
  Box,
  Typography,
  Card,
  CardContent,
  Button,
  Grid,
  Chip,
  Alert,
  useTheme,
} from "@mui/material"
import { alpha } from "@mui/material/styles"
import {
  PlayArrow as PlayArrowIcon,
  CheckCircle as CheckCircleIcon,
  Warning as WarningIcon,
  Schedule as ScheduleIcon,
  Assignment as AssignmentIcon,
  Close as CloseIcon,
  AccessTime as AccessTimeIcon,
} from "@mui/icons-material"
import { useState, useEffect, useCallback, useMemo, useRef } from "react"
import { useCompany, CompanyChecklist, ChecklistCompletion } from "../../../backend/context/CompanyContext"
import { useSettings } from "../../../backend/context/SettingsContext"
import ChecklistCompletionDialog from "../../components/company/ChecklistCompletion"
import DataHeader from "../../components/reusable/DataHeader"
import RequireCompanyContext from "../../components/global/RequireCompanyContext"
import EmptyStateCard from "../../components/reusable/EmptyStateCard"
import {
  checklistIdsEqual,
  getChecklistStatusForSite,
  getChecklistWindowForChecklist,
} from "../../../backend/utils/checklistUtils"
import { debugVerbose } from "../../../backend/utils/debugLog"

// Define filter types for checklists
type SortOption = "dueDate" | "priority" | "title" | "category"
type StatusFilter = "all" | "overdue" | "due" | "upcoming" | "completed" | "late" | "expired"

const STATUS_FILTER_OPTIONS: { id: StatusFilter; name: string }[] = [
  { id: "all", name: "All" },
  { id: "overdue", name: "Overdue" },
  { id: "due", name: "Due Today" },
  { id: "upcoming", name: "Upcoming" },
  { id: "completed", name: "Completed" },
  { id: "late", name: "Late" },
  { id: "expired", name: "Expired" },
]

const filterChecklistsByStatus = (
  checklists: CompanyChecklist[],
  completions: ChecklistCompletion[],
  status: string,
) => {
  return checklists.filter((c) => {
    const s = getChecklistStatusForSite(c, completions)
    return status === "all" || s === status
  })
}

const formatDate = (timestamp: number | Date) => {
  return new Date(timestamp).toLocaleDateString()
}

const formatDateTime = (timestamp: number | Date | undefined) => {
  if (!timestamp) return "N/A"
  return new Date(timestamp).toLocaleString()
}

export type MyChecklistPageProps = {
  mobileESSLayout?: boolean
}

const MyChecklistPage: React.FC<MyChecklistPageProps> = ({ mobileESSLayout = false }) => {
  const theme = useTheme()
  const { state: companyState, fetchChecklists, getChecklistCompletions } = useCompany()
  const { state: settingsState } = useSettings()

  const userId = settingsState.auth?.uid || ""

  // State management
  const [checklists, setChecklists] = useState<CompanyChecklist[]>([])
  const [completions, setCompletions] = useState<ChecklistCompletion[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [completionDialogOpen, setCompletionDialogOpen] = useState(false)
  const [selectedChecklist, setSelectedChecklist] = useState<CompanyChecklist | null>(null)

  // Search, filter and sort state
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [sortBy, setSortBy] = useState<SortOption>("dueDate")
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc")
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const loadGenerationRef = useRef(0)

  const loadData = useCallback(async () => {
    if (!companyState.companyID || !companyState.selectedSiteID || !userId) {
      return
    }

    const loadGen = ++loadGenerationRef.current

    try {
      setLoading(true)
      setError(null)

      // Use cache + IndexedDB (see CompanyContext.getChecklistCompletions). Force refresh only after submitting a completion.
      const [checklistsData, completionsData] = await Promise.all([
        fetchChecklists(),
        getChecklistCompletions(undefined, false),
      ])

      if (loadGen !== loadGenerationRef.current) return

      debugVerbose("MyChecklist: loaded", {
        checklistsCount: checklistsData?.length ?? 0,
        completionsCount: completionsData?.length ?? 0,
      })

      setChecklists(checklistsData || [])
      setCompletions(completionsData || [])
    } catch (err) {
      console.error("ERROR - MyChecklist: Error loading data:", err)
      setError("Failed to load checklists. Please try again.")
    } finally {
      setLoading(false)
    }
  }, [companyState.companyID, companyState.selectedSiteID, companyState.selectedSubsiteID, userId, fetchChecklists, getChecklistCompletions])

  useEffect(() => {
    loadData()
  }, [loadData])

  const getAssignedChecklists = useCallback((): CompanyChecklist[] => {
    if (!userId) {
      return []
    }

    return checklists.filter((checklist) => {
      // If global access is enabled, include all checklists
      if (checklist.isGlobalAccess) {
        return true
      }

      const assignments = checklist.assignedTo || []
      // const teamAssignments = checklist.assignedToTeams || []

      // Check if user is directly assigned
      if (assignments.includes(userId)) {
        return true
      }

      // Check if checklist is assigned to current site/subsite
      if (checklist.siteId && companyState.selectedSiteID && checklist.siteId === companyState.selectedSiteID) {
        return true
      }

      if (
        checklist.subsiteId &&
        companyState.selectedSubsiteID &&
        checklist.subsiteId === companyState.selectedSubsiteID
      ) {
        return true
      }

      return false
    })
  }, [checklists, userId, companyState.selectedSiteID, companyState.selectedSubsiteID])

  const assignedChecklists = getAssignedChecklists()

  const categoryFilterOptions = useMemo(
    () => [...new Set(assignedChecklists.map((c) => c.category || "General"))].map((cat) => ({ id: cat, name: cat })),
    [assignedChecklists],
  )
  
  // Use completions loaded directly from getChecklistCompletions() as the primary source.
  // Also merge in `companyState.checklistCompletions` so optimistic updates from
  // CompanyContext (e.g. immediately after creating a completion) are reflected even
  // if the local SWR fetch hasn't returned the new row yet.
  const normalizedCompletions = useMemo(() => {
    const seen = new Map<string, any>()
    const add = (c: any) => {
      if (!c) return
      const id = String(c?.id || "")
      if (!id) return
      const responses = c.responses || c.fields || c.items || {}
      const merged = {
        ...c,
        responses: typeof responses === "object" && responses !== null ? responses : {},
        status: c.status,
      }
      const prev = seen.get(id)
      if (!prev || Number(merged.completedAt || 0) >= Number(prev.completedAt || 0)) {
        seen.set(id, merged)
      }
    }
    ;(completions || []).forEach(add)
    ;(companyState.checklistCompletions || []).forEach(add)
    return Array.from(seen.values())
  }, [completions, companyState.checklistCompletions])
  
  // Site-scoped completions — any user's completion counts toward the current site's status.
  // `normalizedCompletions` is already scoped to the active company/site/subsite by CompanyContext.
  const siteCompletions = normalizedCompletions

  // Calculate stat cards using site-wide completions.
  const overdueChecklists = filterChecklistsByStatus(assignedChecklists, siteCompletions, "overdue")
  const dueChecklists = filterChecklistsByStatus(assignedChecklists, siteCompletions, "due")
  const upcomingChecklists = filterChecklistsByStatus(assignedChecklists, siteCompletions, "upcoming")
  const completedChecklists = filterChecklistsByStatus(assignedChecklists, siteCompletions, "completed")
  const lateChecklists = filterChecklistsByStatus(assignedChecklists, siteCompletions, "late")
  const expiredChecklists = filterChecklistsByStatus(assignedChecklists, siteCompletions, "expired")

  const handleStartChecklist = (checklist: CompanyChecklist) => {
    setSelectedChecklist(checklist)
    setCompletionDialogOpen(true)
  }

  const handleChecklistComplete = async (completion: ChecklistCompletion) => {
    loadGenerationRef.current += 1

    setCompletions((prev) => {
      const existingIndex = prev.findIndex((c) => c.id === completion.id)
      if (existingIndex >= 0) {
        const updated = [...prev]
        updated[existingIndex] = completion
        return updated
      }
      return [...prev, completion]
    })

    try {
      let completionsData = await getChecklistCompletions(undefined, true)
      if (!completionsData?.some((c) => c.id === completion.id)) {
        await new Promise((r) => setTimeout(r, 400))
        completionsData = await getChecklistCompletions(undefined, true)
      }
      const merged = [...(completionsData || [])]
      if (!merged.some((c) => c.id === completion.id)) {
        merged.push(completion)
      }
      setCompletions(merged)
      debugVerbose("MyChecklist: completion synced", { id: completion.id, total: merged.length })
    } catch (err) {
      console.error("MyChecklist: error reloading completions after complete:", err)
    }

    setCompletionDialogOpen(false)
    setSelectedChecklist(null)
  }


  const getStatusColor = (status: string) => {
    switch (status) {
      case "overdue":
        return "error"
      case "due":
        return "warning"
      case "upcoming":
        return "info"
      case "completed":
        return "success"
      case "late":
        return "warning"
      case "expired":
        return "error"
      default:
        return "default"
    }
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "overdue":
        return <WarningIcon />
      case "due":
        return <ScheduleIcon />
      case "upcoming":
        return <AssignmentIcon />
      case "completed":
        return <CheckCircleIcon />
      case "late":
        return <AccessTimeIcon />
      case "expired":
        return <CloseIcon />
      default:
        return <AssignmentIcon />
    }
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
      case "yearly":
        return "Yearly"
      default:
        return type ? String(type) : "—"
    }
  }

  const formatStatusLabel = (status: string) =>
    status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())

  const renderChecklistCard = (checklist: CompanyChecklist) => {
    const status = getChecklistStatusForSite(checklist, siteCompletions)
    const window = getChecklistWindowForChecklist(checklist)
    const statusLabel = formatStatusLabel(status)
    // "late" and "expired" are completion statuses (the checklist was already submitted,
    // just past the deadline) so the card should not be clickable in those states either.
    const isDoneOrPending =
      status === "completed" ||
      status === "upcoming" ||
      status === "late" ||
      status === "expired"
    const isActionable = !isDoneOrPending

    if (mobileESSLayout) {
      return (
        <Card
          key={checklist.id}
          variant="outlined"
          onClick={() => {
            if (!isActionable) return
            handleStartChecklist(checklist)
          }}
          role={isActionable ? "button" : undefined}
          tabIndex={isActionable ? 0 : -1}
          onKeyDown={(e) => {
            if (!isActionable) return
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault()
              handleStartChecklist(checklist)
            }
          }}
          sx={{
            borderRadius: 2,
            cursor: isActionable ? "pointer" : "default",
            transition: "box-shadow 0.15s, transform 0.15s",
            "&:active": isActionable ? { transform: "scale(0.99)" } : undefined,
            "&:focus-visible": isActionable
              ? { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 }
              : undefined,
          }}
        >
          <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
            <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1, mb: 1 }}>
              <Box sx={{ flex: 1, minWidth: 0, pr: 0.5 }}>
                <Typography
                  variant="subtitle1"
                  sx={{ fontWeight: 700, fontSize: "0.9375rem", lineHeight: 1.3, mb: 0.5 }}
                >
                  {checklist.title}
                </Typography>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                  <Chip
                    size="small"
                    variant="outlined"
                    label={checklist.category || "General"}
                    sx={{ height: 22, "& .MuiChip-label": { px: 0.75, fontSize: "0.7rem" } }}
                  />
                  <Chip
                    size="small"
                    variant="outlined"
                    label={getScheduleTypeLabel(checklist.schedule?.type)}
                    sx={{ height: 22, "& .MuiChip-label": { px: 0.75, fontSize: "0.7rem" } }}
                  />
                </Box>
              </Box>
              <Chip
                icon={getStatusIcon(status)}
                label={statusLabel}
                color={getStatusColor(status) as any}
                size="small"
                sx={{
                  flexShrink: 0,
                  height: 26,
                  fontWeight: 700,
                  fontSize: "0.7rem",
                  "& .MuiChip-icon": { fontSize: 16, ml: 0.5 },
                  "& .MuiChip-label": { px: 0.75 },
                }}
              />
            </Box>

            {checklist.description ? (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{
                  fontSize: "0.8125rem",
                  mb: 1,
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {checklist.description}
              </Typography>
            ) : null}

            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: "auto 1fr",
                columnGap: 1,
                rowGap: 0.35,
                fontSize: "0.75rem",
              }}
            >
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                Open
              </Typography>
              <Typography variant="caption" sx={{ fontWeight: 600 }}>
                {formatDateTime(window.openingAt)}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                Due
              </Typography>
              <Typography variant="caption" sx={{ fontWeight: 600 }}>
                {formatDateTime(window.closingAt)}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                Expire
              </Typography>
              <Typography variant="caption" sx={{ fontWeight: 600 }}>
                {window.expireAt ? formatDateTime(window.expireAt) : "—"}
              </Typography>
            </Box>
          </CardContent>
        </Card>
      )
    }

    return (
      <Card
        key={checklist.id}
        variant="outlined"
        onClick={() => {
          if (!isActionable) return
          handleStartChecklist(checklist)
        }}
        role={isActionable ? "button" : undefined}
        tabIndex={isActionable ? 0 : -1}
        onKeyDown={(e) => {
          if (!isActionable) return
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            handleStartChecklist(checklist)
          }
        }}
        sx={{
          mb: 0,
          cursor: isActionable ? "pointer" : "default",
          ...(mobileESSLayout ? { borderRadius: 2 } : {}),
          transition: "all 0.15s",
          "&:hover": isActionable ? { boxShadow: 1, transform: "translateY(-1px)" } : undefined,
          "&:focus-visible": isActionable
            ? {
                outline: "2px solid",
                outlineColor: "primary.main",
                outlineOffset: 2,
              }
            : undefined,
        }}
      >
        <CardContent sx={{ py: 0.75, "&:last-child": { pb: 0.75 } }}>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", md: "minmax(360px, 2.2fr) minmax(260px, 1fr) 160px" },
              gap: 1,
              alignItems: "center",
            }}
          >
            {/* Column 1: Title + compact meta */}
            <Box sx={{ minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center" }}>
              <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: 1.25, rowGap: 0.75 }}>
                <Typography
                  variant="subtitle1"
                  sx={{
                    mb: 0,
                    fontWeight: 700,
                    lineHeight: 1.2,
                    fontSize: { xs: "1.15rem", sm: "1.25rem" },
                    mr: { xs: 0, sm: 0.5 },
                  }}
                >
                  {checklist.title}
                </Typography>
                <Chip
                  size="small"
                  variant="outlined"
                  label={checklist.category || "General"}
                  sx={{
                    height: 22,
                    "& .MuiChip-label": {
                      px: 0.75,
                      fontSize: "0.9rem",
                      fontWeight: 800,
                      color: "text.secondary",
                    },
                  }}
                />
                <Chip
                  size="small"
                  variant="outlined"
                  label={getScheduleTypeLabel(checklist.schedule?.type)}
                  sx={{
                    height: 22,
                    "& .MuiChip-label": {
                      px: 0.75,
                      fontSize: "0.9rem",
                      fontWeight: 800,
                      color: "text.secondary",
                    },
                  }}
                />
              </Box>
              {checklist.description ? (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{
                    whiteSpace: "normal",
                    overflowWrap: "anywhere",
                    mt: 0.25,
                    fontSize: { xs: "1.05rem", sm: "1.1rem" },
                  }}
                >
                  {checklist.description}
                </Typography>
              ) : null}
            </Box>

            {/* Column 2: Open/Due/Expire */}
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
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontWeight: 800, textAlign: "right", fontSize: "0.95rem" }}
                >
                  Open
                </Typography>
                <Typography
                  variant="caption"
                  sx={{ color: "text.primary", fontWeight: 700, textAlign: "left", fontSize: "0.95rem" }}
                >
                  {formatDateTime(window.openingAt)}
                </Typography>

                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontWeight: 800, textAlign: "right", fontSize: "0.95rem" }}
                >
                  Due
                </Typography>
                <Typography
                  variant="caption"
                  sx={{ color: "text.primary", fontWeight: 700, textAlign: "left", fontSize: "0.95rem" }}
                >
                  {formatDateTime(window.closingAt)}
                </Typography>

                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontWeight: 800, textAlign: "right", fontSize: "0.95rem" }}
                >
                  Expire
                </Typography>
                <Typography
                  variant="caption"
                  sx={{ color: "text.primary", fontWeight: 700, textAlign: "left", fontSize: "0.95rem" }}
                >
                  {window.expireAt ? formatDateTime(window.expireAt) : "—"}
                </Typography>
              </Box>
            </Box>

            {/* Column 3: Status */}
            <Box sx={{ display: "flex", justifyContent: "flex-end", alignItems: "center", minWidth: 0 }}>
              <Box sx={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 0.5 }}>
                <Chip
                  icon={getStatusIcon(status)}
                  label={statusLabel}
                  color={getStatusColor(status) as any}
                  size="medium"
                  sx={{
                    height: 32,
                    px: 1.25,
                    fontWeight: 800,
                    fontSize: "1.05rem",
                    "& .MuiChip-icon": {
                      fontSize: 22,
                    },
                  }}
                />
              </Box>
            </Box>
          </Box>
        </CardContent>
      </Card>
    )
  }

  // No loading indicators — UI renders and fills as data arrives

  return (
    <RequireCompanyContext requireSite>
    <Box
      sx={{
        ...(mobileESSLayout
          ? {
              p: { xs: 1.5, sm: 2 },
              pb: { xs: 12, sm: 4 },
              maxWidth: "100%",
              overflowX: "hidden",
            }
          : { p: 0 }),
      }}
    >
      <DataHeader
        title={mobileESSLayout ? "My checklists" : undefined}
        mobileESSLayout={mobileESSLayout}
        filtersDropdown={mobileESSLayout}
        filtersButtonVariant={mobileESSLayout ? "icon" : "button"}
        showDateControls={false}
        showDateTypeSelector={false}
        searchTerm={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search checklists..."
        filters={[
          {
            label: "Status",
            options: STATUS_FILTER_OPTIONS,
            selectedValues:
              statusFilter !== "all"
                ? [STATUS_FILTER_OPTIONS.find((o) => o.id === statusFilter)?.name || ""].filter(Boolean)
                : [],
            onSelectionChange: (values) => {
              const picked = values.length ? values[values.length - 1] : "All"
              const opt = STATUS_FILTER_OPTIONS.find((o) => o.name === picked)
              setStatusFilter((opt?.id ?? "all") as StatusFilter)
            },
          },
          {
            label: "Category",
            options: categoryFilterOptions,
            selectedValues: categoryFilter !== "all" ? [categoryFilter] : [],
            onSelectionChange: (values) => {
              const picked = values.length ? values[values.length - 1] : ""
              setCategoryFilter(picked || "all")
            },
          },
        ]}
        {...(!mobileESSLayout && {
          filtersExpanded,
          onFiltersToggle: () => setFiltersExpanded(!filtersExpanded),
        })}
        sortOptions={[
          { value: "dueDate", label: "Due Date" },
          { value: "priority", label: "Priority" },
          { value: "title", label: "Title" },
          { value: "category", label: "Category" },
        ]}
        sortValue={sortBy}
        sortDirection={sortOrder}
        onSortChange={(value, direction) => {
          setSortBy(value as SortOption)
          setSortOrder(direction)
        }}
      />
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {!companyState.companyID || !companyState.selectedSiteID ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Please select a company and site to view your checklists.
        </Alert>
      ) : (
        <>
          {/* Filtered and Sorted Checklists */}
          <Box sx={{ display: "flex", flexDirection: "column", gap: mobileESSLayout ? 1.5 : 1 }}>
            {(() => {
              // Filter checklists based on search, status, category, and date range
              const filteredChecklists = assignedChecklists.filter((checklist) => {
                const matchesSearch =
                  searchQuery === "" ||
                  checklist.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                  (checklist.description && checklist.description.toLowerCase().includes(searchQuery.toLowerCase()))

                const checklistStatus = getChecklistStatusForSite(checklist, siteCompletions)
                const matchesStatus = statusFilter === "all" || checklistStatus === statusFilter

                const matchesCategory = categoryFilter === "all" || (checklist.category || "General") === categoryFilter

                // Date filtering removed: always show all assigned checklists for "now".
                return matchesSearch && matchesStatus && matchesCategory
              })

              // Sort checklists.
              // Group order: actionable items first (overdue -> due -> upcoming),
              // then completed, then already-submitted-but-late, then expired.
              const getStatusPriority = (status: string): number => {
                switch (status) {
                  case "overdue":
                    return 0
                  case "due":
                    return 1
                  case "upcoming":
                    return 2
                  case "completed":
                    return 3
                  case "late":
                    return 4
                  case "expired":
                    return 5
                  default:
                    return 6
                }
              }

              const dir = sortOrder === "asc" ? 1 : -1
              const compareByStatusThenDue = (a: CompanyChecklist, b: CompanyChecklist) => {
                const statusA = getChecklistStatusForSite(a, siteCompletions)
                const statusB = getChecklistStatusForSite(b, siteCompletions)
                const priorityA = getStatusPriority(statusA)
                const priorityB = getStatusPriority(statusB)
                if (priorityA !== priorityB) return (priorityA - priorityB) * dir
                const dueA = getChecklistWindowForChecklist(a).closingAt.getTime()
                const dueB = getChecklistWindowForChecklist(b).closingAt.getTime()
                return (dueA - dueB) * dir
              }

              if (sortBy === "title") {
                filteredChecklists.sort((a, b) => {
                  const statusCmp = compareByStatusThenDue(a, b)
                  if (statusCmp !== 0) return statusCmp
                  return a.title.localeCompare(b.title) * dir
                })
              } else if (sortBy === "category") {
                filteredChecklists.sort(
                  (a, b) => {
                    const statusCmp = compareByStatusThenDue(a, b)
                    if (statusCmp !== 0) return statusCmp
                    return (a.category || "General").localeCompare(b.category || "General") * dir
                  },
                )
              } else if (sortBy === "dueDate") {
                filteredChecklists.sort(compareByStatusThenDue)
              } else if (sortBy === "priority") {
                // Priority = status group first, then due date.
                filteredChecklists.sort(compareByStatusThenDue)
              } else {
                // Safe fallback: priority ordering
                filteredChecklists.sort(compareByStatusThenDue)
              }

              if (filteredChecklists.length === 0) {
                return (
                  <EmptyStateCard
                    icon={AssignmentIcon}
                    title="No checklists found"
                    description="Try adjusting your filters or search query"
                  />
                )
              }

              return filteredChecklists.map((checklist) => renderChecklistCard(checklist))
            })()}
          </Box>

          {/* Completion Dialog */}
          {selectedChecklist && (
            <ChecklistCompletionDialog
              open={completionDialogOpen}
              onClose={() => {
                setCompletionDialogOpen(false)
                setSelectedChecklist(null)
              }}
              checklist={selectedChecklist}
              onComplete={handleChecklistComplete}
            />
          )}

        </>
      )}
    </Box>
    </RequireCompanyContext>
  )
}

export default MyChecklistPage
