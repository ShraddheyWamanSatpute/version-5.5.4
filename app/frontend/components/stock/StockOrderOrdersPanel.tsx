"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  Box,
  Chip,
  IconButton,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from "@mui/material"
import {
  Email as EmailIcon,
  OpenInNew as OpenInNewIcon,
  ShoppingCart as ShoppingCartIcon,
} from "@mui/icons-material"
import { format, parseISO } from "date-fns"
import { useStock } from "../../../backend/context/StockContext"
import type { Purchase } from "../../../backend/interfaces/Stock"
import EmptyStateCard from "../reusable/EmptyStateCard"
import BrandedAppLoader from "../global/BrandedAppLoader"
import { debugWarn } from "../../../utils/debugLog"
import {
  computePurchaseTotals,
  formatPurchaseDateUK,
  formatPurchaseGBP,
  formatPurchaseOrderMethod,
  getPurchaseOrderMethod,
  orderMethodChipColor,
  purchaseLineItemCount,
  purchaseStatusColor,
} from "./stockOrderPurchaseUtils"

export type StockOrderOrdersPanelProps = {
  searchQuery: string
  sortBy: string
  sortDirection: "asc" | "desc"
  statusFilter: string
  supplierFilter: string
  refreshToken?: number
  onEmailOrder?: (purchaseIds: string[]) => void
}

const formatDeliveryUK = (dateStr: string | undefined): string => {
  if (!dateStr) return "—"
  try {
    const date = parseISO(dateStr)
    if (!Number.isNaN(date.getTime())) return format(date, "dd/MM/yyyy")
    const dateObj = new Date(dateStr)
    if (!Number.isNaN(dateObj.getTime())) return format(dateObj, "dd/MM/yyyy")
    return dateStr
  } catch {
    return dateStr
  }
}

