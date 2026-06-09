"use client"
import { useLocation } from "react-router-dom"

import { themeConfig } from "../../../theme/AppTheme";
import { alpha } from "@mui/material/styles";
import type React from "react"
import { useState, useEffect, useMemo, useRef, type RefObject } from "react"
import {
  Box,
  Typography,
  Paper,
  Button,
  TextField,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Chip,
  Card,
  Alert,
  Snackbar,
  InputAdornment,
  TablePagination,
} from "@mui/material"
import {
  Delete as DeleteIcon,
  Edit as EditIcon,
  Add as AddIcon,
  Payments as PaymentsIcon,
  Close as CloseIcon,
  Search as SearchIcon,
  Save as SaveIcon,
  Pending as PendingIcon,
  CheckCircle as CheckCircleIcon,
  AccountBalanceWallet as AccountBalanceWalletIcon,
} from "@mui/icons-material"
import { DatePicker } from "@mui/x-date-pickers"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import { format, startOfMonth, endOfMonth, parseISO, startOfWeek, endOfWeek, startOfDay, endOfDay } from "date-fns"
import { useHR } from "../../../backend/context/HRContext"
import { useCompany } from "../../../backend/context/CompanyContext"
import { useSettings } from "../../../backend/context/SettingsContext"
import CRUDModal, {
  isCrudModalHardDismiss,
  removeWorkspaceFormDraft,
  type CRUDModalFormRef,
} from "../reusable/CRUDModal"
import PayrollCRUDForm, { type PayrollCRUDFormHandle } from "./forms/PayrollCRUDForm"
import { blurActiveElementBeforeModal } from "../../utils/fieldNormalization"
import DataHeader from "../reusable/DataHeader"
import StatsSection from "../reusable/StatsSection"
import AltStatsSection from "../reusable/AltStatsSection"
import EmptyStateCard from "../reusable/EmptyStateCard"
import ServiceChargeAllocationPage from "./ServiceChargeAllocationPage"
import { usePermission } from "../../hooks/usePermission"
import { approvePayrollRecord } from "../../../backend/functions/PayrollCalculation"
import { submitFPSForPayrollRun } from "../../../backend/functions/HMRCRTISubmission"
// Company state is now handled through HRContext
// Site management is now part of CompanyContext
import type { 
  Payroll, 
  Employee,
  ServiceChargeAllocation,
  ServiceChargeEmployeeAllocation,
  ServiceChargeFormData,
  ServiceChargeValidationResult,
} from "../../../backend/interfaces/HRs"
// Functions now accessed through HRContext
import type { WageStreamRequest } from "../../../backend/interfaces/HRs"

function num(v: unknown, fallback = 0): number {
  const n = typeof v === "number" ? v : Number(v)
  return Number.isFinite(n) ? n : fallback
}

/** Map stored payroll row → shape expected by `PayrollCRUDForm` when loading edit/view. */
function payrollRecordToFormEntry(record: Payroll): Record<string, unknown> {
  const oh = num(record.overtimeHours)
  const rh =
    record.regularHours != null && Number.isFinite(record.regularHours)
      ? num(record.regularHours)
      : Math.max(0, (num(record.hoursWorked) || num(record.totalHours)) - oh)

  const regularPay = num(record.regularPay)
  const overtimePay = num(record.overtimePay)
  const regularRate = rh > 0 ? regularPay / rh : num(record.hourlyRate)
  const overtimeRate = oh > 0 ? overtimePay / oh : regularRate * 1.5

  const startDate =
    record.periodStartDate != null
      ? new Date(record.periodStartDate)
      : record.payPeriodStart
        ? parseISO(String(record.payPeriodStart).slice(0, 10))
        : new Date()
  const endDate =
    record.periodEndDate != null
      ? new Date(record.periodEndDate)
      : record.payPeriodEnd
        ? parseISO(String(record.payPeriodEnd).slice(0, 10))
        : startDate

  const st = record.status
  const formStatus = st === "approved" ? "approved" : st === "paid" ? "paid" : "draft"

  const tax = num(record.taxDeductions ?? (record as any).deductions?.tax)
  const ni = num(
    record.employeeNIDeductions ??
      (record as any).deductions?.insurance ??
      (record as any).deductions?.nationalInsurance,
  )
  const pen = num(
    record.employeePensionDeductions ??
      (record as any).deductions?.retirement ??
      (record as any).deductions?.pension,
  )
  const sl = num(record.studentLoanDeductions ?? (record as any).deductions?.studentLoan)
  const otherFromParts = Math.max(0, num(record.totalDeductions) - tax - ni - pen - sl)
  const other = num((record as any).deductions?.other, otherFromParts)

  const payDate =
    record.paymentDate && (st === "paid" || formStatus === "paid")
      ? parseISO(String(record.paymentDate).slice(0, 10))
      : undefined

  return {
    id: record.id,
    employeeId: record.employeeId,
    payPeriodStart: startDate,
    payPeriodEnd: endDate,
    regularHours: rh,
    overtimeHours: oh,
    regularRate,
    overtimeRate,
    bonuses: num(record.bonuses),
    commission: num(record.commission),
    troncPayment: num(record.troncPayment),
    holidayPay: num(record.holidayPay),
    otherPayments: num(record.otherPayments),
    grossPay: num(record.grossPay),
    taxDeductions: tax,
    niDeductions: ni,
    pensionDeductions: pen,
    studentLoanDeductions: sl,
    otherDeductions: other,
    netPay: num(record.netPay),
    status: formStatus,
    shiftType: (record as { shiftType?: string }).shiftType || "all",
    notes: record.notes,
    payDate: payDate && !Number.isNaN(payDate.getTime()) ? payDate : undefined,
    taxCode: record.taxCode,
    niCategory: record.niCategory,
    calculationLog: record.calculationLog,
    ytdData: record.ytdData,
  }
}

/** Map `PayrollCRUDForm` submit payload → RTDB/API payroll shape (aligned with legacy dialog save). */
function buildPayrollPayloadFromCrudSubmission(
  sub: Record<string, any>,
  employee: Employee | undefined,
  existing: Payroll | null,
): Record<string, any> {
  const employeeId = String(sub.employeeId || "")
  const periodStartMs =
    typeof sub.payPeriodStart === "number" ? sub.payPeriodStart : new Date(sub.payPeriodStart).getTime()
  const periodEndMs =
    typeof sub.payPeriodEnd === "number" ? sub.payPeriodEnd : new Date(sub.payPeriodEnd).getTime()

  const payPeriodStart = format(new Date(periodStartMs), "yyyy-MM-dd")
  const payPeriodEnd = format(new Date(periodEndMs), "yyyy-MM-dd")

  const regularHours = num(sub.regularHours)
  const overtimeHours = num(sub.overtimeHours)
  const hoursWorked = regularHours + overtimeHours
  const regularRate = num(sub.regularRate)
  const overtimeRate = num(sub.overtimeRate)
  const regularPay = regularHours * regularRate
  const overtimePay = overtimeHours * overtimeRate
  const bonuses = num(sub.bonuses)
  const grossPay = num(sub.grossPay)
  const totalGross = grossPay

  const tax = num(sub.taxDeductions)
  const insurance = num(sub.niDeductions)
  const retirement = num(sub.pensionDeductions)
  const studentLoan = num(sub.studentLoanDeductions)
  const otherDed = num(sub.otherDeductions)
  const legacyDeductions = { tax, insurance, retirement, other: otherDed + studentLoan }
  const totalDeductions = tax + insurance + retirement + studentLoan + otherDed
  const netPay = num(sub.netPay)
  const totalNet = netPay

  const statusMap: Record<string, Payroll["status"]> = {
    draft: "pending",
    approved: "approved",
    paid: "paid",
  }
  const status = statusMap[String(sub.status)] ?? "pending"

  const paymentDate =
    sub.payDate != null && sub.payDate !== ""
      ? format(new Date(typeof sub.payDate === "number" ? sub.payDate : sub.payDate), "yyyy-MM-dd")
      : existing?.paymentDate || format(new Date(), "yyyy-MM-dd")

  const ytd =
    sub.ytdData && typeof sub.ytdData === "object"
      ? sub.ytdData
      : {
          grossPayYTD: grossPay,
          taxablePayYTD: grossPay,
          taxPaidYTD: tax,
          niablePayYTD: grossPay,
          employeeNIPaidYTD: insurance,
          employerNIPaidYTD: 0,
          pensionablePayYTD: grossPay,
          employeePensionYTD: retirement,
          employerPensionYTD: 0,
        }

  return {
    employeeId,
    employeeName: employee ? `${employee.firstName} ${employee.lastName}` : "",
    periodId: existing?.periodId || "",
    periodStartDate: periodStartMs,
    periodEndDate: periodEndMs,
    payPeriodStart,
    payPeriodEnd,
    regularHours,
    overtimeHours,
    totalHours: hoursWorked,
    hoursWorked,
    hourlyRate: regularRate || employee?.hourlyRate || 0,
    regularPay,
    overtimePay,
    bonuses,
    commission: num(sub.commission),
    troncPayment: num(sub.troncPayment),
    holidayPay: num(sub.holidayPay),
    otherPayments: num(sub.otherPayments),
    grossPay,
    totalGross,
    legacyDeductions,
    totalDeductions,
    netPay,
    totalNet,
    status,
    paymentMethod: (existing?.paymentMethod as any) || "direct_deposit",
    paymentDate,
    createdAt: existing?.createdAt || new Date().toISOString(),
    frequency: employee?.payFrequency,
    notes: sub.notes,
    shiftType:
      sub.shiftType && sub.shiftType !== "all" ? String(sub.shiftType) : existing?.shiftType,
    taxYear: existing?.taxYear || "2024-25",
    taxPeriod: existing?.taxPeriod ?? 1,
    periodType: (existing?.periodType as any) || "monthly",
    taxableGrossPay: grossPay,
    niableGrossPay: grossPay,
    pensionableGrossPay: grossPay,
    taxCode: sub.taxCode || employee?.taxCode || "1257L",
    taxCodeBasis: (existing?.taxCodeBasis as any) || "cumulative",
    taxDeductions: tax,
    taxPaidYTD: existing?.taxPaidYTD ?? 0,
    niCategory: sub.niCategory || employee?.niCategory || "A",
    employeeNIDeductions: insurance,
    employerNIContributions: existing?.employerNIContributions ?? 0,
    employeeNIPaidYTD: 0,
    employerNIPaidYTD: 0,
    studentLoanDeductions: studentLoan,
    employeePensionDeductions: retirement,
    employerPensionContributions: 0,
    employeePensionPaidYTD: 0,
    employerPensionPaidYTD: 0,
    deductions: {
      tax,
      nationalInsurance: insurance,
      pension: retirement,
      studentLoan,
      other: otherDed,
    },
    ytdData: ytd,
    calculationLog: sub.calculationLog,
  }
}

