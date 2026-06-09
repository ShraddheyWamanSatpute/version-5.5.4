import type * as firebaseProvider from "../../providerContracts/Settings"
import type {
  BusinessSettings,
  PersonalSettings,
  PreferencesSettings,
  Settings as CombinedSettings,
  User,
} from "../../interfaces/Settings"
import { authedDataFetch, authedEdgeFetch, createPollingSubscription } from "./http"
import { auth } from "../../services/Firebase"
import {
  ADMIN_DEMO_COMPANY_ID,
  ADMIN_DEMO_COMPANY_NAME,
} from "./adminDemoCompanyMeta"
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from "firebase/auth"

// IMPORTANT:
// Do not re-export the legacy RTDB module from Supabase providers.
// It can introduce circular imports via the generated data layer.

const DEFAULT_PERSONAL_SETTINGS: PersonalSettings = {
  firstName: "",
  middleName: "",
  lastName: "",
  email: "",
  phone: "",
  jobTitle: "",
  avatar: "",
  address: { street: "", city: "", state: "", zipCode: "", country: "" },
  bankDetails: { accountHolderName: "", bankName: "", accountNumber: "", sortCode: "", iban: "" },
  niNumber: "",
  taxCode: "",
  emergencyContact: { name: "", relationship: "", phone: "", email: "" },
  emergencyContacts: [],
}

const DEFAULT_PREFERENCES_SETTINGS: PreferencesSettings = {
  theme: "light",
  notifications: {
    email: true,
    push: true,
    sms: false,
  },
  emailPreferences: {
    lowStock: true,
    orderUpdates: true,
    systemNotifications: true,
    marketing: false,
  },
  language: "en",
}

const DEFAULT_BUSINESS_SETTINGS: BusinessSettings = {
  businessName: "",
  businessAddress: "",
  businessPhone: "",
  businessEmail: "",
  taxNumber: "",
  businessLogo: "",
  industry: "",
}

const SUPPORTED_THEMES = new Set(["light", "dark"])
const SUPPORTED_LANGUAGES = new Set(["en", "fr", "es", "de"])

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue
    search.set(key, String(value))
  }
  const suffix = search.toString()
  return suffix ? `?${suffix}` : ""
}

const mergeObject = (base: any, patch: any) => ({ ...(base || {}), ...(patch || {}) })

const resolveCompanyNameFromRow = (row: any): string => {
  const payload =
    row?.payload && typeof row.payload === "object"
      ? row.payload
      : row?.data && typeof row.data === "object"
        ? row.data
        : {}
  return String(
    row?.company_name ||
      row?.companyName ||
      payload?.companyName ||
      payload?.company_name ||
      payload?.businessName ||
      payload?.name ||
      row?.businessName ||
      row?.name ||
      "",
  ).trim()
}

const isUsableCompanyName = (companyName: string, companyID?: string): boolean => {
  const name = String(companyName || "").trim()
  const id = String(companyID || "").trim()
  if (!name) return false
  if (id && name === id) return false
  return !/^-[A-Za-z0-9_]{10,}$/.test(name)
}

const normalizePersonalSettings = (value: any): PersonalSettings => {
  const emergencyContacts =
    (Array.isArray(value?.emergencyContacts) && value.emergencyContacts) ||
    (value?.emergencyContact ? [value.emergencyContact] : []) ||
    []

  return {
    ...DEFAULT_PERSONAL_SETTINGS,
    ...(value || {}),
    address: mergeObject(DEFAULT_PERSONAL_SETTINGS.address, value?.address),
    bankDetails: mergeObject(DEFAULT_PERSONAL_SETTINGS.bankDetails, value?.bankDetails),
    emergencyContact: mergeObject(DEFAULT_PERSONAL_SETTINGS.emergencyContact, value?.emergencyContact),
    emergencyContacts,
  }
}

const normalizePreferencesSettings = (value: any): PreferencesSettings => {
  const theme = String(value?.theme || "").trim()
  const language = String(value?.language || "").trim().toLowerCase()

  return {
    ...DEFAULT_PREFERENCES_SETTINGS,
    ...(value || {}),
    theme: SUPPORTED_THEMES.has(theme) ? (theme as PreferencesSettings["theme"]) : DEFAULT_PREFERENCES_SETTINGS.theme,
    language: SUPPORTED_LANGUAGES.has(language) ? language : DEFAULT_PREFERENCES_SETTINGS.language,
    notifications: mergeObject(DEFAULT_PREFERENCES_SETTINGS.notifications, value?.notifications),
    emailPreferences: mergeObject(DEFAULT_PREFERENCES_SETTINGS.emailPreferences, value?.emailPreferences),
    dashboardSettings: value?.dashboardSettings ?? undefined,
  }
}

