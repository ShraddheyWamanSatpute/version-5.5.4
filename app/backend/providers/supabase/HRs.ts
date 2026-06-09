import type * as firebaseProvider from "../../providerContracts/HRs"
import type { Attendance, Employee, Schedule, TimeOffRequest } from "../../interfaces/HRs"
import { authedDataFetch } from "./http"

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue
    search.set(key, String(value))
  }
  const suffix = search.toString()
  return suffix ? `?${suffix}` : ""
}

const makeId = (prefix: string) =>
  `${prefix}_${globalThis.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`}`

const trimPath = (value: string) => String(value || "").replace(/\/+$/, "")

const asString = (value: unknown) => (value === undefined || value === null ? "" : String(value))

const unwrapRowValue = (row: any) => {
  if (!row || typeof row !== "object") return row
  const value =
    row.value && typeof row.value === "object"
      ? row.value
      : row.data && typeof row.data === "object"
        ? row.data
        : row.payload && typeof row.payload === "object"
          ? row.payload
          : null
  return value ? { id: row.id || value.id, ...value } : row
}

const normalizeEmployeeName = (value: any) => {
  const firstName = asString(value?.firstName || value?.first_name || value?.givenName).trim()
  const lastName = asString(value?.lastName || value?.last_name || value?.surname || value?.familyName).trim()
  const combined = `${firstName} ${lastName}`.trim()
  const fallback = asString(value?.name || value?.fullName || value?.employeeName).trim()
  if (combined) {
    return { firstName, lastName, fullName: combined }
  }
  if (!fallback) {
    return { firstName: "", lastName: "", fullName: "" }
  }
  const [first = "", ...rest] = fallback.split(/\s+/)
  return {
    firstName: first,
    lastName: rest.join(" "),
    fullName: fallback,
  }
}

const normalizeEmployee = (value: any): Employee => {
  const row = unwrapRowValue(value)
  const { firstName, lastName } = normalizeEmployeeName(row)
  const roleId = asString(row?.roleId || row?.roleID || row?.role?.id).trim()
  const roleName = typeof row?.role === "string"
    ? row.role
    : asString(row?.role?.label || row?.role?.name || row?.position || row?.jobTitle).trim()
  const deptIdExplicit = asString(row?.departmentId || row?.departmentID || row?.department?.id).trim()
  const deptFromLooseString = typeof row?.department === "string" ? asString(row?.department).trim() : ""
  const departmentId = (deptIdExplicit || deptFromLooseString).trim()
  const deptNameNested =
    row?.department && typeof row?.department === "object"
      ? asString(row?.department?.name || row?.department?.label).trim()
      : ""
  const departmentStringLabel =
    deptNameNested ||
    (deptFromLooseString && deptFromLooseString !== departmentId ? deptFromLooseString : "")
  const department = (departmentStringLabel || (deptIdExplicit ? "" : deptFromLooseString)).trim()
  const status = asString(row?.status).trim().toLowerCase() || (row?.isActive === false ? "inactive" : "active")
  return {
    ...(row || {}),
    id: asString(row?.id || row?.employeeID || row?.userId || row?.uid).trim(),
    employeeID: asString(row?.employeeID || row?.id).trim() || undefined,
    firstName,
    lastName,
    email: asString(row?.email).trim(),
    phone: asString(row?.phone).trim(),
    departmentId,
    department,
    roleId: roleId || undefined,
    role: row?.role,
    hireDate: typeof row?.hireDate === "number" ? row.hireDate : Number(row?.hireDate || row?.createdAt || Date.now()),
    status: ["active", "inactive", "terminated", "on_leave"].includes(status) ? (status as Employee["status"]) : "active",
    createdAt: typeof row?.createdAt === "number" ? row.createdAt : Number(row?.createdAt || Date.now()),
    updatedAt: row?.updatedAt === undefined ? undefined : Number(row.updatedAt),
    position: asString(row?.position || row?.jobTitle || roleName).trim(),
  }
}

const normalizeRole = (value: any) => {
  const row = unwrapRowValue(value)
  const roleName = asString(row?.name || row?.label || row?.title || row?.roleName || row?.role || row?.position || row?.jobTitle).trim()
  const roleLabel = asString(row?.label || row?.name || row?.title || row?.roleName || row?.role || row?.position || row?.jobTitle).trim()
  const departmentId = asString(row?.departmentId || row?.departmentID || row?.department?.id || row?.department).trim()
  const department = typeof row?.department === "string"
    ? row.department
    : asString(row?.department?.name || departmentId).trim()
  const isActive = row?.isActive !== undefined ? Boolean(row.isActive) : row?.active !== false
  return {
    ...(row || {}),
    id: asString(row?.id || row?.roleID || row?.roleId).trim(),
    name: roleName,
    label: roleLabel || roleName,
    description: asString(row?.description).trim(),
    departmentId,
    department,
    permissions: Array.isArray(row?.permissions) ? row.permissions : [],
    isActive,
    active: isActive,
    createdAt: typeof row?.createdAt === "number" ? row.createdAt : Number(row?.createdAt || Date.now()),
    updatedAt: row?.updatedAt === undefined ? undefined : Number(row.updatedAt),
  }
}

const normalizeDepartment = (value: any) => {
  const row = unwrapRowValue(value)
  const payType =
    row?.payType === "hourly" || row?.payType === "salary"
      ? row.payType
      : row?.minSalary || row?.maxSalary || row?.salary
        ? "salary"
        : row?.hourlyRate
          ? "hourly"
          : undefined
  return {
    ...(row || {}),
    id: asString(row?.id || row?.departmentID).trim(),
    name: asString(row?.name || row?.label || row?.departmentName).trim(),
    description: asString(row?.description).trim(),
    managerId: asString(row?.managerId || row?.managerID || row?.manager?.id).trim() || undefined,
    isActive: row?.isActive !== undefined ? Boolean(row.isActive) : row?.active !== false,
    createdAt: typeof row?.createdAt === "number" ? row.createdAt : Number(row?.createdAt || Date.now()),
    updatedAt: row?.updatedAt === undefined ? undefined : Number(row.updatedAt),
    employees: Array.isArray(row?.employees) ? row.employees : [],
    roles: Array.isArray(row?.roles) ? row.roles : [],
    location: asString(row?.location).trim() || undefined,
    employmentType: row?.employmentType,
    payType,
    salary: typeof row?.salary === "number" ? row.salary : undefined,
    hourlyRate: typeof row?.hourlyRate === "number" ? row.hourlyRate : undefined,
    hoursPerWeek: typeof row?.hoursPerWeek === "number" ? row.hoursPerWeek : undefined,
    holidaysPerYear: typeof row?.holidaysPerYear === "number" ? row.holidaysPerYear : undefined,
    minSalary: typeof row?.minSalary === "number" ? row.minSalary : undefined,
    maxSalary: typeof row?.maxSalary === "number" ? row.maxSalary : undefined,
    salaryRange: row?.salaryRange,
  }
}

const normalizeContract = (value: any) => ({
  ...(value || {}),
  id: asString(value?.id || value?.contractId).trim(),
  employeeId: asString(value?.employeeId || value?.employeeID).trim(),
  contractTitle: asString(value?.contractTitle || value?.title).trim(),
  title: asString(value?.title || value?.contractTitle).trim(),
  type: asString(value?.type || value?.contractType).trim() || "permanent",
  contractType: asString(value?.contractType || value?.type).trim() || "permanent",
  roleId: asString(value?.roleId).trim() || undefined,
  roleName: asString(value?.roleName).trim() || undefined,
  status: asString(value?.status).trim() || "draft",
  createdAt: typeof value?.createdAt === "number" ? value.createdAt : Number(value?.createdAt || Date.now()),
  updatedAt: value?.updatedAt === undefined ? undefined : Number(value.updatedAt),
})

const normalizeContractTemplate = (value: any) => ({
  ...(value || {}),
  id: asString(value?.id || value?.templateId).trim(),
  name: asString(value?.name || value?.title || value?.contractTitle).trim(),
  bodyHtml: asString(value?.bodyHtml || value?.body || value?.content),
  defaultType: asString(value?.defaultType || value?.type).trim() || "permanent",
  active: value?.active !== false,
  createdAt: typeof value?.createdAt === "number" ? value.createdAt : Number(value?.createdAt || Date.now()),
  updatedAt: value?.updatedAt === undefined ? undefined : Number(value.updatedAt),
})

const normalizeHrDataPath = (basePath: string) => {
  const trimmed = trimPath(basePath)
  if (!trimmed) return ""
  if (/(?:^|\/)(data|settings)\/hr$/.test(trimmed)) {
    return trimmed
  }
  return `${trimmed}/hr`
}

const hrStoreKey = (basePath: string, section: string) =>
  `${normalizeHrDataPath(basePath)}/${section}`

const hrSettingsSectionKey = (basePath: string, section: string) =>
  `${trimPath(basePath)}/${section}`

const readHrPayload = async <T>(key: string): Promise<T | null> => {
  const result: any = await authedDataFetch(`/settings/generic/${encodeURIComponent(key)}`, { method: "GET" })
  return (result?.row?.payload ?? null) as T | null
}

const writeHrPayload = async (key: string, data: any) => {
  await authedDataFetch(`/settings/generic/${encodeURIComponent(key)}`, {
    method: "PUT",
    body: JSON.stringify({ data }),
  })
}

const readHrCollection = async (basePath: string, collection: string): Promise<Record<string, any>> => {
  const payload = await readHrPayload<any>(hrStoreKey(basePath, collection))
  if (Array.isArray(payload)) {
    return Object.fromEntries(
      payload.map((item) => {
        const id = String(item?.id || makeId(collection))
        return [id, { ...(item || {}), id }]
      }),
    )
  }
  if (payload && typeof payload === "object") {
    return Object.fromEntries(
      Object.entries(payload).map(([key, value]) => [String(key), { ...(value as any), id: String((value as any)?.id || key) }]),
    )
  }
  return {}
}

const writeHrCollection = async (basePath: string, collection: string, data: Record<string, any>) => {
  await writeHrPayload(hrStoreKey(basePath, collection), data)
}

const listHrCollection = async <T>(basePath: string, collection: string): Promise<T[]> =>
  Object.values(await readHrCollection(basePath, collection)) as T[]

const createHrCollectionItem = async <T extends { id?: string }>(basePath: string, collection: string, item: any): Promise<T> => {
  const current = await readHrCollection(basePath, collection)
  const id = String(item?.id || makeId(collection))
  const next = {
    ...(item || {}),
    id,
    createdAt: item?.createdAt ?? Date.now(),
    updatedAt: item?.updatedAt ?? Date.now(),
  }
  current[id] = next
  await writeHrCollection(basePath, collection, current)
  return next as T
}

const updateHrCollectionItem = async <T>(basePath: string, collection: string, itemId: string, updates: any): Promise<T> => {
  const current = await readHrCollection(basePath, collection)
  const existing = current[itemId] || { id: itemId }
  const next = {
    ...existing,
    ...(updates || {}),
    id: itemId,
    createdAt: existing.createdAt ?? Date.now(),
    updatedAt: Date.now(),
  }
  current[itemId] = next
  await writeHrCollection(basePath, collection, current)
  return next as T
}

const deleteHrCollectionItem = async (basePath: string, collection: string, itemId: string) => {
  const current = await readHrCollection(basePath, collection)
  delete current[itemId]
  await writeHrCollection(basePath, collection, current)
}

const normalizeScheduleDate = (value: unknown): string => {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value).toISOString().split("T")[0]
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value)
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().split("T")[0]
    }
    const match = value.match(/(\d{4}-\d{2}-\d{2})/)
    if (match) return match[1]
    return value
  }
  return ""
}

const normalizeSchedule = (value: any): Schedule => {
  const row = unwrapRowValue(value)
  return {
    ...(row || {}),
    id: String(row?.id || ""),
    employeeId: String(row?.employeeId || row?.employeeID || ""),
    employeeName: String(row?.employeeName || ""),
    siteId: row?.siteId || row?.siteID,
    subsiteId: row?.subsiteId || row?.subsiteID,
    date: normalizeScheduleDate(row?.date),
    startTime: String(row?.startTime || ""),
    endTime: String(row?.endTime || ""),
    department: String(row?.department || ""),
    role: row?.role || "",
    notes: row?.notes || "",
    status: row?.status || "scheduled",
    shiftType: row?.shiftType || "regular",
    payType: row?.payType || "hourly",
    payRate: row?.payRate,
    breakDuration:
      typeof row?.breakDuration === "number"
        ? row.breakDuration
        : row?.breakDuration != null && !Number.isNaN(Number(row.breakDuration))
          ? Number(row.breakDuration)
          : undefined,
    clockInTime: row?.clockInTime,
    clockOutTime: row?.clockOutTime,
    actualHours: row?.actualHours,
    clockInLocation: row?.clockInLocation,
    clockOutLocation: row?.clockOutLocation,
    approvedBy: row?.approvedBy,
    approvedAt: row?.approvedAt,
    confirmedBy: row?.confirmedBy,
    confirmedAt: row?.confirmedAt,
    departmentID: row?.departmentID || "",
    createdAt:
      typeof row?.createdAt === "string"
        ? row.createdAt
        : new Date(row?.createdAt || Date.now()).toISOString(),
    updatedAt:
      row?.updatedAt !== undefined
        ? typeof row.updatedAt === "string"
          ? row.updatedAt
          : new Date(row.updatedAt).toISOString()
        : undefined,
  }
}

const normalizeTimeOffRequest = (value: any): TimeOffRequest => {
  const row = unwrapRowValue(value)
  return {
    ...(row || {}),
    id: String(row?.id || row?.timeOffId || row?.timeOffID || ""),
    employeeId: String(row?.employeeId || row?.employeeID || row?.userId || row?.uid || ""),
    status: String(row?.status || row?.state || "pending"),
    startDate: row?.startDate ?? row?.start_date ?? row?.from ?? row?.fromDate ?? row?.from_date,
    endDate: row?.endDate ?? row?.end_date ?? row?.to ?? row?.toDate ?? row?.to_date,
    createdAt: typeof row?.createdAt === "number" ? row.createdAt : Number(row?.createdAt || Date.now()),
    updatedAt: row?.updatedAt === undefined ? undefined : Number(row.updatedAt),
  } as any
}

const normalizeAttendance = (value: any): Attendance => {
  const row = unwrapRowValue(value)
  return {
    ...(row || {}),
    id: String(row?.id || row?.attendanceId || row?.attendanceID || ""),
    employeeId: String(row?.employeeId || row?.employeeID || row?.userId || row?.uid || ""),
    status: row?.status || row?.state || "present",
    createdAt: typeof row?.createdAt === "number" ? row.createdAt : Number(row?.createdAt || Date.now()),
    updatedAt: row?.updatedAt === undefined ? undefined : Number(row.updatedAt),
  } as any
}

export const fetchEmployees: typeof firebaseProvider.fetchEmployees = async (basePath: string) => {
  const result = await authedDataFetch(`/hr/employees${query({ basePath })}`, { method: "GET" })
  return ((result?.rows || []) as any[]).map(normalizeEmployee)
}

export const createEmployee: typeof firebaseProvider.createEmployee = async (basePath: string, employee) => {
  const result = await authedDataFetch(`/hr/employees`, {
    method: "POST",
    body: JSON.stringify({ basePath, data: employee }),
  })
  return result?.id ? String(result.id) : null
}

export const updateEmployee: typeof firebaseProvider.updateEmployee = async (
  basePath: string,
  employeeId: string,
  updates,
) => {
  const result = await authedDataFetch(`/hr/employees/${encodeURIComponent(employeeId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates }),
  })
  return result?.row ? normalizeEmployee(result.row) : null
}

