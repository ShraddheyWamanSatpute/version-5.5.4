// Legacy module retained for compatibility.
// Company operations are now handled via the data layer (Supabase provider).
export * from "../data/Company"

import {
  createCompanyInDb,
  updateCompanyInDb,
  getSitesFromDb,
  getCompanyUsersFromDb,
  getUserCompaniesFromDb,
  fetchCompanySetupFromDb,
  saveCompanySetupToDb,
  fetchChecklistsFromDb,
  createChecklistInDb,
  updateChecklistInDb,
  deleteChecklistFromDb,
  fetchChecklistCompletionsFromDb,
  updateRolePermissionsInDb,
  updateAccountRolePermissionsInDb,
  updateDepartmentPermissionsInDb,
  updateUserPermissionsInDb,
  updateEmployeePermissionsInDb,
  getConfigFromDb,
  updateCompanyConfigInDb,
  createSiteInviteInDb,
  getSiteInvitesFromDb,
  getSiteInviteByCodeFromDb,
  createEmployeeJoinCodeInDb,
  getEmployeeJoinCodesFromDb,
  getEmployeeJoinCodeByCodeFromDb,
  revokeEmployeeJoinCodeInDb,
  fetchUserProfileFromDb,
  getSubsiteFromDb,
  getPermissionsFromDb,
  updateDefaultRoleInDb,
  updateDefaultDepartmentInDb,
  updateDefaultPermissionsInDb,
  updateRolePermissionsActiveInDb,
  updateAccountRolePermissionsActiveInDb,
  updateUserPermissionsActiveInDb,
  updateEmployeePermissionsActiveInDb,
  updateDepartmentPermissionsActiveInDb,
  addUserToCompanyInDb,
  fetchChecklistTypesFromDb,
  saveChecklistTypeInDb,
  deleteChecklistTypeInDb,
} from "../data/Company"
import { fetchEmployees, updateEmployee as updateHREmployee } from "../data/HRs"

// Back-compat aliases expected by contexts/components
export const createCompany = createCompanyInDb
export const updateCompany = updateCompanyInDb
export const fetchCompanySetup = fetchCompanySetupFromDb
export const saveCompanySetup = saveCompanySetupToDb

export const getSites = getSitesFromDb
export const getCompanyUsers = getCompanyUsersFromDb
export const getUserCompanies = getUserCompaniesFromDb

export const updateRolePermissions = updateRolePermissionsInDb
export const updateAccountRolePermissions = updateAccountRolePermissionsInDb
export const updateDepartmentPermissions = updateDepartmentPermissionsInDb
export const updateUserPermissions = updateUserPermissionsInDb
export const updateEmployeePermissions = updateEmployeePermissionsInDb

export const getConfig = getConfigFromDb
export const updateCompanyConfig = updateCompanyConfigInDb

export const createSiteInvite = createSiteInviteInDb
export const getSiteInvites = getSiteInvitesFromDb
export const getSiteInviteByCode = getSiteInviteByCodeFromDb

export const getEmployeeJoinCodeByCode = getEmployeeJoinCodeByCodeFromDb
export const createEmployeeJoinCode = createEmployeeJoinCodeInDb
export const listEmployeeJoinCodes = getEmployeeJoinCodesFromDb
export const revokeEmployeeJoinCode = revokeEmployeeJoinCodeInDb
export const fetchUserProfile = fetchUserProfileFromDb
export const getSubsite = getSubsiteFromDb
export const getPermissions = getPermissionsFromDb
export const updateDefaultRole = updateDefaultRoleInDb
export const updateDefaultDepartment = updateDefaultDepartmentInDb
export const updateDefaultPermissions = updateDefaultPermissionsInDb
export const updateRolePermissionsActive = updateRolePermissionsActiveInDb
export const updateAccountRolePermissionsActive = updateAccountRolePermissionsActiveInDb
export const updateUserPermissionsActive = updateUserPermissionsActiveInDb
export const updateEmployeePermissionsActive = updateEmployeePermissionsActiveInDb
export const updateDepartmentPermissionsActive = updateDepartmentPermissionsActiveInDb
export const addUserToCompany = addUserToCompanyInDb

// Not yet re-implemented (previously relied on Firebase-side behavior)
export async function acceptSiteInvite(_inviteCode: string, _userId: string) {
  try {
    const invite = await getSiteInviteByCodeFromDb(_inviteCode)
    if (!invite) return { success: false, message: "Invalid or expired invite code" } as any
    if (invite.expiresAt && Date.now() > invite.expiresAt) {
      return { success: false, message: "This invite link has expired" } as any
    }
    if (invite.status && invite.status !== "pending") {
      return { success: false, message: "This invite link has already been used" } as any
    }
    if (!invite.companyID) return { success: false, message: "Invite missing company" } as any

    const accountRole = String((invite as any)?.accountRole || invite.role || "staff").trim() || "staff"
    await addUserToCompanyInDb(_userId, invite.companyID, {
      companyName: invite.companyName,
      accountRole,
      role: accountRole,
      department: invite.department || null,
      siteId: invite.siteId || null,
      subsiteId: invite.subsiteId || null,
      accessLevel: invite.subsiteId ? "subsite" : "site",
      joinedAt: Date.now(),
      isDefault: true,
      joinCode: _inviteCode,
    })

    // Best-effort mark accepted (non-blocking if table policies block updates)
    try {
      const { createClient } = await import("@supabase/supabase-js")
      const { APP_KEYS } = await import("../config/keys")
      const sb = createClient(APP_KEYS.supabase.url, APP_KEYS.supabase.anonKey)
      await sb
        .from("site_invites")
        .update({ status: "accepted", accepted_by: _userId, accepted_at: Date.now(), updated_at: Date.now() })
        .eq("code", _inviteCode)
    } catch {
      // ignore
    }

    return { success: true, message: "Invite accepted", companyId: invite.companyID, siteId: invite.siteId } as any
  } catch (e: any) {
    return { success: false, message: e?.message || "Failed to accept invite" } as any
  }
}

