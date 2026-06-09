"use client"

import React, { useCallback, useDeferredValue, useMemo, useState } from "react"
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Collapse,
  Divider,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material"
import {
  Add as AddIcon,
  Remove as RemoveIcon,
  Edit as EditIcon,
  Close as CloseIcon,
  KeyboardArrowDown as ExpandDownIcon,
  KeyboardArrowUp as ExpandUpIcon,
  Print as PrintIcon,
  Save as SaveIcon,
} from "@mui/icons-material"
import DataHeader from "../reusable/DataHeader"
import LabelPrintPreviewModal from "./LabelPrintPreviewModal"
import type { BarcodeLabelPrintRow } from "./utils/labelPrintHtml"
import { useStock } from "../../../backend/context/StockContext"
import {
  getEffectivePrimaryBarcodeText,
  mergeBarcodeAlias,
  removeBarcodeAlias as removeBarcodeAliasValue,
  safeTrim,
} from "./utils/productBarcoding"

type ProductLite = {
  id: string
  name: string
  sku?: string
  barcode?: string
  barcodeFormat?: string
  barcodeAliases?: string[]
  type?: string
  categoryId?: string
  subcategoryId?: string
  salesDivisionId?: string
  categoryName?: string
  subcategoryName?: string
  salesDivisionName?: string
}

type Draft = {
  barcode: string
  barcodeFormat: string
  barcodeAliases: string[]
}

type SortKey = "name" | "itemType" | "salesDivision" | "category" | "subcategory" | "sku" | "primary"

type Row = {
  rowKey: string
  productId: string
  name: string
  sku: string
  product: ProductLite
  /** Raw product.type for filtering */
  itemType: string
  itemTypeDisplay: string
  salesDivision: string
  category: string
  subcategory: string
  primarySort: string
}

const defaultDraftFromProduct = (p: ProductLite): Draft => ({
  barcode: safeTrim(p.barcode),
  barcodeFormat: safeTrim(p.barcodeFormat) || "auto",
  barcodeAliases: Array.isArray(p.barcodeAliases) ? p.barcodeAliases.map((x) => String(x)) : [],
})

const formatItemTypeLabel = (raw: string) => {
  const t = safeTrim(raw)
  if (!t) return ""
  return t.replace(/-/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase())
}

/** Must match the first option `name` for each filter (DataHeader uses option names as Select values). */
const LABELING_FILTER_ALL_NAMES = {
  itemType: "AllTypes",
  salesDivision: "AllSalesDivisions",
  category: "AllCategories",
  subcategory: "AllSubcategories",
} as const

const LABELING_HEAD_LABEL_SX = { fontWeight: 800 as const, verticalAlign: "middle" as const, lineHeight: 1.2 }
const LABELING_LIST_META_CELL_SX = {
  maxWidth: 160,
  whiteSpace: "nowrap" as const,
  overflow: "hidden",
  textOverflow: "ellipsis",
  verticalAlign: "middle" as const,
  textAlign: "left" as const,
}
const LABELING_NUMBER_NO_SPINNERS_SX = {
  "& input[type=number]": { MozAppearance: "textfield" },
  "& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button": {
    WebkitAppearance: "none",
    margin: 0,
  },
} as const
const LABELING_MONO_SX = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
  letterSpacing: 0.4,
} as const

/** Tighter row-level Format select (table cell). */
const LABELING_FORMAT_FORM_SX = {
  m: 0,
  display: "block",
  "& .MuiOutlinedInput-root": {
    fontSize: "0.75rem",
    minHeight: 30,
  },
  "& .MuiInputLabel-root": {
    fontSize: "0.7rem",
    lineHeight: 1.1,
  },
  "& .MuiSelect-select": {
    py: 0.25,
    pl: 0.75,
    pr: 2.25,
    minHeight: "28px !important",
    display: "flex",
    alignItems: "center",
  },
} as const

