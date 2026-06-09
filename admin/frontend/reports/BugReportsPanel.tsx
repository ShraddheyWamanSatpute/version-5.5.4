import React from "react"
import { alpha } from "@mui/material/styles"
import { Box, Chip, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material"
import DataHeader from "../../../app/frontend/components/reusable/DataHeader"
import { adminSupabase } from "../../backend/services/Supabase"
import { themeConfig } from "../../../app/backend/context/AppTheme"
import {
  type BugReportRecord,
  type BugReportSeverity,
  type BugReportStatus,
} from "../../../app/backend/shared/BugReports"

const getSeverityColor = (severity: string) => {
  switch (severity) {
    case "critical":
      return "error"
    case "high":
      return "warning"
    case "medium":
      return "info"
    default:
      return "default"
  }
}

const getStatusColor = (status: string) => {
  switch (status) {
    case "resolved":
      return "success"
    case "reviewing":
      return "warning"
    default:
      return "default"
  }
}

const formatDateTime = (timestamp?: number) => {
  if (!timestamp) return "-"
  try {
    return new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(timestamp))
  } catch {
    return String(timestamp)
  }
}

const STATUS_DISPLAY: Record<BugReportStatus, string> = {
  new: "New",
  reviewing: "Reviewing",
  resolved: "Resolved",
}

const STATUS_FROM_DISPLAY: Record<string, BugReportStatus> = {
  New: "new",
  Reviewing: "reviewing",
  Resolved: "resolved",
}

const SEVERITY_DISPLAY: Record<BugReportSeverity, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
}

const SEVERITY_FROM_DISPLAY: Record<string, BugReportSeverity> = {
  Low: "low",
  Medium: "medium",
  High: "high",
  Critical: "critical",
}

type BugReportSortField = "createdAt" | "updatedAt" | "severity" | "status" | "title" | "companyName" | "reportedByName"
type BugReportGroupField = "none" | "status" | "severity" | "companyName" | "area"

const STATUS_SORT_ORDER: Record<BugReportStatus, number> = {
  new: 0,
  reviewing: 1,
  resolved: 2,
}

const SEVERITY_SORT_ORDER: Record<BugReportSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
}

const SORT_OPTIONS: Array<{ value: BugReportSortField; label: string }> = [
  { value: "createdAt", label: "Submitted" },
  { value: "updatedAt", label: "Last Updated" },
  { value: "severity", label: "Severity" },
  { value: "status", label: "Status" },
  { value: "title", label: "Report Title" },
  { value: "companyName", label: "Company" },
  { value: "reportedByName", label: "Reporter" },
]

const GROUP_BY_OPTIONS: Array<{ value: BugReportGroupField; label: string }> = [
  { value: "none", label: "No Grouping" },
  { value: "status", label: "Status" },
  { value: "severity", label: "Severity" },
  { value: "companyName", label: "Company" },
  { value: "area", label: "Area" },
]

/** PascalCase each token (split on spaces, underscores, hyphens, slashes). */
function toPascalCaseField(raw: string | undefined | null): string {
  const s = String(raw || "").trim()
  if (!s) return ""
  return s
    .split(/[\s_\-/]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join("")
}

function displayStatus(status: string | undefined): string {
  if (!status) return ""
  const k = status.toLowerCase() as BugReportStatus
  if (k in STATUS_DISPLAY) return STATUS_DISPLAY[k]
  return toPascalCaseField(status) || status
}

function displaySeverity(severity: string | undefined): string {
  if (!severity) return ""
  const k = severity.toLowerCase() as BugReportSeverity
  if (k in SEVERITY_DISPLAY) return SEVERITY_DISPLAY[k]
  return toPascalCaseField(severity) || severity
}

const compareText = (a: string | undefined, b: string | undefined) => String(a || "").localeCompare(String(b || ""))

const compareBugReports = (a: BugReportRecord, b: BugReportRecord, sortField: BugReportSortField) => {
  switch (sortField) {
    case "updatedAt":
      return Number(a.updatedAt || 0) - Number(b.updatedAt || 0)
    case "severity":
      return (SEVERITY_SORT_ORDER[a.severity] ?? 999) - (SEVERITY_SORT_ORDER[b.severity] ?? 999)
    case "status":
      return (STATUS_SORT_ORDER[a.status] ?? 999) - (STATUS_SORT_ORDER[b.status] ?? 999)
    case "title":
      return compareText(a.title, b.title)
    case "companyName":
      return compareText(a.companyName, b.companyName)
    case "reportedByName":
      return compareText(a.reportedByName, b.reportedByName)
    case "createdAt":
    default:
      return Number(a.createdAt || 0) - Number(b.createdAt || 0)
  }
}

const getFilterDisplayValue = (value: string | undefined, fallback: string) => {
  const normalized = String(value || "").trim()
  return normalized || fallback
}

const getReportAreaLabel = (report: BugReportRecord) => getFilterDisplayValue(toPascalCaseField(report.area), "General")
const getReportCompanyLabel = (report: BugReportRecord) => getFilterDisplayValue(report.companyName, "Unknown Company")
const getReportSiteLabel = (report: BugReportRecord) =>
  getFilterDisplayValue([report.siteName, report.subsiteName].filter(Boolean).join(" / "), "No Site Selected")
const getReportReporterLabel = (report: BugReportRecord) => getFilterDisplayValue(report.reportedByName, "Unknown Reporter")

const getGroupLabel = (report: BugReportRecord, groupBy: BugReportGroupField) => {
  switch (groupBy) {
    case "status":
      return displayStatus(report.status)
    case "severity":
      return displaySeverity(report.severity)
    case "companyName":
      return getReportCompanyLabel(report)
    case "area":
      return getReportAreaLabel(report)
    case "none":
    default:
      return "All Reports"
  }
}

const buildFilterOptions = (values: string[]) =>
  Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b))
    .map((value) => ({ id: value, name: value }))

