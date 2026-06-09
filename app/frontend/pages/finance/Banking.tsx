"use client"

import React, { useCallback, useState, useEffect, useMemo, useRef } from "react"
import { useLocation, useSearchParams } from "react-router-dom"
import {
  Box,
  Typography,
  Card,
  CardContent,
  Button,
  Grid,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TablePagination,
  Paper,
  Chip,
  IconButton,
  Menu,
  MenuItem,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Divider,
  TextField,
  Checkbox,
  FormControlLabel,
  Stack,
  FormControl,
  InputLabel,
  Select,
} from "@mui/material"
import {
  MoreVert,
  Visibility,
  VisibilityOff,
  Sync,
  Edit,
  Delete,
  AccountBalance,
  Close,
  CheckCircle,
  Download,
  Payments,
  Business,
} from "@mui/icons-material"

import { useFinance } from "../../../backend/context/FinanceContext"
import DataHeader from "../../components/reusable/DataHeader"
import AltStatsSection, { type AltStatItem } from "../../components/reusable/AltStatsSection"
import CRUDModal, { isCrudModalHardDismiss, removeWorkspaceFormDraft } from "../../components/reusable/CRUDModal"
import BankAccountCRUDForm, { type BankAccountCRUDFormHandle } from "../../components/finance/forms/BankAccountCRUDForm"
import BankRuleCRUDForm, { type BankRuleCRUDFormHandle } from "../../components/finance/forms/BankRuleCRUDForm"
import BankTransferForm, { type BankTransferFormHandle } from "../../components/finance/forms/BankTransferForm"
import ClearingAccountCRUDForm, { type ClearingAccountCRUDFormHandle } from "../../components/finance/forms/ClearingAccountCRUDForm"
import StatementImportForm from "../../components/finance/forms/StatementImportForm"
import type { 
  BankAccount, 
  BankStatement, 
  BankRule, 
  BankTransfer, 
  ClearingAccount, 
  FXRevaluation 
} from "../../../backend/interfaces/Finance"
import { alpha } from "@mui/material/styles"
import { themeConfig } from "../../../theme/AppTheme"
import { usePermission } from "../../hooks/usePermission"
import EmptyStateCard from "../../components/reusable/EmptyStateCard"
import DateSelectField from "../../components/reusable/DateSelectField"
import { dateStringToDate, dateToDateString, financeClickableRowSx, financeTableHeaderCellSx, formatCurrency, formatPascalCase, formatUkDate } from "./financeUi"

interface TabPanelProps {
  children?: React.ReactNode
  index: number
  value: number
}

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props
  return (
    <div role="tabpanel" hidden={value !== index} {...other}>
      {value === index && <Box sx={{ pt: 3 }}>{children}</Box>}
    </div>
  )
}

