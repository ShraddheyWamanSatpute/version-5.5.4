/**
 * Client-side payroll calculations (PayrollEngine). Import from here in forms
 * to avoid stale HMR on legacy PayrollCalculation stubs.
 */

import type { Employee, Payroll, Schedule } from '../../interfaces/HRs'
import { fetchEmployees } from '../../data/HRs'
import {
  PayrollEngine,
  createDefaultYTD,
  getDefaultTaxYearConfig,
} from './PayrollEngine'
import type {
  PayrollCalculationInput,
  PayrollCalculationResult,
  EmployeeYTDData,
} from './types'

export type { PayrollCalculationResult, EmployeeYTDData }

export type EmployeePayrollInput = {
  grossPay: number
  payPeriodStart: number
  payPeriodEnd: number
  periodNumber: number
  periodType: string
  bonuses?: number
  commission?: number
  troncPayment?: number
  holidayPay?: number
  otherPayments?: number
  regularHours?: number
  overtimeHours?: number
}

function getTaxYearStartDate(forDate: Date): Date {
  const year = forDate.getFullYear()
  const month = forDate.getMonth() + 1
  const day = forDate.getDate()
  if (month < 4 || (month === 4 && day < 6)) {
    return new Date(year - 1, 3, 6)
  }
  return new Date(year, 3, 6)
}

export function normalizePeriodType(raw: string): PayrollCalculationInput['periodType'] {
  const v = String(raw || 'monthly').toLowerCase().replace(/[\s-]+/g, '_')
  if (v === 'week' || v === 'weekly') return 'weekly'
  if (v === 'fortnightly' || v === 'biweekly' || v === 'every_2_weeks') return 'fortnightly'
  if (v === 'four_weekly' || v === 'every4weeks' || v === '4_weekly') return 'four_weekly'
  return 'monthly'
}

/** UK tax-year period number from pay period start date. */
export function calculatePeriodNumber(date: Date, periodType: string): number {
  const normalized = normalizePeriodType(periodType)
  const taxYearStart = getTaxYearStartDate(date)

  if (normalized === 'monthly') {
    const monthsDiff =
      (date.getFullYear() - taxYearStart.getFullYear()) * 12 +
      (date.getMonth() - taxYearStart.getMonth())
    return Math.min(Math.max(monthsDiff + 1, 1), 12)
  }

  const daysDiff = Math.floor((date.getTime() - taxYearStart.getTime()) / (1000 * 60 * 60 * 24))
  const weeksDiff = Math.floor(daysDiff / 7)

  if (normalized === 'weekly') {
    return Math.min(Math.max(weeksDiff + 1, 1), 53)
  }
  if (normalized === 'fortnightly') {
    return Math.min(Math.max(Math.floor(weeksDiff / 2) + 1, 1), 27)
  }
  return Math.min(Math.max(Math.floor(weeksDiff / 4) + 1, 1), 14)
}

async function fetchEmployee(
  companyId: string,
  siteId: string,
  employeeId: string,
): Promise<Employee | null> {
  if (!companyId || !siteId || !employeeId) return null
  const basePath = `companies/${companyId}/sites/${siteId}/data/hr`
  try {
    const list = await fetchEmployees(basePath)
    return (list || []).find((e) => e.id === employeeId) ?? null
  } catch (error) {
    console.warn('[payroll] fetchEmployee failed:', error)
    return null
  }
}

/**
 * Calculate HMRC-compliant payroll for one employee (preview / form).
 * Pass `employeeOverride` when the employee is already loaded in HR context.
 */
export async function calculateEmployeePayroll(
  companyId: string,
  siteId: string,
  employeeId: string,
  payrollData: EmployeePayrollInput,
  employeeOverride?: Employee | null,
): Promise<PayrollCalculationResult> {
  const employee =
    employeeOverride ?? (await fetchEmployee(companyId, siteId, employeeId))
  if (!employee) {
    throw new Error(`Employee not found: ${employeeId}`)
  }

  const periodType = normalizePeriodType(payrollData.periodType)
  const input: PayrollCalculationInput = {
    employee,
    grossPay: payrollData.grossPay,
    payPeriodStart: payrollData.payPeriodStart,
    payPeriodEnd: payrollData.payPeriodEnd,
    periodNumber: payrollData.periodNumber,
    periodType,
    taxYearConfig: getDefaultTaxYearConfig(),
    employeeYTD: createDefaultYTD(),
    bonuses: payrollData.bonuses,
    commission: payrollData.commission,
    troncPayment: payrollData.troncPayment,
    holidayPay: payrollData.holidayPay,
    otherPayments: payrollData.otherPayments,
  }

  const payrollEngine = new PayrollEngine()
  const validation = payrollEngine.validateInput(input)

  if (!validation.valid) {
    const blocking = validation.errors.filter(
      (e) => !/ni number/i.test(e) && !/national insurance number/i.test(e),
    )
    if (blocking.length > 0) {
      throw new Error(`Validation failed: ${blocking.join(', ')}`)
    }
  }

  return payrollEngine.calculatePayroll(input)
}

function scheduleHours(schedule: Schedule): number {
  const startTime = new Date(`${schedule.date}T${schedule.startTime}`)
  const endTime = schedule.clockOutTime
    ? new Date(`${schedule.date}T${schedule.clockOutTime}`)
    : new Date(`${schedule.date}T${schedule.endTime}`)
  const grossHours = (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60)
  const breakHours = Math.max(0, Number(schedule.breakDuration ?? 0) / 60)
  const hours = grossHours - breakHours
  return Number.isFinite(hours) && hours > 0 ? hours : 0
}

