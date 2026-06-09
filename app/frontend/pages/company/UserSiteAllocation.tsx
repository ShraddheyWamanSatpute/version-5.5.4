"use client"

import React, { useMemo, useState, useEffect } from "react"
import { useLocation } from "react-router-dom"
import {
  Box,
  Typography,
  Collapse,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TablePagination,
  Paper,
  Avatar,
  IconButton,
  Button,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Chip,
  Alert,
  Checkbox,
  FormControlLabel,
  SelectChangeEvent,
} from "@mui/material"
import { Business as BusinessIcon, Edit as EditIcon, Person as PersonIcon, ExpandMore as ExpandMoreIcon } from "@mui/icons-material"
import { useCompany } from "../../../backend/context/CompanyContext"

function displayNameFromProfile(profile: any): string {
  if (!profile || typeof profile !== "object") return ""
  const first = String(profile.firstName || profile.first_name || "").trim()
  const last = String(profile.lastName || profile.last_name || "").trim()
  const combined = `${first} ${last}`.trim()
  if (combined) return combined
  const dn = String(profile.displayName || profile.display_name || "").trim()
  if (dn) return dn
  return String(profile.email || profile.primaryEmail || "").trim()
}

function displayNameFromMembershipData(data: Record<string, unknown> | null | undefined): string {
  if (!data || typeof data !== "object") return ""
  const first = String(data.firstName || data.first_name || "").trim()
  const last = String(data.lastName || data.last_name || "").trim()
  const combined = `${first} ${last}`.trim()
  if (combined) return combined
  const dn = String(data.displayName || data.display_name || "").trim()
  if (dn) return dn
  const site = String(data.siteName || data.site_name || "").trim()
  const subsite = String(data.subsiteName || data.subsite_name || "").trim()
  if (site && subsite) return `Site Account - ${site} / ${subsite}`
  if (site) return `Site Account - ${site}`
  return ""
}
import { getUserCompanyFromDb, updateUserCompanyInDb } from "../../../backend/data/Company"
import { fetchEmployees } from "../../../backend/data/HRs"
import type { Site } from "../../../backend/interfaces/Company"
import DataHeader from "../../components/reusable/DataHeader"
import EmptyStateCard from "../../components/reusable/EmptyStateCard"
import CRUDModal, { isCrudModalHardDismiss, removeWorkspaceFormDraft } from "../../components/reusable/CRUDModal"

const ACCOUNT_ROLES = ["staff", "manager", "admin", "owner", "site"] as const
type AccountRole = (typeof ACCOUNT_ROLES)[number]

interface UserSiteAccess {
  uid: string
  email: string
  displayName: string
  firstName: string
  lastName: string
  /** Company membership account role (not HR employee job title). */
  accountRole: AccountRole
  department: string
  accessLevel: "company" | "site" | "subsite"
  assignedSites: string[] // Array of site IDs
  assignedSubsites: string[] // Array of subsite IDs
  assignedSiteNames?: string[]
  assignedSubsiteNames?: string[]
}

const USER_TABLE_COLUMNS = [
  { id: "photo", label: "Photo", minWidth: 80 },
  { id: "name", label: "Name", minWidth: 200 },
  { id: "email", label: "Email", minWidth: 200 },
  { id: "accountRole", label: "Account role", minWidth: 140 },
  { id: "department", label: "Department", minWidth: 150 },
  { id: "access", label: "Access level", minWidth: 140 },
  { id: "sites", label: "Assigned sites", minWidth: 180 },
  { id: "subsites", label: "Assigned subsites", minWidth: 180 },
  { id: "actions", label: "Actions", minWidth: 100 },
] as const

const getUserDisplayName = (user: UserSiteAccess): string => {
  const full = `${user.firstName} ${user.lastName}`.trim()
  return full || user.displayName || user.email || "—"
}

const getUserInitials = (user: UserSiteAccess): string => {
  const first = user.firstName?.trim()
  const last = user.lastName?.trim()
  if (first || last) {
    return `${(first?.[0] || "")}${(last?.[0] || "")}`.toUpperCase() || "?"
  }
  const dn = user.displayName?.trim()
  if (dn) {
    const parts = dn.split(/\s+/).filter(Boolean)
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
    return dn.slice(0, 2).toUpperCase()
  }
  return user.email?.slice(0, 2).toUpperCase() || "?"
}

const ACCOUNT_ROLE_SET = new Set<string>(ACCOUNT_ROLES)
const STAFF_AUTO_ALLOCATION_ROLES = new Set<AccountRole>(["staff", "manager"])
const HR_DATA_SEGMENT = "data/hr"

const buildHrBasePath = (companyId: string, siteId?: string, subsiteId?: string): string => {
  const parts = ["companies", companyId]
  if (siteId) parts.push("sites", siteId)
  if (subsiteId) parts.push("subsites", subsiteId)
  parts.push(HR_DATA_SEGMENT)
  return parts.join("/")
}

const parseHrBasePath = (basePath: string): { siteId?: string; subsiteId?: string } => {
  const parts = basePath.split("/").filter(Boolean)
  const siteIndex = parts.indexOf("sites")
  const subsiteIndex = parts.indexOf("subsites")
  let siteId: string | undefined
  let subsiteId: string | undefined
  if (siteIndex >= 0 && parts[siteIndex + 1]) siteId = parts[siteIndex + 1]
  if (subsiteIndex >= 0 && parts[subsiteIndex + 1]) subsiteId = parts[subsiteIndex + 1]
  return { siteId, subsiteId }
}

const getEmployeeUserId = (emp: Record<string, unknown>): string =>
  String(emp.userId || emp.userID || emp.user_id || emp.uid || emp.userUID || emp.firebaseUid || "").trim()

