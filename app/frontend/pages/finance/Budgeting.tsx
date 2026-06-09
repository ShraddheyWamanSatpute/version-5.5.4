"use client"

import { themeConfig } from "../../../theme/AppTheme";
import React, { useState, useEffect, useRef } from "react"
import { useLocation, useSearchParams } from "react-router-dom"
import {
  Box,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Chip,
  Alert,
  LinearProgress,
  IconButton,
} from "@mui/material"
import {
  Edit as EditIcon,
  Delete as DeleteIcon,
  AccountBalanceWallet,
  Savings as SavingsIcon,
  TrendingUp as TrendingUpIcon,
  CompareArrows as CompareArrowsIcon,
  WarningAmber as WarningAmberIcon,
} from "@mui/icons-material"

import { useFinance } from "../../../backend/context/FinanceContext"
import DataHeader from "../../components/reusable/DataHeader"
import AltStatsSection, { type AltStatItem } from "../../components/reusable/AltStatsSection"
import CRUDModal, { isCrudModalHardDismiss, removeWorkspaceFormDraft } from "../../components/reusable/CRUDModal"
import BudgetCRUDForm, { type BudgetCRUDFormRef } from "../../components/finance/forms/BudgetCRUDForm"
import type { Budget } from "../../../backend/interfaces/Finance"
import { usePermission } from "../../hooks/usePermission"
import EmptyStateCard from "../../components/reusable/EmptyStateCard"
import { financeTableHeaderCellSx, formatUkDate } from "./financeUi"

