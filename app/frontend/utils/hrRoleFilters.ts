import type { Role } from "../../backend/interfaces/HRs"

/** HR roles hidden from management UI (handled as company account roles in Users). */
export function isHiddenSystemHrRole(role: Pick<Role, "id" | "name" | "label">): boolean {
  const normalized = [
    String(role.id || "").trim().toLowerCase(),
    String(role.name || "").trim().toLowerCase(),
    String(role.label || "").trim().toLowerCase(),
  ].filter(Boolean)

  return normalized.some(
    (value) =>
      value === "owner" ||
      value === "system owner" ||
      value === "system_owner" ||
      value === "system-owner",
  )
}

export function filterVisibleHrRoles<T extends Pick<Role, "id" | "name" | "label">>(roles: T[]): T[] {
  return (roles || []).filter((role) => !isHiddenSystemHrRole(role))
}
