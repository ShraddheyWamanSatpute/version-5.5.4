"use client"
import { useLocation } from "react-router-dom"

import { themeConfig } from "../../../theme/AppTheme"
import type React from "react"
import { useState, useEffect, useMemo, useCallback } from "react"
import {
  TextField,
  Box,
  Typography,
  Tabs,
  Tab,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  ListItemButton,
  Avatar,
  Checkbox,
  Chip,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Alert,
  Paper,
  Badge,
  useTheme,
  useMediaQuery,
} from "@mui/material"
import { alpha } from "@mui/material/styles"
import {
  Person as PersonIcon,
  Group as GroupIcon,
  Business as BusinessIcon,
  LocationOn as LocationIcon,
  Work as DepartmentIcon,
  Badge as RoleIcon,
  Search as SearchIcon,
} from "@mui/icons-material"
import { useMessenger, UserBasicDetails, Contact } from "../../../backend/context/MessengerContext"
import { useCompany } from "../../../backend/context/CompanyContext"
import { useSettings } from "../../../backend/context/SettingsContext"
import { fetchEmployees, fetchDepartments, fetchRoles } from "../../../backend/functions/HRs"
import type { Site } from "../../../backend/interfaces/Company"
import type { Employee, Department, Role } from "../../../backend/interfaces/HRs"
import CRUDModal, { isCrudModalHardDismiss, removeWorkspaceFormDraft } from "../reusable/CRUDModal"

type ChatTabId = "direct" | "group" | "company" | "site" | "subsite" | "department" | "role"
type AccessLevel = "company" | "site" | "subsite"

interface NewChatDialogProps {
  open: boolean
  onClose: () => void
  onChatCreated: (chatId: string) => void
}

interface SubsiteOption {
  subsiteID: string
  siteID: string
  siteName: string
  name: string
}

const HR_DATA_SEGMENT = "data/hr"