const Budgeting: React.FC = () => {
  const { 
    state: financeState, 
    refreshBudgets,
    createBudget,
    updateBudget,
    deleteBudget,
  } = useFinance()
  const { canEdit, canDelete } = usePermission()
  const canMutate = canEdit("finance", "budgeting")
  const canRemove = canDelete("finance", "budgeting")
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  
  const [searchTerm, setSearchTerm] = useState("")
  const [statusFilter, setStatusFilter] = useState("All")
  
  // CRUD Modal states
  const [isCRUDModalOpen, setIsCRUDModalOpen] = useState(false)
  const [crudMode, setCrudMode] = useState<"create" | "edit" | "view">("create")
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null)

  // Form ref for CRUDModal integration
  const budgetFormRef = useRef<BudgetCRUDFormRef>(null)

  useEffect(() => {
    // Attempt to reload if no data and not loading
    if (financeState.budgets.length === 0 && !financeState.loading) {
      refreshBudgets().catch(() => {})
    }
  }, [financeState.budgets.length, financeState.loading, refreshBudgets])

  useEffect(() => {
    const entity = String(searchParams.get("crudEntity") || "")
    const mode = String(searchParams.get("crudMode") || "")
    if (mode !== "create" || entity !== "budget") return

    handleOpenCreateModal()
    const next = new URLSearchParams(searchParams)
    next.delete("crudEntity")
    next.delete("crudMode")
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  const formatBudgetType = (type: string | undefined) =>
    String(type || "custom")
      .split(" ")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ")

  const formatStatusLabel = (status: string) =>
    String(status || "")
      .split("-")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ")

  const formatMoney = (value: unknown) => {
    const amount = Number(value)
    const safe = Number.isFinite(amount) ? amount : 0
    return `£${safe.toLocaleString("en-GB")}`
  }

  /** API/demo rows may only provide budgeted/actual — derive the display fields the table expects. */
  const normalizeBudgetRow = (raw: any): Budget => {
    const budgeted = Number(raw?.budgeted ?? raw?.amount ?? 0) || 0
    const actual = Number(raw?.actual ?? raw?.spent ?? 0) || 0
    const remaining =
      typeof raw?.remaining === "number" && Number.isFinite(raw.remaining)
        ? raw.remaining
        : budgeted - actual
    const percentage =
      typeof raw?.percentage === "number" && Number.isFinite(raw.percentage)
        ? raw.percentage
        : budgeted > 0
          ? (actual / budgeted) * 100
          : 0
    const status: Budget["status"] =
      raw?.status === "on-track" ||
      raw?.status === "under-budget" ||
      raw?.status === "near-limit" ||
      raw?.status === "over-budget"
        ? raw.status
        : percentage > 100
          ? "over-budget"
          : percentage >= 80
            ? "near-limit"
            : percentage < 50
              ? "under-budget"
              : "on-track"

    return {
      ...raw,
      id: String(raw?.id || ""),
      name: String(raw?.name || "Unnamed Budget"),
      budgeted,
      actual,
      remaining,
      percentage,
      status,
      period: String(raw?.period || raw?.period_type || "—"),
      period_type: raw?.period_type || raw?.period || "monthly",
      period_start: String(raw?.period_start || raw?.startDate || ""),
      budgetType: raw?.budgetType || raw?.budget_type || "custom",
    }
  }

  const statusChipColor = (status: string): "error" | "warning" | "success" | "default" => {
    if (status === "over-budget") return "error"
    if (status === "near-limit" || status === "on-track") return "warning"
    if (status === "under-budget") return "success"
    return "default"
  }

  // CRUD Handlers
  const handleOpenCreateModal = () => {
    if (!canMutate) return
    setCrudMode("create")
    setEditingBudget(null)
    setIsCRUDModalOpen(true)
  }

  const handleOpenEditModal = (budget: Budget) => {
    if (!canMutate) return
    setCrudMode("edit")
    setEditingBudget(budget)
    setIsCRUDModalOpen(true)
  }

  const handleOpenViewModal = (budget: Budget) => {
    setCrudMode("view")
    setEditingBudget(budget)
    setIsCRUDModalOpen(true)
  }

  // Form submit handler
  const handleSaveBudget = async (data: any) => {
    const budgetSnapshot = editingBudget
    const modeSnapshot = crudMode
    try {
      // Filter out undefined values
      const cleanData = Object.fromEntries(
        Object.entries(data).filter(([_, v]) => v !== undefined)
      )
      
      if (crudMode === "create") {
        await createBudget(cleanData)
      } else if (crudMode === "edit" && editingBudget) {
        // Include id in update
        await updateBudget(editingBudget.id, { ...cleanData, id: editingBudget.id })
      }
      await refreshBudgets()
      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "budget",
        crudMode: modeSnapshot,
        id: budgetSnapshot?.id,
        itemLabel: budgetSnapshot?.name || undefined,
      })
      setIsCRUDModalOpen(false)
      setEditingBudget(null)
    } catch (error) {
      // Error saving budget - handled by context
      throw error
    }
  }

  const handleDeleteBudgetAction = async (budget: Budget) => {
    if (!canRemove) return
    if (!window.confirm(`Are you sure you want to delete budget "${budget.name}"? This action cannot be undone.`)) {
      return
    }

    try {
      await deleteBudget(budget.id)
      // Additional refresh to ensure UI updates (deleteBudget already refreshes, but this ensures it)
      await refreshBudgets()
    } catch (error) {
      // Error deleting budget - handled by context
      console.error("Error deleting budget:", error)
      alert("Failed to delete budget. Please try again.")
      // Refresh anyway to ensure UI is in sync
      await refreshBudgets().catch(() => {})
    }
  }

  const budgets = (financeState.budgets || []).map(normalizeBudgetRow)
  const filteredBudgets = budgets.filter((budget) => {
    if (!budget) return false
    const matchesSearch = budget.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         budget.budgetType?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         budget.period?.toLowerCase().includes(searchTerm.toLowerCase())
    const matchesStatus = statusFilter === "All" || budget.status === statusFilter.toLowerCase().replace(" ", "-")
    return matchesSearch && matchesStatus
  })
  
  const error = financeState.error
  const hasActiveFilters = searchTerm !== "" || statusFilter !== "All"

  const totalBudgeted = filteredBudgets.reduce((sum, budget) => sum + (budget.budgeted || 0), 0)
  const totalActual = filteredBudgets.reduce((sum, budget) => sum + (budget.actual || 0), 0)
  const totalVariance = totalBudgeted - totalActual
  const overBudgetCount = filteredBudgets.filter((b) => b.status === "over-budget").length

  return (
    <Box sx={{ width: "100%" }}>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => {}}>
          {error}
        </Alert>
      )}

      <AltStatsSection
        sx={{ px: 2, mb: { xs: 2, sm: 3 } }}
        stats={[
          { value: `£${totalBudgeted.toLocaleString('en-GB')}`, label: "Total Budgeted", color: "primary", icon: <SavingsIcon /> },
          { value: `£${totalActual.toLocaleString('en-GB')}`, label: "Total Actual", color: totalActual > totalBudgeted ? "error" : "success", icon: <TrendingUpIcon /> },
          { value: `£${Math.abs(totalVariance).toLocaleString('en-GB')}`, label: totalVariance >= 0 ? "Under Budget" : "Over Budget", color: totalVariance < 0 ? "error" : "success", icon: <CompareArrowsIcon /> },
          { value: overBudgetCount.toString(), label: "Over Budget", color: "error", icon: <WarningAmberIcon /> },
        ] as AltStatItem[]}
      />

      <DataHeader
        onRefresh={() => refreshBudgets().catch(() => {})}
        showDateControls={false}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search budgets..."
        filters={[
          {
            label: "Status",
            options: [
              { id: "all", name: "All" },
              { id: "on-track", name: "On Track" },
              { id: "over-budget", name: "Over Budget" },
              { id: "under-budget", name: "Under Budget" }
            ],
            selectedValues: statusFilter !== "All" ? [statusFilter.toLowerCase().replace(" ", "-")] : ["all"],
            onSelectionChange: (values) => setStatusFilter(values[0] ? values[0].split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ") : "All")
          }
        ]}
        filtersExpanded={false}
        onFiltersToggle={() => {}}
        sortOptions={[
          { label: "Name", value: "name" },
          { label: "Budget Type", value: "budgetType" },
          { label: "Budgeted Amount", value: "budgeted" },
          { label: "Actual Amount", value: "actual" },
          { label: "Variance", value: "remaining" },
        ]}
        sortValue="name"
        sortDirection="asc"
        onSortChange={() => {}}
        onExportCSV={() => {}}
        onCreateNew={handleOpenCreateModal}
        createButtonLabel="Create Budget"
        createDisabled={!canMutate}
        createDisabledTooltip="You don't have permission to create or edit budgets."
      />

      <TableContainer component={Paper} sx={{ mt: 2 }}>
        <Table>
          <TableHead>
            <TableRow>
              {[
                "Name",
                "Budget Type",
                "Period",
                "Start Date",
                "Budgeted",
                "Actual",
                "Variance",
                "% Used",
                "Progress",
                "Status",
                "Actions",
              ].map((label) => (
                <TableCell key={label} align="center" sx={financeTableHeaderCellSx}>
                  <Typography variant="subtitle2" sx={{ fontWeight: "bold" }}>
                    {label}
                  </Typography>
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredBudgets.length > 0 ? (
              filteredBudgets.map((budget) => (
                <TableRow
                  key={budget.id}
                  hover
                  onClick={() => handleOpenViewModal(budget)}
                  sx={{
                    cursor: "pointer",
                    "& > td": { paddingTop: 1, paddingBottom: 1 },
                  }}
                >
                  <TableCell align="center" sx={{ verticalAlign: "middle", fontWeight: 500 }}>
                    {budget.name || "Unnamed Budget"}
                  </TableCell>
                  <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                    <Chip label={formatBudgetType(budget.budgetType)} size="small" variant="outlined" />
                  </TableCell>
                  <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                    {budget.period_type
                      ? formatBudgetType(budget.period_type)
                      : budget.period || "—"}
                  </TableCell>
                  <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                    {budget.period_start
                      ? formatUkDate(budget.period_start)
                      : "—"}
                  </TableCell>
                  <TableCell align="center" sx={{ verticalAlign: "middle", fontWeight: 500 }}>
                    {formatMoney(budget.budgeted)}
                  </TableCell>
                  <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                    {formatMoney(budget.actual)}
                  </TableCell>
                  <TableCell
                    align="center"
                    sx={{
                      verticalAlign: "middle",
                      color: budget.remaining < 0 ? "error.main" : "success.main",
                      fontWeight: 500,
                    }}
                  >
                    {budget.remaining >= 0 ? "+" : ""}
                    {formatMoney(budget.remaining)}
                  </TableCell>
                  <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                    <Typography
                      variant="body2"
                      fontWeight="medium"
                      color={budget.percentage > 100 ? "error.main" : "text.primary"}
                    >
                      {(Number(budget.percentage) || 0).toFixed(1)}%
                    </Typography>
                  </TableCell>
                  <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                    <Box sx={{ width: 100, mx: "auto" }}>
                      <LinearProgress
                        variant="determinate"
                        value={Math.min(Number(budget.percentage) || 0, 100)}
                        sx={{
                          height: 8,
                          borderRadius: 2,
                          backgroundColor: "action.hover",
                          "& .MuiLinearProgress-bar": {
                            backgroundColor:
                              budget.percentage > 100
                                ? "error.main"
                                : budget.percentage >= 80
                                  ? "warning.main"
                                  : themeConfig.brandColors.navy,
                          },
                        }}
                      />
                    </Box>
                  </TableCell>
                  <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                    <Chip
                      label={formatStatusLabel(budget.status)}
                      size="small"
                      color={statusChipColor(budget.status)}
                    />
                  </TableCell>
                  <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                    <Box display="flex" gap={1} justifyContent="center">
                      <IconButton
                        size="small"
                        color="primary"
                        disabled={!canMutate}
                        title={canMutate ? "Edit" : "No permission to edit"}
                        onClick={(e) => {
                          e.stopPropagation()
                          handleOpenEditModal(budget)
                        }}
                      >
                        <EditIcon />
                      </IconButton>
                      <IconButton
                        size="small"
                        color="error"
                        disabled={!canRemove}
                        title={canRemove ? "Delete" : "No permission to delete"}
                        onClick={(e) => {
                          e.stopPropagation()
                          void handleDeleteBudgetAction(budget)
                        }}
                      >
                        <DeleteIcon />
                      </IconButton>
                    </Box>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={11} align="center">
                  <EmptyStateCard
                    icon={AccountBalanceWallet}
                    title={hasActiveFilters ? "No budgets match your filters" : "No budgets found"}
                    description={
                      hasActiveFilters
                        ? "Try adjusting your search or filters."
                        : "Create your first budget to start tracking."
                    }
                    cardSx={{ maxWidth: 560, mx: "auto", boxShadow: "none" }}
                  />
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Budget CRUD Modal */}
      <CRUDModal
        open={isCRUDModalOpen}
        onClose={(reason) => {
          setIsCRUDModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            setEditingBudget(null)
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "budget",
          crudMode,
          id: editingBudget?.id,
          itemLabel: editingBudget?.name || undefined,
        }}
        title={
          crudMode === "create"
            ? "Create budget"
            : crudMode === "edit"
              ? "Edit budget"
              : "View budget"
        }
        icon={<AccountBalanceWallet />}
        mode={crudMode}
        maxWidth="md"
        onSave={crudMode !== "view" ? handleSaveBudget : undefined}
        onEdit={() => setCrudMode("edit")}
        hideSaveButton={crudMode === "view"}
        formRef={budgetFormRef}
        saveButtonText={crudMode === "create" ? "Create budget" : "Update budget"}
        disabled={(crudMode === "create" || crudMode === "edit") && !canMutate}
      >
        <BudgetCRUDForm
          key={editingBudget?.id ?? "new"}
          ref={budgetFormRef}
          budget={editingBudget}
          mode={crudMode}
          onSave={handleSaveBudget}
        />
      </CRUDModal>
    </Box>
  )
}

export default Budgeting
