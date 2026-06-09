"use client"

import React, { useCallback, useEffect, useImperativeHandle, useMemo, useState } from 'react'
import {
  Autocomplete,
  Box,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  Typography,
  Alert,
  Divider,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Button,
  Tooltip,
} from '@mui/material'
import { DatePicker } from '@mui/x-date-pickers/DatePicker'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns'
import { enGB } from "date-fns/locale"
import {
  ExpandMore as ExpandMoreIcon,
  Check as CheckIcon,
  AutoFixHigh as GenerateIcon,
} from '@mui/icons-material'
import { startOfDay, endOfDay } from 'date-fns'
import { useHR } from '../../../../backend/context/HRContext'
import { useCompany } from '../../../../backend/context/CompanyContext'
import {
  calculateEmployeePayroll,
  calculatePeriodNumber,
} from '../../../../backend/services/payroll/clientPayroll'
import type { Employee, Schedule } from '../../../../backend/interfaces/HRs'

type ShiftTypeValue = 'all' | 'regular' | 'holiday' | 'off' | 'training'

function normalizeShiftType(value: unknown): Exclude<ShiftTypeValue, 'all'> {
  const raw = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
  if (raw === 'holiday') return 'holiday'
  if (raw === 'off' || raw === 'day_off' || raw === 'dayoff') return 'off'
  if (raw === 'training') return 'training'
  return 'regular'
}

const SCHEDULE_STATUSES_FOR_PAYROLL = ['scheduled', 'confirmed', 'completed', 'draft', 'approved'] as const

function scheduleHours(schedule: Schedule): number {
  if (normalizeShiftType(schedule.shiftType) === 'off') return 0
  const startTime = new Date(`${schedule.date}T${schedule.startTime}`)
  const endTime = schedule.clockOutTime
    ? new Date(`${schedule.date}T${schedule.clockOutTime}`)
    : new Date(`${schedule.date}T${schedule.endTime}`)
  const grossHours = (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60)
  const breakHours = Math.max(0, Number(schedule.breakDuration ?? 0) / 60)
  const hours = grossHours - breakHours
  return Number.isFinite(hours) && hours > 0 ? hours : 0
}

function hoursFromSchedules(
  schedules: Schedule[],
  employeeId: string,
  startDate: Date,
  endDate: Date,
  shiftFilter: ShiftTypeValue,
) {
  const periodStart = startOfDay(startDate)
  const periodEnd = endOfDay(endDate)

  const employeeSchedules = schedules.filter((schedule) => {
    const scheduleDate = new Date(schedule.date)
    const shift = normalizeShiftType(schedule.shiftType)
    const matchesEmployee = schedule.employeeId === employeeId
    const matchesDateRange = scheduleDate >= periodStart && scheduleDate <= periodEnd
    const matchesStatus = SCHEDULE_STATUSES_FOR_PAYROLL.includes(
      schedule.status as (typeof SCHEDULE_STATUSES_FOR_PAYROLL)[number],
    )
    const matchesShift = shiftFilter === 'all' || shift === shiftFilter
    return matchesEmployee && matchesDateRange && matchesStatus && matchesShift && shift !== 'off'
  })

  let totalHours = 0
  let totalOvertimeHours = 0
  const dailyHours: Record<string, number> = {}

  employeeSchedules.forEach((schedule) => {
    const hours = scheduleHours(schedule)
    if (hours <= 0) return
    const dateKey = schedule.date
    dailyHours[dateKey] = (dailyHours[dateKey] || 0) + hours
    totalHours += hours
    if (dailyHours[dateKey] > 8) {
      const dayOt = dailyHours[dateKey] - 8
      totalOvertimeHours += dayOt
      totalHours -= dayOt
    }
  })

  return {
    totalHours: Math.round(Math.max(0, totalHours) * 100) / 100,
    totalOvertimeHours: Math.round(Math.max(0, totalOvertimeHours) * 100) / 100,
    scheduleCount: employeeSchedules.length,
  }
}