const employeePlacementRank = (emp: Record<string, unknown>): number => {
  if (String(emp.subsite_id || emp.subsiteId || emp.subsiteID || "").trim()) return 3
  if (String(emp.site_id || emp.siteId || emp.siteID || "").trim()) return 2
  if (String(emp.base_path || emp.basePath || "").trim()) return 1
  return 0
}

const findSiteIdForSubsite = (sitesList: Site[], subsiteId: string): string | undefined => {
  for (const site of sitesList) {
    if (!site.subsites || typeof site.subsites !== "object") continue
    const match = Object.values(site.subsites).find((sub: any) => sub.subsiteID === subsiteId)
    if (match) return site.siteID
  }
  return undefined
}

const resolveEmployeePlacement = (
  emp: Record<string, unknown>,
  sitesList: Site[],
): { siteId?: string; subsiteId?: string } => {
  let siteId = String(emp.site_id || emp.siteId || emp.siteID || "").trim() || undefined
  let subsiteId = String(emp.subsite_id || emp.subsiteId || emp.subsiteID || "").trim() || undefined

  if (!siteId && !subsiteId) {
    const parsed = parseHrBasePath(String(emp.base_path || emp.basePath || ""))
    siteId = parsed.siteId
    subsiteId = parsed.subsiteId
  }

  if (subsiteId && !siteId) {
    siteId = findSiteIdForSubsite(sitesList, subsiteId)
  }

  return { siteId, subsiteId }
}

const buildAllocationFromPlacement = (placement: {
  siteId?: string
  subsiteId?: string
}): Pick<UserSiteAccess, "accessLevel" | "assignedSites" | "assignedSubsites"> => {
  const { siteId, subsiteId } = placement
  if (subsiteId) {
    return {
      accessLevel: "subsite",
      assignedSites: siteId ? [siteId] : [],
      assignedSubsites: [subsiteId],
    }
  }
  if (siteId) {
    return {
      accessLevel: "site",
      assignedSites: [siteId],
      assignedSubsites: [],
    }
  }
  return {
    accessLevel: "company",
    assignedSites: [],
    assignedSubsites: [],
  }
}

const readAssignedSites = (membership: Record<string, unknown> | null | undefined): string[] => {
  if (!membership) return []
  const fromArray =
    (Array.isArray(membership.assignedSites) && membership.assignedSites) ||
    (Array.isArray(membership.assigned_sites) && membership.assigned_sites) ||
    []
  if (fromArray.length) return fromArray.map((id) => String(id)).filter(Boolean)
  const siteId = String(membership.siteId || membership.site_id || "").trim()
  return siteId ? [siteId] : []
}

const readAssignedSubsites = (membership: Record<string, unknown> | null | undefined): string[] => {
  if (!membership) return []
  const fromArray =
    (Array.isArray(membership.assignedSubsites) && membership.assignedSubsites) ||
    (Array.isArray(membership.assigned_subsites) && membership.assigned_subsites) ||
    []
  if (fromArray.length) return fromArray.map((id) => String(id)).filter(Boolean)
  const subsiteId = String(membership.subsiteId || membership.subsite_id || "").trim()
  return subsiteId ? [subsiteId] : []
}

const shouldAutoAllocateFromEmployee = (role: AccountRole): boolean => STAFF_AUTO_ALLOCATION_ROLES.has(role)

const membershipNeedsEmployeeAllocation = (
  assignedSites: string[],
  assignedSubsites: string[],
  placement: { siteId?: string; subsiteId?: string },
): boolean => {
  if (!placement.siteId && !placement.subsiteId) return false
  if (assignedSites.length === 0 && assignedSubsites.length === 0) return true
  if (placement.subsiteId && !assignedSubsites.includes(placement.subsiteId)) return true
  if (placement.siteId && !assignedSites.includes(placement.siteId)) return true
  return false
}

const fetchEmployeesByUserId = async (companyId: string, sitesList: Site[]): Promise<Map<string, Record<string, unknown>>> => {
  const paths: string[] = [buildHrBasePath(companyId)]
  for (const site of sitesList) {
    paths.push(buildHrBasePath(companyId, site.siteID))
    if (site.subsites && typeof site.subsites === "object") {
      for (const sub of Object.values(site.subsites) as any[]) {
        const subsiteId = String(sub?.subsiteID || "").trim()
        if (subsiteId) paths.push(buildHrBasePath(companyId, site.siteID, subsiteId))
      }
    }
  }

  const byUid = new Map<string, Record<string, unknown>>()
  for (const path of paths) {
    const rows = await fetchEmployees(path).catch(() => [])
    for (const row of rows) {
      const emp = row as unknown as Record<string, unknown>
      const uid = getEmployeeUserId(emp)
      if (!uid) continue
      const existing = byUid.get(uid)
      if (!existing || employeePlacementRank(emp) > employeePlacementRank(existing)) {
        byUid.set(uid, emp)
      }
    }
  }
  return byUid
}

const normalizeAccountRole = (raw: unknown): AccountRole => {
  const v = String(raw || "").trim().toLowerCase()
  if (v === "staff" || v === "user" || v === "employee") return "staff"
  if (v === "manager" || v === "supervisor") return "manager"
  if (v === "admin") return "admin"
  if (v === "owner") return "owner"
  if (v === "site") return "site"
  return "staff"
}

/** Company membership account role (staff/owner/site/etc.), not HR employee job title. */
const resolveMembershipAccountRole = (
  membership: Record<string, unknown> | null | undefined,
  listRow?: Record<string, unknown> | null | undefined,
): AccountRole => {
  const embedded =
    membership?.data && typeof membership.data === "object" && !Array.isArray(membership.data)
      ? (membership.data as Record<string, unknown>)
      : null

  const explicitCandidates = [
    embedded?.accountRole,
    embedded?.account_role,
    membership?.accountRole,
    membership?.account_role,
    listRow?.accountRole,
    listRow?.account_role,
  ]

  for (const raw of explicitCandidates) {
    if (typeof raw === "string" && raw.trim()) {
      return normalizeAccountRole(raw)
    }
  }

  const roleColumnCandidates = [membership?.role, listRow?.role, listRow?.companyRole]
  for (const raw of roleColumnCandidates) {
    const v = String(raw || "").trim().toLowerCase()
    if (v && ACCOUNT_ROLE_SET.has(v)) {
      return normalizeAccountRole(v)
    }
  }

  return "staff"
}

