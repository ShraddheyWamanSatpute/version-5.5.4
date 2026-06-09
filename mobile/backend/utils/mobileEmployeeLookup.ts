/**
 * Smart Employee Lookup for ESS
 * 
 * 1. Checks saved location in user company data first (fast path)
 * 2. Searches across sites/subsites if not found
 * 3. Saves location once found for faster future lookups
 */

import { getSitesFromDb, getCompanyUserFromDb, updateCompanyUserInDb, getUserCompanyFromDb, updateUserCompanyInDb } from "../../../app/backend/data/Company"
import { fetchEmployees } from "../../../app/backend/data/HRs"
import type { Employee } from "../../../app/backend/interfaces/HRs"

export interface EmployeeLocation {
  employee: Employee
  basePath: string
  siteId?: string
  subsiteId?: string
  companyId: string
}

export interface FindEmployeeOptions {
  /** Sites already loaded by CompanyContext — avoids a duplicate getSitesFromDb round-trip. */
  knownSites?: any[]
}

const lookupInflight = new Map<string, Promise<EmployeeLocation | null>>()
const lookupCache = new Map<string, EmployeeLocation | null>()

const lookupKey = (userId: string, companyId: string) => `${companyId}:${userId}`

export const clearEmployeeLookupCache = (userId?: string, companyId?: string) => {
  if (userId && companyId) {
    const key = lookupKey(userId, companyId)
    lookupCache.delete(key)
    lookupInflight.delete(key)
    return
  }
  lookupCache.clear()
  lookupInflight.clear()
}

const HR_SEGMENT = ["data", "hr"].join("/")

const buildHrBasePath = (companyId: string, siteId?: string, subsiteId?: string) => {
  const parts = ["companies", companyId]
  if (siteId) {
    parts.push("sites", siteId)
  }
  if (subsiteId) {
    parts.push("subsites", subsiteId)
  }
  parts.push(HR_SEGMENT)
  return parts.join("/")
}

const firstString = (...values: any[]) => {
  for (const value of values) {
    const text = String(value || "").trim()
    if (text) return text
  }
  return undefined
}

const findMatchingEmployee = (employees: Employee[], userId: string, employeeId?: string) =>
  employees.find((emp: any) => {
    const empUserId = getEmployeeUserId(emp)
    const empId = getEmployeeRecordId(emp)
    return (
      (employeeId && String(empId) === String(employeeId)) ||
      String(empUserId) === String(userId) ||
      String(empId) === String(userId) ||
      String(emp?.id) === String(userId)
    )
  }) as Employee | undefined

function getEmployeeUserId(emp: any): string | null {
  if (!emp) return null
  return (
    emp.userId ||
    emp.userID ||
    emp.user_id ||
    emp.uid ||
    emp.userUID ||
    emp.firebaseUid ||
    null
  )
}

function getEmployeeRecordId(emp: any): string | null {
  if (!emp) return null
  return emp.id || emp.employeeId || emp.employeeID || null
}

/**
 * Find employee by userId across company, sites, and subsites
 * Uses saved location first, then checks HR context, then searches Firebase if needed
 */