export const deleteEmployee: typeof firebaseProvider.deleteEmployee = async (basePath: string, employeeId: string) => {
  await authedDataFetch(`/hr/employees/${encodeURIComponent(employeeId)}${query({ basePath })}`, {
    method: "DELETE",
  })
  return true
}

export const fetchTimeOffs: typeof firebaseProvider.fetchTimeOffs = async (basePath: string) => {
  const result = await authedDataFetch(`/hr/timeOffs${query({ basePath })}`, { method: "GET" })
  return ((result?.rows || []) as any[]).map(normalizeTimeOffRequest)
}

export const createTimeOff: typeof firebaseProvider.createTimeOff = async (basePath: string, timeOff) => {
  const result = await authedDataFetch(`/hr/timeOffs`, {
    method: "POST",
    body: JSON.stringify({ basePath, data: timeOff }),
  })
  return String(result?.id || "")
}

export const updateTimeOff: typeof firebaseProvider.updateTimeOff = async (
  basePath: string,
  timeOffId: string,
  updates,
) => {
  await authedDataFetch(`/hr/timeOffs/${encodeURIComponent(timeOffId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates }),
  })
}

export const deleteTimeOff: typeof firebaseProvider.deleteTimeOff = async (basePath: string, timeOffId: string) => {
  await authedDataFetch(`/hr/timeOffs/${encodeURIComponent(timeOffId)}${query({ basePath })}`, {
    method: "DELETE",
  })
}

export const fetchAttendances: typeof firebaseProvider.fetchAttendances = async (basePath: string) => {
  const result = await authedDataFetch(`/hr/attendances${query({ basePath })}`, { method: "GET" })
  return ((result?.rows || []) as any[]).map(normalizeAttendance)
}

export const createAttendance: typeof firebaseProvider.createAttendance = async (basePath: string, attendance) => {
  const result = await authedDataFetch(`/hr/attendances`, {
    method: "POST",
    body: JSON.stringify({ basePath, data: attendance }),
  })
  return String(result?.id || "")
}

export const updateAttendance: typeof firebaseProvider.updateAttendance = async (
  basePath: string,
  attendanceId: string,
  updates,
) => {
  await authedDataFetch(`/hr/attendances/${encodeURIComponent(attendanceId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates }),
  })
}