const normalizeBusinessSettings = (value: any): BusinessSettings => ({
  ...DEFAULT_BUSINESS_SETTINGS,
  ...(value || {}),
  businessLogo: value?.businessLogo || value?.logo || "",
})

const getPrimaryCompanyIdFromUser = (value: any): string => {
  const direct = String(value?.currentCompanyID || value?.companyID || value?.companyId || value?.company_id || "").trim()
  if (direct) return direct

  const companies = value?.companies
  if (Array.isArray(companies)) {
    const first = companies.find((entry) => entry && typeof entry === "object")
    const id = String(first?.companyID || first?.companyId || first?.company_id || "").trim()
    if (id) return id
  }

  if (companies && typeof companies === "object") {
    const entries = Object.entries(companies)
    for (const [key, entry] of entries) {
      const id = String((entry as any)?.companyID || (entry as any)?.companyId || key || "").trim()
      if (id) return id
    }
  }

  return "unknown"
}

const buildLegacyPersonalSettings = (value: any): PersonalSettings => {
  const nested = value?.settings?.personal && typeof value.settings.personal === "object" ? value.settings.personal : {}
  return normalizePersonalSettings({
    firstName: value?.firstName || "",
    middleName: value?.middleName || "",
    lastName: value?.lastName || "",
    email: value?.email || "",
    phone: value?.phone || "",
    jobTitle: value?.jobTitle || "",
    avatar: value?.avatar || value?.photoURL || "",
    address: value?.address || value?.personal?.address,
    bankDetails: value?.bankDetails || value?.personal?.bankDetails,
    niNumber: value?.niNumber || value?.personal?.niNumber,
    taxCode: value?.taxCode || value?.personal?.taxCode,
    emergencyContact: value?.emergencyContact || value?.personal?.emergencyContact,
    emergencyContacts: value?.emergencyContacts || value?.personal?.emergencyContacts,
    ...nested,
  })
}

const buildLegacyPreferencesSettings = (value: any): PreferencesSettings => {
  const settings = value?.settings && typeof value.settings === "object" ? value.settings : {}
  const nested = settings?.preferences && typeof settings.preferences === "object" ? settings.preferences : {}
  return normalizePreferencesSettings({
    theme: settings?.theme,
    notifications: settings?.notifications,
    emailPreferences: settings?.emailPreferences,
    language: settings?.language,
    dashboardSettings: settings?.dashboardSettings,
    ...nested,
  })
}

const buildLegacyBusinessSettings = (value: any): BusinessSettings => {
  const nested =
    (value?.settings?.business && typeof value.settings.business === "object" && value.settings.business) ||
    (value?.businessInfo && typeof value.businessInfo === "object" && value.businessInfo) ||
    (value?.businessDetails && typeof value.businessDetails === "object" && value.businessDetails) ||
    (value?.business && typeof value.business === "object" && value.business) ||
    {}

  return normalizeBusinessSettings({
    businessName: value?.businessName || value?.companyName || value?.legalName || value?.name || nested?.businessName || "",
    businessAddress:
      value?.businessAddress ||
      value?.companyAddress ||
      nested?.businessAddress ||
      nested?.address ||
      value?.address ||
      "",
    businessPhone: value?.businessPhone || value?.companyPhone || nested?.businessPhone || value?.phone || "",
    businessEmail: value?.businessEmail || value?.companyEmail || nested?.businessEmail || value?.email || "",
    taxNumber: value?.taxNumber || nested?.taxNumber || nested?.taxId || nested?.registrationNumber || "",
    businessLogo: value?.businessLogo || value?.companyLogo || nested?.businessLogo || nested?.logo || "",
    industry: value?.industry || value?.companyIndustry || nested?.industry || nested?.businessType || "",
    ...nested,
  })
}

const normalizeUser = (value: any): User => ({
  ...(value || {}),
  uid: String(value?.uid || ""),
  email: String(value?.email || ""),
  companies: Array.isArray(value?.companies) ? value.companies : value?.companies || [],
  createdAt: Number(value?.createdAt || Date.now()),
  lastLogin: Number(value?.lastLogin || value?.createdAt || Date.now()),
  settings: {
    theme: value?.settings?.theme || value?.settings?.preferences?.theme || "light",
    notifications:
      typeof value?.settings?.notifications === "boolean"
        ? value.settings.notifications
        : Boolean(value?.settings?.preferences?.notifications?.push ?? true),
    language: value?.settings?.language || value?.settings?.preferences?.language || "en",
  },
})

