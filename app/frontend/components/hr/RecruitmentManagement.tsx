"use client"
import { useLocation } from "react-router-dom"

import { themeConfig } from "../../../theme/AppTheme";
import { alpha } from "@mui/material/styles";
import type React from "react"
import { useMemo, useRef, useState, type RefObject } from "react"
import { Box, Button, Chip, Grid, IconButton, Tooltip, Typography } from "@mui/material"
import {
  Work as WorkIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
} from "@mui/icons-material"
// Company state is now handled through HRContext
import { useHR } from "../../../backend/context/HRContext"
import CRUDModal, {
  isCrudModalHardDismiss,
  removeWorkspaceFormDraft,
  type CRUDModalFormRef,
} from "../reusable/CRUDModal"
import DataHeader from "../reusable/DataHeader"
import EmptyStateCard from "../reusable/EmptyStateCard"
import RecruitmentCRUDForm, { type RecruitmentCRUDFormHandle } from "./forms/RecruitmentCRUDForm"
import { usePermission } from "../../hooks/usePermission"
// Functions now accessed through HRContext
import type { Candidate, ATSPipeline, Department, JobPosting } from "../../../backend/interfaces/HRs"
import { toPascalCaseWords } from "../../utils/notificationLabels"

type JobWithDeptFields = JobPosting & { departmentId?: string; departmentID?: string }

const formatJobStatus = (status: string | undefined) =>
  toPascalCaseWords(String(status || "").replace(/_/g, " ")) || "—"

const resolveJobDepartmentName = (
  job: JobWithDeptFields,
  departments: Department[],
): string => {
  const deptId = String(job.departmentId || job.departmentID || "").trim()
  const deptField = String(job.department || "").trim()

  if (deptId) {
    const byId = departments.find((d) => d.id === deptId)
    if (byId?.name) return byId.name
  }

  if (deptField) {
    const byId = departments.find((d) => d.id === deptField)
    if (byId?.name) return byId.name
    const byName = departments.find((d) => d.name === deptField)
    if (byName?.name) return byName.name
    if (!deptId || deptField !== deptId) return deptField
  }

  return ""
}

const resolveJobDepartmentId = (
  job: JobWithDeptFields,
  departments: Department[],
): string => {
  const deptId = String(job.departmentId || job.departmentID || "").trim()
  if (deptId && departments.some((d) => d.id === deptId)) return deptId

  const deptField = String(job.department || "").trim()
  if (deptField) {
    const byId = departments.find((d) => d.id === deptField)
    if (byId?.id) return byId.id
    const byName = departments.find((d) => d.name === deptField)
    if (byName?.id) return byName.id
    return deptField
  }

  return deptId
}

const jobCardSx = {
  bgcolor: themeConfig.brandColors.offWhite,
  border: `1px solid ${alpha(themeConfig.brandColors.navy, 0.12)}`,
  borderRadius: 1,
  p: 1.5,
  height: "100%",
  display: "flex",
  flexDirection: "column",
  boxShadow: "none",
  transition: "border-color 0.15s ease",
  "&:hover": {
    borderColor: alpha(themeConfig.brandColors.navy, 0.28),
  },
} as const

const defaultPipeline: ATSPipeline = {
  id: "default",
  name: "Default Pipeline",
  stages: [
    { id: "applied", name: "Applied", order: 1, color: "#90caf9", isRequired: true, actions: [] },
    { id: "screening", name: "Screening", order: 2, color: "#a5d6a7", isRequired: false, actions: [] },
    { id: "interview", name: "Interview", order: 3, color: "#fff59d", isRequired: false, actions: [] },
    { id: "offer", name: "Offer", order: 4, color: "#ffcc80", isRequired: false, actions: [] },
    { id: "hired", name: "Hired", order: 5, color: "#ce93d8", isRequired: false, actions: [] },
  ],
  isDefault: true,
  createdAt: Date.now(),
}

