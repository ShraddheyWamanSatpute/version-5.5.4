import type { Notification } from "../../backend/context/NotificationsContext"

export const getStringMeta = (metadata: Record<string, any> | undefined, key: string): string => {
  const value = metadata?.[key]
  return typeof value === "string" ? value.trim() : ""
}

export const titleToLabel = (value: string): string => {
  const v = String(value || "").trim()
  if (!v) return "-"
  return v.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase())
}

/** Pascal-style words for display: each word capitalized; hyphens preserved; common acronyms kept. */
export const toPascalCaseWords = (value: string): string => {
  const raw = String(value || "").trim()
  if (!raw) return ""

  const acronym: Record<string, string> = {
    sku: "SKU",
    skus: "SKUs",
    kpi: "KPI",
    kpis: "KPIs",
    eta: "ETA",
    etas: "ETAs",
    pos: "POS",
    hr: "HR",
    ai: "AI",
    oauth: "OAuth",
    hmrc: "HMRC",
    ess: "ESS",
  }

  const capSegment = (seg: string): string => {
    const s = seg.trim()
    if (!s) return ""
    const key = s.toLowerCase()
    if (acronym[key]) return acronym[key]
    return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()
  }

  return raw
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.split("-").map(capSegment).join("-"))
    .join(" ")
}