const StockOrderOrdersPanel: React.FC<StockOrderOrdersPanelProps> = ({
  searchQuery,
  sortBy,
  sortDirection,
  statusFilter,
  supplierFilter,
  refreshToken = 0,
  onEmailOrder,
}) => {
  const navigate = useNavigate()
  const { state, fetchAllPurchases } = useStock()
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [loading, setLoading] = useState(true)

  const suppliersById = useMemo(() => {
    const m = new Map<string, string>()
    ;(state.suppliers || []).forEach((s: Record<string, unknown>) => {
      if (!s) return
      const id = s.id != null ? String(s.id) : ""
      const name = String(s.name || s.companyName || s.supplierName || s.displayName || id || "").trim()
      if (id && name) m.set(id, name)
      const legacyId = s.legacyId != null ? String(s.legacyId) : ""
      if (legacyId && name && !m.has(legacyId)) m.set(legacyId, name)
    })
    return m
  }, [state.suppliers])

  const resolveSupplierName = useCallback(
    (purchase: Purchase): string => {
      const candidates = [
        purchase.supplierId,
        (purchase as { supplierID?: string }).supplierID,
        purchase.supplierName,
        purchase.supplier,
      ]
        .filter(Boolean)
        .map((v) => String(v))

      for (const id of candidates) {
        const hit = suppliersById.get(id)
        if (hit) return hit
      }
      return String(purchase.supplierName || purchase.supplier || candidates[0] || "").trim() || "—"
    },
    [suppliersById],
  )

  const loadPurchases = useCallback(async () => {
    setLoading(true)
    try {
      const all = await fetchAllPurchases()
      setPurchases(Array.isArray(all) ? all : [])
    } catch (e) {
      debugWarn("StockOrderOrdersPanel: failed to load purchases", e)
      setPurchases([])
    } finally {
      setLoading(false)
    }
  }, [fetchAllPurchases])

  useEffect(() => {
    void loadPurchases()
  }, [loadPurchases, state.dataVersion, refreshToken])

  const enriched = useMemo(() => {
    return purchases.map((p) => {
      const totals = computePurchaseTotals(p)
      const orderMethod = getPurchaseOrderMethod(p)
      return {
        ...p,
        supplierDisplayName: resolveSupplierName(p),
        orderMethod,
        orderMethodLabel: formatPurchaseOrderMethod(orderMethod),
        lineItemCount: purchaseLineItemCount(p),
        ...totals,
      }
    })
  }, [purchases, resolveSupplierName])

  const filtered = useMemo(() => {
    let rows = enriched
    const q = searchQuery.trim().toLowerCase()
    if (q) {
      rows = rows.filter((p) => {
        const method = p.orderMethodLabel.toLowerCase()
        return (
          p.supplierDisplayName.toLowerCase().includes(q) ||
          String(p.status || "").toLowerCase().includes(q) ||
          String(p.invoiceNumber || "").toLowerCase().includes(q) ||
          String(p.id || "").toLowerCase().includes(q) ||
          method.includes(q) ||
          String(p.notes || "").toLowerCase().includes(q)
        )
      })
    }
    if (statusFilter !== "all") {
      rows = rows.filter((p) => String(p.status || "") === statusFilter)
    }
    if (supplierFilter !== "all") {
      rows = rows.filter((p) => p.supplierDisplayName === supplierFilter)
    }

    const key = sortBy
    rows = [...rows].sort((a, b) => {
      let aVal: string | number = ""
      let bVal: string | number = ""
      if (key === "orderMethod") {
        aVal = a.orderMethodLabel
        bVal = b.orderMethodLabel
      } else if (key === "supplierDisplayName") {
        aVal = a.supplierDisplayName
        bVal = b.supplierDisplayName
      } else if (key === "status") {
        aVal = String(a.status || "")
        bVal = String(b.status || "")
      } else if (key === "totalIncVat") {
        aVal = a.totalIncVat
        bVal = b.totalIncVat
      } else if (key === "lineItemCount") {
        aVal = a.lineItemCount
        bVal = b.lineItemCount
      } else if (key === "deliveryDate") {
        aVal = String(a.deliveryDate || a.expectedDeliveryDate || "")
        bVal = String(b.deliveryDate || b.expectedDeliveryDate || "")
      } else {
        aVal = Number(new Date(String(a.createdAt || a.orderDate || 0)).getTime()) || 0
        bVal = Number(new Date(String(b.createdAt || b.orderDate || 0)).getTime()) || 0
      }
      if (typeof aVal === "number" && typeof bVal === "number") {
        return sortDirection === "asc" ? aVal - bVal : bVal - aVal
      }
      return sortDirection === "asc"
        ? String(aVal).localeCompare(String(bVal))
        : String(bVal).localeCompare(String(aVal))
    })
    return rows
  }, [enriched, searchQuery, statusFilter, supplierFilter, sortBy, sortDirection])

  const openPurchase = (purchase: Purchase) => {
    if (!purchase.id) return
    navigate(`/Stock/PurchaseOrders?crudEntity=purchaseOrder&crudMode=view&id=${encodeURIComponent(purchase.id)}`)
  }

  if (loading) {
    return (
      <Paper sx={{ p: 3, borderRadius: 2 }}>
        <BrandedAppLoader variant="inline" />
      </Paper>
    )
  }

  if (filtered.length === 0) {
    return (
      <Box sx={{ py: 4 }}>
        <EmptyStateCard
          icon={ShoppingCartIcon}
          title={searchQuery || statusFilter !== "all" || supplierFilter !== "all" ? "No orders match your filters" : "No orders yet"}
          description={
            searchQuery || statusFilter !== "all" || supplierFilter !== "all"
              ? "Try adjusting search or filters."
              : "Place an order from the Browse tab — your purchase records will appear here."
          }
        />
      </Box>
    )
  }

  return (
    <TableContainer component={Paper} sx={{ borderRadius: 2 }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Created</TableCell>
            <TableCell>Supplier</TableCell>
            <TableCell>Order method</TableCell>
            <TableCell>Status</TableCell>
            <TableCell align="right">Items</TableCell>
            <TableCell align="right">Total (inc VAT)</TableCell>
            <TableCell>Delivery</TableCell>
            <TableCell align="center">Actions</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {filtered.map((purchase) => {
            const canEmail =
              purchase.orderMethod === "email" &&
              String(purchase.status || "") === "Awaiting Submission" &&
              Boolean(onEmailOrder)
            return (
              <TableRow
                key={purchase.id}
                hover
                sx={{ cursor: "pointer" }}
                onClick={() => openPurchase(purchase)}
              >
                <TableCell>
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>
                    {formatPurchaseDateUK(purchase)}
                  </Typography>
                  {purchase.timeUK ? (
                    <Typography variant="caption" color="text.secondary">
                      {purchase.timeUK}
                    </Typography>
                  ) : null}
                </TableCell>
                <TableCell>{purchase.supplierDisplayName}</TableCell>
                <TableCell>
                  <Chip
                    size="small"
                    label={purchase.orderMethodLabel}
                    color={orderMethodChipColor(purchase.orderMethod)}
                    variant="outlined"
                  />
                </TableCell>
                <TableCell>
                  <Chip
                    size="small"
                    label={purchase.status || "—"}
                    color={purchaseStatusColor(String(purchase.status || ""))}
                  />
                </TableCell>
                <TableCell align="right">{purchase.lineItemCount}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 600 }}>
                  {formatPurchaseGBP(purchase.totalIncVat)}
                </TableCell>
                <TableCell>{formatDeliveryUK(purchase.deliveryDate || purchase.expectedDeliveryDate)}</TableCell>
                <TableCell align="center" onClick={(e) => e.stopPropagation()}>
                  <Box sx={{ display: "flex", justifyContent: "center", gap: 0.5 }}>
                    <Tooltip title="View in Purchase orders">
                      <IconButton size="small" onClick={() => openPurchase(purchase)} aria-label="View order">
                        <OpenInNewIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    {canEmail ? (
                      <Tooltip title="Send email order">
                        <IconButton
                          size="small"
                          color="primary"
                          aria-label="Send email"
                          onClick={() => onEmailOrder?.([String(purchase.id)])}
                        >
                          <EmailIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    ) : null}
                  </Box>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </TableContainer>
  )
}

export default StockOrderOrdersPanel