const normalizeMembershipAccessLevel = (row: any): "company" | "site" | "subsite" | undefined => {
  const raw = String(row?.access_level || row?.accessLevel || "").trim().toLowerCase()
  if (raw === "company" || raw === "site" || raw === "subsite") return raw
  if (row?.subsite_id || row?.subsiteId) return "subsite"
  if (row?.site_id || row?.siteId) return "site"
  return undefined
}

const normalizeCombinedSettings = (value: any): CombinedSettings => ({
  personal: normalizePersonalSettings(value?.personal),
  preferences: normalizePreferencesSettings(value?.preferences),
  business: normalizeBusinessSettings(value?.business),
})

const unwrapPayload = <T = any>(row: any): T => {
  if (!row) return {} as T
  if (row.payload && typeof row.payload === "object") return row.payload as T
  return row as T
}

export const createUserProfileInDb: typeof firebaseProvider.createUserProfileInDb = async (userProfile: any) => {
  const uid = String(userProfile?.uid || "").trim()
  if (!uid) throw new Error("User profile uid is required")

  const now = Date.now()
  const payload = userProfile || {}
  const companyId = getPrimaryCompanyIdFromUser(payload)
  const row: any = {
    id: uid,
    user_id: uid,
    company_id: companyId || "unknown",
    site_id: payload?.siteId || null,
    subsite_id: payload?.subsiteId || null,
    payload,
    created_at: now,
    updated_at: now,
  }
  await authedDataFetch(`/settings/profiles/${encodeURIComponent(uid)}`, {
    method: "PUT",
    body: JSON.stringify({ data: row }),
  })
}

export const updateAvatarInDb: typeof firebaseProvider.updateAvatarInDb = async (uid: string, avatarUrl: string) => {
  await updatePersonalSettings(uid, { avatar: avatarUrl } as any)
}

export const updateThemeInDb: typeof firebaseProvider.updateThemeInDb = async (uid: string, theme: string) => {
  await updatePreferencesSettings(uid, { theme } as any)
}

export const updateBusinessLogoInDb: typeof firebaseProvider.updateBusinessLogoInDb = async (
  companyId: string,
  logoUrl: string,
) => {
  // Business settings are company-scoped; store logo in business_settings payload.
  await updateBusinessSettings(companyId, { businessLogo: logoUrl } as any)
}

export const getUserData: typeof firebaseProvider.getUserData = async (uid: string) => {
  const raw = await fetchUserDataRaw(uid)
  return raw ? normalizeUser(raw) : null
}

export const updateUserData: typeof firebaseProvider.updateUserData = async (uid: string, userData: Partial<User>) => {
  const now = Date.now()
  const existing = await fetchUserDataRaw(uid).catch(() => null)
  const merged = { ...(existing || {}), ...(userData as any), uid }
  const companyId = getPrimaryCompanyIdFromUser(merged)
  const row: any = {
    id: uid,
    user_id: uid,
    company_id: companyId || (existing as any)?.company_id || "unknown",
    site_id: (merged as any)?.siteId || null,
    subsite_id: (merged as any)?.subsiteId || null,
    payload: merged,
    updated_at: now,
    created_at: (existing as any)?.created_at || now,
  }
  await authedDataFetch(`/settings/profiles/${encodeURIComponent(uid)}`, {
    method: "PATCH",
    body: JSON.stringify({ updates: row }),
  })
}

export const setCurrentCompany: typeof firebaseProvider.setCurrentCompany = async (uid: string, companyID: string) => {
  await updateUserData(uid, { currentCompanyID: companyID } as any)
}

export const addCompanyToUser: typeof firebaseProvider.addCompanyToUser = async (uid: string, company) => {
  const accountRole = String(company?.accountRole || company?.role || "").trim() || null
  const row: any = {
    company_id: String(company?.companyID || company?.companyId || company?.id || ""),
    user_id: uid,
    role: accountRole,
    department: company?.department || null,
    access_level: company?.accessLevel || null,
    site_id: company?.siteId || null,
    subsite_id: company?.subsiteId || null,
    assigned_sites: Array.isArray(company?.assignedSites) ? company.assignedSites : [],
    assigned_subsites: Array.isArray(company?.assignedSubsites) ? company.assignedSubsites : [],
    joined_at: company?.joinedAt || Date.now(),
    is_default: Boolean(company?.isDefault),
    data:
      company && typeof company === "object"
        ? { ...company, ...(accountRole ? { accountRole } : {}) }
        : accountRole
          ? { accountRole }
          : {},
    updated_at: Date.now(),
    created_at: Date.now(),
  }
  if (!row.company_id) return
  await authedDataFetch(`/company/memberships`, {
    method: "POST",
    body: JSON.stringify({ data: row }),
  })
}

