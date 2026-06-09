"use client"
import { useLocation } from "react-router-dom"

import { themeConfig } from "../../../theme/AppTheme";
import { alpha } from "@mui/material/styles";
import React, { useState, useEffect, useRef, useMemo, type RefObject } from "react"
import {
  Box,
  Typography,
  Paper,
  Grid,
  Card,
  CardContent,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Chip,
  Alert,
  Snackbar,
} from "@mui/material"
import {
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  AssignmentInd as AssignmentIndIcon,
} from "@mui/icons-material"
import { useHR } from "../../../backend/context/HRContext"
import CRUDModal, {
  isCrudModalHardDismiss,
  removeWorkspaceFormDraft,
  type CRUDModalFormRef,
} from "../reusable/CRUDModal"
import DataHeader from "../reusable/DataHeader"
import BenefitsCRUDForm, { type BenefitsCRUDFormHandle } from "./forms/BenefitsCRUDForm"
import BenefitEnrollmentCRUDForm, {
  type BenefitEnrollmentCRUDFormHandle,
} from "./forms/BenefitEnrollmentCRUDForm"
import { usePermission } from "../../hooks/usePermission"
import EmptyStateCard from "../reusable/EmptyStateCard"
// Company state is now handled through HRContext
import type { Benefit, EmployeeBenefit } from "../../../backend/interfaces/HRs"