export const formatRouteTitle = (segment: string): string => {
  const specialCases: Record<string, string> = {
    POS: "Point of Sale",
    HR: "Human Resources",
    ESS: "Employee Self Service",
    OAuth: "OAuth",
    HMRC: "HMRC",
  }
  if (specialCases[segment]) return specialCases[segment]
  const words = String(segment || "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .trim()
    .split(/\s+/)
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(" ")
}

const splitSignal = (value: string): string[] => {
  return String(value || "")
    .replace(/^\/+/, "")
    .split(/[\/\s:_-]+/)
    .map((part) => part.replace(/[^a-z0-9]/gi, "").toLowerCase())
    .filter(Boolean)
}

const businessSectionAliases: Record<string, string> = {
  stock: "Stock",
  inventory: "Stock",
  product: "Stock",
  products: "Stock",
  item: "Stock",
  items: "Stock",
  supplier: "Stock",
  suppliers: "Stock",
  purchase: "Stock",
  purchases: "Stock",
  purchaseorder: "Stock",
  stockcount: "Stock",
  stocktransfer: "Stock",
  parlevel: "Stock",
  course: "Stock",
  category: "Stock",
  measure: "Stock",
  location: "Stock",
  hr: "HR",
  humanresources: "HR",
  employee: "HR",
  employees: "HR",
  role: "HR",
  roles: "HR",
  department: "HR",
  departments: "HR",
  schedule: "HR",
  scheduling: "HR",
  payroll: "HR",
  training: "HR",
  warning: "HR",
  timeoff: "HR",
  pos: "POS",
  pointofsale: "POS",
  bill: "POS",
  bills: "POS",
  order: "POS",
  orders: "POS",
  menu: "POS",
  menuitem: "POS",
  till: "POS",
  table: "POS",
  payment: "POS",
  booking: "Bookings",
  bookings: "Bookings",
  finance: "Finance",
  financial: "Finance",
  invoice: "Finance",
  invoices: "Finance",
  transaction: "Finance",
  account: "Finance",
  report: "Finance",
  company: "Company",
  site: "Company",
  sites: "Company",
  subsite: "Company",
  subsites: "Company",
  checklist: "Company",
  checklists: "Company",
  permissions: "Company",
  settings: "Settings",
  user: "Settings",
  system: "System",
  messenger: "Messenger",
  message: "Messenger",
  supply: "Supply",
  dashboard: "Dashboard",
  analytics: "Analytics",
}

const getBusinessSectionLabelFromValue = (value: string): string => {
  const parts = splitSignal(value)
  for (const part of parts) {
    const alias = businessSectionAliases[part]
    if (alias) return alias
  }
  return businessSectionAliases[parts.join("")] || ""
}

export const inferNotificationTargetPath = (notification: Notification): string | null => {
  const metadata = notification.metadata || {}
  const explicitPath = getStringMeta(metadata, "path")
  if (explicitPath) return explicitPath

  const section = getStringMeta(metadata, "section").toLowerCase()
  if (section.startsWith("company/permissions")) return "/Company/Permissions"
  if (section.startsWith("company/site") || section.startsWith("company/subsite")) return "/Company/SiteManagement"
  if (section.startsWith("company/checklist")) return "/Company/Checklists"
  if (section.startsWith("company")) return "/Company"
  if (section.startsWith("stock")) return "/Stock"
  if (section.startsWith("finance")) return "/Finance"
  if (section.startsWith("hr")) return "/HR"
  if (section.startsWith("booking")) return "/Bookings"
  if (section.startsWith("pos")) return "/POS"
  if (section.startsWith("supply")) return "/Supply"
  if (section.startsWith("messenger")) return "/Messenger"
  if (section.startsWith("settings")) return "/Settings"

  switch (notification.type) {
    case "company":
      return "/Company"
    case "site":
    case "subsite":
      return "/Company/SiteManagement"
    case "checklist":
      return "/Company/Checklists"
    case "stock":
      return "/Stock"
    case "finance":
      return "/Finance"
    case "hr":
      return "/HR"
    case "booking":
      return "/Bookings"
    case "messenger":
      return "/Messenger"
    case "system":
    case "user":
      return "/Settings"
    case "pos":
      return "/POS"
    default:
      return null
  }
}

export const normalizeSectionLabel = (value: string): string => {
  const raw = String(value || "").trim()
  if (!raw) return ""
  return getBusinessSectionLabelFromValue(raw) || formatRouteTitle(raw.split("/").filter(Boolean)[0] || raw)
}

export const normalizePageLabel = (value: string): string => {
  const raw = String(value || "").trim()
  if (!raw) return ""
  const first = raw.split("/").filter(Boolean)[0] || raw
  return formatRouteTitle(first)
}

export const getNotificationSectionLabel = (notification: Notification): string => {
  const metadata = notification.metadata || {}
  const values = [
    getStringMeta(metadata, "businessSection"),
    getStringMeta(metadata, "sectionArea"),
    getStringMeta(metadata, "module"),
    getStringMeta(metadata, "type"),
    String(notification.type || ""),
    getStringMeta(metadata, "section"),
    getStringMeta(metadata, "page"),
    getStringMeta(metadata, "path"),
    inferNotificationTargetPath(notification) || "",
    String(notification.title || ""),
    String(notification.message || ""),
  ]

  for (const value of values) {
    const label = getBusinessSectionLabelFromValue(value)
    if (label) return label
  }

  return "Notifications"
}

const getSectionSecondSegment = (section: string): string => {
  const parts = String(section || "").split("/").filter(Boolean)
  return parts[1] || ""
}

export const getNotificationRouteParts = (notification: Notification): { section: string; page: string } => {
  const metadata = notification.metadata || {}
  const metaSection = getStringMeta(metadata, "section")
  const metaPage = getStringMeta(metadata, "page")
  const section = getNotificationSectionLabel(notification)

  const explicitPath = getStringMeta(metadata, "path")
  const target = explicitPath || inferNotificationTargetPath(notification) || ""
  const targetParts = target.split("/").filter(Boolean)
  const page = metaPage || getSectionSecondSegment(metaSection) || targetParts[1] || "-"

  return {
    section: section || "Notifications",
    page: page === "-" ? "-" : normalizePageLabel(page) || "-",
  }
}

const cleanActionTitle = (title: string): string => {
  return String(title || "")
    .replace(/^ai insight\s*:\s*/i, "")
    .trim()
}

const inferVerbFromText = (value: string): string => {
  const text = String(value || "").toLowerCase()
  if (/\b(created|create|added|add|new|joined|invited)\b/.test(text)) return "created"
  if (/\b(updated|update|edited|edit|changed|modified|saved|applied)\b/.test(text)) return "edited"
  if (/\b(deleted|delete|removed|remove)\b/.test(text)) return "deleted"
  if (/\b(completed|complete|finished)\b/.test(text)) return "completed"
  if (/\b(assigned|assign)\b/.test(text)) return "assigned"
  if (/\b(approved|approve)\b/.test(text)) return "approved"
  if (/\b(rejected|reject|declined)\b/.test(text)) return "rejected"
  if (/\b(low stock|low_stock|overdue|reminder)\b/.test(text)) return titleToLabel(text)
  return ""
}

const getNotificationVerbLabel = (notification: Notification): string => {
  const action = String(notification.action || "").trim()
  return (
    inferVerbFromText(action) ||
    inferVerbFromText(String(notification.title || "")) ||
    inferVerbFromText(String(notification.message || "")) ||
    (action ? titleToLabel(action).toLowerCase() : "")
  )
}

const getFirstChangeKey = (details: any): string => {
  const changes = details?.changes
  if (!changes || typeof changes !== "object") return ""
  return Object.keys(changes).find(Boolean) || ""
}

const extractEntityFromTitle = (title: string): string => {
  return cleanActionTitle(title)
    .replace(/\b(created|create|added|add|updated|update|edited|edit|deleted|delete|removed|remove|completed|complete|assigned|approved|rejected|applied|changed|modified|saved|joined|invited)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()
}

const entityAliases: Record<string, string> = {
  product: "Stock item",
  products: "Stock item",
  stockitem: "Stock item",
  item: "Stock item",
  items: "Stock item",
  purchase: "Purchase order",
  purchases: "Purchase order",
  purchaseorder: "Purchase order",
  supplier: "Supplier",
  suppliers: "Supplier",
  stockcount: "Stock count",
  stocktransfer: "Stock transfer",
  parlevel: "Par level",
  course: "Course",
  category: "Category",
  measure: "Measure",
  location: "Stock location",
  locations: "Stock location",
  employee: "Employee",
  employees: "Employee",
  role: "Role",
  roles: "Role",
  department: "Department",
  departments: "Department",
  schedule: "Schedule",
  schedulemanager: "Schedule",
  timeoff: "Time off",
  training: "Training",
  warning: "Warning",
  bill: "Bill",
  bills: "Bill",
  order: "Order",
  orders: "Order",
  menu: "Menu",
  menuitem: "Menu item",
  till: "Till",
  table: "Table",
  booking: "Booking",
  bookings: "Booking",
  invoice: "Invoice",
  transaction: "Transaction",
  account: "Account",
  report: "Report",
  site: "Site",
  sites: "Site",
  subsite: "Subsite",
  subsites: "Subsite",
  checklist: "Checklist",
  permissions: "Permissions",
  user: "User",
  layout: "Dashboard layout",
  card: "Dashboard card",
}

const formatEntityLabel = (value: string, sectionLabel: string): string => {
  const raw = String(value || "").trim()
  if (!raw) return ""

  const normalized = raw.replace(/[^a-z0-9]/gi, "").toLowerCase()
  if (entityAliases[normalized]) return entityAliases[normalized]

  if (sectionLabel === "Stock" && /product|item/.test(normalized)) return "Stock item"
  if (sectionLabel === "HR" && /staff|worker|person/.test(normalized)) return "Employee"
  if (sectionLabel === "POS" && /sale|checkout/.test(normalized)) return "Order"

  return toPascalCaseWords(raw.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " "))
}

const getNotificationEntityLabel = (notification: Notification, sectionLabel: string): string => {
  const metadata = notification.metadata || {}
  const details: any = notification.details || {}

  const candidates = [
    getStringMeta(metadata, "entityType"),
    getStringMeta(metadata, "entity"),
    getStringMeta(metadata, "resourceType"),
    getStringMeta(metadata, "dataType"),
    getStringMeta(metadata, "page"),
    getSectionSecondSegment(getStringMeta(metadata, "section")),
    getFirstChangeKey(details),
    extractEntityFromTitle(String(notification.title || "")),
  ]

  for (const candidate of candidates) {
    const label = formatEntityLabel(candidate, sectionLabel)
    if (label) return label
  }

  return ""
}

const normalizeActionTitle = (title: string): string => {
  const cleaned = cleanActionTitle(title)
  const entity = extractEntityFromTitle(cleaned)
  const verb = inferVerbFromText(cleaned)
  if (entity && verb) return `${formatEntityLabel(entity, "") || titleToLabel(entity)} ${verb}`
  return toPascalCaseWords(cleaned)
}

export const getNotificationActionLabel = (notification: Notification): string => {
  const metadata = notification.metadata || {}
  const actionRaw = String(notification.action || "").trim()
  const isAiInsight = actionRaw === "ai_insight" || String(notification.category || "") === "insight"
  if (isAiInsight) return "AI Insight"

  const explicitLabel =
    getStringMeta(metadata, "actionLabel") ||
    getStringMeta(metadata, "actionName") ||
    getStringMeta(metadata, "actionText") ||
    getStringMeta(metadata, "eventLabel")
  if (explicitLabel && explicitLabel.toLowerCase() !== actionRaw.toLowerCase()) {
    return titleToLabel(explicitLabel)
  }

  const section = getNotificationSectionLabel(notification)
  const entity = getNotificationEntityLabel(notification, section)
  const verb = getNotificationVerbLabel(notification)
  if (entity && verb) return `${entity} ${verb}`

  const title = cleanActionTitle(String(notification.title || ""))
  if (title) return normalizeActionTitle(title)
  if (verb) return titleToLabel(verb)
  return titleToLabel(actionRaw)
}

export const getSiteLabel = (notification: Notification): string => {
  const metadata = notification.metadata || {}
  return (
    getStringMeta(metadata, "siteName") ||
    getStringMeta(metadata, "site") ||
    String((notification as any)?.siteId || (notification as any)?.siteID || "").trim() ||
    "-"
  )
}

export const getSubsiteLabel = (notification: Notification): string => {
  const metadata = notification.metadata || {}
  return (
    getStringMeta(metadata, "subsiteName") ||
    getStringMeta(metadata, "subsite") ||
    String((notification as any)?.subsiteId || (notification as any)?.subsiteID || "").trim() ||
    "-"
  )
}
