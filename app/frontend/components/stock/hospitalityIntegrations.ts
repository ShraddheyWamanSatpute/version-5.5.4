export type HospitalityIntegrationId =
  | "deliverect"
  | "fourth"
  | "harri"
  | "mapal-one"
  | "rekki"
  | "vitamojo"
  | "marketman"

export type HospitalityIntegrationSection =
  | "stock"
  | "pos"
  | "supply"
  | "finance"
  | "hr"
  | "analytics"
  | "bookings"
  | "company"

export type HospitalityIntegrationDirection = "pull" | "push"

export type HospitalityIntegrationSpec = {
  id: HospitalityIntegrationId
  provider: string
  name: string
  icon: string
  logoUrl: string
  description: string
  authMethods: string[]
  defaultAuthMethod: string
  environments: string[]
  defaultEnvironment: string
  sections: HospitalityIntegrationSection[]
  pullData: string[]
  pushData: string[]
  phaseOneNotes: string
}

export const HOSPITALITY_INTEGRATIONS: HospitalityIntegrationSpec[] = [
  {
    id: "deliverect",
    provider: "deliverect",
    name: "Deliverect",
    icon: "DL",
    logoUrl: "/integrations/logos/deliverect.svg",
    description: "Delivery order, menu/catalogue, and status integration for online ordering channels.",
    authMethods: ["api-key", "oauth", "webhook"],
    defaultAuthMethod: "api-key",
    environments: ["production", "staging"],
    defaultEnvironment: "staging",
    sections: ["pos", "stock", "analytics", "bookings", "company"],
    pullData: ["Orders", "Order line items", "Channel/source", "Customer/delivery details", "Order status"],
    pushData: ["Order status updates", "Menu availability", "Product/menu data"],
    phaseOneNotes: "Start with inbound webhooks and read-only order/catalogue settings. Outbound status updates can be enabled after webhook verification is implemented.",
  },
  {
    id: "fourth",
    provider: "fourth",
    name: "Fourth",
    icon: "4TH",
    logoUrl: "/integrations/logos/fourth.svg",
    description: "Hospitality workforce, HR, scheduling, purchasing, and inventory platform.",
    authMethods: ["oauth", "api-key", "unified-api"],
    defaultAuthMethod: "unified-api",
    environments: ["production", "sandbox"],
    defaultEnvironment: "sandbox",
    sections: ["hr", "analytics", "stock", "supply", "finance", "company"],
    pullData: ["Employees", "Departments", "Time off", "Schedules", "Purchasing/inventory data"],
    pushData: ["Sales forecast feed", "Labour demand data", "Inventory/purchase exports"],
    phaseOneNotes: "Use a unified HR API first where available. Direct Fourth inventory and purchasing APIs usually need partner/client enablement.",
  },
  {
    id: "harri",
    provider: "harri",
    name: "Harri",
    icon: "HA",
    logoUrl: "/integrations/logos/harri.svg",
    description: "Hospitality HCM, scheduling, time and attendance, onboarding, and labour analytics.",
    authMethods: ["oauth", "api-key", "unified-api"],
    defaultAuthMethod: "unified-api",
    environments: ["production", "sandbox"],
    defaultEnvironment: "sandbox",
    sections: ["hr", "analytics", "company"],
    pullData: ["Employees", "Onboarding status", "Time off", "Schedules", "Time and attendance"],
    pushData: ["Sales/demand data", "Labour forecast inputs"],
    phaseOneNotes: "Start with employee and schedule metadata. Write-back should stay disabled until the exact Harri partner scope is confirmed.",
  },
  {
    id: "mapal-one",
    provider: "mapal",
    name: "MAPAL One",
    icon: "MP",
    logoUrl: "/integrations/logos/mapal-one.svg",
    description: "Mapal OS workforce/sales import profile for sales, product mix, inventory, and labour forecasting.",
    authMethods: ["jwt-password", "api-key"],
    defaultAuthMethod: "jwt-password",
    environments: ["production", "sandbox"],
    defaultEnvironment: "sandbox",
    sections: ["pos", "analytics", "hr", "stock", "company"],
    pullData: ["Sales totals", "Sales reports"],
    pushData: ["Hourly sales", "Detailed sales", "Product mix", "Inventory", "VAT sales"],
    phaseOneNotes: "Mapal's public Workforce Sales API is mostly import-oriented, so Phase 1 captures credentials and import-session settings.",
  },
  {
    id: "rekki",
    provider: "rekki",
    name: "REKKI",
    icon: "RK",
    logoUrl: "/integrations/logos/rekki.svg",
    description: "Supplier ordering and catalogue workflow for purchasing and supplier communication.",
    authMethods: ["api-key", "csv-email", "manual"],
    defaultAuthMethod: "csv-email",
    environments: ["production"],
    defaultEnvironment: "production",
    sections: ["supply", "stock", "finance", "company"],
    pullData: ["Suppliers", "Supplier catalogues", "Order confirmations", "Invoices"],
    pushData: ["Purchase orders", "Supplier order requests"],
    phaseOneNotes: "No stable public API was visible, so start with partner/manual credentials and supplier feed settings.",
  },
  {
    id: "vitamojo",
    provider: "vitamojo",
    name: "Vita Mojo",
    icon: "VM",
    logoUrl: "/integrations/logos/vitamojo.svg",
    description: "QSR ordering/reporting integration for orders, menu items, modifiers, payments, and channel data.",
    authMethods: ["api-key", "oauth"],
    defaultAuthMethod: "api-key",
    environments: ["production", "sandbox"],
    defaultEnvironment: "sandbox",
    sections: ["pos", "analytics", "stock", "finance", "bookings", "company"],
    pullData: ["Orders", "Items", "Modifiers", "Channels", "Payments", "Site/table data"],
    pushData: ["Menu/catalogue data", "Availability updates"],
    phaseOneNotes: "Start read-only with reporting/order import settings. Menu write-back should wait for confirmed partner access.",
  },
  {
    id: "marketman",
    provider: "marketman",
    name: "MarketMan",
    icon: "MM",
    logoUrl: "/integrations/logos/marketman.svg",
    description: "Inventory, purchasing, supplier, recipe, and COGS integration.",
    authMethods: ["oauth"],
    defaultAuthMethod: "oauth",
    environments: ["production"],
    defaultEnvironment: "production",
    sections: ["stock", "supply", "finance", "pos", "analytics", "company"],
    pullData: ["Inventory items", "Stock counts", "Suppliers", "Purchase orders", "Menu availability", "Production events"],
    pushData: ["Inventory counts", "Par levels", "Sales/check data"],
    phaseOneNotes: "MarketMan has the clearest direct API path. Keep write actions disabled until buyer/location scope is verified.",
  },
]