export async function generatePayrollFromApprovedSchedules(
  companyId: string,
  siteId: string,
  periodStart: number,
  periodEnd: number,
  periodType: 'weekly' | 'monthly' | 'fortnightly' | 'four_weekly',
  _serviceChargeMap?: Map<string, number>,
): Promise<Partial<Payroll>[]> {
  const { fetchSchedules } = await import('../../data/HRs')
  const basePath = `companies/${companyId}/sites/${siteId}/data/hr`
  const [employees, schedules] = await Promise.all([
    fetchEmployees(basePath),
    fetchSchedules(basePath),
  ])

  const start = new Date(periodStart)
  const end = new Date(periodEnd)
  const allowedStatuses = new Set(['approved', 'confirmed', 'completed', 'scheduled'])

  const byEmployee = new Map<string, Schedule[]>()
  for (const schedule of schedules || []) {
    if (!allowedStatuses.has(schedule.status)) continue
    const d = new Date(schedule.date)
    if (d < start || d > end) continue
    const list = byEmployee.get(schedule.employeeId) || []
    list.push(schedule)
    byEmployee.set(schedule.employeeId, list)
  }

  const periodStartIso = start.toISOString().split('T')[0]
  const periodEndIso = end.toISOString().split('T')[0]
  const periodNumber = calculatePeriodNumber(start, periodType)
  const records: Partial<Payroll>[] = []

  for (const [employeeId, employeeSchedules] of byEmployee.entries()) {
    const employee = (employees || []).find((e) => e.id === employeeId)
    if (!employee) continue

    let regularHours = 0
    let overtimeHours = 0
    const dailyHours: Record<string, number> = {}

    for (const schedule of employeeSchedules) {
      const hours = scheduleHours(schedule)
      if (hours <= 0) continue
      const dateKey = schedule.date
      dailyHours[dateKey] = (dailyHours[dateKey] || 0) + hours
      regularHours += hours
      if (dailyHours[dateKey] > 8) {
        const ot = dailyHours[dateKey] - 8
        overtimeHours += ot
        regularHours -= ot
      }
    }

    regularHours = Math.max(0, Math.round(regularHours * 100) / 100)
    overtimeHours = Math.max(0, Math.round(overtimeHours * 100) / 100)

    const hourlyRate = employee.hourlyRate || 0
    const grossFromHours = regularHours * hourlyRate + overtimeHours * hourlyRate * 1.5

    let calc: PayrollCalculationResult
    try {
      calc = await calculateEmployeePayroll(
        companyId,
        siteId,
        employeeId,
        {
          grossPay: grossFromHours,
          payPeriodStart: periodStart,
          payPeriodEnd: periodEnd,
          periodNumber,
          periodType,
          regularHours,
          overtimeHours,
        },
        employee,
      )
    } catch {
      const tax = grossFromHours * 0.2
      const ni = grossFromHours * 0.12
      const net = grossFromHours - tax - ni
      records.push({
        id: `payroll_${employeeId}_${periodStartIso}`,
        employeeId,
        employeeName: `${employee.firstName} ${employee.lastName}`,
        payPeriodStart: periodStartIso,
        payPeriodEnd: periodEndIso,
        periodStartDate: periodStart,
        periodEndDate: periodEnd,
        regularHours,
        overtimeHours,
        totalHours: regularHours + overtimeHours,
        hoursWorked: regularHours + overtimeHours,
        hourlyRate,
        regularPay: regularHours * hourlyRate,
        overtimePay: overtimeHours * hourlyRate * 1.5,
        grossPay: grossFromHours,
        totalGross: grossFromHours,
        taxDeductions: tax,
        employeeNIDeductions: ni,
        totalDeductions: tax + ni,
        netPay: net,
        totalNet: net,
        status: 'pending',
      })
      continue
    }

    records.push({
      id: `payroll_${employeeId}_${periodStartIso}`,
      employeeId,
      employeeName: `${employee.firstName} ${employee.lastName}`,
      payPeriodStart: periodStartIso,
      payPeriodEnd: periodEndIso,
      periodStartDate: periodStart,
      periodEndDate: periodEnd,
      regularHours,
      overtimeHours,
      totalHours: regularHours + overtimeHours,
      hoursWorked: regularHours + overtimeHours,
      hourlyRate,
      regularPay: regularHours * hourlyRate,
      overtimePay: overtimeHours * hourlyRate * 1.5,
      grossPay: calc.grossPayBeforeDeductions,
      totalGross: calc.grossPayBeforeDeductions,
      taxDeductions: calc.taxCalculation.taxDueThisPeriod,
      employeeNIDeductions: calc.niCalculation.employeeNIThisPeriod,
      employeePensionDeductions: calc.pensionCalculation.employeeContribution,
      studentLoanDeductions: calc.studentLoanCalculation.totalDeduction,
      totalDeductions: calc.totalDeductions,
      netPay: calc.netPay,
      totalNet: calc.netPay,
      taxCode: calc.taxCalculation.taxCode,
      niCategory: calc.niCalculation.niCategory,
      status: 'pending',
    })
  }

  return records
}
