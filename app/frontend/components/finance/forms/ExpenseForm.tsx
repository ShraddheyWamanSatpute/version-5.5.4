"use client"

import { themeConfig } from "../../../../theme/AppTheme"
import { alpha } from "@mui/material/styles"
import React, { useImperativeHandle, useState, useEffect } from "react"
import {
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  FormControl,
  FormControlLabel,
  Grid,
  InputAdornment,
  InputLabel,
  MenuItem,
  Select,
  TextField,
  Typography,
} from "@mui/material"
import { CloudUpload } from "@mui/icons-material"
import type { Expense, Contact } from "../../../../backend/interfaces/Finance"
import { useFinance } from "../../../../backend/context/FinanceContext"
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

interface ExpenseFormProps {
  expense?: Expense | null
  mode?: "create" | "edit" | "view"
  onSave: (expense: Partial<Expense>) => void
}

export interface ExpenseFormHandle {
  submit: () => void
}

const ExpenseForm = React.forwardRef<ExpenseFormHandle, ExpenseFormProps>(({ expense, mode = "create", onSave }, ref) => {
  const { state: financeState } = useFinance()
  const isReadOnly = mode === "view"

  const [formData, setFormData] = useState({
    employee: "",
    employee_id: "",
    description: "",
    amount: 0,
    currency: "GBP",
    category: "",
    account_id: "",
    tax_rate_id: "",
    tax_included: false,
    is_taxable: true,
    status: "pending" as Expense["status"],
    expenseDate: new Date().toISOString().split("T")[0],
    submitDate: new Date().toISOString().split("T")[0],
    department: "",
    payment_method: "card" as Expense["payment_method"],
    mileage: {
      distance: 0,
      rate: 0.45,
      total: 0,
    },
    receipt_urls: [] as string[],
    notes: "",
    project_code: "",
    client_name: "",
  })

  const [receiptFiles, setReceiptFiles] = useState<File[]>([])
  const [expenseType, setExpenseType] = useState<"standard" | "mileage">("standard")
  const [selectedEmployee, setSelectedEmployee] = useState<Contact | null>(null)

  useEffect(() => {
    if (expense) {
      setFormData({
        employee: expense.employee || "",
        employee_id: expense.employee_id || "",
        description: expense.description || "",
        amount: expense.amount || 0,
        currency: expense.currency || "GBP",
        category: expense.category || "",
        account_id: expense.account_id || "",
        tax_rate_id: expense.tax_rate_id || "",
        tax_included: expense.tax_included || false,
        is_taxable: expense.is_taxable !== undefined ? expense.is_taxable : true,
        status: expense.status || "pending",
        expenseDate: expense.expenseDate || expense.submitDate || new Date().toISOString().split("T")[0],
        submitDate: expense.submitDate || new Date().toISOString().split("T")[0],
        department: expense.department || "",
        payment_method: expense.payment_method || "card",
        mileage: expense.mileage || { distance: 0, rate: 0.45, total: 0 },
        receipt_urls: expense.receipt_urls || [],
        notes: expense.notes || "",
        project_code: expense.project_code || "",
        client_name: expense.client_name || "",
      })
      setExpenseType(expense.mileage && expense.mileage.distance > 0 ? "mileage" : "standard")
      const employee = financeState.contacts.find((c) => c.id === expense.employee_id || c.name === expense.employee)
      setSelectedEmployee(employee || null)
    } else {
      setSelectedEmployee(null)
      setReceiptFiles([])
      setExpenseType("standard")
    }
  }, [expense, financeState.contacts])

  const employees = financeState.contacts.filter((c) =>
    (c.type === "employee" || c.type === "both") &&
    !c.isArchived &&
    c.isActive !== false
  )
  const expenseAccounts = financeState.accounts.filter((a) => a.type === "expense" || a.subType === "expense")
  const taxRates = financeState.taxRates.length > 0 ? financeState.taxRates : [
    { id: "vat_standard", name: "Standard VAT", rate: 20, type: "VAT" as const, isActive: true },
    { id: "vat_reduced", name: "Reduced VAT", rate: 5, type: "VAT" as const, isActive: true },
    { id: "vat_zero", name: "Zero VAT", rate: 0, type: "VAT" as const, isActive: true },
  ]
  const currencies = financeState.currencies?.length > 0 ? financeState.currencies : [
    { code: "GBP", name: "British Pound", symbol: "£", rate: 1, isBase: true, lastUpdated: new Date().toISOString(), status: "active" as const },
  ]

  const categories = [
    "Food & Beverage Supplies",
    "Utilities",
    "Fuel",
    "Maintenance",
    "Marketing",
    "Travel",
    "Office Supplies",
    "Equipment",
    "Professional Services",
    "Mileage",
    "Accommodation",
    "Meals & Entertainment",
    "Other",
  ]

  const currencySymbol = currencies.find((currency) => currency.code === formData.currency)?.symbol || formData.currency
  const money = (value: number) =>
    `${currencySymbol}${value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  useEffect(() => {
    if (expenseType !== "mileage") return
    const total = formData.mileage.distance * formData.mileage.rate
    setFormData((prev) => ({
      ...prev,
      mileage: { ...prev.mileage, total },
      amount: total,
    }))
  }, [formData.mileage.distance, formData.mileage.rate, expenseType])

  const handleReceiptUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files
    if (!files) return
    const newFiles = Array.from(files)
    setReceiptFiles((prev) => [...prev, ...newFiles])
    const newUrls = newFiles.map((file) => `receipts/${Date.now()}_${file.name}`)
    setFormData((prev) => ({
      ...prev,
      receipt_urls: [...(prev.receipt_urls || []), ...newUrls],
    }))
  }

  const handleRemoveReceipt = (index: number) => {
    setReceiptFiles((prev) => prev.filter((_, i) => i !== index))
    setFormData((prev) => ({
      ...prev,
      receipt_urls: prev.receipt_urls?.filter((_, i) => i !== index) || [],
    }))
  }

  const calculateTax = () => {
    if (!formData.is_taxable || !formData.tax_rate_id) return 0
    const taxRate = taxRates.find((tr) => tr.id === formData.tax_rate_id)
    if (!taxRate) return 0
    if (formData.tax_included) {
      return formData.amount - formData.amount / (1 + taxRate.rate / 100)
    }
    return formData.amount * (taxRate.rate / 100)
  }

  const taxAmount = calculateTax()
  const totalAmount = formData.tax_included ? formData.amount : formData.amount + taxAmount

  const handleSave = () => {
    if (!formData.employee && !formData.employee_id) {
      alert("Please select an employee")
      return
    }

    if (!formData.description) {
      alert("Please provide a description")
      return
    }

    if (formData.amount <= 0) {
      alert("Amount must be greater than zero")
      return
    }

    if (!formData.category) {
      alert("Please select a category")
      return
    }

    if (!formData.account_id) {
      alert("Please select an expense account")
      return
    }

    onSave({
      ...formData,
      employee: selectedEmployee?.name || formData.employee,
      employee_id: selectedEmployee?.id || formData.employee_id,
      receiptAttached: (formData.receipt_urls?.length || 0) > 0,
      tax_amount: taxAmount,
      status: formData.status,
    })
  }

  useImperativeHandle(ref, () => ({ submit: handleSave }), [handleSave])

  return (
    <Box sx={{ width: "100%" }}>
      <Grid container spacing={2.5}>
        {/* Row 1: Type, Category, Status */}
        <Grid item xs={12} sm={4}>
          <FormControl fullWidth disabled={isReadOnly}>
            <InputLabel>Type</InputLabel>
            <Select
              value={expenseType}
              onChange={(e) => setExpenseType(e.target.value as "standard" | "mileage")}
              label="Type"
            >
              <MenuItem value="standard">Standard Expense</MenuItem>
              <MenuItem value="mileage">Mileage Claim</MenuItem>
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} sm={4}>
          <FormControl fullWidth required disabled={isReadOnly}>
            <InputLabel>Category</InputLabel>
            <Select
              value={formData.category}
              onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              label="Category"
            >
              {categories.map((cat) => (
                <MenuItem key={cat} value={cat}>
                  {cat}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} sm={4}>
          <FormControl fullWidth disabled={isReadOnly}>
            <InputLabel>Status</InputLabel>
            <Select
              value={formData.status}
              onChange={(e) => setFormData({ ...formData, status: e.target.value as Expense["status"] })}
              label="Status"
            >
              <MenuItem value="pending">Pending</MenuItem>
              <MenuItem value="approved">Approved</MenuItem>
              <MenuItem value="reimbursed">Reimbursed</MenuItem>
              <MenuItem value="rejected">Rejected</MenuItem>
            </Select>
          </FormControl>
        </Grid>

        {/* Row 2: Employee, Expense Date, Submit Date */}
        <Grid item xs={12} sm={4}>
          <Autocomplete
            options={employees}
            getOptionLabel={(option) => option.name || option.id}
            value={selectedEmployee}
            onChange={(_, newValue) => {
              setSelectedEmployee(newValue)
              setFormData((prev) => ({
                ...prev,
                employee: newValue?.name || "",
                employee_id: newValue?.id || "",
              }))
            }}
            disabled={isReadOnly}
            renderInput={(params) => <TextField {...params} label="Employee" required />}
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <DateSelectField
            label="Expense Date"
            value={dateStringToDate(formData.expenseDate)}
            onChange={(date) => setFormData({ ...formData, expenseDate: dateToDateString(date) })}
            required
            disabled={isReadOnly}
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <DateSelectField
            label="Submit Date"
            value={dateStringToDate(formData.submitDate)}
            onChange={(date) => setFormData({ ...formData, submitDate: dateToDateString(date) })}
            required
            disabled={isReadOnly}
          />
        </Grid>

        {/* Row 3: Payment Method, Currency, Expense Account */}
        <Grid item xs={12} sm={4}>
          <FormControl fullWidth disabled={isReadOnly}>
            <InputLabel>Payment Method</InputLabel>
            <Select
              value={formData.payment_method}
              onChange={(e) => setFormData({ ...formData, payment_method: e.target.value as Expense["payment_method"] })}
              label="Payment Method"
            >
              <MenuItem value="cash">Cash</MenuItem>
              <MenuItem value="card">Personal Card</MenuItem>
              <MenuItem value="company_card">Company Card</MenuItem>
              <MenuItem value="bank_transfer">Bank Transfer</MenuItem>
              <MenuItem value="reimbursement">Reimbursement</MenuItem>
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} sm={4}>
          <FormControl fullWidth disabled={isReadOnly}>
            <InputLabel>Currency</InputLabel>
            <Select
              value={formData.currency}
              onChange={(e) => setFormData({ ...formData, currency: e.target.value })}
              label="Currency"
            >
              {currencies.map((currency) => (
                <MenuItem key={currency.code} value={currency.code}>
                  {currency.symbol} {currency.code} - {currency.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} sm={4}>
          <FormControl fullWidth required disabled={isReadOnly}>
            <InputLabel>Expense Account</InputLabel>
            <Select
              value={formData.account_id}
              onChange={(e) => setFormData({ ...formData, account_id: e.target.value })}
              label="Expense Account"
            >
              {expenseAccounts.map((acc) => (
                <MenuItem key={acc.id} value={acc.id}>
                  {acc.code} - {acc.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>

        {/* Row 4: Amount, Taxable, Tax Included, Tax Rate */}
        {expenseType === "standard" ? (
          <Grid item xs={12} sm={6} md={3}>
            <TextField
              fullWidth
              label="Amount"
              type="number"
              value={numberFieldValue(formData.amount)}
              onChange={(e) => setFormData({ ...formData, amount: blankNumberValue(e.target.value) })}
              required
              disabled={isReadOnly}
              inputProps={{ min: 0, step: 0.01 }}
              InputProps={{
                startAdornment: <InputAdornment position="start">{currencySymbol}</InputAdornment>,
              }}
            />
          </Grid>
        ) : (
          <>
            <Grid item xs={12} sm={6} md={3}>
              <TextField
                fullWidth
                label="Distance (Miles)"
                type="number"
                value={numberFieldValue(formData.mileage.distance)}
                onChange={(e) => {
                  const distance = blankNumberValue(e.target.value)
                  setFormData((prev) => ({ ...prev, mileage: { ...prev.mileage, distance } }))
                }}
                disabled={isReadOnly}
                inputProps={{ min: 0, step: 0.1 }}
              />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <TextField
                fullWidth
                label="Rate Per Mile"
                type="number"
                value={numberFieldValue(formData.mileage.rate)}
                onChange={(e) => {
                  const rate = blankNumberValue(e.target.value)
                  setFormData((prev) => ({ ...prev, mileage: { ...prev.mileage, rate } }))
                }}
                disabled={isReadOnly}
                inputProps={{ min: 0, step: 0.01 }}
                InputProps={{
                  startAdornment: <InputAdornment position="start">{currencySymbol}</InputAdornment>,
                }}
              />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <TextField fullWidth label="Mileage Claim" value={money(formData.mileage.total)} disabled />
            </Grid>
          </>
        )}
        <Grid item xs={12} sm={3}>
          <FormControl fullWidth disabled={isReadOnly || !formData.is_taxable}>
            <InputLabel>Tax Rate</InputLabel>
            <Select
              value={formData.tax_rate_id}
              onChange={(e) => setFormData({ ...formData, tax_rate_id: e.target.value })}
              label="Tax Rate"
            >
              <MenuItem value="">No Tax</MenuItem>
              {taxRates.map((tr) => (
                <MenuItem key={tr.id} value={tr.id}>
                  {tr.name} ({tr.rate}%)
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={6} sm={3} sx={{ display: "flex", justifyContent: "center", alignItems: "center" }}>
          <FormControlLabel
            sx={{ m: 0 }}
            control={
              <Checkbox
                checked={formData.is_taxable}
                onChange={(e) => setFormData({ ...formData, is_taxable: e.target.checked })}
                disabled={isReadOnly}
              />
            }
            label="Taxable"
          />
        </Grid>
        <Grid item xs={6} sm={3} sx={{ display: "flex", justifyContent: "center", alignItems: "center" }}>
          <FormControlLabel
            sx={{ m: 0 }}
            control={
              <Checkbox
                checked={formData.tax_included}
                onChange={(e) => setFormData({ ...formData, tax_included: e.target.checked })}
                disabled={isReadOnly || !formData.is_taxable}
              />
            }
            label="Tax Included"
          />
        </Grid>

        {/* Row 5: Description */}
        <Grid item xs={12}>
          <TextField
            fullWidth
            label="Description"
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            required
            multiline
            rows={3}
            disabled={isReadOnly}
          />
        </Grid>

        {/* Row 6: Notes */}
        <Grid item xs={12}>
          <TextField
            fullWidth
            label="Notes"
            value={formData.notes}
            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
            multiline
            rows={3}
            disabled={isReadOnly}
          />
        </Grid>

        {/* Row 7: Upload Receipt */}
        <Grid item xs={12}>
          {formData.receipt_urls && formData.receipt_urls.length > 0 && (
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", justifyContent: "center", mb: 2 }}>
              {formData.receipt_urls.map((url, index) => (
                <Chip
                  key={index}
                  label={url.split("/").pop() || `Receipt ${index + 1}`}
                  onDelete={isReadOnly ? undefined : () => handleRemoveReceipt(index)}
                  icon={<CloudUpload />}
                />
              ))}
            </Box>
          )}
          {!isReadOnly && (
            <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center" }}>
              <input
                accept="image/*,.pdf"
                style={{ display: "none" }}
                id="receipt-upload"
                type="file"
                multiple
                onChange={handleReceiptUpload}
              />
              <label htmlFor="receipt-upload">
                <Button variant="outlined" component="span" startIcon={<CloudUpload />} size="small">
                  Upload Receipt
                </Button>
              </label>
            </Box>
          )}
        </Grid>
      </Grid>

      <Box
        sx={{
          mt: 3,
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" },
          gap: 2,
        }}
      >
        <Box sx={summaryCardSx("primary")}>
          <Typography variant="subtitle2" sx={summaryLabelSx}>Amount</Typography>
          <Typography variant="h5" sx={summaryValueSx("primary")}>{money(formData.amount)}</Typography>
        </Box>
        <Box sx={summaryCardSx("info")}>
          <Typography variant="subtitle2" sx={summaryLabelSx}>Tax</Typography>
          <Typography variant="h5" sx={summaryValueSx("info")}>{money(taxAmount)}</Typography>
        </Box>
        <Box sx={summaryCardSx("warning")}>
          <Typography variant="subtitle2" sx={summaryLabelSx}>Total</Typography>
          <Typography variant="h4" sx={summaryValueSx("warning")}>{money(totalAmount)}</Typography>
        </Box>
      </Box>
    </Box>
  )
})

ExpenseForm.displayName = "ExpenseForm"

export default ExpenseForm