export const findEmployeeForUser = async (
  userId: string,
  companyId: string,
  savedLocation?: {
    employeePath?: string
    employeeId?: string
    siteId?: string
    subsiteId?: string
  },
  hrEmployees?: Employee[], // Optional: already-loaded employees from HR context
  options?: FindEmployeeOptions
): Promise<EmployeeLocation | null> => {
  const key = lookupKey(userId, companyId)
  if (lookupCache.has(key)) {
    return lookupCache.get(key) ?? null
  }
  const inflight = lookupInflight.get(key)
  if (inflight) return inflight

  const run = async (): Promise<EmployeeLocation | null> => {
  try {
    // Step 0: Check HR context employees first (fastest - already loaded)
    if (hrEmployees && hrEmployees.length > 0) {
      const found = hrEmployees.find((emp: any) => {
        const empUserId = getEmployeeUserId(emp)
        const empId = getEmployeeRecordId(emp)
        return String(empUserId) === String(userId) || 
               String(empId) === String(userId) ||
               String(emp.id) === String(userId)
      }) as Employee | undefined
      
      if (found) {
        const basePath = savedLocation?.employeePath || buildHrBasePath(companyId, savedLocation?.siteId, savedLocation?.subsiteId)
        const result: EmployeeLocation = {
          employee: found,
          basePath,
          siteId: savedLocation?.siteId,
          subsiteId: savedLocation?.subsiteId,
          companyId,
        }
        console.log("[ESS] Found employee in HR context:", found.id)
        lookupCache.set(key, result)
        return result
      }
    }

    // Step 1: Try saved location (fast path)
    if (savedLocation?.employeePath && savedLocation?.employeeId) {
      console.log("[ESS] Trying saved location:", savedLocation.employeePath)
      const savedEmployees = await fetchEmployees(savedLocation.employeePath)
      const employee = findMatchingEmployee(savedEmployees, userId, savedLocation.employeeId)

      if (employee) {
        const result: EmployeeLocation = {
          employee,
          basePath: savedLocation.employeePath,
          siteId: savedLocation.siteId,
          subsiteId: savedLocation.subsiteId,
          companyId,
        }
        console.log("[ESS] Found employee using saved location:", savedLocation.employeePath)
        lookupCache.set(key, result)
        return result
      }

      console.warn("[ESS] Saved location employee doesn't match userId")
    }

    // Step 2: Search across company, sites, and subsites
    console.log("[ESS] Searching for employee across company...", { userId, companyId })
    const result = await searchEmployeeAcrossCompany(userId, companyId, savedLocation, options?.knownSites)
    
    if (result) {
      console.log("[ESS] Found employee via search:", result.basePath)
      // Step 3: Save location for future lookups
      await saveEmployeeLocation(userId, companyId, result)
      lookupCache.set(key, result)
      return result
    }

    console.warn("[ESS] Employee not found in any location")
    return null
  } catch (error) {
    console.error("[ESS] Error finding employee:", error)
    return null
  }
  }

  const promise = run().finally(() => lookupInflight.delete(key))
  lookupInflight.set(key, promise)
  return promise
}

/**
 * Search for employee across company, sites, and subsites
 */
const searchSiteHr = async (
  companyId: string,
  siteId: string,
  userId: string,
  sites?: any[]
): Promise<EmployeeLocation | null> => {
  const siteHrPath = buildHrBasePath(companyId, siteId)
  const employeeList = await fetchEmployees(siteHrPath)

  if (employeeList.length > 0) {
    const found = findMatchingEmployee(employeeList, userId)
    if (found) {
      return { employee: found, basePath: siteHrPath, siteId, companyId }
    }
  }

  const siteRecord = sites?.find((site: any) => String(site?.siteID || site?.id || "") === siteId) as any
  const subsites = siteRecord?.subsites || {}
  const subsiteIds = Array.isArray(subsites)
    ? subsites.map((subsite: any) => String(subsite?.subsiteID || subsite?.id || "")).filter(Boolean)
    : Object.keys(subsites)

  if (subsiteIds.length === 0) return null

  const subsiteResults = await Promise.all(
    subsiteIds.map(async (subsiteId) => {
      const subsiteHrPath = buildHrBasePath(companyId, siteId, subsiteId)
      const list = await fetchEmployees(subsiteHrPath)
      if (list.length === 0) return null
      const match = findMatchingEmployee(list, userId)
      return match
        ? ({ employee: match, basePath: subsiteHrPath, siteId, subsiteId, companyId } as EmployeeLocation)
        : null
    })
  )

  return subsiteResults.find((r) => r !== null) ?? null
}