export const removeCompanyFromUser: typeof firebaseProvider.removeCompanyFromUser = async (
  uid: string,
  companyID: string,
) => {
  await authedDataFetch(`/company/memberships${query({ companyId: companyID, userId: uid })}`, { method: "DELETE" })
}

export const fetchUserPersonalSettings: typeof firebaseProvider.fetchUserPersonalSettings = async (uid: string) => {
  const result: any = await authedDataFetch(`/settings/personal${query({ userId: uid })}`, { method: "GET" })
  const data = result?.rows ?? []
  const row = Array.isArray(data) && data.length ? data[0] : null
  if (row) return normalizePersonalSettings(unwrapPayload(row))

  const raw = await fetchUserDataRaw(uid).catch(() => null)
  if (raw) return buildLegacyPersonalSettings(raw)

  return normalizePersonalSettings(null)
}

export const fetchPersonalSettings: typeof firebaseProvider.fetchPersonalSettings = async (uid: string) =>
  fetchUserPersonalSettings(uid)

export const updatePersonalSettings: typeof firebaseProvider.updatePersonalSettings = async (
  uid: string,
  personalSettings,
) => {
  const now = Date.now()
  const existing = await fetchUserPersonalSettings(uid).catch(() => normalizePersonalSettings(null))
  const payload = { ...(existing as any), ...(personalSettings || {}) }
  const row: any = {
    id: `personal:${uid}`,
    company_id: "unknown",
    site_id: null,
    subsite_id: null,
    user_id: uid,
    payload,
    created_at: now,
    updated_at: now,
  }
  await authedDataFetch(`/settings/personal/${encodeURIComponent(row.id)}`, {
    method: "PUT",
    body: JSON.stringify({ data: row }),
  })
}

export const updateAvatar: typeof firebaseProvider.updateAvatar = async (uid: string, avatarUrl: string) =>
  updateAvatarInDb(uid, avatarUrl)

export const fetchUserPreferencesSettings: typeof firebaseProvider.fetchUserPreferencesSettings = async (uid: string) => {
  const result: any = await authedDataFetch(`/settings/preferences${query({ userId: uid })}`, { method: "GET" })
  const data = result?.rows ?? []
  const row = Array.isArray(data) && data.length ? data[0] : null
  if (row) return normalizePreferencesSettings(unwrapPayload(row))

  const raw = await fetchUserDataRaw(uid).catch(() => null)
  if (raw) return buildLegacyPreferencesSettings(raw)

  return normalizePreferencesSettings(null)
}

export const fetchPreferencesSettings: typeof firebaseProvider.fetchPreferencesSettings = async (uid: string) =>
  fetchUserPreferencesSettings(uid)

export const updatePreferencesSettings: typeof firebaseProvider.updatePreferencesSettings = async (
  uid: string,
  preferencesSettings,
) => {
  const now = Date.now()
  const existing = await fetchUserPreferencesSettings(uid).catch(() => normalizePreferencesSettings(null))
  const payload = { ...(existing as any), ...(preferencesSettings || {}) }
  const row: any = {
    id: `preferences:${uid}`,
    company_id: "unknown",
    site_id: null,
    subsite_id: null,
    user_id: uid,
    payload,
    created_at: now,
    updated_at: now,
  }
  await authedDataFetch(`/settings/preferences/${encodeURIComponent(row.id)}`, {
    method: "PUT",
    body: JSON.stringify({ data: row }),
  })
}

export const updateTheme: typeof firebaseProvider.updateTheme = async (uid: string, theme: "light" | "dark") =>
  updateThemeInDb(uid, theme)

