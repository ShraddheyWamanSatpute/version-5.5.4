/**
 * Payroll calculation API — re-exports client engine (see services/payroll/clientPayroll).
 */

export {
  calculateEmployeePayroll,
  calculatePeriodNumber,
  generatePayrollFromApprovedSchedules,
  normalizePeriodType,
  type EmployeePayrollInput,
  type PayrollCalculationResult,
  type EmployeeYTDData,
} from '../services/payroll/clientPayroll'

const notSupported = (name: string) => {
  throw new Error(`[payroll] ${name} is not available in the client bundle. Use Supabase Edge Functions.`)
}

export const calculatePayroll = async () => notSupported('calculatePayroll')
export const calculatePayrollForEmployee = async () => notSupported('calculatePayrollForEmployee')
export const approvePayrollRecord = async () => notSupported('approvePayrollRecord')
export const getEmployeeYTD = async () => notSupported('getEmployeeYTD')
export const updateEmployeeYTD = async () => notSupported('updateEmployeeYTD')
export const getTaxYearConfig = async () => notSupported('getTaxYearConfig')
export const updateTaxYearConfig = async () => notSupported('updateTaxYearConfig')
