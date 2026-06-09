"use client"

import { themeConfig } from "../../../../theme/AppTheme"
import { alpha } from "@mui/material/styles"
import React, { useImperativeHandle, useState, useEffect } from "react"
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  FormControl,
  FormControlLabel,
  Grid,
  IconButton,
  InputAdornment,
  InputLabel,
  Link,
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
  CloudUpload as CloudUploadIcon,
  Delete as DeleteIcon,
  PictureAsPdf as PictureAsPdfIcon,
} from "@mui/icons-material"
import { useFinance } from "../../../../backend/context/FinanceContext"
import { uploadFile } from "../../../../backend/services/Storage"
import type { Bill, BillLineItem, Contact, RecurringSchedule } from "../../../../backend/interfaces/Finance"
import DateSelectField from "../../reusable/DateSelectField"
import { blankNumberValue, dateStringToDate, dateToDateString, numberFieldValue } from "../../../pages/finance/financeUi"

const summaryCardSx = (paletteKey: "primary" | "warning" | "info") => ({
  height: "100%",
  p: { xs: 1.25, sm: 1.5 },
  minHeight: { xs: 112, sm: 124 },
  bgcolor: (theme: any) => alpha(theme.palette[paletteKey].main, 0.1),
  border: 1,
  borderColor: (theme: any) => alpha(theme.palette[paletteKey].main, 0.28),
  borderRadius: { xs: 2, sm: 2.5 },
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  textAlign: "center",
})

const summaryLabelSx = {
  color: "text.secondary",
  fontSize: { xs: "0.82rem", sm: "0.95rem" },
  fontWeight: 600,
}

const summaryValueSx = (paletteKey: "primary" | "warning" | "info") => ({
  mt: 0.75,
  color: `${paletteKey}.dark`,
  fontWeight: 800,
  lineHeight: 1.05,
})

interface BillCRUDFormProps {
  bill?: Bill | null
  mode: "create" | "edit" | "view"
  onSave: (data: any) => void
}

export interface BillCRUDFormHandle {
  submit: () => void
}

const defaultRecurringSchedule = (nextDate: string): RecurringSchedule => ({
  frequency: "monthly",
  interval: 1,
  nextDate,
  isActive: true,
})