export const deleteAttendance: typeof firebaseProvider.deleteAttendance = async (
  basePath: string,
  attendanceId: string,
) => {
  await authedDataFetch(`/hr/attendances/${encodeURIComponent(attendanceId)}${query({ basePath })}`, {
    method: "DELETE",
  })
}

export const fetchSchedules: typeof firebaseProvider.fetchSchedules = async (basePath: string) => {
  const result = await authedDataFetch(`/hr/schedules${query({ basePath })}`, { method: "GET" })
  return ((result?.rows || []) as any[]).map(normalizeSchedule)
}

export const createSchedule: typeof firebaseProvider.createSchedule = async (basePath: string, schedule) => {
  const result = await authedDataFetch(`/hr/schedules`, {
    method: "POST",
    body: JSON.stringify({ basePath, data: schedule }),
  })
  return result?.id ? String(result.id) : null
}

export const updateSchedule: typeof firebaseProvider.updateSchedule = async (
  basePath: string,
  scheduleId: string,
  updates,
) => {
  const result = await authedDataFetch(`/hr/schedules/${encodeURIComponent(scheduleId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates }),
  })
  return result?.row ? normalizeSchedule(result.row) : null
}

export const deleteSchedule: typeof firebaseProvider.deleteSchedule = async (basePath: string, scheduleId: string) => {
  await authedDataFetch(`/hr/schedules/${encodeURIComponent(scheduleId)}${query({ basePath })}`, {
    method: "DELETE",
  })
  return true
}

// ===== CONTRACTS =====

export const fetchContracts: typeof firebaseProvider.fetchContracts = async (basePath: string) => {
  const result = await authedDataFetch(`/hr/contracts${query({ basePath })}`, { method: "GET" })
  const rows = (result?.rows || []) as any[]
  return rows.map((r: any) => {
    const row = unwrapRowValue(r)
    // `normalizeContract` expects a flat object; ensure id is present even if nested.
    return normalizeContract({ ...(row || {}), id: asString((row as any)?.id || r?.id).trim() })
  })
}

export const createContract: typeof firebaseProvider.createContract = async (basePath: string, contract) => {
  const contractId = String((contract as any)?.id || `ctr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`)
  await authedDataFetch(`/hr/contracts/${encodeURIComponent(contractId)}`, {
    method: "PUT",
    body: JSON.stringify({ basePath, data: { value: { ...(contract as any), id: contractId } } }),
  })
  return contractId
}

export const updateContract: typeof firebaseProvider.updateContract = async (basePath: string, contractId: string, contractUpdates) => {
  // Best-effort merge on the client side: fetch current and overwrite.
  const current = await authedDataFetch(`/hr/contracts/${encodeURIComponent(contractId)}${query({ basePath })}`, {
    method: "GET",
  })
  const existing = unwrapRowValue(current?.row) || current?.row?.value || current?.row?.data || current?.row?.payload || {}
  const next = { ...(existing || {}), ...(contractUpdates as any), id: contractId, updatedAt: Date.now() }
  await authedDataFetch(`/hr/contracts/${encodeURIComponent(contractId)}`, {
    method: "PUT",
    body: JSON.stringify({ basePath, data: { value: next } }),
  })
  return normalizeContract({ id: contractId, ...next }) as any
}

// ===== SERVICE CHARGE =====

export const fetchServiceChargeRules: typeof firebaseProvider.fetchServiceChargeRules = async (basePath: string) => {
  const result = await authedDataFetch(`/hr/serviceChargeRules${query({ basePath })}`, { method: "GET" })
  const row = result?.rows?.[0] || null
  return row?.value || null
}

export const saveServiceChargeRules: typeof firebaseProvider.saveServiceChargeRules = async (
  basePath: string,
  rules: Record<string, any>,
): Promise<void> => {
  await authedDataFetch(`/hr/serviceChargeRules/config`, {
    method: "PUT",
    body: JSON.stringify({ basePath, data: { value: rules || {} } }),
  })
}

export const fetchPosBills: typeof firebaseProvider.fetchPosBills = async (basePath: string): Promise<any> => {
  const result = await authedDataFetch(`/pos/entities/bills${query({ basePath })}`, { method: "GET" })
  const rows = (result?.rows || []) as any[]
  return Object.fromEntries(rows.map((row) => [String(row.id || row.billId || crypto.randomUUID()), row]))
}

export const saveServiceChargeAllocation: typeof firebaseProvider.saveServiceChargeAllocation = async (
  basePath: string,
  allocationId: string,
  allocation: any,
): Promise<void> => {
  await authedDataFetch(`/hr/serviceChargeAllocations/${encodeURIComponent(allocationId)}`, {
    method: "PUT",
    body: JSON.stringify({ basePath, data: { value: allocation } }),
  })
}

export const saveServiceChargeEmployeeAllocation: typeof firebaseProvider.saveServiceChargeEmployeeAllocation = async (
  basePath: string,
  allocId: string,
  data: any,
): Promise<void> => {
  const payload: Record<string, any> = { value: data }
  if (data?.allocationId) payload.allocation_id = String(data.allocationId)
  if (data?.employeeId) payload.employee_id = String(data.employeeId)

  await authedDataFetch(`/hr/serviceChargeEmployeeAllocations/${encodeURIComponent(allocId)}`, {
    method: "PUT",
    body: JSON.stringify({ basePath, data: payload }),
  })
}

export const fetchHRCollection: any = async (basePath: string, collection: string) => {
  switch (String(collection || "")) {
    case "employees":
      return fetchEmployees(basePath)
    case "roles":
      return fetchRoles(basePath)
    case "departments":
      return fetchDepartments(basePath)
    case "schedules":
      return fetchSchedules(basePath)
    case "trainings":
      return fetchTrainings(basePath)
    case "timeOffs":
    case "time_offs":
      return fetchTimeOffs(basePath)
    case "warnings":
      return fetchWarnings(basePath)
    case "attendances":
      return fetchAttendances(basePath)
    case "jobs":
      return fetchJobs(basePath)
    case "candidates":
      return fetchCandidates(basePath)
    case "interviews":
      return fetchInterviews(basePath)
    case "contracts":
      return fetchContracts(basePath)
    case "contractTemplates":
      return fetchContractTemplates(basePath)
    case "announcements":
      return fetchAnnouncements(basePath)
    case "benefits":
      return fetchBenefits(basePath)
    case "payroll":
    case "payrolls":
      return fetchPayroll(basePath)
    case "performanceReviews":
      return fetchPerformanceReviews(basePath)
    default:
      return listHrCollection(basePath, collection)
  }
}

export const fetchHRSettingsSection: any = async (basePath: string, section: string) =>
  readHrPayload<Record<string, any>>(hrSettingsSectionKey(basePath, section))

export const saveHRSettingsSection: any = async (basePath: string, section: string, data: Record<string, any>) =>
  writeHrPayload(hrSettingsSectionKey(basePath, section), data || {})

export const fetchHRIntegrations: any = async (path: string) =>
  (await readHrPayload<Record<string, any>>(path)) || {}

export const saveHRIntegration: any = async (path: string, integration: { id: string } & Record<string, any>) => {
  const current = (await fetchHRIntegrations(path)) || {}
  current[integration.id] = { ...(integration || {}) }
  await writeHrPayload(path, current)
}

export const fetchHREmployeeDefaults: any = async (basePath: string) =>
  readHrPayload<Record<string, any>>(hrStoreKey(basePath, "employeeDefaults"))

export const saveHREmployeeDefaults: any = async (basePath: string, data: Record<string, any>) =>
  writeHrPayload(hrStoreKey(basePath, "employeeDefaults"), data || {})

export const fetchHRPayrollSettings: any = async (basePath: string) =>
  readHrPayload<Record<string, any>>(hrStoreKey(basePath, "payrollSettings"))

export const saveHRPayrollSettings: any = async (basePath: string, data: Record<string, any>) =>
  writeHrPayload(hrStoreKey(basePath, "payrollSettings"), data || {})

export const fetchHrEmailConfig: typeof firebaseProvider.fetchHrEmailConfig = async (basePath: string) =>
  readHrPayload<Record<string, any>>(hrStoreKey(basePath, "emailConfig"))

export const saveHrEmailConfig: typeof firebaseProvider.saveHrEmailConfig = async (basePath: string, data: Record<string, any>) =>
  writeHrPayload(hrStoreKey(basePath, "emailConfig"), data || {})

export const findHRSchedulePath: any = async (paths: string[], scheduleId: string) => {
  for (const path of paths || []) {
    const schedules = await fetchSchedules(path)
    if ((schedules || []).some((schedule: any) => String(schedule?.id || "") === String(scheduleId || ""))) {
      return path
    }
  }
  return null
}

export const findHRReadPath: any = async (paths: string[], entity: string, id: string) => {
  for (const path of paths || []) {
    const rows = await fetchHRCollection(path, entity)
    if ((rows || []).some((row: any) => String(row?.id || "") === String(id || ""))) {
      return path
    }
  }
  return null
}

export const useHRData: typeof firebaseProvider.useHRData = ((basePath: string, collection: string) => ({
  data: [],
  loading: false,
  error: null,
  refresh: async () => fetchHRCollection(basePath, collection),
})) as typeof firebaseProvider.useHRData

export const updateHRAnalytics: typeof firebaseProvider.updateHRAnalytics = async (basePath: string, analytics: any) =>
  writeHrPayload(hrStoreKey(basePath, "analytics"), analytics || {})

export const fetchTrainings: typeof firebaseProvider.fetchTrainings = async (basePath: string) =>
  listHrCollection(basePath, "trainings")

export const createTraining: typeof firebaseProvider.createTraining = async (basePath: string, training: any) =>
  createHrCollectionItem(basePath, "trainings", training)

export const updateTraining: typeof firebaseProvider.updateTraining = async (basePath: string, trainingId: string, updates: any) =>
  updateHrCollectionItem(basePath, "trainings", trainingId, updates)

export const deleteTraining: typeof firebaseProvider.deleteTraining = async (basePath: string, trainingId: string) =>
  deleteHrCollectionItem(basePath, "trainings", trainingId)

export const fetchWarnings: typeof firebaseProvider.fetchWarnings = async (basePath: string) =>
  listHrCollection(basePath, "warnings")

export const createWarning: typeof firebaseProvider.createWarning = async (basePath: string, warning: any) =>
  createHrCollectionItem(basePath, "warnings", warning)

export const updateWarning: typeof firebaseProvider.updateWarning = async (basePath: string, warningId: string, updates: any) =>
  updateHrCollectionItem(basePath, "warnings", warningId, updates)

export const deleteWarning: typeof firebaseProvider.deleteWarning = async (basePath: string, warningId: string) =>
  deleteHrCollectionItem(basePath, "warnings", warningId)

export const fetchJobs: typeof firebaseProvider.fetchJobs = async (basePath: string) =>
  listHrCollection(basePath, "jobs")

export const createJob: typeof firebaseProvider.createJob = async (basePath: string, job: any) =>
  createHrCollectionItem(basePath, "jobs", job)

export const updateJob: typeof firebaseProvider.updateJob = async (basePath: string, jobId: string, updates: any) =>
  updateHrCollectionItem(basePath, "jobs", jobId, updates)

export const deleteJob: typeof firebaseProvider.deleteJob = async (basePath: string, jobId: string) =>
  deleteHrCollectionItem(basePath, "jobs", jobId)

export const fetchCandidates: typeof firebaseProvider.fetchCandidates = async (basePath: string) =>
  listHrCollection(basePath, "candidates")

export const createCandidate: typeof firebaseProvider.createCandidate = async (basePath: string, candidate: any) =>
  createHrCollectionItem(basePath, "candidates", candidate)

export const updateCandidate: typeof firebaseProvider.updateCandidate = async (
  basePath: string,
  candidateId: string,
  updates: any,
) => updateHrCollectionItem(basePath, "candidates", candidateId, updates)

export const deleteCandidate: typeof firebaseProvider.deleteCandidate = async (basePath: string, candidateId: string) =>
  deleteHrCollectionItem(basePath, "candidates", candidateId)

export const fetchInterviews: typeof firebaseProvider.fetchInterviews = async (basePath: string) =>
  listHrCollection(basePath, "interviews")

export const createInterview: typeof firebaseProvider.createInterview = async (basePath: string, interview: any) =>
  createHrCollectionItem(basePath, "interviews", interview)

export const updateInterview: typeof firebaseProvider.updateInterview = async (
  basePath: string,
  interviewId: string,
  updates: any,
) => updateHrCollectionItem(basePath, "interviews", interviewId, updates)

export const deleteInterview: typeof firebaseProvider.deleteInterview = async (basePath: string, interviewId: string) =>
  deleteHrCollectionItem(basePath, "interviews", interviewId)

export const deleteContract: typeof firebaseProvider.deleteContract = async (basePath: string, contractId: string) => {
  await authedDataFetch(`/hr/contracts/${encodeURIComponent(contractId)}${query({ basePath })}`, {
    method: "DELETE",
  })
}

export const fetchContractTemplates: typeof firebaseProvider.fetchContractTemplates = async (basePath: string) =>
  (await listHrCollection(basePath, "contractTemplates")).map(normalizeContractTemplate)

export const createContractTemplate: typeof firebaseProvider.createContractTemplate = async (basePath: string, template: any) =>
  createHrCollectionItem(basePath, "contractTemplates", template)

export const updateContractTemplate: typeof firebaseProvider.updateContractTemplate = async (
  basePath: string,
  templateId: string,
  updates: any,
) => updateHrCollectionItem(basePath, "contractTemplates", templateId, updates)

export const deleteContractTemplate: typeof firebaseProvider.deleteContractTemplate = async (
  basePath: string,
  templateId: string,
) => deleteHrCollectionItem(basePath, "contractTemplates", templateId)

export const fetchAnnouncements: typeof firebaseProvider.fetchAnnouncements = async (basePath: string) =>
  listHrCollection(basePath, "announcements")

export const createAnnouncement: typeof firebaseProvider.createAnnouncement = async (basePath: string, announcement: any) =>
  createHrCollectionItem(basePath, "announcements", announcement)

export const updateAnnouncement: typeof firebaseProvider.updateAnnouncement = async (
  basePath: string,
  announcementId: string,
  updates: any,
) => updateHrCollectionItem(basePath, "announcements", announcementId, updates)

export const deleteAnnouncement: typeof firebaseProvider.deleteAnnouncement = async (
  basePath: string,
  announcementId: string,
) => deleteHrCollectionItem(basePath, "announcements", announcementId)

export const fetchBenefits: typeof firebaseProvider.fetchBenefits = async (basePath: string) =>
  listHrCollection(basePath, "benefits")

export const fetchRoles: typeof firebaseProvider.fetchRoles = async (basePath: string) => {
  const result = await authedDataFetch(`/hr/roles${query({ basePath })}`, { method: "GET" })
  return ((result?.rows || []) as any[]).map(normalizeRole)
}

export const createRole: typeof firebaseProvider.createRole = async (basePath: string, role: any) => {
  const result = await authedDataFetch(`/hr/roles`, {
    method: "POST",
    body: JSON.stringify({ basePath, data: role }),
  })
  return normalizeRole(result?.row || { ...role, id: String(result?.id || "") }) as any
}

export const updateRole: typeof firebaseProvider.updateRole = async (basePath: string, roleId: string, updates: any) => {
  await authedDataFetch(`/hr/roles/${encodeURIComponent(roleId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates }),
  })
}