export const fetchCompanyBusinessSettings: typeof firebaseProvider.fetchCompanyBusinessSettings = async (
  companyId: string,
) => {
  const result: any = await authedDataFetch(`/settings/business${query({ companyId })}`, { method: "GET" }).catch(() => null)
  const data = result?.rows ?? []
  const row = Array.isArray(data) && data.length ? data[0] : null
  if (row) return normalizeBusinessSettings(unwrapPayload(row))

  const genericResult: any = await authedDataFetch(
    `/settings/generic/${encodeURIComponent(`companies/${companyId}/settings/business`)}`,
    { method: "GET" },
  ).catch(() => null)
  const genericPayload = genericResult?.row?.payload ?? null
  if (genericPayload && typeof genericPayload === "object") {
    return normalizeBusinessSettings(genericPayload)
  }

  const companyResult: any = await authedDataFetch(`/company/companies/${encodeURIComponent(companyId)}`, { method: "GET" }).catch(
    () => null,
  )
  const companyRow = companyResult?.company || companyResult?.row || null
  if (companyRow) {
    const companyPayload = unwrapPayload(companyRow)
    return buildLegacyBusinessSettings(companyPayload)
  }

  return normalizeBusinessSettings(null)
}

export const fetchBusinessSettings: typeof firebaseProvider.fetchBusinessSettings = async (companyId: string) =>
  fetchCompanyBusinessSettings(companyId)

