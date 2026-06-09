import { format } from "date-fns"
import type { Department, Employee } from "../../backend/interfaces/HRs"

const currencyGBP = (n: number) =>
  new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0)

export function formatEmployeeAddress(employee: Employee): string {
  const a = employee.address
  if (a && typeof a === "object") {
    const parts = [a.street, a.city, a.state, a.zipCode, a.country].filter(Boolean)
    if (parts.length) return parts.join(", ")
  }
  const loose = [employee.city, employee.zip, employee.country].filter(Boolean)
  return loose.join(", ")
}

export function resolveDepartmentName(employee: Employee, departments: Department[]): string {
  const id = String(employee.departmentId || employee.departmentID || "").trim()
  if (id) {
    const d = departments.find((x) => x.id === id)
    if (d?.name) return d.name
  }
  if (typeof employee.department === "string" && employee.department.trim()) return employee.department.trim()
  return ""
}

export function resolveCompanyDisplayName(companyState: {
  company?: { companyName?: string; name?: string } | null
}): string {
  const c = companyState?.company
  const raw = (c?.companyName || c?.name || "").trim()
  return raw || "Your company"
}

/** Replace `{{placeholder}}` tokens in contract template HTML using employee + context. */
export function mergeContractTemplateBody(
  html: string,
  employee: Employee,
  ctx: {
    companyName: string
    contractStart: Date
    contractEnd?: Date | null
    departments: Department[]
    roleName?: string
  },
): string {
  const fullName =
    `${employee.firstName || ""} ${employee.lastName || ""}`.trim() ||
    (employee as { name?: string }).name ||
    (employee as { fullName?: string }).fullName ||
    ""
  const roleName =
    ctx.roleName ||
    (typeof employee.role === "object" &&
    employee.role &&
    "name" in employee.role &&
    (employee.role as { name?: string }).name) ||
    employee.position ||
    employee.jobTitle ||
    ""
  const dept = resolveDepartmentName(employee, ctx.departments)
  const salaryNum = employee.salary ?? 0
  const hourlyNum = employee.hourlyRate ?? 0
  const startStr = format(ctx.contractStart, "dd MMM yyyy")
  const hireStr = employee.hireDate ? format(new Date(employee.hireDate), "dd MMM yyyy") : ""
  const endStr = ctx.contractEnd ? format(ctx.contractEnd, "dd MMM yyyy") : ""
  const contractDuration = ctx.contractEnd
    ? `From ${startStr} to ${endStr}`
    : employee.employmentType === "fixed_term" ||
        (employee as { contractType?: string }).contractType === "fixed_term"
      ? "Fixed term (see dates)"
      : "Permanent / ongoing"
  const map: Record<string, string> = {
    employeeName: fullName,
    firstName: employee.firstName || "",
    lastName: employee.lastName || "",
    role: roleName,
    position: roleName,
    department: dept,
    email: employee.email || "",
    phone: employee.phone || "",
    address: formatEmployeeAddress(employee),
    nationalInsuranceNumber: employee.nationalInsuranceNumber || "",
    startDate: startStr,
    hireDate: hireStr,
    endDate: endStr,
    contractDuration,
    employmentType: employee.employmentType || "",
    hoursPerWeek: String(employee.hoursPerWeek ?? employee.maxHoursPerWeek ?? 40),
    holidaysPerYear: String(employee.holidaysPerYear ?? 28),
    salary: currencyGBP(salaryNum),
    hourlyRate: currencyGBP(hourlyNum),
    companyName: ctx.companyName,
  }
  return html.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key: string) =>
    key in map ? map[key] : `{{${key}}}`,
  )
}
