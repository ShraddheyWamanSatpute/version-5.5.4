"use client"

import React, { useCallback, useState, useEffect, useMemo, useRef } from "react"
import { useLocation, useSearchParams } from "react-router-dom"
import {
  Box,
  Typography,
  Grid,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TablePagination,
  Paper,
  Chip,
  Alert,
  IconButton,
  Menu,
  MenuItem,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Divider,
} from "@mui/material"
import {
  MoreVert,
  AccountBalance,
  Visibility,
  Edit,
  Delete,
  Close,
  Calculate as CalculateIcon,
  TrendingDown,
  Savings,
  TrendingUp,
} from "@mui/icons-material"

import { useFinance } from "../../../backend/context/FinanceContext"
import { useSettings } from "../../../backend/context/SettingsContext"
import DataHeader from "../../components/reusable/DataHeader"
import AltStatsSection, { type AltStatItem } from "../../components/reusable/AltStatsSection"
import CRUDModal, { isCrudModalHardDismiss, removeWorkspaceFormDraft } from "../../components/reusable/CRUDModal"
import AccountCRUDForm, { type AccountCRUDFormHandle } from "../../components/finance/forms/AccountCRUDForm"
import ManualJournalForm, { type ManualJournalFormHandle } from "../../components/finance/forms/ManualJournalForm"
import { alpha } from "@mui/material/styles"
import { themeConfig } from "../../../theme/AppTheme"
import type { Account, Journal } from "../../../backend/interfaces/Finance"
import { usePermission } from "../../hooks/usePermission"
import EmptyStateCard from "../../components/reusable/EmptyStateCard"
import { financeClickableRowSx, financeTableHeaderCellSx, formatCurrency, formatPascalCase, formatUkDate } from "./financeUi"