const Banking = () => {
  const [showBalances, setShowBalances] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [activeTab, setActiveTab] = useState(0)
  const [page, setPage] = useState(0)
  const [rowsPerPage, setRowsPerPage] = useState(10)
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null)
  const [selectedAccount, setSelectedAccount] = useState<BankAccount | null>(null)
  const [ruleAnchorEl, setRuleAnchorEl] = useState<null | HTMLElement>(null)
  const [selectedRule, setSelectedRule] = useState<BankRule | null>(null)
  const [transferAnchorEl, setTransferAnchorEl] = useState<null | HTMLElement>(null)
  const [selectedTransfer, setSelectedTransfer] = useState<BankTransfer | null>(null)
  
  const { 
    state: financeState, 
    refreshAll,
    refreshBankAccounts, 
    refreshTransactions,
    refreshBankReconciliations,
    refreshBankStatements,
    refreshBankRules,
    refreshBankTransfers,
    refreshClearingAccounts,
    refreshFXRevaluations,
    createBankAccount,
    updateBankAccount,
    deleteBankAccount,
    createBankStatement,
    importBankStatements,
    autoMatchStatements,
    manualMatchStatement,
    codeUncategorizedTransaction,
    createBankRule,
    updateBankRule,
    deleteBankRule,
    createBankTransfer,
    updateBankTransfer,
    deleteBankTransfer,
    createClearingAccount,
    updateClearingAccount,
    deleteClearingAccount,
    performFXRevaluation,
    startReconciliation,
    reconcileTransaction,
  } = useFinance()

  const { canEdit, canDelete } = usePermission()
  const canMutate = canEdit("finance", "banking")
  const canRemove = canDelete("finance", "banking")
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const bankAccountFormRef = useRef<BankAccountCRUDFormHandle | null>(null)
  const bankRuleFormRef = useRef<BankRuleCRUDFormHandle | null>(null)
  const bankTransferFormRef = useRef<BankTransferFormHandle | null>(null)
  const clearingAccountFormRef = useRef<ClearingAccountCRUDFormHandle | null>(null)

  // CRUD Modal states
  const [isCRUDModalOpen, setIsCRUDModalOpen] = useState(false)
  const [crudMode, setCrudMode] = useState<"create" | "edit" | "view">("create")
  const [editingAccount, setEditingAccount] = useState<BankAccount | null>(null)

  // Bank Rule CRUD Modal states
  const [isRuleModalOpen, setIsRuleModalOpen] = useState(false)
  const [ruleMode, setRuleMode] = useState<"create" | "edit">("create")
  const [editingRule, setEditingRule] = useState<BankRule | null>(null)

  // Bank Transfer CRUD Modal states
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false)
  const [transferMode, setTransferMode] = useState<"create" | "edit">("create")
  const [editingTransfer, setEditingTransfer] = useState<BankTransfer | null>(null)

  // Clearing Account CRUD Modal states
  const [isClearingModalOpen, setIsClearingModalOpen] = useState(false)
  const [clearingMode, setClearingMode] = useState<"create" | "edit">("create")
  const [editingClearing, setEditingClearing] = useState<ClearingAccount | null>(null)

  // Statement Import Modal states
  const [isImportModalOpen, setIsImportModalOpen] = useState(false)
  const [importAccountId, setImportAccountId] = useState("")

  // View Dialog state
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false)
  const [viewingAccount, setViewingAccount] = useState<BankAccount | null>(null)

  // Reconciliation Dialog state
  const [isReconcileDialogOpen, setIsReconcileDialogOpen] = useState(false)
  const [reconcilingAccount, setReconcilingAccount] = useState<BankAccount | null>(null)
  const [statementBalance, setStatementBalance] = useState("")
  const [statementDate, setStatementDate] = useState(new Date().toISOString().split('T')[0])
  const [selectedTransactions, setSelectedTransactions] = useState<Set<string>>(new Set())

  const loadData = useCallback(async () => {
    // Prefer a batched refresh to minimize rerenders.
    await refreshAll()
  }, [refreshAll])

  useEffect(() => {
    // Attempt to reload if no data and not loading
    if (financeState.bankAccounts.length === 0 && !financeState.loading) {
      loadData().catch(() => {})
    }
  }, [financeState.bankAccounts.length, financeState.loading, loadData])

  useEffect(() => {
    const entity = String(searchParams.get("crudEntity") || "")
    const mode = String(searchParams.get("crudMode") || "")
    if (mode !== "create") return

    if (entity === "bankAccount") {
      handleOpenCreateModal()
    } else if (entity === "bankRule") {
      handleOpenCreateRuleModal()
    } else if (entity === "bankTransfer") {
      handleOpenCreateTransferModal()
    } else if (entity === "clearingAccount") {
      handleOpenCreateClearingModal()
    } else if (entity === "statementImport") {
      handleOpenImportModal()
    } else {
      return
    }

    const next = new URLSearchParams(searchParams)
    next.delete("crudEntity")
    next.delete("crudMode")
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  const handleMenuClick = (event: React.MouseEvent<HTMLElement>, account: BankAccount) => {
    setAnchorEl(event.currentTarget)
    setSelectedAccount(account)
  }

  const handleMenuClose = () => {
    setAnchorEl(null)
    setSelectedAccount(null)
  }

  // Date filtering helper for transactions (currently disabled - no date controls)
  const isDateInRange = (_date: string) => {
    return true // No date filtering when date controls are disabled
  }

  // CRUD Handlers
  const handleOpenCreateModal = () => {
    if (!canMutate) return
    setCrudMode("create")
    setEditingAccount(null)
    setIsCRUDModalOpen(true)
  }

  const handleOpenEditModal = (account: BankAccount) => {
    if (!canMutate) return
    setCrudMode("edit")
    setEditingAccount(account)
    setIsCRUDModalOpen(true)
    handleMenuClose()
  }

  const handleOpenViewDialog = (account: BankAccount) => {
    setCrudMode("view")
    setEditingAccount(account)
    setIsCRUDModalOpen(true)
    handleMenuClose()
  }

  // Form submit handler
  const handleSaveBankAccount = async (data: any) => {
    const accountSnapshot = editingAccount
    const modeSnapshot = crudMode
    try {
      // Filter out undefined values
      const cleanData = Object.fromEntries(
        Object.entries(data).filter(([_, v]) => v !== undefined)
      )
      
      if (crudMode === "create") {
        await createBankAccount(cleanData)
      } else if (crudMode === "edit" && editingAccount) {
        // Include id in update
        await updateBankAccount(editingAccount.id, { ...cleanData, id: editingAccount.id })
      }
      await refreshBankAccounts()
      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "bankAccount",
        crudMode: modeSnapshot,
        id: accountSnapshot?.id,
        itemLabel: accountSnapshot?.name || undefined,
      })
      setIsCRUDModalOpen(false)
      setEditingAccount(null)
    } catch (error) {
      // Error saving bank account - handled by context
      throw error
    }
  }

  const handleDeleteAccount = async (account: BankAccount) => {
    if (!canRemove) return
    if (!window.confirm(`Are you sure you want to delete ${account.name}? This action cannot be undone.`)) {
      return
    }

    try {
      await deleteBankAccount(account.id)
      await refreshBankAccounts()
      handleMenuClose()
    } catch (error) {
      // Error deleting bank account - handled by context
      alert("Failed to delete account. It may have associated transactions.")
    }
  }

  // Bank Rule Handlers
  const handleOpenCreateRuleModal = () => {
    setRuleMode("create")
    setEditingRule(null)
    setIsRuleModalOpen(true)
  }

  const handleOpenEditRuleModal = (rule: BankRule) => {
    setRuleMode("edit")
    setEditingRule(rule)
    setIsRuleModalOpen(true)
  }

  const handleSaveBankRule = async (data: any) => {
    const ruleSnapshot = editingRule
    const ruleModeSnapshot = ruleMode
    try {
      // Filter out undefined values
      const cleanData = Object.fromEntries(
        Object.entries(data).filter(([_, v]) => v !== undefined)
      )
      
      if (ruleMode === "create") {
        await createBankRule(cleanData)
      } else if (ruleMode === "edit" && editingRule) {
        // Include id in update
        await updateBankRule(editingRule.id, { ...cleanData, id: editingRule.id })
      }
      await refreshBankRules()
      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "bankRule",
        crudMode: ruleModeSnapshot,
        id: ruleSnapshot?.id,
        itemLabel: ruleSnapshot?.name || undefined,
      })
      setIsRuleModalOpen(false)
      setEditingRule(null)
    } catch (error) {
      // Error saving bank rule - handled by context
      throw error
    }
  }

  const handleDeleteRule = async (rule: BankRule) => {
    if (!window.confirm(`Are you sure you want to delete rule "${rule.name}"?`)) {
      return
    }
    try {
      await deleteBankRule(rule.id)
      await refreshBankRules()
    } catch (error) {
      // Error deleting bank rule - handled by context
      alert("Failed to delete rule.")
    }
  }

  const handleRuleMenuClick = (event: React.MouseEvent<HTMLElement>, rule: BankRule) => {
    event.stopPropagation()
    setRuleAnchorEl(event.currentTarget)
    setSelectedRule(rule)
  }

  const handleRuleMenuClose = () => {
    setRuleAnchorEl(null)
    setSelectedRule(null)
  }

  const handleTransferMenuClick = (event: React.MouseEvent<HTMLElement>, transfer: BankTransfer) => {
    event.stopPropagation()
    setTransferAnchorEl(event.currentTarget)
    setSelectedTransfer(transfer)
  }

  const handleTransferMenuClose = () => {
    setTransferAnchorEl(null)
    setSelectedTransfer(null)
  }

  const handleDeleteTransfer = async (transfer: BankTransfer) => {
    if (!canRemove) return
    if (!window.confirm(`Delete this transfer? This action cannot be undone.`)) {
      return
    }
    try {
      await deleteBankTransfer(transfer.id)
      await refreshBankTransfers()
      await refreshBankAccounts()
      handleTransferMenuClose()
    } catch (error) {
      alert("Failed to delete transfer.")
    }
  }

  // Bank Transfer Handlers
  const handleOpenCreateTransferModal = () => {
    setTransferMode("create")
    setEditingTransfer(null)
    setIsTransferModalOpen(true)
  }

  const handleOpenEditTransferModal = (transfer: BankTransfer) => {
    setTransferMode("edit")
    setEditingTransfer(transfer)
    setIsTransferModalOpen(true)
  }

  const handleSaveBankTransfer = async (data: any) => {
    const transferSnapshot = editingTransfer
    const transferModeSnapshot = transferMode
    try {
      // Filter out undefined values
      const cleanData = Object.fromEntries(
        Object.entries(data).filter(([_, v]) => v !== undefined)
      )
      
      if (transferMode === "create") {
        await createBankTransfer(cleanData)
      } else if (transferMode === "edit" && editingTransfer) {
        // Include id in update
        await updateBankTransfer(editingTransfer.id, { ...cleanData, id: editingTransfer.id })
      }
      await refreshBankTransfers()
      await refreshBankAccounts()
      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "bankTransfer",
        crudMode: transferModeSnapshot,
        id: transferSnapshot?.id,
        itemLabel: transferSnapshot?.reference || transferSnapshot?.description || transferSnapshot?.id || undefined,
      })
      setIsTransferModalOpen(false)
      setEditingTransfer(null)
    } catch (error) {
      // Error saving bank transfer - handled by context
      throw error
    }
  }

  // Clearing Account Handlers
  const handleOpenCreateClearingModal = () => {
    setClearingMode("create")
    setEditingClearing(null)
    setIsClearingModalOpen(true)
  }

  const handleOpenEditClearingModal = (clearing: ClearingAccount) => {
    setClearingMode("edit")
    setEditingClearing(clearing)
    setIsClearingModalOpen(true)
  }

  const handleSaveClearingAccount = async (data: any) => {
    const clearingSnapshot = editingClearing
    const clearingModeSnapshot = clearingMode
    try {
      if (clearingMode === "create") {
        await createClearingAccount(data)
      } else if (clearingMode === "edit" && editingClearing) {
        await updateClearingAccount(editingClearing.id, data)
      }
      await refreshClearingAccounts()
      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "clearingAccount",
        crudMode: clearingModeSnapshot,
        id: clearingSnapshot?.id,
        itemLabel: clearingSnapshot?.name || undefined,
      })
      setIsClearingModalOpen(false)
      setEditingClearing(null)
    } catch (error) {
      // Error saving clearing account - handled by context
      throw error
    }
  }

  // Statement Import Handlers
  const handleOpenImportModal = (accountId?: string) => {
    setImportAccountId(accountId || financeState.bankAccounts[0]?.id || "")
    setIsImportModalOpen(true)
  }

  const handleImportStatements = async (statements: Omit<BankStatement, "id" | "bank_account_id">[]) => {
    await importBankStatements(importAccountId, statements)
    await refreshBankStatements()
  }

  // Reconciliation Handlers
  const handleOpenReconciliation = (account: BankAccount) => {
    setReconcilingAccount(account)
    setStatementBalance("")
    setStatementDate(new Date().toISOString().split('T')[0])
    setSelectedTransactions(new Set())
    setIsReconcileDialogOpen(true)
    handleMenuClose()
  }

  const handleToggleTransaction = (transactionId: string) => {
    const newSelected = new Set(selectedTransactions)
    if (newSelected.has(transactionId)) {
      newSelected.delete(transactionId)
    } else {
      newSelected.add(transactionId)
    }
    setSelectedTransactions(newSelected)
  }

  const handleStartReconciliation = async () => {
    if (!reconcilingAccount) return

    try {
      await startReconciliation(
        reconcilingAccount.id,
        new Date(statementDate),
        parseFloat(statementBalance),
        "Current User" // In production, use actual user name
      )
      
      // Mark selected transactions as reconciled
      for (const transactionId of selectedTransactions) {
        await reconcileTransaction(transactionId, `STMT-${Date.now()}`)
      }
      
      await Promise.all([
        refreshBankAccounts(),
        refreshTransactions(),
        refreshBankReconciliations(),
      ])
      
      setIsReconcileDialogOpen(false)
      alert("Reconciliation completed successfully!")
    } catch (error) {
      // Error during reconciliation - handled by context
      alert("Failed to complete reconciliation. Please try again.")
    }
  }

  const filteredAccounts = financeState.bankAccounts.filter(
    (account) => {
      if (!account) return false
      return account.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
             account.bank?.toLowerCase().includes(searchTerm.toLowerCase())
    }
  )

  const paginatedAccounts = useMemo(
    () => filteredAccounts.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [filteredAccounts, page, rowsPerPage],
  )

  useEffect(() => {
    setPage(0)
  }, [searchTerm, activeTab])

  const filteredTransactions = financeState.transactions.filter(
    (transaction) => transaction && isDateInRange(transaction.date)
  )

  const totalBalance = financeState.bankAccounts.reduce((sum, account) => sum + (account.balance || 0), 0)
  const hasActiveFilters = searchTerm !== ""

  const transactionStats = useMemo(() => {
    const moneyIn = filteredTransactions
      .filter((t) => t.type === "sale")
      .reduce((sum, t) => sum + Math.abs(t.totalAmount || 0), 0)
    const moneyOut = filteredTransactions
      .filter((t) => t.type === "purchase")
      .reduce((sum, t) => sum + Math.abs(t.totalAmount || 0), 0)
    return {
      count: filteredTransactions.length,
      moneyIn,
      moneyOut,
      net: moneyIn - moneyOut,
    }
  }, [filteredTransactions])

  // Per-tab create button configuration so the header create action matches the active tab.
  const createConfig: { onCreateNew?: () => void; label?: string } = (() => {
    switch (activeTab) {
      case 0:
        return { onCreateNew: handleOpenCreateModal, label: "Add Account" }
      case 2:
        return { onCreateNew: () => handleOpenImportModal(), label: "Import Statements" }
      case 3:
        return { onCreateNew: handleOpenCreateRuleModal, label: "Create Rule" }
      case 4:
        return { onCreateNew: handleOpenCreateTransferModal, label: "New Transfer" }
      default:
        return {}
    }
  })()

  const headerAdditionalButtons = [
    ...(activeTab === 0
      ? [
          {
            label: showBalances ? "Hide Balances" : "Show Balances",
            icon: showBalances ? <VisibilityOff /> : <Visibility />,
            onClick: () => setShowBalances(!showBalances),
            variant: "outlined" as const,
            color: "secondary" as const,
          },
        ]
      : []),
    ...(activeTab === 2
      ? [
          {
            label: "Auto-Match",
            icon: <Sync />,
            onClick: () => {
              const accountId = financeState.bankAccounts[0]?.id
              if (accountId) autoMatchStatements(accountId)
            },
            variant: "outlined" as const,
            color: "secondary" as const,
          },
        ]
      : []),
  ]

  return (
    <Box sx={{ width: "100%" }}>
      {financeState.error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => {}}>
          {financeState.error}
        </Alert>
      )}

      {activeTab === 0 && (
        <AltStatsSection
          sx={{ mb: { xs: 2, sm: 3 } }}
          stats={[
            { value: financeState.bankAccounts.length.toString(), label: "Total Accounts", color: "primary", icon: <AccountBalance /> },
            { value: showBalances ? `£${totalBalance.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "••••••", label: "Total Balance", color: "success", icon: <Payments /> },
            { value: financeState.bankAccounts.filter(acc => acc.status === "active").length.toString(), label: "Active Accounts", color: "success", icon: <CheckCircle /> },
            { value: new Set(financeState.bankAccounts.map(acc => acc.bank)).size.toString(), label: "Banks", color: "info", icon: <Business /> },
          ] as AltStatItem[]}
        />
      )}

      {activeTab === 1 && (
        <AltStatsSection
          sx={{ mb: { xs: 2, sm: 3 } }}
          stats={[
            { value: transactionStats.count.toString(), label: "Total Transactions", color: "primary", icon: <Sync /> },
            { value: `£${transactionStats.moneyIn.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, label: "Money In", color: "success", icon: <Payments /> },
            { value: `£${transactionStats.moneyOut.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, label: "Money Out", color: "error", icon: <Payments /> },
            { value: `£${transactionStats.net.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, label: "Net", color: transactionStats.net < 0 ? "error" : "info", icon: <AccountBalance /> },
          ] as AltStatItem[]}
        />
      )}

      <DataHeader
        onRefresh={loadData}
        showDateControls={false}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search accounts..."
        onCreateNew={createConfig.onCreateNew}
        createButtonLabel={createConfig.label}
        createDisabled={!canMutate}
        createDisabledTooltip="You don't have permission to create or edit banking data."
        additionalButtons={headerAdditionalButtons}
        additionalControls={
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Button
              variant={activeTab === 0 ? "contained" : "outlined"}
              size="small"
              onClick={() => setActiveTab(0)}
              sx={
                activeTab === 0
                  ? { 
                      bgcolor: themeConfig.brandColors.offWhite,
                      color: themeConfig.brandColors.navy,
                      "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
                      whiteSpace: "nowrap"
                    }
                  : { 
                      color: themeConfig.brandColors.offWhite,
                      borderColor: alpha(themeConfig.brandColors.offWhite, 0.5),
                      "&:hover": { borderColor: themeConfig.brandColors.offWhite, bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1) },
                      whiteSpace: "nowrap"
                    }
              }
            >
              Accounts
            </Button>
            <Button
              variant={activeTab === 1 ? "contained" : "outlined"}
              size="small"
              onClick={() => setActiveTab(1)}
              sx={
                activeTab === 1
                  ? { 
                      bgcolor: themeConfig.brandColors.offWhite,
                      color: themeConfig.brandColors.navy,
                      "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
                      whiteSpace: "nowrap"
                    }
                  : { 
                      color: themeConfig.brandColors.offWhite,
                      borderColor: alpha(themeConfig.brandColors.offWhite, 0.5),
                      "&:hover": { borderColor: themeConfig.brandColors.offWhite, bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1) },
                      whiteSpace: "nowrap"
                    }
              }
            >
              Transactions
            </Button>
            <Button
              variant={activeTab === 2 ? "contained" : "outlined"}
              size="small"
              onClick={() => setActiveTab(2)}
              sx={
                activeTab === 2
                  ? { 
                      bgcolor: themeConfig.brandColors.offWhite,
                      color: themeConfig.brandColors.navy,
                      "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
                      whiteSpace: "nowrap"
                    }
                  : { 
                      color: themeConfig.brandColors.offWhite,
                      borderColor: alpha(themeConfig.brandColors.offWhite, 0.5),
                      "&:hover": { borderColor: themeConfig.brandColors.offWhite, bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1) },
                      whiteSpace: "nowrap"
                    }
              }
            >
              Statements
            </Button>
            <Button
              variant={activeTab === 3 ? "contained" : "outlined"}
              size="small"
              onClick={() => setActiveTab(3)}
              sx={
                activeTab === 3
                  ? { 
                      bgcolor: themeConfig.brandColors.offWhite,
                      color: themeConfig.brandColors.navy,
                      "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
                      whiteSpace: "nowrap"
                    }
                  : { 
                      color: themeConfig.brandColors.offWhite,
                      borderColor: alpha(themeConfig.brandColors.offWhite, 0.5),
                      "&:hover": { borderColor: themeConfig.brandColors.offWhite, bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1) },
                      whiteSpace: "nowrap"
                    }
              }
            >
              Rules
            </Button>
            <Button
              variant={activeTab === 4 ? "contained" : "outlined"}
              size="small"
              onClick={() => setActiveTab(4)}
              sx={
                activeTab === 4
                  ? { 
                      bgcolor: themeConfig.brandColors.offWhite,
                      color: themeConfig.brandColors.navy,
                      "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
                      whiteSpace: "nowrap"
                    }
                  : { 
                      color: themeConfig.brandColors.offWhite,
                      borderColor: alpha(themeConfig.brandColors.offWhite, 0.5),
                      "&:hover": { borderColor: themeConfig.brandColors.offWhite, bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1) },
                      whiteSpace: "nowrap"
                    }
              }
            >
              Transfers
            </Button>
            <Button
              variant={activeTab === 5 ? "contained" : "outlined"}
              size="small"
              onClick={() => setActiveTab(5)}
              sx={
                activeTab === 5
                  ? { 
                      bgcolor: themeConfig.brandColors.offWhite,
                      color: themeConfig.brandColors.navy,
                      "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
                      whiteSpace: "nowrap"
                    }
                  : { 
                      color: themeConfig.brandColors.offWhite,
                      borderColor: alpha(themeConfig.brandColors.offWhite, 0.5),
                      "&:hover": { borderColor: themeConfig.brandColors.offWhite, bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1) },
                      whiteSpace: "nowrap"
                    }
              }
            >
              Reconciliation
            </Button>
          </Box>
        }
      />
        {/* All summary cards and TabPanels below are inside this parent Box */}


      <TabPanel value={activeTab} index={0}>
        <Box>
          <Paper
            sx={{
              width: "100%",
              overflow: "hidden",
              borderRadius: 1,
              boxShadow: 1,
            }}
          >
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    {["Bank", "Account Name", "Account Number", "Type", "Balance", "Status", "Actions"].map((label) => (
                      <TableCell key={label} align="center" sx={financeTableHeaderCellSx}>
                        <Typography variant="subtitle2" sx={{ fontWeight: "bold" }}>
                          {label}
                        </Typography>
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {paginatedAccounts.length > 0 ? (
                    paginatedAccounts.map((account) => (
                      <TableRow
                        key={account.id}
                        hover
                        onClick={() => handleOpenViewDialog(account)}
                        sx={financeClickableRowSx}
                      >
                        <TableCell align="center" sx={{ verticalAlign: "middle", fontWeight: 500 }}>{account.bank}</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>{account.name}</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                          {showBalances ? account.accountNumber : "****" + account.accountNumber.slice(-4)}
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                          <Chip
                            label={formatPascalCase(account.type)}
                            size="small"
                            color={
                              account.type === "checking" ? "primary" :
                              account.type === "savings" ? "success" :
                              account.type === "credit" ? "error" :
                              "secondary"
                            }
                            variant="filled"
                          />
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle", fontWeight: 500, color: account.balance < 0 ? "error.main" : "inherit" }}>
                          {showBalances ? formatCurrency(account.balance || 0, account.currency || "GBP") : "******"}
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                          <Chip
                            label={formatPascalCase(account.status)}
                            size="small"
                            variant="outlined"
                            color={
                              account.status === "active" ? "success" :
                              account.status === "inactive" ? "default" :
                              "warning"
                            }
                          />
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                          <IconButton onClick={(e) => {
                            e.stopPropagation()
                            handleMenuClick(e, account)
                          }} color="primary">
                            <MoreVert />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : null}
                </TableBody>
              </Table>
            </TableContainer>
            {filteredAccounts.length > 0 && (
              <TablePagination
                rowsPerPageOptions={[5, 10, 25]}
                component="div"
                count={filteredAccounts.length}
                rowsPerPage={rowsPerPage}
                page={page}
                onPageChange={(_e, newPage) => setPage(newPage)}
                onRowsPerPageChange={(e) => {
                  setRowsPerPage(parseInt(e.target.value, 10))
                  setPage(0)
                }}
              />
            )}
          </Paper>

          {filteredAccounts.length === 0 && (
            <EmptyStateCard
              icon={AccountBalance}
              title={hasActiveFilters ? "No accounts match your current filters" : "No bank accounts found"}
              description={
                hasActiveFilters ? "Try adjusting your filters or search query" : "Create your first bank account to get started."
              }
            />
          )}
        </Box>
      </TabPanel>

      <TabPanel value={activeTab} index={1}>
        <Box>
          <Paper sx={{ width: "100%", overflow: "hidden", borderRadius: 1, boxShadow: 1 }}>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    {["Date", "Description", "Category", "Type", "Amount", "Status"].map((label) => (
                      <TableCell key={label} align="center" sx={financeTableHeaderCellSx}>
                        <Typography variant="subtitle2" sx={{ fontWeight: "bold" }}>
                          {label}
                        </Typography>
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredTransactions.map((transaction) => (
                    <TableRow key={transaction.id} hover>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>{formatUkDate(transaction.date)}</TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle", fontWeight: 500 }}>{transaction.description}</TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>-</TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                        <Chip
                          label={formatPascalCase(transaction.type === "sale" ? "Income" : transaction.type === "purchase" ? "Expense" : transaction.type)}
                          size="small"
                          variant="outlined"
                          color={transaction.type === "sale" ? "success" : transaction.type === "purchase" ? "error" : "default"}
                        />
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle", fontWeight: 500, color: transaction.type === "sale" ? "success.main" : "error.main" }}>
                        {formatCurrency(Math.abs(transaction.totalAmount || 0), transaction.currency || "GBP")}
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                        <Chip
                          label={formatPascalCase(transaction.status)}
                          size="small"
                          color={transaction.status === "completed" ? "success" : "warning"}
                          variant="filled"
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>

          {filteredTransactions.length === 0 && (
            <EmptyStateCard
              icon={Sync}
              title="No transactions found"
              description="Transactions will appear here once you start recording banking activity."
            />
          )}
        </Box>
      </TabPanel>

      <TabPanel value={activeTab} index={2}>
        <Box>
          <Paper sx={{ width: "100%", overflow: "hidden", borderRadius: 1, boxShadow: 1 }}>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    {["Date", "Description", "Amount", "Type", "Status"].map((label) => (
                      <TableCell key={label} align="center" sx={financeTableHeaderCellSx}>
                        <Typography variant="subtitle2" sx={{ fontWeight: "bold" }}>
                          {label}
                        </Typography>
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {financeState.bankStatements.map((statement) => (
                    <TableRow key={statement.id} hover>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>{formatUkDate(statement.date)}</TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>{statement.description}</TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle", fontWeight: 500, color: statement.type === "debit" ? "error.main" : "success.main" }}>
                        {formatCurrency(Math.abs(statement.amount), statement.currency || "GBP")}
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                        <Chip label={formatPascalCase(statement.type)} size="small" color={statement.type === "debit" ? "error" : "success"} />
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                        <Chip
                          label={statement.reconciled ? "Reconciled" : "Unmatched"}
                          size="small"
                          color={statement.reconciled ? "success" : "warning"}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>

          {financeState.bankStatements.length === 0 && (
            <EmptyStateCard
              icon={Download}
              title="No bank statements found"
              description="Import bank statements to start reconciling your accounts."
            />
          )}
        </Box>
      </TabPanel>

      <TabPanel value={activeTab} index={3}>
        <Box>
          <Paper sx={{ width: "100%", overflow: "hidden", borderRadius: 1, boxShadow: 1 }}>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    {["Name", "Conditions", "Target Account", "Priority", "Status", "Actions"].map((label) => (
                      <TableCell key={label} align="center" sx={financeTableHeaderCellSx}>
                        <Typography variant="subtitle2" sx={{ fontWeight: "bold" }}>
                          {label}
                        </Typography>
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {financeState.bankRules.map((rule) => (
                    <TableRow
                      key={rule.id}
                      hover
                      onClick={() => handleOpenEditRuleModal(rule)}
                      sx={financeClickableRowSx}
                    >
                      <TableCell align="center" sx={{ verticalAlign: "middle", fontWeight: 500 }}>{rule.name}</TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                        {rule.conditions.description_contains?.join(", ") || "Custom"}
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>{formatPascalCase(rule.target_account)}</TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>{rule.priority}</TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                        <Chip
                          label={rule.is_active ? "Active" : "Inactive"}
                          size="small"
                          color={rule.is_active ? "success" : "default"}
                        />
                      </TableCell>
                      <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                        <IconButton
                          size="small"
                          color="primary"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleRuleMenuClick(e, rule)
                          }}
                        >
                          <MoreVert />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>

          {financeState.bankRules.length === 0 && (
            <EmptyStateCard
              icon={CheckCircle}
              title="No bank rules found"
              description="Create bank rules to automatically categorize transactions."
            />
          )}
        </Box>
      </TabPanel>

      <TabPanel value={activeTab} index={4}>
        <Box>
          <Paper sx={{ width: "100%", overflow: "hidden", borderRadius: 1, boxShadow: 1 }}>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    {["Date", "From Account", "To Account", "Amount", "Status", "Actions"].map((label) => (
                      <TableCell key={label} align="center" sx={financeTableHeaderCellSx}>
                        <Typography variant="subtitle2" sx={{ fontWeight: "bold" }}>
                          {label}
                        </Typography>
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {financeState.bankTransfers.map((transfer) => {
                    const fromAccount = financeState.bankAccounts.find(a => a.id === transfer.from_account_id)
                    const toAccount = financeState.bankAccounts.find(a => a.id === transfer.to_account_id)
                    return (
                      <TableRow
                        key={transfer.id}
                        hover
                        onClick={() => handleOpenEditTransferModal(transfer)}
                        sx={financeClickableRowSx}
                      >
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>{formatUkDate(transfer.date)}</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>{fromAccount?.name || transfer.from_account_id}</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>{toAccount?.name || transfer.to_account_id}</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle", fontWeight: 500 }}>{formatCurrency(transfer.amount, transfer.currency || "GBP")}</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                          <Chip
                            label={formatPascalCase(transfer.status)}
                            size="small"
                            color={transfer.status === "completed" ? "success" : "warning"}
                          />
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                          <IconButton
                            size="small"
                            color="primary"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleTransferMenuClick(e, transfer)
                            }}
                          >
                            <MoreVert />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>

          {financeState.bankTransfers.length === 0 && (
            <EmptyStateCard
              icon={Sync}
              title="No bank transfers found"
              description="Create your first bank transfer to get started."
            />
          )}
        </Box>
      </TabPanel>

      <TabPanel value={activeTab} index={5}>
        <Box>
          <Card sx={{ 
            boxShadow: 3,
            borderRadius: 2
          }}>
            <CardContent>
              <Box sx={{ textAlign: "center", py: 8 }}>
                <Sync sx={{ fontSize: 48, color: "text.secondary", mb: 2 }} />
                <Typography variant="h6" fontWeight="medium" gutterBottom>
                  Start Reconciliation
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                  Compare your records with bank statements to ensure accuracy
                </Typography>
                <Button variant="contained" startIcon={<Sync />} color="primary">
                  Begin Reconciliation
                </Button>
              </Box>
            </CardContent>
          </Card>
        </Box>
      </TabPanel>
      
      {/* Bank Account CRUD Modal */}
      <CRUDModal
        open={isCRUDModalOpen}
        onClose={(reason) => {
          setIsCRUDModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            setEditingAccount(null)
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "bankAccount",
          crudMode,
          id: editingAccount?.id,
          itemLabel: editingAccount?.name || undefined,
        }}
        title={crudMode === "create" ? "Add Bank Account" : crudMode === "edit" ? "Edit Bank Account" : "View Bank Account"}
        icon={<AccountBalance />}
        mode={crudMode}
        onEdit={crudMode === "view" && canMutate ? () => setCrudMode("edit") : undefined}
        onSave={crudMode !== "view" ? () => bankAccountFormRef.current?.submit() : undefined}
        formRef={bankAccountFormRef}
        hideSaveButton={crudMode === "view"}
        saveButtonText={crudMode === "create" ? "Add Bank Account" : "Save Changes"}
        maxWidth="md"
      >
        <BankAccountCRUDForm
          ref={bankAccountFormRef}
          bankAccount={editingAccount}
          mode={crudMode}
          onSave={handleSaveBankAccount}
        />
      </CRUDModal>

      {/* View Account Dialog */}
      <Dialog
        open={isViewDialogOpen}
        onClose={() => setIsViewDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>
          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <AccountBalance color="primary" />
              <Typography variant="h6">Account Details</Typography>
            </Box>
            <IconButton onClick={() => setIsViewDialogOpen(false)}>
              <Close />
            </IconButton>
          </Box>
        </DialogTitle>
        <DialogContent dividers>
          {viewingAccount && (
            <Grid container spacing={3}>
              <Grid item xs={12} sm={6}>
                <Typography variant="subtitle2" color="text.secondary">
                  Bank Name
                </Typography>
                <Typography variant="body1" fontWeight="medium" gutterBottom>
                  {viewingAccount.bank}
                </Typography>
              </Grid>
              <Grid item xs={12} sm={6}>
                <Typography variant="subtitle2" color="text.secondary">
                  Account Name
                </Typography>
                <Typography variant="body1" fontWeight="medium" gutterBottom>
                  {viewingAccount.name}
                </Typography>
              </Grid>
              <Grid item xs={12} sm={6}>
                <Typography variant="subtitle2" color="text.secondary">
                  Account Number
                </Typography>
                <Typography variant="body1" fontWeight="medium" gutterBottom>
                  {viewingAccount.accountNumber}
                </Typography>
              </Grid>
              <Grid item xs={12} sm={6}>
                <Typography variant="subtitle2" color="text.secondary">
                  Account Type
                </Typography>
                <Chip
                  label={formatPascalCase(viewingAccount.type)}
                  color={
                    viewingAccount.type === "checking" ? "primary" :
                    viewingAccount.type === "savings" ? "success" :
                    viewingAccount.type === "credit" ? "error" :
                    "secondary"
                  }
                  size="small"
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <Typography variant="subtitle2" color="text.secondary">
                  Currency
                </Typography>
                <Typography variant="body1" fontWeight="medium" gutterBottom>
                  {viewingAccount.currency}
                </Typography>
              </Grid>
              <Grid item xs={12} sm={6}>
                <Typography variant="subtitle2" color="text.secondary">
                  Current Balance
                </Typography>
                <Typography 
                  variant="h6" 
                  fontWeight="bold" 
                  color={viewingAccount.balance < 0 ? "error.main" : "success.main"}
                >
                  ${viewingAccount.balance.toLocaleString()}
                </Typography>
              </Grid>
              <Grid item xs={12} sm={6}>
                <Typography variant="subtitle2" color="text.secondary">
                  Status
                </Typography>
                <Chip
                  label={formatPascalCase(viewingAccount.status)}
                  color={
                    viewingAccount.status === "active" ? "success" :
                    viewingAccount.status === "inactive" ? "default" :
                    "warning"
                  }
                  size="small"
                />
              </Grid>
            </Grid>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setIsViewDialogOpen(false)}>Close</Button>
          <Button
            variant="contained"
            onClick={() => {
              if (viewingAccount) {
                setIsViewDialogOpen(false)
                handleOpenEditModal(viewingAccount)
              }
            }}
          >
            Edit Account
          </Button>
        </DialogActions>
      </Dialog>

      {/* Reconciliation Dialog */}
      <Dialog
        open={isReconcileDialogOpen}
        onClose={() => setIsReconcileDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>
          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Sync color="primary" />
              <Typography variant="h6">Bank Reconciliation</Typography>
            </Box>
            <IconButton onClick={() => setIsReconcileDialogOpen(false)}>
              <Close />
            </IconButton>
          </Box>
        </DialogTitle>
        <DialogContent dividers>
          {reconcilingAccount && (
            <Box>
              <Typography variant="subtitle1" gutterBottom fontWeight="medium">
                Account: {reconcilingAccount.name}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                Current Balance: ${reconcilingAccount.balance.toLocaleString()}
              </Typography>

              <Stack spacing={3}>
                <DateSelectField
                  label="Statement Date"
                  value={dateStringToDate(statementDate)}
                  onChange={(date) => setStatementDate(dateToDateString(date))}
                />
                <TextField
                  label="Statement Balance"
                  type="number"
                  value={statementBalance}
                  onChange={(e) => setStatementBalance(e.target.value)}
                  fullWidth
                  helperText="Enter the closing balance from your bank statement"
                />

                <Divider />

                <Typography variant="subtitle2" fontWeight="medium">
                  Select Transactions to Reconcile
                </Typography>

                <Box sx={{ maxHeight: 300, overflow: "auto" }}>
                  {filteredTransactions
                    .filter(t => !t.reconciledAt)
                    .map((transaction) => (
                      <FormControlLabel
                        key={transaction.id}
                        control={
                          <Checkbox
                            checked={selectedTransactions.has(transaction.id)}
                            onChange={() => handleToggleTransaction(transaction.id)}
                          />
                        }
                        label={
                          <Box sx={{ display: "flex", justifyContent: "space-between", width: "100%" }}>
                            <Box>
                              <Typography variant="body2">{transaction.description}</Typography>
                              <Typography variant="caption" color="text.secondary">
                                {transaction.date}
                              </Typography>
                            </Box>
                            <Typography 
                              variant="body2" 
                              fontWeight="medium"
                              color={transaction.type === "sale" ? "success.main" : "error.main"}
                            >
                              ${Math.abs(transaction.totalAmount || 0).toLocaleString()}
                            </Typography>
                          </Box>
                        }
                        sx={{ width: "100%", mb: 1 }}
                      />
                    ))}
                </Box>

                <Box sx={{ bgcolor: "background.default", p: 2, borderRadius: 1 }}>
                  <Typography variant="body2" color="text.secondary">
                    Selected Transactions: {selectedTransactions.size}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Statement Balance: ${parseFloat(statementBalance || "0").toLocaleString()}
                  </Typography>
                </Box>
              </Stack>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setIsReconcileDialogOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleStartReconciliation}
            disabled={!statementBalance || selectedTransactions.size === 0}
            startIcon={<CheckCircle />}
          >
            Complete Reconciliation
          </Button>
        </DialogActions>
      </Dialog>
      
      {/* Bank Rule CRUD Modal */}
      <CRUDModal
        open={isRuleModalOpen}
        onClose={(reason) => {
          setIsRuleModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            setEditingRule(null)
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "bankRule",
          crudMode: ruleMode,
          id: editingRule?.id,
          itemLabel: editingRule?.name || undefined,
        }}
        title={ruleMode === "create" ? "Create Bank Rule" : "Edit Bank Rule"}
        icon={<Sync />}
        mode={ruleMode}
        onSave={ruleMode !== "view" ? () => bankRuleFormRef.current?.submit() : undefined}
        formRef={bankRuleFormRef}
        hideSaveButton={ruleMode === "view"}
        saveButtonText={ruleMode === "create" ? "Create Bank Rule" : "Save Changes"}
        maxWidth="md"
      >
        <BankRuleCRUDForm
          ref={bankRuleFormRef}
          bankRule={editingRule}
          mode={ruleMode}
          onSave={handleSaveBankRule}
        />
      </CRUDModal>

      {/* Bank Transfer Modal */}
      <CRUDModal
        open={isTransferModalOpen}
        onClose={(reason) => {
          setIsTransferModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            setEditingTransfer(null)
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "bankTransfer",
          crudMode: transferMode,
          id: editingTransfer?.id,
          itemLabel: editingTransfer?.reference || editingTransfer?.description || editingTransfer?.id || undefined,
        }}
        title={transferMode === "create" ? "Create Bank Transfer" : "Edit Bank Transfer"}
        icon={<Sync />}
        mode={transferMode}
        onSave={transferMode !== "view" ? () => bankTransferFormRef.current?.submit() : undefined}
        formRef={bankTransferFormRef}
        hideSaveButton={transferMode === "view"}
        saveButtonText={transferMode === "create" ? "Create Transfer" : "Save Changes"}
        maxWidth="md"
      >
        <BankTransferForm
          ref={bankTransferFormRef}
          bankTransfer={editingTransfer}
          mode={transferMode}
          onSave={handleSaveBankTransfer}
        />
      </CRUDModal>

      {/* Clearing Account Modal */}
      <CRUDModal
        open={isClearingModalOpen}
        onClose={(reason) => {
          setIsClearingModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            setEditingClearing(null)
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "clearingAccount",
          crudMode: clearingMode,
          id: editingClearing?.id,
          itemLabel: editingClearing?.name || undefined,
        }}
        title={clearingMode === "create" ? "Create Clearing Account" : "Edit Clearing Account"}
        icon={<AccountBalance />}
        mode={clearingMode}
        onSave={clearingMode !== "view" ? () => clearingAccountFormRef.current?.submit() : undefined}
        formRef={clearingAccountFormRef}
        hideSaveButton={clearingMode === "view"}
        saveButtonText={clearingMode === "create" ? "Create Clearing Account" : "Save Changes"}
        maxWidth="md"
      >
        <ClearingAccountCRUDForm
          ref={clearingAccountFormRef}
          clearingAccount={editingClearing}
          mode={clearingMode}
          onSave={handleSaveClearingAccount}
        />
      </CRUDModal>

      {/* Statement Import Modal */}
      <CRUDModal
        open={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        title="Import Bank Statements"
        icon={<Download />}
        mode="create"
        hideSaveButton
        maxWidth="md"
      >
        <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
          {importAccountId && (
            <FormControl sx={{ width: "100%", maxWidth: 360 }}>
              <InputLabel>Bank Account</InputLabel>
              <Select
                value={importAccountId}
                onChange={(e) => setImportAccountId(e.target.value)}
                label="Bank Account"
              >
                {financeState.bankAccounts.map((account) => (
                  <MenuItem key={account.id} value={account.id}>
                    {account.name} ({account.bank})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}
          <StatementImportForm
            bankAccountId={importAccountId}
            onImport={handleImportStatements}
            onClose={() => setIsImportModalOpen(false)}
          />
        </Box>
      </CRUDModal>

      {/* Account actions menu */}
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={handleMenuClose}
        sx={{ mt: 1 }}
      >
        <MenuItem onClick={() => selectedAccount && handleOpenViewDialog(selectedAccount)}>
          <Visibility sx={{ mr: 1 }} fontSize="small" />
          View Details
        </MenuItem>
        <MenuItem onClick={() => selectedAccount && handleOpenEditModal(selectedAccount)} disabled={!canMutate}>
          <Edit sx={{ mr: 1 }} fontSize="small" />
          Edit Account
        </MenuItem>
        <MenuItem onClick={() => selectedAccount && handleOpenReconciliation(selectedAccount)}>
          <Sync sx={{ mr: 1 }} fontSize="small" />
          Reconcile
        </MenuItem>
        <MenuItem onClick={() => selectedAccount && handleOpenImportModal(selectedAccount.id)}>
          <Download sx={{ mr: 1 }} fontSize="small" />
          Import Statements
        </MenuItem>
        <Divider />
        <MenuItem 
          onClick={() => selectedAccount && handleDeleteAccount(selectedAccount)} 
          sx={{ color: "error.main" }}
          disabled={!canRemove}
        >
          <Delete sx={{ mr: 1 }} fontSize="small" />
          Delete Account
        </MenuItem>
      </Menu>

      {/* Bank Rule actions menu */}
      <Menu
        anchorEl={ruleAnchorEl}
        open={Boolean(ruleAnchorEl)}
        onClose={handleRuleMenuClose}
        sx={{ mt: 1 }}
      >
        <MenuItem
          onClick={() => {
            if (selectedRule) handleOpenEditRuleModal(selectedRule)
            handleRuleMenuClose()
          }}
          disabled={!canMutate}
        >
          <Edit sx={{ mr: 1 }} fontSize="small" />
          Edit Rule
        </MenuItem>
        <Divider />
        <MenuItem
          onClick={() => {
            if (selectedRule) handleDeleteRule(selectedRule)
            handleRuleMenuClose()
          }}
          sx={{ color: "error.main" }}
          disabled={!canRemove}
        >
          <Delete sx={{ mr: 1 }} fontSize="small" />
          Delete Rule
        </MenuItem>
      </Menu>

      {/* Bank Transfer actions menu */}
      <Menu
        anchorEl={transferAnchorEl}
        open={Boolean(transferAnchorEl)}
        onClose={handleTransferMenuClose}
        sx={{ mt: 1 }}
      >
        <MenuItem
          onClick={() => {
            if (selectedTransfer) handleOpenEditTransferModal(selectedTransfer)
            handleTransferMenuClose()
          }}
          disabled={!canMutate}
        >
          <Edit sx={{ mr: 1 }} fontSize="small" />
          Edit Transfer
        </MenuItem>
        <Divider />
        <MenuItem
          onClick={() => selectedTransfer && handleDeleteTransfer(selectedTransfer)}
          sx={{ color: "error.main" }}
          disabled={!canRemove}
        >
          <Delete sx={{ mr: 1 }} fontSize="small" />
          Delete Transfer
        </MenuItem>
      </Menu>
    </Box>
  )
}
export default Banking