const BillCRUDForm = React.forwardRef<BillCRUDFormHandle, BillCRUDFormProps>(({
  bill,
  mode,
  onSave,
}, ref) => {
  const { state: financeState } = useFinance()

  const [formData, setFormData] = useState({
    supplierId: "",
    supplierName: "",
    reference: "",
    description: "",
    subtotal: 0,
    taxAmount: 0,
    totalAmount: 0,
    currency: "GBP",
    receiveDate: new Date().toISOString().split("T")[0],
    dueDate: new Date().toISOString().split("T")[0],
    purchaseOrderNumber: "",
    isRecurring: false,
  })

  const [lineItems, setLineItems] = useState<BillLineItem[]>([])
  const [selectedSupplier, setSelectedSupplier] = useState<Contact | null>(null)
  const [recurringSchedule, setRecurringSchedule] = useState<RecurringSchedule | null>(null)
  const [attachments, setAttachments] = useState<string[]>([])
  const [uploadingAttachment, setUploadingAttachment] = useState(false)
  const [attachmentError, setAttachmentError] = useState<string | null>(null)

  useEffect(() => {
    if (bill) {
      setFormData({
        supplierId: bill.supplierId || "",
        supplierName: bill.supplierName || "",
        reference: bill.reference || "",
        description: bill.description || "",
        subtotal: bill.subtotal || 0,
        taxAmount: bill.taxAmount || 0,
        totalAmount: bill.totalAmount || 0,
        currency: bill.currency || "GBP",
        receiveDate: bill.receiveDate || new Date().toISOString().split("T")[0],
        dueDate: bill.dueDate || new Date().toISOString().split("T")[0],
        purchaseOrderNumber: bill.purchaseOrderNumber || "",
        isRecurring: !!bill.recurringSchedule,
      })
      setLineItems(bill.lineItems || [])
      setRecurringSchedule(bill.recurringSchedule || null)
      setAttachments(bill.attachments || [])
      const supplier = financeState.contacts?.find((c) => c.id === bill.supplierId && c.type === "supplier")
      if (supplier) setSelectedSupplier(supplier)
    } else {
      const defaultDueDate = new Date()
      defaultDueDate.setDate(defaultDueDate.getDate() + 30)
      setFormData((prev) => ({
        ...prev,
        dueDate: defaultDueDate.toISOString().split("T")[0],
      }))
    }
  }, [bill, financeState.contacts])

  const suppliers = financeState.contacts?.filter((c) => c.type === "supplier" || c.type === "both") || []
  const accounts = financeState.accounts?.filter((a) =>
    a.type === "expense" || a.subType === "expense" || a.subType === "cost_of_goods_sold" || a.type === "asset"
  ) || []
  const taxRates = financeState.taxRates?.length > 0 ? financeState.taxRates : [
    { id: "vat_standard", name: "Standard VAT", rate: 20, type: "VAT" as const, isActive: true },
    { id: "vat_reduced", name: "Reduced VAT", rate: 5, type: "VAT" as const, isActive: true },
    { id: "vat_zero", name: "Zero VAT", rate: 0, type: "VAT" as const, isActive: true },
  ]
  const currencies = financeState.currencies?.length > 0 ? financeState.currencies : [
    { code: "GBP", name: "British Pound", symbol: "£", rate: 1, isBase: true, lastUpdated: new Date().toISOString(), status: "active" as const },
  ]

  const calculateLineItem = (item: BillLineItem): BillLineItem => {
    const lineTotal = item.quantity * item.unitPrice
    const taxAmount = lineTotal * (item.taxRate / 100)
    return { ...item, lineTotal, taxAmount }
  }

  const calculateTotals = () => {
    let subtotal = 0
    let taxAmount = 0

    lineItems.forEach((item) => {
      const calculated = calculateLineItem(item)
      subtotal += calculated.lineTotal
      taxAmount += calculated.taxAmount
    })

    return {
      subtotal,
      taxAmount,
      totalAmount: subtotal + taxAmount,
    }
  }

  const totals = calculateTotals()

  useEffect(() => {
    const calculated = calculateTotals()
    setFormData((prev) => ({
      ...prev,
      subtotal: calculated.subtotal,
      taxAmount: calculated.taxAmount,
      totalAmount: calculated.totalAmount,
    }))
  }, [lineItems])

  const handleChange = (field: string, value: any) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }))

    if (field === "isRecurring") {
      setRecurringSchedule(value ? recurringSchedule || defaultRecurringSchedule(formData.dueDate) : null)
    }

    if (field === "supplierId") {
      const supplier = financeState.contacts?.find((c) => c.id === value && (c.type === "supplier" || c.type === "both"))
      if (supplier) {
        setFormData((prev) => ({
          ...prev,
          supplierId: value,
          supplierName: supplier.name,
          currency: supplier.currency || prev.currency,
        }))
        setSelectedSupplier(supplier)
        if (supplier.paymentTerms && !bill) {
          const dueDate = new Date(formData.receiveDate)
          dueDate.setDate(dueDate.getDate() + supplier.paymentTerms)
          setFormData((prev) => ({
            ...prev,
            dueDate: dueDate.toISOString().split("T")[0],
          }))
        }
      }
    }
  }

  const handleAddLineItem = () => {
    const defaultAccountId = selectedSupplier?.defaultAccountId || accounts[0]?.id
    const defaultTaxRateId = selectedSupplier?.defaultTaxRateId
    const defaultTaxRate = defaultTaxRateId ? taxRates.find((tr) => tr.id === defaultTaxRateId) : taxRates[0]

    const newItem: BillLineItem = {
      id: `line_${Date.now()}`,
      description: "",
      quantity: 1,
      unitPrice: 0,
      taxRate: defaultTaxRate?.rate || 20,
      taxAmount: 0,
      lineTotal: 0,
      accountId: defaultAccountId,
    }
    setLineItems((prev) => [...prev, newItem])
  }

  const handleUpdateLineItem = (index: number, field: keyof BillLineItem, value: any) => {
    const updated = [...lineItems]
    updated[index] = calculateLineItem({ ...updated[index], [field]: value })
    setLineItems(updated)
  }

  const handleRemoveLineItem = (index: number) => {
    setLineItems((prev) => prev.filter((_, i) => i !== index))
  }

  const handleAttachmentUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files
    if (!files || files.length === 0) return

    setAttachmentError(null)
    setUploadingAttachment(true)
    try {
      const uploaded: string[] = []
      for (const file of Array.from(files)) {
        if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
          setAttachmentError("Only PDF files can be attached.")
          continue
        }
        const url = await uploadFile(file, "finance/bills")
        uploaded.push(url)
      }
      if (uploaded.length > 0) {
        setAttachments((prev) => [...prev, ...uploaded])
      }
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : "Failed to upload attachment.")
    } finally {
      setUploadingAttachment(false)
      event.target.value = ""
    }
  }

  const handleRemoveAttachment = (index: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index))
  }

  const attachmentFileName = (url: string) => {
    try {
      const path = url.split("?")[0]
      const name = decodeURIComponent(path.split("/").pop() || "")
      return name || "Attachment.pdf"
    } catch {
      return "Attachment.pdf"
    }
  }

  const handleSubmit = () => {
    if (!formData.supplierId) {
      alert("Please select a supplier")
      return
    }

    if (lineItems.length === 0) {
      alert("Please add at least one item")
      return
    }

    const calculatedTotals = calculateTotals()
    const billNumber = bill?.billNumber || `BILL-${Date.now()}`

    onSave({
      billNumber,
      supplierId: formData.supplierId,
      supplierName: formData.supplierName,
      reference: formData.reference,
      description: formData.description,
      lineItems: lineItems.map(calculateLineItem),
      subtotal: calculatedTotals.subtotal,
      taxAmount: calculatedTotals.taxAmount,
      totalAmount: calculatedTotals.totalAmount,
      balance_due: calculatedTotals.totalAmount,
      balanceDue: calculatedTotals.totalAmount,
      currency: formData.currency,
      status: bill?.status || "pending",
      receiveDate: formData.receiveDate,
      dueDate: formData.dueDate,
      purchaseOrderNumber: formData.purchaseOrderNumber,
      recurringSchedule: formData.isRecurring ? recurringSchedule || defaultRecurringSchedule(formData.dueDate) : undefined,
      attachments,
      createdAt: bill?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
  }

  useImperativeHandle(ref, () => ({ submit: handleSubmit }), [handleSubmit])

  const isReadOnly = mode === "view"
  const currencySymbol = currencies.find((currency) => currency.code === formData.currency)?.symbol || formData.currency
  const money = (value: number) =>
    `${currencySymbol}${value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  return (
    <Box sx={{ width: "100%" }}>
      <Grid container spacing={2.5}>
        <Grid item xs={12} sm={4}>
          <TextField
            fullWidth
            label="Reference"
            value={formData.reference}
            onChange={(e) => handleChange("reference", e.target.value)}
            disabled={isReadOnly}
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField
            fullWidth
            label="Order No"
            value={formData.purchaseOrderNumber}
            onChange={(e) => handleChange("purchaseOrderNumber", e.target.value)}
            disabled={isReadOnly}
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <FormControl fullWidth disabled={isReadOnly}>
            <InputLabel>Currency</InputLabel>
            <Select
              value={formData.currency}
              onChange={(e) => handleChange("currency", e.target.value)}
              label="Currency"
            >
              {currencies.map((curr) => (
                <MenuItem key={curr.code} value={curr.code}>
                  {curr.symbol} {curr.code} - {curr.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>

        <Grid item xs={12} md={5}>
          <Autocomplete
            options={suppliers}
            getOptionLabel={(option) => option.name || option.id}
            value={selectedSupplier}
            onChange={(_, newValue) => {
              setSelectedSupplier(newValue)
              handleChange("supplierId", newValue?.id || "")
            }}
            disabled={isReadOnly}
            renderInput={(params) => <TextField {...params} label="Supplier" required />}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={2.5}>
          <DateSelectField
            label="Receive Date"
            value={dateStringToDate(formData.receiveDate)}
            onChange={(date) => {
              const nextDate = dateToDateString(date)
              handleChange("receiveDate", nextDate)
              if (!bill) {
                const dueDate = date || new Date()
                dueDate.setDate(dueDate.getDate() + 30)
                handleChange("dueDate", dateToDateString(dueDate))
              }
            }}
            required
            disabled={isReadOnly}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={2.5}>
          <DateSelectField
            label="Due Date"
            value={dateStringToDate(formData.dueDate)}
            onChange={(date) => handleChange("dueDate", dateToDateString(date))}
            required
            disabled={isReadOnly}
          />
        </Grid>
        <Grid item xs={12} md={2}>
          <Box sx={{ height: "100%", display: "flex", alignItems: "center" }}>
            <FormControlLabel
              control={
                <Checkbox
                  checked={formData.isRecurring}
                  onChange={(e) => handleChange("isRecurring", e.target.checked)}
                  disabled={isReadOnly}
                />
              }
              label="Recurring Bill"
            />
          </Box>
        </Grid>

        <Grid item xs={12}>
          <TextField
            fullWidth
            label="Description"
            multiline
            rows={3}
            value={formData.description}
            onChange={(e) => handleChange("description", e.target.value)}
            disabled={isReadOnly}
          />
        </Grid>
      </Grid>

      <Box sx={{ mt: 3 }}>
        {lineItems.length > 0 && (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell align="center">Description</TableCell>
                  <TableCell align="center">Account</TableCell>
                  <TableCell align="center">Qty</TableCell>
                  <TableCell align="center">Unit Price</TableCell>
                  <TableCell align="center">Tax Rate</TableCell>
                  <TableCell align="center">Tax</TableCell>
                  <TableCell align="center">Total</TableCell>
                  {!isReadOnly && <TableCell align="center">Actions</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {lineItems.map((item, index) => (
                  <TableRow key={item.id}>
                    <TableCell align="center">
                      <TextField
                        fullWidth
                        size="small"
                        value={item.description}
                        onChange={(e) => handleUpdateLineItem(index, "description", e.target.value)}
                        disabled={isReadOnly}
                      />
                    </TableCell>
                    <TableCell align="center">
                      <FormControl size="small" fullWidth>
                        <Select
                          value={item.accountId || ""}
                          onChange={(e) => handleUpdateLineItem(index, "accountId", e.target.value)}
                          disabled={isReadOnly}
                        >
                          {accounts.map((acc) => (
                            <MenuItem key={acc.id} value={acc.id}>
                              {acc.code} - {acc.name}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    </TableCell>
                    <TableCell align="center">
                      <TextField
                        size="small"
                        type="number"
                        fullWidth
                        value={numberFieldValue(item.quantity)}
                        onChange={(e) => handleUpdateLineItem(index, "quantity", blankNumberValue(e.target.value))}
                        disabled={isReadOnly}
                        inputProps={{ min: 0, step: 0.01, style: { textAlign: 'center' } }}
                      />
                    </TableCell>
                    <TableCell align="center">
                      <TextField
                        size="small"
                        type="number"
                        fullWidth
                        value={numberFieldValue(item.unitPrice)}
                        onChange={(e) => handleUpdateLineItem(index, "unitPrice", blankNumberValue(e.target.value))}
                        disabled={isReadOnly}
                        inputProps={{ min: 0, step: 0.01, style: { textAlign: 'center' } }}
                        InputProps={{
                          startAdornment: <InputAdornment position="start">{currencySymbol}</InputAdornment>,
                        }}
                      />
                    </TableCell>
                    <TableCell align="center">
                      <FormControl size="small" fullWidth>
                        <Select
                          value={item.taxRate}
                          onChange={(e) => handleUpdateLineItem(index, "taxRate", parseFloat(String(e.target.value)) || 0)}
                          disabled={isReadOnly}
                        >
                          {taxRates.map((tax) => (
                            <MenuItem key={tax.id} value={tax.rate}>
                              {tax.name} ({tax.rate}%)
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    </TableCell>
                    <TableCell align="center">{money(calculateLineItem(item).taxAmount)}</TableCell>
                    <TableCell align="center" sx={{ fontWeight: 500 }}>
                      {money(calculateLineItem(item).lineTotal)}
                    </TableCell>
                    {!isReadOnly && (
                      <TableCell align="center">
                        <IconButton size="small" onClick={() => handleRemoveLineItem(index)} color="error">
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}

        {!isReadOnly && (
          <Box sx={{ display: "flex", justifyContent: "center", mt: 2 }}>
            <Button startIcon={<AddIcon />} onClick={handleAddLineItem} variant="outlined" size="small">
              Add Item
            </Button>
          </Box>
        )}
      </Box>

      <Box
        sx={{
          mt: 3,
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" },
          gap: 2,
        }}
      >
        <Box sx={summaryCardSx("primary")}>
          <Typography variant="subtitle2" sx={summaryLabelSx}>Subtotal</Typography>
          <Typography variant="h5" sx={summaryValueSx("primary")}>{money(totals.subtotal)}</Typography>
        </Box>
        <Box sx={summaryCardSx("info")}>
          <Typography variant="subtitle2" sx={summaryLabelSx}>Tax</Typography>
          <Typography variant="h5" sx={summaryValueSx("info")}>{money(totals.taxAmount)}</Typography>
        </Box>
        <Box sx={summaryCardSx("warning")}>
          <Typography variant="subtitle2" sx={summaryLabelSx}>Total</Typography>
          <Typography variant="h4" sx={summaryValueSx("warning")}>{money(totals.totalAmount)}</Typography>
        </Box>
      </Box>

      <Box sx={{ mt: 3 }}>
        {attachmentError && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setAttachmentError(null)}>
            {attachmentError}
          </Alert>
        )}

        {attachments.length > 0 && (
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "center", mb: 2 }}>
            {attachments.map((url, index) => (
              <Chip
                key={`${url}-${index}`}
                icon={<PictureAsPdfIcon />}
                label={
                  <Link
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    underline="hover"
                    color="inherit"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {attachmentFileName(url)}
                  </Link>
                }
                onDelete={isReadOnly ? undefined : () => handleRemoveAttachment(index)}
                variant="outlined"
                sx={{ maxWidth: 280 }}
              />
            ))}
          </Box>
        )}

        {!isReadOnly && (
          <Box sx={{ display: "flex", justifyContent: "center" }}>
            <input
              accept="application/pdf,.pdf"
              style={{ display: "none" }}
              id="bill-pdf-upload"
              type="file"
              multiple
              onChange={handleAttachmentUpload}
              disabled={uploadingAttachment}
            />
            <label htmlFor="bill-pdf-upload">
              <Button
                variant="outlined"
                component="span"
                startIcon={uploadingAttachment ? <CircularProgress size={16} /> : <CloudUploadIcon />}
                disabled={uploadingAttachment}
              >
                {uploadingAttachment ? "Uploading..." : "Attach PDF"}
              </Button>
            </label>
          </Box>
        )}
      </Box>

      {bill && (
        <Box sx={{ mt: 3, display: "flex", gap: 2, alignItems: "center", flexWrap: "wrap" }}>
          {bill.balance_due !== undefined && bill.balance_due > 0 && (
            <Box>
              <Typography variant="caption" color="text.secondary">Balance Due</Typography>
              <Typography variant="body1" fontWeight="bold" color="error.main">
                {money(bill.balance_due)}
              </Typography>
            </Box>
          )}
        </Box>
      )}
    </Box>
  )
})

BillCRUDForm.displayName = "BillCRUDForm"

export default BillCRUDForm
