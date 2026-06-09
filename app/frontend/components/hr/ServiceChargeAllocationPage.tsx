"use client"

import React, { useCallback, useState, useEffect, useMemo } from 'react'
import {
  Box,
  Typography,
  Button,
  TextField,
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
  Alert,
  Snackbar,
  InputAdornment,
  Switch,
  FormControlLabel,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Divider,
  Stack,
  IconButton,
  Tooltip,
} from '@mui/material'
import {
  Delete as DeleteIcon,
  Add as AddIcon,
  Save as SaveIcon,
  ExpandMore as ExpandMoreIcon,
  Calculate as CalculateIcon,
  PictureAsPdf as PdfIcon,
  TableChart as ExcelIcon,
  ContentCopy as CopyIcon,
} from '@mui/icons-material'
import { filterVisibleHrRoles } from '../../utils/hrRoleFilters'
import jsPDF from 'jspdf'
import 'jspdf-autotable'
import * as XLSX from 'xlsx'
import { DatePicker } from '@mui/x-date-pickers'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns'
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns'
import { enGB } from "date-fns/locale"
import { useHR } from '../../../backend/context/HRContext'
import { useCompany } from '../../../backend/context/CompanyContext'
import { fetchBills } from "../../../backend/data/POS"
import { saveServiceChargeAllocation, saveServiceChargeEmployeeAllocation } from "../../../backend/data/HRs"
import type {
  ServiceChargeAllocation,
  ServiceChargeEmployeeAllocation,
  ServiceChargeRoleRule,
  Employee,
  Role,
  Schedule,
} from '../../../backend/interfaces/HRs'

/** Employee.role may be a Role object, legacy string, or absent — always normalize to display string. */
function resolveEmployeeRoleLabel(employee: Pick<Employee, "role" | "position" | "jobTitle">): string {
  const raw = employee.role
  if (raw == null || raw === "") {
    return String(employee.position || employee.jobTitle || "").trim()
  }
  if (typeof raw === "string") return raw.trim()
  const roleObj = raw as Role
  return String(roleObj.label || roleObj.name || "").trim()
}

function getHrRoleLabel(role: Role): string {
  return String(role.label || role.name || role.id || "").trim()
}

function getRuleRoleDisplayLabel(ruleRole: string, hrRoles: Role[]): string {
  if (!ruleRole?.trim()) return "New rule"
  const matched = hrRoles.find((r) => r.id === ruleRole)
  if (matched) return getHrRoleLabel(matched)
  return ruleRole.trim()
}

function employeeMatchesRuleRole(employee: Employee, ruleRole: string, hrRoles: Role[]): boolean {
  if (!ruleRole?.trim()) return false
  const ruleRoleTrim = ruleRole.trim()
  const roleId = String(employee.roleId || (employee as { roleID?: string }).roleID || "").trim()

  if (roleId && roleId === ruleRoleTrim) return true

  const matchedHrRole = hrRoles.find((r) => r.id === ruleRoleTrim)
  if (matchedHrRole && roleId === matchedHrRole.id) return true

  const empLabel = resolveEmployeeRoleLabel(employee)
  if (matchedHrRole) {
    const label = getHrRoleLabel(matchedHrRole)
    if (label && empLabel.toLowerCase() === label.toLowerCase()) return true
  }

  return Boolean(empLabel && empLabel.toLowerCase() === ruleRoleTrim.toLowerCase())
}

const numberNoSpinnersSx = {
  "& input[type=number]": { MozAppearance: "textfield" },
  "& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button": {
    WebkitAppearance: "none",
    margin: 0,
  },
} as const

type ServiceChargeAllocationPageProps = {
  selectedDate?: Date
  dateType?: "week" | "month"
  onDateChange?: (date: Date) => void
  onDateTypeChange?: (type: "week" | "month") => void
  /** When true, hides the local date/period selector and relies on the parent header date controls. */
  hideLocalDateControls?: boolean
}