export async function acceptEmployeeInvite(_inviteCode: string, _userId: string) {
  try {
    const join = await getEmployeeJoinCodeByCodeFromDb(_inviteCode)
    if (!join) return { success: false, message: "Invalid or expired invite code" } as any
    if (join.revoked) return { success: false, message: "This invite link has been revoked" } as any
    if (join.expiresAt && Date.now() > join.expiresAt) return { success: false, message: "This invite link has expired" } as any
    if (!join.companyId) return { success: false, message: "Invite missing company" } as any

    const now = Date.now()
    const employeePathParts = ["companies", join.companyId]
    if (join.siteId) {
      employeePathParts.push("sites", join.siteId)
    }
    if (join.subsiteId) {
      employeePathParts.push("subsites", join.subsiteId)
    }
    employeePathParts.push("data", "hr")
    const employeePath = employeePathParts.join("/")

    const employeeRecord = join.employeeId
      ? (await fetchEmployees(employeePath).catch(() => [])).find((employee: any) =>
          String(employee?.id || employee?.employeeID || employee?.employeeId || "").trim() === String(join.employeeId).trim(),
        )
      : null
    const employeeFirstName = String((employeeRecord as any)?.firstName || (employeeRecord as any)?.first_name || "").trim()
    const employeeLastName = String((employeeRecord as any)?.lastName || (employeeRecord as any)?.last_name || "").trim()
    const employeeEmail = String((employeeRecord as any)?.email || "").trim()
    const employeeDisplayName = `${employeeFirstName} ${employeeLastName}`.trim()

    await addUserToCompanyInDb(_userId, join.companyId, {
      role: join.roleId || null,
      accountRole: "staff",
      siteId: join.siteId || null,
      subsiteId: join.subsiteId || null,
      assignedSites: join.siteId ? [join.siteId] : [],
      assignedSubsites: join.subsiteId ? [join.subsiteId] : [],
      employeeId: join.employeeId || null,
      employeePath,
      accessLevel: join.subsiteId ? "subsite" : join.siteId ? "site" : "company",
      firstName: employeeFirstName || undefined,
      lastName: employeeLastName || undefined,
      displayName: employeeDisplayName || undefined,
      email: employeeEmail || undefined,
      joinedAt: now,
      isDefault: true,
      joinCode: _inviteCode,
    })

    if (join.employeeId) {
      try {
        await updateHREmployee(employeePath, join.employeeId, {
          userId: _userId,
          userID: _userId,
          user_id: _userId,
          uid: _userId,
          userUID: _userId,
          firebaseUid: _userId,
          employeeId: join.employeeId,
          updatedAt: now,
        } as any)
      } catch (employeeLinkError) {
        console.warn("Accepted employee invite but failed to link HR employee record:", employeeLinkError)
      }
    }

    try {
      const { createClient } = await import("@supabase/supabase-js")
      const { APP_KEYS } = await import("../config/keys")
      const sb = createClient(APP_KEYS.supabase.url, APP_KEYS.supabase.anonKey)
      await sb
        .from("employee_join_codes")
        .update({ accepted_by: _userId, accepted_at: now, revoked: true })
        .eq("code", _inviteCode)
    } catch {
      // ignore
    }

    return {
      success: true,
      message: "Invite accepted",
      companyId: join.companyId,
      siteId: join.siteId,
      subsiteId: join.subsiteId,
      employeeId: join.employeeId,
    } as any
  } catch (e: any) {
    return { success: false, message: e?.message || "Failed to accept invite" } as any
  }
}

export async function fetchChecklistTypes(companyId: string, _siteId?: string | null, _subsiteId?: string | null) {
  return await fetchChecklistTypesFromDb(companyId)
}

export async function saveChecklistType(companyId: string, category: string) {
  await saveChecklistTypeInDb(companyId, category)
}

export async function deleteChecklistType(companyId: string, category: string) {
  await deleteChecklistTypeInDb(companyId, category)
}

export async function fetchChecklists(companyId: string, siteId?: string | null, subsiteId?: string | null) {
  return await fetchChecklistsFromDb(companyId, siteId ?? null, subsiteId ?? null)
}

export async function createChecklist(companyId: string, siteId: string | null, subsiteId: string | null, checklist: any) {
  return await createChecklistInDb(companyId, siteId ?? null, subsiteId ?? null, checklist)
}

export async function updateChecklist(
  companyId: string,
  siteId: string | null,
  subsiteId: string | null,
  checklistId: string,
  updates: any,
) {
  return await updateChecklistInDb(companyId, siteId ?? null, subsiteId ?? null, checklistId, updates)
}

export async function deleteChecklist(companyId: string, siteId: string | null, subsiteId: string | null, checklistId: string) {
  return await deleteChecklistFromDb(companyId, siteId ?? null, subsiteId ?? null, checklistId)
}

export async function getChecklistCompletions(companyId: string, siteId?: string | null, subsiteId?: string | null) {
  return await fetchChecklistCompletionsFromDb(companyId, siteId ?? null, subsiteId ?? null)
}