const searchExactHrLocation = async (
  companyId: string,
  siteId: string | undefined,
  subsiteId: string | undefined,
  userId: string,
): Promise<EmployeeLocation | null> => {
  if (!siteId) return null

  const exactHrPath = buildHrBasePath(companyId, siteId, subsiteId)
  const employees = await fetchEmployees(exactHrPath)
  if (employees.length === 0) return null

  const found = findMatchingEmployee(employees as Employee[], userId)
  return found
    ? { employee: found, basePath: exactHrPath, siteId, subsiteId, companyId }
    : null
}

const searchEmployeeAcrossCompany = async (
  userId: string,
  companyId: string,
  savedLocation?: { siteId?: string; subsiteId?: string },
  knownSites?: any[]
): Promise<EmployeeLocation | null> => {
  try {
    console.log("[ESS] Starting search across company...", { userId, companyId })
    
    // Step 0: Check company/users/{userId} for employeeId reference
    const userData = await getCompanyUserFromDb(companyId, userId)
    
    const userDataPayload = userData?.data && typeof userData.data === "object" ? userData.data : {}
    const userDataSiteId = firstString(
      userData?.siteId,
      userData?.siteID,
      userData?.site_id,
      userData?.selectedSiteID,
      userDataPayload.siteId,
      userDataPayload.siteID,
      userDataPayload.site_id,
      userDataPayload.selectedSiteID,
      Array.isArray(userData?.assigned_sites) ? userData.assigned_sites[0] : undefined,
      Array.isArray(userData?.assignedSites) ? userData.assignedSites[0] : undefined,
    )
    const userDataSubsiteId = firstString(
      userData?.subsiteId,
      userData?.subsiteID,
      userData?.subsite_id,
      userData?.selectedSubsiteID,
      userDataPayload.subsiteId,
      userDataPayload.subsiteID,
      userDataPayload.subsite_id,
      userDataPayload.selectedSubsiteID,
      Array.isArray(userData?.assigned_subsites) ? userData.assigned_subsites[0] : undefined,
      Array.isArray(userData?.assignedSubsites) ? userData.assignedSubsites[0] : undefined,
    )

    if (userData) {
      const employeeId = firstString(
        userData.employeeId,
        userData.employeeID,
        userData.employee_id,
        userDataPayload.employeeId,
        userDataPayload.employeeID,
        userDataPayload.employee_id,
      )
      const employeePath = firstString(
        userData.employeePath,
        userData.hrPath,
        userDataPayload.employeePath,
        userDataPayload.hrPath,
      )

      if (employeeId || employeePath) {
        console.log("[ESS] Found employee reference in company/users:", employeeId)
        const path = employeePath || buildHrBasePath(companyId, userDataSiteId, userDataSubsiteId)
        
        const employees = await fetchEmployees(path)
        const employee = findMatchingEmployee(employees, userId, employeeId)
        if (employee) {
          console.log("[ESS] Found employee using company/users reference")
          return {
            employee,
            basePath: path,
            siteId: userDataSiteId,
            subsiteId: userDataSubsiteId,
            companyId,
          }
        }
      }
    }
    
    // Prefer saved site first (most companies store HR at site level)
    if (savedLocation?.siteId && savedLocation?.subsiteId) {
      const savedExactResult = await searchExactHrLocation(
        companyId,
        savedLocation.siteId,
        savedLocation.subsiteId,
        userId,
      )
      if (savedExactResult) {
        console.log("[ESS] Found at saved subsite:", savedLocation.subsiteId)
        return savedExactResult
      }
    }

    if (savedLocation?.siteId) {
      const savedSiteResult = await searchSiteHr(companyId, savedLocation.siteId, userId, knownSites)
      if (savedSiteResult) {
        console.log("[ESS] Found at saved site:", savedLocation.siteId)
        return savedSiteResult
      }
    }

    // Company-level HR (skip when we already know a site scope)
    if (!savedLocation?.siteId) {
      const companyHrPath = buildHrBasePath(companyId)
      console.log("[ESS] Checking company level:", companyHrPath)
      const companyEmployees = await fetchEmployees(companyHrPath)

      if (companyEmployees.length > 0) {
        const found = findMatchingEmployee(companyEmployees as Employee[], userId)
        if (found) {
          console.log("[ESS] Found at company level:", found.id)
          return { employee: found, basePath: companyHrPath, companyId }
        }
      } else {
        console.log("[ESS] Company level HR path doesn't exist")
      }
    }

    const sites =
      knownSites && knownSites.length > 0 ? knownSites : await getSitesFromDb(companyId, true)

    const fallbackSiteIds = [
      savedLocation?.siteId,
      userDataSiteId,
    ].map((id) => firstString(id)).filter(Boolean) as string[]

    if (!sites.length && fallbackSiteIds.length > 0) {
      console.log("[ESS] No site list found; trying saved/user site IDs:", fallbackSiteIds)
      const directSiteResults = await Promise.all(
        Array.from(new Set(fallbackSiteIds)).map((siteId) => searchSiteHr(companyId, siteId, userId))
      )
      const directFound = directSiteResults.find((r) => r !== null)
      if (directFound) return directFound
    }

    if (!sites.length) {
      console.log("[ESS] No sites found for company")
      return null
    }

    const siteIds = sites.map((site: any) => String(site?.siteID || site?.id || "")).filter(Boolean)
    const orderedSiteIds = savedLocation?.siteId
      ? [savedLocation.siteId, ...siteIds.filter((id) => id !== savedLocation.siteId)]
      : siteIds

    console.log("[ESS] Searching", orderedSiteIds.length, "sites...")

    const siteResults = await Promise.all(
      orderedSiteIds.map((siteId) => searchSiteHr(companyId, siteId, userId, sites))
    )
    const found = siteResults.find((r) => r !== null)

    return found ?? null
  } catch (error) {
    console.error("[ESS] Error searching for employee:", error)
    return null
  }
}

