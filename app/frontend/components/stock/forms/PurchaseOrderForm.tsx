"use client"

import React, { Suspense, useCallback, useEffect, useRef, useState, forwardRef, useImperativeHandle } from 'react'
import {
  Box,
  Typography,
  TextField,
  Button,
  Grid,
  InputAdornment,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Autocomplete,
  Alert,
  Divider,
} from "@mui/material"
import {
  Add as AddIcon,
  Delete as DeleteIcon,
} from "@mui/icons-material"
import { useStock } from "../../../../backend/context/StockContext"
import type { Purchase, PurchaseItem } from "../../../../backend/interfaces/Stock"
import CRUDModal, { isCrudModalHardDismiss } from "../../reusable/CRUDModal"
import type { TabbedProductFormRef } from "./TabbedProductForm"
import SupplierForm from "./SupplierForm"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import { DatePicker } from "@mui/x-date-pickers/DatePicker"
import { format, parse } from "date-fns"

const TabbedProductForm = React.lazy(() => import("./TabbedProductForm"))

interface PurchaseOrderFormProps {
  purchase?: Purchase | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: Purchase) => void
}

export interface PurchaseOrderFormRef {
  submit: () => void
}

const PurchaseOrderForm = forwardRef<PurchaseOrderFormRef, PurchaseOrderFormProps>(({
  purchase,
  mode,
  onSave,
}, ref) => {
  const { state: stockState, refreshProducts, createProduct, createSupplier } = useStock()
  const { products, suppliers, measures } = stockState

  const [purchaseData, setPurchaseData] = useState<Purchase>({
    supplier: "",
    dateUK: new Date().toISOString().split("T")[0],
    status: "Awaiting Submission",
    totalTax: 0,
    totalValue: 0,
    invoiceNumber: "",
    items: [],
  })

  const [applySupplierToAll] = useState(false)
  const [validationErrors, setValidationErrors] = useState<{
    supplier?: string
    items?: string
  }>({})

  // Ensure products are loaded when form mounts
  useEffect(() => {
    if (products.length === 0) {
      refreshProducts().catch(err => console.warn('Failed to refresh products:', err))
    }
  }, [products.length, refreshProducts])

  // Load purchase data when editing - enrich items with product/measure data
  useEffect(() => {
    if (purchase && mode !== 'create') {
      // Enrich items with product and measure names
      const enrichedItems = (purchase.items || []).map(item => {
        const productId = item.productId || item.itemID || ""
        const product = products.find(p => p.id === productId)
        const measure = measures.find(m => m.id === (item.measureId || ""))
        
        return {
          ...item,
          productId: productId || item.productId || "",
          itemID: productId || item.itemID || "",
          productName: product?.name || item.productName || item.name || "",
          name: product?.name || item.name || item.productName || "",
          measureId: item.measureId || "",
          measureName: measure?.name || item.measureName || "",
        }
      })
      
      setPurchaseData({
        ...purchase,
        dateUK: purchase.deliveryDate || purchase.dateUK || new Date().toISOString().split("T")[0],
        deliveryDate: purchase.deliveryDate || purchase.dateUK || new Date().toISOString().split("T")[0],
        items: enrichedItems,
      })
    }
  }, [purchase, mode, products, measures])

  const isReadOnly = mode === 'view'

  const [productQuickCreateOpen, setProductQuickCreateOpen] = useState(false)
  const [productQuickCreateSeed, setProductQuickCreateSeed] = useState<any>(null)
  const [pendingProductApplyIndex, setPendingProductApplyIndex] = useState<number | null>(null)
  const productQuickCreateFormRef = useRef<TabbedProductFormRef>(null)

  const [supplierQuickCreateOpen, setSupplierQuickCreateOpen] = useState(false)
  const [supplierQuickCreateSeed, setSupplierQuickCreateSeed] = useState<any>(null)
  const [supplierQuickCreateFormData, setSupplierQuickCreateFormData] = useState<any>(null)

  const openSupplierQuickCreate = useCallback((name: string) => {
    setSupplierQuickCreateSeed({ name, address: "", ref: "", orderUrl: "", description: "", active: true, contacts: [] })
    setSupplierQuickCreateFormData(null)
    setSupplierQuickCreateOpen(true)
  }, [])

  const closeSupplierQuickCreate = useCallback(() => {
    setSupplierQuickCreateOpen(false)
    setSupplierQuickCreateSeed(null)
    setSupplierQuickCreateFormData(null)
  }, [])

  const handleQuickCreateSupplierSave = useCallback(
    async (payloadOrEvent: any) => {
      try {
        const isEvent =
          payloadOrEvent && typeof payloadOrEvent === "object" && "nativeEvent" in payloadOrEvent && "target" in payloadOrEvent
        const payload = isEvent ? supplierQuickCreateFormData : payloadOrEvent
        if (!payload) return
        if (!createSupplier) throw new Error("createSupplier is not available")
        const createPayload = Object.fromEntries(Object.entries(payload || {}).filter(([_, v]) => v !== undefined))
        const createdId = await createSupplier(createPayload)
        const id = String(createdId || "")
        closeSupplierQuickCreate()
        if (id) handleInputChange("supplier" as any, id)
      } catch (e) {
        console.error("Quick create supplier failed:", e)
      }
    },
    [createSupplier, supplierQuickCreateFormData, closeSupplierQuickCreate],
  )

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

  const handleQuickCreateProductSave = useCallback(
    async (payloadOrEvent: any) => {
      // CRUDModal passes a click event when using its Save button.
      const isEvent =
        payloadOrEvent && typeof payloadOrEvent === "object" && "nativeEvent" in payloadOrEvent && "target" in payloadOrEvent
      if (isEvent) {
        productQuickCreateFormRef.current?.submit?.()
        return
      }

      if (!createProduct) throw new Error("createProduct is not available")

      const createPayload = Object.fromEntries(Object.entries(payloadOrEvent || {}).filter(([_, v]) => v !== undefined))
      const created = await createProduct(createPayload)
      const createdId = String((created as any)?.id || created || "")
      if (!createdId) {
        closeProductQuickCreate()
        return
      }

      const applyIndex = pendingProductApplyIndex
      closeProductQuickCreate()

      // Prefer using the created object (has purchase units/etc). Fallback to lookup by id after refresh.
      const createdProduct = (created && typeof created === "object" ? created : null) as any
      if (typeof applyIndex === "number") {
        if (createdProduct) {
          handleProductChange(applyIndex, createdProduct)
        } else {
          const found = (products || []).find((p: any) => String(p?.id || "") === createdId) || null
          if (found) handleProductChange(applyIndex, found)
          else updatePurchaseItem(applyIndex, { productId: createdId, itemID: createdId })
        }
      }
    },
    [createProduct, pendingProductApplyIndex, closeProductQuickCreate, products],
  )

  // Add a new purchase item
  const addPurchaseItem = () => {
    setPurchaseData((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          productId: "",
          productName: "",
          quantity: 1,
          unitPrice: 0,
          totalPrice: 0,
          itemID: "",
          name: "",
          supplierId: applySupplierToAll ? prev.supplier : "",
          measureId: "",
          measureName: "",
          taxPercent: 20,
          priceExcludingVAT: 0,
          taxAmount: 0,
          salesDivisionId: "",
          categoryId: "",
          subcategoryId: "",
          type: "",
        },
      ],
    }))
  }

  // Update a purchase item
  const updatePurchaseItem = (index: number, changes: Partial<PurchaseItem>) => {
    setPurchaseData((prev) => {
      const updatedItems = [...prev.items]
      updatedItems[index] = { ...updatedItems[index], ...changes }

      // Recalculate totals
      const quantity = updatedItems[index].quantity || 0
      const unitPrice = updatedItems[index].unitPrice || 0
      const taxPercent = updatedItems[index].taxPercent || 0

      const totalPrice = quantity * unitPrice
      const taxAmount = (totalPrice * taxPercent) / (100 + taxPercent)
      const priceExcludingVAT = totalPrice - taxAmount

      updatedItems[index] = {
        ...updatedItems[index],
        totalPrice,
        taxAmount,
        priceExcludingVAT,
      }

      // Update purchase totals
      const newTotalTax = updatedItems.reduce((sum, item) => sum + (item.taxAmount || 0), 0)
      const newTotalValue = updatedItems.reduce((sum, item) => sum + (item.totalPrice || 0), 0)

      return {
        ...prev,
        items: updatedItems,
        totalTax: newTotalTax,
        totalValue: newTotalValue,
      }
    })
  }

  // Remove a purchase item
  const removePurchaseItem = (index: number) => {
    setPurchaseData((prev) => {
      const updatedItems = prev.items.filter((_, i) => i !== index)
      
      // Recalculate totals
      const newTotalTax = updatedItems.reduce((sum, item) => sum + (item.taxAmount || 0), 0)
      const newTotalValue = updatedItems.reduce((sum, item) => sum + (item.totalPrice || 0), 0)

      return {
        ...prev,
        items: updatedItems,
        totalTax: newTotalTax,
        totalValue: newTotalValue,
      }
    })
  }

  const autocompleteOptionKey = (option: any) => {
    if (typeof option === "string") return option
    if (option?.__create) return `create-${String(option.inputValue || option.name || "")}`
    return String(option?.id ?? option?.name ?? "")
  }

  // Helper function to get available purchase measures for a specific product
  const getAvailablePurchaseMeasures = (productId: string, currentMeasureId?: string) => {
    if (!productId || !products || !measures) return []
    
    const product = products.find(p => p.id === productId)
    if (!product) return []
    
    // Get measure IDs from purchase units array
    let purchaseMeasureIds: string[] = []
    
    if (product.purchase?.units && Array.isArray(product.purchase.units)) {
      purchaseMeasureIds = product.purchase.units.map(unit => unit.measure).filter(Boolean)
    } else if (product.purchase?.defaultMeasure) {
      // Fallback to default measure if units array doesn't exist
      purchaseMeasureIds = [product.purchase.defaultMeasure]
    }
    
    let available = measures.filter(measure => purchaseMeasureIds.includes(measure.id))
    const currentId = String(currentMeasureId || "").trim()
    if (currentId && !available.some((m) => m.id === currentId)) {
      const current = measures.find((m) => m.id === currentId)
      if (current) available = [...available, current]
    }
    return available
  }

  // Handle product selection - get data based on selected supplier
  const handleProductChange = (index: number, product: any) => {
    if (!product) return

    const selectedSupplierId = purchaseData.supplier || ""
    const defaultMeasureId = product.purchase?.defaultMeasure || ""
    const defaultUnit = measures.find((m) => m.id === defaultMeasureId)
    
    // Get price and tax based on the selected supplier in the purchase order
    let selectedPrice = 0
    let selectedTax = 20 // Default VAT rate
    let selectedMeasureId = defaultMeasureId
    
    // First, try to find a unit that matches the selected supplier
    if (product.purchase?.units && Array.isArray(product.purchase.units) && selectedSupplierId) {
      const supplierUnit = product.purchase.units.find((u: any) => u.supplierId === selectedSupplierId)
      if (supplierUnit) {
        selectedPrice = supplierUnit.price || 0
        selectedTax = supplierUnit.taxPercent || product.purchase.taxPercent || 20
        selectedMeasureId = supplierUnit.measure || defaultMeasureId
        const selectedUnit = measures.find((m) => m.id === selectedMeasureId)
        updatePurchaseItem(index, {
          productId: product.id,
          productName: product.name,
          itemID: product.id,
          name: product.name,
          supplierId: selectedSupplierId,
          measureId: selectedMeasureId,
          measureName: selectedUnit?.name || defaultUnit?.name || "Unknown Unit",
          unitPrice: selectedPrice,
          taxPercent: selectedTax,
          salesDivisionId: product.salesDivisionId || "",
          categoryId: product.categoryId || "",
          subcategoryId: product.subcategoryId || "",
          type: product.type || "",
        })
        return
      }
    }
    
    // Fallback to default purchase unit if no supplier-specific unit found
    if (product.purchase?.units && Array.isArray(product.purchase.units)) {
      const defaultPurchaseUnit = product.purchase.units.find((u: any) => u.measure === defaultMeasureId)
      if (defaultPurchaseUnit) {
        selectedPrice = defaultPurchaseUnit.price || 0
        selectedTax = defaultPurchaseUnit.taxPercent || product.purchase.taxPercent || 20
      }
    } else {
      selectedPrice = product.purchase?.price || 0
      selectedTax = product.purchase?.taxPercent || 20
    }

    updatePurchaseItem(index, {
      productId: product.id,
      productName: product.name,
      itemID: product.id,
      name: product.name,
      supplierId: selectedSupplierId,
      measureId: selectedMeasureId,
      measureName: defaultUnit?.name || "Unknown Unit",
      unitPrice: selectedPrice,
      taxPercent: selectedTax,
      salesDivisionId: product.salesDivisionId || "",
      categoryId: product.categoryId || "",
      subcategoryId: product.subcategoryId || "",
      type: product.type || "",
    })
  }

  // Handle measure change - update price and tax from product data based on supplier
  const handleMeasureChange = (index: number, measureId: string, measureName: string) => {
    const item = purchaseData.items[index]
    const product = products.find((p) => p.id === item.productId)
    const selectedSupplierId = purchaseData.supplier || ""
    
    if (!product) {
      updatePurchaseItem(index, { measureId, measureName })
      return
    }
    
    // Get price and tax for this specific measure and supplier
    let price = 0
    let tax = 20
    
    // First try to find a unit matching both the measure and supplier
    if (product.purchase?.units && Array.isArray(product.purchase.units) && selectedSupplierId) {
      const supplierMeasureUnit = product.purchase.units.find((u: any) => 
        u.measure === measureId && u.supplierId === selectedSupplierId
      )
      if (supplierMeasureUnit) {
        price = supplierMeasureUnit.price || 0
        tax = supplierMeasureUnit.taxPercent || product.purchase.taxPercent || 20
        updatePurchaseItem(index, {
          measureId,
          measureName,
          unitPrice: price,
          taxPercent: tax,
        })
        return
      }
    }
    
    // Fallback to measure-only match
    if (product.purchase?.units && Array.isArray(product.purchase.units)) {
      const purchaseUnit = product.purchase.units.find((u: any) => u.measure === measureId)
      if (purchaseUnit) {
        price = purchaseUnit.price || 0
        tax = purchaseUnit.taxPercent || product.purchase.taxPercent || 20
      }
    } else {
      price = product.purchase?.price || 0
      tax = product.purchase?.taxPercent || 20
    }
    
    updatePurchaseItem(index, {
      measureId,
      measureName,
      unitPrice: price,
      taxPercent: tax,
    })
  }


  const handleSubmit = (event?: React.FormEvent) => {
    if (event) {
      event.preventDefault()
    }
    
    // Validation
    const errors: any = {}
    if (!purchaseData.supplier) {
      errors.supplier = "Supplier is required"
    }
    if (purchaseData.items.length === 0) {
      errors.items = "At least one item is required"
    }

    const validItems = (purchaseData.items || []).filter((item) => {
      const productId = String(item.productId || item.itemID || "").trim()
      const measureId = String(item.measureId || "").trim()
      const quantity = Number(item.quantity || 0)
      return productId && measureId && quantity > 0
    })

    if (purchaseData.items.length > 0 && validItems.length !== purchaseData.items.length) {
      errors.items = "Every line must include a product, a measure, and a quantity greater than 0"
    }

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors)
      return
    }

    setValidationErrors({})
    // Ensure deliveryDate is set from dateUK
    const submitData = {
      ...purchaseData,
      deliveryDate: purchaseData.dateUK || purchaseData.deliveryDate || new Date().toISOString().split("T")[0],
      dateUK: purchaseData.dateUK || purchaseData.deliveryDate || new Date().toISOString().split("T")[0],
      items: validItems,
    }
    onSave(submitData)
  }

  // Expose submit function to parent component
  useImperativeHandle(ref, () => ({
    submit: () => handleSubmit()
  }))

  const handleInputChange = (field: keyof Purchase, value: any) => {
    setPurchaseData(prev => ({
      ...prev,
      [field]: value
    }))
  }

  return (
    <Box sx={{ 
      width: '100%',
      maxWidth: 980
    }}>
      <form onSubmit={handleSubmit}>
        <Grid container spacing={1.5} alignItems="flex-start">
          {/* Header Information */}

          <Grid item xs={12} sm={6} md={3}>
            <Autocomplete
              freeSolo
              selectOnFocus
              clearOnBlur
              handleHomeEndKeys
              getOptionKey={autocompleteOptionKey}
              options={suppliers || []}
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
              isOptionEqualToValue={(option: any, value: any) => option?.id === value?.id}
              value={(suppliers || []).find((s: any) => s.id === purchaseData.supplier) || null}
              onChange={(_, newValue: any) => {
                if (isReadOnly) return
                if (typeof newValue === "string") {
                  const name = newValue.trim()
                  if (name) openSupplierQuickCreate(name)
                  return
                }
                if (newValue && typeof newValue === "object" && newValue.__create) {
                  const name = String(newValue.inputValue || "").trim()
                  if (name) openSupplierQuickCreate(name)
                  return
                }
                handleInputChange("supplier" as any, newValue?.id || "")
              }}
              disabled={isReadOnly}
              renderInput={(params) => (
                <TextField
                  {...params}
                  id="purchase-order-supplier"
                  name="supplier"
                  label="Supplier"
                  error={!!validationErrors.supplier}
                  helperText={validationErrors.supplier}
                  required
                />
              )}
            />
            {validationErrors.supplier && (
              <Typography variant="caption" color="error">
                {validationErrors.supplier}
              </Typography>
            )}
          </Grid>

          <Grid item xs={12} sm={6} md={3}>
            <TextField
              id="purchase-order-invoice-number"
              name="invoiceNumber"
              fullWidth
              label="Invoice Number"
              value={purchaseData.invoiceNumber}
              onChange={(e) => handleInputChange('invoiceNumber', e.target.value)}
              disabled={isReadOnly}
            />
          </Grid>

          <Grid item xs={12} sm={6} md={3}>
            <LocalizationProvider dateAdapter={AdapterDateFns}>
              <DatePicker
                label="Delivery Date"
                format="dd/MM/yyyy"
                value={
                  (purchaseData.dateUK || purchaseData.deliveryDate)
                    ? parse(String(purchaseData.dateUK || purchaseData.deliveryDate).slice(0, 10), "yyyy-MM-dd", new Date())
                    : null
                }
                onChange={(date) => {
                  if (!date || Number.isNaN(date.getTime())) return
                  // Use local calendar date (avoid UTC shift that can land on the previous day)
                  const ymd = format(date, "yyyy-MM-dd")
                  handleInputChange("dateUK" as any, ymd)
                  handleInputChange("deliveryDate" as any, ymd)
                }}
                disabled={isReadOnly}
                slotProps={{
                  textField: {
                    id: "purchase-order-delivery-date",
                    name: "deliveryDate",
                    fullWidth: true,
                    InputLabelProps: { shrink: true },
                  } as any,
                }}
              />
            </LocalizationProvider>
          </Grid>

          <Grid item xs={12} sm={6} md={3}>
            <FormControl fullWidth>
              <InputLabel id="purchase-order-status-label" component="span">
                Status
              </InputLabel>
              <Select
                id="purchase-order-status"
                name="status"
                labelId="purchase-order-status-label"
                value={purchaseData.status || "Awaiting Submission"}
                label="Status"
                onChange={(e) => handleInputChange('status', e.target.value)}
                disabled={isReadOnly}
              >
                <MenuItem value="Awaiting Submission">Awaiting Submission</MenuItem>
                <MenuItem value="Awaiting Approval">Awaiting Approval</MenuItem>
                <MenuItem value="Approved">Approved</MenuItem>
              </Select>
            </FormControl>
          </Grid>


          {/* Purchase Items */}
          <Grid item xs={12}>
            <Divider sx={{ my: 2 }} />

            {validationErrors.items && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {validationErrors.items}
              </Alert>
            )}

            <TableContainer 
              component={Paper} 
              elevation={0}
              sx={{ 
                overflowX: 'visible',
                maxHeight: { xs: '400px', sm: '500px', md: '600px' },
                width: '100%',
                minWidth: '100%',
                bgcolor: "transparent",
                border: "none",
              }}
            >
              <Table 
                sx={{ 
                  tableLayout: 'auto', 
                  width: '100%',
                  minWidth: '100%',
                  '& th, & td': {
                    py: 0.5,
                    px: 0.75,
                    verticalAlign: 'middle',
                    whiteSpace: 'nowrap',
                  },
                }}
              >
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ 
                      textAlign: 'center',
                      whiteSpace: 'nowrap'
                    }}>Product</TableCell>
                    <TableCell sx={{ 
                      textAlign: 'center',
                      whiteSpace: 'nowrap'
                    }}>Measure</TableCell>
                    <TableCell sx={{ 
                      textAlign: 'center',
                      whiteSpace: 'nowrap'
                    }}>Quantity</TableCell>
                    <TableCell sx={{ 
                      textAlign: 'center',
                      whiteSpace: 'nowrap'
                    }}>Unit Price</TableCell>
                    <TableCell sx={{ 
                      textAlign: 'center',
                      whiteSpace: 'nowrap'
                    }}>Tax %</TableCell>
                    <TableCell
                      sx={{
                        textAlign: "right",
                        whiteSpace: "nowrap",
                        width: 110,
                        minWidth: 90,
                      }}
                    >
                      Total
                    </TableCell>
                    {!isReadOnly && <TableCell sx={{ 
                      textAlign: 'center',
                      whiteSpace: 'nowrap'
                    }}>Actions</TableCell>}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {purchaseData.items.map((item, index) => (
                    <TableRow key={index}>
                      <TableCell sx={{ textAlign: 'left', width: 320, minWidth: 260 }}>
                        <Autocomplete
                          freeSolo
                          selectOnFocus
                          clearOnBlur
                          handleHomeEndKeys
                          getOptionKey={autocompleteOptionKey}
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
                          isOptionEqualToValue={(option: any, value: any) => option?.id === value?.id}
                          value={(products || []).find((p: any) => p.id === item.productId) || null}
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
                              id={`purchase-order-item-${index}-product`}
                              name={`purchase-order-item-${index}-product`}
                              placeholder="Select product"
                              inputProps={{
                                ...params.inputProps,
                                name: `purchase-order-item-${index}-product`,
                              }}
                              sx={{
                                '& .MuiInputBase-input': {
                                  fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' }
                                }
                              }}
                            />
                          )}
                          sx={{ 
                            width: '100%',
                            minWidth: 220,
                            '& .MuiAutocomplete-inputRoot': {
                              fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' }
                            }
                          }}
                        />
                      </TableCell>
                      <TableCell sx={{ textAlign: 'center', width: 160, minWidth: 140 }}>
                        <FormControl 
                          fullWidth
                          sx={{
                            width: 'auto',
                            minWidth: 'fit-content',
                            maxWidth: '100%'
                          }}
                        >
                          <Select
                            id={`purchase-order-item-${index}-measure`}
                            name={`purchase-order-item-${index}-measure`}
                            value={(() => {
                              const available = getAvailablePurchaseMeasures(item.productId, item.measureId)
                              const ids = available.map((m) => m.id)
                              return item.measureId && ids.includes(item.measureId) ? item.measureId : ""
                            })()}
                            onChange={(e) => {
                              const measure = measures.find(m => m.id === e.target.value)
                              handleMeasureChange(index, e.target.value, measure?.name || "")
                            }}
                            disabled={isReadOnly}
                            inputProps={{ "aria-label": "Measure" }}
                            sx={{
                              fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' },
                              '& .MuiSelect-select': {
                                fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' }
                              }
                            }}
                          >
                            {getAvailablePurchaseMeasures(item.productId, item.measureId).map((measure) => (
                              <MenuItem 
                                key={measure.id} 
                                value={measure.id}
                                sx={{
                                  fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' }
                                }}
                              >
                                {measure.name}
                              </MenuItem>
                            ))}
                          </Select>
                        </FormControl>
                      </TableCell>
                      <TableCell sx={{ textAlign: 'center', width: 110, minWidth: 90 }}>
                        <TextField
                          id={`purchase-order-item-${index}-quantity`}
                          name={`purchase-order-item-${index}-quantity`}
                          type="number"
                          value={item.quantity || 0}
                          onChange={(e) => updatePurchaseItem(index, { quantity: parseFloat(e.target.value) || 0 })}
                          disabled={isReadOnly}
                          inputProps={{ 
                            min: 0, 
                            step: 0.01,
                            style: { 
                              fontSize: 'inherit',
                              textAlign: 'center'
                            }
                          }}
                          sx={{ 
                            width: { xs: 60, sm: 70, md: 80, lg: 90, xl: 100 },
                            minWidth: { xs: 60, sm: 70, md: 80, lg: 90, xl: 100 },
                            maxWidth: '100%',
                            '& .MuiInputBase-input': {
                              fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' },
                              textAlign: 'center'
                            }
                          }}
                        />
                      </TableCell>
                      <TableCell sx={{ textAlign: 'center', width: 140, minWidth: 120 }}>
                        <TextField
                          id={`purchase-order-item-${index}-unit-price`}
                          name={`purchase-order-item-${index}-unit-price`}
                          type="number"
                          value={item.unitPrice || 0}
                          onChange={(e) => updatePurchaseItem(index, { unitPrice: parseFloat(e.target.value) || 0 })}
                          InputProps={{
                            startAdornment: <InputAdornment position="start">£</InputAdornment>,
                          }}
                          disabled={isReadOnly}
                          inputProps={{ 
                            min: 0, 
                            step: 0.01,
                            style: { 
                              fontSize: 'inherit',
                              textAlign: 'center'
                            }
                          }}
                          sx={{ 
                            width: { xs: 80, sm: 90, md: 100, lg: 110, xl: 120 },
                            minWidth: { xs: 80, sm: 90, md: 100, lg: 110, xl: 120 },
                            maxWidth: '100%',
                            '& .MuiInputBase-input': {
                              fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' },
                              textAlign: 'center'
                            },
                            '& .MuiInputAdornment-root': {
                              fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' }
                            }
                          }}
                        />
                      </TableCell>
                      <TableCell sx={{ textAlign: 'center', width: 110, minWidth: 90 }}>
                        <TextField
                          id={`purchase-order-item-${index}-tax-percent`}
                          name={`purchase-order-item-${index}-tax-percent`}
                          type="number"
                          value={item.taxPercent || 20}
                          onChange={(e) => updatePurchaseItem(index, { taxPercent: parseFloat(e.target.value) || 0 })}
                          InputProps={{
                            endAdornment: <InputAdornment position="end">%</InputAdornment>,
                          }}
                          disabled={isReadOnly}
                          inputProps={{ 
                            min: 0, 
                            step: 0.01,
                            style: { 
                              fontSize: 'inherit',
                              textAlign: 'center'
                            }
                          }}
                          sx={{ 
                            width: { xs: 50, sm: 60, md: 70, lg: 80, xl: 90 },
                            minWidth: { xs: 50, sm: 60, md: 70, lg: 80, xl: 90 },
                            maxWidth: '100%',
                            '& .MuiInputBase-input': {
                              fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' },
                              textAlign: 'center'
                            },
                            '& .MuiInputAdornment-root': {
                              fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' }
                            }
                          }}
                        />
                      </TableCell>
                      <TableCell sx={{ textAlign: 'right', width: 110, minWidth: 90 }}>
                        <Typography variant="body2">
                          £{(item.totalPrice || 0).toFixed(2)}
                        </Typography>
                      </TableCell>
                      {!isReadOnly && (
                        <TableCell sx={{ textAlign: 'center' }}>
                          <IconButton
                            color="error"
                            onClick={() => removePurchaseItem(index)}
                            size="small"
                          >
                            <DeleteIcon />
                          </IconButton>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>

            {/* Add Item Button - Centered below table */}
            {!isReadOnly && (
              <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
                <Button
                  variant="outlined"
                  startIcon={<AddIcon />}
                  onClick={addPurchaseItem}
                >
                  Add Item
                </Button>
              </Box>
            )}

            {/* Totals */}
            <Box sx={{ mt: 2, display: 'flex', justifyContent: 'flex-end' }}>
              <Grid container spacing={2} sx={{ maxWidth: 400 }}>
                <Grid item xs={6}>
                  <Typography variant="body2" align="right">
                    Subtotal (excl. VAT):
                  </Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="body2" align="right">
                    £{((purchaseData.totalValue || 0) - (purchaseData.totalTax || 0)).toFixed(2)}
                  </Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="body2" align="right">
                    Total VAT:
                  </Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="body2" align="right">
                    £{(purchaseData.totalTax || 0).toFixed(2)}
                  </Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="h6" align="right">
                    Total:
                  </Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="h6" align="right">
                    £{(purchaseData.totalValue || 0).toFixed(2)}
                  </Typography>
                </Grid>
              </Grid>
            </Box>
          </Grid>

        </Grid>
      </form>

      {/* Quick create product modal (uses the real TabbedProductForm) */}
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

      {/* Quick create supplier modal (uses SupplierForm) */}
      <CRUDModal
        open={supplierQuickCreateOpen}
        onClose={(reason) => {
          setSupplierQuickCreateOpen(false)
          if (isCrudModalHardDismiss(reason)) closeSupplierQuickCreate()
        }}
        title="Create Supplier"
        mode="create"
        onSave={handleQuickCreateSupplierSave}
      >
        {supplierQuickCreateOpen && (
          <SupplierForm
            supplier={supplierQuickCreateSeed}
            mode="create"
            onSave={handleQuickCreateSupplierSave}
            onFormDataChange={setSupplierQuickCreateFormData}
          />
        )}
      </CRUDModal>
    </Box>
  )
})

PurchaseOrderForm.displayName = 'PurchaseOrderForm'

export default PurchaseOrderForm