const LABELING_FORMAT_MENU_PROPS = {
  PaperProps: {
    sx: {
      "& .MuiMenuItem-root": { fontSize: "0.75rem", minHeight: 30, py: 0.125 },
    },
  },
} as const

const LabelingManagement: React.FC = () => {
  const { state, saveProduct } = useStock()
  const products = (state.products || []) as any[]
  const categories = (state.categories || []) as any[]
  const subcategories = (state.subcategories || []) as any[]
  const salesDivisions = (state.salesDivisions || []) as any[]

  const [search, setSearch] = useState("")
  const deferredSearch = useDeferredValue(search)
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [sortBy, setSortBy] = useState<SortKey>("name")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc")
  const [listFilters, setListFilters] = useState({
    itemType: [] as string[],
    salesDivision: [] as string[],
    category: [] as string[],
    subcategory: [] as string[],
  })
  const [selected, setSelected] = useState<Record<string, boolean>>({})
  const [labelQtyByProductId, setLabelQtyByProductId] = useState<Record<string, number>>({})
  const [draftByProductId, setDraftByProductId] = useState<Record<string, Draft>>({})
  const [aliasDraftByProductId, setAliasDraftByProductId] = useState<Record<string, string>>({})
  const [scanDraftByProductId, setScanDraftByProductId] = useState<Record<string, string>>({})
  const [expandedByProductId, setExpandedByProductId] = useState<Record<string, boolean>>({})
  const [editingByProductId, setEditingByProductId] = useState<Record<string, boolean>>({})
  const [editSnapshotByProductId, setEditSnapshotByProductId] = useState<Record<string, Draft>>({})
  const [snack, setSnack] = useState<{ open: boolean; message: string; severity: "success" | "error" | "info" }>(
    { open: false, message: "", severity: "success" },
  )
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false)
  const [printPreviewLabels, setPrintPreviewLabels] = useState<BarcodeLabelPrintRow[]>([])

  const getDraft = useCallback(
    (p: ProductLite): Draft => draftByProductId[String(p.id)] ?? defaultDraftFromProduct(p),
    [draftByProductId],
  )

  const getCategoryName = useCallback(
    (categoryId: string | undefined) => {
      if (!categoryId) return ""
      const c = categories.find((x) => x?.id === categoryId)
      return String(c?.name || categoryId)
    },
    [categories],
  )

  const getSubcategoryName = useCallback(
    (subcategoryId: string | undefined) => {
      if (!subcategoryId) return ""
      const sc = subcategories.find((x) => x?.id === subcategoryId)
      return String(sc?.name || subcategoryId)
    },
    [subcategories],
  )

  const getSalesDivisionName = useCallback(
    (salesDivisionId: string | undefined) => {
      if (!salesDivisionId) return ""
      const sd = salesDivisions.find((x) => x?.id === salesDivisionId)
      return String(sd?.name || salesDivisionId)
    },
    [salesDivisions],
  )

  const baseRows: Row[] = useMemo(() => {
    return (products || [])
      .filter((p) => Boolean(p?.id))
      .map((p) => {
        const product = p as ProductLite
        const productId = String(p.id)
        const name = String(p?.name || "Item")
        const sku = String(p?.sku || "")
        const rowKey = productId
        const rawType = String(p?.type || "")
        const itemTypeDisplay = formatItemTypeLabel(rawType)
        const category =
          String((p as any)?.categoryName || "") || getCategoryName(product.categoryId) || ""
        const subcategory =
          String((p as any)?.subcategoryName || "") || getSubcategoryName(product.subcategoryId) || ""
        const salesDivision =
          String((p as any)?.salesDivisionName || "") || getSalesDivisionName(product.salesDivisionId) || ""
        const primarySort = getEffectivePrimaryBarcodeText({ sku, barcode: safeTrim(product.barcode) })
        return {
          rowKey,
          productId,
          name,
          sku,
          product,
          itemType: rawType,
          itemTypeDisplay: itemTypeDisplay || rawType,
          salesDivision,
          category,
          subcategory,
          primarySort,
        }
      })
  }, [products, getCategoryName, getSubcategoryName, getSalesDivisionName])

  const uniqueItemTypes = useMemo(() => [...new Set(baseRows.map((r) => r.itemTypeDisplay).filter(Boolean))], [baseRows])
  const uniqueSalesDivisions = useMemo(() => [...new Set(baseRows.map((r) => r.salesDivision).filter(Boolean))], [baseRows])
  const uniqueCategories = useMemo(() => [...new Set(baseRows.map((r) => r.category).filter(Boolean))], [baseRows])
  const uniqueSubcategories = useMemo(() => [...new Set(baseRows.map((r) => r.subcategory).filter(Boolean))], [baseRows])

  const handleListFilterChange = useCallback((key: keyof typeof listFilters, values: string[]) => {
    const sentinel = LABELING_FILTER_ALL_NAMES[key]
    setListFilters((prev) => {
      if (values.includes(sentinel)) return { ...prev, [key]: [] }
      return { ...prev, [key]: values.filter((v) => v !== sentinel) }
    })
  }, [])

  const filterOptions = useMemo(
    () => [
      {
        label: "ItemType",
        options: [{ id: "all", name: LABELING_FILTER_ALL_NAMES.itemType }, ...uniqueItemTypes.map((t) => ({ id: t, name: t }))],
        selectedValues: listFilters.itemType,
        onSelectionChange: (values: string[]) => handleListFilterChange("itemType", values),
      },
      {
        label: "SalesDivision",
        options: [{ id: "all", name: LABELING_FILTER_ALL_NAMES.salesDivision }, ...uniqueSalesDivisions.map((n) => ({ id: n, name: n }))],
        selectedValues: listFilters.salesDivision,
        onSelectionChange: (values: string[]) => handleListFilterChange("salesDivision", values),
      },
      {
        label: "Category",
        options: [{ id: "all", name: LABELING_FILTER_ALL_NAMES.category }, ...uniqueCategories.map((n) => ({ id: n, name: n }))],
        selectedValues: listFilters.category,
        onSelectionChange: (values: string[]) => handleListFilterChange("category", values),
      },
      {
        label: "SubCategory",
        options: [{ id: "all", name: LABELING_FILTER_ALL_NAMES.subcategory }, ...uniqueSubcategories.map((n) => ({ id: n, name: n }))],
        selectedValues: listFilters.subcategory,
        onSelectionChange: (values: string[]) => handleListFilterChange("subcategory", values),
      },
    ],
    [uniqueItemTypes, uniqueSalesDivisions, uniqueCategories, uniqueSubcategories, listFilters, handleListFilterChange],
  )

  const sortOptions = useMemo(
    () =>
      [
        { value: "name", label: "Item" },
        { value: "itemType", label: "Item Type" },
        { value: "salesDivision", label: "Sales Division" },
        { value: "category", label: "Category" },
        { value: "subcategory", label: "Sub Category" },
        { value: "sku", label: "SKU" },
        { value: "primary", label: "Primary Barcode" },
      ] as { value: SortKey; label: string }[],
    [],
  )

  const rows: Row[] = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase()
    let list = baseRows.filter((r) => {
      if (listFilters.itemType.length && !listFilters.itemType.includes(r.itemTypeDisplay)) return false
      if (listFilters.salesDivision.length && !listFilters.salesDivision.includes(r.salesDivision)) return false
      if (listFilters.category.length && !listFilters.category.includes(r.category)) return false
      if (listFilters.subcategory.length && !listFilters.subcategory.includes(r.subcategory)) return false
      return true
    })

    if (q) {
      list = list.filter((r) => {
        const p = r.product
        const aliases = Array.isArray(p?.barcodeAliases) ? p.barcodeAliases.map((x: any) => String(x).toLowerCase()) : []
        const hay =
          `${r.name} ${r.productId} ${r.sku} ${String(p?.barcode || "")} ${aliases.join(" ")} ${r.itemType} ${r.itemTypeDisplay} ${r.salesDivision} ${r.category} ${r.subcategory} ${r.primarySort}`
            .toLowerCase()
        return hay.includes(q)
      })
    }

    const dir = sortDirection === "asc" ? 1 : -1
    const sorted = [...list].sort((a, b) => {
      const cmpStr = (x: string, y: string) => dir * String(x || "").localeCompare(String(y || ""), undefined, { sensitivity: "base" })
      switch (sortBy) {
        case "itemType":
          return cmpStr(a.itemTypeDisplay, b.itemTypeDisplay)
        case "salesDivision":
          return cmpStr(a.salesDivision, b.salesDivision)
        case "category":
          return cmpStr(a.category, b.category)
        case "subcategory":
          return cmpStr(a.subcategory, b.subcategory)
        case "sku":
          return cmpStr(a.sku, b.sku)
        case "primary":
          return cmpStr(a.primarySort, b.primarySort)
        case "name":
        default:
          return cmpStr(a.name, b.name)
      }
    })

    return sorted
  }, [baseRows, deferredSearch, listFilters, sortBy, sortDirection])

  const handleSortChange = useCallback((value: string, direction: "asc" | "desc") => {
    const allowed: SortKey[] = ["name", "itemType", "salesDivision", "category", "subcategory", "sku", "primary"]
    setSortBy((allowed.includes(value as SortKey) ? value : "name") as SortKey)
    setSortDirection(direction)
  }, [])

  const someSelected = rows.some((r) => selected[r.rowKey])
  const selectedCount = rows.reduce((sum, r) => sum + (selected[r.rowKey] ? 1 : 0), 0)

  const getLabelQty = (productId: string): number => {
    const n = Number(labelQtyByProductId[productId])
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 1
  }

  const updateDraft = (productId: string, patch: Partial<Draft>) => {
    setDraftByProductId((prev) => {
      const product = products.find((p) => String(p?.id || "") === productId) as ProductLite | undefined
      const base = product ? defaultDraftFromProduct(product) : ({ barcode: "", barcodeFormat: "auto", barcodeAliases: [] } satisfies Draft)
      const current = prev[productId] ?? base
      return { ...prev, [productId]: { ...current, ...patch } }
    })
  }

  const addAlias = (productId: string, raw: string) => {
    const next = safeTrim(raw)
    if (!next) return
    setDraftByProductId((prev) => {
      const product = products.find((p) => String(p?.id || "") === productId) as ProductLite | undefined
      const base = product ? defaultDraftFromProduct(product) : ({ barcode: "", barcodeFormat: "auto", barcodeAliases: [] } satisfies Draft)
      const current = prev[productId] ?? base
      return { ...prev, [productId]: { ...current, barcodeAliases: mergeBarcodeAlias(current.barcodeAliases, next) } }
    })
  }

  const removeAlias = (productId: string, alias: string) => {
    setDraftByProductId((prev) => {
      const product = products.find((p) => String(p?.id || "") === productId) as ProductLite | undefined
      const base = product ? defaultDraftFromProduct(product) : ({ barcode: "", barcodeFormat: "auto", barcodeAliases: [] } satisfies Draft)
      const current = prev[productId] ?? base
      return { ...prev, [productId]: { ...current, barcodeAliases: removeBarcodeAliasValue(current.barcodeAliases, alias) } }
    })
  }

  const beginEdit = (productId: string) => {
    const product = products.find((p) => String(p?.id || "") === productId) as ProductLite | undefined
    if (!product) return
    const draft = getDraft(product)
    setEditSnapshotByProductId((prev) => ({ ...prev, [productId]: { ...draft, barcodeAliases: [...draft.barcodeAliases] } }))
    setEditingByProductId((prev) => ({ ...prev, [productId]: true }))
  }

  const cancelEdit = (productId: string) => {
    const snap = editSnapshotByProductId[productId]
    if (snap) {
      setDraftByProductId((prev) => ({ ...prev, [productId]: { ...snap, barcodeAliases: [...snap.barcodeAliases] } }))
    }
    setEditSnapshotByProductId((prev) => {
      const next = { ...prev }
      delete next[productId]
      return next
    })
    setEditingByProductId((prev) => ({ ...prev, [productId]: false }))
  }

  const saveRow = async (productId: string) => {
    const product = products.find((p) => String(p?.id || "") === productId)
    if (!product) return
    const row = rows.find((x) => x.productId === productId)
    const sku = safeTrim(row?.sku)
    const draft = getDraft(product as ProductLite)
    let barcode = safeTrim(draft.barcode)
    if (sku && barcode === sku) barcode = ""

    try {
      await saveProduct(
        {
          ...product,
          barcode,
          barcodeFormat: safeTrim(draft.barcodeFormat) || "auto",
          barcodeAliases: draft.barcodeAliases,
        } as any,
        true,
      )
      setDraftByProductId((prev) => {
        const next = { ...prev }
        delete next[productId]
        return next
      })
      setEditingByProductId((prev) => ({ ...prev, [productId]: false }))
      setEditSnapshotByProductId((prev) => {
        const next = { ...prev }
        delete next[productId]
        return next
      })
      setSnack({ open: true, message: "Saved.", severity: "success" })
    } catch (e: any) {
      setSnack({ open: true, message: e?.message || "Save failed", severity: "error" })
    }
  }

  const printLabels = () => {
    const selectedRows = rows.filter((r) => selected[r.rowKey])
    if (selectedRows.length === 0) return

    const labels: BarcodeLabelPrintRow[] = []
    for (const r of selectedRows) {
      const qty = Math.max(1, getLabelQty(r.productId))
      const draft = getDraft(r.product)
      const effective = getEffectivePrimaryBarcodeText({ sku: r.sku, barcode: draft.barcode })
      const format = safeTrim(draft.barcodeFormat) || "auto"
      for (let i = 0; i < qty; i++) {
        labels.push({ name: r.name, barcode: effective, format })
      }
    }
    setPrintPreviewLabels(labels)
    setPrintPreviewOpen(true)
  }

  const colSpan = 11

  return (
    <Box sx={{ width: "100%" }}>
      <Snackbar
        open={snack.open}
        autoHideDuration={4000}
        onClose={() => setSnack((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert severity={snack.severity} sx={{ width: "100%" }}>
          {snack.message}
        </Alert>
      </Snackbar>

      <DataHeader
        showDateControls={false}
        searchTerm={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search items, SKU, barcodes, aliases, type, category..."
        filters={filterOptions}
        filtersExpanded={filtersExpanded}
        onFiltersToggle={() => setFiltersExpanded((v) => !v)}
        sortOptions={sortOptions}
        sortValue={sortBy}
        sortDirection={sortDirection}
        onSortChange={handleSortChange}
        additionalButtons={[
          {
            label: selectedCount > 0 ? `Print labels (${selectedCount})` : "Print labels",
            icon: <PrintIcon />,
            onClick: printLabels,
            variant: "contained",
            disabled: !someSelected,
            tooltip: !someSelected ? "Select rows to preview and print labels." : undefined,
          },
        ]}
      />

      <LabelPrintPreviewModal
        open={printPreviewOpen}
        onClose={() => {
          setPrintPreviewOpen(false)
          setPrintPreviewLabels([])
        }}
        variant="barcode"
        labels={printPreviewLabels}
      />

      <Paper sx={{ mt: 2 }}>
        <TableContainer>
          <Table size="small" stickyHeader sx={{ tableLayout: "fixed", width: "100%" }}>
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox" sx={{ ...LABELING_HEAD_LABEL_SX, width: 48 }} aria-hidden />
                <TableCell align="left" sx={{ ...LABELING_HEAD_LABEL_SX, minWidth: 140 }}>
                  Item
                </TableCell>
                <TableCell align="left" sx={{ ...LABELING_HEAD_LABEL_SX, minWidth: 108 }}>
                  Item Type
                </TableCell>
                <TableCell align="left" sx={{ ...LABELING_HEAD_LABEL_SX, minWidth: 112 }}>
                  Sales Division
                </TableCell>
                <TableCell align="left" sx={{ ...LABELING_HEAD_LABEL_SX, minWidth: 112 }}>
                  Category
                </TableCell>
                <TableCell align="left" sx={{ ...LABELING_HEAD_LABEL_SX, minWidth: 112 }}>
                  Sub Category
                </TableCell>
                <TableCell align="left" sx={{ ...LABELING_HEAD_LABEL_SX, minWidth: 132 }}>
                  Primary
                </TableCell>
                <TableCell align="left" sx={{ ...LABELING_HEAD_LABEL_SX, minWidth: 120 }}>
                  Prints
                </TableCell>
                <TableCell align="left" sx={{ ...LABELING_HEAD_LABEL_SX, width: 118 }}>
                  Format
                </TableCell>
                <TableCell align="center" sx={{ ...LABELING_HEAD_LABEL_SX, width: 148 }}>
                  Labels
                </TableCell>
                <TableCell align="right" sx={{ ...LABELING_HEAD_LABEL_SX, width: 128 }}>
                  Actions
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={colSpan} align="center" sx={{ py: 3 }}>
                    <Typography variant="body2" color="text.secondary" textAlign="center">
                      No rows match your search or filters.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r) => {
                  const draft = getDraft(r.product)
                  const qty = getLabelQty(r.productId)
                  const effective = getEffectivePrimaryBarcodeText({ sku: r.sku, barcode: draft.barcode })
                  const primaryFieldValue = safeTrim(draft.barcode) || r.sku
                  const aliasDraft = aliasDraftByProductId[r.productId] ?? ""
                  const scanDraft = scanDraftByProductId[r.productId] ?? ""
                  const expanded = Boolean(expandedByProductId[r.productId])
                  const editing = Boolean(editingByProductId[r.productId])

                  return (
                    <React.Fragment key={r.rowKey}>
                      <TableRow hover selected={Boolean(selected[r.rowKey])} sx={{ "& > td": { verticalAlign: "middle" } }}>
                        <TableCell padding="checkbox" align="center">
                          <Checkbox
                            checked={Boolean(selected[r.rowKey])}
                            onChange={(e) => setSelected((prev) => ({ ...prev, [r.rowKey]: e.target.checked }))}
                          />
                        </TableCell>
                        <TableCell align="left">
                          <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1.2, textAlign: "left" }}>
                            {r.name}
                          </Typography>
                        </TableCell>
                        <TableCell align="left" sx={LABELING_LIST_META_CELL_SX} title={r.itemTypeDisplay || r.itemType}>
                          <Typography variant="body2" color={r.itemTypeDisplay ? "text.primary" : "text.secondary"} sx={{ textAlign: "left" }}>
                            {r.itemTypeDisplay || "—"}
                          </Typography>
                        </TableCell>
                        <TableCell align="left" sx={LABELING_LIST_META_CELL_SX} title={r.salesDivision}>
                          <Typography variant="body2" color={r.salesDivision ? "text.primary" : "text.secondary"} sx={{ textAlign: "left" }}>
                            {r.salesDivision || "—"}
                          </Typography>
                        </TableCell>
                        <TableCell align="left" sx={LABELING_LIST_META_CELL_SX} title={r.category}>
                          <Typography variant="body2" color={r.category ? "text.primary" : "text.secondary"} sx={{ textAlign: "left" }}>
                            {r.category || "—"}
                          </Typography>
                        </TableCell>
                        <TableCell align="left" sx={LABELING_LIST_META_CELL_SX} title={r.subcategory}>
                          <Typography variant="body2" color={r.subcategory ? "text.primary" : "text.secondary"} sx={{ textAlign: "left" }}>
                            {r.subcategory || "—"}
                          </Typography>
                        </TableCell>
                        <TableCell align="left" sx={{ maxWidth: 260, verticalAlign: "middle", textAlign: "left" }}>
                          {editing ? (
                            <TextField
                              size="small"
                              fullWidth
                              value={primaryFieldValue}
                              onChange={(e) => updateDraft(r.productId, { barcode: e.target.value })}
                              placeholder="Primary barcode"
                              InputProps={{
                                sx: { ...LABELING_MONO_SX, "& input": { textAlign: "left" } },
                              }}
                            />
                          ) : (
                            <Typography variant="body2" sx={{ ...LABELING_MONO_SX, wordBreak: "break-all", textAlign: "left" }}>
                              {effective || "—"}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="left" sx={{ maxWidth: 220, verticalAlign: "middle", textAlign: "left" }}>
                          <Typography variant="body2" sx={{ ...LABELING_MONO_SX, wordBreak: "break-all", textAlign: "left" }}>
                            {effective || "—"}
                          </Typography>
                        </TableCell>
                        <TableCell align="left" sx={{ width: 118, maxWidth: 118, verticalAlign: "middle", py: 0.5 }}>
                          <FormControl size="small" fullWidth disabled={!editing} margin="none" sx={LABELING_FORMAT_FORM_SX}>
                            <InputLabel id={`labeling-format-${r.productId}`}>Format</InputLabel>
                            <Select
                              labelId={`labeling-format-${r.productId}`}
                              label="Format"
                              value={draft.barcodeFormat || "auto"}
                              onChange={(e) => updateDraft(r.productId, { barcodeFormat: String(e.target.value) })}
                              MenuProps={LABELING_FORMAT_MENU_PROPS}
                            >
                              <MenuItem value="auto">Auto</MenuItem>
                              <MenuItem value="EAN-13">EAN-13</MenuItem>
                              <MenuItem value="EAN-8">EAN-8</MenuItem>
                              <MenuItem value="UPC-A">UPC-A</MenuItem>
                              <MenuItem value="CODE-128">CODE-128</MenuItem>
                              <MenuItem value="CODE-39">CODE-39</MenuItem>
                              <MenuItem value="QR">QR</MenuItem>
                            </Select>
                          </FormControl>
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 0.5, width: "100%" }}>
                            <IconButton
                              size="small"
                              aria-label="Decrease label quantity"
                              onClick={() =>
                                setLabelQtyByProductId((p) => ({ ...p, [r.productId]: Math.max(1, getLabelQty(r.productId) - 1) }))
                              }
                            >
                              <RemoveIcon fontSize="small" />
                            </IconButton>
                            <TextField
                              size="small"
                              type="number"
                              value={qty}
                              onChange={(e) =>
                                setLabelQtyByProductId((p) => ({ ...p, [r.productId]: Math.max(1, Number(e.target.value) || 1) }))
                              }
                              inputProps={{ min: 1, step: 1, style: { textAlign: "center" } }}
                              sx={{ width: 56, ...LABELING_NUMBER_NO_SPINNERS_SX }}
                            />
                            <IconButton
                              size="small"
                              aria-label="Increase label quantity"
                              onClick={() =>
                                setLabelQtyByProductId((p) => ({ ...p, [r.productId]: getLabelQty(r.productId) + 1 }))
                              }
                            >
                              <AddIcon fontSize="small" />
                            </IconButton>
                          </Box>
                        </TableCell>
                        <TableCell align="right" sx={{ verticalAlign: "middle" }}>
                          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 0.5, flexWrap: "wrap", width: "100%" }}>
                            {editing ? (
                              <>
                                <Tooltip title="Save">
                                  <IconButton size="small" color="primary" onClick={() => saveRow(r.productId)} aria-label="Save">
                                    <SaveIcon fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                                <Tooltip title="Cancel">
                                  <IconButton size="small" onClick={() => cancelEdit(r.productId)} aria-label="Cancel">
                                    <CloseIcon fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              </>
                            ) : (
                              <Tooltip title="Edit">
                                <IconButton size="small" onClick={() => beginEdit(r.productId)} aria-label="Edit">
                                  <EditIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            )}
                            <Tooltip title={expanded ? "Collapse row" : "Expand row"}>
                              <IconButton
                                aria-label={expanded ? "Collapse row" : "Expand row"}
                                size="small"
                                onClick={() => setExpandedByProductId((p) => ({ ...p, [r.productId]: !expanded }))}
                              >
                                {expanded ? <ExpandUpIcon fontSize="small" /> : <ExpandDownIcon fontSize="small" />}
                              </IconButton>
                            </Tooltip>
                          </Box>
                        </TableCell>
                      </TableRow>

                      <TableRow>
                        <TableCell sx={{ py: 0, borderBottom: expanded ? undefined : 0 }} colSpan={colSpan}>
                          <Collapse in={expanded} timeout="auto" unmountOnExit>
                            <Box sx={{ py: 2, px: { xs: 0, sm: 1 } }}>
                              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                                Aliases &amp; scanning
                              </Typography>

                              <TextField
                                size="small"
                                fullWidth
                                label="Scan to add alias"
                                value={scanDraft}
                                onChange={(e) => setScanDraftByProductId((p) => ({ ...p, [r.productId]: e.target.value }))}
                                onKeyDown={(e) => {
                                  if (!editing) return
                                  if (e.key === "Enter") {
                                    e.preventDefault()
                                    addAlias(r.productId, scanDraft)
                                    setScanDraftByProductId((p) => ({ ...p, [r.productId]: "" }))
                                  }
                                }}
                                disabled={!editing}
                                helperText="Most USB scanners type the code then press Enter."
                              />

                              <Divider sx={{ my: 2 }} />

                              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                                Barcode aliases
                              </Typography>

                              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 1 }}>
                                {draft.barcodeAliases.length ? (
                                  draft.barcodeAliases.map((a) => (
                                    <Chip
                                      key={a}
                                      label={a}
                                      onDelete={editing ? () => removeAlias(r.productId, a) : undefined}
                                      variant="outlined"
                                      sx={{
                                        "& .MuiChip-label": {
                                          fontFamily:
                                            'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
                                          letterSpacing: 0.3,
                                        },
                                      }}
                                    />
                                  ))
                                ) : (
                                  <Typography variant="body2" color="text.secondary">
                                    No aliases yet.
                                  </Typography>
                                )}
                              </Box>

                              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                                <TextField
                                  size="small"
                                  label="Add alias"
                                  value={aliasDraft}
                                  onChange={(e) => setAliasDraftByProductId((p) => ({ ...p, [r.productId]: e.target.value }))}
                                  onKeyDown={(e) => {
                                    if (!editing) return
                                    if (e.key === "Enter") {
                                      e.preventDefault()
                                      addAlias(r.productId, aliasDraft)
                                      setAliasDraftByProductId((p) => ({ ...p, [r.productId]: "" }))
                                    }
                                  }}
                                  sx={{ flex: "1 1 280px", minWidth: 240 }}
                                  disabled={!editing}
                                  InputProps={{
                                    sx: {
                                      fontFamily:
                                        'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
                                      letterSpacing: 0.3,
                                    },
                                  }}
                                />
                                <Button
                                  variant="contained"
                                  disabled={!editing}
                                  onClick={() => {
                                    addAlias(r.productId, aliasDraft)
                                    setAliasDraftByProductId((p) => ({ ...p, [r.productId]: "" }))
                                  }}
                                  sx={{ whiteSpace: "nowrap", alignSelf: "flex-start" }}
                                >
                                  Add
                                </Button>
                              </Box>
                            </Box>
                          </Collapse>
                        </TableCell>
                      </TableRow>
                    </React.Fragment>
                  )
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
    </Box>
  )
}

export default LabelingManagement
