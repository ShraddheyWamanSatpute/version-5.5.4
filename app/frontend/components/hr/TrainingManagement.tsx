"use client"

import { useLocation } from "react-router-dom"
import React, { useMemo, useRef, useState, type RefObject } from "react"
import type { ReactElement } from "react"
import {
  Box,
  Typography,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
  IconButton,
  Tooltip,
  Snackbar,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
} from "@mui/material"
import { themeConfig } from "../../../theme/AppTheme"
import {
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  School as SchoolIcon,
  Autorenew as AutorenewIcon,
  CheckCircle as CheckCircleIcon,
  Percent as PercentIcon,
} from "@mui/icons-material"
import { useHR } from "../../../backend/context/HRContext"
import CRUDModal, {
  isCrudModalHardDismiss,
  removeWorkspaceFormDraft,
  type CRUDModalFormRef,
} from "../reusable/CRUDModal"
import TrainingCRUDForm, { type TrainingCRUDFormHandle } from "./forms/TrainingCRUDForm"
import { usePermission } from "../../hooks/usePermission"
import DataHeader from "../reusable/DataHeader"
import EmptyStateCard from "../reusable/EmptyStateCard"
import AltStatsSection, { type AltStatItem } from "../reusable/AltStatsSection"
import type { Training } from "../../../backend/interfaces/HRs"
import { toPascalCaseWords } from "../../utils/notificationLabels"

const formatTrainingType = (type: string | undefined) =>
  toPascalCaseWords(String(type || "").replace(/_/g, " ")) || "—"

const formatTrainingStatus = (status: string | undefined) =>
  toPascalCaseWords(String(status || "").replace(/_/g, " ")) || "—"