/**
 * Save employee location in user company data for faster future lookups
 */
const saveEmployeeLocation = async (
  userId: string,
  companyId: string,
  location: EmployeeLocation
): Promise<void> => {
  try {
    // Extract siteId and subsiteId from path
    const pathParts = location.basePath.split('/')
    const siteIndex = pathParts.indexOf('sites')
    const subsiteIndex = pathParts.indexOf('subsites')
    
    let siteId: string | undefined
    let subsiteId: string | undefined
    
    if (subsiteIndex !== -1 && subsiteIndex < pathParts.length - 1) {
      subsiteId = pathParts[subsiteIndex + 1]
    }
    if (siteIndex !== -1 && siteIndex < pathParts.length - 1) {
      siteId = pathParts[siteIndex + 1]
    }

    // Update user's company data with employee location
    const userCompanyData = await getUserCompanyFromDb(userId, companyId)
    
    if (userCompanyData) {
      const updates: any = {
        employeeId: location.employee.id,
        employeePath: location.basePath,
      }
      
      if (siteId) updates.siteId = siteId
      if (subsiteId) updates.subsiteId = subsiteId
      
      // Also update role and department from employee if available
      if (location.employee.role) updates.role = location.employee.role
      if (location.employee.department) updates.department = location.employee.department
      
      await updateUserCompanyInDb(userId, companyId, updates)
      console.log("[ESS] Saved employee location for faster lookup:", updates)
    }

    // Also update company/users/{userId} with same data
    const companyUserData = await getCompanyUserFromDb(companyId, userId)
    
    if (companyUserData) {
      const updates: any = {
        employeeId: location.employee.id,
        employeePath: location.basePath,
      }
      
      if (siteId) updates.siteId = siteId
      if (subsiteId) updates.subsiteId = subsiteId
      
      if (location.employee.role) updates.role = location.employee.role
      if (location.employee.department) updates.department = location.employee.department
      
      await updateCompanyUserInDb(companyId, userId, updates)
    }
  } catch (error) {
    console.error("[ESS] Error saving employee location:", error)
    // Don't throw - this is non-critical
  }
}
