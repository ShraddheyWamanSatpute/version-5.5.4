/**
 * Resolve employee role/department labels consistently across HR UIs
 * (ScheduleManager, mobile team schedule, etc.)
 */

type IdNameRecord = { id?: string; name?: string; label?: string }

export function resolveDepartmentNameFromRaw(
  raw: unknown,
  departments: IdNameRecord[],
): string {
  const v = String(raw ?? "").trim()
  if (!v) return ""
  const byId = departments.find((d) => String(d?.id ?? "").trim() === v)
  if (byId) return String(byId.name || byId.label || v).trim()
  const byName = departments.find(
    (d) => String(d?.name ?? d?.label ?? "").trim() === v,
  )
  if (byName) return String(byName.name || byName.label || v).trim()
  return v
}

export function resolveRoleNameFromRaw(raw: unknown, roles: IdNameRecord[]): string {
  const v = String(raw ?? "").trim()
  if (!v) return ""
  const byId = roles.find((r) => String(r?.id ?? "").trim() === v)
  if (byId) return String(byId.label || byId.name || v).trim()
  const byName = roles.find(
    (r) => String(r?.label || r?.name || "").trim() === v,
  )
  if (byName) return String(byName.label || byName.name || v).trim()
  return v
}

export function resolveEmployeeDepartmentDisplayName(
  employee: any,
  departments: IdNameRecord[],
): string {
  if (!employee) return ""
  const deptIdRaw =
    employee?.departmentId ||
    employee?.departmentID ||
    employee?.department?.id ||
    ""
  const idStr = String(deptIdRaw || "").trim()
  if (idStr) {
    const byId = departments.find((d) => String(d?.id ?? "").trim() === idStr)
    if (byId) return String(byId.name || byId.label || "").trim()
  }
  const rawField = employee?.department
  if (rawField && typeof rawField === "object") {
    return String(rawField.name || rawField.label || "").trim()
  }
  const asStr = typeof rawField === "string" ? String(rawField).trim() : ""
  if (asStr) {
    return resolveDepartmentNameFromRaw(asStr, departments) || asStr
  }
  return ""
}

export function resolveEmployeeRoleDisplayName(
  employee: any,
  roles: IdNameRecord[],
): string {
  if (!employee) return ""
  const roleId =
    employee?.roleID ||
    employee?.roleId ||
    employee?.role?.id ||
    ""
  const rid = String(roleId || "").trim()
  if (rid) {
    const byId = roles.find((r) => String(r?.id ?? "").trim() === rid)
    if (byId) return String(byId.label || byId.name || "").trim()
    const byName = roles.find(
      (r) =>
        String(r?.name ?? "").trim() === rid ||
        String(r?.label ?? "").trim() === rid,
    )
    if (byName) return String(byName.label || byName.name || "").trim()
  }
  const emb = employee?.role
  if (emb && typeof emb === "object") {
    return String(emb.label || emb.name || "").trim()
  }
  if (typeof emb === "string" && emb.trim()) {
    return resolveRoleNameFromRaw(emb, roles) || emb.trim()
  }
  if (typeof employee?.position === "string" && employee.position.trim()) {
    return employee.position.trim()
  }
  return ""
}

export function employeeMatchesRecordId(employee: any, recordId: string): boolean {
  const id = String(recordId ?? "").trim()
  if (!id || !employee) return false
  return (
    String(employee.id ?? "").trim() === id ||
    String(employee.employeeID ?? "").trim() === id ||
    String(employee.employeeId ?? "").trim() === id
  )
}

export function findEmployeeByRecordId(
  employees: any[],
  recordId: string,
): any | null {
  const id = String(recordId ?? "").trim()
  if (!id) return null
  return employees.find((emp) => employeeMatchesRecordId(emp, id)) ?? null
}