type BugReportsPanelProps = {
  /** Use inside CRM/Ops tab scroll area (no nested section card). */
  embedded?: boolean
}

export default function BugReportsPanel({ embedded }: BugReportsPanelProps) {
  const [reports, setReports] = React.useState<BugReportRecord[]>([])
  const [searchTerm, setSearchTerm] = React.useState("")
  const [statusSelections, setStatusSelections] = React.useState<BugReportStatus[]>([])
  const [severitySelections, setSeveritySelections] = React.useState<BugReportSeverity[]>([])
  const [areaSelections, setAreaSelections] = React.useState<string[]>([])
  const [companySelections, setCompanySelections] = React.useState<string[]>([])
  const [siteSelections, setSiteSelections] = React.useState<string[]>([])
  const [reporterSelections, setReporterSelections] = React.useState<string[]>([])
  const [sortValue, setSortValue] = React.useState<BugReportSortField>("createdAt")
  const [sortDirection, setSortDirection] = React.useState<"asc" | "desc">("desc")
  const [groupByValue, setGroupByValue] = React.useState<BugReportGroupField>("none")
  const [filtersExpanded, setFiltersExpanded] = React.useState(false)

  React.useEffect(() => {
    const sb = adminSupabase()
    let unsubscribed = false

    const load = async () => {
      const { data, error } = await sb
        .from("bug_reports")
        .select("id, value, created_at, updated_at, company_id, site_id, subsite_id, severity, status, title, area, reported_by_uid, reported_by_name, reported_by_email, page_path, user_agent")
        .order("created_at", { ascending: false })
        .limit(2000)
      if (error) throw error
      const rows = (data || []).map((r: any) => {
        const value = r.value || {}
        return {
          id: r.id,
          ...r,
          ...value,
          companyId: value.companyId || r.company_id || undefined,
          siteId: value.siteId || r.site_id || undefined,
          subsiteId: value.subsiteId || r.subsite_id || undefined,
          createdAt: value.createdAt || r.created_at || undefined,
          updatedAt: value.updatedAt || r.updated_at || undefined,
          reportedByUid: value.reportedByUid || r.reported_by_uid || undefined,
          reportedByName: value.reportedByName || r.reported_by_name || undefined,
          reportedByEmail: value.reportedByEmail || r.reported_by_email || undefined,
          pagePath: value.pagePath || r.page_path || undefined,
          userAgent: value.userAgent || r.user_agent || undefined,
        }
      }) as BugReportRecord[]
      if (!unsubscribed) setReports(rows)
    }

    load().catch(() => {
      if (!unsubscribed) setReports([])
    })

    const channel = sb
      .channel("admin:bug_reports")
      .on("postgres_changes", { event: "*", schema: "public", table: "bug_reports" }, () => {
        load().catch(() => {})
      })
      .subscribe()

    return () => {
      unsubscribed = true
      sb.removeChannel(channel)
    }
  }, [])

  const areaOptions = React.useMemo(() => buildFilterOptions(reports.map(getReportAreaLabel)), [reports])
  const companyOptions = React.useMemo(() => buildFilterOptions(reports.map(getReportCompanyLabel)), [reports])
  const siteOptions = React.useMemo(() => buildFilterOptions(reports.map(getReportSiteLabel)), [reports])
  const reporterOptions = React.useMemo(() => buildFilterOptions(reports.map(getReportReporterLabel)), [reports])

  const visibleReports = React.useMemo(() => {
    let next = [...reports]

    if (statusSelections.length > 0) {
      next = next.filter((report) => statusSelections.includes(report.status))
    }

    if (severitySelections.length > 0) {
      next = next.filter((report) => severitySelections.includes(report.severity))
    }

    if (areaSelections.length > 0) {
      next = next.filter((report) => areaSelections.includes(getReportAreaLabel(report)))
    }

    if (companySelections.length > 0) {
      next = next.filter((report) => companySelections.includes(getReportCompanyLabel(report)))
    }

    if (siteSelections.length > 0) {
      next = next.filter((report) => siteSelections.includes(getReportSiteLabel(report)))
    }

    if (reporterSelections.length > 0) {
      next = next.filter((report) => reporterSelections.includes(getReportReporterLabel(report)))
    }

    if (searchTerm.trim()) {
      const query = searchTerm.trim().toLowerCase()
      next = next.filter((report) => {
        return (
          String(report.title || "").toLowerCase().includes(query) ||
          String(report.description || "").toLowerCase().includes(query) ||
          String(report.reportedByName || "").toLowerCase().includes(query) ||
          String(report.reportedByEmail || "").toLowerCase().includes(query) ||
          String(report.companyName || "").toLowerCase().includes(query) ||
          String(report.pagePath || "").toLowerCase().includes(query) ||
          String(report.expectedResult || "").toLowerCase().includes(query) ||
          String(report.actualResult || "").toLowerCase().includes(query) ||
          getReportAreaLabel(report).toLowerCase().includes(query) ||
          getReportSiteLabel(report).toLowerCase().includes(query)
        )
      })
    }

    const direction = sortDirection === "asc" ? 1 : -1
    return [...next].sort((a, b) => {
      const primary = compareBugReports(a, b, sortValue) * direction
      if (primary !== 0) return primary
      return compareBugReports(a, b, "createdAt") * -1
    })
  }, [
    areaSelections,
    companySelections,
    reporterSelections,
    reports,
    searchTerm,
    severitySelections,
    siteSelections,
    sortDirection,
    sortValue,
    statusSelections,
  ])

  const groupedReports = React.useMemo(() => {
    if (groupByValue === "none") {
      return [{ key: "all", label: "All Reports", reports: visibleReports }]
    }

    const groups = new Map<string, BugReportRecord[]>()
    visibleReports.forEach((report) => {
      const label = getGroupLabel(report, groupByValue)
      const existing = groups.get(label) || []
      existing.push(report)
      groups.set(label, existing)
    })

    return Array.from(groups.entries())
      .sort(([labelA], [labelB]) => labelA.localeCompare(labelB))
      .map(([label, groupReports]) => ({
        key: label,
        label,
        reports: groupReports,
      }))
  }, [groupByValue, visibleReports])

  const dataHeader = (
    <DataHeader
      showDateControls={false}
      showDateTypeSelector={false}
      searchTerm={searchTerm}
      onSearchChange={setSearchTerm}
      searchPlaceholder="Search title, description, reporter, company, area, site, page path..."
      groupByOptions={GROUP_BY_OPTIONS}
      groupByValue={groupByValue}
      onGroupByChange={(value) => setGroupByValue(value as BugReportGroupField)}
      sortOptions={SORT_OPTIONS}
      sortValue={sortValue}
      sortDirection={sortDirection}
      onSortChange={(value, direction) => {
        setSortValue(value as BugReportSortField)
        setSortDirection(direction)
      }}
      filtersExpanded={filtersExpanded}
      onFiltersToggle={() => setFiltersExpanded((v) => !v)}
      filters={[
        {
          label: "Status",
          options: [
            { id: "new", name: "New" },
            { id: "reviewing", name: "Reviewing" },
            { id: "resolved", name: "Resolved" },
          ],
          selectedValues: statusSelections.map((s) => STATUS_DISPLAY[s]),
          onSelectionChange: (values) =>
            setStatusSelections(
              values.map((v) => STATUS_FROM_DISPLAY[v]).filter((v): v is BugReportStatus => Boolean(v)),
            ),
        },
        {
          label: "Severity",
          options: [
            { id: "low", name: "Low" },
            { id: "medium", name: "Medium" },
            { id: "high", name: "High" },
            { id: "critical", name: "Critical" },
          ],
          selectedValues: severitySelections.map((s) => SEVERITY_DISPLAY[s]),
          onSelectionChange: (values) =>
            setSeveritySelections(
              values.map((v) => SEVERITY_FROM_DISPLAY[v]).filter((v): v is BugReportSeverity => Boolean(v)),
            ),
        },
        {
          label: "Area",
          options: areaOptions,
          selectedValues: areaSelections,
          onSelectionChange: setAreaSelections,
        },
        {
          label: "Company",
          options: companyOptions,
          selectedValues: companySelections,
          onSelectionChange: setCompanySelections,
        },
        {
          label: "Site",
          options: siteOptions,
          selectedValues: siteSelections,
          onSelectionChange: setSiteSelections,
        },
        {
          label: "Reporter",
          options: reporterOptions,
          selectedValues: reporterSelections,
          onSelectionChange: setReporterSelections,
        },
      ]}
    />
  )

  const body =
    visibleReports.length === 0 ? (
      <Box
        sx={{
          p: 3,
          textAlign: "center",
          color: "text.secondary",
        }}
      >
        <Typography variant="body1" fontWeight={600}>
          No bug reports found
        </Typography>
        <Typography variant="body2">Try adjusting the search, sort, or active filters.</Typography>
      </Box>
    ) : (
      <TableContainer component={Paper} elevation={0}>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell sx={{ fontWeight: 700 }}>Report</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>Severity</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>Location</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>Submitted</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {groupedReports.map((group) => (
              <React.Fragment key={group.key}>
                {groupByValue !== "none" ? (
                  <TableRow>
                    <TableCell colSpan={5} sx={{ bgcolor: alpha(themeConfig.brandColors.navy, 0.04) }}>
                      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                        <Typography variant="subtitle2" fontWeight={800}>
                          {group.label}
                        </Typography>
                        <Chip label={`${group.reports.length} report${group.reports.length === 1 ? "" : "s"}`} size="small" variant="outlined" />
                      </Stack>
                    </TableCell>
                  </TableRow>
                ) : null}
                {group.reports.map((report) => (
                  <TableRow key={report.id} hover>
                    <TableCell sx={{ minWidth: 360 }}>
                      <Stack spacing={0.75}>
                        <Typography variant="body2" fontWeight={700}>
                          {report.title}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {getReportAreaLabel(report)}
                          {report.pagePath ? ` | ${report.pagePath}` : ""}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {report.description}
                        </Typography>
                        {report.stepsToReproduce ? (
                          <Box
                            sx={{
                              p: 1,
                              borderRadius: 1.5,
                              bgcolor: alpha(themeConfig.brandColors.navy, 0.04),
                              border: "1px solid",
                              borderColor: alpha(themeConfig.brandColors.navy, 0.08),
                            }}
                          >
                            <Typography variant="caption" sx={{ fontWeight: 700, display: "block", mb: 0.5 }}>
                              Steps
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {report.stepsToReproduce}
                            </Typography>
                          </Box>
                        ) : null}
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Chip label={displaySeverity(report.severity)} size="small" color={getSeverityColor(report.severity) as any} />
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={displayStatus(report.status)}
                        size="small"
                        color={getStatusColor(report.status) as any}
                        variant={report.status === "new" ? "outlined" : "filled"}
                      />
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">{getReportCompanyLabel(report)}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {getReportSiteLabel(report)}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                        {getReportReporterLabel(report)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">{formatDateTime(report.createdAt)}</Typography>
                    </TableCell>
                  </TableRow>
                ))}
              </React.Fragment>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    )

  if (embedded) {
    return (
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        {dataHeader}
        <Box
          sx={{
            flex: 1,
            minHeight: 0,
            overflow: "auto",
            px: { xs: 2, md: 2.5 },
            pb: 2,
            pt: 0,
          }}
        >
          {body}
        </Box>
      </Box>
    )
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, overflow: "hidden" }}>
      {dataHeader}
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflow: "auto",
          px: { xs: 2, md: 2.5 },
          pb: 2,
          pt: 0,
        }}
      >
        {body}
      </Box>
    </Box>
  )
}
