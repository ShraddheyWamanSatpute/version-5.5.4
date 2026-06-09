"use client"

import { themeConfig } from "../../../../theme/AppTheme"
import { alpha } from "@mui/material/styles"
import React, { useImperativeHandle, useState, useEffect } from "react"
import {
  Autocomplete,
  Box,
  Button,
  FormControl,
  Grid,
  IconButton,
  InputAdornment,
  InputLabel,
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
  Delete as DeleteIcon,
} from "@mui/icons-material"
import type { Invoice, InvoiceLineItem, Contact } from "../../../../backend/interfaces/Finance"
import { useFinance } from "../../../../backend/context/FinanceContext"
import DateSelectField from "../../reusable/DateSelectField"
import { blankNumberValue, dateStringToDate, dateToDateString, numberFieldValue } from "../../../pages/finance/financeUi"

const summaryCardSx = (paletteKey: "primary" | "success" | "warning" | "info") => ({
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

const summaryValueSx = (paletteKey: "primary" | "success" | "warning" | "info") => ({
  mt: 0.75,
  color: `${paletteKey}.dark`,
  fontWeight: 800,
  lineHeight: 1.05,
})

interface InvoiceFormProps {
  invoice?: Invoice | null
  mode?: "create" | "edit" | "view"
  onSave: (invoice: Partial<Invoice>) => void
}

export interface InvoiceFormHandle {
  submit: () => void
}

const InvoiceForm = React.forwardRef<InvoiceFormHandle, InvoiceFormProps>(({ invoice, mode = "create", onSave }, ref) => {
  const { state: financeState } = useFinance()

  const [formData, setFormData] = useState({
    customerId: "",
    issueDate: new Date().toISOString().split("T")[0],
    dueDate: "",
    paymentTerms: 30,
    currency: "GBP",
    exchangeRate: 1,
    reference: "",
    description: "",
    notes: "",
    terms: "",
    status: "draft" as Invoice["status"],
    discountPercentage: 0,
    discountAmount: 0,
  })

  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([])
  const [selectedCustomer, setSelectedCustomer] = useState<Contact | null>(null)

  useEffect(() => {
    if (invoice) {
      setFormData({
        customerId: invoice.customerId || "",
        issueDate: invoice.issueDate || new Date().toISOString().split("T")[0],
        dueDate: invoice.dueDate || "",
        paymentTerms: invoice.paymentTerms || 30,
        currency: invoice.currency || "GBP",
        exchangeRate: invoice.exchangeRate || invoice.exchange_rate || 1,
        reference: invoice.reference || "",
        description: invoice.description || "",
        notes: invoice.notes || "",
        terms: invoice.terms || "",
        status: invoice.status || "draft",
        discountPercentage: invoice.discountPercentage || 0,
        discountAmount: invoice.discountAmount || 0,
      })
      setLineItems(invoice.lineItems || [])
      const customer = financeState.contacts?.find((c) => c.id === invoice.customerId)
      setSelectedCustomer(customer || null)
    } else {
      const defaultDueDate = new Date()
      defaultDueDate.setDate(defaultDueDate.getDate() + 30)
      setFormData((prev) => ({
        ...prev,
        dueDate: defaultDueDate.toISOString().split("T")[0],
      }))
      setLineItems([])
      setSelectedCustomer(null)
    }
  }, [invoice, financeState.contacts])

  useEffect(() => {
    if (!invoice && formData.issueDate && formData.paymentTerms) {
      const dueDate = new Date(formData.issueDate)
      dueDate.setDate(dueDate.getDate() + formData.paymentTerms)
      setFormData((prev) => ({
        ...prev,
        dueDate: dueDate.toISOString().split("T")[0],
      }))
    }
  }, [formData.issueDate, formData.paymentTerms, invoice])

  const customers = financeState.contacts?.filter((c) => c.type === "customer" || c.type === "both") || []
  const accounts = financeState.accounts?.filter((a) => a.type === "revenue" || a.subType === "revenue") || []
  const taxRates = financeState.taxRates?.length > 0 ? financeState.taxRates : [
    { id: "vat_standard", name: "Standard VAT", rate: 20, type: "VAT" as const, isActive: true },
    { id: "vat_reduced", name: "Reduced VAT", rate: 5, type: "VAT" as const, isActive: true },
    { id: "vat_zero", name: "Zero VAT", rate: 0, type: "VAT" as const, isActive: true },
  ]
  const currencies = financeState.currencies?.length > 0 ? financeState.currencies : [
    { code: "GBP", name: "British Pound", symbol: "£", rate: 1, isBase: true, lastUpdated: new Date().toISOString(), status: "active" as const },
  ]

  const calculateLineItem = (item: InvoiceLineItem): InvoiceLineItem => {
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

    const discountAmount = formData.discountPercentage
      ? subtotal * (formData.discountPercentage / 100)
      : formData.discountAmount || 0
    const discountedSubtotal = Math.max(0, subtotal - discountAmount)

    return {
      subtotal,
      discountAmount,
      discountedSubtotal,
      taxAmount,
      totalAmount: discountedSubtotal + taxAmount,
    }
  }

  const totals = calculateTotals()

  const handleChange = (field: string, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }))

    if (field === "customerId") {
      const customer = financeState.contacts?.find((c) => c.id === value && (c.type === "customer" || c.type === "both"))
      setSelectedCustomer(customer || null)
      if (customer && !invoice) {
        setFormData((prev) => ({
          ...prev,
          customerId: value,
          paymentTerms: customer.paymentTerms || prev.paymentTerms,
          currency: customer.currency || prev.currency,
        }))
      }
    }
  }

  const handleAddLineItem = () => {
    const defaultAccountId = selectedCustomer?.defaultAccountId || accounts[0]?.id
    const defaultTaxRateId = selectedCustomer?.defaultTaxRateId || taxRates[0]?.id
    const defaultTaxRate = taxRates.find((tr) => tr.id === defaultTaxRateId) || taxRates[0]

    const newItem: InvoiceLineItem = {
      id: `line_${Date.now()}`,
      description: "",
      quantity: 1,
      unitPrice: 0,
      taxRate: defaultTaxRate?.rate || 20,
      taxRateId: defaultTaxRateId,
      taxAmount: 0,
      lineTotal: 0,
      accountId: defaultAccountId,
    }
    setLineItems((prev) => [...prev, newItem])
  }

  const handleUpdateLineItem = (index: number, field: keyof InvoiceLineItem, value: any) => {
    const updated = [...lineItems]
    updated[index] = calculateLineItem({ ...updated[index], [field]: value })
    setLineItems(updated)
  }

  const handleRemoveLineItem = (index: number) => {
    setLineItems((prev) => prev.filter((_, i) => i !== index))
  }

  const handleSave = () => {
    if (!formData.customerId) {
      alert("Please select a customer")
      return
    }

    if (lineItems.length === 0) {
      alert("Please add at least one item")
      return
    }

    const customer = financeState.contacts?.find((c) => c.id === formData.customerId)
    const invoiceData: Partial<Invoice> = {
      ...formData,
      customerId: formData.customerId,
      customerName: customer?.name || selectedCustomer?.name || "",
      customerEmail: customer?.email,
      customerAddress: customer?.address,
      lineItems: lineItems.map(calculateLineItem),
      subtotal: totals.discountedSubtotal,
      taxAmount: totals.taxAmount,
      totalAmount: totals.totalAmount,
      balance_due: totals.totalAmount,
      balanceDue: totals.totalAmount,
      exchange_rate: formData.exchangeRate,
      exchangeRate: formData.exchangeRate,
      discountAmount: totals.discountAmount,
      updatedAt: new Date().toISOString(),
    }

    onSave(invoiceData)
  }

  useImperativeHandle(ref, () => ({ submit: handleSave }), [handleSave])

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
          <Autocomplete
            options={customers}
            getOptionLabel={(option) => option.name || option.id}
            value={selectedCustomer}
            onChange={(_, newValue) => {
              setSelectedCustomer(newValue)
              handleChange("customerId", newValue?.id || "")
            }}
            disabled={isReadOnly}
            renderInput={(params) => <TextField {...params} label="Customer" required />}
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <FormControl fullWidth disabled={isReadOnly}>
            <InputLabel>Status</InputLabel>
            <Select
              value={formData.status}
              onChange={(e) => handleChange("status", e.target.value as Invoice["status"])}
              label="Status"
            >
              <MenuItem value="draft">Draft</MenuItem>
              <MenuItem value="sent">Sent</MenuItem>
              <MenuItem value="paid">Paid</MenuItem>
              <MenuItem value="overdue">Overdue</MenuItem>
              <MenuItem value="cancelled">Cancelled</MenuItem>
            </Select>
          </FormControl>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <DateSelectField
            label="Issue Date"
            value={dateStringToDate(formData.issueDate)}
            onChange={(date) => handleChange("issueDate", dateToDateString(date))}
            required
            disabled={isReadOnly}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <DateSelectField
            label="Due Date"
            value={dateStringToDate(formData.dueDate)}
            onChange={(date) => handleChange("dueDate", dateToDateString(date))}
            required
            disabled={isReadOnly}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <TextField
            fullWidth
            label="Payment Terms"
            type="number"
            value={numberFieldValue(formData.paymentTerms)}
            onChange={(e) => handleChange("paymentTerms", blankNumberValue(e.target.value))}
            disabled={isReadOnly}
            inputProps={{ min: 0 }}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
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

        <Grid item xs={12}>
          <TextField
            fullWidth
            label="Description"
            value={formData.description}
            onChange={(e) => handleChange("description", e.target.value)}
            multiline
            rows={3}
            disabled={isReadOnly}
          />
        </Grid>

        <Grid item xs={12} sm={6}>
          <TextField
            fullWidth
            label="Notes"
            value={formData.notes}
            onChange={(e) => handleChange("notes", e.target.value)}
            multiline
            rows={3}
            disabled={isReadOnly}
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField
            fullWidth
            label="Terms"
            value={formData.terms}
            onChange={(e) => handleChange("terms", e.target.value)}
            multiline
            rows={3}
            disabled={isReadOnly}
          />
        </Grid>

        <Grid item xs={12} sm={6}>
          <TextField
            fullWidth
            label="Discount Percentage"
            type="number"
            value={numberFieldValue(formData.discountPercentage)}
            onChange={(e) => {
              handleChange("discountPercentage", blankNumberValue(e.target.value))
              handleChange("discountAmount", 0)
            }}
            disabled={isReadOnly}
            inputProps={{ min: 0, max: 100, step: 0.01 }}
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField
            fullWidth
            label="Discount Amount"
            type="number"
            value={numberFieldValue(formData.discountAmount)}
            onChange={(e) => {
              handleChange("discountAmount", blankNumberValue(e.target.value))
              handleChange("discountPercentage", 0)
            }}
            disabled={isReadOnly}
            inputProps={{ min: 0, step: 0.01 }}
            InputProps={{
              startAdornment: <InputAdornment position="start">{currencySymbol}</InputAdornment>,
            }}
          />
        </Grid>

        {formData.currency !== "GBP" && (
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              label="Exchange Rate"
              type="number"
              value={numberFieldValue(formData.exchangeRate)}
              onChange={(e) => handleChange("exchangeRate", blankNumberValue(e.target.value, 1))}
              disabled={isReadOnly}
              inputProps={{ step: 0.0001, min: 0 }}
            />
          </Grid>
        )}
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
                  <TableRow key={item.id || index}>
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
                          onChange={(e) => {
                            const rate = parseFloat(String(e.target.value)) || 0
                            const taxRate = taxRates.find((tr) => tr.rate === rate)
                            handleUpdateLineItem(index, "taxRate", rate)
                            if (taxRate) handleUpdateLineItem(index, "taxRateId", taxRate.id)
                          }}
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
          gridTemplateColumns: { xs: "1fr", sm: "repeat(4, minmax(0, 1fr))" },
          gap: 2,
        }}
      >
        <Box
          sx={summaryCardSx("primary")}
        >
          <Typography variant="subtitle2" sx={summaryLabelSx}>
            Subtotal
          </Typography>
          <Typography variant="h5" sx={summaryValueSx("primary")}>
            {money(totals.subtotal)}
          </Typography>
        </Box>
        <Box
          sx={summaryCardSx("success")}
        >
          <Typography variant="subtitle2" sx={summaryLabelSx}>
            Discount
          </Typography>
          <Typography variant="h5" sx={summaryValueSx("success")}>
            {money(totals.discountAmount)}
          </Typography>
        </Box>
        <Box
          sx={summaryCardSx("info")}
        >
          <Typography variant="subtitle2" sx={summaryLabelSx}>
            Tax
          </Typography>
          <Typography variant="h5" sx={summaryValueSx("info")}>
            {money(totals.taxAmount)}
          </Typography>
        </Box>
        <Box
          sx={summaryCardSx("warning")}
        >
          <Typography variant="subtitle2" sx={summaryLabelSx}>
            Total
          </Typography>
          <Typography variant="h4" sx={summaryValueSx("warning")}>
            {money(totals.totalAmount)}
          </Typography>
        </Box>
      </Box>

    </Box>
  )
})

InvoiceForm.displayName = "InvoiceForm"

export default InvoiceForm