const TrainingManagement: React.FC = (): ReactElement => {
  const location = useLocation()
  const { state: hrState, refreshTrainings, addTraining, updateTraining, deleteTraining } = useHR()
  const { canEdit, canDelete } = usePermission()
  const canMutate = canEdit("hr", "training")
  const canRemove = canDelete("hr", "training")

  const [loading, setLoading] = useState(false)
  const [notification, setNotification] = useState<{ message: string; type: "success" | "error" } | null>(null)

  const [trainingCRUDModalOpen, setTrainingCRUDModalOpen] = useState(false)
  const [selectedTrainingForCRUD, setSelectedTrainingForCRUD] = useState<Training | null>(null)
  const [crudMode, setCrudMode] = useState<"create" | "edit" | "view">("create")
  const trainingCRUDFormRef = useRef<TrainingCRUDFormHandle | null>(null)

  const [searchTerm, setSearchTerm] = useState("")
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [statusFilter, setStatusFilter] = useState<string[]>([])
  const [typeFilter, setTypeFilter] = useState<string[]>([])
  const [sortBy, setSortBy] = useState<string>("startDate")
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc")

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [trainingToDelete, setTrainingToDelete] = useState<Training | null>(null)

  const trainings = hrState.trainings || []

  const getEmployeeName = (employeeId: string) => {
    const emp = hrState.employees?.find((e) => e.id === employeeId)
    return emp ? `${emp.firstName} ${emp.lastName}`.trim() : "Unknown"
  }

  const filters = [
    {
      label: "Status",
      options: [
        { id: "scheduled", name: "Scheduled", color: "#2196f3" },
        { id: "in_progress", name: "In progress", color: "#ff9800" },
        { id: "completed", name: "Completed", color: "#4caf50" },
        { id: "cancelled", name: "Cancelled", color: "#9e9e9e" },
      ],
      selectedValues: statusFilter,
      onSelectionChange: setStatusFilter,
    },
    {
      label: "Type",
      options: [
        { id: "onboarding", name: "Onboarding", color: themeConfig.colors.primary.light },
        { id: "compliance", name: "Compliance", color: "#f44336" },
        { id: "skills", name: "Skills", color: "#00bcd4" },
        { id: "leadership", name: "Leadership", color: "#7b1fa2" },
        { id: "other", name: "Other", color: "#607d8b" },
      ],
      selectedValues: typeFilter,
      onSelectionChange: setTypeFilter,
    },
  ]

  const sortOptions = [
    { value: "startDate", label: "Start date" },
    { value: "title", label: "Title" },
    { value: "employee", label: "Employee" },
    { value: "status", label: "Status" },
    { value: "type", label: "Type" },
  ]

  const filteredTrainings = useMemo(() => {
    return trainings.filter((t) => {
      const empName = getEmployeeName(t.employeeId).toLowerCase()
      const q = searchTerm.trim().toLowerCase()
      const matchesSearch =
        !q ||
        (t.title || "").toLowerCase().includes(q) ||
        empName.includes(q) ||
        (t.description || "").toLowerCase().includes(q) ||
        (t.provider || "").toLowerCase().includes(q)
      const matchesStatus = statusFilter.length === 0 || statusFilter.includes(t.status)
      const matchesType = typeFilter.length === 0 || typeFilter.includes(t.type)
      return matchesSearch && matchesStatus && matchesType
    })
  }, [trainings, searchTerm, statusFilter, typeFilter, hrState.employees])

  const sortedTrainings = useMemo(() => {
    const copy = [...filteredTrainings]
    copy.sort((a, b) => {
      let av: string | number = ""
      let bv: string | number = ""
      switch (sortBy) {
        case "title":
          av = (a.title || "").toLowerCase()
          bv = (b.title || "").toLowerCase()
          break
        case "employee":
          av = getEmployeeName(a.employeeId).toLowerCase()
          bv = getEmployeeName(b.employeeId).toLowerCase()
          break
        case "status":
          av = a.status
          bv = b.status
          break
        case "type":
          av = a.type
          bv = b.type
          break
        case "startDate":
        default:
          av = a.startDate || 0
          bv = b.startDate || 0
          break
      }
      let cmp = 0
      if (typeof av === "string" && typeof bv === "string") {
        cmp = av.localeCompare(bv)
      } else {
        cmp = (av as number) - (bv as number)
      }
      return sortOrder === "asc" ? cmp : -cmp
    })
    return copy
  }, [filteredTrainings, sortBy, sortOrder, hrState.employees])

  const stats = useMemo(() => {
    const total = trainings.length
    const completed = trainings.filter((t) => t.status === "completed").length
    const active = trainings.filter((t) => t.status === "scheduled" || t.status === "in_progress").length
    const withRate = trainings.filter((t) => typeof t.completionRate === "number" && t.completionRate! > 0)
    const avgCompletion =
      withRate.length > 0
        ? Math.round(
            withRate.reduce((s, t) => s + (t.completionRate || 0), 0) / withRate.length,
          )
        : null
    return { total, completed, active, avgCompletion }
  }, [trainings])

  const trainingStatItems = useMemo((): AltStatItem[] => {
    const items: AltStatItem[] = [
      { value: stats.total, label: "Total training", color: "primary", icon: <SchoolIcon /> },
      { value: stats.active, label: "Active", color: "warning", icon: <AutorenewIcon /> },
      { value: stats.completed, label: "Completed", color: "success", icon: <CheckCircleIcon /> },
    ]
    if (stats.avgCompletion !== null) {
      items.push({
        value: stats.avgCompletion,
        label: "Avg. completion",
        suffix: "%",
        color: "info",
        icon: <PercentIcon />,
      })
    }
    return items
  }, [stats])

  const handleOpenTrainingCRUD = (training: Training | null = null, mode: "create" | "edit" | "view" = "create") => {
    if ((mode === "create" || mode === "edit") && !canMutate) return
    setSelectedTrainingForCRUD(training)
    setCrudMode(mode)
    setTrainingCRUDModalOpen(true)
  }

  const handleCloseTrainingCRUD = () => {
    setTrainingCRUDModalOpen(false)
    setSelectedTrainingForCRUD(null)
    setCrudMode("create")
  }

  const handleSaveTrainingCRUD = async (trainingData: Omit<Training, "id"> | Partial<Training>) => {
    if (!canMutate) return
    const empId = (trainingData as Training).employeeId
    const title = (trainingData as Training).title?.trim()
    if (!empId || !title) {
      setNotification({ message: "Employee and title are required", type: "error" })
      return
    }
    try {
      setLoading(true)
      if (crudMode === "create") {
        await addTraining(trainingData as Omit<Training, "id">)
        setNotification({ message: "Training created successfully", type: "success" })
        try {
          removeWorkspaceFormDraft(location.pathname, {
            crudEntity: "trainingManagementModal1",
            crudMode: "create",
          })
        } catch {
          // ignore
        }
      } else if (crudMode === "edit" && selectedTrainingForCRUD) {
        await updateTraining(selectedTrainingForCRUD.id, trainingData)
        setNotification({ message: "Training updated successfully", type: "success" })
        try {
          removeWorkspaceFormDraft(location.pathname, {
            crudEntity: "trainingManagementModal1",
            crudMode: "edit",
            id: selectedTrainingForCRUD.id,
            itemLabel: selectedTrainingForCRUD.title,
          })
        } catch {
          // ignore
        }
      }
      handleCloseTrainingCRUD()
      await refreshTrainings()
    } catch (error) {
      console.error("Error saving training:", error)
      setNotification({ message: "Failed to save training", type: "error" })
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteClick = (t: Training) => {
    if (!canRemove) return
    setTrainingToDelete(t)
    setDeleteConfirmOpen(true)
  }

  const handleConfirmDelete = async () => {
    if (!canRemove || !trainingToDelete) return
    try {
      setLoading(true)
      await deleteTraining(trainingToDelete.id)
      setNotification({ message: "Training deleted successfully", type: "success" })
      await refreshTrainings()
    } catch (error) {
      console.error("Error deleting training:", error)
      setNotification({ message: "Failed to delete training", type: "error" })
    } finally {
      setLoading(false)
      setDeleteConfirmOpen(false)
      setTrainingToDelete(null)
    }
  }

  const statusColor = (status: string) => {
    switch (status) {
      case "completed":
        return "success"
      case "in_progress":
        return "warning"
      case "cancelled":
        return "default"
      default:
        return "info"
    }
  }

  const handleExportCSV = () => {
    const headers = ["Title", "Employee", "Type", "Status", "Start", "End", "Provider", "Location"]
    const rows = sortedTrainings.map((t) => [
      `"${(t.title || "").replace(/"/g, '""')}"`,
      `"${getEmployeeName(t.employeeId).replace(/"/g, '""')}"`,
      formatTrainingType(t.type),
      formatTrainingStatus(t.status),
      t.startDate ? new Date(t.startDate).toISOString().split("T")[0] : "",
      t.endDate ? new Date(t.endDate).toISOString().split("T")[0] : "",
      `"${(t.provider || "").replace(/"/g, '""')}"`,
      `"${(t.location || "").replace(/"/g, '""')}"`,
    ])
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const link = document.createElement("a")
    link.href = URL.createObjectURL(blob)
    link.download = `trainings_${new Date().toISOString().split("T")[0]}.csv`
    link.click()
    URL.revokeObjectURL(link.href)
  }

  return (
    <Box sx={{ width: "100%", p: 0 }}>
      <AltStatsSection
        sx={{ px: 2, mb: { xs: 2, sm: 3 } }}
        stats={trainingStatItems}
        columns={trainingStatItems.length as 2 | 3 | 4 | 6}
      />

      <DataHeader
        onCreateNew={() => handleOpenTrainingCRUD(null, "create")}
        onExportCSV={handleExportCSV}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search training by title, employee, provider…"
        showDateControls={false}
        filters={filters}
        filtersExpanded={filtersExpanded}
        onFiltersToggle={() => setFiltersExpanded(!filtersExpanded)}
        sortOptions={sortOptions}
        sortValue={sortBy}
        sortDirection={sortOrder}
        onSortChange={(value, direction) => {
          setSortBy(value)
          setSortOrder(direction)
        }}
        onRefresh={() => void refreshTrainings()}
        createDisabled={!canMutate}
        createDisabledTooltip="You don't have permission to create or edit training records."
      />

      <TableContainer component={Paper} elevation={1} sx={{ borderRadius: 1 }}>
        <Table>
          <TableHead sx={{ bgcolor: "action.hover" }}>
            <TableRow>
              <TableCell align="center" sx={{ fontWeight: "bold" }}>
                Title
              </TableCell>
              <TableCell align="center" sx={{ fontWeight: "bold" }}>
                Employee
              </TableCell>
              <TableCell align="center" sx={{ fontWeight: "bold" }}>
                Type
              </TableCell>
              <TableCell align="center" sx={{ fontWeight: "bold" }}>
                Status
              </TableCell>
              <TableCell align="center" sx={{ fontWeight: "bold" }}>
                Start
              </TableCell>
              <TableCell align="center" sx={{ fontWeight: "bold" }}>
                End
              </TableCell>
              <TableCell align="center" sx={{ fontWeight: "bold" }}>
                Actions
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sortedTrainings.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} align="center" sx={{ py: 2, border: "none" }}>
                  <EmptyStateCard
                    icon={SchoolIcon}
                    title={trainings.length === 0 ? "No training records" : "No records match filters"}
                    description={
                      trainings.length === 0
                        ? "Add a training record to track employee courses and compliance."
                        : "Try adjusting search or filters."
                    }
                    action={
                      <Button
                        variant="contained"
                        startIcon={<AddIcon />}
                        onClick={() => handleOpenTrainingCRUD(null, "create")}
                        disabled={!canMutate}
                      >
                        Add training
                      </Button>
                    }
                    cardSx={{ maxWidth: 520, mx: "auto", boxShadow: "none" }}
                  />
                </TableCell>
              </TableRow>
            ) : (
              sortedTrainings.map((t) => (
                <TableRow
                  key={t.id}
                  hover
                  sx={{ cursor: "pointer", "& > td": { py: 1 } }}
                  onClick={() => handleOpenTrainingCRUD(t, "view")}
                >
                  <TableCell align="center">{t.title}</TableCell>
                  <TableCell align="center">{getEmployeeName(t.employeeId)}</TableCell>
                  <TableCell align="center">
                    <Chip size="small" label={formatTrainingType(t.type)} variant="outlined" />
                  </TableCell>
                  <TableCell align="center">
                    <Chip
                      size="small"
                      label={formatTrainingStatus(t.status)}
                      color={statusColor(t.status) as "default" | "success" | "warning" | "info"}
                    />
                  </TableCell>
                  <TableCell align="center">
                    {t.startDate ? new Date(t.startDate).toLocaleDateString() : "—"}
                  </TableCell>
                  <TableCell align="center">
                    {t.endDate ? new Date(t.endDate).toLocaleDateString() : "—"}
                  </TableCell>
                  <TableCell align="center" onClick={(e) => e.stopPropagation()}>
                    <Tooltip title={canMutate ? "Edit" : "No permission"}>
                      <span>
                        <IconButton
                          size="small"
                          color="primary"
                          disabled={!canMutate}
                          onClick={() => handleOpenTrainingCRUD(t, "edit")}
                        >
                          <EditIcon fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                    <Tooltip title={canRemove ? "Delete" : "No permission"}>
                      <span>
                        <IconButton
                          size="small"
                          color="error"
                          disabled={!canRemove}
                          onClick={() => handleDeleteClick(t)}
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={deleteConfirmOpen} onClose={() => setDeleteConfirmOpen(false)}>
        <DialogTitle>Delete training</DialogTitle>
        <DialogContent>
          <Typography>
            Delete <strong>{trainingToDelete?.title}</strong> for{" "}
            {trainingToDelete ? getEmployeeName(trainingToDelete.employeeId) : ""}? This cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteConfirmOpen(false)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={() => void handleConfirmDelete()} disabled={loading}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>

      <CRUDModal
        open={trainingCRUDModalOpen}
        onClose={(reason) => {
          setTrainingCRUDModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            handleCloseTrainingCRUD()
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "trainingManagementModal1",
          crudMode,
          id: selectedTrainingForCRUD?.id,
          itemLabel: selectedTrainingForCRUD?.title,
        }}
        title={
          crudMode === "create" ? "Add training" : crudMode === "edit" ? "Edit training" : "View training"
        }
        icon={<SchoolIcon sx={{ color: "inherit" }} />}
        mode={crudMode}
        maxWidth="md"
        formRef={trainingCRUDFormRef as RefObject<CRUDModalFormRef | null>}
        hideSaveButton={crudMode === "view"}
        onEdit={() => setCrudMode("edit")}
        onSave={crudMode !== "view" ? () => void trainingCRUDFormRef.current?.submit() : undefined}
        loading={loading}
        disabled={(crudMode === "create" || crudMode === "edit") && !canMutate}
      >
        <TrainingCRUDForm
          key={selectedTrainingForCRUD?.id ?? "new"}
          ref={trainingCRUDFormRef}
          training={selectedTrainingForCRUD}
          mode={crudMode}
          onSave={handleSaveTrainingCRUD}
        />
      </CRUDModal>

      <Snackbar
        open={!!notification}
        autoHideDuration={6000}
        onClose={() => setNotification(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        {notification ? (
          <Alert onClose={() => setNotification(null)} severity={notification.type} sx={{ width: "100%" }}>
            {notification.message}
          </Alert>
        ) : (
          <span />
        )}
      </Snackbar>
    </Box>
  )
}

export default TrainingManagement