const buildHrBasePath = (companyId: string, siteId?: string, subsiteId?: string): string => {
  const parts = ["companies", companyId]
  if (siteId) parts.push("sites", siteId)
  if (subsiteId) parts.push("subsites", subsiteId)
  parts.push(HR_DATA_SEGMENT)
  return parts.join("/")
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

const resolveAccessLevel = (
  membership: Record<string, unknown> | null | undefined,
  isOwnerUser: boolean,
): AccessLevel => {
  if (isOwnerUser) return "company"
  const level = String(membership?.accessLevel || membership?.access_level || "").trim().toLowerCase()
  if (level === "company" || level === "site" || level === "subsite") return level
  const assignedSubsites = readAssignedSubsites(membership)
  const assignedSites = readAssignedSites(membership)
  if (assignedSubsites.length > 0) return "subsite"
  if (assignedSites.length > 0) return "site"
  return "company"
}

const getEntityId = (item: Record<string, unknown>, keys: string[]): string => {
  for (const key of keys) {
    const value = String(item[key] ?? "").trim()
    if (value) return value
  }
  return ""
}

const getEmployeeSiteId = (employee: Employee): string =>
  String(employee.siteId || (employee as { site_id?: string }).site_id || "").trim()

const getEmployeeSubsiteId = (employee: Employee): string =>
  String(
    (employee as { subsiteId?: string; subsite_id?: string }).subsiteId ||
      (employee as { subsite_id?: string }).subsite_id ||
      "",
  ).trim()

const getEmployeeDepartmentId = (employee: Employee): string =>
  String(employee.departmentId || (employee as { departmentID?: string }).departmentID || "").trim()

const getEmployeeRoleId = (employee: Employee): string =>
  String(employee.roleId || (employee as { roleID?: string }).roleID || "").trim()

const getEmployeeUserId = (employee: Employee): string =>
  String(
    employee.userId ||
      (employee as { userID?: string }).userID ||
      (employee as { user_id?: string }).user_id ||
      "",
  ).trim()

const employeeMatchesAssignment = (
  employee: Employee,
  assignedSites: string[],
  assignedSubsites: string[],
): boolean => {
  if (assignedSites.length === 0 && assignedSubsites.length === 0) return true
  const siteId = getEmployeeSiteId(employee)
  const subsiteId = getEmployeeSubsiteId(employee)
  if (subsiteId && assignedSubsites.includes(subsiteId)) return true
  if (siteId && assignedSites.includes(siteId)) return true
  return false
}

const mapCompanyUserToMessengerUser = (
  user: Record<string, unknown>,
  companyId: string,
): UserBasicDetails & { assignedSites?: string[]; assignedSubsites?: string[] } => ({
  uid: String(user.uid || user.userId || user.user_id || "").trim(),
  firstName: String(user.firstName || user.first_name || "").trim(),
  lastName: String(user.lastName || user.last_name || "").trim(),
  email: String(user.email || "").trim(),
  avatar: user.avatar ? String(user.avatar) : undefined,
  companyIds: companyId ? [companyId] : [],
  isActive: user.isActive !== false && user.is_active !== false,
  assignedSites: readAssignedSites(user),
  assignedSubsites: readAssignedSubsites(user),
})

const mergeRecordsFromPaths = async <T extends Record<string, unknown>>(
  paths: string[],
  fetchFn: (path: string) => Promise<T[]>,
  idKeys: string[],
): Promise<T[]> => {
  const merged: T[] = []
  const seen = new Set<string>()

  for (const path of paths) {
    try {
      const rows = await fetchFn(path)
      for (const row of rows || []) {
        const id = getEntityId(row, idKeys)
        const dedupeKey = id || `${path}:${JSON.stringify(row).slice(0, 40)}`
        if (seen.has(dedupeKey)) continue
        seen.add(dedupeKey)
        merged.push(row)
      }
    } catch {
      // try next path
    }
  }

  return merged
}

const buildMessengerHrPaths = (
  companyId: string,
  sites: Site[],
  allowedSiteIds: Set<string>,
  allowedSubsiteIds: Set<string>,
  includeCompanyPath: boolean,
): string[] => {
  const paths: string[] = []
  const add = (path: string) => {
    if (path && !paths.includes(path)) paths.push(path)
  }

  if (includeCompanyPath) {
    add(buildHrBasePath(companyId))
  }

  for (const site of sites) {
    if (allowedSiteIds.size > 0 && !allowedSiteIds.has(site.siteID)) continue
    add(buildHrBasePath(companyId, site.siteID))

    const subsites =
      site.subsites && typeof site.subsites === "object" ? Object.values(site.subsites) : []
    for (const subsite of subsites) {
      const subsiteId = String((subsite as { subsiteID?: string }).subsiteID || "").trim()
      if (!subsiteId) continue
      if (allowedSubsiteIds.size > 0 && !allowedSubsiteIds.has(subsiteId)) continue
      add(buildHrBasePath(companyId, site.siteID, subsiteId))
    }
  }

  return paths
}

const MemberPreview: React.FC<{
  userIds: string[]
  companyUsers: UserBasicDetails[]
  emptyMessage: string
}> = ({ userIds, companyUsers, emptyMessage }) => {
  const secondaryText = alpha(themeConfig.brandColors.navy, 0.7)

  const members = useMemo(
    () =>
      userIds
        .map((uid) => companyUsers.find((user) => user.uid === uid))
        .filter((user): user is UserBasicDetails => Boolean(user)),
    [userIds, companyUsers],
  )

  if (userIds.length === 0) {
    return (
      <Alert severity="warning" sx={{ mt: 2 }}>
        {emptyMessage}
      </Alert>
    )
  }

  return (
    <Box sx={{ mt: 2 }}>
      <Typography variant="subtitle2" gutterBottom>
        Members ({members.length})
      </Typography>
      <List dense sx={{ maxHeight: 220, overflow: "auto", bgcolor: alpha(themeConfig.brandColors.navy, 0.03), borderRadius: 1 }}>
        {members.map((user) => (
          <ListItem key={user.uid}>
            <ListItemAvatar>
              <Avatar src={user.avatar}>
                {(user.firstName?.[0] || "") + (user.lastName?.[0] || "")}
              </Avatar>
            </ListItemAvatar>
            <ListItemText
              primary={`${user.firstName} ${user.lastName}`.trim() || user.email}
              secondary={user.email}
              secondaryTypographyProps={{ component: "span", sx: { color: secondaryText, display: "block" } }}
            />
          </ListItem>
        ))}
      </List>
    </Box>
  )
}

const NewChatDialog: React.FC<NewChatDialogProps> = ({ open, onClose, onChatCreated }) => {
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"))
  const location = useLocation()
  const { state: messengerState, createChat } = useMessenger()
  const { state: companyState, getCompanyUsers, isOwner, getUserAccessibleSites } = useCompany()
  const { state: settingsState } = useSettings()
  const secondaryText = alpha(themeConfig.brandColors.navy, 0.7)

  const [activeTab, setActiveTab] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [contacts, setContacts] = useState<Contact[]>([])
  const [companyUsers, setCompanyUsers] = useState<UserBasicDetails[]>([])
  const [allEmployees, setAllEmployees] = useState<Employee[]>([])
  const [allDepartments, setAllDepartments] = useState<Department[]>([])
  const [allRoles, setAllRoles] = useState<Role[]>([])
  const [accessibleSites, setAccessibleSites] = useState<Site[]>([])

  const [chatName, setChatName] = useState("")
  const [selectedUsers, setSelectedUsers] = useState<string[]>([])
  const [selectedSiteId, setSelectedSiteId] = useState("")
  const [selectedSubsiteId, setSelectedSubsiteId] = useState("")
  const [scopeSiteId, setScopeSiteId] = useState("")
  const [selectedDepartment, setSelectedDepartment] = useState("")
  const [selectedRole, setSelectedRole] = useState("")
  const [searchTerm, setSearchTerm] = useState("")

  const currentMembership = useMemo(() => {
    const companyId = companyState.companyID
    return (
      (settingsState.user?.companies as Array<Record<string, unknown>> | undefined)?.find(
        (company) => String(company.companyID || company.companyId || "") === companyId,
      ) || null
    )
  }, [companyState.companyID, settingsState.user?.companies])

  const accessLevel = useMemo(
    () => resolveAccessLevel(currentMembership, isOwner()),
    [currentMembership, isOwner],
  )

  const assignedSites = useMemo(() => readAssignedSites(currentMembership), [currentMembership])
  const assignedSubsites = useMemo(() => readAssignedSubsites(currentMembership), [currentMembership])

  const allowedSiteIds = useMemo(() => {
    if (accessLevel === "company" || isOwner()) {
      return new Set(accessibleSites.map((site) => site.siteID))
    }
    return new Set(assignedSites)
  }, [accessLevel, isOwner, accessibleSites, assignedSites])

  const allowedSubsiteIds = useMemo(() => {
    if (accessLevel === "company" || isOwner()) {
      const ids = new Set<string>()
      accessibleSites.forEach((site) => {
        const subsites = site.subsites && typeof site.subsites === "object" ? Object.values(site.subsites) : []
        subsites.forEach((sub) => {
          const id = String((sub as { subsiteID?: string }).subsiteID || "").trim()
          if (id) ids.add(id)
        })
      })
      return ids
    }
    if (accessLevel === "site") {
      const ids = new Set<string>()
      accessibleSites.forEach((site) => {
        if (!allowedSiteIds.has(site.siteID)) return
        const subsites = site.subsites && typeof site.subsites === "object" ? Object.values(site.subsites) : []
        subsites.forEach((sub) => {
          const id = String((sub as { subsiteID?: string }).subsiteID || "").trim()
          if (id) ids.add(id)
        })
      })
      return ids
    }
    return new Set(assignedSubsites)
  }, [accessLevel, isOwner, accessibleSites, allowedSiteIds, assignedSubsites])

  const siteOptions = useMemo(
    () => accessibleSites.filter((site) => allowedSiteIds.has(site.siteID)),
    [accessibleSites, allowedSiteIds],
  )

  const subsiteOptions = useMemo((): SubsiteOption[] => {
    const options: SubsiteOption[] = []
    for (const site of siteOptions) {
      const subsites = site.subsites && typeof site.subsites === "object" ? Object.values(site.subsites) : []
      for (const subsite of subsites) {
        const subsiteID = String((subsite as { subsiteID?: string }).subsiteID || "").trim()
        if (!subsiteID || !allowedSubsiteIds.has(subsiteID)) continue
        options.push({
          subsiteID,
          siteID: site.siteID,
          siteName: site.name,
          name: String((subsite as { name?: string }).name || subsiteID),
        })
      }
    }
    return options
  }, [siteOptions, allowedSubsiteIds])

  const canCreateCompanyChat = accessLevel === "company"
  const canCreateSiteChat = accessLevel === "company" || accessLevel === "site"
  const canCreateSubsiteChat =
    accessLevel === "company" || accessLevel === "site" || accessLevel === "subsite"

  const visibleTabs = useMemo(() => {
    const tabs: Array<{ id: ChatTabId; label: string; icon: React.ReactNode }> = [
      { id: "direct", label: "Direct Chat", icon: <PersonIcon /> },
      { id: "group", label: "Group Chat", icon: <GroupIcon /> },
    ]
    if (canCreateCompanyChat) {
      tabs.push({ id: "company", label: "Company Chat", icon: <BusinessIcon /> })
    }
    if (canCreateSiteChat) {
      tabs.push({ id: "site", label: "Site Chat", icon: <LocationIcon /> })
    }
    if (canCreateSubsiteChat) {
      tabs.push({ id: "subsite", label: "Subsite Chat", icon: <LocationIcon /> })
    }
    tabs.push(
      { id: "department", label: "Department Chat", icon: <DepartmentIcon /> },
      { id: "role", label: "Role Chat", icon: <RoleIcon /> },
    )
    return tabs
  }, [canCreateCompanyChat, canCreateSiteChat, canCreateSubsiteChat])

  const activeTabId: ChatTabId = visibleTabs[activeTab]?.id ?? "direct"

  const employeesForScopeSite = useMemo(() => {
    if (!scopeSiteId) return allEmployees
    return allEmployees.filter((employee) => {
      const siteId = getEmployeeSiteId(employee)
      const subsiteId = getEmployeeSubsiteId(employee)
      if (siteId === scopeSiteId) return true
      if (!subsiteId) return false
      const site = accessibleSites.find((s) => s.siteID === scopeSiteId)
      const subsiteIds =
        site?.subsites && typeof site.subsites === "object"
          ? Object.values(site.subsites).map((sub) => String((sub as { subsiteID?: string }).subsiteID || ""))
          : []
      return subsiteIds.includes(subsiteId)
    })
  }, [allEmployees, scopeSiteId, accessibleSites])

  const departmentOptions = useMemo(() => {
    if (!scopeSiteId) return []
    const activeDeptIds = new Set(
      employeesForScopeSite.map((employee) => getEmployeeDepartmentId(employee)).filter(Boolean),
    )
    const withMembers = allDepartments.filter((dept) => {
      const id = String(dept.id || (dept as { departmentID?: string }).departmentID || "").trim()
      return id && activeDeptIds.has(id)
    })
    if (withMembers.length > 0) return withMembers
    return allDepartments.filter((dept) => String(dept.id || "").trim())
  }, [allDepartments, employeesForScopeSite, scopeSiteId])

  const roleOptions = useMemo(() => {
    if (!scopeSiteId) return []
    const activeRoleIds = new Set(employeesForScopeSite.map((employee) => getEmployeeRoleId(employee)).filter(Boolean))
    const withMembers = allRoles.filter((role) => {
      const id = String(role.id || (role as { roleID?: string }).roleID || "").trim()
      return id && activeRoleIds.has(id)
    })
    if (withMembers.length > 0) return withMembers
    return allRoles.filter((role) => String(role.id || "").trim())
  }, [allRoles, employeesForScopeSite, scopeSiteId])

  const loadData = useCallback(async () => {
    if (!companyState.companyID) return

    setLoading(true)
    try {
      const [sites, usersData] = await Promise.all([
        getUserAccessibleSites(),
        getCompanyUsers(companyState.companyID).then((users) =>
          (users || []).map((user) =>
            mapCompanyUserToMessengerUser(user as Record<string, unknown>, companyState.companyID || ""),
          ),
        ),
      ])

      setAccessibleSites(sites || [])
      setContacts(messengerState.contacts || [])
      setCompanyUsers(usersData)

      const siteIds = new Set((sites || []).map((site) => site.siteID))
      const allowedSites =
        accessLevel === "company" || isOwner()
          ? siteIds
          : new Set(assignedSites.filter((id) => siteIds.has(id)))

      const allowedSubsites = new Set<string>()
      if (accessLevel === "company" || isOwner()) {
        ;(sites || []).forEach((site) => {
          const subs = site.subsites && typeof site.subsites === "object" ? Object.values(site.subsites) : []
          subs.forEach((sub) => {
            const id = String((sub as { subsiteID?: string }).subsiteID || "").trim()
            if (id) allowedSubsites.add(id)
          })
        })
      } else if (accessLevel === "site") {
        ;(sites || []).forEach((site) => {
          if (!allowedSites.has(site.siteID)) return
          const subs = site.subsites && typeof site.subsites === "object" ? Object.values(site.subsites) : []
          subs.forEach((sub) => {
            const id = String((sub as { subsiteID?: string }).subsiteID || "").trim()
            if (id) allowedSubsites.add(id)
          })
        })
      } else {
        assignedSubsites.forEach((id) => allowedSubsites.add(id))
      }

      const hrPaths = buildMessengerHrPaths(
        companyState.companyID,
        sites || [],
        allowedSites,
        allowedSubsites,
        accessLevel === "company" || isOwner(),
      )

      const [employees, departments, roles] = await Promise.all([
        mergeRecordsFromPaths(hrPaths, fetchEmployees, ["id", "employeeID"]),
        mergeRecordsFromPaths(hrPaths, fetchDepartments, ["id", "departmentID"]),
        mergeRecordsFromPaths(hrPaths, fetchRoles, ["id", "roleID"]),
      ])

      setAllEmployees(employees as Employee[])
      setAllDepartments(
        (departments as Department[]).map((dept) => ({
          ...dept,
          id: String(dept.id || (dept as { departmentID?: string }).departmentID || ""),
        })),
      )
      setAllRoles(
        (roles as Role[]).map((role) => ({
          ...role,
          id: String(role.id || (role as { roleID?: string }).roleID || ""),
        })),
      )
      setError(null)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load data")
    } finally {
      setLoading(false)
    }
  }, [
    companyState.companyID,
    messengerState.contacts,
    getCompanyUsers,
    getUserAccessibleSites,
    accessLevel,
    isOwner,
    assignedSites,
    assignedSubsites,
  ])

  useEffect(() => {
    if (activeTab >= visibleTabs.length) {
      setActiveTab(0)
    }
  }, [activeTab, visibleTabs.length])

  useEffect(() => {
    if (open) {
      loadData()
    }
  }, [open, loadData])

  useEffect(() => {
    if (!open) return
    const defaultSite =
      (companyState.selectedSiteID && siteOptions.some((s) => s.siteID === companyState.selectedSiteID)
        ? companyState.selectedSiteID
        : siteOptions[0]?.siteID) || ""

    if (defaultSite && !selectedSiteId) setSelectedSiteId(defaultSite)
    if (defaultSite && !scopeSiteId) setScopeSiteId(defaultSite)

    const defaultSubsite =
      (companyState.selectedSubsiteID &&
      subsiteOptions.some((s) => s.subsiteID === companyState.selectedSubsiteID)
        ? companyState.selectedSubsiteID
        : subsiteOptions.find((s) => s.siteID === defaultSite)?.subsiteID) || ""

    if (defaultSubsite && !selectedSubsiteId) setSelectedSubsiteId(defaultSubsite)
  }, [
    open,
    siteOptions,
    subsiteOptions,
    companyState.selectedSiteID,
    companyState.selectedSubsiteID,
    selectedSiteId,
    selectedSubsiteId,
    scopeSiteId,
  ])

  useEffect(() => {
    if (!selectedSubsiteId) return
    const match = subsiteOptions.find((sub) => sub.subsiteID === selectedSubsiteId)
    if (match && match.siteID !== selectedSiteId) {
      setSelectedSiteId(match.siteID)
    }
  }, [selectedSubsiteId, subsiteOptions, selectedSiteId])

  useEffect(() => {
    setSelectedDepartment("")
    setSelectedRole("")
  }, [scopeSiteId])

  const appendUsersFromMembership = useCallback(
    (userIds: Set<string>, matcher: (user: UserBasicDetails) => boolean) => {
      companyUsers.forEach((user) => {
        if (!user.uid || user.isActive === false) return
        if (matcher(user)) userIds.add(user.uid)
      })
    },
    [companyUsers],
  )

  const getCompanyParticipantIds = useCallback(
    () =>
      Array.from(
        new Set(companyUsers.filter((user) => user.isActive !== false && user.uid).map((user) => user.uid)),
      ),
    [companyUsers],
  )

  const getSiteParticipantIds = useCallback(
    (siteId: string) => {
      if (!siteId) return []
      const userIds = new Set<string>()
      const site = accessibleSites.find((s) => s.siteID === siteId)
      const subsiteIds =
        site?.subsites && typeof site.subsites === "object"
          ? Object.values(site.subsites).map((sub) => String((sub as { subsiteID?: string }).subsiteID || ""))
          : []

      allEmployees.forEach((employee) => {
        const uid = getEmployeeUserId(employee)
        if (!uid) return
        const empSite = getEmployeeSiteId(employee)
        const empSub = getEmployeeSubsiteId(employee)
        if (empSite === siteId) userIds.add(uid)
        else if (empSub && subsiteIds.includes(empSub)) userIds.add(uid)
      })

      appendUsersFromMembership(userIds, (user) => {
        const sites = user.assignedSites || []
        return sites.includes(siteId)
      })

      return Array.from(userIds)
    },
    [allEmployees, accessibleSites, appendUsersFromMembership],
  )

  const getSubsiteParticipantIds = useCallback(
    (subsiteId: string) => {
      if (!subsiteId) return []
      const userIds = new Set<string>()

      allEmployees.forEach((employee) => {
        const uid = getEmployeeUserId(employee)
        if (uid && getEmployeeSubsiteId(employee) === subsiteId) userIds.add(uid)
      })

      appendUsersFromMembership(userIds, (user) => (user.assignedSubsites || []).includes(subsiteId))

      return Array.from(userIds)
    },
    [allEmployees, appendUsersFromMembership],
  )

  const getDepartmentParticipantIds = useCallback(
    (departmentId: string, siteId?: string) => {
      if (!departmentId) return []
      const userIds = new Set<string>()

      const employees = siteId
        ? allEmployees.filter((employee) => {
            const empSite = getEmployeeSiteId(employee)
            const empSub = getEmployeeSubsiteId(employee)
            if (empSite === siteId) return true
            if (!empSub) return false
            const site = accessibleSites.find((s) => s.siteID === siteId)
            const subsiteIds =
              site?.subsites && typeof site.subsites === "object"
                ? Object.values(site.subsites).map((sub) => String((sub as { subsiteID?: string }).subsiteID || ""))
                : []
            return subsiteIds.includes(empSub)
          })
        : allEmployees

      employees.forEach((employee) => {
        const uid = getEmployeeUserId(employee)
        if (uid && getEmployeeDepartmentId(employee) === departmentId) userIds.add(uid)
      })

      return Array.from(userIds)
    },
    [allEmployees, accessibleSites],
  )

  const getRoleParticipantIds = useCallback(
    (roleId: string, siteId?: string) => {
      if (!roleId) return []
      const userIds = new Set<string>()

      const employees = siteId
        ? allEmployees.filter((employee) => {
            const empSite = getEmployeeSiteId(employee)
            const empSub = getEmployeeSubsiteId(employee)
            if (empSite === siteId) return true
            if (!empSub) return false
            const site = accessibleSites.find((s) => s.siteID === siteId)
            const subsiteIds =
              site?.subsites && typeof site.subsites === "object"
                ? Object.values(site.subsites).map((sub) => String((sub as { subsiteID?: string }).subsiteID || ""))
                : []
            return subsiteIds.includes(empSub)
          })
        : allEmployees

      employees.forEach((employee) => {
        const uid = getEmployeeUserId(employee)
        if (uid && getEmployeeRoleId(employee) === roleId) userIds.add(uid)
      })

      return Array.from(userIds)
    },
    [allEmployees, accessibleSites],
  )

  const previewParticipantIds = useMemo(() => {
    switch (activeTabId) {
      case "company":
        return getCompanyParticipantIds()
      case "site":
        return getSiteParticipantIds(selectedSiteId)
      case "subsite":
        return getSubsiteParticipantIds(selectedSubsiteId)
      case "department":
        return getDepartmentParticipantIds(selectedDepartment, scopeSiteId || undefined)
      case "role":
        return getRoleParticipantIds(selectedRole, scopeSiteId || undefined)
      default:
        return []
    }
  }, [
    activeTabId,
    selectedSiteId,
    selectedSubsiteId,
    selectedDepartment,
    selectedRole,
    scopeSiteId,
    getCompanyParticipantIds,
    getSiteParticipantIds,
    getSubsiteParticipantIds,
    getDepartmentParticipantIds,
    getRoleParticipantIds,
  ])

  const handleCreateChat = async () => {
    if (!companyState.companyID) {
      setError("Company ID is required")
      return
    }

    setLoading(true)
    try {
      let chatId: string | null = null

      switch (activeTabId) {
        case "direct": {
          if (selectedUsers.length !== 1) {
            setError("Please select exactly one user for direct message")
            return
          }
          const directUser = companyUsers.find((user) => user.uid === selectedUsers[0])
          chatId = await createChat(
            directUser
              ? `${directUser.firstName || ""} ${directUser.lastName || ""}`.trim() || directUser.email
              : `Direct: ${selectedUsers[0]}`,
            selectedUsers,
            "direct",
            {
              companyId: companyState.companyID,
              isPrivate: true,
              isArchived: false,
            },
          )
          break
        }

        case "group": {
          if (!chatName.trim()) {
            setError("Chat name is required")
            return
          }
          if (selectedUsers.length === 0) {
            setError("Please select at least one user")
            return
          }
          chatId = await createChat(chatName, selectedUsers, "group", {
            companyId: companyState.companyID,
            isPrivate: true,
            isArchived: false,
          })
          break
        }

        case "company": {
          if (!canCreateCompanyChat) {
            setError("Company-level access is required to create a company chat")
            return
          }
          const participants = getCompanyParticipantIds()
          if (participants.length === 0) {
            setError("No company members available for this chat")
            return
          }
          chatId = await createChat(`${companyState.companyName || "Company"} Chat`, participants, "company", {
            companyId: companyState.companyID,
            isPrivate: false,
            isArchived: false,
          })
          break
        }

        case "site": {
          if (!canCreateSiteChat) {
            setError("Site-level access is required to create a site chat")
            return
          }
          if (!selectedSiteId) {
            setError("Please select a site")
            return
          }
          const siteName = siteOptions.find((s) => s.siteID === selectedSiteId)?.name || "Site"
          const participants = getSiteParticipantIds(selectedSiteId)
          if (participants.length === 0) {
            setError("No members found for the selected site")
            return
          }
          chatId = await createChat(`${siteName} Chat`, participants, "site", {
            companyId: companyState.companyID,
            siteId: selectedSiteId,
            isPrivate: false,
            isArchived: false,
          })
          break
        }

        case "subsite": {
          if (!canCreateSubsiteChat) {
            setError("Subsite-level access is required to create a subsite chat")
            return
          }
          if (!selectedSubsiteId) {
            setError("Please select a subsite")
            return
          }
          const subsite = subsiteOptions.find((s) => s.subsiteID === selectedSubsiteId)
          const participants = getSubsiteParticipantIds(selectedSubsiteId)
          if (participants.length === 0) {
            setError("No members found for the selected subsite")
            return
          }
          chatId = await createChat(
            `${subsite?.name || "Subsite"} Chat`,
            participants,
            "site",
            {
              companyId: companyState.companyID,
              siteId: subsite?.siteID || selectedSiteId || undefined,
              subsiteId: selectedSubsiteId,
              isPrivate: false,
              isArchived: false,
            },
          )
          break
        }

        case "department": {
          if (!scopeSiteId) {
            setError("Please select a site")
            return
          }
          if (!selectedDepartment) {
            setError("Please select a department")
            return
          }
          const department = departmentOptions.find((d) => d.id === selectedDepartment)
          const participants = getDepartmentParticipantIds(selectedDepartment, scopeSiteId)
          if (participants.length === 0) {
            setError("No members found for the selected department")
            return
          }
          chatId = await createChat(`${department?.name || "Department"} Chat`, participants, "department", {
            companyId: companyState.companyID,
            siteId: scopeSiteId,
            departmentId: selectedDepartment,
            isPrivate: false,
            isArchived: false,
          })
          break
        }

        case "role": {
          if (!scopeSiteId) {
            setError("Please select a site")
            return
          }
          if (!selectedRole) {
            setError("Please select a role")
            return
          }
          const role = roleOptions.find((r) => r.id === selectedRole)
          const participants = getRoleParticipantIds(selectedRole, scopeSiteId)
          if (participants.length === 0) {
            setError("No members found for the selected role")
            return
          }
          chatId = await createChat(`${role?.label || role?.name || "Role"} Chat`, participants, "role", {
            companyId: companyState.companyID,
            siteId: scopeSiteId,
            roleId: selectedRole,
            isPrivate: false,
            isArchived: false,
          })
          break
        }

        default:
          setError("Invalid chat type selected")
          return
      }

      if (chatId) {
        onChatCreated(chatId)
        removeWorkspaceFormDraft(location.pathname, {
          crudEntity: "newChatDialogModal1",
          crudMode: "create",
        })
        handleClose()
      } else {
        setError("Failed to create chat")
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to create chat")
    } finally {
      setLoading(false)
    }
  }

  const handleClose = () => {
    setChatName("")
    setSelectedUsers([])
    setSelectedSiteId("")
    setSelectedSubsiteId("")
    setScopeSiteId("")
    setSelectedDepartment("")
    setSelectedRole("")
    setSearchTerm("")
    setActiveTab(0)
    setError(null)
    onClose()
  }

  const handleUserToggle = (userId: string) => {
    if (activeTabId === "direct") {
      setSelectedUsers([userId])
    } else {
      setSelectedUsers((prev) => (prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]))
    }
  }

  const getDirectChatEligibleUserIds = (): Set<string> => {
    const currentUid = settingsState.auth?.uid || ""
    const eligible = new Set<string>()

    const companyWide = isOwner() || (assignedSites.length === 0 && assignedSubsites.length === 0)

    if (companyWide) {
      companyUsers.forEach((user) => {
        if (user.uid && user.uid !== currentUid && user.isActive !== false) eligible.add(user.uid)
      })
      return eligible
    }

    for (const employee of allEmployees) {
      const uid = getEmployeeUserId(employee)
      if (!uid || uid === currentUid) continue
      if (employeeMatchesAssignment(employee, assignedSites, assignedSubsites)) {
        eligible.add(uid)
      }
    }

    for (const user of companyUsers) {
      if (!user.uid || user.uid === currentUid || user.isActive === false) continue
      const userSites = user.assignedSites || []
      const userSubsites = user.assignedSubsites || []
      const overlapsSites = userSites.some((siteId) => assignedSites.includes(siteId))
      const overlapsSubsites = userSubsites.some((subsiteId) => assignedSubsites.includes(subsiteId))
      if (overlapsSites || overlapsSubsites) {
        eligible.add(user.uid)
      }
    }

    return eligible
  }

  const getFilteredUsers = () => {
    const currentUid = settingsState.auth?.uid || ""
    let users: Array<UserBasicDetails & { type?: string }> = []

    if (activeTabId === "direct") {
      const eligibleIds = getDirectChatEligibleUserIds()
      users = companyUsers
        .filter((user) => user.uid && user.uid !== currentUid && eligibleIds.has(user.uid))
        .map((user) => ({
          ...user,
          type: contacts.some((contact) => contact.contactUserId === user.uid) ? "contact" : "company",
        }))
    } else {
      users = companyUsers
        .filter((user) => user.uid && user.uid !== currentUid)
        .map((user) => ({ ...user, type: "company" }))
    }

    if (searchTerm) {
      users = users.filter(
        (user) =>
          `${user.firstName} ${user.lastName}`.toLowerCase().includes(searchTerm.toLowerCase()) ||
          user.email.toLowerCase().includes(searchTerm.toLowerCase()),
      )
    }

    return users
  }

  const isSaveDisabled =
    loading ||
    (activeTabId === "direct" && selectedUsers.length !== 1) ||
    (activeTabId === "group" && (selectedUsers.length < 2 || !chatName.trim())) ||
    (activeTabId === "site" && !selectedSiteId) ||
    (activeTabId === "subsite" && !selectedSubsiteId) ||
    (activeTabId === "department" && (!scopeSiteId || !selectedDepartment)) ||
    (activeTabId === "role" && (!scopeSiteId || !selectedRole))

  const renderSiteSelect = (
    value: string,
    onChange: (siteId: string) => void,
    label = "Select site",
  ) => (
    <FormControl fullWidth sx={{ mb: 2 }}>
      <InputLabel>{label}</InputLabel>
      <Select value={value} label={label} onChange={(e) => onChange(String(e.target.value))}>
        {siteOptions.length === 0 ? (
          <MenuItem disabled value="">
            No sites available
          </MenuItem>
        ) : (
          siteOptions.map((site) => (
            <MenuItem key={site.siteID} value={site.siteID}>
              {site.name}
            </MenuItem>
          ))
        )}
      </Select>
    </FormControl>
  )

  return (
    <CRUDModal
      open={open}
      onClose={(reason) => {
        if (isCrudModalHardDismiss(reason)) {
          handleClose()
        } else {
          onClose()
        }
      }}
      workspaceFormShortcut={{
        crudEntity: "newChatDialogModal1",
        crudMode: "create",
      }}
      title="Create New Chat"
      icon={<GroupIcon />}
      mode="create"
      onSave={handleCreateChat}
      saveButtonText={loading ? "Creating..." : "Create Chat"}
      maxWidth={isMobile ? "sm" : "md"}
      fullWidth
      loading={loading}
      disabled={isSaveDisabled}
    >
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <Paper
        elevation={0}
        sx={{
          mb: isMobile ? 1.5 : 3,
          border: 1,
          borderColor: alpha(themeConfig.brandColors.navy, 0.1),
          borderRadius: 2,
          overflow: "hidden",
        }}
      >
        <Tabs
          value={activeTab}
          onChange={(_, newValue) => {
            setActiveTab(newValue)
            setSelectedUsers([])
            setSelectedDepartment("")
            setSelectedRole("")
            setError(null)
          }}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          sx={{
            minHeight: isMobile ? 44 : 48,
            "& .MuiTab-root": {
              minHeight: isMobile ? 44 : 48,
            },
          }}
        >
          {visibleTabs.map((tab) => (
            <Tab
              key={tab.id}
              icon={tab.icon}
              label={tab.label}
              iconPosition={isMobile ? "top" : "start"}
              sx={{
                minWidth: isMobile ? 68 : 120,
                maxWidth: isMobile ? 88 : undefined,
                px: isMobile ? 0.75 : 2,
                fontSize: isMobile ? "0.65rem" : "0.875rem",
                textTransform: "none",
              }}
            />
          ))}
        </Tabs>
      </Paper>

      <Box
        sx={{
          minHeight: isMobile ? 0 : 400,
          maxHeight: isMobile ? "calc(100dvh - 240px)" : undefined,
          overflow: isMobile ? "auto" : "visible",
          WebkitOverflowScrolling: "touch",
        }}
      >
        {(activeTabId === "direct" || activeTabId === "group") && (
          <Box>
            {activeTabId === "group" && (
              <TextField
                fullWidth
                label="Group Name"
                value={chatName}
                onChange={(e) => setChatName(e.target.value)}
                sx={{ mb: 2 }}
                required
              />
            )}

            <TextField
              fullWidth
              label="Search users..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              InputProps={{
                startAdornment: <SearchIcon sx={{ mr: 1, color: secondaryText }} />,
              }}
              sx={{ mb: 2 }}
            />

            {selectedUsers.length > 0 && (
              <Box sx={{ mb: 2 }}>
                <Typography variant="subtitle2" gutterBottom>
                  Selected ({selectedUsers.length}):
                </Typography>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                  {selectedUsers.map((userId) => {
                    const user = getFilteredUsers().find((u) => u.uid === userId)
                    return user ? (
                      <Chip
                        key={userId}
                        label={`${user.firstName} ${user.lastName}`}
                        onDelete={() => handleUserToggle(userId)}
                        avatar={<Avatar src={user.avatar}>{user.firstName[0]}</Avatar>}
                        size="small"
                      />
                    ) : null
                  })}
                </Box>
              </Box>
            )}

            <List
              sx={{
                maxHeight: isMobile ? "calc(100dvh - 340px)" : 300,
                overflow: "auto",
                WebkitOverflowScrolling: "touch",
                border: 1,
                borderColor: alpha(themeConfig.brandColors.navy, 0.08),
                borderRadius: 2,
              }}
            >
              {getFilteredUsers().map((user) => (
                <ListItem key={user.uid} disablePadding>
                  <ListItemButton onClick={() => handleUserToggle(user.uid)}>
                    <Checkbox checked={selectedUsers.includes(user.uid)} tabIndex={-1} disableRipple />
                    <ListItemAvatar>
                      <Badge badgeContent={user.type === "contact" ? "★" : ""} color="primary">
                        <Avatar src={user.avatar}>
                          {user.firstName[0]}
                          {user.lastName[0]}
                        </Avatar>
                      </Badge>
                    </ListItemAvatar>
                    <ListItemText
                      primary={`${user.firstName} ${user.lastName}`}
                      secondary={
                        <Box component="span" sx={{ display: "block" }}>
                          <Box component="span" sx={{ display: "block", color: secondaryText, fontSize: "0.875rem" }}>
                            {user.email}
                          </Box>
                          {user.type === "contact" && (
                            <Chip label="Contact" size="small" color="primary" sx={{ mt: 0.5 }} />
                          )}
                        </Box>
                      }
                      secondaryTypographyProps={{ component: "div" }}
                    />
                  </ListItemButton>
                </ListItem>
              ))}
            </List>
          </Box>
        )}

        {activeTabId === "company" && (
          <Box>
            <Typography variant="body1" sx={{ color: secondaryText, mb: 2 }}>
              Creates a company-wide chat for all active company members.
            </Typography>
            <MemberPreview
              userIds={previewParticipantIds}
              companyUsers={companyUsers}
              emptyMessage="No company members found."
            />
          </Box>
        )}

        {activeTabId === "site" && (
          <Box>
            {renderSiteSelect(selectedSiteId, setSelectedSiteId)}
            <MemberPreview
              userIds={previewParticipantIds}
              companyUsers={companyUsers}
              emptyMessage="No employees or users found for this site."
            />
          </Box>
        )}

        {activeTabId === "subsite" && (
          <Box>
            {siteOptions.length > 1 &&
              renderSiteSelect(selectedSiteId, (siteId) => {
                setSelectedSiteId(siteId)
                const firstSub = subsiteOptions.find((sub) => sub.siteID === siteId)
                setSelectedSubsiteId(firstSub?.subsiteID || "")
              })}
            <FormControl fullWidth sx={{ mb: 2 }}>
              <InputLabel>Select subsite</InputLabel>
              <Select
                value={selectedSubsiteId}
                label="Select subsite"
                onChange={(e) => setSelectedSubsiteId(String(e.target.value))}
              >
                {subsiteOptions
                  .filter((sub) => !selectedSiteId || sub.siteID === selectedSiteId)
                  .map((sub) => (
                    <MenuItem key={sub.subsiteID} value={sub.subsiteID}>
                      {siteOptions.length > 1 ? `${sub.siteName} — ${sub.name}` : sub.name}
                    </MenuItem>
                  ))}
              </Select>
            </FormControl>
            <MemberPreview
              userIds={previewParticipantIds}
              companyUsers={companyUsers}
              emptyMessage="No employees or users found for this subsite."
            />
          </Box>
        )}

        {activeTabId === "department" && (
          <Box>
            {siteOptions.length > 1 && renderSiteSelect(scopeSiteId, setScopeSiteId, "Site")}
            <FormControl fullWidth sx={{ mb: 2 }}>
              <InputLabel>Select department</InputLabel>
              <Select
                value={selectedDepartment}
                label="Select department"
                onChange={(e) => setSelectedDepartment(String(e.target.value))}
              >
                {departmentOptions.length === 0 ? (
                  <MenuItem disabled value="">
                    No departments for this site
                  </MenuItem>
                ) : (
                  departmentOptions.map((dept) => (
                    <MenuItem key={dept.id} value={dept.id}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <DepartmentIcon fontSize="small" />
                        <Box>
                          <Typography variant="body1">{dept.name}</Typography>
                          {dept.description && (
                            <Typography variant="caption" sx={{ color: secondaryText }}>
                              {dept.description}
                            </Typography>
                          )}
                        </Box>
                      </Box>
                    </MenuItem>
                  ))
                )}
              </Select>
            </FormControl>
            <MemberPreview
              userIds={previewParticipantIds}
              companyUsers={companyUsers}
              emptyMessage="No members in the selected department."
            />
          </Box>
        )}

        {activeTabId === "role" && (
          <Box>
            {siteOptions.length > 1 && renderSiteSelect(scopeSiteId, setScopeSiteId, "Site")}
            <FormControl fullWidth sx={{ mb: 2 }}>
              <InputLabel>Select role</InputLabel>
              <Select
                value={selectedRole}
                label="Select role"
                onChange={(e) => setSelectedRole(String(e.target.value))}
              >
                {roleOptions.length === 0 ? (
                  <MenuItem disabled value="">
                    No roles for this site
                  </MenuItem>
                ) : (
                  roleOptions.map((role) => (
                    <MenuItem key={role.id} value={role.id}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <RoleIcon fontSize="small" />
                        <Box>
                          <Typography variant="body1">{role.label || role.name}</Typography>
                          {role.department && (
                            <Typography variant="caption" sx={{ color: secondaryText }}>
                              {role.department}
                            </Typography>
                          )}
                        </Box>
                      </Box>
                    </MenuItem>
                  ))
                )}
              </Select>
            </FormControl>
            <MemberPreview
              userIds={previewParticipantIds}
              companyUsers={companyUsers}
              emptyMessage="No members in the selected role."
            />
          </Box>
        )}
      </Box>
    </CRUDModal>
  )
}

export default NewChatDialog