export const updateBusinessSettings: typeof firebaseProvider.updateBusinessSettings = async (
  companyId: string,
  businessSettings,
) => {
  const now = Date.now()
  const id = `business:${companyId}`
  const existing = await fetchCompanyBusinessSettings(companyId).catch(() => normalizeBusinessSettings(null))
  const payload = { ...(existing as any), ...(businessSettings || {}) }
  try {
    await authedDataFetch(`/settings/business/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({
        data: { id, company_id: companyId, site_id: null, subsite_id: null, payload, updated_at: now, created_at: now },
      }),
    })
    return
  } catch {
    await authedDataFetch(`/settings/generic/${encodeURIComponent(`companies/${companyId}/settings/business`)}`, {
      method: "PUT",
      body: JSON.stringify({ data: payload }),
    })
  }
}

export const updateBusinessLogo: typeof firebaseProvider.updateBusinessLogo = async (
  companyId: string,
  logoUrl: string,
) => updateBusinessLogoInDb(companyId, logoUrl)

export const fetchAllSettings: typeof firebaseProvider.fetchAllSettings = async (uid: string, companyId: string) => {
  const [personal, preferences, business] = await Promise.all([
    fetchUserPersonalSettings(uid).catch(() => normalizePersonalSettings(null)),
    fetchUserPreferencesSettings(uid).catch(() => normalizePreferencesSettings(null)),
    fetchCompanyBusinessSettings(companyId).catch(() => normalizeBusinessSettings(null)),
  ])
  return normalizeCombinedSettings({ personal, preferences, business })
}

export const subscribeToSettings: typeof firebaseProvider.subscribeToSettings = (uid, companyId, callback) =>
  createPollingSubscription(
    () => fetchAllSettings(uid, companyId),
    (settings) => callback(settings),
  )

export const fetchUserProfileFromDb: typeof firebaseProvider.fetchUserProfileFromDb = async (uid: string) => {
  const raw = await fetchUserDataRaw(uid)
  return raw || null
}

export const updateUserProfileInDb: typeof firebaseProvider.updateUserProfileInDb = async (uid: string, updates: any) => {
  await updateUserData(uid, updates || {})
}

export const checkUserExists: typeof firebaseProvider.checkUserExists = async (uid: string) => {
  const result: any = await authedDataFetch(`/settings/profiles${query({ userId: uid })}`, { method: "GET" })
  const rows = result?.rows ?? []
  return Array.isArray(rows) && rows.length > 0
}

export const initializeUserSettingsInDb: typeof firebaseProvider.initializeUserSettingsInDb = async (
  uid: string,
  email: string,
) => {
  // With Firebase Auth retained, we treat settings rows as optional and lazily-created.
  // Avoid writing from the browser since many Supabase projects have RLS enabled.
  void uid
  void email
}

export const checkSettingsPermission: typeof firebaseProvider.checkSettingsPermission = async (
  uid: string,
  companyId: string,
) => {
  // During migration, permission checks are handled in app logic / memberships.
  // If the user has any membership for the company, allow.
  const result: any = await authedDataFetch(`/company/memberships${query({ companyId, userId: uid })}`, { method: "GET" })
  const rows = result?.rows ?? []
  if (Array.isArray(rows) && rows.length > 0) return true

  // Platform admins are authorized by the Edge router even when they are not
  // explicit members of every customer company.
  const companyResult: any = await authedDataFetch(`/company/companies/${encodeURIComponent(companyId)}`, {
    method: "GET",
  })
  return Boolean(companyResult?.company || companyResult?.row)
}

// ===== GENERIC PATH CRUD =====

export const fetchIntegrationsFromPath: typeof firebaseProvider.fetchIntegrationsFromPath = async (path: string) => {
  const result: any = await authedDataFetch(`/settings/generic/${encodeURIComponent(path)}`, { method: "GET" })
  const row = result?.row ?? null
  return row?.payload ?? null
}

export const saveIntegrationToPath: typeof firebaseProvider.saveIntegrationToPath = async (path: string, integrationId: string, data: any) => {
  const basePath = String(path || "")
  const key = String(integrationId || "")
  if (!basePath) return
  if (!key) {
    await authedDataFetch(`/settings/generic/${encodeURIComponent(basePath)}`, {
      method: "PUT",
      body: JSON.stringify({ data: data || {} }),
    })
    return
  }

  const existing: any = (await fetchIntegrationsFromPath(basePath)) || {}
  const merged = { ...(existing || {}), [key]: data || {} }
  await authedDataFetch(`/settings/generic/${encodeURIComponent(basePath)}`, { method: "PUT", body: JSON.stringify({ data: merged }) })
}

// ---------------------------------------------------------------------------
// Raw helpers used by SettingsContext (must not depend on authedDataFetch)
// ---------------------------------------------------------------------------

export const fetchUserCompaniesRaw: typeof firebaseProvider.fetchUserCompaniesRaw = async (uid: string) => {
  const result: any = await authedDataFetch(`/company/memberships${query({ userId: uid })}`, { method: "GET" })
  const data = result?.rows ?? []
  const membershipCompanies = await Promise.all((data || []).map(async (row: any) => {
    const embedded = row?.data && typeof row.data === "object" && !Array.isArray(row.data) ? row.data : {}
    const accountRole =
      typeof (embedded as any).accountRole === "string" && String((embedded as any).accountRole).trim()
        ? String((embedded as any).accountRole).trim()
        : typeof (embedded as any).account_role === "string" && String((embedded as any).account_role).trim()
          ? String((embedded as any).account_role).trim()
          : typeof row.role === "string" && String(row.role).trim()
            ? String(row.role).trim()
            : ""
    const companyID = String(row.company_id || row.companyID || row.companyId || "").trim()
    let companyName = resolveCompanyNameFromRow(row)
    if (!isUsableCompanyName(companyName, companyID) && companyID) {
      try {
        const companyResult: any = await authedDataFetch(`/company/companies/${encodeURIComponent(companyID)}`, {
          method: "GET",
        })
        companyName = resolveCompanyNameFromRow(companyResult?.company || companyResult?.row || null)
      } catch {
        companyName = ""
      }
    }
    const assignedSites = Array.isArray(row.assigned_sites) && row.assigned_sites.length
      ? row.assigned_sites
      : row.site_id
        ? [row.site_id]
        : []
    const assignedSubsites = Array.isArray(row.assigned_subsites) && row.assigned_subsites.length
      ? row.assigned_subsites
      : row.subsite_id
        ? [row.subsite_id]
        : []

    return {
      companyID,
      companyName: isUsableCompanyName(companyName, companyID) ? companyName : "",
      role: accountRole,
      accountRole,
      department: row.department || "",
      joinedAt: row.joined_at || undefined,
      isDefault: Boolean(row.is_default),
      accessLevel: normalizeMembershipAccessLevel(row),
      siteId: row.site_id || undefined,
      subsiteId: row.subsite_id || undefined,
      employeeId: (embedded as any).employeeId || (embedded as any).employeeID || undefined,
      employeePath: (embedded as any).employeePath || (embedded as any).hrPath || undefined,
      hrPath: (embedded as any).hrPath || (embedded as any).employeePath || undefined,
      firstName: (embedded as any).firstName || (embedded as any).first_name || undefined,
      lastName: (embedded as any).lastName || (embedded as any).last_name || undefined,
      displayName: (embedded as any).displayName || (embedded as any).display_name || undefined,
      email: (embedded as any).email || undefined,
      // Legacy shape: some parts of CompanyContext expect association.sites (array or map)
      // to determine accessible sites for non-owner users.
      sites: assignedSites,
      assignedSites,
      subsites: assignedSubsites,
      assignedSubsites,
    }
  }))

  // Global 1Stop admins should be able to select every Supabase company from /App,
  // not only companies where they have an explicit membership row. The Edge route
  // `/company/companies` is gated by `assertPlatformAdmin` and returns 403 for
  // everyone else, so we use the actual HTTP status from `authedEdgeFetch` as
  // the platform-admin signal.
  //
  // IMPORTANT: do NOT route this through `authedDataFetch` — that helper
  // silently collapses non-OK GET responses into `{ rows: [] }`, which makes
  // 403 indistinguishable from "no companies" and used to wrongly inject the
  // admin-demo company (the "1Stop Admin Demo Group") into every user's list.
  const allCompaniesResponse = await authedEdgeFetch(`/company/companies`, { method: "GET" })
  const isPlatformAdmin = allCompaniesResponse.ok && allCompaniesResponse.status !== 403
  const allCompanyRows: any[] =
    isPlatformAdmin && Array.isArray(allCompaniesResponse.payload?.rows)
      ? (allCompaniesResponse.payload.rows as any[])
      : []

  // Non-admins return their membership rows as-is. Platform admins always
  // continue so the admin-only demo company is added even if no real companies
  // exist yet in the database.
  if (!isPlatformAdmin) return membershipCompanies

  const byId = new Map<string, any>()
  for (const company of membershipCompanies) {
    const companyID = String(company?.companyID || "").trim()
    if (companyID) byId.set(companyID, company)
  }

  // Platform admins (1Stop staff) get the virtual admin-demo company injected
  // first so the /App company selector can always switch into the seeded demo
  // tenant. The demo lives in code (adminDemoCompany.ts), not in Postgres, so
  // it would otherwise never appear in the dropdown.
  if (isPlatformAdmin && !byId.has(ADMIN_DEMO_COMPANY_ID)) {
    const { getAdminDemoCompanyRecord } = await import("./adminDemoCompany")
    const demoRecord = getAdminDemoCompanyRecord()
    byId.set(ADMIN_DEMO_COMPANY_ID, {
      companyID: ADMIN_DEMO_COMPANY_ID,
      companyName: ADMIN_DEMO_COMPANY_NAME,
      role: "owner",
      accountRole: "owner",
      department: "operations",
      joinedAt: Date.parse(String(demoRecord?.companyCreated || "")) || Date.now(),
      isDefault: false,
      accessLevel: "company",
      sites: [],
      subsites: [],
      platformAdminAccess: true,
    })
  }

  for (const row of allCompanyRows) {
    const payload = row?.payload && typeof row.payload === "object" && !Array.isArray(row.payload) ? row.payload : {}
    const companyID = String(row?.id || row?.company_id || payload?.companyID || payload?.companyId || "").trim()
    if (!companyID || byId.has(companyID)) continue

    const companyName = resolveCompanyNameFromRow(row)
    byId.set(companyID, {
      companyID,
      companyName: isUsableCompanyName(companyName, companyID) ? companyName : "",
      role: "owner",
      accountRole: "owner",
      department: "admin",
      joinedAt: row?.created_at || Date.now(),
      isDefault: false,
      accessLevel: "company",
      sites: [],
      subsites: [],
      platformAdminAccess: true,
    })
  }

  return Array.from(byId.values())
}

export const fetchUserDataRaw: typeof firebaseProvider.fetchUserDataRaw = async (uid: string) => {
  const result: any = await authedDataFetch(`/settings/profiles${query({ userId: uid })}`, { method: "GET" })
  const data = result?.rows ?? []
  const row = Array.isArray(data) && data.length ? data[0] : null
  const payload = unwrapPayload<any>(row)
  // Probe the platform-admin-only `/company/companies` route. The Edge route's
  // `assertPlatformAdmin` returns 403 for normal users, so the actual HTTP
  // status is the only reliable signal. Going through `authedDataFetch` here
  // would swallow the 403 into `{ rows: [] }` and wrongly flag every user as a
  // 1Stop admin (which then also caused the admin-demo company to be injected
  // into their company list).
  const platformProbe = await authedEdgeFetch(`/company/companies`, { method: "GET" })
  const hasPlatformAdminAccess = platformProbe.ok && platformProbe.status !== 403
  // Ensure uid field exists for downstream normalizers
  if (!row && !hasPlatformAdminAccess) return null

  return {
    ...(payload || {}),
    uid,
    ...(hasPlatformAdminAccess
      ? {
          isAdmin: true,
          adminStaff: {
            ...((payload as any)?.adminStaff || {}),
            active: true,
            pages: (payload as any)?.adminStaff?.pages || ["companies", "integrations", "ops"],
          },
        }
      : {}),
  }
}

export const setUserLastLogin: typeof firebaseProvider.setUserLastLogin = async (uid: string) => {
  await updateUserData(uid, { lastLogin: Date.now() } as any)
}

export const fetchAllInvites: typeof firebaseProvider.fetchAllInvites = async () => {
  const result: any = await authedDataFetch(`/company/siteInvites`, { method: "GET" })
  const rows: any[] = Array.isArray(result?.rows) ? result.rows : []
  const out: Record<string, any> = {}
  for (const row of rows) {
    const inviteID = String(row?.id || "")
    if (!inviteID) continue
    out[inviteID] = {
      inviteID,
      code: row?.code || "",
      email: row?.email || "",
      companyID: row?.company_id || "",
      companyName: row?.company_name || "",
      role: row?.role || "",
      department: row?.department || "",
      status: row?.status || "pending",
      siteID: row?.site_id || undefined,
      siteName: row?.site_name || undefined,
      subsiteID: row?.subsite_id || undefined,
      subsiteName: row?.subsite_name || undefined,
      invitedBy: row?.invited_by || undefined,
      invitedByName: row?.invited_by_name || undefined,
      invitedAt: row?.invited_at || undefined,
      expiresAt: row?.expires_at || undefined,
      acceptedBy: row?.accepted_by || undefined,
      acceptedAt: row?.accepted_at || undefined,
    }
  }
  return out
}

export const updateInviteInDb: typeof firebaseProvider.updateInviteInDb = async (inviteID: string, invite: any) => {
  const id = String(inviteID || "").trim()
  if (!id) return
  const updates = { ...(invite || {}), id, inviteID: undefined }
  await authedDataFetch(`/company/siteInvites/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ updates }),
  })
}