const BenefitsManagement: React.FC = () => {
  const location = useLocation()
  const { state: hrState, fetchBenefits, fetchEmployeeBenefits, createBenefit, updateBenefit, deleteBenefit, assignBenefitToEmployee, updateEmployeeBenefit, removeEmployeeBenefit } = useHR()
  const { canEdit, canDelete } = usePermission()
  const canMutate = canEdit("hr", "benefits")
  const canRemove = canDelete("hr", "benefits")
  // Company state is now handled through HRContext

  // State
  const [tabValue, setTabValue] = useState(0)
  const [enrollmentStatusFilter, setEnrollmentStatusFilter] = useState<string[]>([])
  // Use benefits and employee benefits from HR context state instead of local state
  const benefits = hrState.benefits || []
  const employeeBenefits = hrState.employeeBenefits || []
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notification, setNotification] = useState<{ message: string; type: "success" | "error" } | null>(null)

  // Benefit package CRUD Modal state
  const [benefitsCRUDModalOpen, setBenefitsCRUDModalOpen] = useState(false)
  const [selectedBenefitForCRUD, setSelectedBenefitForCRUD] = useState<Benefit | null>(null)
  const [crudMode, setCrudMode] = useState<"create" | "edit" | "view">("create")
  const benefitsCRUDFormRef = useRef<BenefitsCRUDFormHandle | null>(null)

  // Enrollment CRUD Modal state
  const [enrollmentCRUDModalOpen, setEnrollmentCRUDModalOpen] = useState(false)
  const [selectedEnrollmentForCRUD, setSelectedEnrollmentForCRUD] = useState<EmployeeBenefit | null>(null)
  const [enrollmentCrudMode, setEnrollmentCrudMode] = useState<"create" | "edit" | "view">("create")
  const enrollmentCRUDFormRef = useRef<BenefitEnrollmentCRUDFormHandle | null>(null)

  // DataHeader state
  const [searchTerm, setSearchTerm] = useState("")
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [categoryFilter, setCategoryFilter] = useState<string[]>([])
  const [statusFilter, setStatusFilter] = useState<string[]>([])
  const [sortBy, setSortBy] = useState<string>("name")
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>("asc")

  // DataHeader configuration
  const filters = [
    {
      label: "Category",
      options: [
        { id: "health", name: "Health", color: "#4caf50" },
        { id: "dental", name: "Dental", color: "#2196f3" },
        { id: "vision", name: "Vision", color: themeConfig.colors.primary.light },
        { id: "retirement", name: "Retirement", color: "#ff9800" },
        { id: "life", name: "Life Insurance", color: "#f44336" },
        { id: "disability", name: "Disability", color: "#795548" },
        { id: "other", name: "Other", color: "#607d8b" },
      ],
      selectedValues: categoryFilter,
      onSelectionChange: setCategoryFilter,
    },
    {
      label: "Status",
      options: [
        { id: "active", name: "Active", color: "#4caf50" },
        { id: "inactive", name: "Inactive", color: "#9e9e9e" },
        { id: "pending", name: "Pending", color: "#ff9800" },
      ],
      selectedValues: statusFilter,
      onSelectionChange: setStatusFilter,
    },
  ]

  const benefitSortOptions = [
    { value: "name", label: "Name" },
    { value: "category", label: "Category" },
    { value: "cost", label: "Cost" },
    { value: "status", label: "Status" },
  ]

  const enrollmentSortOptions = [
    { value: "enrollmentDate", label: "Enrollment date" },
    { value: "employee", label: "Employee" },
    { value: "benefit", label: "Benefit" },
    { value: "status", label: "Status" },
  ]

  const enrollmentFilters = [
    {
      label: "Enrollment status",
      options: [
        { id: "active", name: "Active", color: "#4caf50" },
        { id: "pending", name: "Pending", color: "#ff9800" },
        { id: "terminated", name: "Terminated", color: "#9e9e9e" },
      ],
      selectedValues: enrollmentStatusFilter,
      onSelectionChange: setEnrollmentStatusFilter,
    },
  ]

  // DataHeader handlers
  const handleSortChange = (value: string, direction: "asc" | "desc") => {
    setSortBy(value)
    setSortDirection(direction)
  }

  useEffect(() => {
    if (tabValue === 0) {
      setSortBy("name")
      setSortDirection("asc")
    } else {
      setSortBy("enrollmentDate")
      setSortDirection("desc")
    }
  }, [tabValue])

  const getEmployeeDisplayName = (employeeId: string) => {
    const emp = hrState.employees.find((e) => e.id === employeeId)
    return emp ? `${emp.firstName} ${emp.lastName}`.trim() : employeeId
  }

  const filteredEmployeeBenefits = useMemo(() => {
    let list = [...employeeBenefits]

    const q = searchTerm.trim().toLowerCase()
    if (q) {
      list = list.filter((row) => {
        const empName = getEmployeeDisplayName(row.employeeId).toLowerCase()
        const benefitName = (benefits.find((b) => b.id === row.benefitId)?.name || "").toLowerCase()
        const notes = (row.notes || "").toLowerCase()
        return empName.includes(q) || benefitName.includes(q) || notes.includes(q)
      })
    }

    if (enrollmentStatusFilter.length > 0) {
      list = list.filter((row) => enrollmentStatusFilter.includes(row.status))
    }

    list.sort((a, b) => {
      let av: string | number = ""
      let bv: string | number = ""
      switch (sortBy) {
        case "employee":
          av = getEmployeeDisplayName(a.employeeId).toLowerCase()
          bv = getEmployeeDisplayName(b.employeeId).toLowerCase()
          break
        case "benefit":
          av = (benefits.find((x) => x.id === a.benefitId)?.name || "").toLowerCase()
          bv = (benefits.find((x) => x.id === b.benefitId)?.name || "").toLowerCase()
          break
        case "status":
          av = a.status
          bv = b.status
          break
        case "enrollmentDate":
        default:
          av = a.enrollmentDate || 0
          bv = b.enrollmentDate || 0
          break
      }
      let cmp = 0
      if (typeof av === "string" && typeof bv === "string") {
        cmp = av.localeCompare(bv)
      } else {
        cmp = (av as number) - (bv as number)
      }
      return sortDirection === "asc" ? cmp : -cmp
    })

    return list
  }, [
    employeeBenefits,
    searchTerm,
    enrollmentStatusFilter,
    sortBy,
    sortDirection,
    benefits,
    hrState.employees,
  ])


  // Filter and sort benefits
  const filteredBenefits = React.useMemo(() => {
    let filtered = benefits.filter((benefit) => {
      const matchesSearch = 
        searchTerm === "" ||
        benefit.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        benefit.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (benefit.category && benefit.category.toLowerCase().includes(searchTerm.toLowerCase()))

      const matchesCategory = 
        categoryFilter.length === 0 || 
        categoryFilter.includes(benefit.category?.toLowerCase() || "")

      const matchesStatus = 
        statusFilter.length === 0 || 
        statusFilter.includes(benefit.status?.toLowerCase() || "")

      return matchesSearch && matchesCategory && matchesStatus
    })

    // Sort the filtered benefits
    filtered.sort((a, b) => {
      let aValue, bValue
      
      switch (sortBy) {
        case "category":
          aValue = a.category?.toLowerCase() || ""
          bValue = b.category?.toLowerCase() || ""
          break
        case "cost":
          aValue = a.cost?.employer || 0
          bValue = b.cost?.employer || 0
          break
        case "status":
          aValue = a.status?.toLowerCase() || ""
          bValue = b.status?.toLowerCase() || ""
          break
        case "name":
        default:
          aValue = a.name?.toLowerCase() || ""
          bValue = b.name?.toLowerCase() || ""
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
  }, [benefits, searchTerm, categoryFilter, statusFilter, sortBy, sortDirection])

  const handleExportCSV = () => {
    if (tabValue === 1) {
      const headers = [
        "Employee",
        "Benefit",
        "Enrollment date",
        "Status",
        "Coverage level",
        "Employee contribution",
        "Employer contribution",
        "Notes",
      ]
      const csvContent = [
        headers.join(","),
        ...filteredEmployeeBenefits.map((row) => {
          const benefitName = benefits.find((b) => b.id === row.benefitId)?.name || row.benefitId
          return [
            `"${getEmployeeDisplayName(row.employeeId).replace(/"/g, '""')}"`,
            `"${String(benefitName).replace(/"/g, '""')}"`,
            row.enrollmentDate ? new Date(row.enrollmentDate).toISOString().split("T")[0] : "",
            row.status,
            row.coverageLevel,
            String(row.employeeContribution),
            String(row.employerContribution),
            `"${(row.notes || "").replace(/"/g, '""')}"`,
          ].join(",")
        }),
      ].join("\n")
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
      const link = document.createElement("a")
      const url = URL.createObjectURL(blob)
      link.setAttribute("href", url)
      link.setAttribute("download", `benefit_enrollments_${new Date().toISOString().split("T")[0]}.csv`)
      link.style.visibility = "hidden"
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
      return
    }

    const headers = [
      "Name",
      "Description",
      "Category",
      "Cost",
      "Status",
      "Coverage Details",
      "Eligibility Requirements",
      "Created Date",
    ]
    const csvContent = [
      headers.join(","),
      ...filteredBenefits.map((benefit) =>
        [
          `"${benefit.name}"`,
          `"${benefit.description.replace(/"/g, '""')}"`,
          benefit.category || "",
          benefit.cost?.toString() || "",
          benefit.status || "",
          `"${benefit.coverageDetails || ""}"`,
          `"${benefit.eligibilityRequirements || ""}"`,
          benefit.createdAt ? new Date(benefit.createdAt).toISOString().split('T')[0] : "",
        ].join(","),
      ),
    ].join("\n")

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const link = document.createElement("a")
    const url = URL.createObjectURL(blob)
    link.setAttribute("href", url)
    link.setAttribute("download", `benefits_${new Date().toISOString().split("T")[0]}.csv`)
    link.style.visibility = "hidden"
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  // CRUD handlers
  const handleOpenBenefitsCRUD = (benefit: Benefit | null = null, mode: 'create' | 'edit' | 'view' = 'create') => {
    if ((mode === "create" || mode === "edit") && !canMutate) return
    setSelectedBenefitForCRUD(benefit)
    setCrudMode(mode)
    setBenefitsCRUDModalOpen(true)
  }

  const handleCloseBenefitsCRUD = () => {
    setBenefitsCRUDModalOpen(false)
    setSelectedBenefitForCRUD(null)
  }

  const handleSaveBenefitsCRUD = async (benefitData: any) => {
    if (!canMutate) return
    try {
      if (crudMode === 'create') {
        await createBenefit(benefitData)
        setNotification({ message: "Benefit created successfully", type: "success" })
        // Refresh data in background without blocking UI
        fetchBenefits().catch(err => console.error("Background refresh error:", err))
      } else if (crudMode === 'edit' && selectedBenefitForCRUD) {
        await updateBenefit(selectedBenefitForCRUD.id, benefitData)
        setNotification({ message: "Benefit updated successfully", type: "success" })
        // Refresh data in background without blocking UI
        fetchBenefits().catch(err => console.error("Background refresh error:", err))
      }
      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "benefitsManagementModal1",
        crudMode,
        id: selectedBenefitForCRUD?.id ?? benefitData?.id,
        itemLabel: benefitData?.name,
      })
      handleCloseBenefitsCRUD()
    } catch (error) {
      console.error('Error saving benefit:', error)
      setNotification({ message: "Error saving benefit", type: "error" })
    }
  }

  const handleOpenEnrollmentCRUD = (
    row: EmployeeBenefit | null = null,
    mode: "create" | "edit" | "view" = "create",
  ) => {
    if ((mode === "create" || mode === "edit") && !canMutate) return
    setSelectedEnrollmentForCRUD(row)
    setEnrollmentCrudMode(mode)
    setEnrollmentCRUDModalOpen(true)
  }

  const handleCloseEnrollmentCRUD = () => {
    setEnrollmentCRUDModalOpen(false)
    setSelectedEnrollmentForCRUD(null)
    setEnrollmentCrudMode("create")
  }

  const handleSaveEnrollmentCRUD = async (data: Omit<EmployeeBenefit, "id"> | Partial<EmployeeBenefit>) => {
    if (!canMutate) return
    const employeeId = (data as { employeeId?: string }).employeeId
    const benefitId = (data as { benefitId?: string }).benefitId
    if (!employeeId || !benefitId) {
      setNotification({ message: "Employee and benefit are required", type: "error" })
      return
    }
    setLoading(true)
    try {
      if (enrollmentCrudMode === "edit" && selectedEnrollmentForCRUD) {
        await updateEmployeeBenefit(selectedEnrollmentForCRUD.id, data)
        setNotification({ message: "Enrollment updated successfully", type: "success" })
      } else {
        await assignBenefitToEmployee(employeeId, benefitId, data as Partial<EmployeeBenefit>)
        setNotification({ message: "Enrollment added successfully", type: "success" })
      }
      try {
        removeWorkspaceFormDraft(location.pathname, {
          crudEntity: "benefitsEnrollmentModal1",
          crudMode: enrollmentCrudMode,
          id: selectedEnrollmentForCRUD?.id,
          itemLabel: selectedEnrollmentForCRUD
            ? `${getEmployeeDisplayName(selectedEnrollmentForCRUD.employeeId)} — ${
                benefits.find((b) => b.id === selectedEnrollmentForCRUD.benefitId)?.name ?? ""
              }`
            : undefined,
        })
      } catch {
        // ignore
      }
      handleCloseEnrollmentCRUD()
      await loadEmployeeBenefits()
      setError(null)
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Failed to save enrollment"
      console.error("Error saving enrollment:", error)
      setError(message)
      setNotification({ message, type: "error" })
    } finally {
      setLoading(false)
    }
  }

  // Data is loaded centrally by HRContext on HR entry.
  // Avoid fetching-on-navigation here; use explicit refresh actions instead.

  const loadBenefits = async () => {
    // Company state handled internally

    setLoading(true)
    try {
      await fetchBenefits()
      // Data is automatically updated in HR context state
      setError(null)
    } catch (err: any) {
      console.error("Error loading benefits:", err)
      setError(err.message || "Failed to load benefits")
    } finally {
      setLoading(false)
    }
  }

  const loadEmployeeBenefits = async () => {
    // Company state handled internally

    try {
      await fetchEmployeeBenefits(hrState.employees[0]?.id || "")
      // Data is automatically updated in HR context state
    } catch (err: any) {
      console.error("Error loading employee benefits:", err)
    }
  }


  const handleDeleteBenefit = async (benefitId: string) => {
    if (!canRemove) return
    setLoading(true)
    try {
      await deleteBenefit(benefitId)
      setNotification({ message: "Benefit deleted successfully", type: "success" })
      await loadBenefits()
      setError(null)
    } catch (error: any) {
      console.error("Error deleting benefit:", error)
      setError(error.message || "Failed to delete benefit")
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteEnrollment = async (enrollmentId: string) => {
    if (!canRemove) return
    setLoading(true)
    try {
      await removeEmployeeBenefit(enrollmentId)
      setNotification({ message: "Enrollment deleted successfully", type: "success" })
      await loadEmployeeBenefits()
      setError(null)
    } catch (error: any) {
      console.error("Error deleting enrollment:", error)
      setError(error.message || "Failed to delete enrollment")
    } finally {
      setLoading(false)
    }
  }

  return (
    <Box sx={{ p: 0 }}>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <DataHeader
        onCreateNew={() =>
          tabValue === 0 ? handleOpenBenefitsCRUD(null, "create") : handleOpenEnrollmentCRUD(null, "create")
        }
        onExportCSV={handleExportCSV}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder={
          tabValue === 0 ? "Search benefits…" : "Search enrollments by employee, benefit, or notes…"
        }
        showDateControls={false}
        filters={tabValue === 0 ? filters : enrollmentFilters}
        filtersExpanded={filtersExpanded}
        onFiltersToggle={() => setFiltersExpanded(!filtersExpanded)}
        sortOptions={tabValue === 0 ? benefitSortOptions : enrollmentSortOptions}
        sortValue={sortBy}
        sortDirection={sortDirection}
        onSortChange={handleSortChange}
        createButtonLabel={tabValue === 0 ? "Add benefit" : "Add enrollment"}
        createDisabled={!canMutate}
        createDisabledTooltip={
          tabValue === 0
            ? "You don't have permission to create or edit benefits."
            : "You don't have permission to add or edit enrollments."
        }
        additionalControls={
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Button
              variant={tabValue === 0 ? "contained" : "outlined"}
              size="small"
              onClick={() => {
                setTabValue(0)
                setSortBy('name')
                setSortDirection('asc')
              }}
              sx={
                tabValue === 0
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
              Available Benefits ({benefits.length})
            </Button>
            <Button
              variant={tabValue === 1 ? "contained" : "outlined"}
              size="small"
              onClick={() => {
                setTabValue(1)
                setSortBy('enrollmentDate')
                setSortDirection('desc')
              }}
              sx={
                tabValue === 1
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
              Enrollments ({employeeBenefits.length})
            </Button>
          </Box>
        }
      />

      {tabValue === 0 && (
        <>
          {filteredBenefits.length === 0 ? (
          <EmptyStateCard
            icon={AddIcon}
            title={benefits.length === 0 ? "No benefits found" : "No benefits match your current filters"}
            description={
              benefits.length === 0
                ? "Use Add benefit in the toolbar to create your first benefit."
                : "Try adjusting your search or filters."
            }
            cardSx={{ maxWidth: 560, mx: "auto", boxShadow: "none" }}
          />
        ) : (
          <Grid container spacing={3}>
            {filteredBenefits.map((benefit: Benefit) => (
              <Grid item xs={12} md={6} key={benefit.id}>
                <Card sx={{ cursor: "pointer" }} onClick={() => handleOpenBenefitsCRUD(benefit, 'view')}>
                  <CardContent>
                    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <Typography variant="h6" gutterBottom>
                        {benefit.name}
                      </Typography>
                      <Box>
                        <IconButton size="small" onClick={(e) => { e.stopPropagation(); handleOpenBenefitsCRUD(benefit, 'edit') }} disabled={!canMutate}>
                          <EditIcon fontSize="small" />
                        </IconButton>
                        <IconButton size="small" color="error" onClick={(e) => { e.stopPropagation(); handleDeleteBenefit(benefit.id) }} disabled={!canRemove}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Box>
                    </Box>
                    <Typography variant="body2" color="text.secondary" paragraph>
                      {benefit.description || "No description provided."}
                    </Typography>
                    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mt: 2 }}>
                      <Box>
                        <Typography variant="caption" color="text.secondary" display="block">
                          Provider: {benefit.provider || "Not specified"}
                        </Typography>
                        {benefit.cost && (
                          <Typography variant="caption" color="text.secondary" display="block">
                            Cost: £{benefit.cost.employer.toFixed(2)} (employer) / £{benefit.cost.employee.toFixed(2)}{" "}
                            (employee)
                          </Typography>
                        )}
                        {benefit.eligibility && (
                          <Typography variant="caption" color="text.secondary" display="block">
                            Eligibility: {benefit.eligibility.minimumHours || 0} hrs/wk min • Wait {benefit.eligibility.waitingPeriod} {benefit.eligibility.waitingPeriodUnit}
                          </Typography>
                        )}
                      </Box>
                      <Chip
                        label={benefit.active ? "Active" : "Inactive"}
                        size="small"
                        color={benefit.active ? "success" : "default"}
                      />
                    </Box>
                    {Array.isArray(benefit.links) && benefit.links.length > 0 && (
                      <Box sx={{ mt: 1 }}>
                        <Button size="small" href={benefit.links[0].url} target="_blank" rel="noopener noreferrer">More Info</Button>
                      </Box>
                    )}
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        )}
        </>
      )}

      {tabValue === 1 && (
        <>
        {employeeBenefits.length === 0 ? (
          <EmptyStateCard
            icon={AddIcon}
            title="No enrollments found"
            description="Use Add enrollment in the toolbar to enroll an employee in a benefit."
            cardSx={{ maxWidth: 560, mx: "auto", boxShadow: "none" }}
          />
        ) : filteredEmployeeBenefits.length === 0 ? (
          <EmptyStateCard
            icon={AddIcon}
            title="No enrollments match your filters"
            description="Try adjusting search or enrollment status filters."
            cardSx={{ maxWidth: 560, mx: "auto", boxShadow: "none" }}
          />
        ) : (
          <TableContainer component={Paper}>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Employee</TableCell>
                  <TableCell>Benefit</TableCell>
                  <TableCell>Enrollment Date</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Notes</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredEmployeeBenefits.map((enrollment: EmployeeBenefit) => {
                  const employee = hrState.employees.find((e) => e.id === enrollment.employeeId)
                  const benefit = benefits.find((b) => b.id === enrollment.benefitId)

                  return (
                    <TableRow key={enrollment.id} hover sx={{ cursor: "pointer" }} onClick={() => handleOpenEnrollmentCRUD(enrollment, "view")}>
                      <TableCell>
                        {employee ? `${employee.firstName} ${employee.lastName}` : enrollment.employeeId}
                      </TableCell>
                      <TableCell>{benefit?.name || enrollment.benefitId}</TableCell>
                      <TableCell>{new Date(enrollment.enrollmentDate).toLocaleDateString()}</TableCell>
                      <TableCell>
                        <Chip
                          label={enrollment.status}
                          size="small"
                          color={enrollment.status === "active" ? "success" : "default"}
                        />
                      </TableCell>
                      <TableCell>{enrollment.notes || "-"}</TableCell>
                      <TableCell align="right">
                        <IconButton
                          size="small"
                          onClick={(e) => { e.stopPropagation(); handleOpenEnrollmentCRUD(enrollment, "edit") }}
                          disabled={!canMutate}
                        >
                          <EditIcon fontSize="small" />
                        </IconButton>
                        <IconButton size="small" color="error" onClick={(e) => { e.stopPropagation(); handleDeleteEnrollment(enrollment.id) }} disabled={!canRemove}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        </>
      )}

      {/* Notification */}
      <Snackbar
        open={!!notification}
        autoHideDuration={6000}
        onClose={() => setNotification(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert onClose={() => setNotification(null)} severity={notification?.type} sx={{ width: "100%" }}>
          {notification?.message}
        </Alert>
      </Snackbar>

      <CRUDModal
        open={enrollmentCRUDModalOpen}
        onClose={(reason) => {
          setEnrollmentCRUDModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            setSelectedEnrollmentForCRUD(null)
            setEnrollmentCrudMode("create")
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "benefitsEnrollmentModal1",
          crudMode: enrollmentCrudMode,
          id: selectedEnrollmentForCRUD?.id,
          itemLabel: selectedEnrollmentForCRUD
            ? `${getEmployeeDisplayName(selectedEnrollmentForCRUD.employeeId)} — ${
                benefits.find((b) => b.id === selectedEnrollmentForCRUD.benefitId)?.name ?? ""
              }`
            : undefined,
        }}
        title={
          enrollmentCrudMode === "create"
            ? "Add enrollment"
            : enrollmentCrudMode === "edit"
              ? "Edit enrollment"
              : "Enrollment details"
        }
        icon={<AssignmentIndIcon sx={{ color: "inherit" }} />}
        mode={enrollmentCrudMode}
        onEdit={() => setEnrollmentCrudMode("edit")}
        onSave={
          enrollmentCrudMode !== "view"
            ? () => void enrollmentCRUDFormRef.current?.submit()
            : undefined
        }
        maxWidth="sm"
        formRef={enrollmentCRUDFormRef as RefObject<CRUDModalFormRef | null>}
        hideSaveButton={enrollmentCrudMode === "view"}
        loading={loading}
        disabled={(enrollmentCrudMode === "create" || enrollmentCrudMode === "edit") && !canMutate}
      >
        <BenefitEnrollmentCRUDForm
          key={selectedEnrollmentForCRUD?.id ?? "new"}
          ref={enrollmentCRUDFormRef}
          enrollment={selectedEnrollmentForCRUD}
          benefits={benefits}
          mode={enrollmentCrudMode}
          onSave={handleSaveEnrollmentCRUD}
        />
      </CRUDModal>

      {/* Benefit package CRUD Modal */}
      <CRUDModal
        open={benefitsCRUDModalOpen}
        onClose={(reason) => {
          setBenefitsCRUDModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            setSelectedBenefitForCRUD(null)
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "benefitsManagementModal1",
          crudMode,
          id: selectedBenefitForCRUD?.id,
          itemLabel: selectedBenefitForCRUD?.name,
        }}
        title={
          crudMode === "create" ? "New benefit" : crudMode === "edit" ? "Edit benefit" : "Benefit details"
        }
        mode={crudMode}
        onEdit={() => setCrudMode("edit")}
        hideSaveButton={crudMode === "view"}
        onSave={crudMode !== "view" ? () => void benefitsCRUDFormRef.current?.submit() : undefined}
        maxWidth="md"
        formRef={benefitsCRUDFormRef as RefObject<CRUDModalFormRef | null>}
        cancelButtonText={undefined}
        saveButtonText="Save benefit"
        loading={loading}
        disabled={(crudMode === "create" || crudMode === "edit") && !canMutate}
      >
        <BenefitsCRUDForm
          key={selectedBenefitForCRUD?.id ?? "new"}
          ref={benefitsCRUDFormRef}
          benefitPackage={selectedBenefitForCRUD as any}
          mode={crudMode}
          onSave={handleSaveBenefitsCRUD}
        />
      </CRUDModal>
    </Box>
  )
}

export default BenefitsManagement