export const isHospitalityIntegrationId = (id: string): id is HospitalityIntegrationId =>
  HOSPITALITY_INTEGRATIONS.some((spec) => spec.id === id)

export const getHospitalityIntegrationSpec = (id: string) =>
  HOSPITALITY_INTEGRATIONS.find((spec) => spec.id === id)

export const defaultHospitalityIntegrationConfig = (id: HospitalityIntegrationId) => {
  const spec = getHospitalityIntegrationSpec(id)
  return {
    phase: 1,
    authMethod: spec?.defaultAuthMethod || "api-key",
    environment: spec?.defaultEnvironment || "production",
    baseUrl: "",
    webhookUrl: "",
    externalLocationId: "",
    externalLocationName: "",
    syncIntervalMinutes: 60,
    autoSyncEnabled: false,
    inboundEnabled: true,
    outboundEnabled: false,
    pull: Object.fromEntries((spec?.pullData || []).map((label) => [label, true])),
    push: Object.fromEntries((spec?.pushData || []).map((label) => [label, false])),
    sections: Object.fromEntries((spec?.sections || []).map((label) => [label, true])),
    credentials: {
      clientId: "",
      username: "",
      accountId: "",
      apiKeyLabel: "",
      hasApiKey: false,
      hasClientSecret: false,
    },
  }
}