export const subscribeAllUsers: typeof firebaseProvider.subscribeAllUsers = (_callback: any) => {
  // Realtime user list not required for core boot. Return a no-op unsubscribe.
  return () => {}
}

// ---------------------------------------------------------------------------
// Auth helpers (Firebase Auth retained)
// ---------------------------------------------------------------------------

export const signInWithEmail: typeof firebaseProvider.signInWithEmail = async (email: string, password: string) => {
  const cred = await signInWithEmailAndPassword(auth, email, password)
  return cred.user
}

export const signUpWithEmail: typeof firebaseProvider.signUpWithEmail = async (email: string, password: string) => {
  const cred = await createUserWithEmailAndPassword(auth, email, password)
  try {
    await sendEmailVerification(cred.user)
  } catch {
    // non-blocking
  }
  return cred.user
}

export const signOutUser: typeof firebaseProvider.signOutUser = async () => {
  await signOut(auth)
}

export const resendEmailVerification: typeof firebaseProvider.resendEmailVerification = async () => {
  const user = auth.currentUser
  if (!user) throw new Error("Not signed in")
  await sendEmailVerification(user)
}

export const sendPasswordReset: typeof firebaseProvider.sendPasswordReset = async (email: string) => {
  await sendPasswordResetEmail(auth, email)
}

