"use client"

import React, {
  forwardRef,
  Suspense,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react"
import Autocomplete, { createFilterOptions, type AutocompleteRenderGroupParams } from "@mui/material/Autocomplete"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import { DatePicker } from "@mui/x-date-pickers/DatePicker"
import { format, parse } from "date-fns"
import {
  Alert,
  Box,
  Button,
  Collapse,
  Divider,
  FormControl,
  Grid,
  IconButton,
  InputLabel,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  MenuItem,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material"
import {
  Add as AddIcon,
  ChevronRight as ChevronRightIcon,
  Delete as DeleteIcon,
  ExpandMore as ExpandMoreIcon,
} from "@mui/icons-material"
import { useStock } from "../../../../backend/context/StockContext"
import { useCompany } from "../../../../backend/context/CompanyContext"
import type { StockTransfer, StockTransferItem } from "../../../../backend/interfaces/Stock"
import CRUDModal from "../../reusable/CRUDModal"
import type { TabbedProductFormRef } from "./TabbedProductForm"

const TabbedProductForm = React.lazy(() => import("./TabbedProductForm"))

export interface StockTransferFormRef {
  submit: () => void
  hasItems: () => boolean
}

interface StockTransferFormProps {
  stockTransfer?: StockTransfer | null
  mode: "create" | "edit" | "view"
  onSave: (data: StockTransfer) => void
}

type SiteOption = { id: string; name: string; subsites: Array<{ id: string; name: string }> }

const toDateInput = (raw?: string) => {
  if (!raw) return new Date().toISOString().slice(0, 10)
  const value = String(raw).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const ukMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value)
  if (ukMatch) return `${ukMatch[3]}-${ukMatch[2]}-${ukMatch[1]}`
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? new Date().toISOString().slice(0, 10) : date.toISOString().slice(0, 10)
}

const createEmptyItem = (): StockTransferItem => ({
  productId: "",
  productName: "",
  measureId: "",
  unitName: "",
  quantity: 1,
})

type LocationValue = { siteId: string; subsiteId?: string }

const locationLabelFrom = (sites: SiteOption[], value?: LocationValue | null): string => {
  const siteId = String(value?.siteId || "").trim()
  const subsiteId = String(value?.subsiteId || "").trim()
  if (!siteId) return ""
  const site = sites.find((s) => String(s.id) === siteId)
  const siteName = String(site?.name || siteId)
  if (!subsiteId) return siteName
  const subsite = site?.subsites?.find((ss) => String(ss.id) === subsiteId)
  const subsiteName = String(subsite?.name || subsiteId)
  return `${siteName} / ${subsiteName}`
}

type DestinationOption = {
  siteId: string
  subsiteId: string
  label: string
  siteName: string
  searchBlob: string
}

const filterDestinationOptions = createFilterOptions<DestinationOption>({
  stringify: (option) => option.searchBlob,
})

function buildDestinationOptions(siteList: SiteOption[]): DestinationOption[] {
  const out: DestinationOption[] = []
  for (const site of siteList) {
    const subs = site.subsites || []
    const siteSearch = `${site.name} ${site.id}`.toLowerCase()
    out.push({
      siteId: site.id,
      subsiteId: "",
      label: subs.length ? `${site.name} (whole site)` : site.name,
      siteName: site.name,
      searchBlob: `${siteSearch} whole site`,
    })
    for (const ss of subs) {
      out.push({
        siteId: site.id,
        subsiteId: ss.id,
        label: ss.name,
        siteName: site.name,
        searchBlob: `${site.name} ${ss.name} ${site.id} ${ss.id}`.toLowerCase(),
      })
    }
  }
  return out
}

type LocationDestinationAutocompleteProps = {
  sites: SiteOption[]
  value: LocationValue | null
  disabled?: boolean
  error?: boolean
  helperText?: string
  onChange: (value: LocationValue) => void
}

const LocationDestinationAutocomplete: React.FC<LocationDestinationAutocompleteProps> = ({
  sites,
  value,
  disabled,
  error,
  helperText,
  onChange,
}) => {
  const [expandedBySite, setExpandedBySite] = useState<Record<string, boolean>>({})

  const options = useMemo(() => buildDestinationOptions(sites), [sites])

  const selected = useMemo(() => {
    const sid = String(value?.siteId || "").trim()
    if (!sid) return null
    const sub = String(value?.subsiteId ?? "")
    return options.find((o) => o.siteId === sid && String(o.subsiteId || "") === sub) || null
  }, [options, value])

  const renderGroup = (params: AutocompleteRenderGroupParams) => {
    const siteId = String(params.group)
    const site = sites.find((s) => s.id === siteId)
    const title = site?.name || siteId
    const hasSubsites = (site?.subsites?.length ?? 0) > 0

    if (!hasSubsites) {
      return (
        <li key={params.key}>
          <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
            {params.children}
          </Box>
        </li>
      )
    }

    const expanded = expandedBySite[siteId] === true

    return (
      <li key={params.key}>
        <Box
          sx={{
            position: "sticky",
            top: 0,
            zIndex: 1,
            bgcolor: "background.paper",
            borderBottom: 1,
            borderColor: "divider",
          }}
        >
          <ListItemButton
            dense
            onMouseDown={(e) => {
              e.preventDefault()
              e.stopPropagation()
            }}
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              setExpandedBySite((prev) => ({
                ...prev,
                [siteId]: !(prev[siteId] === true),
              }))
            }}
            sx={{ py: 0.25 }}
          >
            <ListItemIcon sx={{ minWidth: 32 }}>
              <IconButton size="small" edge="start" tabIndex={-1} aria-expanded={expanded}>
                {expanded ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
              </IconButton>
            </ListItemIcon>
            <ListItemText primary={title} primaryTypographyProps={{ variant: "body2", fontWeight: 600 }} />
          </ListItemButton>
        </Box>
        <Collapse in={expanded} timeout="auto">
          <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
            {params.children}
          </Box>
        </Collapse>
      </li>
    )
  }

  return (
    <Autocomplete<DestinationOption, false, false, false>
      options={options}
      value={selected}
      groupBy={(option) => option.siteId}
      getOptionLabel={(option) => option.label}
      filterOptions={filterDestinationOptions}
      isOptionEqualToValue={(a, b) =>
        a.siteId === b.siteId && String(a.subsiteId || "") === String(b.subsiteId || "")
      }
      onChange={(_, option) => {
        if (!option) {
          onChange({ siteId: "", subsiteId: "" })
          return
        }
        onChange({ siteId: option.siteId, subsiteId: option.subsiteId })
      }}
      disabled={disabled}
      renderGroup={renderGroup}
      renderInput={(params) => (
        <TextField
          {...params}
          name="stockTransferToLocation"
          label="Site To"
          placeholder="Search sites..."
          error={error}
          helperText={helperText}
          InputLabelProps={{ ...params.InputLabelProps, shrink: true }}
        />
      )}
      componentsProps={{
        paper: {
          sx: { maxHeight: 440, width: "min(520px, 92vw)" },
        },
      }}
    />
  )
}