const UserSiteAllocation: React.FC = () => {
  const { state: companyState, getCompanyUsers, fetchUserProfile } = useCompany()
  const location = useLocation()
  const [users, setUsers] = useState<UserSiteAccess[]>([])
  const [sites, setSites] = useState<Site[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [selectedUser, setSelectedUser] = useState<UserSiteAccess | null>(null)
  const [tempAccessLevel, setTempAccessLevel] = useState<"company" | "site" | "subsite">("company")
  const [tempAssignedSites, setTempAssignedSites] = useState<string[]>([])
  const [tempAssignedSubsites, setTempAssignedSubsites] = useState<string[]>([])
  const [tempAccountRole, setTempAccountRole] = useState<AccountRole>("staff")
  const [sitesListOpen, setSitesListOpen] = useState(true)
  const [subsitesListOpen, setSubsitesListOpen] = useState(true)

  // Search / filter / sort UI state
  const [searchTerm, setSearchTerm] = useState<string>("")
  const [filtersExpanded, setFiltersExpanded] = useState<boolean>(false)
  const [accountRoleFilter, setAccountRoleFilter] = useState<string[]>([])
  const [accessLevelFilter, setAccessLevelFilter] = useState<string[]>([])
  const [departmentFilter, setDepartmentFilter] = useState<string[]>([])
  const [siteFilter, setSiteFilter] = useState<string[]>([])
  const [subsiteFilter, setSubsiteFilter] = useState<string[]>([])
  const [sortValue, setSortValue] = useState<string>("name")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc")
  const [page, setPage] = useState(0)
  const [rowsPerPage, setRowsPerPage] = useState(25)

  // Load users and sites
  useEffect(() => {
    if (!companyState.companyID) return
    loadData()
  }, [companyState.companyID])

  const loadData = async () => {
    if (!companyState.companyID) return

    setLoading(true)
    setError(null)

    try {
      // Use sites from CompanyContext
      const sitesList: Site[] = companyState.sites || []
      setSites(sitesList)

      // Load all company users using the context function
      const companyUsers = await getCompanyUsers(companyState.companyID)
      const employeesByUid = await fetchEmployeesByUserId(companyState.companyID, sitesList)

      const uids = [
        ...new Set(
          companyUsers
            .map((u: any) =>
              String(u?.uid || u?.user_id || u?.userId || u?.id || "").trim(),
            )
            .filter(Boolean),
        ),
      ]
      const profileByUid: Record<string, any> = {}
      await Promise.all(
        uids.map(async (uid) => {
          try {
            const p = await fetchUserProfile(uid)
            if (p) profileByUid[uid] = p
          } catch {
            // ignore
          }
        }),
      )

      const usersList: UserSiteAccess[] = []

      for (const userData of companyUsers) {
        const uid = String(
          userData.uid || userData.user_id || userData.userId || (userData as any).id || "",
        ).trim()
        if (!uid) continue

        const profile = profileByUid[uid]
        const profileName = displayNameFromProfile(profile)
        const profileEmail = String(profile?.email || profile?.primaryEmail || "").trim()

        const userCompanyData = (await getUserCompanyFromDb(uid, companyState.companyID)) as
          | Record<string, unknown>
          | null

        const membershipData =
          userCompanyData?.data && typeof userCompanyData.data === "object" && !Array.isArray(userCompanyData.data)
            ? (userCompanyData.data as Record<string, unknown>)
            : userData?.data && typeof userData.data === "object" && !Array.isArray(userData.data)
              ? (userData.data as Record<string, unknown>)
              : {}
        const membershipName = displayNameFromMembershipData(membershipData)

        const firstName =
          String(profile?.firstName || profile?.first_name || membershipData.firstName || membershipData.first_name || "").trim()
        const lastName =
          String(profile?.lastName || profile?.last_name || membershipData.lastName || membershipData.last_name || "").trim()

        let accessLevel: "company" | "site" | "subsite" = "company"
        let assignedSites: string[] = readAssignedSites(userCompanyData)
        let assignedSubsites: string[] = readAssignedSubsites(userCompanyData)

        if (userCompanyData) {
          const level = String(userCompanyData.accessLevel || userCompanyData.access_level || "company").trim()
          if (level === "site" || level === "subsite" || level === "company") {
            accessLevel = level
          }
        }

        const accountRole = resolveMembershipAccountRole(
          userCompanyData,
          userData as Record<string, unknown>,
        )

        const employeeRecord = employeesByUid.get(uid)
        if (employeeRecord && shouldAutoAllocateFromEmployee(accountRole)) {
          const placement = resolveEmployeePlacement(employeeRecord, sitesList)
          if (membershipNeedsEmployeeAllocation(assignedSites, assignedSubsites, placement)) {
            const derived = buildAllocationFromPlacement(placement)
            accessLevel = derived.accessLevel
            assignedSites = derived.assignedSites
            assignedSubsites = derived.assignedSubsites

            if (userCompanyData && companyState.companyID) {
              try {
                const prevData =
                  userCompanyData.data && typeof userCompanyData.data === "object" && !Array.isArray(userCompanyData.data)
                    ? { ...(userCompanyData.data as Record<string, unknown>) }
                    : {}
                await updateUserCompanyInDb(uid, companyState.companyID, {
                  accessLevel,
                  role: accountRole,
                  accountRole,
                  assignedSites,
                  assignedSubsites,
                  siteId: assignedSites.length === 1 ? assignedSites[0] : null,
                  subsiteId: assignedSubsites.length === 1 ? assignedSubsites[0] : null,
                  data: { ...prevData, accountRole },
                })
              } catch {
                // non-blocking — still show derived allocation in the table
              }
            }
          }
        }

        // Get site and subsite names
        const assignedSiteNames = assignedSites
          .map(siteId => sitesList.find(s => s.siteID === siteId)?.name)
          .filter(Boolean) as string[]

        const assignedSubsiteNames: string[] = []
        for (const subsiteId of assignedSubsites) {
          for (const site of sitesList) {
            if (site.subsites) {
              const subsite = Object.values(site.subsites).find((sub: any) => sub.subsiteID === subsiteId)
              if (subsite) {
                assignedSubsiteNames.push((subsite as any).name)
                break
              }
            }
          }
        }

        usersList.push({
          uid,
          email: profileEmail || String(membershipData.email || userData.email || "").trim() || "",
          displayName:
            profileName ||
            membershipName ||
            String(userData.displayName || "").trim() ||
            profileEmail ||
            String(membershipData.email || userData.email || "").trim() ||
            "Unknown user",
          firstName,
          lastName,
          accountRole,
          department: userData.department || userData.companyDepartment || "general",
          accessLevel,
          assignedSites,
          assignedSubsites,
          assignedSiteNames,
          assignedSubsiteNames,
        })
      }
      
      setUsers(usersList)
    } catch (err) {
      console.error("Error loading data:", err)
      setError("Failed to load users and sites")
    } finally {
      setLoading(false)
    }
  }

  const handleEditUser = (user: UserSiteAccess) => {
    setSelectedUser(user)
    setTempAccessLevel(user.accessLevel)
    const siteIds = [...(user.assignedSites || [])]
    const subsiteIds = [...(user.assignedSubsites || [])]
    for (const subsiteId of subsiteIds) {
      const parentSiteId = findSiteIdForSubsite(sites, subsiteId)
      if (parentSiteId && !siteIds.includes(parentSiteId)) {
        siteIds.push(parentSiteId)
      }
    }
    setTempAssignedSites(siteIds)
    setTempAssignedSubsites(subsiteIds)
    setTempAccountRole(normalizeAccountRole(user.accountRole))
    setEditDialogOpen(true)
  }

  const handleAccessLevelChange = (event: SelectChangeEvent<"company" | "site" | "subsite">) => {
    const newAccessLevel = event.target.value as "company" | "site" | "subsite"
    setTempAccessLevel(newAccessLevel)
    
    // Clear assigned sites/subsites if access level is company
    if (newAccessLevel === "company") {
      setTempAssignedSites([])
      setTempAssignedSubsites([])
    } else if (newAccessLevel === "site") {
      setTempAssignedSubsites([])
    }
  }

  const handleSiteToggle = (siteId: string) => {
    setTempAssignedSites(prev => {
      if (prev.includes(siteId)) {
        // When unchecking a site, also remove its subsites
        const site = sites.find(s => s.siteID === siteId)
        if (site?.subsites) {
          const subsiteIds = Object.values(site.subsites).map((sub: any) => sub.subsiteID)
          setTempAssignedSubsites(prevSubsites => prevSubsites.filter(id => !subsiteIds.includes(id)))
        }
        return prev.filter(id => id !== siteId)
      } else {
        return [...prev, siteId]
      }
    })
  }

  const handleSubsiteToggle = (subsiteId: string, parentSiteId: string) => {
    setTempAssignedSubsites((prev) => {
      if (prev.includes(subsiteId)) {
        const site = sites.find((s) => s.siteID === parentSiteId)
        const siblingIds =
          site?.subsites && typeof site.subsites === "object"
            ? Object.values(site.subsites).map((sub: any) => sub.subsiteID)
            : []
        const stillHasSibling = siblingIds.some((id) => id !== subsiteId && prev.includes(id))
        if (!stillHasSibling) {
          setTempAssignedSites((sitePrev) => sitePrev.filter((id) => id !== parentSiteId))
        }
        return prev.filter((id) => id !== subsiteId)
      }

      setTempAssignedSites((sitePrev) =>
        sitePrev.includes(parentSiteId) ? sitePrev : [...sitePrev, parentSiteId],
      )
      return [...prev, subsiteId]
    })
    setTempAccessLevel("subsite")
  }

  const handleSaveUserAllocation = async () => {
    if (!selectedUser || !companyState.companyID) return

    setLoading(true)
    setError(null)

    try {
      // Update user's company data in their profile (users/{uid}/companies/{companyID})
      const existingData = await getUserCompanyFromDb(selectedUser.uid, companyState.companyID)
      
      if (existingData) {
        const prevData =
          existingData?.data && typeof existingData.data === "object" && !Array.isArray(existingData.data)
            ? { ...(existingData.data as Record<string, unknown>) }
            : {}

        const assignedSites = [...new Set(tempAssignedSites.map((id) => String(id).trim()).filter(Boolean))]
        const assignedSubsites =
          tempAccessLevel === "subsite"
            ? [...new Set(tempAssignedSubsites.map((id) => String(id).trim()).filter(Boolean))]
            : []

        const membershipUpdate: Record<string, unknown> = {
          accessLevel: tempAccessLevel,
          role: tempAccountRole,
          accountRole: tempAccountRole,
          assignedSites,
          assignedSubsites,
          data: { ...prevData, accountRole: tempAccountRole },
        }

        if (tempAccessLevel === "company") {
          membershipUpdate.siteId = null
          membershipUpdate.subsiteId = null
        } else {
          membershipUpdate.siteId = assignedSites.length === 1 ? assignedSites[0] : null
          membershipUpdate.subsiteId =
            tempAccessLevel === "subsite" && assignedSubsites.length === 1 ? assignedSubsites[0] : null

          if (assignedSites.length === 1) {
            const site = sites.find((s) => s.siteID === assignedSites[0])
            if (site?.name) membershipUpdate.siteName = site.name
          }
          if (assignedSubsites.length === 1) {
            for (const site of sites) {
              if (!site.subsites) continue
              const subsite = Object.values(site.subsites).find(
                (sub: any) => sub.subsiteID === assignedSubsites[0],
              )
              if (subsite) {
                membershipUpdate.subsiteName = (subsite as any).name
                break
              }
            }
          }
        }

        await updateUserCompanyInDb(selectedUser.uid, companyState.companyID, membershipUpdate)
        
        setSuccess(
          `Successfully updated ${selectedUser.displayName} (account role: ${tempAccountRole}) with ${tempAccessLevel} level access`,
        )
        setEditDialogOpen(false)
        setSelectedUser(null)

        removeWorkspaceFormDraft(location.pathname, {
          crudEntity: "userAllocationEdit",
          crudMode: "edit",
          id: selectedUser.uid,
          itemLabel: selectedUser.displayName,
        })
        
        // Reload data
        await loadData()
      } else {
        setError("User company data not found")
      }
    } catch (err) {
      console.error("Error saving user allocation:", err)
      setError("Failed to save user allocation")
    } finally {
      setLoading(false)
    }
  }

  const getAccessLevelChip = (accessLevel: "company" | "site" | "subsite") => {
    const colors = {
      company: "success",
      site: "primary",
      subsite: "secondary",
    } as const

    return (
      <Chip
        label={accessLevel.charAt(0).toUpperCase() + accessLevel.slice(1)}
        size="small"
        color={colors[accessLevel]}
        variant="outlined"
      />
    )
  }

  const getAccountRoleChip = (role: AccountRole) => {
    const colors: Record<AccountRole, "default" | "primary" | "secondary" | "error" | "info" | "success" | "warning"> = {
      owner: "error",
      admin: "error",
      manager: "warning",
      staff: "default",
      site: "info",
    }

    return (
      <Chip
        label={role ? role.charAt(0).toUpperCase() + role.slice(1) : "—"}
        size="small"
        color={colors[role] || "default"}
      />
    )
  }

  const accountRoleFilterOptions = useMemo(
    () =>
      ACCOUNT_ROLES.map((r) => ({
        id: r,
        name: r.charAt(0).toUpperCase() + r.slice(1),
      })),
    [],
  )

  const accessLevelFilterOptions = useMemo(() => {
    return [
      { id: "company", name: "Company" },
      { id: "site", name: "Site" },
      { id: "subsite", name: "Subsite" },
    ]
  }, [])

  const departmentFilterOptions = useMemo(() => {
    const depts = Array.from(new Set((users || []).map((u) => (u.department || "").trim()).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b),
    )
    return depts.map((d) => ({ id: d.toLowerCase(), name: d }))
  }, [users])

  const siteFilterOptions = useMemo(() => {
    const options = [{ id: "__all__", name: "All Sites" }]
    for (const s of sites || []) {
      if (s?.name) options.push({ id: s.siteID, name: s.name })
    }
    return options
  }, [sites])

  const subsiteFilterOptions = useMemo(() => {
    const options: { id: string; name: string }[] = [{ id: "__na__", name: "N/A" }]
    for (const site of sites || []) {
      const subs = site.subsites && typeof site.subsites === "object" ? Object.values(site.subsites) : []
      for (const sub of subs as any[]) {
        if (sub?.name) options.push({ id: sub.subsiteID, name: sub.name })
      }
    }
    // Deduplicate by name for UI simplicity
    const byName = new Map<string, { id: string; name: string }>()
    for (const o of options) byName.set(o.name, o)
    return Array.from(byName.values())
  }, [sites])

  const filteredAndSortedUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    const dir = sortDirection === "asc" ? 1 : -1

    const matchesFilters = (u: UserSiteAccess) => {
      if (accountRoleFilter.length > 0) {
        const role = normalizeAccountRole(u.accountRole).toLowerCase()
        const ok = accountRoleFilter.some((r) => r.toLowerCase() === role)
        if (!ok) return false
      }
      if (accessLevelFilter.length > 0) {
        const level = (u.accessLevel || "").toLowerCase()
        const ok = accessLevelFilter.some((a) => a.toLowerCase() === level)
        if (!ok) return false
      }
      if (departmentFilter.length > 0) {
        const dept = (u.department || "").toLowerCase()
        const ok = departmentFilter.some((d) => d.toLowerCase() === dept)
        if (!ok) return false
      }

      const siteNamesDisplay = u.accessLevel === "company" ? ["All Sites"] : u.assignedSiteNames || []
      const subsiteNamesDisplay = u.accessLevel === "subsite" ? u.assignedSubsiteNames || [] : ["N/A"]

      if (siteFilter.length > 0) {
        const ok = siteFilter.some((sel) => siteNamesDisplay.some((sn) => sn === sel))
        if (!ok) return false
      }

      if (subsiteFilter.length > 0) {
        const ok = subsiteFilter.some((sel) => subsiteNamesDisplay.some((ssn) => ssn === sel))
        if (!ok) return false
      }

      return true
    }

    const matchesQuery = (u: UserSiteAccess) => {
      if (!q) return true
      const siteNamesDisplay = u.accessLevel === "company" ? ["All Sites"] : u.assignedSiteNames || []
      const subsiteNamesDisplay = u.accessLevel === "subsite" ? u.assignedSubsiteNames || [] : ["N/A"]

      const haystack = [
        u.displayName,
        u.email,
        u.accountRole,
        u.department,
        u.accessLevel,
        ...siteNamesDisplay,
        ...subsiteNamesDisplay,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
      return haystack.includes(q)
    }

    const filtered = (users || []).filter((u) => matchesFilters(u) && matchesQuery(u))

    const sorted = [...filtered].sort((a, b) => {
      const aSites = a.accessLevel === "company" ? Number.MAX_SAFE_INTEGER : a.assignedSites?.length || 0
      const bSites = b.accessLevel === "company" ? Number.MAX_SAFE_INTEGER : b.assignedSites?.length || 0
      const aSubsites = a.accessLevel === "subsite" ? a.assignedSubsites?.length || 0 : 0
      const bSubsites = b.accessLevel === "subsite" ? b.assignedSubsites?.length || 0 : 0

      switch (sortValue) {
        case "email":
          return String(a.email || "").localeCompare(String(b.email || "")) * dir
        case "accountRole":
          return String(a.accountRole || "").localeCompare(String(b.accountRole || "")) * dir
        case "department":
          return String(a.department || "").localeCompare(String(b.department || "")) * dir
        case "access":
          return String(a.accessLevel || "").localeCompare(String(b.accessLevel || "")) * dir
        case "sites":
          return (aSites - bSites) * dir
        case "subsites":
          return (aSubsites - bSubsites) * dir
        case "name":
        default:
          return String(a.displayName || "").localeCompare(String(b.displayName || "")) * dir
      }
    })

    return sorted
  }, [
    users,
    searchTerm,
    accountRoleFilter,
    accessLevelFilter,
    departmentFilter,
    siteFilter,
    subsiteFilter,
    sortValue,
    sortDirection,
  ])

  const paginatedUsers = useMemo(() => {
    const start = page * rowsPerPage
    return filteredAndSortedUsers.slice(start, start + rowsPerPage)
  }, [filteredAndSortedUsers, page, rowsPerPage])

  useEffect(() => {
    setPage(0)
  }, [
    searchTerm,
    accountRoleFilter,
    accessLevelFilter,
    departmentFilter,
    siteFilter,
    subsiteFilter,
    sortValue,
    sortDirection,
  ])

  const renderAssignedSites = (user: UserSiteAccess) => {
    if (user.accessLevel === "company") {
      return (
        <Typography variant="body2" color="text.secondary">
          All sites
        </Typography>
      )
    }
    if (user.assignedSiteNames && user.assignedSiteNames.length > 0) {
      return (
        <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap", justifyContent: "center" }}>
          {user.assignedSiteNames.map((siteName, index) => (
            <Chip key={index} label={siteName} size="small" />
          ))}
        </Box>
      )
    }
    return (
      <Typography variant="body2" color="error">
        No sites assigned
      </Typography>
    )
  }

  const renderAssignedSubsites = (user: UserSiteAccess) => {
    if (user.accessLevel === "subsite" && user.assignedSubsiteNames && user.assignedSubsiteNames.length > 0) {
      return (
        <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap", justifyContent: "center" }}>
          {user.assignedSubsiteNames.map((subsiteName, index) => (
            <Chip key={index} label={subsiteName} size="small" variant="outlined" />
          ))}
        </Box>
      )
    }
    if (user.accessLevel === "subsite") {
      return (
        <Typography variant="body2" color="error">
          No subsites assigned
        </Typography>
      )
    }
    return (
      <Typography variant="body2" color="text.secondary">
        N/A
      </Typography>
    )
  }

  return (
    <Box sx={{ p: 0 }}>
      <DataHeader
        showDateControls={false}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search users, account roles, sites..."
        filters={[
          {
            label: "Account role",
            options: accountRoleFilterOptions,
            selectedValues: accountRoleFilter,
            onSelectionChange: setAccountRoleFilter,
          },
          {
            label: "Access Level",
            options: accessLevelFilterOptions,
            selectedValues: accessLevelFilter,
            onSelectionChange: setAccessLevelFilter,
          },
          ...(departmentFilterOptions.length > 0
            ? [
                {
                  label: "Department",
                  options: departmentFilterOptions,
                  selectedValues: departmentFilter,
                  onSelectionChange: setDepartmentFilter,
                },
              ]
            : []),
          {
            label: "Site",
            options: siteFilterOptions,
            selectedValues: siteFilter,
            onSelectionChange: setSiteFilter,
          },
          {
            label: "Subsite",
            options: subsiteFilterOptions,
            selectedValues: subsiteFilter,
            onSelectionChange: setSubsiteFilter,
          },
        ]}
        filtersExpanded={filtersExpanded}
        onFiltersToggle={() => setFiltersExpanded((p) => !p)}
        sortOptions={[
          { value: "name", label: "Name" },
          { value: "email", label: "Email" },
          { value: "accountRole", label: "Account role" },
          { value: "department", label: "Department" },
          { value: "access", label: "Access level" },
          { value: "sites", label: "Assigned sites" },
          { value: "subsites", label: "Assigned subsites" },
        ]}
        sortValue={sortValue}
        sortDirection={sortDirection}
        onSortChange={(value, direction) => {
          setSortValue(value)
          setSortDirection(direction)
        }}
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {success && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess(null)}>
          {success}
        </Alert>
      )}

      <Paper
        sx={{
          width: "100%",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          height: "calc(100vh - 300px)",
          minHeight: 400,
        }}
      >
        <TableContainer sx={{ flex: 1, overflow: "auto" }}>
          <Table stickyHeader>
            <TableHead>
              <TableRow>
                {USER_TABLE_COLUMNS.map((column) => (
                  <TableCell
                    key={column.id}
                    align="center"
                    style={{ minWidth: column.minWidth }}
                    sx={{ padding: "16px 16px", textAlign: "center !important" }}
                  >
                    <Typography variant="subtitle2" sx={{ fontWeight: "bold" }}>
                      {column.label}
                    </Typography>
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {users.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={USER_TABLE_COLUMNS.length} align="center" sx={{ py: 4 }}>
                    <EmptyStateCard
                      icon={PersonIcon}
                      title="No users found"
                      description="Invite users to your company first."
                      cardSx={{ maxWidth: 560, mx: "auto", boxShadow: "none" }}
                    />
                  </TableCell>
                </TableRow>
              ) : filteredAndSortedUsers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={USER_TABLE_COLUMNS.length} align="center" sx={{ py: 4 }}>
                    <EmptyStateCard
                      icon={PersonIcon}
                      title="No results"
                      description="Try adjusting your search, filters, or sort options."
                      cardSx={{ maxWidth: 560, mx: "auto", boxShadow: "none" }}
                    />
                  </TableCell>
                </TableRow>
              ) : (
                paginatedUsers.map((user) => (
                  <TableRow
                    key={user.uid}
                    hover
                    onClick={() => handleEditUser(user)}
                    sx={{
                      cursor: "pointer",
                      "& > td": { paddingTop: 1, paddingBottom: 1 },
                    }}
                  >
                    <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                      <Box sx={{ display: "flex", justifyContent: "center" }}>
                        <Avatar sx={{ width: 40, height: 40 }}>
                          {getUserInitials(user)}
                        </Avatar>
                      </Box>
                    </TableCell>
                    <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                        {getUserDisplayName(user)}
                      </Typography>
                      {user.firstName || user.lastName ? (
                        <Typography variant="caption" color="text.secondary" noWrap display="block">
                          {user.displayName}
                        </Typography>
                      ) : null}
                    </TableCell>
                    <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                      {user.email || "—"}
                    </TableCell>
                    <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                      {getAccountRoleChip(user.accountRole)}
                    </TableCell>
                    <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                      {user.department || "—"}
                    </TableCell>
                    <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                      {getAccessLevelChip(user.accessLevel)}
                    </TableCell>
                    <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                      {renderAssignedSites(user)}
                    </TableCell>
                    <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                      {renderAssignedSubsites(user)}
                    </TableCell>
                    <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                      <Box display="flex" gap={1} justifyContent="center">
                        <IconButton
                          size="small"
                          color="primary"
                          title="Edit user access"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleEditUser(user)
                          }}
                        >
                          <EditIcon />
                        </IconButton>
                      </Box>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
        {filteredAndSortedUsers.length > 0 && (
          <Box sx={{ flexShrink: 0, borderTop: 1, borderColor: "divider" }}>
            <TablePagination
              rowsPerPageOptions={[10, 25, 50, 100]}
              component="div"
              count={filteredAndSortedUsers.length}
              rowsPerPage={rowsPerPage}
              page={page}
              onPageChange={(_event, newPage) => setPage(newPage)}
              onRowsPerPageChange={(event) => {
                setRowsPerPage(parseInt(event.target.value, 10))
                setPage(0)
              }}
            />
          </Box>
        )}
      </Paper>

      {/* Edit User Dialog */}
      <CRUDModal
        open={editDialogOpen}
        onClose={(reason) => {
          setEditDialogOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            setSelectedUser(null)
            setTempAccessLevel("company")
            setTempAssignedSites([])
            setTempAssignedSubsites([])
            setTempAccountRole("staff")
          }
        }}
        workspaceFormShortcut={
          selectedUser
            ? {
                crudEntity: "userAllocationEdit",
                crudMode: "edit",
                id: selectedUser.uid,
                itemLabel: selectedUser.displayName,
              }
            : null
        }
        title="Edit user access"
        icon={<EditIcon />}
        mode="edit"
        onSave={handleSaveUserAllocation}
        saveButtonText="Save Changes"
        maxWidth="md"
        fullWidth
        loading={loading}
        disabled={
          loading ||
          (tempAccessLevel === "site" && tempAssignedSites.length === 0) ||
          (tempAccessLevel === "subsite" && (tempAssignedSites.length === 0 || tempAssignedSubsites.length === 0))
        }
      >
        {selectedUser && (
          <Box sx={{ mt: 0 }}>
              <Typography variant="body1" sx={{ mb: 3 }}>
                User: <strong>{selectedUser.displayName}</strong> ({selectedUser.email})
              </Typography>
              {(selectedUser.firstName || selectedUser.lastName) && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: -2.25, mb: 3 }}>
                  Name: {`${selectedUser.firstName} ${selectedUser.lastName}`.trim()}
                </Typography>
              )}

              <FormControl fullWidth sx={{ mb: 3 }}>
                <InputLabel id="user-site-allocation-account-role-label" component="span">
                  Account role
                </InputLabel>
                <Select
                  labelId="user-site-allocation-account-role-label"
                  id="user-site-allocation-account-role"
                  name="accountRole"
                  value={tempAccountRole}
                  label="Account role"
                  onChange={(e) => setTempAccountRole(normalizeAccountRole(e.target.value))}
                >
                  <MenuItem value="staff">Staff</MenuItem>
                  <MenuItem value="manager">Manager</MenuItem>
                  <MenuItem value="admin">Admin</MenuItem>
                  <MenuItem value="owner">Owner</MenuItem>
                  <MenuItem value="site">Site</MenuItem>
                </Select>
                <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: "block" }}>
                  Login / company membership role only — not HR employee profile.
                </Typography>
              </FormControl>

              <FormControl fullWidth sx={{ mb: 3 }}>
                <InputLabel id="user-site-allocation-access-label" component="span">
                  Access Level
                </InputLabel>
                <Select
                  labelId="user-site-allocation-access-label"
                  id="user-site-allocation-access"
                  name="accessLevel"
                  value={tempAccessLevel}
                  label="Access Level"
                  onChange={handleAccessLevelChange}
                >
                  <MenuItem value="company">Company Level - Access to all sites</MenuItem>
                  <MenuItem value="site">Site Level - Access to specific sites</MenuItem>
                  <MenuItem value="subsite">Subsite Level - Access to specific subsites</MenuItem>
                </Select>
              </FormControl>

              {(tempAccessLevel === "site" || tempAccessLevel === "subsite") && (
                <Box>
                  {sites.length === 0 ? (
                    <EmptyStateCard
                      icon={BusinessIcon}
                      title="No sites available"
                      description="Create sites first."
                      cardSx={{ boxShadow: "none" }}
                    />
                  ) : (
                    <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                      <Box
                        role="button"
                        tabIndex={0}
                        onClick={() => setSitesListOpen((p) => !p)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") setSitesListOpen((p) => !p)
                        }}
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 0.5,
                          py: 0.75,
                          borderRadius: 1,
                          bgcolor: "background.paper",
                          cursor: "pointer",
                          userSelect: "none",
                        }}
                      >
                        <Typography variant="subtitle2" sx={{ textAlign: "center" }}>
                          Sites
                        </Typography>
                        <ExpandMoreIcon sx={{ fontSize: 20, transform: sitesListOpen ? "rotate(180deg)" : "rotate(0deg)", transition: "0.15s" }} />
                      </Box>

                      <Collapse in={sitesListOpen} timeout="auto" unmountOnExit>
                        <Box
                          sx={{
                            display: "grid",
                            gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", md: "1fr 1fr 1fr" },
                            gap: 0.5,
                            px: 0.5,
                          }}
                        >
                          {sites.map((site) => (
                            <Box
                              key={site.siteID}
                              sx={{
                                display: "flex",
                                alignItems: "center",
                                gap: 0.75,
                                py: 0.25,
                                px: 0.5,
                                borderRadius: 1,
                                "&:hover": { bgcolor: "action.hover" },
                              }}
                            >
                              <Checkbox
                                size="small"
                                checked={tempAssignedSites.includes(site.siteID)}
                                onChange={() => handleSiteToggle(site.siteID)}
                                sx={{ p: 0.5 }}
                              />
                              <Box sx={{ minWidth: 0 }}>
                                <Typography variant="body2" sx={{ lineHeight: 1.2 }} noWrap>
                                  {site.name}
                                </Typography>
                                <Typography variant="caption" color="text.secondary" sx={{ display: "block", lineHeight: 1.2 }} noWrap>
                                  {site.address?.street || "No address"}
                                </Typography>
                              </Box>
                            </Box>
                          ))}
                        </Box>
                      </Collapse>

                      {tempAccessLevel === "subsite" && (
                        (() => {
                          const allowedSites = new Set(tempAssignedSites)
                          const subsites = (sites || [])
                            .filter((s) => allowedSites.has(s.siteID))
                            .flatMap((s) => (s.subsites && typeof s.subsites === "object" ? Object.values(s.subsites) : []) as any[])

                          return (
                            <>
                              <Box
                                role="button"
                                tabIndex={0}
                                onClick={() => setSubsitesListOpen((p) => !p)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") setSubsitesListOpen((p) => !p)
                                }}
                                sx={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  gap: 0.5,
                                  py: 0.75,
                                  borderRadius: 1,
                                  bgcolor: "background.paper",
                                  cursor: "pointer",
                                  userSelect: "none",
                                }}
                              >
                                <Typography variant="subtitle2" sx={{ textAlign: "center" }}>
                                  Subsites
                                </Typography>
                                <ExpandMoreIcon
                                  sx={{
                                    fontSize: 20,
                                    transform: subsitesListOpen ? "rotate(180deg)" : "rotate(0deg)",
                                    transition: "0.15s",
                                  }}
                                />
                              </Box>

                              <Collapse in={subsitesListOpen} timeout="auto" unmountOnExit>
                                {tempAssignedSites.length === 0 ? (
                                  <Alert severity="info" sx={{ mt: 1 }}>
                                    Select at least one site to choose subsites.
                                  </Alert>
                                ) : subsites.length === 0 ? (
                                  <Alert severity="info" sx={{ mt: 1 }}>
                                    No subsites available for the selected sites.
                                  </Alert>
                                ) : (
                                  <Box
                                    sx={{
                                      display: "grid",
                                      gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", md: "1fr 1fr 1fr" },
                                      gap: 0.5,
                                      px: 0.5,
                                      mt: 0.5,
                                    }}
                                  >
                                    {subsites.map((sub: any) => {
                                      const parentSite = (sites || []).find((s) => {
                                        if (!s.subsites || typeof s.subsites !== "object") return false
                                        return Object.values(s.subsites).some(
                                          (ss: any) => ss.subsiteID === sub.subsiteID,
                                        )
                                      })
                                      const parentSiteId = parentSite?.siteID || ""
                                      return (
                                      <Box
                                        key={sub.subsiteID}
                                        sx={{
                                          display: "flex",
                                          alignItems: "center",
                                          gap: 0.75,
                                          py: 0.25,
                                          px: 0.5,
                                          borderRadius: 1,
                                          "&:hover": { bgcolor: "action.hover" },
                                        }}
                                      >
                                        <Checkbox
                                          size="small"
                                          checked={tempAssignedSubsites.includes(sub.subsiteID)}
                                          disabled={!parentSiteId}
                                          onChange={() => {
                                            if (parentSiteId) handleSubsiteToggle(sub.subsiteID, parentSiteId)
                                          }}
                                          sx={{ p: 0.5 }}
                                        />
                                        <Typography variant="body2" sx={{ lineHeight: 1.2 }} noWrap>
                                          {sub.name}
                                        </Typography>
                                      </Box>
                                      )
                                    })}
                                  </Box>
                                )}
                              </Collapse>
                            </>
                          )
                        })()
                      )}
                    </Box>
                  )}
                </Box>
              )}

              {tempAccessLevel === "site" && tempAssignedSites.length === 0 && (
                <Alert severity="warning" sx={{ mt: 2 }}>
                  Please select at least one site for site-level access
                </Alert>
              )}
              {tempAccessLevel === "subsite" && (tempAssignedSites.length === 0 || tempAssignedSubsites.length === 0) && (
                <Alert severity="warning" sx={{ mt: 2 }}>
                  Please select at least one site and one subsite for subsite-level access
                </Alert>
              )}
          </Box>
        )}
      </CRUDModal>
    </Box>
  )
}

export default UserSiteAllocation