// ---------------------------------------------------------------------------
// Compatibility aliases (legacy Settings API surface)
// ---------------------------------------------------------------------------

export const getCurrentFirebaseUser: typeof firebaseProvider.getCurrentFirebaseUser = async () => auth.currentUser

export const loginWithEmailAndPassword: typeof firebaseProvider.loginWithEmailAndPassword = async (email: string, password: string) =>
  signInWithEmail(email, password)

export const registerWithEmailAndPassword: typeof firebaseProvider.registerWithEmailAndPassword = async (
  email: string,
  password: string,
  displayName?: string,
) => {
  const user = await signUpWithEmail(email, password)
  const label = String(displayName || "").trim()
  if (label) {
    try {
      await updateProfile(user, { displayName: label })
    } catch {
      // non-blocking — profile row still stores display name
    }
  }
  return { uid: user.uid }
}

export const updateUserFirebaseProfile: typeof firebaseProvider.updateUserFirebaseProfile = async (
  uid: string,
  updates: { displayName?: string; photoURL?: string },
) => {
  void uid
  const user = auth.currentUser
  if (!user) throw new Error("Not signed in")
  await updateProfile(user, { displayName: updates?.displayName, photoURL: updates?.photoURL })
}

export const sendCustomVerificationEmail: typeof firebaseProvider.sendCustomVerificationEmail = async () => {
  const user = auth.currentUser
  if (!user) throw new Error("Not signed in")
  await sendEmailVerification(user)
}

export const sendCustomVerificationEmailToEmail: typeof firebaseProvider.sendCustomVerificationEmailToEmail = async (_email: string) => {
  // Firebase client SDK cannot send a verification email to an arbitrary address without being signed in.
  // Keep signature compatibility; callers should use resendEmailVerification after sign-in.
  void _email
  await sendCustomVerificationEmail()
}