export const deleteRole: typeof firebaseProvider.deleteRole = async (basePath: string, roleId: string) => {
  await authedDataFetch(`/hr/roles/${encodeURIComponent(roleId)}${query({ basePath })}`, {
    method: "DELETE",
  })
}

export const fetchDepartments: typeof firebaseProvider.fetchDepartments = async (basePath: string) => {
  const result = await authedDataFetch(`/hr/departments${query({ basePath })}`, { method: "GET" })
  return ((result?.rows || []) as any[]).map(normalizeDepartment)
}

export const createDepartment: typeof firebaseProvider.createDepartment = async (basePath: string, department: any) => {
  const result = await authedDataFetch(`/hr/departments`, {
    method: "POST",
    body: JSON.stringify({ basePath, data: department }),
  })
  return normalizeDepartment(result?.row || { ...department, id: String(result?.id || "") }) as any
}

export const updateDepartment: typeof firebaseProvider.updateDepartment = async (
  basePath: string,
  departmentId: string,
  updates: any,
) => {
  const result = await authedDataFetch(`/hr/departments/${encodeURIComponent(departmentId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates }),
  })
  const row = result?.row
  if (row) return normalizeDepartment(row) as any
  const existing = await authedDataFetch(
    `/hr/departments/${encodeURIComponent(departmentId)}${query({ basePath })}`,
    { method: "GET" },
  )
  const prev = unwrapRowValue(existing?.row) || {}
  return normalizeDepartment({ ...prev, ...updates, id: departmentId }) as any
}

export const deleteDepartment: typeof firebaseProvider.deleteDepartment = async (basePath: string, departmentId: string) => {
  await authedDataFetch(`/hr/departments/${encodeURIComponent(departmentId)}${query({ basePath })}`, {
    method: "DELETE",
  })
}

export const fetchPayroll: typeof firebaseProvider.fetchPayroll = async (basePath: string) => {
  const result = await authedDataFetch(`/hr/payrolls${query({ basePath })}`, { method: "GET" })
  return (result?.rows || []) as any[]
}

export const fetchPerformanceReviews: typeof firebaseProvider.fetchPerformanceReviews = async (basePath: string) =>
  listHrCollection(basePath, "performanceReviews")

export const handleHRActionDB: typeof firebaseProvider.handleHRActionDB = async (
  fullBasePath: string,
  action: "fetch" | "create" | "edit" | "delete",
  id?: string,
  data?: any,
) => {
  const segments = String(fullBasePath || "").split("/").filter(Boolean)
  const collection = String(segments.pop() || "")
  const basePath = segments.join("/")
  switch (action) {
    case "fetch":
      return fetchHRCollection(basePath, collection)
    case "create":
      return createHrCollectionItem(basePath, collection, data || {})
    case "edit":
      if (!id) return null
      return updateHrCollectionItem(basePath, collection, id, data || {})
    case "delete":
      if (!id) return false
      await deleteHrCollectionItem(basePath, collection, id)
      return true
    default:
      return null
  }
}