const Accounting: React.FC = () => {
  const { 
    state: financeState, 
    refreshAll,
    refreshAccounts, 
    refreshTransactions,
    refreshJournals,
    createAccount,
    updateAccount,
    deleteAccount,
    createJournal,
    updateJournal,
    deleteJournal,
    approveJournal,
    postJournal,
    reverseJournal,
  } = useFinance()
  
  const { state: settingsState } = useSettings()
  const { canEdit, canDelete } = usePermission()
  const canMutate = canEdit("finance", "accounting")
  const canRemove = canDelete("finance", "accounting")
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const accountFormRef = useRef<AccountCRUDFormHandle | null>(null)
  const journalFormRef = useRef<ManualJournalFormHandle | null>(null)
  
  const loadData = useCallback(async () => {
    // Prefer a batched refresh to minimize rerenders.
    await refreshAll()
  }, [refreshAll])

  // Filter states
  const [searchTerm, setSearchTerm] = useState("")
  const [accountTypeFilter, setAccountTypeFilter] = useState("All")
  const [activeTab, setActiveTab] = useState(0)
  const [page, setPage] = useState(0)
  const [rowsPerPage, setRowsPerPage] = useState(25)

  // CRUD Modal states
  const [isCRUDModalOpen, setIsCRUDModalOpen] = useState(false)
  const [crudMode, setCrudMode] = useState<"create" | "edit" | "view">("create")
  const [editingAccount, setEditingAccount] = useState<Account | null>(null)
  
  // Journal Modal states
  const [isJournalModalOpen, setIsJournalModalOpen] = useState(false)
  const [journalMode, setJournalMode] = useState<"create" | "edit" | "view">("create")
  const [editingJournal, setEditingJournal] = useState<Journal | null>(null)

  // View Dialog state
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false)
  const [viewingAccount, setViewingAccount] = useState<Account | null>(null)

  // Menu state
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null)
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null)

  // Journal menu state
  const [journalAnchorEl, setJournalAnchorEl] = useState<null | HTMLElement>(null)
  const [selectedJournal, setSelectedJournal] = useState<Journal | null>(null)

  useEffect(() => {
    // Attempt to reload if no data and not loading
    if (financeState.accounts.length === 0 && !financeState.loading) {
      loadData().catch(() => {})
    }
  }, [financeState.accounts.length, financeState.loading, loadData])

  useEffect(() => {
    const entity = String(searchParams.get("crudEntity") || "")
    const mode = String(searchParams.get("crudMode") || "")
    if (mode !== "create") return

    if (entity === "account") {
      handleOpenCreateModal()
    } else if (entity === "journal") {
      handleOpenCreateJournalModal()
    } else {
      return
    }

    const next = new URLSearchParams(searchParams)
    next.delete("crudEntity")
    next.delete("crudMode")
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  const handleMenuClick = (event: React.MouseEvent<HTMLElement>, account: Account) => {
    setAnchorEl(event.currentTarget)
    setSelectedAccount(account)
  }

  const handleMenuClose = () => {
    setAnchorEl(null)
    setSelectedAccount(null)
  }

  // CRUD Handlers
  const handleOpenCreateModal = () => {
    if (!canMutate) return
    setCrudMode("create")
    setEditingAccount(null)
    setIsCRUDModalOpen(true)
  }

  const handleOpenEditModal = (account: Account) => {
    if (!canMutate) return
    setCrudMode("edit")
    setEditingAccount(account)
    setIsCRUDModalOpen(true)
    handleMenuClose()
  }

  const handleOpenViewDialog = (account: Account) => {
    setCrudMode("view")
    setEditingAccount(account)
    setIsCRUDModalOpen(true)
    handleMenuClose()
  }

  // Form submit handler
  const handleSaveAccount = async (data: any) => {
    const accountSnapshot = editingAccount
    const modeSnapshot = crudMode
    try {
      // Filter out undefined values
      const cleanData = Object.fromEntries(
        Object.entries(data).filter(([_, v]) => v !== undefined)
      )
      
      if (crudMode === "create") {
        await createAccount(cleanData)
      } else if (crudMode === "edit" && editingAccount) {
        // Include id in update
        await updateAccount(editingAccount.id, { ...cleanData, id: editingAccount.id })
      }
      await refreshAccounts()
      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "account",
        crudMode: modeSnapshot,
        id: accountSnapshot?.id,
        itemLabel: accountSnapshot?.name || accountSnapshot?.code || undefined,
      })
      setIsCRUDModalOpen(false)
      setEditingAccount(null)
    } catch (error) {
      // Error saving account - handled by context
      throw error
    }
  }

  const handleDeleteAccountAction = async (account: Account) => {
    if (!canRemove) return
    if (!window.confirm(`Are you sure you want to delete account ${account.name}? This action cannot be undone.`)) {
      return
    }

    try {
      await deleteAccount(account.id)
      await refreshAccounts()
      handleMenuClose()
    } catch (error) {
      // Error deleting account - handled by context
      alert("Failed to delete account. It may have associated transactions.")
    }
  }

  // Journal Handlers
  const handleOpenCreateJournalModal = () => {
    if (!canMutate) return
    setJournalMode("create")
    setEditingJournal(null)
    setIsJournalModalOpen(true)
  }

  const handleOpenEditJournalModal = (journal: Journal) => {
    if (!canMutate) return
    setJournalMode("edit")
    setEditingJournal(journal)
    setIsJournalModalOpen(true)
    handleJournalMenuClose()
  }

  const handleOpenViewJournalModal = (journal: Journal) => {
    setJournalMode("view")
    setEditingJournal(journal)
    setIsJournalModalOpen(true)
    handleJournalMenuClose()
  }

  const handleJournalMenuClick = (event: React.MouseEvent<HTMLElement>, journal: Journal) => {
    event.stopPropagation()
    setJournalAnchorEl(event.currentTarget)
    setSelectedJournal(journal)
  }

  const handleJournalMenuClose = () => {
    setJournalAnchorEl(null)
    setSelectedJournal(null)
  }

  const handleDeleteJournalAction = async (journal: Journal) => {
    if (!canRemove) return
    if (!window.confirm(`Delete journal ${journal.journal_number}? This action cannot be undone.`)) {
      return
    }
    try {
      await deleteJournal(journal.id)
      await refreshJournals()
      handleJournalMenuClose()
    } catch (error) {
      alert("Failed to delete journal.")
    }
  }

  const handleSaveJournal = async (data: any) => {
    const journalSnapshot = editingJournal
    const journalModeSnapshot = journalMode
    try {
      if (journalMode === "create") {
        await createJournal(data)
      } else if (journalMode === "edit" && editingJournal) {
        await updateJournal(editingJournal.id, data)
      }
      await refreshJournals()
      await refreshAccounts() // Refresh to update balances
      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "journal",
        crudMode: journalModeSnapshot,
        id: journalSnapshot?.id,
        itemLabel: journalSnapshot?.journal_number || journalSnapshot?.description || undefined,
      })
      setIsJournalModalOpen(false)
      setEditingJournal(null)
    } catch (error: any) {
      // Error saving journal - handled by context
      alert(error.message || "Failed to save journal")
      throw error
    }
  }

  const handleApproveJournal = async (journal: Journal) => {
    try {
      const userId = settingsState.auth?.uid || "system"
      await approveJournal(journal.id, userId)
      await refreshJournals()
    } catch (error) {
      // Error approving journal - handled by context
      alert("Failed to approve journal")
    }
  }

  const handlePostJournal = async (journal: Journal) => {
    if (!window.confirm(`Post journal ${journal.journal_number}? This will create transactions and update account balances.`)) {
      return
    }
    try {
      const userId = settingsState.auth?.uid || "system"
      await postJournal(journal.id, userId)
      await refreshJournals()
      await refreshAccounts()
      alert("Journal posted successfully")
    } catch (error) {
      // Error posting journal - handled by context
      alert("Failed to post journal")
    }
  }

  const handleReverseJournal = async (journal: Journal) => {
    if (!window.confirm(`Reverse journal ${journal.journal_number}? This will create a reversing journal entry.`)) {
      return
    }
    try {
      const userId = settingsState.auth?.uid || "system"
      const reversalDate = new Date().toISOString().split('T')[0]
      await reverseJournal(journal.id, userId, reversalDate)
      await refreshJournals()
      await refreshAccounts()
      alert("Journal reversed successfully")
    } catch (error) {
      // Error reversing journal - handled by context
      alert("Failed to reverse journal")
    }
  }

  // Date filtering helper (currently unused but kept for future date-based filtering)
  // const isDateInRange = (date: string) => {
  //   const accountDate = new Date(date)
  //   
  //   switch (dateType) {
  //     case "day":
  //       return accountDate.toDateString() === currentDate.toDateString()
  //     case "week":
  //       const weekStart = new Date(currentDate)
  //       weekStart.setDate(currentDate.getDate() - currentDate.getDay())
  //       const weekEnd = new Date(weekStart)
  //       weekEnd.setDate(weekStart.getDate() + 6)
  //       return accountDate >= weekStart && accountDate <= weekEnd
  //     case "month":
  //       return accountDate.getMonth() === currentDate.getMonth() && 
  //              accountDate.getFullYear() === currentDate.getFullYear()
  //     case "custom":
  //       return true
  //     default:
  //       return true
  //   }
  // }

  // Calculate summary metrics
  const accounts = financeState.accounts || []
  const transactions = financeState.transactions || []
  
  const filteredAccounts = accounts.filter((acc) => {
    const matchesSearch = acc.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         acc.code?.toLowerCase().includes(searchTerm.toLowerCase())
    const matchesType = accountTypeFilter === "All" || acc.type === accountTypeFilter.toLowerCase()
    return matchesSearch && matchesType
  })
  
  const totalAssets = accounts.filter((acc) => acc.type === "asset").reduce((sum, acc) => sum + (acc.balance || 0), 0)
  const totalLiabilities = Math.abs(
    accounts.filter((acc) => acc.type === "liability").reduce((sum, acc) => sum + (acc.balance || 0), 0)
  )
  const totalEquity = accounts.filter((acc) => acc.type === "equity").reduce((sum, acc) => sum + (acc.balance || 0), 0)
  const totalRevenue = accounts.filter((acc) => acc.type === "revenue").reduce((sum, acc) => sum + (acc.balance || 0), 0)

  const hasActiveFilters = searchTerm !== "" || accountTypeFilter !== "All"

  const paginatedAccounts = useMemo(
    () => filteredAccounts.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [filteredAccounts, page, rowsPerPage],
  )

  const journals = financeState.journals || []

  const filteredJournals = useMemo(() => {
    const term = searchTerm.toLowerCase()
    if (!term) return journals
    return journals.filter(
      (j) =>
        j.journal_number?.toLowerCase().includes(term) ||
        j.description?.toLowerCase().includes(term) ||
        formatPascalCase(j.status)?.toLowerCase().includes(term),
    )
  }, [journals, searchTerm])

  const paginatedJournals = useMemo(
    () => filteredJournals.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [filteredJournals, page, rowsPerPage],
  )

  const journalStats = useMemo(() => {
    const posted = journals.filter((j) => j.status === "posted")
    const pending = journals.filter((j) => j.status === "draft" || j.status === "pending")
    const totalPosted = posted.reduce((sum, j) => sum + (j.total_debit || 0), 0)
    return {
      total: journals.length,
      posted: posted.length,
      pending: pending.length,
      totalPosted,
    }
  }, [journals])

  useEffect(() => {
    setPage(0)
  }, [searchTerm, accountTypeFilter, activeTab])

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
            { value: totalAssets, label: "Total Assets", color: "success", prefix: "£", icon: <TrendingUp /> },
            { value: totalLiabilities, label: "Total Liabilities", color: "error", prefix: "£", icon: <TrendingDown /> },
            { value: totalEquity, label: "Total Equity", color: "info", prefix: "£", icon: <Savings /> },
            { value: totalRevenue, label: "Total Revenue", color: "success", prefix: "£", icon: <AccountBalance /> },
          ] as AltStatItem[]}
        />
      )}

      {activeTab === 1 && (
        <AltStatsSection
          sx={{ mb: { xs: 2, sm: 3 } }}
          stats={[
            { value: journalStats.total, label: "Total Journals", color: "info", icon: <CalculateIcon /> },
            { value: journalStats.posted, label: "Posted", color: "success", icon: <TrendingUp /> },
            { value: journalStats.pending, label: "Pending", color: "warning", icon: <Savings /> },
            { value: journalStats.totalPosted, label: "Posted Value", color: "success", prefix: "£", icon: <AccountBalance /> },
          ] as AltStatItem[]}
        />
      )}

      <DataHeader
        onRefresh={loadData}
        showDateControls={false}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search accounts..."
        filters={[
          {
            label: "Account Type",
            options: [
              { id: "all", name: "All" },
              { id: "asset", name: "Asset" },
              { id: "liability", name: "Liability" },
              { id: "equity", name: "Equity" },
              { id: "revenue", name: "Revenue" },
              { id: "expense", name: "Expense" }
            ],
            selectedValues: accountTypeFilter !== "All" ? [accountTypeFilter.toLowerCase()] : ["all"],
            onSelectionChange: (values) => setAccountTypeFilter(values[0] ? values[0].charAt(0).toUpperCase() + values[0].slice(1) : "All")
          }
        ]}
        filtersExpanded={false}
        onFiltersToggle={() => {}}
        sortOptions={[
          { label: "Name", value: "name" },
          { label: "Code", value: "code" },
          { label: "Balance", value: "balance" },
          { label: "Type", value: "type" }
        ]}
        sortValue="name"
        sortDirection="asc"
        onSortChange={() => {}}
        onExportCSV={() => {}}
        onCreateNew={activeTab === 1 ? handleOpenCreateJournalModal : handleOpenCreateModal}
        createButtonLabel={activeTab === 1 ? "New Journal" : "Add Account"}
        createDisabled={!canMutate}
        createDisabledTooltip="You don't have permission to create or edit accounting data."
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
              Chart of Accounts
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
              Manual Journals
            </Button>
          </Box>
        }
      />

      {activeTab === 0 && (
        <Box sx={{ pt: 3 }}>
          <Paper
            sx={{
              width: "100%",
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
              boxShadow: 3,
              borderRadius: 2,
            }}
          >
            <TableContainer sx={{ maxHeight: { xs: 420, md: 640 } }}>
              <Table stickyHeader>
                <TableHead>
                  <TableRow>
                    {["Code", "Account Name", "Type", "Category", "Balance", "Actions"].map((label) => (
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
                      <TableRow key={account.id} hover onClick={() => handleOpenViewDialog(account)} sx={financeClickableRowSx}>
                        <TableCell align="center" sx={{ verticalAlign: "middle", fontWeight: 500 }}>{account.code}</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>{account.name}</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                          <Chip
                            label={formatPascalCase(account.type)}
                            size="small"
                            color={
                              account.type === "asset" ? "success" :
                              account.type === "liability" ? "error" :
                              account.type === "equity" ? "primary" :
                              account.type === "revenue" ? "info" :
                              "warning"
                            }
                            variant="filled"
                          />
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>{formatPascalCase(account.category)}</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle", fontWeight: 500, color: account.balance < 0 ? "error.main" : "inherit" }}>
                          {formatCurrency(Math.abs(account.balance || 0), account.currency || "GBP")}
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
                  ) : (
                    <TableRow>
                      <TableCell colSpan={6} align="center" sx={{ py: 3 }}>
                        <Typography color="text.secondary">
                          {searchTerm ? "No accounts matching your search" : "No accounts found"}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
            {filteredAccounts.length > 0 && (
              <Box sx={{ flexShrink: 0, borderTop: 1, borderColor: "divider" }}>
                <TablePagination
                  rowsPerPageOptions={[10, 25, 50, 100]}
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
              </Box>
            )}
          </Paper>
        </Box>
      )}

      {activeTab === 1 && (
        <Box sx={{ pt: 3 }}>
          <Paper
            sx={{
              width: "100%",
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
              boxShadow: 3,
              borderRadius: 2,
            }}
          >
            <TableContainer sx={{ maxHeight: { xs: 420, md: 640 } }}>
              <Table stickyHeader>
                <TableHead>
                  <TableRow>
                    {["Journal Number", "Date", "Description", "Source", "Status", "Debit", "Credit", "Actions"].map((label) => (
                      <TableCell key={label} align="center" sx={financeTableHeaderCellSx}>
                        <Typography variant="subtitle2" sx={{ fontWeight: "bold" }}>
                          {label}
                        </Typography>
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {paginatedJournals.length > 0 ? (
                    paginatedJournals.map((journal) => (
                      <TableRow
                        key={journal.id}
                        hover
                        onClick={() => handleOpenViewJournalModal(journal)}
                        sx={financeClickableRowSx}
                      >
                        <TableCell align="center" sx={{ verticalAlign: "middle", fontWeight: 500 }}>
                          {journal.journal_number}
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>{formatUkDate(journal.date)}</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>{journal.description}</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                          <Chip label={formatPascalCase(journal.source)} size="small" variant="outlined" />
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                          <Chip
                            label={formatPascalCase(journal.status)}
                            size="small"
                            color={
                              journal.status === "posted" ? "success" :
                              journal.status === "approved" ? "info" :
                              journal.status === "reversed" ? "warning" :
                              "default"
                            }
                          />
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle", fontWeight: 500 }}>
                          {formatCurrency(journal.total_debit || 0, journal.currency || "GBP")}
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle", fontWeight: 500 }}>
                          {formatCurrency(journal.total_credit || 0, journal.currency || "GBP")}
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                          <IconButton
                            onClick={(e) => {
                              e.stopPropagation()
                              handleJournalMenuClick(e, journal)
                            }}
                            color="primary"
                          >
                            <MoreVert />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={8} align="center" sx={{ py: 3 }}>
                        <Typography color="text.secondary">
                          {searchTerm ? "No journals matching your search" : "No journal entries found"}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
            {filteredJournals.length > 0 && (
              <Box sx={{ flexShrink: 0, borderTop: 1, borderColor: "divider" }}>
                <TablePagination
                  rowsPerPageOptions={[10, 25, 50, 100]}
                  component="div"
                  count={filteredJournals.length}
                  rowsPerPage={rowsPerPage}
                  page={page}
                  onPageChange={(_e, newPage) => setPage(newPage)}
                  onRowsPerPageChange={(e) => {
                    setRowsPerPage(parseInt(e.target.value, 10))
                    setPage(0)
                  }}
                />
              </Box>
            )}
          </Paper>
        </Box>
      )}

      {/* Account CRUD Modal */}
      <CRUDModal
        open={isCRUDModalOpen}
        onClose={(reason) => {
          setIsCRUDModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            setEditingAccount(null)
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "account",
          crudMode,
          id: editingAccount?.id,
          itemLabel: editingAccount?.name || editingAccount?.code || undefined,
        }}
        title={crudMode === "create" ? "Create New Account" : crudMode === "edit" ? "Edit Account" : "View Account"}
        icon={<AccountBalance />}
        mode={crudMode}
        onEdit={crudMode === "view" && canMutate ? () => setCrudMode("edit") : undefined}
        onSave={crudMode !== "view" ? () => accountFormRef.current?.submit() : undefined}
        formRef={accountFormRef}
        hideSaveButton={crudMode === "view"}
        saveButtonText={crudMode === "create" ? "Create Account" : "Save Changes"}
        maxWidth="md"
      >
        <AccountCRUDForm
          ref={accountFormRef}
          account={editingAccount}
          mode={crudMode}
          onSave={handleSaveAccount}
        />
      </CRUDModal>

      {/* Journal CRUD Modal */}
      <CRUDModal
        open={isJournalModalOpen}
        onClose={(reason) => {
          setIsJournalModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            setEditingJournal(null)
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "journal",
          crudMode: journalMode,
          id: editingJournal?.id,
          itemLabel: editingJournal?.journal_number || editingJournal?.description || undefined,
        }}
        title={journalMode === "create" ? "Create Manual Journal" : journalMode === "edit" ? "Edit Journal" : "View Journal"}
        icon={<CalculateIcon />}
        mode={journalMode}
        onEdit={
          journalMode === "view" && canMutate && editingJournal?.status !== "posted" && editingJournal?.status !== "reversed"
            ? () => setJournalMode("edit")
            : undefined
        }
        onSave={journalMode !== "view" ? () => journalFormRef.current?.submit() : undefined}
        formRef={journalFormRef}
        hideSaveButton={journalMode === "view"}
        saveButtonText={journalMode === "create" ? "Create Journal" : "Save Changes"}
        maxWidth="lg"
      >
        <ManualJournalForm
          ref={journalFormRef}
          journal={editingJournal}
          mode={journalMode}
          onSave={handleSaveJournal}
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
                  Account Code
                </Typography>
                <Typography variant="body1" fontWeight="medium" gutterBottom>
                  {viewingAccount.code}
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
                  Type
                </Typography>
                <Chip
                  label={formatPascalCase(viewingAccount.type)}
                  color={
                    viewingAccount.type === "asset" ? "success" :
                    viewingAccount.type === "liability" ? "error" :
                    viewingAccount.type === "equity" ? "primary" :
                    viewingAccount.type === "revenue" ? "info" :
                    "warning"
                  }
                  size="small"
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <Typography variant="subtitle2" color="text.secondary">
                  Category
                </Typography>
                <Typography variant="body1" fontWeight="medium" gutterBottom>
                  {viewingAccount.category}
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
                  label={viewingAccount.isArchived ? "Archived" : "Active"}
                  color={viewingAccount.isArchived ? "default" : "success"}
                  size="small"
                />
              </Grid>
              {viewingAccount.description && (
                <Grid item xs={12}>
                  <Typography variant="subtitle2" color="text.secondary">
                    Description
                  </Typography>
                  <Typography variant="body1" gutterBottom>
                    {viewingAccount.description}
                  </Typography>
                </Grid>
              )}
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
            disabled={!canMutate}
          >
            Edit Account
          </Button>
        </DialogActions>
      </Dialog>

      {/* Account Actions Menu */}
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
        <Divider />
        <MenuItem 
          onClick={() => selectedAccount && handleDeleteAccountAction(selectedAccount)} 
          sx={{ color: "error.main" }}
          disabled={!canRemove}
        >
          <Delete sx={{ mr: 1 }} fontSize="small" />
          Delete Account
        </MenuItem>
      </Menu>

      {/* Journal Actions Menu */}
      <Menu
        anchorEl={journalAnchorEl}
        open={Boolean(journalAnchorEl)}
        onClose={handleJournalMenuClose}
        sx={{ mt: 1 }}
      >
        <MenuItem onClick={() => selectedJournal && handleOpenViewJournalModal(selectedJournal)}>
          <Visibility sx={{ mr: 1 }} fontSize="small" />
          View Details
        </MenuItem>
        <MenuItem
          onClick={() => selectedJournal && handleOpenEditJournalModal(selectedJournal)}
          disabled={!canMutate || selectedJournal?.status === "posted" || selectedJournal?.status === "reversed"}
        >
          <Edit sx={{ mr: 1 }} fontSize="small" />
          Edit Journal
        </MenuItem>
        {selectedJournal?.status === "draft" && (
          <MenuItem
            onClick={() => {
              if (selectedJournal) handleApproveJournal(selectedJournal)
              handleJournalMenuClose()
            }}
            disabled={!canMutate}
          >
            <TrendingUp sx={{ mr: 1 }} fontSize="small" />
            Approve
          </MenuItem>
        )}
        {(selectedJournal?.status === "draft" || selectedJournal?.status === "approved") && (
          <MenuItem
            onClick={() => {
              if (selectedJournal) handlePostJournal(selectedJournal)
              handleJournalMenuClose()
            }}
            disabled={!canMutate}
          >
            <CalculateIcon sx={{ mr: 1 }} fontSize="small" />
            Post
          </MenuItem>
        )}
        {selectedJournal?.status === "posted" && (
          <MenuItem
            onClick={() => {
              if (selectedJournal) handleReverseJournal(selectedJournal)
              handleJournalMenuClose()
            }}
            disabled={!canMutate}
          >
            <TrendingDown sx={{ mr: 1 }} fontSize="small" />
            Reverse
          </MenuItem>
        )}
        <Divider />
        <MenuItem
          onClick={() => selectedJournal && handleDeleteJournalAction(selectedJournal)}
          sx={{ color: "error.main" }}
          disabled={!canRemove || selectedJournal?.status === "posted"}
        >
          <Delete sx={{ mr: 1 }} fontSize="small" />
          Delete Journal
        </MenuItem>
      </Menu>
    </Box>
  )
}

export default Accounting