interface PayrollEntry {
  id?: string
  employeeId: string
  payPeriodStart: Date
  payPeriodEnd: Date
  regularHours: number
  overtimeHours: number
  regularRate: number
  overtimeRate: number
  bonuses?: number
  commission?: number
  troncPayment?: number
  holidayPay?: number
  otherPayments?: number
  grossPay: number
  taxDeductions: number
  niDeductions: number
  pensionDeductions: number
  studentLoanDeductions?: number
  otherDeductions: number
  netPay: number
  status: 'draft' | 'approved' | 'paid'
  shiftType?: ShiftTypeValue
  payDate?: Date
  notes?: string
  // Calculation results
  taxCode?: string
  niCategory?: string
  calculationLog?: string[]
  ytdData?: unknown
}

type EmployeeOption = {
  id: string
  firstName?: string
  lastName?: string
  position?: string
  hourlyRate?: number
  salary?: number
  hoursPerWeek?: number
  paymentFrequency?: string
  nationalInsuranceNumber?: string
  taxCode?: string
  niCategory?: string
  studentLoanPlan?: string
  autoEnrolmentStatus?: string
}

interface PayrollCRUDFormProps {
  payrollEntry?: PayrollEntry | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: Record<string, unknown>) => void
  employees?: EmployeeOption[]
  /** Defaults for new records from payroll page date range (week/month/etc.). */
  defaultPayPeriod?: { start: Date; end: Date }
}

const numberNoSpinnersSx = {
  "& input[type=number]": { MozAppearance: "textfield" },
  "& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button": {
    WebkitAppearance: "none",
    margin: 0,
  },
} as const

function parseNumInput(value: string): number {
  const trimmed = value.trim()
  if (trimmed === "") return 0
  const n = parseFloat(trimmed)
  return Number.isFinite(n) ? n : 0
}

function numFieldValue(n: number | undefined | null): string {
  if (n == null || n === 0) return ""
  return String(n)
}

