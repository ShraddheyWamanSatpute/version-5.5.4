"use client"

import type React from "react"
import { useEffect, useState, useMemo, useCallback, useRef } from "react"
import { useLocation, useSearchParams } from "react-router-dom"
// All company state is now handled through StockContext
// SiteContext has been merged into CompanyContext
import { useStock } from "../../../backend/context/StockContext"
import type { StockCount, HeadCell, SortDirection } from "../../../backend/context/StockContext"
// All database operations are now handled through StockContext
import {
  Box,
  Typography,
  Button,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
  IconButton,
} from "@mui/material"
import {
  Edit as EditIcon,
  Delete as DeleteIcon,
  Assessment as AssessmentIcon,
  Send as SendIcon,
  CheckCircle as CheckCircleIcon,
} from "@mui/icons-material"
import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
import { format, parseISO } from "date-fns"
import CRUDModal, { isCrudModalHardDismiss, removeWorkspaceFormDraft } from "../reusable/CRUDModal"
import StockCountForm, { StockCountFormRef } from "./forms/StockCountForm"
import DataHeader from "../reusable/DataHeader"
import { usePermission } from "../../hooks/usePermission"
import EmptyStateCard from "../reusable/EmptyStateCard"
import { debugWarn } from "../../../utils/debugLog"
import { computeStockCountMetrics } from "../../utils/stockCountTotals"

// SortDirection and HeadCell interfaces moved to backend

const headCells: HeadCell[] = [
  { id: "dateUK", label: "Date", numeric: false, sortable: true },
  { id: "status", label: "Status", numeric: false, sortable: true },
  { id: "itemsCount", label: "Items Count", numeric: false, sortable: true },
  { id: "totalValue", label: "Total Value", numeric: false, sortable: true },
  { id: "actions", label: "Actions", numeric: false, sortable: false },
]

type StockCountRow = StockCount & {
  dateUK: string
  itemsCount: number
}

const countStatus = (count: StockCount) => String(count.status || "Awaiting Submission")

const isCountEditable = (count: StockCount) => countStatus(count) === "Awaiting Submission"

// Add helper function to determine chip color based on status
const getStatusColor = (status: string) => {
  if (status === "Approved") return "success"
  if (status === "Awaiting Approval" || status === "Awaiting Submission") return "warning"
  return "default"
}