const ServiceChargeAllocationPage: React.FC<ServiceChargeAllocationPageProps> = ({
  selectedDate: selectedDateProp,
  dateType: dateTypeProp,
  onDateChange,
  onDateTypeChange,
  hideLocalDateControls = false,
}) => {
  const { state: hrState } = useHR()
  const { state: companyState } = useCompany()

  const companyId = companyState.companyID || hrState.companyID || ""
  const siteId = companyState.selectedSiteID || hrState.selectedSiteID || ""

  const [loading, setLoading] = useState(false)
  const [notification, setNotification] = useState<{
    message: string
    type: "success" | "error" | "info" | "warning"
  } | null>(null)
  
  const [selectedDate, setSelectedDate] = useState<Date>(selectedDateProp ?? new Date())
  const [dateType, setDateType] = useState<"week" | "month">(dateTypeProp ?? "week")
  const [rulesExpanded, setRulesExpanded] = useState(true)

  useEffect(() => {
    if (selectedDateProp) setSelectedDate(selectedDateProp)
  }, [selectedDateProp])

  useEffect(() => {
    if (dateTypeProp) setDateType(dateTypeProp)
  }, [dateTypeProp])
  
  const [allocationForm, setAllocationForm] = useState<{
    payPeriodStart: Date | null
    payPeriodEnd: Date | null
    totalServiceCharge: number
    allocationMethod: "role_based" | "flat_rate" | "pot_system"
    roleBasedRules: ServiceChargeRoleRule[]
    flatRateAmount: number
    potSystemEnabled: boolean
    potSystemMethod: "hours_points" | "hours_only" | "points_only"
  }>({
    payPeriodStart: null,
    payPeriodEnd: null,
    totalServiceCharge: 0,
    allocationMethod: "role_based",
    roleBasedRules: [],
    flatRateAmount: 0,
    potSystemEnabled: false,
    potSystemMethod: "hours_points",
  })
  
  const [previewAllocations, setPreviewAllocations] = useState<ServiceChargeEmployeeAllocation[]>([])
  const [employeeSales, setEmployeeSales] = useState<Record<string, number>>({})
  
  const getDateRange = useCallback(() => {
    if (dateType === "week") {
      return {
        start: startOfWeek(selectedDate, { weekStartsOn: 1 }),
        end: endOfWeek(selectedDate, { weekStartsOn: 1 }),
      }
    }
    return {
      start: startOfMonth(selectedDate),
      end: endOfMonth(selectedDate),
    }
  }, [selectedDate, dateType])
  
  useEffect(() => {
    const range = getDateRange()
    setAllocationForm(prev => ({
      ...prev,
      payPeriodStart: range.start,
      payPeriodEnd: range.end,
    }))
  }, [getDateRange])
  
  useEffect(() => {
    const loadEmployeeSales = async () => {
      if (!companyId || !siteId) return
      
      try {
        const range = getDateRange()
        const basePath = `companies/${companyId}/sites/${siteId}/data/pos`
        const bills = await fetchBills(basePath)
        const sales: Record<string, number> = {}
        
        ;(bills || []).forEach((bill: Record<string, unknown>) => {
          const createdAt = (bill as { createdAt?: unknown }).createdAt
          const date = (bill as { date?: unknown }).date
          const billDate = new Date((createdAt as string | number | Date | undefined) || (date as string | number | Date | undefined))
          if (billDate >= range.start && billDate <= range.end) {
            const employeeId =
              (bill as { employeeId?: unknown }).employeeId || (bill as { servedBy?: unknown }).servedBy
            if (employeeId) {
              const total = Number((bill as { total?: unknown }).total ?? 0) || 0
              sales[String(employeeId)] = (sales[String(employeeId)] || 0) + total
            }
          }
        })
        
        setEmployeeSales(sales)
      } catch (error) {
        console.error('Error loading employee sales:', error)
      }
    }
    
    loadEmployeeSales()
  }, [companyId, siteId, selectedDate, dateType, getDateRange])
  
  const getEmployeeHoursAndPoints = useMemo(() => {
    const range = getDateRange()
    const employeeData: Record<string, { hours: number; points: number }> = {}
    
    hrState.schedules?.forEach((schedule: Schedule) => {
      const scheduleDate = new Date(schedule.date)
      if (scheduleDate >= range.start && scheduleDate <= range.end) {
        if (schedule.status === 'approved' || schedule.status === 'confirmed' || schedule.status === 'completed') {
          const employeeId = schedule.employeeId
          if (!employeeData[employeeId]) {
            employeeData[employeeId] = { hours: 0, points: 0 }
          }
          
          const startTime = new Date(`${schedule.date}T${schedule.startTime}`)
          const endTime = schedule.clockOutTime
            ? new Date(`${schedule.date}T${schedule.clockOutTime}`)
            : new Date(`${schedule.date}T${schedule.endTime}`)
          const hours = (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60)
          employeeData[employeeId].hours += hours
          
          const employee = hrState.employees?.find((e: Employee) => e.id === employeeId)
          if (employee?.troncPoints) {
            employeeData[employeeId].points = employee.troncPoints
          }
        }
      }
    })
    
    return employeeData
  }, [hrState.schedules, hrState.employees, getDateRange])
  
  const calculatePreview = () => {
    if (!allocationForm.payPeriodStart || !allocationForm.payPeriodEnd || allocationForm.totalServiceCharge <= 0) {
      setNotification({ message: "Please set pay period dates and total service charge", type: "warning" })
      return
    }
    
    const allocations: ServiceChargeEmployeeAllocation[] = []
    const employeeHoursPoints = getEmployeeHoursAndPoints
    let remainingServiceCharge = allocationForm.totalServiceCharge
    
    const hrRoles = filterVisibleHrRoles(hrState.roles || [])

    if (allocationForm.allocationMethod === "role_based" && allocationForm.roleBasedRules.length > 0) {
      hrState.employees?.forEach((employee: Employee) => {
        const employeeRole = resolveEmployeeRoleLabel(employee)
        const rule = allocationForm.roleBasedRules.find(
          (r) =>
            employeeMatchesRuleRole(employee, r.role, hrRoles) &&
            (!r.department || r.department === employee.department),
        )
        
        if (rule) {
          let allocatedAmount = 0
          
          if (rule.allocationType === "percentage_of_sales") {
            const sales = employeeSales[employee.id] || 0
            if (sales >= (rule.minimumSales || 0)) {
              allocatedAmount = sales * (rule.percentage || 0) / 100
              if (rule.maximumAllocation) {
                allocatedAmount = Math.min(allocatedAmount, rule.maximumAllocation)
              }
            }
          } else if (rule.allocationType === "flat_rate") {
            allocatedAmount = rule.flatAmount || 0
          } else if (rule.allocationType === "percentage_of_total") {
            allocatedAmount = allocationForm.totalServiceCharge * (rule.percentage || 0) / 100
          }
          
          if (allocatedAmount > 0) {
            remainingServiceCharge -= allocatedAmount
            allocations.push({
              id: `alloc_${employee.id}`,
              allocationId: '',
              employeeId: employee.id,
              employeeName: `${employee.firstName} ${employee.lastName}`,
              department: employee.department || '',
              role: employeeRole,
              allocatedAmount,
              baseSalary: 0,
              grossPay: 0,
              deductions: { tax: 0, nationalInsurance: 0, pension: 0, insurance: 0, other: 0 },
              totalDeductions: 0,
              netPay: 0,
              status: 'pending',
            })
          }
        }
      })
    }
    
    if (allocationForm.allocationMethod === "flat_rate") {
      hrState.employees?.forEach((employee: Employee) => {
        const hoursData = employeeHoursPoints[employee.id]
        if (hoursData && hoursData.hours > 0) {
          allocations.push({
            id: `alloc_${employee.id}`,
            allocationId: '',
            employeeId: employee.id,
            employeeName: `${employee.firstName} ${employee.lastName}`,
            department: employee.department || '',
            role: resolveEmployeeRoleLabel(employee),
            allocatedAmount: allocationForm.flatRateAmount,
            baseSalary: 0,
            grossPay: 0,
            deductions: { tax: 0, nationalInsurance: 0, pension: 0, insurance: 0, other: 0 },
            totalDeductions: 0,
            netPay: 0,
            status: 'pending',
          })
          remainingServiceCharge -= allocationForm.flatRateAmount
        }
      })
    }
    
    const potEnabled =
      allocationForm.potSystemEnabled || allocationForm.allocationMethod === "pot_system"

    if (potEnabled && remainingServiceCharge > 0) {
      let totalPointsHours = 0
      
      Object.entries(employeeHoursPoints).forEach(([, data]) => {
        if (allocationForm.potSystemMethod === "hours_points") {
          totalPointsHours += data.hours * (data.points || 1)
        } else if (allocationForm.potSystemMethod === "hours_only") {
          totalPointsHours += data.hours
        } else if (allocationForm.potSystemMethod === "points_only") {
          totalPointsHours += data.points || 1
        }
      })
      
      if (totalPointsHours > 0) {
        const servicePerPointHour = remainingServiceCharge / totalPointsHours
        
        Object.entries(employeeHoursPoints).forEach(([employeeId, data]) => {
          const employee = hrState.employees?.find((e: Employee) => e.id === employeeId)
          if (!employee) return
          
          let employeePointsHours = 0
          if (allocationForm.potSystemMethod === "hours_points") {
            employeePointsHours = data.hours * (data.points || 1)
          } else if (allocationForm.potSystemMethod === "hours_only") {
            employeePointsHours = data.hours
          } else if (allocationForm.potSystemMethod === "points_only") {
            employeePointsHours = data.points || 1
          }
          
          const allocatedAmount = employeePointsHours * servicePerPointHour
          
          const existingAlloc = allocations.find(a => a.employeeId === employeeId)
          if (existingAlloc) {
            existingAlloc.allocatedAmount += allocatedAmount
          } else {
            allocations.push({
              id: `alloc_${employee.id}`,
              allocationId: '',
              employeeId: employee.id,
              employeeName: `${employee.firstName} ${employee.lastName}`,
              department: employee.department || '',
              role: resolveEmployeeRoleLabel(employee),
              allocatedAmount,
              baseSalary: 0,
              grossPay: 0,
              deductions: { tax: 0, nationalInsurance: 0, pension: 0, insurance: 0, other: 0 },
              totalDeductions: 0,
              netPay: 0,
              status: 'pending',
            })
          }
        })
      }
    }

    if (allocations.length === 0) {
      setNotification({ message: "No allocations calculated. Check rules and employee schedules for this period.", type: "warning" })
    }
    
    setPreviewAllocations(allocations)
  }
  
  const saveAllocation = async () => {
    if (!companyId || !siteId) {
      setNotification({ message: "Please select a company and site", type: "error" })
      return
    }
    
    if (previewAllocations.length === 0) {
      setNotification({ message: "Calculate preview before saving", type: "warning" })
      return
    }
    
    try {
      setLoading(true)
      
      const allocationId = `sca_${Date.now()}`
      const allocation: ServiceChargeAllocation = {
        id: allocationId,
        payPeriodId: `period_${allocationForm.payPeriodStart?.getTime()}`,
        payPeriodStart: allocationForm.payPeriodStart!.toISOString().split('T')[0],
        payPeriodEnd: allocationForm.payPeriodEnd!.toISOString().split('T')[0],
        totalServiceCharge: allocationForm.totalServiceCharge,
        totalTips: 0,
        allocationMethod: allocationForm.allocationMethod,
        roleBasedRules: allocationForm.roleBasedRules,
        flatRateAmount: allocationForm.flatRateAmount,
        potSystemEnabled: allocationForm.potSystemEnabled,
        potSystemMethod: allocationForm.potSystemMethod,
        status: 'draft',
        createdAt: new Date().toISOString(),
        auditTrail: [],
        employeeSales,
      }
      
      const basePath = `companies/${companyId}/sites/${siteId}/data/hr`
      await saveServiceChargeAllocation(basePath, allocationId, allocation)
      
      for (const alloc of previewAllocations) {
        await saveServiceChargeEmployeeAllocation(basePath, alloc.id, {
          ...alloc,
          allocationId,
        })
      }
      
      setNotification({ message: "Service charge allocation saved successfully", type: "success" })
      setPreviewAllocations([])
      
    } catch (error) {
      console.error('Error saving allocation:', error)
      setNotification({ message: "Error saving service charge allocation", type: "error" })
    } finally {
      setLoading(false)
    }
  }
  
  const addRoleRule = () => {
    setAllocationForm(prev => ({
      ...prev,
      roleBasedRules: [
        ...prev.roleBasedRules,
        {
          id: `rule_${Date.now()}`,
          role: '',
          allocationType: 'percentage_of_sales',
          percentage: 0,
        },
      ],
    }))
    setRulesExpanded(true)
  }
  
  const updateRoleRule = (ruleId: string, updates: Partial<ServiceChargeRoleRule>) => {
    setAllocationForm(prev => ({
      ...prev,
      roleBasedRules: prev.roleBasedRules.map(rule =>
        rule.id === ruleId ? { ...rule, ...updates } : rule
      ),
    }))
  }
  
  const removeRoleRule = (ruleId: string) => {
    setAllocationForm(prev => ({
      ...prev,
      roleBasedRules: prev.roleBasedRules.filter(rule => rule.id !== ruleId),
    }))
  }

  const duplicateRoleRule = (ruleId: string) => {
    setAllocationForm((prev) => {
      const source = prev.roleBasedRules.find((r) => r.id === ruleId)
      if (!source) return prev
      return {
        ...prev,
        roleBasedRules: [
          ...prev.roleBasedRules,
          {
            ...source,
            id: `rule_${Date.now()}`,
          },
        ],
      }
    })
    setRulesExpanded(true)
  }

  const hrRoles = useMemo(
    () =>
      filterVisibleHrRoles(hrState.roles || []).sort((a, b) =>
        getHrRoleLabel(a).localeCompare(getHrRoleLabel(b)),
      ),
    [hrState.roles],
  )

  const totalAllocated = previewAllocations.reduce((sum, a) => sum + a.allocatedAmount, 0)
  const periodLabel =
    allocationForm.payPeriodStart && allocationForm.payPeriodEnd
      ? `${format(allocationForm.payPeriodStart, "d MMM")} – ${format(allocationForm.payPeriodEnd, "d MMM yyyy")}`
      : null
  
  const handleExportExcel = () => {
    if (previewAllocations.length === 0) {
      setNotification({ message: "No allocation data to export", type: "warning" })
      return
    }
    
    const headers = [
      "Employee Name",
      "Employee ID",
      "Role",
      "Department",
      "Allocated Amount",
      "Sales (if applicable)",
      "Hours Worked",
      "Points",
    ]
    
    const rows = previewAllocations.map((alloc) => {
      const employee = hrState.employees?.find((e: Employee) => e.id === alloc.employeeId)
      const hoursData = getEmployeeHoursAndPoints[alloc.employeeId]
      const sales = employeeSales[alloc.employeeId] || 0
      
      return [
        alloc.employeeName,
        alloc.employeeId,
        alloc.role,
        alloc.department,
        alloc.allocatedAmount,
        sales > 0 ? sales : 'N/A',
        hoursData?.hours || 0,
        employee?.troncPoints || 0,
      ]
    })
    
    rows.push(['TOTAL', '', '', '', totalAllocated, '', '', ''])
    
    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows])
    ws['!cols'] = [
      { wch: 25 }, { wch: 15 }, { wch: 20 }, { wch: 20 },
      { wch: 18 }, { wch: 18 }, { wch: 15 }, { wch: 12 },
    ]
    XLSX.utils.book_append_sheet(wb, ws, 'Service Charge Allocation')
    
    const summaryData = [
      ['Service Charge Allocation Summary'],
      [''],
      ['Period Start', allocationForm.payPeriodStart?.toISOString().split('T')[0] || 'N/A'],
      ['Period End', allocationForm.payPeriodEnd?.toISOString().split('T')[0] || 'N/A'],
      ['Total Service Charge', allocationForm.totalServiceCharge],
      ['Allocation Method', allocationForm.allocationMethod],
      ['Total Allocated', totalAllocated],
      ['Number of Employees', previewAllocations.length],
    ]
    const summaryWs = XLSX.utils.aoa_to_sheet(summaryData)
    XLSX.utils.book_append_sheet(wb, summaryWs, 'Summary')
    
    const fileName = `service_charge_allocation_${allocationForm.payPeriodStart?.toISOString().split('T')[0] || 'unknown'}.xlsx`
    XLSX.writeFile(wb, fileName)
    setNotification({ message: "Excel file exported successfully", type: "success" })
  }
  
  const handleExportPDF = () => {
    if (previewAllocations.length === 0) {
      setNotification({ message: "No allocation data to export", type: "warning" })
      return
    }
    
    const doc = new jsPDF('landscape')
    doc.setFontSize(16)
    doc.text('Service Charge Allocation Report', 14, 15)
    doc.setFontSize(10)
    doc.text(`Period: ${allocationForm.payPeriodStart ? format(allocationForm.payPeriodStart, 'dd MMM yyyy') : 'N/A'} - ${allocationForm.payPeriodEnd ? format(allocationForm.payPeriodEnd, 'dd MMM yyyy') : 'N/A'}`, 14, 22)
    doc.text(`Total Service Charge: £${allocationForm.totalServiceCharge.toFixed(2)}`, 14, 28)
    doc.text(`Allocation Method: ${allocationForm.allocationMethod}`, 14, 34)
    
    const tableData = previewAllocations.map((alloc) => {
      const employee = hrState.employees?.find((e: Employee) => e.id === alloc.employeeId)
      const hoursData = getEmployeeHoursAndPoints[alloc.employeeId]
      const sales = employeeSales[alloc.employeeId] || 0
      
      return [
        alloc.employeeName,
        alloc.role,
        alloc.department,
        `£${alloc.allocatedAmount.toFixed(2)}`,
        sales > 0 ? `£${sales.toFixed(2)}` : 'N/A',
        hoursData?.hours ? hoursData.hours.toFixed(1) : '0',
        (employee?.troncPoints || 0).toString(),
      ]
    })
    
    tableData.push(['TOTAL', '', '', `£${totalAllocated.toFixed(2)}`, '', '', ''])
    
    ;(doc as unknown as { autoTable: (opts: unknown) => void }).autoTable({
      head: [['Employee', 'Role', 'Department', 'Allocated Amount', 'Sales', 'Hours', 'Points']],
      body: tableData,
      startY: 40,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [25, 118, 210], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [245, 245, 245] },
      columnStyles: {
        0: { cellWidth: 35 },
        1: { cellWidth: 25 },
        2: { cellWidth: 25 },
        3: { cellWidth: 30, halign: 'right' },
        4: { cellWidth: 25, halign: 'right' },
        5: { cellWidth: 20, halign: 'center' },
        6: { cellWidth: 20, halign: 'center' },
      },
      margin: { top: 40 },
      didParseCell: (data: { row: { index: number }; cell: { styles: Record<string, unknown> } }) => {
        if (data.row.index === tableData.length - 1) {
          data.cell.styles.fontStyle = 'bold'
          data.cell.styles.fillColor = [240, 240, 240]
        }
      },
    })
    
    if (allocationForm.allocationMethod === 'role_based' && allocationForm.roleBasedRules.length > 0) {
      const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 40
      doc.setFontSize(10)
      doc.text('Allocation Rules:', 14, finalY + 15)
      
      allocationForm.roleBasedRules.forEach((rule, index) => {
        const yPos = finalY + 22 + (index * 7)
        doc.setFontSize(8)
        doc.text(
          `${rule.role}: ${rule.allocationType === 'percentage_of_sales' ? `${rule.percentage}% of sales` : rule.allocationType === 'flat_rate' ? `£${rule.flatAmount}` : `${rule.percentage}% of total`}`,
          14,
          yPos
        )
      })
    }
    
    const fileName = `service_charge_allocation_${allocationForm.payPeriodStart?.toISOString().split('T')[0] || 'unknown'}.pdf`
    doc.save(fileName)
    setNotification({ message: "PDF file exported successfully", type: "success" })
  }
  
  return (
    <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
      <Box sx={{ py: 1 }}>
        {!hideLocalDateControls && (
          <Typography variant="h5" sx={{ mb: 2, fontWeight: 600 }}>
            Service Charge Allocation
          </Typography>
        )}

        {!hideLocalDateControls && (
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid item xs={12} sm={4}>
              <DatePicker
                label="Select date"
                format="dd/MM/yyyy"
                value={selectedDate}
                onChange={(date) => {
                  if (!date) return
                  setSelectedDate(date)
                  onDateChange?.(date)
                }}
                slotProps={{ textField: { fullWidth: true, InputLabelProps: { shrink: true } } }}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <FormControl fullWidth>
                <InputLabel>Period type</InputLabel>
                <Select
                  value={dateType}
                  onChange={(e) => {
                    const next = e.target.value as "week" | "month"
                    setDateType(next)
                    onDateTypeChange?.(next)
                  }}
                  label="Period type"
                >
                  <MenuItem value="week">Week</MenuItem>
                  <MenuItem value="month">Month</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={4} sx={{ display: "flex", alignItems: "center" }}>
              <Typography variant="body2" color="text.secondary">
                {periodLabel ? `Period: ${periodLabel}` : "Period not set"}
              </Typography>
            </Grid>
          </Grid>
        )}

        {hideLocalDateControls && periodLabel && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Pay period: {periodLabel}
          </Typography>
        )}

        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Grid item xs={12} md={6}>
            <TextField
              fullWidth
              label="Total service charge"
              type="number"
              value={allocationForm.totalServiceCharge || ""}
              onChange={(e) => setAllocationForm(prev => ({
                ...prev,
                totalServiceCharge: parseFloat(e.target.value) || 0,
              }))}
              InputProps={{
                startAdornment: <InputAdornment position="start">£</InputAdornment>,
                inputProps: { min: 0, step: 0.01 },
              }}
              sx={numberNoSpinnersSx}
            />
          </Grid>
          <Grid item xs={12} md={6}>
            <FormControl fullWidth>
              <InputLabel>Allocation method</InputLabel>
              <Select
                value={allocationForm.allocationMethod}
                onChange={(e) => setAllocationForm(prev => ({
                  ...prev,
                  allocationMethod: e.target.value as "role_based" | "flat_rate" | "pot_system",
                }))}
                label="Allocation method"
              >
                <MenuItem value="role_based">Role-based (% of sales / flat / % of total)</MenuItem>
                <MenuItem value="flat_rate">Flat rate per employee</MenuItem>
                <MenuItem value="pot_system">Pot system (hours × points)</MenuItem>
              </Select>
            </FormControl>
          </Grid>
        </Grid>

        {allocationForm.allocationMethod === "flat_rate" && (
          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                label="Flat rate amount"
                type="number"
                value={allocationForm.flatRateAmount || ""}
                onChange={(e) => setAllocationForm(prev => ({
                  ...prev,
                  flatRateAmount: parseFloat(e.target.value) || 0,
                }))}
                InputProps={{
                  startAdornment: <InputAdornment position="start">£</InputAdornment>,
                  inputProps: { min: 0, step: 0.01 },
                }}
                sx={numberNoSpinnersSx}
              />
            </Grid>
          </Grid>
        )}

        {allocationForm.allocationMethod === "role_based" && (
          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Grid item xs={12} md={6}>
              <FormControlLabel
                control={
                  <Switch
                    checked={allocationForm.potSystemEnabled}
                    onChange={(e) => setAllocationForm(prev => ({
                      ...prev,
                      potSystemEnabled: e.target.checked,
                    }))}
                  />
                }
                label="Pot system for remainder (after role-based allocations)"
              />
            </Grid>
            {allocationForm.potSystemEnabled && (
              <Grid item xs={12} md={6}>
                <FormControl fullWidth>
                  <InputLabel>Pot system method</InputLabel>
                  <Select
                    value={allocationForm.potSystemMethod}
                    onChange={(e) => setAllocationForm(prev => ({
                      ...prev,
                      potSystemMethod: e.target.value as "hours_points" | "hours_only" | "points_only",
                    }))}
                    label="Pot system method"
                  >
                    <MenuItem value="hours_points">Hours × points</MenuItem>
                    <MenuItem value="hours_only">Hours only</MenuItem>
                    <MenuItem value="points_only">Points only</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
            )}
          </Grid>
        )}

        {allocationForm.allocationMethod === "pot_system" && (
          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Grid item xs={12} md={6}>
              <FormControl fullWidth>
                <InputLabel>Pot system method</InputLabel>
                <Select
                  value={allocationForm.potSystemMethod}
                  onChange={(e) => setAllocationForm(prev => ({
                    ...prev,
                    potSystemMethod: e.target.value as "hours_points" | "hours_only" | "points_only",
                  }))}
                  label="Pot system method"
                >
                  <MenuItem value="hours_points">Hours × points</MenuItem>
                  <MenuItem value="hours_only">Hours only</MenuItem>
                  <MenuItem value="points_only">Points only</MenuItem>
                </Select>
              </FormControl>
            </Grid>
          </Grid>
        )}

        {allocationForm.allocationMethod === "role_based" && (
          <Accordion
            expanded={rulesExpanded}
            onChange={(_, expanded) => setRulesExpanded(expanded)}
            disableGutters
            elevation={0}
            sx={{
              border: 1,
              borderColor: "divider",
              borderRadius: 1,
              mb: 2,
              "&:before": { display: "none" },
            }}
          >
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Typography fontWeight={600}>
                Allocation rules
                {allocationForm.roleBasedRules.length > 0 && (
                  <Typography component="span" variant="body2" color="text.secondary" sx={{ ml: 1 }}>
                    ({allocationForm.roleBasedRules.length})
                  </Typography>
                )}
              </Typography>
            </AccordionSummary>
            <AccordionDetails sx={{ pt: 0 }}>
              {allocationForm.roleBasedRules.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  No rules yet. Add a rule to define how service charge is split by role.
                </Typography>
              ) : (
                <Stack spacing={1} sx={{ mb: 2 }}>
                  {allocationForm.roleBasedRules.map((rule) => (
                    <Accordion
                      key={rule.id}
                      disableGutters
                      elevation={0}
                      sx={{
                        border: 1,
                        borderColor: "divider",
                        borderRadius: 1,
                        "&:before": { display: "none" },
                      }}
                    >
                      <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ minHeight: 48 }}>
                        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", pr: 1 }}>
                          <Typography variant="body2" fontWeight={500}>
                            {getRuleRoleDisplayLabel(rule.role, hrRoles)}
                            {" · "}
                            {rule.allocationType === "percentage_of_sales"
                              ? `${rule.percentage}% of sales`
                              : rule.allocationType === "flat_rate"
                                ? `£${(rule.flatAmount || 0).toFixed(2)} flat`
                                : `${rule.percentage}% of total`}
                          </Typography>
                          <Box sx={{ display: "flex", alignItems: "center", gap: 0.25 }}>
                            <Tooltip title="Copy rule">
                              <IconButton
                                size="small"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  duplicateRoleRule(rule.id)
                                }}
                                aria-label="Copy rule"
                              >
                                <CopyIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Remove rule">
                              <IconButton
                                size="small"
                                color="error"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  removeRoleRule(rule.id)
                                }}
                                aria-label="Remove rule"
                              >
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          </Box>
                        </Box>
                      </AccordionSummary>
                      <AccordionDetails>
                        <Grid container spacing={2}>
                          <Grid item xs={12} sm={6} md={4}>
                            <FormControl fullWidth size="small">
                              <InputLabel>Role</InputLabel>
                              <Select
                                value={rule.role || ""}
                                onChange={(e) => updateRoleRule(rule.id, { role: e.target.value })}
                                label="Role"
                                displayEmpty
                              >
                                <MenuItem value="" disabled>
                                  Select HR role
                                </MenuItem>
                                {rule.role && !hrRoles.some((r) => r.id === rule.role) ? (
                                  <MenuItem value={rule.role}>{rule.role}</MenuItem>
                                ) : null}
                                {hrRoles.map((role) => (
                                  <MenuItem key={role.id} value={role.id}>
                                    {getHrRoleLabel(role)}
                                  </MenuItem>
                                ))}
                                {hrRoles.length === 0 ? (
                                  <MenuItem disabled value="__none__">
                                    No HR roles defined — add roles in HR settings
                                  </MenuItem>
                                ) : null}
                              </Select>
                            </FormControl>
                          </Grid>
                          <Grid item xs={12} sm={6} md={4}>
                            <FormControl fullWidth size="small">
                              <InputLabel>Allocation type</InputLabel>
                              <Select
                                value={rule.allocationType}
                                onChange={(e) =>
                                  updateRoleRule(rule.id, {
                                    allocationType: e.target.value as
                                      | "percentage_of_sales"
                                      | "flat_rate"
                                      | "percentage_of_total",
                                  })
                                }
                                label="Allocation type"
                              >
                                <MenuItem value="percentage_of_sales">% of sales</MenuItem>
                                <MenuItem value="flat_rate">Flat rate</MenuItem>
                                <MenuItem value="percentage_of_total">% of total</MenuItem>
                              </Select>
                            </FormControl>
                          </Grid>
                          {rule.allocationType === "percentage_of_sales" && (
                            <>
                              <Grid item xs={12} sm={4} md={4}>
                                <TextField
                                  fullWidth
                                  size="small"
                                  label="Percentage"
                                  type="number"
                                  value={rule.percentage || ""}
                                  onChange={(e) => updateRoleRule(rule.id, { percentage: parseFloat(e.target.value) || 0 })}
                                  InputProps={{
                                    endAdornment: <InputAdornment position="end">%</InputAdornment>,
                                    inputProps: { min: 0, max: 100, step: 0.1 },
                                  }}
                                  sx={numberNoSpinnersSx}
                                />
                              </Grid>
                              <Grid item xs={12} sm={4} md={4}>
                                <TextField
                                  fullWidth
                                  size="small"
                                  label="Minimum sales"
                                  type="number"
                                  value={rule.minimumSales || ""}
                                  onChange={(e) => updateRoleRule(rule.id, { minimumSales: parseFloat(e.target.value) || 0 })}
                                  InputProps={{
                                    startAdornment: <InputAdornment position="start">£</InputAdornment>,
                                    inputProps: { min: 0, step: 0.01 },
                                  }}
                                  sx={numberNoSpinnersSx}
                                />
                              </Grid>
                              <Grid item xs={12} sm={4} md={4}>
                                <TextField
                                  fullWidth
                                  size="small"
                                  label="Maximum allocation"
                                  type="number"
                                  value={rule.maximumAllocation || ""}
                                  onChange={(e) => updateRoleRule(rule.id, { maximumAllocation: parseFloat(e.target.value) || 0 })}
                                  InputProps={{
                                    startAdornment: <InputAdornment position="start">£</InputAdornment>,
                                    inputProps: { min: 0, step: 0.01 },
                                  }}
                                  sx={numberNoSpinnersSx}
                                />
                              </Grid>
                            </>
                          )}
                          {rule.allocationType === "flat_rate" && (
                            <Grid item xs={12} sm={6} md={4}>
                              <TextField
                                fullWidth
                                size="small"
                                label="Flat amount"
                                type="number"
                                value={rule.flatAmount || ""}
                                onChange={(e) => updateRoleRule(rule.id, { flatAmount: parseFloat(e.target.value) || 0 })}
                                InputProps={{
                                  startAdornment: <InputAdornment position="start">£</InputAdornment>,
                                  inputProps: { min: 0, step: 0.01 },
                                }}
                                sx={numberNoSpinnersSx}
                              />
                            </Grid>
                          )}
                          {rule.allocationType === "percentage_of_total" && (
                            <Grid item xs={12} sm={6} md={4}>
                              <TextField
                                fullWidth
                                size="small"
                                label="Percentage"
                                type="number"
                                value={rule.percentage || ""}
                                onChange={(e) => updateRoleRule(rule.id, { percentage: parseFloat(e.target.value) || 0 })}
                                InputProps={{
                                  endAdornment: <InputAdornment position="end">%</InputAdornment>,
                                  inputProps: { min: 0, max: 100, step: 0.1 },
                                }}
                                sx={numberNoSpinnersSx}
                              />
                            </Grid>
                          )}
                        </Grid>
                      </AccordionDetails>
                    </Accordion>
                  ))}
                </Stack>
              )}

              <Box sx={{ display: "flex", justifyContent: "center", py: 1 }}>
                <Button startIcon={<AddIcon />} onClick={addRoleRule} variant="outlined" size="medium">
                  Add rule
                </Button>
              </Box>
            </AccordionDetails>
          </Accordion>
        )}

        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1}
          justifyContent="flex-end"
          alignItems={{ xs: "stretch", sm: "center" }}
          sx={{ mb: 3 }}
        >
          <Button
            variant="contained"
            startIcon={<CalculateIcon />}
            onClick={calculatePreview}
            disabled={loading || allocationForm.totalServiceCharge <= 0}
          >
            Calculate preview
          </Button>
          <Button
            variant="outlined"
            startIcon={<ExcelIcon />}
            onClick={handleExportExcel}
            disabled={loading || previewAllocations.length === 0}
            color="success"
          >
            Export Excel
          </Button>
          <Button
            variant="outlined"
            startIcon={<PdfIcon />}
            onClick={handleExportPDF}
            disabled={loading || previewAllocations.length === 0}
            color="error"
          >
            Export PDF
          </Button>
          <Button
            variant="contained"
            color="secondary"
            startIcon={<SaveIcon />}
            onClick={saveAllocation}
            disabled={loading || previewAllocations.length === 0}
          >
            Save allocation
          </Button>
        </Stack>

        <Divider sx={{ mb: 2 }} />

        {previewAllocations.length > 0 ? (
          <Box>
            <Alert
              severity={Math.abs(totalAllocated - allocationForm.totalServiceCharge) < 0.02 ? "success" : "warning"}
              sx={{ mb: 2 }}
            >
              <strong>£{totalAllocated.toFixed(2)}</strong> allocated of{" "}
              <strong>£{allocationForm.totalServiceCharge.toFixed(2)}</strong>
              {" · "}
              {previewAllocations.length} employee{previewAllocations.length !== 1 ? "s" : ""}
            </Alert>
            <TableContainer sx={{ border: 1, borderColor: "divider", borderRadius: 1 }}>
              <Table size="small">
                <TableHead sx={{ bgcolor: "action.hover" }}>
                  <TableRow>
                    <TableCell>Employee</TableCell>
                    <TableCell>Role</TableCell>
                    <TableCell>Department</TableCell>
                    <TableCell align="right">Hours</TableCell>
                    <TableCell align="right">Sales</TableCell>
                    <TableCell align="right">Allocated</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {previewAllocations.map((alloc) => {
                    const hoursData = getEmployeeHoursAndPoints[alloc.employeeId]
                    const sales = employeeSales[alloc.employeeId] || 0
                    return (
                      <TableRow key={alloc.id} hover>
                        <TableCell>{alloc.employeeName}</TableCell>
                        <TableCell>{alloc.role || "—"}</TableCell>
                        <TableCell>{alloc.department || "—"}</TableCell>
                        <TableCell align="right">{hoursData?.hours?.toFixed(1) ?? "—"}</TableCell>
                        <TableCell align="right">{sales > 0 ? `£${sales.toFixed(2)}` : "—"}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 600 }}>
                          £{alloc.allocatedAmount.toFixed(2)}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                  <TableRow sx={{ bgcolor: "action.selected" }}>
                    <TableCell colSpan={5}>
                      <Typography variant="body2" fontWeight={700}>Total</Typography>
                    </TableCell>
                    <TableCell align="right">
                      <Typography variant="body2" fontWeight={700}>
                        £{totalAllocated.toFixed(2)}
                      </Typography>
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
          </Box>
        ) : (
          <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: "center" }}>
            Set total service charge and rules, then click <strong>Calculate preview</strong> to see allocations for this period.
          </Typography>
        )}
        
        <Snackbar
          open={!!notification}
          autoHideDuration={6000}
          onClose={() => setNotification(null)}
          anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        >
          <Alert severity={notification?.type || "info"} onClose={() => setNotification(null)}>
            {notification?.message}
          </Alert>
        </Snackbar>
      </Box>
    </LocalizationProvider>
  )
}

export default ServiceChargeAllocationPage