const PayrollManagement = () => {
  const location = useLocation()
  const { canEdit, canDelete } = usePermission()
  const canMutate = canEdit("hr", "payroll")
  const canRemove = canDelete("hr", "payroll")
  const { state: hrState, refreshEmployees, refreshPayrolls, refreshSchedules, addPayroll, updatePayrollRecord, deletePayrollRecord } = useHR()
  const { state: companyState } = useCompany()
  const { state: settingsState } = useSettings()
  // Company state is now handled through HRContext
  
  // Note: Debug logging removed for performance


  // Use payroll records from HR context state
  const payrollRecords = hrState.payrollRecords || []
  const schedules = hrState.schedules || []
  const currentUserId = settingsState?.auth?.uid || settingsState?.user?.uid || "system"
  
  // Note: Debug logging removed for performance
  
  const [loading, setLoading] = useState(false)
  const [] = useState(false)

  // New CRUD Modal state
  const [payrollCRUDModalOpen, setPayrollCRUDModalOpen] = useState(false)
  const [selectedPayrollForCRUD, setSelectedPayrollForCRUD] = useState<any>(null)
  const [crudMode, setCrudMode] = useState<'create' | 'edit' | 'view'>('create')
  const payrollCRUDFormRef = useRef<PayrollCRUDFormHandle | null>(null)

  const [error, setError] = useState<string | null>(null)
  const [notification, setNotification] = useState<{
    message: string
    type: "success" | "error" | "info" | "warning"
  } | null>(null)

  // UI state
  const [currentTab, setCurrentTab] = useState(0)
  const [searchQuery, setSearchQuery] = useState("")
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [selectedStatus, setSelectedStatus] = useState<string>("")
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string>("")
  const [currentPeriod] = useState<Date>(new Date())
  const [page, setPage] = useState(0)
  const [rowsPerPage, setRowsPerPage] = useState(10)
  const [sortBy, setSortBy] = useState<string>("paymentDate")
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc")

  // Date control state
  const [selectedDate, setSelectedDate] = useState<Date>(new Date())
  const [dateType, setDateType] = useState<"day" | "week" | "month" | "custom">("week")

  // Weekly payroll generation state
  const [generatedPayrollRecords, setGeneratedPayrollRecords] = useState<any[]>([])
  const [isPayrollGenerated, setIsPayrollGenerated] = useState(false)
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null)
  const [employeePayrollDetails, setEmployeePayrollDetails] = useState<any[]>([])
  const [showEmployeeDetails, setShowEmployeeDetails] = useState(false)

  // Bulk operations state
  const [selectedPayrollRecords, setSelectedPayrollRecords] = useState<string[]>([])
  const [bulkAction, setBulkAction] = useState<string>("")
  const [showBulkDialog, setShowBulkDialog] = useState(false)

  // Service Charge Allocation state
  const [serviceChargeAllocations, setServiceChargeAllocations] = useState<ServiceChargeAllocation[]>([])
  const [showServiceChargeDialog, setShowServiceChargeDialog] = useState(false)
  const [serviceChargeFormData, setServiceChargeFormData] = useState<ServiceChargeFormData>({
    payPeriodStart: null,
    payPeriodEnd: null,
    totalServiceCharge: 0,
    totalTips: 0,
    allocationMethod: "points",
    employeeAllocations: []
  })

  // Initialize Service Charge form with selected date range
  useEffect(() => {
    const dateRange = getDateRange()
    setServiceChargeFormData(prev => ({
      ...prev,
      payPeriodStart: dateRange.start,
      payPeriodEnd: dateRange.end
    }))
  }, [selectedDate, dateType])
  const [serviceChargePreview, setServiceChargePreview] = useState<ServiceChargeEmployeeAllocation[]>([])
  const [showServiceChargePreview, setShowServiceChargePreview] = useState(false)

  // DataHeader configuration
  const filters = [
    {
      label: "Status",
      options: [
        { id: "pending", name: "Pending", color: "#ff9800" },
        { id: "paid", name: "Paid", color: "#4caf50" },
        { id: "completed", name: "Completed", color: "#2196f3" },
        { id: "cancelled", name: "Cancelled", color: "#f44336" },
      ],
      selectedValues: selectedStatus ? [selectedStatus] : [],
      onSelectionChange: (values: string[]) => setSelectedStatus(values[0] || ""),
    },
    {
      label: "Payment Method",
      options: [
        { id: "bank_transfer", name: "Bank Transfer", color: "#2196f3" },
        { id: "check", name: "Check", color: "#ff9800" },
        { id: "cash", name: "Cash", color: "#4caf50" },
        { id: "direct_deposit", name: "Direct Deposit", color: themeConfig.colors.primary.light },
      ],
      selectedValues: selectedPaymentMethod ? [selectedPaymentMethod] : [],
      onSelectionChange: (values: string[]) => setSelectedPaymentMethod(values[0] || ""),
    },
  ]

  const sortOptions = [
    { value: "employeeName", label: "Employee Name" },
    { value: "paymentDate", label: "Payment Date" },
    { value: "payPeriodStart", label: "Pay Period Start" },
    { value: "grossPay", label: "Gross Pay" },
    { value: "netPay", label: "Net Pay" },
    { value: "status", label: "Status" },
  ]

  // DataHeader handlers
  const handleSortChange = (value: string, direction: "asc" | "desc") => {
    setSortBy(value)
    setSortOrder(direction)
  }

  const openPayrollCrudModal = (mode: "create" | "edit" | "view", entry: Record<string, unknown> | null) => {
    blurActiveElementBeforeModal()
    setSelectedPayrollForCRUD(entry)
    setCrudMode(mode)
    setPayrollCRUDModalOpen(true)
  }

  const handleCreateNew = () => {
    if (!canMutate) return
    openPayrollCrudModal("create", null)
  }

  const handleViewPayrollRecord = (record: Payroll) => {
    openPayrollCrudModal("view", payrollRecordToFormEntry(record))
  }

  const handleEditPayroll = (record: Payroll) => {
    if (!canMutate) return
    openPayrollCrudModal("edit", payrollRecordToFormEntry(record))
  }

  const handleRefresh = async () => {
    await refreshPayrolls()
    await refreshEmployees()
    await refreshSchedules()
  }

  // Calculate hours worked from schedule data
  const calculateHoursFromSchedule = (employeeId: string, startDate: Date, endDate: Date) => {
    const periodStart = startOfDay(startDate)
    const periodEnd = endOfDay(endDate)
    const employeeSchedules = schedules.filter(schedule => {
      const scheduleDate = new Date(schedule.date)
      const matchesEmployee = schedule.employeeId === employeeId
      const matchesDateRange = scheduleDate >= periodStart && scheduleDate <= periodEnd
      const matchesStatus = ['scheduled', 'confirmed', 'completed', 'approved'].includes(schedule.status)
      
      return matchesEmployee && matchesDateRange && matchesStatus
    })

    let totalHours = 0
    let totalOvertimeHours = 0
    const dailyHours: { [key: string]: number } = {}

    employeeSchedules.forEach(schedule => {
      const startTime = new Date(`${schedule.date}T${schedule.startTime}`)
      const endTime = new Date(`${schedule.date}T${schedule.endTime}`)
      const grossHours = (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60)
      const breakHours = Math.max(0, Number(schedule.breakDuration ?? 0) / 60)
      const hours = Math.max(0, grossHours - breakHours)
      
      const dateKey = schedule.date
      dailyHours[dateKey] = (dailyHours[dateKey] || 0) + hours
      
      totalHours += hours
      
      // Calculate overtime (over 8 hours per day)
      if (dailyHours[dateKey] > 8) {
        totalOvertimeHours += dailyHours[dateKey] - 8
        totalHours -= (dailyHours[dateKey] - 8) // Remove overtime from regular hours
      }
    })


    return {
      totalHours: Math.round((totalHours || 0) * 100) / 100,
      totalOvertimeHours: Math.round((totalOvertimeHours || 0) * 100) / 100,
      dailyHours,
      scheduleCount: employeeSchedules.length
    }
  }

  // Date handling functions
  const handleDateChange = (date: Date) => {
    setSelectedDate(date)
  }

  const handleDateTypeChange = (type: "day" | "week" | "month" | "custom") => {
    setDateType(type)
  }

  // Get date range based on selected date and type
  const getDateRange = () => {
    let start: Date, end: Date
    
    switch (dateType) {
      case "day":
        start = startOfDay(selectedDate)
        end = endOfDay(selectedDate)
        break
      case "week":
        start = startOfWeek(selectedDate, { weekStartsOn: 1 }) // Monday start
        end = endOfWeek(selectedDate, { weekStartsOn: 1 })
        break
      case "month":
        start = startOfMonth(selectedDate)
        end = endOfMonth(selectedDate)
        break
      default:
        start = startOfWeek(selectedDate, { weekStartsOn: 1 })
        end = endOfWeek(selectedDate, { weekStartsOn: 1 })
    }
    
    return { start, end }
  }

  // Build payroll rows from schedules for the selected date range
  const generateWeeklyPayroll = () => {
    const dateRange = getDateRange()
    const periodStart = dateRange.start
    const periodEnd = dateRange.end
    
    const weeklyData = hrState.employees.map(employee => {
      const hoursData = calculateHoursFromSchedule(employee.id, periodStart, periodEnd)
      const hourlyRate = employee.hourlyRate || 0
      const totalHours = hoursData.totalHours || 0
      const totalOvertimeHours = hoursData.totalOvertimeHours || 0
      const regularPay = totalHours * hourlyRate
      const overtimePay = totalOvertimeHours * (hourlyRate * 1.5)
      const grossPay = regularPay + overtimePay
      
      // Calculate basic deductions (simplified)
      const taxRate = 0.15 // 15% tax rate
      const insuranceRate = 0.05 // 5% insurance
      const tax = grossPay * taxRate
      const insurance = grossPay * insuranceRate
      const totalDeductions = tax + insurance
      const netPay = grossPay - totalDeductions

      const employeeData = {
        employeeId: employee.id,
        employeeName: `${employee.firstName} ${employee.lastName}`,
        department: employee.department || 'Unknown',
        hourlyRate,
        totalHours,
        totalOvertimeHours,
        regularPay: Math.round(regularPay * 100) / 100,
        overtimePay: Math.round(overtimePay * 100) / 100,
        grossPay: Math.round(grossPay * 100) / 100,
        deductions: {
          tax: Math.round(tax * 100) / 100,
          insurance: Math.round(insurance * 100) / 100,
          other: 0
        },
        totalDeductions: Math.round(totalDeductions * 100) / 100,
        netPay: Math.round(netPay * 100) / 100,
        payPeriodStart: format(periodStart, "yyyy-MM-dd"),
        payPeriodEnd: format(periodEnd, "yyyy-MM-dd"),
        status: 'pending'
      }

      return employeeData
    })

    return weeklyData
  }

  // Get employee payroll details for drill-down
  const getEmployeePayrollDetails = (employeeId: string, periodStart: Date, periodEnd: Date) => {
    const rangeStart = startOfDay(periodStart)
    const rangeEnd = endOfDay(periodEnd)
    
    const employeeSchedules = schedules.filter(schedule => 
      schedule.employeeId === employeeId &&
      new Date(schedule.date) >= rangeStart &&
      new Date(schedule.date) <= rangeEnd
    ).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())

    const details = employeeSchedules.map(schedule => {
      const startTime = new Date(`${schedule.date}T${schedule.startTime}`)
      const endTime = new Date(`${schedule.date}T${schedule.endTime}`)
      const grossHours = (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60)
      const breakHours = Math.max(0, Number(schedule.breakDuration ?? 0) / 60)
      const hours = Math.max(0, grossHours - breakHours)
      
      return {
        date: schedule.date,
        startTime: schedule.startTime,
        endTime: schedule.endTime,
        hours: Math.round(hours * 100) / 100,
        status: schedule.status,
        shiftType: schedule.shiftType,
        payRate: schedule.payRate,
        notes: schedule.notes
      }
    })

    setEmployeePayrollDetails(details)
    return details
  }

  // Handle employee drill-down
  const handleEmployeeClick = (employee: Employee) => {
    setSelectedEmployee(employee)
    const dateRange = getDateRange()
    getEmployeePayrollDetails(employee.id, dateRange.start, dateRange.end)
    setShowEmployeeDetails(true)
  }

  // Generate payroll records (without saving)
  const generatePayroll = async () => {
    try {
      setLoading(true)
      const weeklyData = generateWeeklyPayroll()
      
      // Convert to Payroll format
      const payrollRecords = weeklyData.map(data => ({
        id: `payroll_${data.employeeId}_${data.payPeriodStart}`,
        employeeId: data.employeeId,
        employeeName: data.employeeName,
        periodId: `period_${data.payPeriodStart}`,
        periodStartDate: new Date(data.payPeriodStart).getTime(),
        periodEndDate: new Date(data.payPeriodEnd).getTime(),
        payPeriodStart: data.payPeriodStart,
        payPeriodEnd: data.payPeriodEnd,
        regularHours: data.totalHours,
        overtimeHours: data.totalOvertimeHours,
        totalHours: data.totalHours + data.totalOvertimeHours,
        hoursWorked: data.totalHours + data.totalOvertimeHours,
        hourlyRate: data.hourlyRate || 0,
        regularPay: data.regularPay,
        overtimePay: data.overtimePay,
        bonuses: 0,
        grossPay: data.grossPay,
        totalGross: data.grossPay,
        deductions: {
          tax: data.deductions?.tax || 0,
          insurance: data.deductions?.insurance || 0,
          retirement: 0,
          other: data.deductions?.other || 0
        },
        totalDeductions: data.totalDeductions,
        netPay: data.netPay,
        totalNet: data.netPay,
        status: 'pending' as const,
        paymentMethod: 'direct_deposit' as const,
        paymentDate: new Date().toISOString(),
        notes: `Generated from schedule data for ${dateType} of ${format(selectedDate, 'MMM dd, yyyy')}`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }))

      // Store generated records for preview
      setGeneratedPayrollRecords(payrollRecords)
      setIsPayrollGenerated(true)
      const withHours = payrollRecords.filter((r) => (r.totalHours || r.hoursWorked || 0) > 0).length
      setNotification({
        message:
          payrollRecords.length === 0
            ? "No employees found for this period"
            : `Generated ${payrollRecords.length} payroll record${payrollRecords.length !== 1 ? "s" : ""} (${withHours} with scheduled hours)`,
        type: payrollRecords.length === 0 ? "warning" : "success",
      })
      
    } catch (error) {
      console.error('Error generating payroll:', error)
      setNotification({ message: "Error generating payroll records", type: "error" })
    } finally {
      setLoading(false)
    }
  }

  // Save generated payroll records
  const savePayroll = async () => {
    try {
      setLoading(true)
      
      if (!isPayrollGenerated || generatedPayrollRecords.length === 0) {
        setNotification({ message: "No payroll records to save. Please generate payroll first.", type: "warning" })
        return
      }

      // Save each payroll record
      for (const record of generatedPayrollRecords) {
        await addPayroll(record)
      }

      // Clear generated records and reset state
      setGeneratedPayrollRecords([])
      setIsPayrollGenerated(false)
      setNotification({ message: `Saved ${generatedPayrollRecords.length} payroll records successfully`, type: "success" })
      
      // Refresh payroll records
      await refreshPayrolls()
      
    } catch (error) {
      console.error('Error saving payroll:', error)
      setNotification({ message: "Error saving payroll records", type: "error" })
    } finally {
      setLoading(false)
    }
  }

  // Bulk approve payroll records with HMRC submission
  const handleBulkApproveWithHMRC = async () => {
    try {
      setLoading(true)
      
      if (selectedPayrollRecords.length === 0) {
        setNotification({ message: "Please select payroll records to approve", type: "warning" })
        return
      }
      
      const companyId = companyState.selectedCompany?.id
      const siteId = companyState.selectedSite?.id
      
      if (!companyId || !siteId) {
        setNotification({ message: "Please select a company and site", type: "error" })
        return
      }
      
      // Approve each payroll record
      for (const payrollId of selectedPayrollRecords) {
        try {
          await approvePayrollRecord(
            companyId,
            siteId,
            payrollId,
            currentUserId,
            undefined,
            true // Auto-submit to HMRC
          )
        } catch (error) {
          console.error(`Error approving payroll ${payrollId}:`, error)
          // Continue with other records
        }
      }
      
      setNotification({ 
        message: `Approved ${selectedPayrollRecords.length} payroll record(s). HMRC submission initiated.`, 
        type: "success" 
      })
      
      // Clear selection
      setSelectedPayrollRecords([])
      
      // Refresh payroll records
      await refreshPayrolls()
      
    } catch (error) {
      console.error('Error in bulk approve:', error)
      setNotification({ message: "Error approving payroll records", type: "error" })
    } finally {
      setLoading(false)
    }
  }

  // Manual HMRC submission for selected records
  const handleBulkHMRCSubmission = async () => {
    try {
      setLoading(true)
      
      if (selectedPayrollRecords.length === 0) {
        setNotification({ message: "Please select approved payroll records to submit", type: "warning" })
        return
      }
      
      const companyId = companyState.selectedCompany?.id
      const siteId = companyState.selectedSite?.id
      
      if (!companyId || !siteId) {
        setNotification({ message: "Please select a company and site", type: "error" })
        return
      }
      
      // Filter to only approved records
      const approvedRecords = payrollRecords.filter(
        record => selectedPayrollRecords.includes(record.id) && record.status === 'approved'
      )
      
      if (approvedRecords.length === 0) {
        setNotification({ message: "Please select approved payroll records", type: "warning" })
        return
      }
      
      // Submit to HMRC
      const result = await submitFPSForPayrollRun(
        companyId,
        siteId,
        approvedRecords.map(r => r.id),
        currentUserId
      )
      
      if (result.success) {
        setNotification({ 
          message: `Successfully submitted ${approvedRecords.length} payroll record(s) to HMRC`, 
          type: "success" 
        })
      } else {
        setNotification({ 
          message: `HMRC submission completed with errors: ${result.errors?.map(e => e.message).join(', ')}`, 
          type: "warning" 
        })
      }
      
      // Clear selection
      setSelectedPayrollRecords([])
      
      // Refresh payroll records
      await refreshPayrolls()
      
    } catch (error: any) {
      console.error('Error submitting to HMRC:', error)
      setNotification({ 
        message: error.message || "Error submitting to HMRC", 
        type: "error" 
      })
    } finally {
      setLoading(false)
    }
  }

  const handleExportCSV = () => {
    const headers = [
      "Employee Name",
      "Pay Period Start",
      "Pay Period End",
      "Pay Date",
      "Gross Pay",
      "Deductions",
      "Net Pay",
      "Status",
      "Payment Method",
      "Hours Worked",
      "Hourly Rate",
    ]
    const csvContent = [
      headers.join(","),
      ...filteredPayrollRecords.map((record) =>
        [
          `"${record.employeeName}"`,
          record.payPeriodStart,
          record.payPeriodEnd,
          record.paymentDate,
          record.grossPay?.toString() || "",
          record.deductions?.toString() || "",
          record.netPay?.toString() || "",
          record.status || "",
          record.paymentMethod || "",
          record.hoursWorked?.toString() || "",
          record.hourlyRate?.toString() || "",
        ].join(","),
      ),
    ].join("\n")

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const link = document.createElement("a")
    const url = URL.createObjectURL(blob)
    link.setAttribute("href", url)
    link.setAttribute("download", `payroll_records_${new Date().toISOString().split("T")[0]}.csv`)
    link.style.visibility = "hidden"
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }


  // Generate payslip for individual employee
  const handleGeneratePayslip = (record: Payroll) => {
    const payslipHTML = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Payslip - ${record.employeeName}</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 20px; }
          .header { text-align: center; border-bottom: 2px solid #333; padding-bottom: 10px; margin-bottom: 20px; }
          .payslip-details { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px; }
          .section { margin-bottom: 20px; }
          .section h3 { background-color: #f5f5f5; padding: 10px; margin: 0 0 10px 0; }
          table { width: 100%; border-collapse: collapse; }
          th, td { padding: 8px; text-align: left; border-bottom: 1px solid #ddd; }
          th { background-color: #f5f5f5; }
          .total-row { font-weight: bold; background-color: #f9f9f9; }
          .amount { text-align: right; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>PAYSLIP</h1>
          <p>Pay Period: ${record.payPeriodStart}</p>
        </div>
        
        <div class="payslip-details">
          <div>
            <h3>Employee Details</h3>
            <p><strong>Name:</strong> ${record.employeeName}</p>
            <p><strong>Employee ID:</strong> ${record.employeeId}</p>
            <p><strong>Pay Period:</strong> ${record.payPeriodStart} to ${record.payPeriodEnd}</p>
          </div>
          <div>
            <h3>Payment Details</h3>
            <p><strong>Payment Date:</strong> ${record.paymentDate ? new Date(record.paymentDate).toLocaleDateString() : 'N/A'}</p>
            <p><strong>Payment Method:</strong> ${record.paymentMethod}</p>
            <p><strong>Status:</strong> ${record.status}</p>
          </div>
        </div>

        <div class="section">
          <h3>Hours Worked</h3>
          <table>
            <tr><td>Regular Hours</td><td class="amount">${record.hoursWorked}</td></tr>
            <tr><td>Overtime Hours</td><td class="amount">${record.overtimeHours}</td></tr>
          </table>
        </div>

        <div class="section">
          <h3>Earnings</h3>
          <table>
            <tr><td>Regular Pay</td><td class="amount">£${record.regularPay.toFixed(2)}</td></tr>
            <tr><td>Overtime Pay</td><td class="amount">£${record.overtimePay.toFixed(2)}</td></tr>
            <tr><td>Bonuses</td><td class="amount">£${(record.bonuses || 0).toFixed(2)}</td></tr>
            <tr class="total-row"><td>Total Gross Pay</td><td class="amount">£${record.grossPay.toFixed(2)}</td></tr>
          </table>
        </div>

        <div class="section">
          <h3>Deductions</h3>
          <table>
            <tr><td>Tax</td><td class="amount">£${(record.taxDeductions || record.deductions?.tax || 0).toFixed(2)}</td></tr>
            <tr><td>National Insurance</td><td class="amount">£${(record.employeeNIDeductions || record.deductions?.nationalInsurance || 0).toFixed(2)}</td></tr>
            <tr><td>Pension</td><td class="amount">£${(record.employeePensionDeductions || record.deductions?.pension || 0).toFixed(2)}</td></tr>
            <tr><td>Student Loan</td><td class="amount">£${(record.studentLoanDeductions || record.deductions?.studentLoan || 0).toFixed(2)}</td></tr>
            <tr><td>Other</td><td class="amount">£${(record.deductions?.other || 0).toFixed(2)}</td></tr>
            <tr class="total-row"><td>Total Deductions</td><td class="amount">£${record.totalDeductions.toFixed(2)}</td></tr>
          </table>
        </div>

        <div class="section">
          <h3>Net Pay</h3>
          <table>
            <tr class="total-row"><td>Net Pay</td><td class="amount">£${record.netPay.toFixed(2)}</td></tr>
          </table>
        </div>

        <div style="margin-top: 30px; font-size: 12px; color: #666;">
          <p>Generated on: ${new Date().toLocaleString()}</p>
        </div>
      </body>
      </html>
    `

    // Create and download payslip
    const blob = new Blob([payslipHTML], { type: "text/html" })
    const link = document.createElement("a")
    const url = URL.createObjectURL(blob)
    link.setAttribute("href", url)
    link.setAttribute("download", `payslip_${record.employeeName}_${record.payPeriodStart}.html`)
    link.style.visibility = "hidden"
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // Bulk operations functions
  const handleSelectPayrollRecord = (recordId: string, checked: boolean) => {
    if (checked) {
      setSelectedPayrollRecords(prev => [...prev, recordId])
    } else {
      setSelectedPayrollRecords(prev => prev.filter(id => id !== recordId))
    }
  }

  const handleSelectAllPayrollRecords = (checked: boolean) => {
    if (checked) {
      setSelectedPayrollRecords(filteredPayrollRecords.map(record => record.id))
    } else {
      setSelectedPayrollRecords([])
    }
  }

  const handleBulkAction = async () => {
    if (selectedPayrollRecords.length === 0) {
      setNotification({ message: "Please select payroll records", type: "error" })
      return
    }

    try {
      setLoading(true)
      
      switch (bulkAction) {
        case "approve":
          await Promise.all(
            selectedPayrollRecords.map(id => 
              updatePayrollRecord(id, { status: "paid" })
            )
          )
          setNotification({ 
            message: `Approved ${selectedPayrollRecords.length} payroll records`, 
            type: "success" 
          })
          break
        case "reject":
          await Promise.all(
            selectedPayrollRecords.map(id => 
              updatePayrollRecord(id, { status: "cancelled" })
            )
          )
          setNotification({ 
            message: `Rejected ${selectedPayrollRecords.length} payroll records`, 
            type: "success" 
          })
          break
        case "delete":
          await Promise.all(
            selectedPayrollRecords.map(id => 
              deletePayrollRecord(id)
            )
          )
          setNotification({ 
            message: `Deleted ${selectedPayrollRecords.length} payroll records`, 
            type: "success" 
          })
          break
        case "export":
          const selectedRecords = payrollRecords.filter(record => 
            selectedPayrollRecords.includes(record.id)
          )
          exportSelectedRecords(selectedRecords)
          setNotification({ 
            message: `Exported ${selectedRecords.length} payroll records`, 
            type: "success" 
          })
          break
      }
      
      setSelectedPayrollRecords([])
      setShowBulkDialog(false)
    } catch (error) {
      console.error('Error performing bulk action:', error)
      setNotification({ message: "Error performing bulk action", type: "error" })
    } finally {
      setLoading(false)
    }
  }

  const exportSelectedRecords = (records: Payroll[]) => {
    const headers = [
      "Employee Name",
      "Pay Period Start",
      "Pay Period End",
      "Hours Worked",
      "Overtime Hours",
      "Regular Pay",
      "Overtime Pay",
      "Gross Pay",
      "Total Deductions",
      "Net Pay",
      "Status",
      "Payment Method",
      "Payment Date",
    ]

    const csvData = records.map((record) => [
      record.employeeName || "",
      record.payPeriodStart,
      record.payPeriodEnd,
      record.hoursWorked,
      record.overtimeHours,
      record.regularPay,
      record.overtimePay,
      record.grossPay,
      record.totalDeductions,
      record.netPay,
      record.status,
      record.paymentMethod,
      record.paymentDate,
    ])

    const csvContent = [headers, ...csvData]
      .map((row) => row.map((field) => `"${field}"`).join(","))
      .join("\n")

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const link = document.createElement("a")
    const url = URL.createObjectURL(blob)
    link.setAttribute("href", url)
    link.setAttribute("download", `selected_payroll_records_${format(new Date(), "yyyy-MM-dd")}.csv`)
    link.style.visibility = "hidden"
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // Payroll analytics and reporting
  const calculatePayrollAnalytics = () => {
    
    const totalGross = filteredPayrollRecords.reduce((sum, record) => sum + (record.totalGross || 0), 0)
    const totalDeductions = filteredPayrollRecords.reduce((sum, record) => sum + (record.totalDeductions || 0), 0)
    const totalNet = filteredPayrollRecords.reduce((sum, record) => sum + (record.totalNet || 0), 0)
    const totalHours = filteredPayrollRecords.reduce((sum, record) => sum + (record.hoursWorked || 0), 0)
    const totalOvertimeHours = filteredPayrollRecords.reduce((sum, record) => sum + (record.overtimeHours || 0), 0)
    
    const statusCounts = filteredPayrollRecords.reduce((acc, record) => {
      acc[record.status] = (acc[record.status] || 0) + 1
      return acc
    }, {} as Record<string, number>)

    // Calculate department-wise breakdown
    const departmentBreakdown = filteredPayrollRecords.reduce((acc, record) => {
      const dept = record.employeeName ? 
        (hrState.employees.find(emp => emp.id === record.employeeId)?.department || 'Unknown') : 
        'Unknown'
      if (!acc[dept]) {
        acc[dept] = { count: 0, totalGross: 0, totalNet: 0 }
      }
      acc[dept].count += 1
      acc[dept].totalGross += record.grossPay || 0
      acc[dept].totalNet += record.netPay || 0
      return acc
    }, {} as Record<string, { count: number, totalGross: number, totalNet: number }>)

    // Calculate average metrics
    const avgGrossPay = filteredPayrollRecords.length > 0 ? totalGross / filteredPayrollRecords.length : 0
    const avgNetPay = filteredPayrollRecords.length > 0 ? totalNet / filteredPayrollRecords.length : 0
    const avgHours = filteredPayrollRecords.length > 0 ? totalHours / filteredPayrollRecords.length : 0

    return {
      totalGross: Math.round(totalGross * 100) / 100,
      totalDeductions: Math.round(totalDeductions * 100) / 100,
      totalNet: Math.round(totalNet * 100) / 100,
      totalHours: Math.round(totalHours * 100) / 100,
      totalOvertimeHours: Math.round(totalOvertimeHours * 100) / 100,
      recordCount: filteredPayrollRecords.length,
      statusCounts,
      departmentBreakdown,
      avgGrossPay: Math.round(avgGrossPay * 100) / 100,
      avgNetPay: Math.round(avgNetPay * 100) / 100,
      avgHours: Math.round(avgHours * 100) / 100
    }
  }

  // Advanced payroll features
  const handleGeneratePayrollReport = () => {
    const analytics = calculatePayrollAnalytics()
    const reportData = {
      reportDate: new Date().toISOString(),
      period: `${format(currentPeriod, 'MMMM yyyy')}`,
      summary: {
        totalRecords: analytics.recordCount,
        totalGrossPay: analytics.totalGross,
        totalDeductions: analytics.totalDeductions,
        totalNetPay: analytics.totalNet,
        totalHours: analytics.totalHours,
        totalOvertimeHours: analytics.totalOvertimeHours
      },
      departmentBreakdown: analytics.departmentBreakdown,
      statusBreakdown: analytics.statusCounts,
      records: filteredPayrollRecords.map(record => ({
        employeeName: record.employeeName,
        department: hrState.employees.find(emp => emp.id === record.employeeId)?.department || 'Unknown',
        payPeriod: record.payPeriodStart,
        grossPay: record.grossPay,
        netPay: record.netPay,
        status: record.status,
        paymentMethod: record.paymentMethod
      }))
    }

    const reportHTML = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Payroll Report - ${format(currentPeriod, 'MMMM yyyy')}</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 20px; }
          .header { text-align: center; border-bottom: 2px solid #333; padding-bottom: 10px; margin-bottom: 20px; }
          .summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; margin-bottom: 30px; }
          .summary-card { background: #f5f5f5; padding: 15px; border-radius: 5px; text-align: center; }
          .summary-card h3 { margin: 0 0 10px 0; color: #333; }
          .summary-card .value { font-size: 24px; font-weight: bold; color: #1976d2; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
          th, td { padding: 10px; text-align: left; border-bottom: 1px solid #ddd; }
          th { background-color: #f5f5f5; font-weight: bold; }
          .section { margin-bottom: 30px; }
          .section h2 { color: #333; border-bottom: 1px solid #ccc; padding-bottom: 5px; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>PAYROLL REPORT</h1>
          <p>Period: ${reportData.period}</p>
          <p>Generated: ${new Date().toLocaleDateString()}</p>
        </div>

        <div class="summary">
          <div class="summary-card">
            <h3>Total Records</h3>
            <div class="value">${reportData.summary.totalRecords}</div>
          </div>
          <div class="summary-card">
            <h3>Total Gross Pay</h3>
            <div class="value">£${reportData.summary.totalGrossPay.toFixed(2)}</div>
          </div>
          <div class="summary-card">
            <h3>Total Net Pay</h3>
            <div class="value">£${reportData.summary.totalNetPay.toFixed(2)}</div>
          </div>
        </div>

        <div class="section">
          <h2>Department Breakdown</h2>
          <table>
            <thead>
              <tr><th>Department</th><th>Records</th><th>Total Gross</th><th>Total Net</th></tr>
            </thead>
            <tbody>
              ${Object.entries(reportData.departmentBreakdown).map(([dept, data]) => 
                `<tr><td>${dept}</td><td>${data.count}</td><td>£${data.totalGross.toFixed(2)}</td><td>£${data.totalNet.toFixed(2)}</td></tr>`
              ).join('')}
            </tbody>
          </table>
        </div>

        <div class="section">
          <h2>Status Breakdown</h2>
          <table>
            <thead>
              <tr><th>Status</th><th>Count</th></tr>
            </thead>
            <tbody>
              ${Object.entries(reportData.statusBreakdown).map(([status, count]) => 
                `<tr><td>${status}</td><td>${count}</td></tr>`
              ).join('')}
            </tbody>
          </table>
        </div>

        <div class="section">
          <h2>Detailed Records</h2>
          <table>
            <thead>
              <tr><th>Employee</th><th>Department</th><th>Pay Period</th><th>Gross Pay</th><th>Net Pay</th><th>Status</th></tr>
            </thead>
            <tbody>
              ${reportData.records.map(record => 
                `<tr><td>${record.employeeName}</td><td>${record.department}</td><td>${record.payPeriod}</td><td>£${record.grossPay.toFixed(2)}</td><td>£${record.netPay.toFixed(2)}</td><td>${record.status}</td></tr>`
              ).join('')}
            </tbody>
          </table>
        </div>
      </body>
      </html>
    `

    const blob = new Blob([reportHTML], { type: "text/html" })
    const link = document.createElement("a")
    const url = URL.createObjectURL(blob)
    link.setAttribute("href", url)
    link.setAttribute("download", `payroll_report_${format(currentPeriod, 'yyyy-MM')}.html`)
    link.style.visibility = "hidden"
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // Payroll validation and compliance checks
  const validatePayrollCompliance = (record: Payroll, employee?: Employee) => {
    const errors: string[] = []
    const warnings: string[] = []

    // Minimum wage — hourly-paid only; compare regular rate, not regularPay ÷ total hours (OT skews this down)
    const isSalaried = employee?.payType === "salary"
    const regularHours = num(record.regularHours)
    const effectiveHourlyRate =
      regularHours > 0
        ? num(record.regularPay) / regularHours
        : num(record.hourlyRate)

    const minWage = 10.42 // UK NLW 2024
    if (!isSalaried && effectiveHourlyRate > 0 && effectiveHourlyRate < minWage) {
      errors.push(
        `Hourly rate £${effectiveHourlyRate.toFixed(2)} is below minimum wage £${minWage.toFixed(2)}`,
      )
    }

    // Overtime compliance
    if (record.overtimeHours > 0 && record.overtimePay <= record.regularPay) {
      warnings.push("Overtime pay should be higher than regular pay")
    }

    // Tax compliance
    const expectedTaxRate = 0.20 // 20% basic rate
    const actualTaxRate = record.grossPay > 0 ? record.deductions.tax / record.grossPay : 0
    if (Math.abs(actualTaxRate - expectedTaxRate) > 0.05) {
      warnings.push(`Tax rate ${(actualTaxRate * 100).toFixed(1)}% differs significantly from expected ${(expectedTaxRate * 100)}%`)
    }

    // Payment date validation
    const payDate = record.paymentDate ? new Date(record.paymentDate) : new Date()
    const periodEnd = new Date(record.payPeriodEnd)
    if (payDate < periodEnd) {
      warnings.push("Payment date is before pay period end date")
    }

    return { errors, warnings }
  }

  const [periodDialogOpen, setPeriodsDialogOpen] = useState(false)
  const [wageRequests, setWageRequests] = useState<WageStreamRequest[]>([])
  
  // Initialize wage requests (feature not fully implemented)

  // Service Charge Allocation Functions
  const validateServiceChargeAllocation = (formData: ServiceChargeFormData): ServiceChargeValidationResult => {
    const errors: string[] = []
    const warnings: string[] = []

    // Validate required fields
    if (!formData.payPeriodStart || !formData.payPeriodEnd) {
      errors.push("Pay period dates are required")
    }

    if (formData.totalServiceCharge <= 0) {
      errors.push("Total service charge must be greater than 0")
    }

    if (formData.employeeAllocations.length === 0) {
      errors.push("At least one employee allocation is required")
    }

    // Validate allocation method specific requirements
    if (formData.allocationMethod === "points") {
      const totalPoints = formData.employeeAllocations.reduce((sum, emp) => sum + (emp.points || 0), 0)
      if (totalPoints <= 0) {
        errors.push("Total points must be greater than 0 for points-based allocation")
      }
      if (totalPoints !== 100 && totalPoints !== 1) {
        warnings.push(`Total points is ${totalPoints}. Consider normalizing to 100 or 1.`)
      }
    } else if (formData.allocationMethod === "percentage") {
      const totalPercentage = formData.employeeAllocations.reduce((sum, emp) => sum + (emp.percentage || 0), 0)
      if (Math.abs(totalPercentage - 100) > 0.01) {
        errors.push(`Total percentage must equal 100%. Current total: ${totalPercentage.toFixed(2)}%`)
      }
    } else if (formData.allocationMethod === "hybrid") {
      const totalPoints = formData.employeeAllocations.reduce((sum, emp) => sum + (emp.points || 0), 0)
      const totalPercentage = formData.employeeAllocations.reduce((sum, emp) => sum + (emp.percentage || 0), 0)
      
      if (totalPoints <= 0) {
        errors.push("Total points must be greater than 0 for hybrid allocation")
      }
      if (Math.abs(totalPercentage - 100) > 0.01) {
        errors.push(`Total percentage must equal 100%. Current total: ${totalPercentage.toFixed(2)}%`)
      }
      if (!formData.hybridPointsWeight || !formData.hybridPercentageWeight) {
        errors.push("Hybrid weights are required for hybrid allocation")
      }
      if (formData.hybridPointsWeight && formData.hybridPercentageWeight) {
        const totalWeight = formData.hybridPointsWeight + formData.hybridPercentageWeight
        if (Math.abs(totalWeight - 1) > 0.01) {
          errors.push(`Hybrid weights must sum to 1.0. Current sum: ${totalWeight.toFixed(2)}`)
        }
      }
    }

    // Validate employee allocations
    formData.employeeAllocations.forEach((emp, index) => {
      if (!emp.employeeId) {
        errors.push(`Employee ${index + 1}: Employee ID is required`)
      }
      if (emp.baseSalary < 0) {
        errors.push(`Employee ${index + 1}: Base salary cannot be negative`)
      }
      if (formData.allocationMethod === "points" && (emp.points || 0) < 0) {
        errors.push(`Employee ${index + 1}: Points cannot be negative`)
      }
      if (formData.allocationMethod === "percentage" && (emp.percentage || 0) < 0) {
        errors.push(`Employee ${index + 1}: Percentage cannot be negative`)
      }
    })

    // Calculate totals for validation
    const totalPoints = formData.employeeAllocations.reduce((sum, emp) => sum + (emp.points || 0), 0)
    const totalPercentage = formData.employeeAllocations.reduce((sum, emp) => sum + (emp.percentage || 0), 0)

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      totalPoints: totalPoints > 0 ? totalPoints : undefined,
      totalPercentage: totalPercentage > 0 ? totalPercentage : undefined,
      pointsValue: totalPoints > 0 ? formData.totalServiceCharge / totalPoints : undefined,
      percentageValue: totalPercentage > 0 ? formData.totalServiceCharge * (totalPercentage / 100) : undefined
    }
  }

  const calculateServiceChargeAllocation = (formData: ServiceChargeFormData): ServiceChargeEmployeeAllocation[] => {
    const validation = validateServiceChargeAllocation(formData)
    if (!validation.isValid) {
      throw new Error(`Validation failed: ${validation.errors.join(', ')}`)
    }

    const allocations: ServiceChargeEmployeeAllocation[] = []

    formData.employeeAllocations.forEach(empForm => {
      const employee = hrState.employees.find(emp => emp.id === empForm.employeeId)
      if (!employee) return

      let allocatedAmount = 0
      let points = empForm.points || 0
      let percentage = empForm.percentage || 0

      // Calculate allocation based on method
      if (formData.allocationMethod === "points") {
        const totalPoints = validation.totalPoints || 1
        allocatedAmount = (points / totalPoints) * formData.totalServiceCharge
      } else if (formData.allocationMethod === "percentage") {
        allocatedAmount = (percentage / 100) * formData.totalServiceCharge
      } else if (formData.allocationMethod === "hybrid") {
        const pointsAllocation = (points / (validation.totalPoints || 1)) * formData.totalServiceCharge * (formData.hybridPointsWeight || 0)
        const percentageAllocation = (percentage / 100) * formData.totalServiceCharge * (formData.hybridPercentageWeight || 0)
        allocatedAmount = pointsAllocation + percentageAllocation
      }

      // Calculate gross pay (base salary + allocated amount)
      const grossPay = empForm.baseSalary + allocatedAmount

      // Calculate deductions
      const taxRate = 0.20 // 20% tax rate
      const nationalInsuranceRate = 0.12
      const pensionRate = employee.payType === 'salary' ? 0.05 : 0.03
      const insuranceRate = 0.03

      const deductions = {
        tax: grossPay * taxRate,
        nationalInsurance: grossPay * nationalInsuranceRate,
        pension: grossPay * pensionRate,
        insurance: grossPay * insuranceRate,
        other: 0
      }

      const totalDeductions = Object.values(deductions).reduce((sum, val) => sum + val, 0)
      const netPay = grossPay - totalDeductions

      allocations.push({
        id: `sca_${empForm.employeeId}_${Date.now()}`,
        allocationId: formData.id || `allocation_${Date.now()}`,
        employeeId: empForm.employeeId,
        employeeName: `${employee.firstName} ${employee.lastName}`,
        department: employee.department || 'Unknown',
        role: employee.position || 'Unknown',
        points: points > 0 ? points : undefined,
        percentage: percentage > 0 ? percentage : undefined,
        allocatedAmount: Math.round(allocatedAmount * 100) / 100,
        baseSalary: empForm.baseSalary,
        grossPay: Math.round(grossPay * 100) / 100,
        deductions: {
          tax: Math.round(deductions.tax * 100) / 100,
          nationalInsurance: Math.round(deductions.nationalInsurance * 100) / 100,
          pension: Math.round(deductions.pension * 100) / 100,
          insurance: Math.round(deductions.insurance * 100) / 100,
          other: deductions.other
        },
        totalDeductions: Math.round(totalDeductions * 100) / 100,
        netPay: Math.round(netPay * 100) / 100,
        status: "pending",
        notes: empForm.notes
      })
    })

    return allocations
  }

  const handleServiceChargeAllocationChange = (field: string, value: any) => {
    setServiceChargeFormData(prev => ({
      ...prev,
      [field]: value
    }))
  }

  const handleEmployeeAllocationChange = (index: number, field: string, value: any) => {
    setServiceChargeFormData(prev => ({
      ...prev,
      employeeAllocations: prev.employeeAllocations.map((emp, i) => 
        i === index ? { ...emp, [field]: value } : emp
      )
    }))
  }

  const addEmployeeToAllocation = () => {
    setServiceChargeFormData(prev => ({
      ...prev,
      employeeAllocations: [
        ...prev.employeeAllocations,
        {
          employeeId: "",
          baseSalary: 0,
          points: 0,
          percentage: 0
        }
      ]
    }))
  }

  const removeEmployeeFromAllocation = (index: number) => {
    setServiceChargeFormData(prev => ({
      ...prev,
      employeeAllocations: prev.employeeAllocations.filter((_, i) => i !== index)
    }))
  }

  const generateServiceChargePreview = () => {
    try {
      const preview = calculateServiceChargeAllocation(serviceChargeFormData)
      setServiceChargePreview(preview)
      setShowServiceChargePreview(true)
    } catch (error) {
      setNotification({ 
        message: `Preview generation failed: ${error instanceof Error ? error.message : 'Unknown error'}`, 
        type: "error" 
      })
    }
  }

  const finalizeServiceChargeAllocation = async () => {
    try {
      setLoading(true)
      
      const validation = validateServiceChargeAllocation(serviceChargeFormData)
      if (!validation.isValid) {
        setNotification({ 
          message: `Validation failed: ${validation.errors.join(', ')}`, 
          type: "error" 
        })
        return
      }

      const allocations = calculateServiceChargeAllocation(serviceChargeFormData)
      
      // Create service charge allocation record
      const allocationRecord: ServiceChargeAllocation = {
        id: `sca_${Date.now()}`,
        payPeriodId: `period_${Date.now()}`,
        payPeriodStart: serviceChargeFormData.payPeriodStart!.toISOString().split('T')[0],
        payPeriodEnd: serviceChargeFormData.payPeriodEnd!.toISOString().split('T')[0],
        totalServiceCharge: serviceChargeFormData.totalServiceCharge,
        totalTips: serviceChargeFormData.totalTips,
        allocationMethod: serviceChargeFormData.allocationMethod,
        pointsTotal: validation.totalPoints,
        percentageTotal: validation.totalPercentage,
        hybridPointsWeight: serviceChargeFormData.hybridPointsWeight,
        hybridPercentageWeight: serviceChargeFormData.hybridPercentageWeight,
        status: "finalized",
        createdAt: new Date().toISOString(),
        finalizedAt: new Date().toISOString(),
        finalizedBy: currentUserId,
        notes: serviceChargeFormData.notes,
        auditTrail: [{
          id: `audit_${Date.now()}`,
          allocationId: `sca_${Date.now()}`,
          action: "finalized",
        performedBy: currentUserId,
          performedAt: new Date().toISOString(),
          notes: "Service charge allocation finalized"
        }]
      }

      // Convert to payroll records and save
      const payrollRecords = allocations.map(allocation => ({
        id: `payroll_sca_${allocation.employeeId}_${Date.now()}`,
        employeeId: allocation.employeeId,
        employeeName: allocation.employeeName,
        periodId: `period_sca_${Date.now()}`,
        periodStartDate: new Date(allocationRecord.payPeriodStart).getTime(),
        periodEndDate: new Date(allocationRecord.payPeriodEnd).getTime(),
        payPeriodStart: allocationRecord.payPeriodStart,
        payPeriodEnd: allocationRecord.payPeriodEnd,
        regularHours: 0, // Service charge doesn't track hours
        overtimeHours: 0,
        totalHours: 0,
        hoursWorked: 0, // Service charge doesn't track hours
        hourlyRate: 0,
        regularPay: allocation.baseSalary,
        overtimePay: 0,
        bonuses: allocation.allocatedAmount, // Service charge as bonus
        grossPay: allocation.grossPay,
        totalGross: allocation.grossPay,
        deductions: {
          tax: allocation.deductions?.tax || 0,
          insurance: allocation.deductions?.insurance || 0,
          retirement: 0,
          other: allocation.deductions?.other || 0
        },
        totalDeductions: allocation.totalDeductions,
        netPay: allocation.netPay,
        totalNet: allocation.netPay,
        status: "pending" as const,
        paymentMethod: "direct_deposit" as const,
        paymentDate: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        notes: `Service charge allocation: ${allocation.allocatedAmount.toFixed(2)}`,
        // Add required HMRC fields with defaults
        taxYear: "2024-25",
        taxPeriod: 1,
        periodType: "monthly" as const,
        taxableGrossPay: allocation.allocatedAmount,
        niableGrossPay: allocation.allocatedAmount,
        pensionableGrossPay: allocation.allocatedAmount,
        taxCode: hrState.employees.find(e => e.id === allocation.employeeId)?.taxCode || "1257L",
        taxCodeBasis: "cumulative" as const,
        taxDeductions: 0,
        taxPaidYTD: 0,
        niCategory: hrState.employees.find(e => e.id === allocation.employeeId)?.niCategory || "A",
        employeeNIDeductions: 0,
        employerNIContributions: 0,
        employeeNIPaidYTD: 0,
        employerNIPaidYTD: 0,
        studentLoanDeductions: 0,
        employeePensionDeductions: 0,
        employerPensionContributions: 0,
        employeePensionPaidYTD: 0,
        employerPensionPaidYTD: 0,
        legacyDeductions: {
          tax: 0,
          insurance: 0,
          retirement: 0,
          other: 0
        },
        ytdData: {
          grossPayYTD: allocation.allocatedAmount,
          taxablePayYTD: allocation.allocatedAmount,
          taxPaidYTD: 0,
          niablePayYTD: allocation.allocatedAmount,
          employeeNIPaidYTD: 0,
          employerNIPaidYTD: 0,
          pensionablePayYTD: allocation.allocatedAmount,
          employeePensionYTD: 0,
          employerPensionYTD: 0
        }
      }))

      // Save payroll records
      for (const record of payrollRecords) {
        await addPayroll(record as any)
      }

      // Save service charge allocation
      setServiceChargeAllocations(prev => [...prev, allocationRecord])

      setNotification({ 
        message: `Service charge allocation finalized for ${allocations.length} employees`, 
        type: "success" 
      })

      setShowServiceChargeDialog(false)
      setShowServiceChargePreview(false)
      
      // Reset form
      setServiceChargeFormData({
        payPeriodStart: null,
        payPeriodEnd: null,
        totalServiceCharge: 0,
        totalTips: 0,
        allocationMethod: "points",
        employeeAllocations: []
      })

    } catch (error) {
      console.error("Error finalizing service charge allocation:", error)
      setNotification({ 
        message: "Error finalizing service charge allocation", 
        type: "error" 
      })
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    // Would implement wage stream requests loading
    setWageRequests([]) // Placeholder to avoid unused setter warning
  }, [])
  const [periodFormData, setPeriodFormData] = useState<{
    name: string
    startDate: Date
    endDate: Date
    payDate: Date
    status: "draft" | "processing" | "completed" | "closed"
  }>({
    name: `Pay Period ${format(new Date(), "MMMM yyyy")}`,
    startDate: startOfMonth(new Date()),
    endDate: endOfMonth(new Date()),
    payDate: new Date(new Date().setDate(new Date().getDate() + 5)),
    status: "draft",
  })
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [itemToDelete, setItemToDelete] = useState<{ id: string; type: "payroll" | "period" } | null>(null)

  // Derived data
  const paymentMethods = ["Direct Deposit", "Check", "Cash", "Bank Transfer"]
  const statuses = ["Pending", "Processing", "Completed", "Cancelled"]

  const filteredPayrollRecords = useMemo(() => {
    const dateRange = getDateRange()
    
    
    const filtered = payrollRecords.filter((record) => {
      const matchesSearch =
        searchQuery === "" ||
        record.employeeName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        record.id.toLowerCase().includes(searchQuery.toLowerCase())

      const matchesStatus = selectedStatus === "" || record.status === selectedStatus
      const matchesPaymentMethod = selectedPaymentMethod === "" || record.paymentMethod === selectedPaymentMethod

      // Filter by date range for Records tab (tab 0)
      let matchesPeriod = true
      if (currentTab === 0) {
        // Handle different date formats
        let recordStart: Date
        try {
          // Try parsing as ISO string first
          recordStart = parseISO(record.payPeriodStart)
          // If that fails or gives invalid date, try parsing as regular date
          if (isNaN(recordStart.getTime())) {
            recordStart = new Date(record.payPeriodStart)
          }
        } catch (error) {
          recordStart = new Date(record.payPeriodStart)
        }
        
        matchesPeriod = recordStart >= dateRange.start && recordStart <= dateRange.end
        
      }

      return matchesSearch && matchesStatus && matchesPaymentMethod && matchesPeriod
    })
    
    return filtered
  }, [payrollRecords, searchQuery, selectedStatus, selectedPaymentMethod, currentTab, selectedDate, dateType])

  // Sort filtered records
  const sortedRecords = useMemo(() => {
    const getValue = (r: Payroll, key: string) => {
      switch (key) {
        case "id":
          return r.id
        case "employee":
        case "employeeName":
          return r.employeeName || ""
        case "payPeriod":
        case "payPeriodStart":
          return r.payPeriodStart
        case "gross":
        case "totalGross":
          return r.totalGross ?? 0
        case "net":
        case "totalNet":
          return r.totalNet ?? 0
        case "paymentMethod":
          return r.paymentMethod || ""
        case "paymentDate":
          return r.paymentDate || ""
        case "status":
          return r.status || ""
        default:
          return (r as any)[key]
      }
    }

    const copy = [...filteredPayrollRecords]
    copy.sort((a, b) => {
      const av = getValue(a, sortBy)
      const bv = getValue(b, sortBy)

      // Handle dates
      const isDateKey = sortBy === "paymentDate" || sortBy === "payPeriodStart" || sortBy === "payPeriod"
      let cmp = 0
      if (isDateKey) {
        const ad = av ? Date.parse(av as string) : 0
        const bd = bv ? Date.parse(bv as string) : 0
        cmp = ad - bd
      } else if (typeof av === "number" && typeof bv === "number") {
        cmp = av - bv
      } else {
        const as = (av ?? "").toString().toLowerCase()
        const bs = (bv ?? "").toString().toLowerCase()
        cmp = as.localeCompare(bs)
      }

      return sortOrder === "asc" ? cmp : -cmp
    })
    return copy
  }, [filteredPayrollRecords, sortBy, sortOrder])

  // Pagination
  const paginatedRecords = useMemo(() => {
    return sortedRecords.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)
  }, [sortedRecords, page, rowsPerPage])

  // Data now comes from HR context, no need to load separately
  // useEffect(() => {
  //   Data is loaded by HRContext automatically
  // }, [])

  // Note: Data is now loaded automatically by HRContext with progressive loading and caching
  // No need to manually refresh - context handles all data loading efficiently
  // Only refresh if explicitly needed (e.g., after creating/updating data)
  useEffect(() => {
    // Data is available from context automatically
    // keep quiet
  }, [hrState.employees.length, hrState.payrollRecords.length])

  // Payroll data is automatically loaded through HR context

  const handlePeriodDateChange = (date: Date | null, field: string) => {
    if (date) {
      setPeriodFormData((prev) => ({
        ...prev,
        [field]: date,
      }))
    }
  }

  const handlePeriodInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target
    setPeriodFormData((prev) => ({
      ...prev,
      [name]: value,
    }))
  }

  const handlePeriodSelectChange = (e: any) => {
    const { name, value } = e.target
    setPeriodFormData((prev) => ({
      ...prev,
      [name]: value,
    }))
  }

  const handleClosePeriodDialog = () => {
    setPeriodsDialogOpen(false)
  }

  const handleSubmitPeriod = async () => {
    try {
      const periodData = {
        name: periodFormData.name,
        startDate: format(periodFormData.startDate, "yyyy-MM-dd"),
        endDate: format(periodFormData.endDate, "yyyy-MM-dd"),
        payDate: format(periodFormData.payDate, "yyyy-MM-dd"),
        status: periodFormData.status,
      }

      // Note: Payroll periods functionality would need to be added to HRContext

      setNotification({ message: "Pay period created successfully", type: "success" })
      // Data will be refreshed automatically by HRContext
      handleClosePeriodDialog()
    } catch (err) {
      console.error("Error creating pay period:", err)
      setNotification({ message: "Failed to create pay period", type: "error" })
    }
  }


  const handleClosePayrollCRUD = () => {
    setPayrollCRUDModalOpen(false)
    setSelectedPayrollForCRUD(null)
    setCrudMode('create')
  }

  const handleSavePayrollCRUD = async (submission: any) => {
    if (!canMutate) return
    if (!submission?.employeeId) {
      setNotification({ message: "Please select an employee", type: "error" })
      return
    }
    setLoading(true)
    try {
      const employee = hrState.employees.find((e) => e.id === submission.employeeId)
      const existingRecord =
        crudMode === "edit" && submission.id
          ? (hrState.payrollRecords || []).find((p) => p.id === submission.id) ?? null
          : null

      const payrollPayload = buildPayrollPayloadFromCrudSubmission(submission, employee, existingRecord)

      const validation = validatePayrollCompliance(payrollPayload as any, employee)
      if (validation.errors.length > 0) {
        setNotification({
          message: `Compliance errors: ${validation.errors.join(", ")}`,
          type: "error",
        })
        return
      }
      if (validation.warnings.length > 0) {
        setNotification({
          message: `Warnings: ${validation.warnings.join(", ")}`,
          type: "warning",
        })
      }

      if (crudMode === "create") {
        await addPayroll(payrollPayload as any)
        setNotification({ message: "Payroll record created successfully", type: "success" })
      } else if (crudMode === "edit" && existingRecord) {
        await updatePayrollRecord(existingRecord.id, payrollPayload as any)
        setNotification({ message: "Payroll record updated successfully", type: "success" })
      }

      try {
        removeWorkspaceFormDraft(location.pathname, {
          crudEntity: "payrollManagementModal1",
          crudMode,
          id: existingRecord?.id,
          itemLabel: existingRecord?.employeeName,
        })
      } catch {
        // ignore
      }
      handleClosePayrollCRUD()
      await refreshPayrolls()
    } catch (error) {
      console.error("Error saving payroll:", error)
      setNotification({
        message: `Failed to ${crudMode === "create" ? "create" : "update"} payroll record`,
        type: "error",
      })
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteClick = (id: string, type: "payroll" | "period") => {
    if (!canRemove) return
    setItemToDelete({ id, type })
    setDeleteConfirmOpen(true)
  }

  const handleConfirmDelete = async () => {
    if (!canRemove) return
    if (!itemToDelete) return

    try {
      if (itemToDelete.type === "payroll") {
        await deletePayrollRecord(itemToDelete.id)
      } else {
        // Note: Payroll periods deletion would need to be added to HRContext
      }

      setNotification({
        message: `${itemToDelete.type === "payroll" ? "Payroll record" : "Pay period"} deleted successfully`,
        type: "success",
      })
      // Data will be refreshed automatically by HRContext
    } catch (err) {
      console.error("Error deleting item:", err)
      setNotification({ message: "Failed to delete item", type: "error" })
    } finally {
      setDeleteConfirmOpen(false)
      setItemToDelete(null)
    }
  }

  // Format currency
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: "GBP",
    }).format(amount)
  }

  // Get status color
  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case "paid":
      case "completed":
        return "success"
      case "approved":
      case "processing":
        return "warning"
      case "pending":
      case "draft":
        return "info"
      case "cancelled":
      case "closed":
        return "error"
      default:
        return "default"
    }
  }

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns}>
      <Box sx={{ width: "100%" }}>
        {/* Error Message */}
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}

        <AltStatsSection
          sx={{ px: 2, mb: { xs: 2, sm: 3 } }}
          stats={[
            {
              value: formatCurrency(
                filteredPayrollRecords.reduce((sum, record) => sum + (record.totalGross || 0), 0),
              ),
              label: "Total Payroll (Selected Period)",
              color: "primary",
              icon: <PaymentsIcon />,
            },
            {
              value: filteredPayrollRecords.filter((record) => record.status?.toLowerCase() === "pending").length,
              label: "Pending Payments",
              color: "warning",
              icon: <PendingIcon />,
            },
            {
              value: filteredPayrollRecords.filter((record) => {
                const s = record.status?.toLowerCase()
                return s === "paid" || s === "completed"
              }).length,
              label: "Completed Payments",
              color: "success",
              icon: <CheckCircleIcon />,
            },
            {
              value: formatCurrency(
                filteredPayrollRecords.length > 0
                  ? filteredPayrollRecords.reduce((sum, record) => sum + (record.totalNet || 0), 0) /
                      filteredPayrollRecords.length
                  : 0,
              ),
              label: "Average Pay",
              color: "info",
              icon: <AccountBalanceWalletIcon />,
            },
          ]}
        />

        {/* No loading UI — render and let data fill in */}
        <>
          {/* DataHeader */}
            <DataHeader
              showDateControls={true}
              currentDate={selectedDate}
              onDateChange={handleDateChange}
              dateType={dateType}
              onDateTypeChange={handleDateTypeChange}
              availableDateTypes={
                currentTab === 1
                  ? ["week", "custom"]
                  : currentTab === 2
                    ? ["week", "month", "custom"]
                    : ["day", "week", "month", "custom"]
              }
              searchTerm={searchQuery}
              onSearchChange={setSearchQuery}
              searchPlaceholder="Search employees or records..."
              filters={filters}
              filtersExpanded={filtersExpanded}
              onFiltersToggle={() => setFiltersExpanded(!filtersExpanded)}
              sortOptions={sortOptions}
              sortValue={sortBy}
              sortDirection={sortOrder}
              onSortChange={handleSortChange}
              onCreateNew={currentTab === 0 ? handleCreateNew : undefined}
              createButtonLabel={currentTab === 0 ? "Add Payroll Record" : undefined}
              createDisabled={!canMutate}
              createDisabledTooltip="You don't have permission to create or edit payroll."
              onExportCSV={handleExportCSV}
              additionalButtons={
                currentTab === 1
                  ? [
                      {
                        label: "Generate",
                        icon: <PaymentsIcon />,
                        onClick: generatePayroll,
                        color: "primary",
                        disabled: loading,
                        tooltip: "Generate payroll from scheduled shifts for the selected period",
                      },
                      {
                        label: "Save",
                        icon: <SaveIcon />,
                        onClick: savePayroll,
                        color: "success",
                        disabled: loading || !isPayrollGenerated || generatedPayrollRecords.length === 0,
                        tooltip: "Save generated payroll records",
                      },
                    ]
                  : currentTab === 0
                    ? []
                    : []
              }
              additionalControls={
                <Box sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.5,
                  flexWrap: 'nowrap',
                  minWidth: 0
                }}>
                  <Button
                    variant={currentTab === 0 ? "contained" : "outlined"}
                    size="small"
                    onClick={() => setCurrentTab(0)}
                    sx={
                      currentTab === 0
                        ? { 
                            bgcolor: "white", 
                            color: themeConfig.brandColors.navy, 
                            "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
                            whiteSpace: "nowrap"
                          }
                        : { 
                            color: "white", 
                            borderColor: alpha(themeConfig.brandColors.offWhite, 0.5), 
                            "&:hover": { borderColor: "white", bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1) },
                            whiteSpace: "nowrap"
                          }
                    }
                  >
                    Records
                  </Button>
                  <Button
                    variant={currentTab === 1 ? "contained" : "outlined"}
                    size="small"
                    onClick={() => setCurrentTab(1)}
                    sx={
                      currentTab === 1
                        ? { 
                            bgcolor: "white", 
                            color: themeConfig.brandColors.navy, 
                            "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
                            whiteSpace: "nowrap"
                          }
                        : { 
                            color: "white", 
                            borderColor: alpha(themeConfig.brandColors.offWhite, 0.5), 
                            "&:hover": { borderColor: "white", bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1) },
                            whiteSpace: "nowrap"
                          }
                    }
                  >
                    Generation
                  </Button>
                  <Button
                    variant={currentTab === 2 ? "contained" : "outlined"}
                    size="small"
                    onClick={() => setCurrentTab(2)}
                    sx={
                      currentTab === 2
                        ? { 
                            bgcolor: "white", 
                            color: themeConfig.brandColors.navy, 
                            "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
                            whiteSpace: "nowrap"
                          }
                        : { 
                            color: "white", 
                            borderColor: alpha(themeConfig.brandColors.offWhite, 0.5), 
                            "&:hover": { borderColor: "white", bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1) },
                            whiteSpace: "nowrap"
                          }
                    }
                  >
                    Service Charge
                  </Button>
                </Box>
              }
            />

            {/* Tab Content */}
            {currentTab === 0 && (
              <>
                {/* Payroll Analytics Dashboard */}
                {(() => {
                  const analytics = calculatePayrollAnalytics()
                  return (
                    <StatsSection
                      stats={[
                        {
                          label: "Total Records",
                          value: analytics.recordCount.toString(),
                          color: "primary"
                        },
                        {
                          label: "Total Gross Pay",
                          value: `£${analytics.totalGross.toFixed(2)}`,
                          color: "success"
                        },
                        {
                          label: "Total Deductions",
                          value: `£${analytics.totalDeductions.toFixed(2)}`,
                          color: "warning"
                        },
                        {
                          label: "Total Net Pay",
                          value: `£${analytics.totalNet.toFixed(2)}`,
                          color: "info"
                        },
                        {
                          label: "Total Hours",
                          value: analytics.totalHours.toString(),
                          color: "secondary"
                        },
                        {
                          label: "Overtime Hours",
                          value: analytics.totalOvertimeHours.toString(),
                          color: "error"
                        }
                      ]}
                      columns={6}
                    />
                  )
                })()}

            {/* Bulk Operations Toolbar */}
            {selectedPayrollRecords.length > 0 && (
              <Paper sx={{ p: 2, mb: 2, bgcolor: 'primary.light', color: themeConfig.brandColors.offWhite }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <Typography variant="h6">
                    {selectedPayrollRecords.length} record(s) selected
                  </Typography>
                  <Button
                    variant="contained"
                    color="secondary"
                    onClick={handleBulkApproveWithHMRC}
                    disabled={loading}
                  >
                    Approve & Submit to HMRC
                  </Button>
                  <Button
                    variant="contained"
                    color="info"
                    onClick={handleBulkHMRCSubmission}
                    disabled={loading}
                  >
                    Submit to HMRC
                  </Button>
                  <Button
                    variant="contained"
                    color="warning"
                    onClick={() => {
                      setBulkAction("reject")
                      setShowBulkDialog(true)
                    }}
                    disabled={loading}
                  >
                    Reject Selected
                  </Button>
                  <Button
                    variant="contained"
                    color="error"
                    onClick={() => {
                      setBulkAction("delete")
                      setShowBulkDialog(true)
                    }}
                    disabled={loading}
                  >
                    Delete Selected
                  </Button>
                  <Button
                    variant="outlined"
                    color="inherit"
                    onClick={() => {
                      setBulkAction("export")
                      handleBulkAction()
                    }}
                    disabled={loading}
                  >
                    Export Selected
                  </Button>
                  <Button
                    variant="text"
                    color="inherit"
                    onClick={() => setSelectedPayrollRecords([])}
                  >
                    Clear Selection
                  </Button>
                </Box>
              </Paper>
            )}
            
            {/* Payroll Records Table */}
            <TableContainer component={Paper}>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox">
                      <input
                        type="checkbox"
                        checked={selectedPayrollRecords.length === filteredPayrollRecords.length && filteredPayrollRecords.length > 0}
                        onChange={(e) => handleSelectAllPayrollRecords(e.target.checked)}
                      />
                    </TableCell>
                    <TableCell
                      align="center"
                      sx={{ 
                        textAlign: 'center !important',
                        padding: '16px 16px',
                        cursor: "pointer",
                        userSelect: 'none',
                        '&:hover': {
                          backgroundColor: 'rgba(0, 0, 0, 0.04)'
                        }
                      }}
                      onClick={() => {
                        if (sortBy === "id") setSortOrder(sortOrder === "asc" ? "desc" : "asc")
                        else {
                          setSortBy("id"); setSortOrder("asc")
                        }
                      }}
                    >
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>ID</Typography>
                        {sortBy === "id" && (
                          <Box sx={{ display: 'flex', alignItems: 'center' }}>
                            {sortOrder === 'asc' ? '↑' : '↓'}
                          </Box>
                        )}
                      </Box>
                    </TableCell>
                    <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', cursor: "pointer", userSelect: 'none', '&:hover': { backgroundColor: 'rgba(0, 0, 0, 0.04)' } }} onClick={() => { if (sortBy === "employeeName") setSortOrder(sortOrder === "asc" ? "desc" : "asc"); else { setSortBy("employeeName"); setSortOrder("asc") } }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Employee</Typography>
                        {sortBy === "employeeName" && (<Box sx={{ display: 'flex', alignItems: 'center' }}>{sortOrder === 'asc' ? '↑' : '↓'}</Box>)}
                      </Box>
                    </TableCell>
                    <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', cursor: "pointer", userSelect: 'none', '&:hover': { backgroundColor: 'rgba(0, 0, 0, 0.04)' } }} onClick={() => { if (sortBy === "payPeriodStart") setSortOrder(sortOrder === "asc" ? "desc" : "asc"); else { setSortBy("payPeriodStart"); setSortOrder("asc") } }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Pay Period</Typography>
                        {sortBy === "payPeriodStart" && (<Box sx={{ display: 'flex', alignItems: 'center' }}>{sortOrder === 'asc' ? '↑' : '↓'}</Box>)}
                      </Box>
                    </TableCell>
                    <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', cursor: "pointer", userSelect: 'none', '&:hover': { backgroundColor: 'rgba(0, 0, 0, 0.04)' } }} onClick={() => { if (sortBy === "totalGross") setSortOrder(sortOrder === "asc" ? "desc" : "asc"); else { setSortBy("totalGross"); setSortOrder("asc") } }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Gross Pay</Typography>
                        {sortBy === "totalGross" && (<Box sx={{ display: 'flex', alignItems: 'center' }}>{sortOrder === 'asc' ? '↑' : '↓'}</Box>)}
                      </Box>
                    </TableCell>
                    <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', cursor: "pointer", userSelect: 'none', '&:hover': { backgroundColor: 'rgba(0, 0, 0, 0.04)' } }} onClick={() => { if (sortBy === "totalNet") setSortOrder(sortOrder === "asc" ? "desc" : "asc"); else { setSortBy("totalNet"); setSortOrder("asc") } }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Net Pay</Typography>
                        {sortBy === "totalNet" && (<Box sx={{ display: 'flex', alignItems: 'center' }}>{sortOrder === 'asc' ? '↑' : '↓'}</Box>)}
                      </Box>
                    </TableCell>
                    <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', cursor: "pointer", userSelect: 'none', '&:hover': { backgroundColor: 'rgba(0, 0, 0, 0.04)' } }} onClick={() => { if (sortBy === "paymentMethod") setSortOrder(sortOrder === "asc" ? "desc" : "asc"); else { setSortBy("paymentMethod"); setSortOrder("asc") } }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Payment Method</Typography>
                        {sortBy === "paymentMethod" && (<Box sx={{ display: 'flex', alignItems: 'center' }}>{sortOrder === 'asc' ? '↑' : '↓'}</Box>)}
                      </Box>
                    </TableCell>
                    <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', cursor: "pointer", userSelect: 'none', '&:hover': { backgroundColor: 'rgba(0, 0, 0, 0.04)' } }} onClick={() => { if (sortBy === "paymentDate") setSortOrder(sortOrder === "asc" ? "desc" : "asc"); else { setSortBy("paymentDate"); setSortOrder("asc") } }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Payment Date</Typography>
                        {sortBy === "paymentDate" && (<Box sx={{ display: 'flex', alignItems: 'center' }}>{sortOrder === 'asc' ? '↑' : '↓'}</Box>)}
                      </Box>
                    </TableCell>
                    <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', cursor: "pointer", userSelect: 'none', '&:hover': { backgroundColor: 'rgba(0, 0, 0, 0.04)' } }} onClick={() => { if (sortBy === "status") setSortOrder(sortOrder === "asc" ? "desc" : "asc"); else { setSortBy("status"); setSortOrder("asc") } }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Status</Typography>
                        {sortBy === "status" && (<Box sx={{ display: 'flex', alignItems: 'center' }}>{sortOrder === 'asc' ? '↑' : '↓'}</Box>)}
                      </Box>
                    </TableCell>
                    <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', userSelect: 'none' }}><Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>HMRC Status</Typography></TableCell>
                    <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', userSelect: 'none' }}><Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Payslip</Typography></TableCell>
                    <TableCell align="center" sx={{ textAlign: 'center !important', padding: '16px 16px', userSelect: 'none' }}><Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>Actions</Typography></TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {paginatedRecords.length > 0 ? (
                    paginatedRecords.map((record) => (
                      <TableRow key={record.id} hover onClick={() => handleViewPayrollRecord(record)} sx={{ cursor: "pointer", '& > td': { paddingTop: 1, paddingBottom: 1 } }}>
                        <TableCell padding="checkbox" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={selectedPayrollRecords.includes(record.id)}
                            onChange={(e) => handleSelectPayrollRecord(record.id, e.target.checked)}
                          />
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }}>{record.id.substring(0, 8)}...</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }}>{record.employeeName}</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                          {format(parseISO(record.payPeriodStart), "dd MMM")} -{" "}
                          {format(parseISO(record.payPeriodEnd), "dd MMM yyyy")}
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }}>{formatCurrency(record.totalGross)}</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }}>{formatCurrency(record.totalNet)}</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }}>{record.paymentMethod}</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }}>{format(parseISO(record.paymentDate!), "dd MMM yyyy")}</TableCell>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                          <Chip
                            label={record.status}
                            color={
                              getStatusColor(record.status) as "success" | "warning" | "error" | "info" | "default"
                            }
                            size="small"
                          />
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                          {record.submittedToHMRC ? (
                            <Chip
                              label="Submitted"
                              color="success"
                              size="small"
                              title={record.fpsSubmissionDate ? `Submitted on ${new Date(record.fpsSubmissionDate).toLocaleDateString()}` : 'Submitted to HMRC'}
                            />
                          ) : record.status === 'approved' ? (
                            <Chip
                              label="Ready"
                              color="warning"
                              size="small"
                              title="Approved but not yet submitted to HMRC"
                            />
                          ) : (
                            <Chip
                              label="Pending"
                              color="default"
                              size="small"
                              title="Not yet approved"
                            />
                          )}
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }} onClick={(e) => e.stopPropagation()}>
                          {record.payslipUrl ? (
                            <Button size="small" href={record.payslipUrl} target="_blank" rel="noopener noreferrer">View</Button>
                          ) : (
                            <Button size="small" variant="outlined" onClick={() => handleGeneratePayslip(record)}>Generate</Button>
                          )}
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                          <Box display="flex" gap={1} justifyContent="center">
                            <IconButton
                              size="small"
                              color="primary"
                              onClick={(e) => { e.stopPropagation(); handleEditPayroll(record); }}
                              disabled={!canMutate}
                              title={canMutate ? "Edit" : "No permission to edit"}
                            >
                              <EditIcon />
                            </IconButton>
                            <IconButton
                              size="small"
                              color="error"
                              onClick={(e) => { e.stopPropagation(); handleDeleteClick(record.id, "payroll"); }}
                              disabled={!canRemove}
                              title={canRemove ? "Delete" : "No permission to delete"}
                            >
                              <DeleteIcon />
                            </IconButton>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={12} align="center" sx={{ py: 3, border: "none" }}>
                        <EmptyStateCard
                          icon={PaymentsIcon}
                          title="No payroll records found"
                          description="Generate payroll or adjust your search/filters."
                          cardSx={{ maxWidth: 560, mx: "auto", boxShadow: "none" }}
                          contentSx={{ py: 2 }}
                        />
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>

            {/* Pagination */}
            <TablePagination
              rowsPerPageOptions={[5, 10, 25]}
              component="div"
              count={filteredPayrollRecords.length}
              rowsPerPage={rowsPerPage}
              page={page}
              onPageChange={(_, newPage) => setPage(newPage)}
              onRowsPerPageChange={(event) => {
                setRowsPerPage(Number.parseInt(event.target.value, 10))
                setPage(0)
              }}
            />

            {/* Simple Wage Stream section */}
            {wageRequests.length > 0 && (
              <Paper sx={{ p: 2, mb: 3 }}>
                <Typography variant="h6" gutterBottom>Wage Stream Requests</Typography>
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Employee</TableCell>
                        <TableCell>Amount</TableCell>
                        <TableCell>Status</TableCell>
                        <TableCell>Requested</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {wageRequests.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell>{hrState.employees.find(e => e.id === r.employeeId)?.firstName} {hrState.employees.find(e => e.id === r.employeeId)?.lastName}</TableCell>
                          <TableCell>{formatCurrency(r.amount)}</TableCell>
                          <TableCell><Chip label={r.status} size="small" /></TableCell>
                          <TableCell>{new Date(r.requestDate).toLocaleDateString()}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Paper>
            )}
              </>
            )}




        {/* Payroll Generation Tab */}
        {currentTab === 1 && (
          <>
            {(() => {
              const range = getDateRange()
              const periodLabel = `${format(range.start, "d MMM")} – ${format(range.end, "d MMM yyyy")}`
              const totalGross = generatedPayrollRecords.reduce((s, r) => s + (r.grossPay || r.totalGross || 0), 0)
              const totalNet = generatedPayrollRecords.reduce((s, r) => s + (r.netPay || r.totalNet || 0), 0)

              return (
                <Box sx={{ mb: 2 }}>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                    Period: {periodLabel}
                    {generatedPayrollRecords.length > 0 && (
                      <>
                        {" · "}
                        {generatedPayrollRecords.length} employee{generatedPayrollRecords.length !== 1 ? "s" : ""}
                        {" · "}
                        Gross {formatCurrency(totalGross)}
                        {" · "}
                        Net {formatCurrency(totalNet)}
                      </>
                    )}
                  </Typography>

                  <TableContainer sx={{ border: 1, borderColor: "divider", borderRadius: 1 }}>
                    <Table size="small">
                      <TableHead sx={{ bgcolor: "action.hover" }}>
                        <TableRow>
                          <TableCell>Employee</TableCell>
                          <TableCell>Department</TableCell>
                          <TableCell align="right">Regular h</TableCell>
                          <TableCell align="right">Overtime h</TableCell>
                          <TableCell align="right">Rate</TableCell>
                          <TableCell align="right">Gross</TableCell>
                          <TableCell align="right">Deductions</TableCell>
                          <TableCell align="right">Net</TableCell>
                          <TableCell align="center">Shifts</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {generatedPayrollRecords.length > 0 ? (
                          generatedPayrollRecords.map((record) => {
                            const emp = hrState.employees?.find((e) => e.id === record.employeeId)
                            const regularH = record.regularHours ?? Math.max(0, (record.totalHours || record.hoursWorked || 0) - (record.overtimeHours || 0))
                            const overtimeH = record.overtimeHours || 0
                            const totalH = record.totalHours || record.hoursWorked || regularH + overtimeH
                            const deductions = record.totalDeductions ?? (
                              (record.deductions?.tax || 0) +
                              (record.deductions?.insurance || 0) +
                              (record.deductions?.other || 0)
                            )
                            return (
                              <TableRow
                                key={record.id || record.employeeId}
                                hover
                                sx={{
                                  bgcolor: totalH === 0 ? "warning.50" : undefined,
                                }}
                              >
                                <TableCell>
                                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                                    <Button
                                      variant="text"
                                      size="small"
                                      onClick={() => emp && handleEmployeeClick(emp)}
                                      sx={{ textTransform: "none", p: 0, minWidth: 0 }}
                                      disabled={!emp}
                                    >
                                      {record.employeeName || `${emp?.firstName || ""} ${emp?.lastName || ""}`.trim()}
                                    </Button>
                                    {totalH === 0 && (
                                      <Chip label="No hours" size="small" color="warning" variant="outlined" />
                                    )}
                                  </Box>
                                </TableCell>
                                <TableCell>{emp?.department || "—"}</TableCell>
                                <TableCell align="right">{regularH.toFixed(1)}</TableCell>
                                <TableCell align="right">{overtimeH.toFixed(1)}</TableCell>
                                <TableCell align="right">{formatCurrency(record.hourlyRate || emp?.hourlyRate || 0)}</TableCell>
                                <TableCell align="right">{formatCurrency(record.grossPay || record.totalGross || 0)}</TableCell>
                                <TableCell align="right">{formatCurrency(deductions)}</TableCell>
                                <TableCell align="right">{formatCurrency(record.netPay || record.totalNet || 0)}</TableCell>
                                <TableCell align="center">
                                  <IconButton size="small" onClick={() => emp && handleEmployeeClick(emp)} disabled={!emp}>
                                    <SearchIcon fontSize="small" />
                                  </IconButton>
                                </TableCell>
                              </TableRow>
                            )
                          })
                        ) : (
                          <TableRow>
                            <TableCell colSpan={9} sx={{ border: "none", py: 0 }}>
                              <EmptyStateCard
                                icon={PaymentsIcon}
                                title="No generated payroll"
                                description="Use Generate in the header to build payroll from scheduled shifts for the selected period, then Save."
                                cardSx={{ maxWidth: 560, mx: "auto", boxShadow: "none" }}
                                contentSx={{ py: 3 }}
                              />
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Box>
              )
            })()}

            {/* Employee shift details */}
            <Dialog 
              open={showEmployeeDetails} 
              onClose={() => setShowEmployeeDetails(false)}
              maxWidth="md"
              fullWidth
            >
              <DialogTitle>
                <Box display="flex" justifyContent="space-between" alignItems="center">
                  <Typography variant="h6">
                    {selectedEmployee ? `${selectedEmployee.firstName} ${selectedEmployee.lastName} - Payroll Details` : 'Employee Details'}
                  </Typography>
                  <IconButton onClick={() => setShowEmployeeDetails(false)} size="small">
                    <CloseIcon />
                  </IconButton>
                </Box>
              </DialogTitle>
              <DialogContent>
                {selectedEmployee && (
                  <Box>
                    <Typography variant="body2" color="text.secondary" gutterBottom>
                      {(() => {
                        const r = getDateRange()
                        return `Period: ${format(r.start, "d MMM")} – ${format(r.end, "d MMM yyyy")}`
                      })()}
                    </Typography>
                    
                    <TableContainer>
                      <Table>
                        <TableHead>
                          <TableRow>
                            <TableCell>Date</TableCell>
                            <TableCell>Start Time</TableCell>
                            <TableCell>End Time</TableCell>
                            <TableCell>Hours</TableCell>
                            <TableCell>Status</TableCell>
                            <TableCell>Shift Type</TableCell>
                            <TableCell>Notes</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {employeePayrollDetails.map((detail, index) => (
                            <TableRow key={index}>
                              <TableCell>{new Date(detail.date).toLocaleDateString()}</TableCell>
                              <TableCell>{detail.startTime}</TableCell>
                              <TableCell>{detail.endTime}</TableCell>
                              <TableCell>{detail.hours}</TableCell>
                              <TableCell>
                                <Chip 
                                  label={detail.status} 
                                  size="small" 
                                  color={detail.status === 'completed' ? 'success' : 'default'}
                                />
                              </TableCell>
                              <TableCell>{detail.shiftType}</TableCell>
                              <TableCell>{detail.notes || '-'}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </Box>
                )}
              </DialogContent>
              <DialogActions>
                <Button onClick={() => setShowEmployeeDetails(false)}>Close</Button>
        </DialogActions>
      </Dialog>

      {/* Bulk Action Confirmation Dialog */}
      <Dialog open={showBulkDialog} onClose={() => setShowBulkDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="h6">Confirm Bulk Action</Typography>
            <IconButton onClick={() => setShowBulkDialog(false)} size="small">
              <CloseIcon />
            </IconButton>
          </Box>
        </DialogTitle>
        <DialogContent>
          <Typography variant="body1" paragraph>
            Are you sure you want to {bulkAction} {selectedPayrollRecords.length} payroll record(s)?
          </Typography>
          <Typography variant="body2" color="text.secondary">
            This action cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowBulkDialog(false)} disabled={loading}>
            Cancel
          </Button>
          <Button 
            onClick={handleBulkAction} 
            variant="contained" 
            color={bulkAction === "delete" ? "error" : "primary"} 
            disabled={loading}
          >
            {`Confirm ${bulkAction}`}
          </Button>
        </DialogActions>
      </Dialog>

        {/* Create Pay Period Dialog */}
        <Dialog open={periodDialogOpen} onClose={handleClosePeriodDialog} maxWidth="md" fullWidth>
          <DialogTitle>
            <Box display="flex" justifyContent="space-between" alignItems="center">
              <Typography variant="h6">Create New Pay Period</Typography>
              <IconButton onClick={handleClosePeriodDialog} size="small">
                <CloseIcon />
              </IconButton>
            </Box>
          </DialogTitle>
          <DialogContent dividers>
            <Grid container spacing={2}>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Period Name"
                  name="name"
                  value={periodFormData.name}
                  onChange={handlePeriodInputChange}
                  required
                />
              </Grid>

              <Grid item xs={12} md={6}>
                <DatePicker
                  label="Start Date"
                  value={periodFormData.startDate}
                  onChange={(date) => handlePeriodDateChange(date, "startDate")}
                  slotProps={{ textField: { fullWidth: true, required: true } }}
                />
              </Grid>

              <Grid item xs={12} md={6}>
                <DatePicker
                  label="End Date"
                  value={periodFormData.endDate}
                  onChange={(date) => handlePeriodDateChange(date, "endDate")}
                  slotProps={{ textField: { fullWidth: true, required: true } }}
                />
              </Grid>

              <Grid item xs={12} md={6}>
                <DatePicker
                  label="Pay Date"
                  value={periodFormData.payDate}
                  onChange={(date) => handlePeriodDateChange(date, "payDate")}
                  slotProps={{ textField: { fullWidth: true, required: true } }}
                />
              </Grid>

              <Grid item xs={12} md={6}>
                <FormControl fullWidth required>
                  <InputLabel>Status</InputLabel>
                  <Select
                    name="status"
                    value={periodFormData.status}
                    onChange={handlePeriodSelectChange}
                    label="Status"
                  >
                    <MenuItem value="draft">Draft</MenuItem>
                    <MenuItem value="processing">Processing</MenuItem>
                    <MenuItem value="completed">Completed</MenuItem>
                    <MenuItem value="closed">Closed</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions>
            <Button variant="contained" onClick={handleSubmitPeriod}>
              Create Period
            </Button>
          </DialogActions>
        </Dialog>
          </>
        )}

        {/* Service Charge Allocation Tab Content */}
        {currentTab === 2 && (
          <ServiceChargeAllocationPage
            selectedDate={selectedDate}
            dateType={dateType === "month" ? "month" : "week"}
            onDateChange={handleDateChange}
            onDateTypeChange={(next) => setDateType(next === "month" ? "month" : "week")}
            hideLocalDateControls
          />
        )}


        {/* Delete Confirmation Dialog */}
        <Dialog open={deleteConfirmOpen} onClose={() => setDeleteConfirmOpen(false)}>
          <DialogTitle>Confirm Delete</DialogTitle>
          <DialogContent>
            <Typography>
              Are you sure you want to delete this {itemToDelete?.type === "payroll" ? "payroll record" : "pay period"}?
              This action cannot be undone.
            </Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={handleConfirmDelete} color="error" variant="contained">
              Delete
            </Button>
          </DialogActions>
        </Dialog>

        {/* Notification */}
        <Snackbar
          open={!!notification}
          autoHideDuration={6000}
          onClose={() => setNotification(null)}
          anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        >
          <Alert onClose={() => setNotification(null)} severity={notification?.type} sx={{ width: "100%" }}>
            {notification?.message}
          </Alert>
        </Snackbar>

        {/* Payroll record: CRUDModal + PayrollCRUDForm */}
        <CRUDModal
          open={payrollCRUDModalOpen}
          onClose={(reason) => {
            setPayrollCRUDModalOpen(false)
            if (isCrudModalHardDismiss(reason)) {
              const __workspaceOnClose = handleClosePayrollCRUD
              if (typeof __workspaceOnClose === "function") {
                __workspaceOnClose(reason)
              }
            }
          }}
          workspaceFormShortcut={{
            crudEntity: "payrollManagementModal1",
            crudMode,
            id: typeof selectedPayrollForCRUD?.id === "string" ? selectedPayrollForCRUD.id : undefined,
            itemLabel: (() => {
              const eid = selectedPayrollForCRUD?.employeeId
              if (!eid) return undefined
              const emp = hrState.employees?.find((e) => e.id === eid)
              return emp ? `${emp.firstName} ${emp.lastName}`.trim() : undefined
            })(),
          }}
          title={
            crudMode === "create"
              ? "Add payroll record"
              : crudMode === "edit"
                ? "Edit payroll record"
                : "View payroll record"
          }
          icon={<PaymentsIcon sx={{ color: "inherit" }} />}
          mode={crudMode}
          maxWidth="lg"
          formRef={payrollCRUDFormRef as RefObject<CRUDModalFormRef | null>}
          hideSaveButton={crudMode === "view"}
          onEdit={() => setCrudMode("edit")}
          onSave={crudMode !== "view" ? () => void payrollCRUDFormRef.current?.submit() : undefined}
        >
          <PayrollCRUDForm
            key={(selectedPayrollForCRUD as any)?.id ?? "new"}
            ref={payrollCRUDFormRef}
            payrollEntry={selectedPayrollForCRUD}
            mode={crudMode}
            onSave={handleSavePayrollCRUD}
            employees={hrState.employees}
            defaultPayPeriod={getDateRange()}
          />
        </CRUDModal>

        {/* Service Charge Allocation Dialog */}
        <Dialog 
          open={showServiceChargeDialog} 
          onClose={() => setShowServiceChargeDialog(false)}
          maxWidth="lg"
          fullWidth
        >
          <DialogTitle>Create Service Charge Allocation</DialogTitle>
          <DialogContent>
            <Grid container spacing={3} sx={{ mt: 1 }}>
              {/* Basic Information */}
              <Grid item xs={12}>
                <Typography variant="h6" gutterBottom>Basic Information</Typography>
              </Grid>
              
              <Grid item xs={12} md={6}>
                <DatePicker
                  label="Pay Period Start"
                  value={serviceChargeFormData.payPeriodStart}
                  onChange={(date) => handleServiceChargeAllocationChange('payPeriodStart', date)}
                />
              </Grid>
              
              <Grid item xs={12} md={6}>
                <DatePicker
                  label="Pay Period End"
                  value={serviceChargeFormData.payPeriodEnd}
                  onChange={(date) => handleServiceChargeAllocationChange('payPeriodEnd', date)}
                />
              </Grid>

              <Grid item xs={12} md={6}>
                <TextField
                  label="Total Service Charge"
                  type="number"
                  value={serviceChargeFormData.totalServiceCharge}
                  onChange={(e) => handleServiceChargeAllocationChange('totalServiceCharge', parseFloat(e.target.value) || 0)}
                  fullWidth
                  InputProps={{
                    startAdornment: <InputAdornment position="start">£</InputAdornment>
                  }}
                />
              </Grid>

              <Grid item xs={12} md={6}>
                <TextField
                  label="Total Tips"
                  type="number"
                  value={serviceChargeFormData.totalTips}
                  onChange={(e) => handleServiceChargeAllocationChange('totalTips', parseFloat(e.target.value) || 0)}
                  fullWidth
                  InputProps={{
                    startAdornment: <InputAdornment position="start">£</InputAdornment>
                  }}
                />
              </Grid>

              {/* Allocation Method */}
              <Grid item xs={12}>
                <Typography variant="h6" gutterBottom sx={{ mt: 2 }}>Allocation Method</Typography>
              </Grid>

              <Grid item xs={12} md={6}>
                <FormControl fullWidth>
                  <InputLabel>Allocation Method</InputLabel>
                  <Select
                    value={serviceChargeFormData.allocationMethod}
                    onChange={(e) => handleServiceChargeAllocationChange('allocationMethod', e.target.value)}
                    label="Allocation Method"
                  >
                    <MenuItem value="points">Points Based</MenuItem>
                    <MenuItem value="percentage">Percentage Based</MenuItem>
                    <MenuItem value="hybrid">Hybrid (Points + Percentage)</MenuItem>
                  </Select>
                </FormControl>
              </Grid>

              {serviceChargeFormData.allocationMethod === 'hybrid' && (
                <>
                  <Grid item xs={12} md={3}>
                    <TextField
                      label="Points Weight"
                      type="number"
                      value={serviceChargeFormData.hybridPointsWeight || 0}
                      onChange={(e) => handleServiceChargeAllocationChange('hybridPointsWeight', parseFloat(e.target.value) || 0)}
                      fullWidth
                      inputProps={{ min: 0, max: 1, step: 0.1 }}
                    />
                  </Grid>
                  <Grid item xs={12} md={3}>
                    <TextField
                      label="Percentage Weight"
                      type="number"
                      value={serviceChargeFormData.hybridPercentageWeight || 0}
                      onChange={(e) => handleServiceChargeAllocationChange('hybridPercentageWeight', parseFloat(e.target.value) || 0)}
                      fullWidth
                      inputProps={{ min: 0, max: 1, step: 0.1 }}
                    />
                  </Grid>
                </>
              )}

              {/* Employee Allocations */}
              <Grid item xs={12}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 2 }}>
                  <Typography variant="h6">Employee Allocations</Typography>
                  <Button
                    variant="outlined"
                    startIcon={<AddIcon />}
                    onClick={addEmployeeToAllocation}
                    size="small"
                  >
                    Add Employee
                  </Button>
                </Box>
              </Grid>

              {serviceChargeFormData.employeeAllocations.map((emp, index) => (
                <Grid item xs={12} key={index}>
                  <Paper sx={{ p: 2, border: 1, borderColor: 'divider' }}>
                    <Grid container spacing={2} alignItems="center">
                      <Grid item xs={12} md={3}>
                        <FormControl fullWidth>
                          <InputLabel>Employee</InputLabel>
                          <Select
                            value={emp.employeeId}
                            onChange={(e) => handleEmployeeAllocationChange(index, 'employeeId', e.target.value)}
                            label="Employee"
                          >
                            {hrState.employees.map((employee) => (
                              <MenuItem key={employee.id} value={employee.id}>
                                {employee.firstName} {employee.lastName}
                              </MenuItem>
                            ))}
                          </Select>
                        </FormControl>
                      </Grid>

                      <Grid item xs={12} md={2}>
                        <TextField
                          label="Base Salary"
                          type="number"
                          value={emp.baseSalary}
                          onChange={(e) => handleEmployeeAllocationChange(index, 'baseSalary', parseFloat(e.target.value) || 0)}
                          fullWidth
                          InputProps={{
                            startAdornment: <InputAdornment position="start">£</InputAdornment>
                          }}
                        />
                      </Grid>

                      {serviceChargeFormData.allocationMethod === 'points' && (
                        <Grid item xs={12} md={2}>
                          <TextField
                            label="Points"
                            type="number"
                            value={emp.points || 0}
                            onChange={(e) => handleEmployeeAllocationChange(index, 'points', parseFloat(e.target.value) || 0)}
                            fullWidth
                          />
                        </Grid>
                      )}

                      {serviceChargeFormData.allocationMethod === 'percentage' && (
                        <Grid item xs={12} md={2}>
                          <TextField
                            label="Percentage"
                            type="number"
                            value={emp.percentage || 0}
                            onChange={(e) => handleEmployeeAllocationChange(index, 'percentage', parseFloat(e.target.value) || 0)}
                            fullWidth
                            InputProps={{
                              endAdornment: <InputAdornment position="end">%</InputAdornment>
                            }}
                          />
                        </Grid>
                      )}

                      {serviceChargeFormData.allocationMethod === 'hybrid' && (
                        <>
                          <Grid item xs={12} md={1.5}>
                            <TextField
                              label="Points"
                              type="number"
                              value={emp.points || 0}
                              onChange={(e) => handleEmployeeAllocationChange(index, 'points', parseFloat(e.target.value) || 0)}
                              fullWidth
                            />
                          </Grid>
                          <Grid item xs={12} md={1.5}>
                            <TextField
                              label="Percentage"
                              type="number"
                              value={emp.percentage || 0}
                              onChange={(e) => handleEmployeeAllocationChange(index, 'percentage', parseFloat(e.target.value) || 0)}
                              fullWidth
                              InputProps={{
                                endAdornment: <InputAdornment position="end">%</InputAdornment>
                              }}
                            />
                          </Grid>
                        </>
                      )}

                      <Grid item xs={12} md={2}>
                        <TextField
                          label="Notes"
                          value={emp.notes || ''}
                          onChange={(e) => handleEmployeeAllocationChange(index, 'notes', e.target.value)}
                          fullWidth
                          multiline
                          rows={1}
                        />
                      </Grid>

                      <Grid item xs={12} md={1}>
                        <IconButton
                          color="error"
                          onClick={() => removeEmployeeFromAllocation(index)}
                          size="small"
                        >
                          <DeleteIcon />
                        </IconButton>
                      </Grid>
                    </Grid>
                  </Paper>
                </Grid>
              ))}

              {/* Notes */}
              <Grid item xs={12}>
                <TextField
                  label="Notes"
                  value={serviceChargeFormData.notes || ''}
                  onChange={(e) => handleServiceChargeAllocationChange('notes', e.target.value)}
                  fullWidth
                  multiline
                  rows={3}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions>
            <Button 
              variant="outlined" 
              onClick={generateServiceChargePreview}
              disabled={serviceChargeFormData.employeeAllocations.length === 0}
            >
              Preview
            </Button>
            <Button 
              variant="contained" 
              onClick={finalizeServiceChargeAllocation}
              disabled={loading || serviceChargeFormData.employeeAllocations.length === 0}
            >
              Finalize Allocation
            </Button>
          </DialogActions>
        </Dialog>

        {/* Service Charge Preview Dialog */}
        <Dialog 
          open={showServiceChargePreview} 
          onClose={() => setShowServiceChargePreview(false)}
          maxWidth="lg"
          fullWidth
        >
          <DialogTitle>Service Charge Allocation Preview</DialogTitle>
          <DialogContent>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Employee</TableCell>
                    <TableCell>Department</TableCell>
                    <TableCell>Base Salary</TableCell>
                    <TableCell>Allocated Amount</TableCell>
                    <TableCell>Gross Pay</TableCell>
                    <TableCell>Deductions</TableCell>
                    <TableCell>Net Pay</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {serviceChargePreview.map((allocation) => (
                    <TableRow key={allocation.id}>
                      <TableCell>{allocation.employeeName}</TableCell>
                      <TableCell>{allocation.department}</TableCell>
                      <TableCell>£{allocation.baseSalary.toFixed(2)}</TableCell>
                      <TableCell>£{allocation.allocatedAmount.toFixed(2)}</TableCell>
                      <TableCell>£{allocation.grossPay.toFixed(2)}</TableCell>
                      <TableCell>£{allocation.totalDeductions.toFixed(2)}</TableCell>
                      <TableCell>£{allocation.netPay.toFixed(2)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setShowServiceChargePreview(false)}>Close</Button>
            <Button 
              variant="contained" 
              onClick={finalizeServiceChargeAllocation}
              disabled={loading}
            >
              Finalize Allocation
            </Button>
          </DialogActions>
        </Dialog>


        {/* Delete Confirmation Dialog */}
        <Dialog 
          open={deleteConfirmOpen} 
          onClose={() => setDeleteConfirmOpen(false)}
        >
          <DialogTitle>Confirm Delete</DialogTitle>
          <DialogContent>
            <Typography>
              Are you sure you want to delete this {itemToDelete?.type === "payroll" ? "payroll record" : "pay period"}?
              This action cannot be undone.
            </Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={handleConfirmDelete} color="error" variant="contained">
              Delete
            </Button>
          </DialogActions>
        </Dialog>

        {/* Service Charge Dialog */}
        <Dialog 
          open={showServiceChargeDialog} 
          onClose={() => setShowServiceChargeDialog(false)}
          maxWidth="lg"
          fullWidth
        >
          <DialogTitle>Create Service Charge Allocation</DialogTitle>
          <DialogContent>
            <Grid container spacing={3} sx={{ mt: 1 }}>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Total Service Charge Amount"
                  type="number"
                  value={serviceChargeFormData.totalServiceCharge}
                  onChange={(e) => setServiceChargeFormData(prev => ({
                    ...prev,
                    totalServiceCharge: parseFloat(e.target.value) || 0
                  }))}
                  InputProps={{
                    startAdornment: <InputAdornment position="start">£</InputAdornment>,
                  }}
                  required
                />
              </Grid>
              <Grid item xs={12} md={6}>
                <FormControl fullWidth>
                  <InputLabel>Allocation Method</InputLabel>
                  <Select
                    value={serviceChargeFormData.allocationMethod}
                    onChange={(e) => setServiceChargeFormData(prev => ({
                      ...prev,
                      allocationMethod: e.target.value as 'points' | 'percentage' | 'hybrid'
                    }))}
                    label="Allocation Method"
                  >
                    <MenuItem value="points">Points System</MenuItem>
                    <MenuItem value="percentage">Percentage Based</MenuItem>
                    <MenuItem value="hybrid">Hybrid Method</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setShowServiceChargeDialog(false)}>
              Cancel
            </Button>
            <Button 
              variant="contained" 
              onClick={finalizeServiceChargeAllocation}
              disabled={loading}
            >
              Finalize Allocation
            </Button>
          </DialogActions>
        </Dialog>
      </>
      </Box>
    </LocalizationProvider>
  )
}

export default PayrollManagement