const StockCountTable: React.FC = () => {
  const location = useLocation()
  const { 
    state,
    fetchAllStockCounts: contextFetchAllStockCounts,
    saveStockCount: contextSaveStockCount,
    deleteStockCount: contextDeleteStockCount,
  } = useStock()
  const { canEdit, canDelete } = usePermission()
  const canMutate = canEdit("stock", "counts")
  const canRemove = canDelete("stock", "counts")
  const { dataVersion, loading: contextLoading } = state
  const [stockCounts, setStockCounts] = useState<StockCount[]>([])
  const [searchQuery, setSearchQuery] = useState("")
  const [orderBy, setOrderBy] = useState<string>("dateUK")
  const [order, setOrder] = useState<SortDirection>("desc")
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [sortBy, setSortBy] = useState<string>("dateUK")
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>("desc")
  const [displayedItems, setDisplayedItems] = useState<StockCountRow[]>([])
  const [itemsPerBatch] = useState(50)
  const loadMoreRef = useRef<HTMLDivElement>(null)

  // Stock count form states
  const [countFormOpen, setCountFormOpen] = useState(false)
  const [countFormMode, setCountFormMode] = useState<'create' | 'edit' | 'view'>('create')
  const [selectedCountForForm, setSelectedCountForForm] = useState<StockCount | null>(null)
  const countFormRef = useRef<StockCountFormRef>(null)
  const [searchParams, setSearchParams] = useSearchParams()

  const formatDateUK = useCallback((dateStr: string | undefined): string => {
    if (!dateStr) return ""
    const s = String(dateStr).trim()
    // Already dd/MM/yyyy
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s
    try {
      const iso = parseISO(s)
      if (!isNaN(iso.getTime())) return format(iso, "dd/MM/yyyy")
    } catch {
      // ignore
    }
    try {
      const d = new Date(s)
      if (!isNaN(d.getTime())) return format(d, "dd/MM/yyyy")
    } catch {
      // ignore
    }
    return s
  }, [])

  const normalizeItems = useCallback((items: any): any[] => {
    if (!items) return []
    if (Array.isArray(items)) return items
    if (typeof items === "object") return Object.values(items)
    return []
  }, [])

  const computeCounts = useCallback(
    (count: StockCount) => {
      const items = normalizeItems((count as any).items)
      const metrics = computeStockCountMetrics(items, state.products, state.measures)
      return { itemsCount: metrics.itemCount, totalValue: metrics.totalValue }
    },
    [normalizeItems, state.products, state.measures],
  )

  const countsWithComputed = useMemo<StockCountRow[]>(() => {
    return (stockCounts || []).map((c) => {
      const dateUKValue = formatDateUK((c as any).dateUK || (c as any).date || (c as any).timestamp)
      const { itemsCount, totalValue } = computeCounts(c)
      return {
        ...(c as any),
        dateUK: dateUKValue,
        itemsCount,
        totalValue,
      }
    })
  }, [stockCounts, computeCounts, formatDateUK])

  // Fetch stock counts using the external service function - use ref to prevent duplicate calls
  const hasLoadedRef = useRef(false)
  useEffect(() => {
    async function fetchData() {
      if (hasLoadedRef.current) return
      hasLoadedRef.current = true
      // All data operations are now handled through StockContext
      try {
        const allStockCounts = await contextFetchAllStockCounts()
        setStockCounts(allStockCounts)
      } catch (error) {
        debugWarn("Error fetching stock counts:", error)
        hasLoadedRef.current = false // Allow retry on error
      }
    }
    fetchData()
    // Reset hasLoadedRef when dataVersion changes (data was refreshed externally)
    if (dataVersion) {
      hasLoadedRef.current = false
    }
  }, [contextFetchAllStockCounts, dataVersion])

  // Filtered and sorted items
  const filteredCounts = useMemo(() => {
    let filtered: StockCountRow[] = countsWithComputed

    // Apply search filter
    if (searchQuery) {
      filtered = filtered.filter((count) =>
        count.status?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        count.dateUK?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (count.reference || "").toLowerCase().includes(searchQuery.toLowerCase())
      )
    }

    // Apply status filter
    if (statusFilter !== "all") {
      filtered = filtered.filter((count) => count.status === statusFilter)
    }

    // Apply sorting using new sort state
    const sortKey = sortBy as keyof StockCountRow
    filtered = [...filtered].sort((a, b) => {
      const aValue = a[sortKey] || ""
      const bValue = b[sortKey] || ""
      
      if (typeof aValue === 'string' && typeof bValue === 'string') {
        return sortDirection === 'asc' 
          ? aValue.localeCompare(bValue)
          : bValue.localeCompare(aValue)
      }
      
      if (typeof aValue === 'number' && typeof bValue === 'number') {
        return sortDirection === 'asc' ? aValue - bValue : bValue - aValue
      }
      
      return 0
    })

    return filtered
  }, [countsWithComputed, searchQuery, statusFilter, sortBy, sortDirection, dataVersion])

  // Load more items for infinite scroll (no loading UI - instant like HR section)
  const loadMoreItems = useCallback(() => {
    if (displayedItems.length >= filteredCounts.length) {
      return
    }

    // Load items without showing loading UI (instant UI like HR section)
    const currentLength = displayedItems.length
    const nextBatch = filteredCounts.slice(currentLength, currentLength + itemsPerBatch)
    setDisplayedItems(prev => [...prev, ...nextBatch])
  }, [displayedItems.length, filteredCounts, itemsPerBatch])

  // Initialize displayed items when filtered counts change
  useEffect(() => {
    setDisplayedItems(filteredCounts.slice(0, itemsPerBatch))
  }, [filteredCounts, itemsPerBatch])

  // Intersection Observer for infinite scroll
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          loadMoreItems()
        }
      },
      { threshold: 0.1 }
    )

    if (loadMoreRef.current) {
      observer.observe(loadMoreRef.current)
    }

    return () => observer.disconnect()
  }, [loadMoreItems])

  // Get unique statuses and presets for filters
  const uniqueStatuses = useMemo(() => {
    return [...new Set(stockCounts.map(count => count.status).filter(Boolean))]
  }, [stockCounts])

  // DataHeader options
  const filterOptions = useMemo(() => [
    {
      label: 'Status',
      options: [
        { id: 'all', name: 'All Statuses' },
        ...uniqueStatuses.map(status => ({ id: status || '', name: status || '' }))
      ],
      selectedValues: statusFilter ? [statusFilter] : [],
      onSelectionChange: (values: string[]) => setStatusFilter(values[0] || '')
    },
  ], [uniqueStatuses, statusFilter])

  const sortOptions = useMemo(() => [
    { value: 'dateUK', label: 'Date' },
    { value: 'status', label: 'Status' },
    { value: 'itemsCount', label: 'Items Count' },
    { value: 'totalValue', label: 'Total Value' }
  ], [])

  const handleRequestSort = (property: string) => {
    const isAsc = orderBy === property && order === 'asc'
    const nextDirection = isAsc ? 'desc' : 'asc'
    setOrder(nextDirection)
    setOrderBy(property)
    setSortBy(property)
    setSortDirection(nextDirection)
  }

  // DataHeader handlers

  const handleSortChange = (field: string, direction: 'asc' | 'desc') => {
    setSortBy(field)
    setSortDirection(direction)
    // Update legacy sort state for compatibility
    setOrderBy(field)
    setOrder(direction)
  }

  const handleExport = (exportFormat: 'csv' | 'pdf') => {
    const dataToExport = filteredCounts
    const dateStr = format(new Date(), "yyyyMMdd_HHmmss")
    
    if (exportFormat === 'csv') {
      const escapeCSV = (val: unknown) => {
        const s = (val ?? "").toString()
        if (s.includes(",") || s.includes("\n") || s.includes('"')) {
          return '"' + s.replace(/"/g, '""') + '"'
        }
        return s
      }
      
      const headers = [
        "Date", "Status", "Items Count", "Total Value", "Reference"
      ]
      
      const rows = dataToExport.map(count => [
        count.dateUK || (count as any).date || "",
        count.status || "",
        (count.itemsCount || 0).toString(),
        (count.totalValue || 0).toFixed(2),
        count.reference || "",
      ])
      
      const csv = [headers.join(","), ...rows.map(r => r.map(escapeCSV).join(","))].join("\n")
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = `stock_counts_${dateStr}.csv`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
    } else if (exportFormat === 'pdf') {
      const doc = new jsPDF({ orientation: "landscape" })
      doc.setFontSize(16)
      doc.text('Stock Counts Export', 14, 15)
      doc.setFontSize(10)
      doc.text(`Generated: ${format(new Date(), 'dd MMM yyyy HH:mm')}`, 14, 22)
      doc.text(`Total Counts: ${dataToExport.length}`, 14, 28)
      
      const headers = [
        ["Date", "Status", "Items Count", "Total Value", "Reference"]
      ]
      
      const rows = dataToExport.map(count => [
        count.dateUK || (count as any).date || "",
        count.status || "",
        (count.itemsCount || 0).toString(),
        `£${(count.totalValue || 0).toFixed(2)}`,
        count.reference || "",
      ])
      
      autoTable(doc, {
        head: headers,
        body: rows,
        startY: 35,
        styles: { fontSize: 8 },
        headStyles: { fillColor: [25, 118, 210], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [245, 245, 245] },
        margin: { top: 35 },
      })
      
      doc.save(`stock_counts_${dateStr}.pdf`)
    }
  }


  const buildCountSavePayload = useCallback(
    (count: StockCount, status: StockCount["status"]) => {
      const items = normalizeItems((count as any).items)
      const metrics = computeStockCountMetrics(items, state.products, state.measures)
      return {
        ...count,
        items: metrics.items,
        itemCount: metrics.itemCount,
        totalValue: metrics.totalValue,
        status,
        updatedAt: new Date().toISOString(),
      }
    },
    [normalizeItems, state.products, state.measures],
  )

  const refreshCounts = useCallback(async () => {
    const updatedStockCounts = await contextFetchAllStockCounts()
    setStockCounts(updatedStockCounts)
  }, [contextFetchAllStockCounts])

  // New CRUD form handlers
  const handleOpenCountForm = (count: StockCount | null = null, mode: 'create' | 'edit' | 'view' = 'create') => {
    if ((mode === "create" || mode === "edit") && !canMutate) return
    if (count && mode === "edit" && !isCountEditable(count)) {
      mode = "view"
    }
    setSelectedCountForForm(count)
    setCountFormMode(mode)
    setCountFormOpen(true)
  }

  const handleCloseCountForm = () => {
    setCountFormOpen(false)
    setSelectedCountForForm(null)
    setCountFormMode('create')
  }

  // URL-driven modal open (used by StockDashboard header + legacy route redirects)
  useEffect(() => {
    const entity = searchParams.get("crudEntity")
    const mode = searchParams.get("crudMode") as 'create' | 'edit' | 'view' | null
    const id = searchParams.get("id")

    if (entity !== "stockCount" || !mode) return

    if (mode === "create") {
      handleOpenCountForm(null, "create")
    } else if ((mode === "edit" || mode === "view") && id) {
      const count = stockCounts.find((c) => c.id === id) || null
      if (!count) return
      handleOpenCountForm(count, mode)
    } else {
      return
    }

    const next = new URLSearchParams(searchParams)
    next.delete("crudEntity")
    next.delete("crudMode")
    next.delete("id")
    setSearchParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, stockCounts, setSearchParams])

  const handleSaveCount = async (countData: any) => {
    if (!canMutate) return
    if (countFormMode === "edit" && selectedCountForForm && !isCountEditable(selectedCountForForm)) {
      alert("Cannot edit a stock count after it has been submitted.")
      return
    }
    try {
      // If triggered by a button click, React passes a MouseEvent.
      // Submit the actual form via ref so we save real count data (not the event object).
      if (countData && typeof countData === "object" && "nativeEvent" in countData && "target" in countData) {
        countFormRef.current?.submit?.()
        return
      }

      if (countFormMode === 'create') {
        // Filter out undefined values before creating
        const createPayload = Object.fromEntries(
          Object.entries(countData).filter(([_, value]) => value !== undefined)
        )
        await contextSaveStockCount(createPayload as unknown as StockCount)
      } else if (countFormMode === 'edit' && selectedCountForForm?.id) {
        // Include id in update payload (required for proper updates)
        const updatePayload = { ...countData, id: selectedCountForForm.id }
        // Filter out undefined values
        Object.keys(updatePayload).forEach(key => {
          if (updatePayload[key] === undefined) {
            delete updatePayload[key]
          }
        })
        await contextSaveStockCount(updatePayload)
      }
      
      if (countFormMode === "edit" && selectedCountForForm?.id) {
        const savedId = selectedCountForForm.id
        setStockCounts((prev) =>
          prev.map((c) => (c.id === savedId ? { ...c, ...(countData as StockCount), id: savedId } : c)),
        )
      }

      await refreshCounts()

      handleCloseCountForm()
    } catch (error) {
      debugWarn('Error saving stock count:', error)
      alert(`Failed to save stock count: ${error instanceof Error ? error.message : 'Unknown error'}`)
      // Don't close modal on error so user can retry
    }
  }

  const handleDeleteCount = async (countId: string, stockCount?: StockCount) => {
    if (!canRemove) return
    // Check if the stock count is approved
    const countToDelete = stockCount || stockCounts.find(c => c.id === countId)
    if (countToDelete?.status === "Approved") {
      alert("Cannot delete approved stock counts")
      return
    }
    
    if (!window.confirm('Are you sure you want to delete this stock count?')) return

    try {
      await contextDeleteStockCount(countId)
      await refreshCounts()
    } catch (error) {
      debugWarn('Error deleting stock count:', error)
      alert("Failed to delete stock count")
    }
  }

  const handleUnapproveCount = async () => {
    if (!canMutate || !selectedCountForForm?.id || selectedCountForForm.status !== "Approved") return
    if (!window.confirm("Unapprove this stock count and return it to draft?")) return

    try {
      const payload = buildCountSavePayload(selectedCountForForm, "Awaiting Submission")
      await contextSaveStockCount({ ...payload, id: selectedCountForForm.id })
      setSelectedCountForForm({ ...payload, id: selectedCountForForm.id })
      setCountFormMode("edit")
      await refreshCounts()
    } catch (error) {
      debugWarn("Error unapproving stock count:", error)
      alert(`Failed to unapprove stock count: ${error instanceof Error ? error.message : "Unknown error"}`)
    }
  }

  const handleSubmitCount = async (count: StockCount) => {
    if (!canMutate) return
    if (!isCountEditable(count)) return
    if (!count.id) return
    if ((count.itemCount ?? 0) <= 0) {
      alert("Add at least one counted item before submitting.")
      return
    }

    try {
      await contextSaveStockCount(buildCountSavePayload(count, "Awaiting Approval"))
      await refreshCounts()
    } catch (error) {
      debugWarn("Error submitting stock count:", error)
      alert("Failed to submit stock count")
    }
  }

  const handleApproveCount = async (count: StockCount) => {
    if (!canMutate) return
    if (countStatus(count) !== "Awaiting Approval") return
    if (!count.id) return

    try {
      await contextSaveStockCount(buildCountSavePayload(count, "Approved"))
      await refreshCounts()
    } catch (error) {
      debugWarn("Error approving stock count:", error)
      alert("Failed to approve stock count")
    }
  }

  // No loading indicators — UI renders and fills as data arrives (like HR section)
  const hasActiveFilters = searchQuery.length > 0 || (statusFilter !== "all")

  return (
    <Box>
      <DataHeader
        showDateControls={false}
        searchTerm={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search stock counts..."
        filters={filterOptions}
        sortOptions={sortOptions}
        sortValue={sortBy}
        sortDirection={sortDirection}
        onSortChange={handleSortChange}
        onExportCSV={() => handleExport('csv')}
        onExportPDF={() => handleExport('pdf')}
        onCreateNew={() => handleOpenCountForm(null, 'create')}
        createButtonLabel="New Stock Count"
        createDisabled={!canMutate}
        createDisabledTooltip="You don't have permission to create or edit stock counts."
      />

      {/* No loading indicators — UI renders and fills as data arrives */}
      
      {/* Table */}
      {displayedItems.length === 0 ? (
        <Box sx={{ py: 4 }}>
          <EmptyStateCard
            icon={AssessmentIcon}
            title={hasActiveFilters ? "No stock counts match your filters" : "No stock counts found"}
            description={
              hasActiveFilters ? "Try adjusting your filters or search query" : "Create your first stock count to get started."
            }
          />
        </Box>
      ) : (
        <>
          <TableContainer component={Paper}>
            <Table>
              <TableHead>
                <TableRow>
                  {headCells.map((headCell) => (
                    <TableCell
                      key={headCell.id}
                      align="center"
                      sx={{ 
                        textAlign: 'center !important',
                        padding: '16px 16px',
                        cursor: headCell.sortable ? 'pointer' : 'default',
                        userSelect: 'none',
                        '&:hover': {
                          backgroundColor: headCell.sortable ? 'rgba(0, 0, 0, 0.04)' : 'transparent'
                        }
                      }}
                      onClick={headCell.sortable ? () => handleRequestSort(headCell.id) : undefined}
                    >
                      <Box sx={{ 
                        display: 'flex', 
                        alignItems: 'center', 
                        justifyContent: 'center',
                        gap: 0.5
                      }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>
                          {headCell.label}
                        </Typography>
                        {headCell.sortable && orderBy === headCell.id && (
                          <Box sx={{ display: 'flex', alignItems: 'center' }}>
                            {order === 'asc' ? '↑' : '↓'}
                          </Box>
                        )}
                      </Box>
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {displayedItems.map((stock) => (
                  <TableRow 
                    key={stock.id} 
                    hover
                    onClick={() => handleOpenCountForm(stock, 'view')}
                    sx={{ 
                      cursor: "pointer",
                      '& > td': {
                        paddingTop: 1,
                        paddingBottom: 1,
                      }
                    }}
                  >
                    <TableCell align="center" sx={{ verticalAlign: 'middle' }}>{stock.dateUK}</TableCell>
                    <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                      <Chip
                        label={stock.status}
                        color={getStatusColor(stock.status)}
                        size="small"
                      />
                    </TableCell>
                    <TableCell align="center" sx={{ verticalAlign: 'middle' }}>{stock.itemsCount}</TableCell>
                    <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                      £{stock.totalValue?.toFixed(2) || "0.00"}
                    </TableCell>
                    <TableCell align="center" sx={{ verticalAlign: 'middle' }} onClick={(e) => e.stopPropagation()}>
                      <Box display="flex" gap={1} justifyContent="center">
                        {isCountEditable(stock) && (
                          <>
                            <IconButton
                              size="small"
                              color="primary"
                              disabled={!canMutate}
                              onClick={() => handleOpenCountForm(stock, "edit")}
                              title={canMutate ? "Edit" : "No permission to edit"}
                            >
                              <EditIcon />
                            </IconButton>
                            <IconButton
                              size="small"
                              color="primary"
                              disabled={!canMutate || (stock.itemsCount ?? 0) <= 0}
                              onClick={() => handleSubmitCount(stock)}
                              title={
                                !canMutate
                                  ? "No permission to submit"
                                  : (stock.itemsCount ?? 0) <= 0
                                    ? "Add counted items before submitting"
                                    : "Submit"
                              }
                            >
                              <SendIcon />
                            </IconButton>
                          </>
                        )}
                        {countStatus(stock) === "Awaiting Approval" && (
                          <IconButton
                            size="small"
                            color="success"
                            disabled={!canMutate}
                            onClick={() => handleApproveCount(stock)}
                            title={canMutate ? "Approve" : "No permission to approve"}
                          >
                            <CheckCircleIcon />
                          </IconButton>
                        )}
                        {countStatus(stock) !== "Approved" && (
                          <IconButton
                            size="small"
                            color="error"
                            disabled={!canRemove}
                            onClick={() => {
                              if (!canRemove) return
                              handleDeleteCount(stock.id || "", stock)
                            }}
                            title={canRemove ? "Delete" : "No permission to delete"}
                          >
                            <DeleteIcon />
                          </IconButton>
                        )}
                      </Box>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          {/* Load More Trigger */}
          {displayedItems.length < filteredCounts.length && (
            <Box ref={loadMoreRef} display="flex" justifyContent="center" py={2}>
              <Typography variant="body2" color="text.secondary">
                Scroll to load more...
              </Typography>
            </Box>
          )}
        </>
      )}

      {/* Stock Count Form Modal */}
            <CRUDModal
        open={countFormOpen}
        onClose={(reason) => {
          setCountFormOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            const __workspaceOnClose = handleCloseCountForm
            if (typeof __workspaceOnClose === "function") {
              __workspaceOnClose()
            }
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "stockCountTableModal1",
          crudMode: countFormMode,
        }}
        title={countFormMode === 'create' ? 'Create Stock Count' : countFormMode === 'edit' ? 'Edit Stock Count' : 'View Stock Count'}
        mode={countFormMode}
        onEdit={
          countFormMode === "view" &&
          canMutate &&
          (!selectedCountForForm || isCountEditable(selectedCountForForm))
            ? () => setCountFormMode("edit")
            : undefined
        }
        hideSaveButton={
          countFormMode === "view" ||
          (countFormMode === "edit" && selectedCountForForm != null && !isCountEditable(selectedCountForForm))
        }
        onSave={countFormMode !== "view" ? async (...args) => {
          const __workspaceOnSave = handleSaveCount
          if (typeof __workspaceOnSave !== "function") return undefined
          const result = await __workspaceOnSave(...args)
          removeWorkspaceFormDraft(location.pathname, {
            crudEntity: "stockCountTableModal1",
            crudMode: countFormMode,
          })
          return result
        } : undefined}
        actions={
          selectedCountForForm?.status === "Approved" && canMutate ? (
            <Button
              key="unapprove"
              variant="outlined"
              color="warning"
              onClick={handleUnapproveCount}
            >
              Unapprove
            </Button>
          ) : countFormMode !== "view" ? (
            <Button
              key="save-preset"
              variant="outlined"
              onClick={() => countFormRef.current?.saveAsPreset()}
            >
              Save preset
            </Button>
          ) : undefined
        }
        formRef={countFormRef}
        maxWidth={false}
      >
        <StockCountForm
          ref={countFormRef}
          stockCount={selectedCountForForm}
          mode={countFormMode}
          onSave={handleSaveCount}
        />
      </CRUDModal>
    </Box>
  )
}

export default StockCountTable