const StockTransferForm = forwardRef<StockTransferFormRef, StockTransferFormProps>(
  ({ stockTransfer, mode, onSave }, ref) => {
    const { state: stockState, createProduct } = useStock()
    const { state: companyState } = useCompany()
    const { products, measures } = stockState
    const isReadOnly = mode === "view"

    const currentSiteId = String(companyState.selectedSiteID || "")
    const currentSubsiteId = String(companyState.selectedSubsiteID || "")

    const sites = useMemo<SiteOption[]>(() => {
      return (companyState.sites || [])
        .map((site: any) => {
          const siteId = String(site?.siteID || site?.id || "")
          if (!siteId) return null

          const subsites = site?.subsites && typeof site.subsites === "object"
            ? Object.entries(site.subsites).map(([key, value]) => {
                const subsite: any = value || {}
                return {
                  id: String(subsite?.subsiteID || subsite?.id || key),
                  name: String(subsite?.name || subsite?.subsiteName || key),
                }
              })
            : []

          return {
            id: siteId,
            name: String(site?.name || site?.siteName || siteId),
            subsites: subsites.filter((subsite) => subsite.id),
          }
        })
        .filter(Boolean) as SiteOption[]
    }, [companyState.sites])

    const [transferData, setTransferData] = useState<StockTransfer>({
      date: toDateInput(),
      dateUK: toDateInput(),
      status: "Awaiting Submission",
      reference: "",
      description: "",
      notes: "",
      transferType: "sent",
      fromSiteId: currentSiteId || undefined,
      fromSubsiteId: currentSubsiteId || undefined,
      toSiteId: "",
      toSubsiteId: "",
      items: [],
    })

    const [validationErrors, setValidationErrors] = useState<{
      reference?: string
      toSiteId?: string
      items?: string
    }>({})

    useEffect(() => {
      if (stockTransfer && mode !== "create") {
        setTransferData({
          ...stockTransfer,
          date: toDateInput(stockTransfer.date || stockTransfer.dateUK),
          dateUK: toDateInput(stockTransfer.dateUK || stockTransfer.date),
          fromSiteId: currentSiteId || undefined,
          fromSubsiteId: currentSubsiteId || undefined,
          items: Array.isArray(stockTransfer.items) ? stockTransfer.items : [],
        })
        return
      }

      setTransferData((prev) => ({
        ...prev,
        fromSiteId: currentSiteId || undefined,
        fromSubsiteId: currentSubsiteId || undefined,
      }))
    }, [stockTransfer, mode, currentSiteId, currentSubsiteId])

    const getMeasureName = useCallback(
      (measureId: string) => {
        return String(measures.find((measure: any) => String(measure.id) === String(measureId))?.name || "")
      },
      [measures],
    )

    const getAvailableMeasuresForProduct = useCallback(
      (productId: string) => {
        const product: any = products.find((entry: any) => String(entry.id) === String(productId))
        const units = Array.isArray(product?.purchase?.units) ? product.purchase.units : []
        const ids = Array.from(
          new Set(units.map((unit: any) => String(unit?.measure || "")).filter(Boolean)),
        )

        if (!ids.length) return measures || []
        return (measures || []).filter((measure: any) => ids.includes(String(measure.id)))
      },
      [products, measures],
    )

    const [productQuickCreateOpen, setProductQuickCreateOpen] = useState(false)
    const [productQuickCreateSeed, setProductQuickCreateSeed] = useState<any>(null)
    const [pendingProductApplyIndex, setPendingProductApplyIndex] = useState<number | null>(null)
    const productQuickCreateFormRef = useRef<TabbedProductFormRef>(null)

    const openProductQuickCreate = useCallback((name: string, applyIndex: number) => {
      setPendingProductApplyIndex(applyIndex)
      setProductQuickCreateSeed({ name })
      setProductQuickCreateOpen(true)
    }, [])

    const closeProductQuickCreate = useCallback(() => {
      setProductQuickCreateOpen(false)
      setProductQuickCreateSeed(null)
      setPendingProductApplyIndex(null)
    }, [])

    const addTransferItem = () => {
      setTransferData((prev) => ({
        ...prev,
        items: [...(prev.items || []), createEmptyItem()],
      }))
    }

    const updateTransferItem = useCallback((index: number, changes: Partial<StockTransferItem>) => {
      setTransferData((prev) => {
        const items = [...(prev.items || [])]
        items[index] = { ...items[index], ...changes }
        return { ...prev, items }
      })
    }, [])

    const removeTransferItem = (index: number) => {
      setTransferData((prev) => ({
        ...prev,
        items: (prev.items || []).filter((_, itemIndex) => itemIndex !== index),
      }))
    }

    const handleProductChange = useCallback(
      (index: number, product: any) => {
        if (!product) {
          updateTransferItem(index, createEmptyItem())
          return
        }

        const availableMeasures = getAvailableMeasuresForProduct(String(product.id))
        const defaultMeasureId =
          String(product?.purchase?.defaultMeasure || product?.purchase?.measure || product?.measureId || "") ||
          String(availableMeasures?.[0]?.id || "")

        updateTransferItem(index, {
          productId: String(product.id),
          productName: String(product.name || ""),
          measureId: defaultMeasureId,
          unitName: defaultMeasureId ? getMeasureName(defaultMeasureId) : "",
        })
      },
      [updateTransferItem, getAvailableMeasuresForProduct, getMeasureName],
    )

    const handleQuickCreateProductSave = useCallback(
      async (payloadOrEvent: any) => {
        const isEvent =
          payloadOrEvent && typeof payloadOrEvent === "object" && "nativeEvent" in payloadOrEvent && "target" in payloadOrEvent
        if (isEvent) {
          productQuickCreateFormRef.current?.submit?.()
          return
        }

        if (!createProduct) throw new Error("createProduct is not available")

        const createPayload = Object.fromEntries(Object.entries(payloadOrEvent || {}).filter(([_, v]) => v !== undefined))
        const createdIdRaw = await createProduct(createPayload)
        const createdId = String((createdIdRaw as any)?.id || createdIdRaw || "")
        const applyIndex = pendingProductApplyIndex
        closeProductQuickCreate()

        if (typeof applyIndex !== "number" || !createdId) return

        const merged = { ...(payloadOrEvent || {}), id: createdId }
        handleProductChange(applyIndex, merged)
      },
      [createProduct, pendingProductApplyIndex, closeProductQuickCreate, handleProductChange],
    )

    const handleMeasureChange = (index: number, measureId: string) => {
      updateTransferItem(index, {
        measureId,
        unitName: getMeasureName(measureId),
      })
    }

    const validate = () => {
      const errors: typeof validationErrors = {}

      if (!String(transferData.reference || "").trim()) {
        errors.reference = "Reference is required"
      }

      if (!String(transferData.toSiteId || "").trim()) {
        errors.toSiteId = "Site To is required"
      }

      const fromSid = String(currentSiteId || "").trim()
      const fromSub = String(currentSubsiteId || "").trim()
      const toSid = String(transferData.toSiteId || "").trim()
      const toSub = String(transferData.toSubsiteId || "").trim()
      if (fromSid && toSid && fromSid === toSid && fromSub === toSub) {
        errors.toSiteId = "Site To must differ from Site From"
      }

      const validItems = (transferData.items || []).filter((item) => {
        return String(item.productId || "").trim() && String(item.measureId || "").trim() && Number(item.quantity || 0) > 0
      })

      if (!validItems.length) {
        errors.items = "At least one item with a product, measure, and quantity is required"
      } else if (validItems.length !== (transferData.items || []).length) {
        errors.items = "Every line must include a product, measure, and quantity greater than 0"
      }

      setValidationErrors(errors)
      return { isValid: Object.keys(errors).length === 0, validItems }
    }

    const handleSubmit = (event?: React.FormEvent) => {
      if (event) event.preventDefault()

      const { isValid, validItems } = validate()
      if (!isValid) return

      onSave({
        ...transferData,
        date: transferData.dateUK || transferData.date || toDateInput(),
        dateUK: transferData.dateUK || transferData.date || toDateInput(),
        transferType: transferData.transferType || "sent",
        fromSiteId: currentSiteId || undefined,
        fromSubsiteId: currentSubsiteId || undefined,
        items: validItems,
      })
    }

    useImperativeHandle(ref, () => ({
      submit: () => handleSubmit(),
      hasItems: () => (transferData.items || []).length > 0,
    }))

    const handleInputChange = (field: keyof StockTransfer, value: any) => {
      setTransferData((prev) => ({
        ...prev,
        [field]: value,
      }))
    }

    return (
      <Box
        sx={{
          width: "100%",
          maxWidth: 1100,
        }}
      >
        <form onSubmit={handleSubmit}>
          <Box sx={{ py: 1 }}>
            <Grid container spacing={2}>
              <Grid item xs={12}>
                <Box
                  sx={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 2,
                    alignItems: "flex-start",
                  }}
                >
                  <Box sx={{ flex: "1 1 160px", minWidth: { xs: "100%", sm: 140 } }}>
                  <TextField
                    fullWidth
                    id="stock-transfer-from-location"
                    name="stockTransferFromLocation"
                    label="Site From"
                    value={locationLabelFrom(sites, {
                      siteId: currentSiteId,
                      subsiteId: currentSubsiteId,
                    })}
                    disabled
                    InputProps={{ readOnly: true }}
                  />
                  </Box>
                  <Box sx={{ flex: "1 1 160px", minWidth: { xs: "100%", sm: 140 } }}>
                  <LocationDestinationAutocomplete
                    sites={sites}
                    value={{
                      siteId: String(transferData.toSiteId || ""),
                      subsiteId: String(transferData.toSubsiteId ?? ""),
                    }}
                    onChange={(next) => {
                      handleInputChange("toSiteId", String(next.siteId || ""))
                      handleInputChange("toSubsiteId", String(next.subsiteId || ""))
                    }}
                    disabled={isReadOnly || (!!transferData.id && mode !== "create")}
                    error={!!validationErrors.toSiteId}
                    helperText={validationErrors.toSiteId}
                  />
                  </Box>
                  <Box sx={{ flex: "1 1 160px", minWidth: { xs: "100%", sm: 140 } }}>
                  <TextField
                    id="stock-transfer-reference"
                    name="reference"
                    fullWidth
                    label="Reference"
                    value={transferData.reference || ""}
                    onChange={(e) => handleInputChange("reference", e.target.value)}
                    error={!!validationErrors.reference}
                    helperText={validationErrors.reference}
                    disabled={isReadOnly}
                  />
                  </Box>
                  <Box sx={{ flex: "1 1 160px", minWidth: { xs: "100%", sm: 140 } }}>
                  <LocalizationProvider dateAdapter={AdapterDateFns}>
                    <DatePicker
                      label="Date"
                      format="dd/MM/yyyy"
                      value={
                        transferData.dateUK || transferData.date
                          ? parse(String(transferData.dateUK || transferData.date).slice(0, 10), "yyyy-MM-dd", new Date())
                          : null
                      }
                      onChange={(date) => {
                        if (!date || Number.isNaN(date.getTime())) return
                        const ymd = format(date, "yyyy-MM-dd")
                        handleInputChange("dateUK", ymd)
                        handleInputChange("date", ymd)
                      }}
                      disabled={isReadOnly}
                      slotProps={{
                        textField: {
                          fullWidth: true,
                          id: "stock-transfer-date",
                          name: "date",
                          InputLabelProps: { shrink: true },
                        } as any,
                      }}
                    />
                  </LocalizationProvider>
                  </Box>
                  <Box sx={{ flex: "1 1 160px", minWidth: { xs: "100%", sm: 140 } }}>
                  <FormControl fullWidth>
                    <InputLabel id="stock-transfer-status-label" component="span">
                      Status
                    </InputLabel>
                    <Select
                      id="stock-transfer-status"
                      name="status"
                      labelId="stock-transfer-status-label"
                      value={transferData.status || "Awaiting Submission"}
                      label="Status"
                      onChange={(e) => handleInputChange("status", e.target.value)}
                      disabled={isReadOnly}
                    >
                      <MenuItem value="Awaiting Submission">Awaiting Submission</MenuItem>
                      <MenuItem value="Awaiting Approval">Awaiting Approval</MenuItem>
                      <MenuItem value="Approved">Approved</MenuItem>
                    </Select>
                  </FormControl>
                  </Box>
                </Box>
              </Grid>

              <Grid item xs={12}>
                <Divider sx={{ my: 1 }} />

                {validationErrors.items && (
                  <Alert severity="error" sx={{ mb: 2 }}>
                    {validationErrors.items}
                  </Alert>
                )}

                <TableContainer
                  sx={{
                    overflowX: "auto",
                    maxHeight: { xs: "400px", sm: "500px", md: "600px" },
                    width: "100%",
                    minWidth: 0,
                    bgcolor: "transparent",
                    boxShadow: "none",
                    border: "none",
                    borderRadius: 0,
                  }}
                >
                <Table
                  size="small"
                  sx={{
                    tableLayout: "auto",
                      width: "100%",
                      minWidth: 820,
                  }}
                >
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ textAlign: "center", whiteSpace: "nowrap" }}>Product</TableCell>
                      <TableCell sx={{ textAlign: "center", whiteSpace: "nowrap" }}>Measure</TableCell>
                      <TableCell sx={{ textAlign: "center", whiteSpace: "nowrap" }}>Quantity</TableCell>
                      {!isReadOnly && (
                        <TableCell sx={{ textAlign: "center", whiteSpace: "nowrap" }}>Actions</TableCell>
                      )}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(transferData.items || []).length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={isReadOnly ? 3 : 4} sx={{ textAlign: "center", py: 3 }}>
                          <Typography variant="body2" color="text.secondary">
                            No transfer items added yet.
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ) : (
                      (transferData.items || []).map((item, index) => (
                        <TableRow key={`${item.productId || "new"}-${index}`}>
                          <TableCell
                            sx={{
                              textAlign: "center",
                              width: "auto",
                              minWidth: "fit-content",
                              maxWidth: "none",
                              overflow: "visible",
                              padding: "8px",
                            }}
                          >
                            <Autocomplete
                              size="small"
                              freeSolo
                              selectOnFocus
                              clearOnBlur
                              handleHomeEndKeys
                              options={products || []}
                              filterOptions={(options, params) => {
                                const input = String(params.inputValue || "").trim()
                                const filtered = input
                                  ? (options || []).filter((o: any) =>
                                      String(o?.name || "").toLowerCase().includes(input.toLowerCase()),
                                    )
                                  : (options || [])
                                if (input) {
                                  const exists = (options || []).some(
                                    (o: any) => String(o?.name || "").trim().toLowerCase() === input.toLowerCase(),
                                  )
                                  if (!exists) filtered.push({ __create: true, inputValue: input, name: `Add "${input}"` })
                                }
                                return filtered
                              }}
                              getOptionLabel={(option: any) => {
                                if (typeof option === "string") return option
                                if (option?.__create) return String(option?.name || option?.inputValue || "")
                                return option?.name || ""
                              }}
                              isOptionEqualToValue={(option: any, value: any) =>
                                option?.__create && value?.__create
                                  ? option.inputValue === value.inputValue
                                  : String(option?.id) === String(value?.id)
                              }
                              value={(products || []).find((product: any) => String(product.id) === String(item.productId)) || null}
                              onChange={(_, newValue: any) => {
                                if (isReadOnly) return
                                if (typeof newValue === "string") {
                                  const name = newValue.trim()
                                  if (name) openProductQuickCreate(name, index)
                                  return
                                }
                                if (newValue && typeof newValue === "object" && newValue.__create) {
                                  const name = String(newValue.inputValue || "").trim()
                                  if (name) openProductQuickCreate(name, index)
                                  return
                                }
                                handleProductChange(index, newValue)
                              }}
                              disabled={isReadOnly}
                              renderInput={(params) => (
                                <TextField
                                  {...params}
                                  id={`stock-transfer-item-${index}-product`}
                                  name={`stock-transfer-item-${index}-product`}
                                  placeholder="Select or create product"
                                  inputProps={{
                                    ...params.inputProps,
                                    name: `stock-transfer-item-${index}-product`,
                                  }}
                                />
                              )}
                              sx={{ width: "100%", minWidth: "220px" }}
                            />
                          </TableCell>

                          <TableCell sx={{ textAlign: "center" }}>
                            <FormControl size="small" fullWidth sx={{ minWidth: "180px" }}>
                              <Select
                                id={`stock-transfer-item-${index}-measure`}
                                name={`stock-transfer-item-${index}-measure`}
                                value={item.measureId || ""}
                                onChange={(e) => handleMeasureChange(index, String(e.target.value || ""))}
                                disabled={isReadOnly || !item.productId}
                                displayEmpty
                                inputProps={{ "aria-label": "Measure" }}
                              >
                                <MenuItem value="" disabled>
                                  Select measure
                                </MenuItem>
                                {getAvailableMeasuresForProduct(item.productId).map((measure: any) => (
                                  <MenuItem key={String(measure.id)} value={String(measure.id)}>
                                    {String(measure.name || measure.id)}
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          </TableCell>

                          <TableCell sx={{ textAlign: "center", minWidth: "140px" }}>
                            <TextField
                              id={`stock-transfer-item-${index}-quantity`}
                              name={`stock-transfer-item-${index}-quantity`}
                              size="small"
                              type="number"
                              value={item.quantity || ""}
                              onChange={(e) => updateTransferItem(index, { quantity: Math.max(0, Number(e.target.value || 0)) })}
                              disabled={isReadOnly}
                              inputProps={{ min: 0, step: "0.01" }}
                              sx={{
                                width: "120px",
                                "& input[type=number]": {
                                  MozAppearance: "textfield",
                                },
                                "& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button":
                                  {
                                    WebkitAppearance: "none",
                                    margin: 0,
                                  },
                              }}
                            />
                            {!!item.unitName && (
                              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                                {item.unitName}
                              </Typography>
                            )}
                          </TableCell>

                          {!isReadOnly && (
                            <TableCell sx={{ textAlign: "center" }}>
                              <IconButton color="error" onClick={() => removeTransferItem(index)} size="small">
                                <DeleteIcon />
                              </IconButton>
                            </TableCell>
                          )}
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>

              {!isReadOnly && (
                <Box sx={{ display: "flex", justifyContent: "center", mt: 1.5 }}>
                  <Button variant="text" startIcon={<AddIcon />} onClick={addTransferItem}>
                    Add Item
                  </Button>
                </Box>
              )}
              </Grid>

              <Grid item xs={12}>
                <TextField
                  id="stock-transfer-notes"
                  name="notes"
                  fullWidth
                  label="Notes"
                  multiline
                  rows={3}
                  value={transferData.notes || ""}
                  onChange={(e) => handleInputChange("notes", e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>
            </Grid>
          </Box>
        </form>

        <CRUDModal
          open={productQuickCreateOpen}
          onClose={() => closeProductQuickCreate()}
          title="Create Product"
          mode="create"
          maxWidth="lg"
          formRef={productQuickCreateFormRef}
          onSave={handleQuickCreateProductSave}
        >
          {productQuickCreateOpen && (
            <Suspense fallback={<Box sx={{ minHeight: 320 }} />}>
              <TabbedProductForm
                ref={productQuickCreateFormRef}
                product={productQuickCreateSeed}
                mode="create"
                onSave={handleQuickCreateProductSave}
              />
            </Suspense>
          )}
        </CRUDModal>
      </Box>
    )
  },
)

StockTransferForm.displayName = "StockTransferForm"

export default StockTransferForm