const RecruitmentManagement: React.FC = () => {
  const location = useLocation()
  // Company state is now handled through HRContext
  const { state: hrState, refreshJobs, refreshCandidates, addJob, updateJob, deleteJob } = useHR()
  const { canEdit, canDelete } = usePermission()
  const canMutate = canEdit("hr", "recruitment")
  const canRemove = canDelete("hr", "recruitment")
  const [tab, setTab] = useState(0)
  // Use jobs and candidates from HR context state instead of local state
  const jobs = hrState.jobs || []
  const candidates = hrState.candidates || []
  const [pipeline] = useState<ATSPipeline>(defaultPipeline)
  // New CRUD Modal state
  const [recruitmentCRUDModalOpen, setRecruitmentCRUDModalOpen] = useState(false)
  const [selectedJobForCRUD, setSelectedJobForCRUD] = useState<JobPosting | null>(null)
  const [crudMode, setCrudMode] = useState<'create' | 'edit' | 'view'>('create')
  const recruitmentCRUDFormRef = useRef<RecruitmentCRUDFormHandle | null>(null)

  // Search and filter state - moved to top to avoid initialization issues
  const [searchTerm, setSearchTerm] = useState('')
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [statusFilter, setStatusFilter] = useState<string[]>([])
  const [departmentFilter, setDepartmentFilter] = useState<string[]>([])
  const [sortBy, setSortBy] = useState<string>("postedDate")
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>("desc")

  // Data is loaded centrally by HRContext on HR entry.
  // Avoid fetching-on-navigation here; use explicit refresh actions instead.


  // CRUD Modal handlers
  const handleOpenRecruitmentCRUD = (job: JobPosting | null = null, mode: 'create' | 'edit' | 'view' = 'create') => {
    if ((mode === "create" || mode === "edit") && !canMutate) return
    setSelectedJobForCRUD(job)
    setCrudMode(mode)
    setRecruitmentCRUDModalOpen(true)
  }

  const handleCloseRecruitmentCRUD = () => {
    setRecruitmentCRUDModalOpen(false)
    setSelectedJobForCRUD(null)
    setCrudMode('create')
  }

  const handleSaveRecruitmentCRUD = async (jobData: any) => {
    if (!canMutate) return
    const { type: formType, ...jobRest } = jobData
    const deptName = String(jobData.department || "").trim()
    const deptMatch = (hrState.departments || []).find(
      (d) => d.name === deptName || d.id === deptName,
    )
    const normalized = {
      ...jobRest,
      department: deptMatch?.name || deptName,
      ...(deptMatch?.id ? { departmentId: deptMatch.id } : {}),
      employmentType: jobData.employmentType ?? formType ?? "full_time",
      hiringManager: jobData.hiringManager ?? selectedJobForCRUD?.hiringManager ?? "",
      postedDate:
        crudMode === "edit" && selectedJobForCRUD?.postedDate
          ? selectedJobForCRUD.postedDate
          : typeof jobData.postedDate === "number" && !Number.isNaN(jobData.postedDate)
            ? jobData.postedDate
            : Date.now(),
    }
    try {
      if (crudMode === 'create') {
        await addJob(normalized as Omit<JobPosting, "id">)
        // Refresh data in background without blocking UI
        refreshJobs().catch(err => console.error("Background refresh error:", err))
      } else if (crudMode === 'edit' && selectedJobForCRUD) {
        await updateJob(selectedJobForCRUD.id, {
          ...selectedJobForCRUD,
          ...normalized,
        } as Partial<JobPosting>)
        refreshJobs().catch(err => console.error("Background refresh error:", err))
      }
      handleCloseRecruitmentCRUD()
    } catch (error) {
      console.error("Error saving job:", error)
    }
  }

  const handleDeleteJob = async (job: JobPosting) => {
    if (!canRemove || !job.id) return
    if (!window.confirm(`Delete job posting "${job.title}"? This cannot be undone.`)) return
    try {
      await deleteJob(job.id)
      refreshJobs().catch((err) => console.error("Background refresh error:", err))
    } catch (error) {
      console.error("Error deleting job:", error)
    }
  }

  const departments = hrState.departments || []

  // Filter and sort jobs
  const filteredJobs = useMemo(() => {
    let filtered = jobs.filter((job) => {
      const jobDeptName = resolveJobDepartmentName(job as JobWithDeptFields, departments)
      const jobDeptId = resolveJobDepartmentId(job as JobWithDeptFields, departments)
      const search = searchTerm.toLowerCase()

      const matchesSearch = 
        searchTerm === "" ||
        job.title.toLowerCase().includes(search) ||
        job.description.toLowerCase().includes(search) ||
        jobDeptName.toLowerCase().includes(search) ||
        (job.location || "").toLowerCase().includes(search)

      const matchesStatus = 
        statusFilter.length === 0 || 
        statusFilter.includes(job.status?.toLowerCase() || "")

      const matchesDepartment = 
        departmentFilter.length === 0 || 
        departmentFilter.includes(jobDeptId) ||
        departmentFilter.includes(jobDeptName)

      return matchesSearch && matchesStatus && matchesDepartment
    })

    // Sort the filtered jobs
    filtered.sort((a, b) => {
      let aValue, bValue
      
      switch (sortBy) {
        case "title":
          aValue = a.title?.toLowerCase() || ""
          bValue = b.title?.toLowerCase() || ""
          break
        case "department":
          aValue = resolveJobDepartmentName(a as JobWithDeptFields, departments).toLowerCase()
          bValue = resolveJobDepartmentName(b as JobWithDeptFields, departments).toLowerCase()
          break
        case "status":
          aValue = a.status?.toLowerCase() || ""
          bValue = b.status?.toLowerCase() || ""
          break
        case "salaryRange.min":
          aValue = a.salaryRange?.min || 0
          bValue = b.salaryRange?.min || 0
          break
        case "postedDate":
        default:
          aValue = a.postedDate ? new Date(a.postedDate).getTime() : 0
          bValue = b.postedDate ? new Date(b.postedDate).getTime() : 0
          break
      }

      if (typeof aValue === "string" && typeof bValue === "string") {
        return sortDirection === "asc" 
          ? aValue.localeCompare(bValue)
          : bValue.localeCompare(aValue)
      } else {
        return sortDirection === "asc" 
          ? (aValue as number) - (bValue as number)
          : (bValue as number) - (aValue as number)
      }
    })

    return filtered
  }, [jobs, departments, searchTerm, statusFilter, departmentFilter, sortBy, sortDirection])

  const handleExportCSV = () => {
    const headers = [
      "Title",
      "Department",
      "Location",
      "Employment Type",
      "Status",
      "Salary Min",
      "Salary Max",
      "Currency",
      "Posted Date",
      "Hiring Manager",
    ]
    const csvContent = [
      headers.join(","),
      ...filteredJobs.map((job) =>
        [
          `"${job.title}"`,
          `"${resolveJobDepartmentName(job as JobWithDeptFields, departments)}"`,
          `"${job.location}"`,
          job.employmentType || "",
          formatJobStatus(job.status),
          job.salaryRange?.min?.toString() || "",
          job.salaryRange?.max?.toString() || "",
          job.salaryRange?.currency || "",
          job.postedDate ? new Date(job.postedDate).toISOString().split('T')[0] : "",
          `"${job.hiringManager || ""}"`,
        ].join(","),
      ),
    ].join("\n")

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const link = document.createElement("a")
    const url = URL.createObjectURL(blob)
    link.setAttribute("href", url)
    link.setAttribute("download", `job_postings_${new Date().toISOString().split("T")[0]}.csv`)
    link.style.visibility = "hidden"
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // DataHeader configuration
  const filters = [
    {
      label: "Status",
      options: [
        { id: "draft", name: "Draft", color: "#9e9e9e" },
        { id: "published", name: "Published", color: "#4caf50" },
        { id: "closed", name: "Closed", color: "#f44336" },
        { id: "paused", name: "Paused", color: "#ff9800" },
      ],
      selectedValues: statusFilter,
      onSelectionChange: setStatusFilter,
    },
    {
      label: "Department",
      options: (hrState.departments || []).map(dept => ({ 
        id: dept.id, 
        name: dept.name,
        color: "#2196f3"
      })),
      selectedValues: departmentFilter,
      onSelectionChange: setDepartmentFilter,
    },
  ]

  const sortOptions = [
    { value: "postedDate", label: "Posted Date" },
    { value: "title", label: "Title" },
    { value: "department", label: "Department" },
    { value: "status", label: "Status" },
    { value: "salaryRange.min", label: "Salary (Low to High)" },
  ]

  // DataHeader handlers
  const handleSortChange = (value: string, direction: "asc" | "desc") => {
    setSortBy(value)
    setSortDirection(direction)
  }


  const stageToCandidates = useMemo(() => {
    const map: Record<string, Candidate[]> = {}
    pipeline.stages.forEach((s) => (map[s.id] = []))
    candidates.forEach((c) => {
      const s = c.status?.toLowerCase().replace(" ", "_") || "applied"
      if (!map[s]) map[s] = []
      map[s].push(c)
    })
    return map
  }, [candidates, pipeline.stages])

  return (
    <Box>
      <DataHeader
        onCreateNew={() => handleOpenRecruitmentCRUD(null, 'create')}
        onExportCSV={handleExportCSV}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search job postings..."
        showDateControls={false}
        filters={filters}
        filtersExpanded={filtersExpanded}
        onFiltersToggle={() => setFiltersExpanded(!filtersExpanded)}
        sortOptions={sortOptions}
        sortValue={sortBy}
        sortDirection={sortDirection}
        onSortChange={handleSortChange}
        createDisabled={!canMutate}
        createDisabledTooltip="You don't have permission to create or edit recruitment."
        additionalControls={
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Button
              variant={tab === 0 ? "contained" : "outlined"}
              size="small"
              onClick={() => setTab(0)}
              sx={
                tab === 0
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
              Jobs ({filteredJobs.length})
            </Button>
            <Button
              variant={tab === 1 ? "contained" : "outlined"}
              size="small"
              onClick={() => setTab(1)}
              sx={
                tab === 1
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
              Pipeline ({candidates.length})
            </Button>
          </Box>
        }
      />

      {tab === 0 && (
        <Box sx={{ width: "100%", pt: 2 }}>
          {filteredJobs.length === 0 ? (
            <EmptyStateCard
              icon={WorkIcon}
              title={jobs.length === 0 ? "No job postings" : "No job postings match your filters"}
              description={
                jobs.length === 0
                  ? "Create a job posting to start recruiting."
                  : "Try adjusting your search or filters."
              }
              cardSx={{ maxWidth: 560, mx: "auto", boxShadow: "none" }}
              contentSx={{ py: 2 }}
            />
          ) : (
            <Grid container spacing={1.5}>
              {filteredJobs.map((j) => {
                const departmentName = resolveJobDepartmentName(j as JobWithDeptFields, departments)
                const meta = [departmentName, j.location].filter(Boolean).join(" • ")
                return (
                  <Grid item xs={12} sm={6} md={4} key={j.id}>
                    <Box sx={jobCardSx}>
                      <Box
                        sx={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                          gap: 1,
                          mb: 0.5,
                        }}
                      >
                        <Typography
                          variant="subtitle2"
                          sx={{
                            fontWeight: 600,
                            color: themeConfig.brandColors.navy,
                            lineHeight: 1.3,
                            flex: 1,
                            minWidth: 0,
                            cursor: "pointer",
                          }}
                          onClick={() => handleOpenRecruitmentCRUD(j, "view")}
                        >
                          {j.title}
                        </Typography>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 0.25, flexShrink: 0 }}>
                          <Chip
                            size="small"
                            label={formatJobStatus(j.status)}
                            sx={{
                              height: 22,
                              fontSize: "0.7rem",
                              bgcolor: alpha(themeConfig.brandColors.navy, 0.08),
                              color: themeConfig.brandColors.navy,
                              border: `1px solid ${alpha(themeConfig.brandColors.navy, 0.16)}`,
                            }}
                          />
                          <Tooltip title={canMutate ? "Edit" : "No permission to edit"}>
                            <span>
                              <IconButton
                                size="small"
                                color="primary"
                                disabled={!canMutate}
                                aria-label={`Edit ${j.title}`}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleOpenRecruitmentCRUD(j, "edit")
                                }}
                              >
                                <EditIcon fontSize="small" />
                              </IconButton>
                            </span>
                          </Tooltip>
                          <Tooltip title={canRemove ? "Delete" : "No permission to delete"}>
                            <span>
                              <IconButton
                                size="small"
                                color="error"
                                disabled={!canRemove}
                                aria-label={`Delete ${j.title}`}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  void handleDeleteJob(j)
                                }}
                              >
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            </span>
                          </Tooltip>
                        </Box>
                      </Box>
                      {meta ? (
                        <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.75 }}>
                          {meta}
                        </Typography>
                      ) : null}
                      {j.description ? (
                        <Typography
                          variant="body2"
                          color="text.secondary"
                          sx={{
                            fontSize: "0.8125rem",
                            mb: 0.5,
                            display: "-webkit-box",
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: "vertical",
                            overflow: "hidden",
                          }}
                        >
                          {j.description}
                        </Typography>
                      ) : null}
                      <Typography variant="caption" color="text.secondary" sx={{ mt: "auto", pt: 0.5 }}>
                        Salary: £{j.salaryRange?.min ?? 0} – £{j.salaryRange?.max ?? 0}
                        {j.salaryRange?.currency ? ` ${j.salaryRange.currency}` : ""}
                      </Typography>
                    </Box>
                  </Grid>
                )
              })}
            </Grid>
          )}
        </Box>
      )}

      {tab === 1 && (
        <Box sx={{ width: "100%", pt: 2 }}>
          <Box
            sx={{
              display: "flex",
              alignItems: "stretch",
              width: "100%",
              overflowX: "auto",
              bgcolor: themeConfig.brandColors.offWhite,
              borderRadius: 1,
            }}
          >
            {pipeline.stages
              .sort((a, b) => a.order - b.order)
              .map((stage, stageIndex, stages) => (
                <Box
                  key={stage.id}
                  sx={{
                    flex: 1,
                    minWidth: { xs: 200, sm: 140 },
                    px: 1.5,
                    py: 1.25,
                    display: "flex",
                    flexDirection: "column",
                    borderRight:
                      stageIndex < stages.length - 1
                        ? `1px solid ${alpha(themeConfig.brandColors.navy, 0.12)}`
                        : "none",
                  }}
                >
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
                    <Box
                      sx={{
                        width: 4,
                        height: 16,
                        borderRadius: 1,
                        bgcolor: stage.color,
                        flexShrink: 0,
                      }}
                    />
                    <Typography
                      variant="subtitle2"
                      sx={{ fontWeight: 600, color: themeConfig.brandColors.navy }}
                    >
                      {stage.name}
                    </Typography>
                  </Box>
                  <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, flex: 1 }}>
                    {(stageToCandidates[stage.id] || []).map((c) => (
                      <Box
                        component="li"
                        key={c.id}
                        sx={{
                          py: 0.75,
                          borderTop: `1px solid ${alpha(themeConfig.brandColors.navy, 0.08)}`,
                          "&:first-of-type": { borderTop: 0, pt: 0 },
                        }}
                      >
                        <Typography variant="body2" fontWeight={600} sx={{ fontSize: "0.8125rem" }}>
                          {c.firstName} {c.lastName}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" display="block">
                          {c.email}
                          {c.phone ? ` • ${c.phone}` : ""}
                        </Typography>
                      </Box>
                    ))}
                  </Box>
                  {(!stageToCandidates[stage.id] || stageToCandidates[stage.id].length === 0) && (
                    <Typography variant="caption" color="text.secondary" sx={{ mt: "auto" }}>
                      No candidates
                    </Typography>
                  )}
                </Box>
              ))}
          </Box>
        </Box>
      )}

      {/* CRUD Modal */}
      <CRUDModal
        open={recruitmentCRUDModalOpen}
        onClose={(reason) => {
          setRecruitmentCRUDModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            const __workspaceOnClose = handleCloseRecruitmentCRUD
            if (typeof __workspaceOnClose === "function") {
              __workspaceOnClose(reason)
            }
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "recruitmentManagementModal1",
          crudMode,
          id: selectedJobForCRUD?.id,
          itemLabel: selectedJobForCRUD?.title,
        }}
        title={
          crudMode === "create"
            ? "Add job posting"
            : crudMode === "edit"
              ? "Edit job posting"
              : "View job posting"
        }
        subtitle={selectedJobForCRUD?.title || undefined}
        icon={<WorkIcon sx={{ color: "inherit" }} />}
        mode={crudMode}
        maxWidth="lg"
        formRef={recruitmentCRUDFormRef as RefObject<CRUDModalFormRef | null>}
        hideSaveButton={crudMode === "view"}
        onEdit={() => setCrudMode("edit")}
        onSave={
          crudMode !== "view"
            ? () => void recruitmentCRUDFormRef.current?.submit()
            : undefined
        }
        disabled={(crudMode === "create" || crudMode === "edit") && !canMutate}
      >
        <RecruitmentCRUDForm
          key={selectedJobForCRUD?.id ?? "new"}
          ref={recruitmentCRUDFormRef}
          jobPosting={selectedJobForCRUD as any}
          mode={crudMode}
          onSave={handleSaveRecruitmentCRUD}
        />
      </CRUDModal>
    </Box>
  )
}

export default RecruitmentManagement