function toPascalLabel(value: string | undefined | null): string {
  const raw = String(value ?? "").trim()
  if (!raw || /^none$/i.test(raw)) return "None"
  return raw
    .replace(/[_-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ")
}

function formatMoney(amount: number): string {
  return `£${amount.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export interface PayrollCRUDFormHandle {
  submit: () => void
}

const PayrollCRUDForm = React.forwardRef<PayrollCRUDFormHandle, PayrollCRUDFormProps>(({
  payrollEntry,
  mode,
  onSave,
  employees: employeesProp,
  defaultPayPeriod,
}, ref) => {
  const { state: hrState } = useHR()
  const { state: companyState } = useCompany()
  
  // Use employees from props if provided, otherwise from hrState
  const employees = useMemo<EmployeeOption[]>(
    () => (employeesProp || (hrState.employees as EmployeeOption[]) || []) as EmployeeOption[],
    [employeesProp, hrState.employees],
  )
  const employeeOptionLabel = (emp: (typeof employees)[0]) =>
    `${emp.firstName || ""} ${emp.lastName || ""}`.trim() || String(emp.id || "")

  const [formData, setFormData] = useState<PayrollEntry>({
    employeeId: '',
    payPeriodStart: new Date(),
    payPeriodEnd: new Date(),
    regularHours: 0,
    overtimeHours: 0,
    regularRate: 0,
    overtimeRate: 0,
    bonuses: 0,
    commission: 0,
    troncPayment: 0,
    holidayPay: 0,
    otherPayments: 0,
    grossPay: 0,
    taxDeductions: 0,
    niDeductions: 0,
    pensionDeductions: 0,
    studentLoanDeductions: 0,
    otherDeductions: 0,
    netPay: 0,
    status: 'draft',
    shiftType: 'all',
    notes: '',
  })

  const [calculating, setCalculating] = useState(false)
  const [generatingFromSchedule, setGeneratingFromSchedule] = useState(false)
  const [scheduleGenerateMessage, setScheduleGenerateMessage] = useState<string | null>(null)
  const [calculationResult, setCalculationResult] = useState<Record<string, unknown> | null>(null)
  const [calculationError, setCalculationError] = useState<string | null>(null)

  // Update form data when payrollEntry prop changes (create = null entry → reset)
  useEffect(() => {
    if (payrollEntry) {
      setFormData({
        ...payrollEntry,
        shiftType: (payrollEntry.shiftType as ShiftTypeValue) || "all",
        payPeriodStart: new Date(payrollEntry.payPeriodStart as unknown as number),
        payPeriodEnd: new Date(payrollEntry.payPeriodEnd as unknown as number),
        payDate: payrollEntry.payDate ? new Date(payrollEntry.payDate as unknown as number) : undefined,
      })
      return
    }
    if (mode === "create") {
      const periodStart = defaultPayPeriod?.start ? new Date(defaultPayPeriod.start) : new Date()
      const periodEnd = defaultPayPeriod?.end ? new Date(defaultPayPeriod.end) : new Date()
      setFormData({
        employeeId: "",
        payPeriodStart: periodStart,
        payPeriodEnd: periodEnd,
        regularHours: 0,
        overtimeHours: 0,
        regularRate: 0,
        overtimeRate: 0,
        bonuses: 0,
        commission: 0,
        troncPayment: 0,
        holidayPay: 0,
        otherPayments: 0,
        grossPay: 0,
        taxDeductions: 0,
        niDeductions: 0,
        pensionDeductions: 0,
        studentLoanDeductions: 0,
        otherDeductions: 0,
        netPay: 0,
        status: "draft",
        shiftType: "all",
        notes: "",
      })
      setCalculationResult(null)
      setCalculationError(null)
      setScheduleGenerateMessage(null)
    }
  }, [payrollEntry, mode, defaultPayPeriod?.start, defaultPayPeriod?.end])

  const generateFromSchedule = useCallback(() => {
    if (!formData.employeeId) {
      setScheduleGenerateMessage("Select an employee first.")
      return
    }

    const employee = employees.find((e) => e.id === formData.employeeId)
    if (!employee) {
      setScheduleGenerateMessage("Employee not found.")
      return
    }

    setGeneratingFromSchedule(true)
    setScheduleGenerateMessage(null)

    try {
      const schedules = (hrState.schedules || []) as Schedule[]
      const { totalHours, totalOvertimeHours, scheduleCount } = hoursFromSchedules(
        schedules,
        formData.employeeId,
        formData.payPeriodStart,
        formData.payPeriodEnd,
        formData.shiftType || "all",
      )

      const rate =
        employee.hourlyRate ||
        ((employee.salary || 0) / 52 / ((employee.hoursPerWeek as number) || 40))

      setFormData((prev) => ({
        ...prev,
        regularHours: totalHours,
        overtimeHours: totalOvertimeHours,
        regularRate: rate,
        overtimeRate: rate * 1.5,
      }))

      if (scheduleCount === 0) {
        setScheduleGenerateMessage(
          "No matching shifts found for this employee, period, and shift type.",
        )
      } else {
        setScheduleGenerateMessage(
          `Loaded ${scheduleCount} shift${scheduleCount !== 1 ? "s" : ""}: ${totalHours} regular h, ${totalOvertimeHours} overtime h.`,
        )
      }
    } finally {
      setGeneratingFromSchedule(false)
    }
  }, [
    formData.employeeId,
    formData.payPeriodStart,
    formData.payPeriodEnd,
    formData.shiftType,
    employees,
    hrState.schedules,
  ])

  // Auto-calculate payroll using backend when relevant fields change
  useEffect(() => {
    const calculatePayroll = async () => {
      // Only calculate if we have required data
      if (!formData.employeeId) {
        return
      }

      const employee = employees?.find(emp => emp.id === formData.employeeId)
      if (!employee) return

      setCalculating(true)
      setCalculationError(null)

      try {
        // Calculate gross pay
        const regularPay = formData.regularHours * formData.regularRate
        const overtimePay = formData.overtimeHours * formData.overtimeRate
        const grossPay = regularPay + overtimePay

        // Determine period type from employee
        const periodType = employee.paymentFrequency || 'monthly'
        
        const periodNumber = calculatePeriodNumber(formData.payPeriodStart, periodType)

        const companyId = companyState.companyID || ''
        const siteId = companyState.selectedSiteID || ''

        const result = await calculateEmployeePayroll(
          companyId,
          siteId,
          formData.employeeId,
          {
            grossPay,
            payPeriodStart: formData.payPeriodStart.getTime(),
            payPeriodEnd: formData.payPeriodEnd.getTime(),
            periodNumber,
            periodType,
            bonuses: formData.bonuses || 0,
            commission: formData.commission || 0,
            troncPayment: formData.troncPayment || 0,
            holidayPay: formData.holidayPay || 0,
            otherPayments: formData.otherPayments || 0,
            regularHours: formData.regularHours,
            overtimeHours: formData.overtimeHours,
          },
          employee as Employee,
        )

        // Update form with calculated values
        setFormData(prev => ({
          ...prev,
          grossPay: result.grossPayBeforeDeductions,
          taxDeductions: result.taxCalculation.taxDueThisPeriod,
          niDeductions: result.niCalculation.employeeNIThisPeriod,
          pensionDeductions: result.pensionCalculation.employeeContribution,
          studentLoanDeductions: result.studentLoanCalculation.totalDeduction,
          netPay: result.netPay,
          taxCode: result.taxCalculation.taxCode,
          niCategory: result.niCalculation.niCategory,
          calculationLog: result.calculationLog,
          ytdData: result.updatedYTD,
        }))

        setCalculationResult(result)
      } catch (error: unknown) {
        console.error('Calculation error:', error)
        const message = error instanceof Error ? error.message : 'Failed to calculate payroll'
        setCalculationError(message)
      } finally {
        setCalculating(false)
      }
    }

    calculatePayroll()
  }, [
    formData.employeeId,
    formData.regularHours,
    formData.overtimeHours,
    formData.regularRate,
    formData.overtimeRate,
    formData.bonuses,
    formData.commission,
    formData.troncPayment,
    formData.holidayPay,
    formData.otherPayments,
    formData.payPeriodStart,
    formData.payPeriodEnd,
    employees,
    companyState.companyID,
    companyState.company,
  ])

  const handleChange = (field: string, value: unknown) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }))
  }

  const handleSubmit = useCallback(() => {
    const submissionData = {
      ...formData,
      payPeriodStart: formData.payPeriodStart.getTime(),
      payPeriodEnd: formData.payPeriodEnd.getTime(),
      payDate: formData.payDate?.getTime(),
    }
    onSave(submissionData)
  }, [formData, onSave])

  useImperativeHandle(ref, () => ({ submit: handleSubmit }), [handleSubmit])

  const isReadOnly = mode === 'view'

  // Get selected employee details
  const selectedEmployee = employees?.find(emp => emp.id === formData.employeeId)

  const calcRow = (label: string, amount: number, opts?: { bold?: boolean; color?: string; secondary?: string }) => (
    <Box
      sx={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "flex-start",
        gap: 2,
        py: 0.75,
        borderBottom: "1px solid",
        borderColor: "divider",
        "&:last-of-type": { borderBottom: 0 },
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" fontWeight={opts?.bold ? 700 : 500}>
          {label}
        </Typography>
        {opts?.secondary ? (
          <Typography variant="caption" color="text.secondary" display="block">
            {opts.secondary}
          </Typography>
        ) : null}
      </Box>
      <Typography variant="body2" fontWeight={opts?.bold ? 700 : 500} color={opts?.color} sx={{ whiteSpace: "nowrap" }}>
        {formatMoney(amount)}
      </Typography>
    </Box>
  )

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
      <Box sx={{ width: "100%" }}>
        {calculationError && (
          <Alert severity="error" sx={{ mb: 2 }}>
            <strong>Calculation Error:</strong> {calculationError}
          </Alert>
        )}

        <Grid container spacing={3} alignItems="stretch">
          {/* Left: employee, period, notes */}
          <Grid item xs={12} md={6}>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2, height: "100%" }}>
              <Grid container spacing={2}>
                <Grid item xs={12}>
                  <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Autocomplete
                        options={employees}
                        getOptionLabel={(emp) => employeeOptionLabel(emp)}
                        isOptionEqualToValue={(a, b) => String(a?.id ?? "") === String(b?.id ?? "")}
                        value={employees.find((e) => e.id === formData.employeeId) ?? null}
                        onChange={(_, employee) => {
                          const employeeId = employee?.id ?? ""
                          handleChange("employeeId", employeeId)
                          setScheduleGenerateMessage(null)
                          if (employee) {
                            const rate =
                              employee.hourlyRate ||
                              ((employee.salary || 0) / 52 / ((employee.hoursPerWeek as number) || 40))
                            handleChange("regularRate", rate)
                            handleChange("overtimeRate", rate * 1.5)
                          }
                        }}
                        disabled={isReadOnly}
                        renderInput={(params) => (
                          <TextField {...params} label="Employee" required placeholder="Search employee" />
                        )}
                      />
                    </Box>
                    <Tooltip title="Fill hours and rates from scheduled shifts in this pay period">
                      <span>
                        <Button
                          variant="outlined"
                          startIcon={<GenerateIcon />}
                          onClick={generateFromSchedule}
                          disabled={isReadOnly || generatingFromSchedule || !formData.employeeId}
                          sx={{ whiteSpace: "nowrap", mt: 0.25, minHeight: 56 }}
                        >
                          Generate
                        </Button>
                      </span>
                    </Tooltip>
                  </Box>
                </Grid>

                {scheduleGenerateMessage && (
                  <Grid item xs={12}>
                    <Alert
                      severity={scheduleGenerateMessage.startsWith("Loaded") ? "success" : "warning"}
                      sx={{ py: 0 }}
                      onClose={() => setScheduleGenerateMessage(null)}
                    >
                      {scheduleGenerateMessage}
                    </Alert>
                  </Grid>
                )}

                <Grid item xs={12} sm={6}>
                  <FormControl fullWidth disabled={isReadOnly}>
                    <InputLabel>Status</InputLabel>
                    <Select
                      value={formData.status}
                      onChange={(e) => handleChange("status", e.target.value)}
                      label="Status"
                    >
                      <MenuItem value="draft">Draft</MenuItem>
                      <MenuItem value="approved">Approved</MenuItem>
                      <MenuItem value="paid">Paid</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <FormControl fullWidth disabled={isReadOnly}>
                    <InputLabel>Shift type</InputLabel>
                    <Select
                      value={formData.shiftType || "all"}
                      onChange={(e) => {
                        handleChange("shiftType", e.target.value)
                        setScheduleGenerateMessage(null)
                      }}
                      label="Shift type"
                    >
                      <MenuItem value="all">All types</MenuItem>
                      <MenuItem value="regular">Regular</MenuItem>
                      <MenuItem value="holiday">Holiday</MenuItem>
                      <MenuItem value="training">Training</MenuItem>
                      <MenuItem value="off">Off</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <DatePicker
                    label="Pay period start"
                    format="dd/MM/yyyy"
                    value={formData.payPeriodStart}
                    onChange={(date) => handleChange("payPeriodStart", date || new Date())}
                    disabled={isReadOnly}
                    slotProps={{
                      textField: {
                        fullWidth: true,
                        required: true,
                        InputLabelProps: { shrink: true },
                      },
                    }}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <DatePicker
                    label="Pay period end"
                    format="dd/MM/yyyy"
                    value={formData.payPeriodEnd}
                    onChange={(date) => handleChange("payPeriodEnd", date || new Date())}
                    disabled={isReadOnly}
                    slotProps={{
                      textField: {
                        fullWidth: true,
                        required: true,
                        InputLabelProps: { shrink: true },
                      },
                    }}
                  />
                </Grid>
                {formData.status === "paid" && (
                  <Grid item xs={12} sm={6}>
                    <DatePicker
                      label="Pay date"
                      format="dd/MM/yyyy"
                      value={formData.payDate || null}
                      onChange={(date) => handleChange("payDate", date)}
                      disabled={isReadOnly}
                      slotProps={{
                        textField: {
                          fullWidth: true,
                          InputLabelProps: { shrink: true },
                        },
                      }}
                    />
                  </Grid>
                )}
              </Grid>

              {selectedEmployee && (
                <Box sx={{ pt: 1, borderTop: 1, borderColor: "divider" }}>
                  <Grid container spacing={1}>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="body2">
                        <strong>Name:</strong> {selectedEmployee.firstName} {selectedEmployee.lastName}
                      </Typography>
                      <Typography variant="body2">
                        <strong>NI Number:</strong> {selectedEmployee.nationalInsuranceNumber || "Not set"}
                      </Typography>
                      <Typography variant="body2">
                        <strong>Tax Code:</strong> {selectedEmployee.taxCode || "1257L"}
                      </Typography>
                      <Typography variant="body2">
                        <strong>NI Category:</strong> {selectedEmployee.niCategory || "A"}
                      </Typography>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="body2">
                        <strong>Payment Frequency:</strong>{" "}
                        {toPascalLabel(selectedEmployee.paymentFrequency || "Monthly")}
                      </Typography>
                      <Typography variant="body2">
                        <strong>Student Loan:</strong> {toPascalLabel(selectedEmployee.studentLoanPlan)}
                      </Typography>
                      <Typography variant="body2">
                        <strong>Pension Status:</strong>{" "}
                        {toPascalLabel(selectedEmployee.autoEnrolmentStatus || "Not Enrolled")}
                      </Typography>
                      <Typography variant="body2">
                        <strong>Hourly Rate:</strong> {formatMoney(selectedEmployee.hourlyRate || 0)}/hr
                      </Typography>
                    </Grid>
                  </Grid>
                </Box>
              )}

              <TextField
                fullWidth
                label="Notes"
                multiline
                minRows={6}
                value={formData.notes || ""}
                onChange={(e) => handleChange("notes", e.target.value)}
                disabled={isReadOnly}
                placeholder="Optional notes for this payroll record…"
                sx={{ flex: 1 }}
              />
            </Box>
          </Grid>

          {/* Right: pay inputs & calculation */}
          <Grid item xs={12} md={6}>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2, height: "100%" }}>
              <Grid container spacing={2}>
                <Grid item xs={6}>
                  <TextField
                    fullWidth
                    label="Regular hours"
                    type="number"
                    value={numFieldValue(formData.regularHours)}
                    onChange={(e) => handleChange("regularHours", parseNumInput(e.target.value))}
                    required
                    disabled={isReadOnly}
                    inputProps={{ min: 0, step: 0.5 }}
                    sx={numberNoSpinnersSx}
                  />
                </Grid>
                <Grid item xs={6}>
                  <TextField
                    fullWidth
                    label="Regular rate"
                    type="number"
                    value={numFieldValue(formData.regularRate)}
                    onChange={(e) => handleChange("regularRate", parseNumInput(e.target.value))}
                    required
                    InputProps={{
                      startAdornment: <Typography sx={{ mr: 0.5 }}>£</Typography>,
                      inputProps: { min: 0, step: 0.01 },
                    }}
                    sx={numberNoSpinnersSx}
                    disabled={isReadOnly}
                  />
                </Grid>
                <Grid item xs={6}>
                  <TextField
                    fullWidth
                    label="Overtime hours"
                    type="number"
                    value={numFieldValue(formData.overtimeHours)}
                    onChange={(e) => handleChange("overtimeHours", parseNumInput(e.target.value))}
                    disabled={isReadOnly}
                    inputProps={{ min: 0, step: 0.5 }}
                    sx={numberNoSpinnersSx}
                  />
                </Grid>
                <Grid item xs={6}>
                  <TextField
                    fullWidth
                    label="Overtime rate"
                    type="number"
                    value={numFieldValue(formData.overtimeRate)}
                    onChange={(e) => handleChange("overtimeRate", parseNumInput(e.target.value))}
                    InputProps={{
                      startAdornment: <Typography sx={{ mr: 0.5 }}>£</Typography>,
                      inputProps: { min: 0, step: 0.01 },
                    }}
                    sx={numberNoSpinnersSx}
                    disabled={isReadOnly}
                  />
                </Grid>
                <Grid item xs={6}>
                  <TextField
                    fullWidth
                    label="Bonuses"
                    type="number"
                    value={numFieldValue(formData.bonuses)}
                    onChange={(e) => handleChange("bonuses", parseNumInput(e.target.value))}
                    InputProps={{
                      startAdornment: <Typography sx={{ mr: 0.5 }}>£</Typography>,
                      inputProps: { min: 0, step: 0.01 },
                    }}
                    sx={numberNoSpinnersSx}
                    disabled={isReadOnly}
                  />
                </Grid>
                <Grid item xs={6}>
                  <TextField
                    fullWidth
                    label="Commission"
                    type="number"
                    value={numFieldValue(formData.commission)}
                    onChange={(e) => handleChange("commission", parseNumInput(e.target.value))}
                    InputProps={{
                      startAdornment: <Typography sx={{ mr: 0.5 }}>£</Typography>,
                      inputProps: { min: 0, step: 0.01 },
                    }}
                    sx={numberNoSpinnersSx}
                    disabled={isReadOnly}
                  />
                </Grid>
                <Grid item xs={6}>
                  <TextField
                    fullWidth
                    label="Tronc / service charge"
                    type="number"
                    value={numFieldValue(formData.troncPayment)}
                    onChange={(e) => handleChange("troncPayment", parseNumInput(e.target.value))}
                    InputProps={{
                      startAdornment: <Typography sx={{ mr: 0.5 }}>£</Typography>,
                      inputProps: { min: 0, step: 0.01 },
                    }}
                    sx={numberNoSpinnersSx}
                    disabled={isReadOnly}
                  />
                </Grid>
                <Grid item xs={6}>
                  <TextField
                    fullWidth
                    label="Holiday pay"
                    type="number"
                    value={numFieldValue(formData.holidayPay)}
                    onChange={(e) => handleChange("holidayPay", parseNumInput(e.target.value))}
                    InputProps={{
                      startAdornment: <Typography sx={{ mr: 0.5 }}>£</Typography>,
                      inputProps: { min: 0, step: 0.01 },
                    }}
                    sx={numberNoSpinnersSx}
                    disabled={isReadOnly}
                  />
                </Grid>
              </Grid>

              <Divider />

              <Box sx={{ flex: 1, minHeight: 0 }}>
              {calculating && (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  Calculating HMRC-compliant payroll…
                </Typography>
              )}

              {!calculating && calculationResult && (
                <Alert severity="success" sx={{ mb: 2, py: 0.5 }} icon={<CheckIcon fontSize="small" />}>
                  <Typography variant="caption">
                    Tax {formData.taxCode || "1257L"} · NI {formData.niCategory || "A"}
                  </Typography>
                </Alert>
              )}

              <Typography variant="subtitle2" color="primary" sx={{ mb: 1 }}>
                Gross pay
              </Typography>
              {calcRow(
                "Regular pay",
                formData.regularHours * formData.regularRate,
                { secondary: `${formData.regularHours}h × ${formatMoney(formData.regularRate)}` },
              )}
              {calcRow(
                "Overtime pay",
                formData.overtimeHours * formData.overtimeRate,
                { secondary: `${formData.overtimeHours}h × ${formatMoney(formData.overtimeRate)}` },
              )}
              {(formData.bonuses || 0) > 0 && calcRow("Bonuses", formData.bonuses || 0)}
              {(formData.commission || 0) > 0 && calcRow("Commission", formData.commission || 0)}
              {(formData.troncPayment || 0) > 0 && calcRow("Tronc / service charge", formData.troncPayment || 0)}
              {(formData.holidayPay || 0) > 0 && calcRow("Holiday pay", formData.holidayPay || 0)}
              {calcRow("Gross pay", formData.grossPay, { bold: true, color: "primary.main" })}

              <Typography variant="subtitle2" color="error" sx={{ mt: 2, mb: 1 }}>
                Deductions
              </Typography>
              {calcRow(`Income tax (${formData.taxCode || "1257L"})`, formData.taxDeductions, {
                color: "error.main",
              })}
              {calcRow(`National insurance (${formData.niCategory || "A"})`, formData.niDeductions, {
                color: "error.main",
              })}
              {formData.pensionDeductions > 0 &&
                calcRow("Pension", formData.pensionDeductions, { color: "error.main" })}
              {(formData.studentLoanDeductions || 0) > 0 &&
                calcRow("Student loan", formData.studentLoanDeductions || 0, { color: "error.main" })}
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, py: 0.75 }}>
                <TextField
                  size="small"
                  label="Other deductions"
                  type="number"
                  value={numFieldValue(formData.otherDeductions)}
                  onChange={(e) => handleChange("otherDeductions", parseNumInput(e.target.value))}
                  disabled={isReadOnly}
                  InputProps={{
                    startAdornment: <Typography sx={{ mr: 0.5 }}>£</Typography>,
                    inputProps: { min: 0, step: 0.01 },
                  }}
                  sx={{ ...numberNoSpinnersSx, flex: 1 }}
                />
              </Box>

              <Box sx={{ mt: 1, pt: 1, borderTop: 2, borderColor: "success.light" }}>
                {calcRow("Net pay", formData.netPay, { bold: true, color: "success.main" })}
              </Box>

              {calculationResult?.ytdData && (
                <Accordion disableGutters sx={{ mt: 2, boxShadow: "none", "&:before": { display: "none" } }}>
                  <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ px: 0, minHeight: 36 }}>
                    <Typography variant="caption" fontWeight={600}>
                      Year-to-date (after this payment)
                    </Typography>
                  </AccordionSummary>
                  <AccordionDetails sx={{ px: 0, pt: 0 }}>
                    <Grid container spacing={1}>
                      {[
                        ["Gross pay YTD", calculationResult.ytdData.grossPayYTD],
                        ["Tax paid YTD", calculationResult.ytdData.taxPaidYTD],
                        ["Employee NI YTD", calculationResult.ytdData.employeeNIPaidYTD],
                        ["Pension YTD", calculationResult.ytdData.employeePensionYTD],
                      ].map(([label, val]) => (
                        <Grid item xs={6} key={String(label)}>
                          <Typography variant="caption" color="text.secondary" display="block">
                            {label}
                          </Typography>
                          <Typography variant="body2">{formatMoney(Number(val) || 0)}</Typography>
                        </Grid>
                      ))}
                    </Grid>
                  </AccordionDetails>
                </Accordion>
              )}

              {calculationResult?.calculationLog && (
                <Accordion disableGutters sx={{ mt: 1, boxShadow: "none", "&:before": { display: "none" } }}>
                  <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ px: 0, minHeight: 36 }}>
                    <Typography variant="caption" fontWeight={600}>
                      Calculation log
                    </Typography>
                  </AccordionSummary>
                  <AccordionDetails sx={{ px: 0, pt: 0 }}>
                    <Box sx={{ maxHeight: 120, overflow: "auto" }}>
                      {(calculationResult.calculationLog as string[]).map((log, index) => (
                        <Typography
                          key={index}
                          variant="caption"
                          display="block"
                          sx={{ fontFamily: "monospace", fontSize: "0.7rem", mb: 0.25 }}
                        >
                          {log}
                        </Typography>
                      ))}
                    </Box>
                  </AccordionDetails>
                </Accordion>
              )}
              </Box>
            </Box>
          </Grid>
        </Grid>
      </Box>
    </LocalizationProvider>
  )
})

export default PayrollCRUDForm
