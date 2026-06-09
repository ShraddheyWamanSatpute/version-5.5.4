import type { CompanyPermissions, Site } from "../../interfaces/Company"
import { DEFAULT_PERMISSIONS } from "../../interfaces/Company"
import {
  ADMIN_DEMO_COMPANY_ID,
  ADMIN_DEMO_COMPANY_NAME,
  ADMIN_DEMO_OVERLAY_STORAGE_KEY,
  ADMIN_DEMO_RESET_EVENT,
  isAdminDemoBasePath,
  isAdminDemoCompanyId,
  getAdminDemoViewerOption,
} from "./adminDemoCompanyMeta"

// Re-export so any module that historically imported these from this file keeps working.
// New code should import the cheap helpers from `./adminDemoCompanyMeta` directly so the
// heavy demo dataset below is not pulled into the main bundle.
export {
  ADMIN_DEMO_COMPANY_ID,
  ADMIN_DEMO_COMPANY_NAME,
  isAdminDemoBasePath,
  isAdminDemoCompanyId,
  getAdminDemoViewerOption,
}

type RouteRequest = {
  method: string
  moduleName: string
  resource: string
  id?: string
  extraSegments: string[]
  params: URLSearchParams
  body?: any
}

type Scope = {
  companyId?: string
  siteId?: string | null
  subsiteId?: string | null
  basePath?: string | null
  supplyPath?: string | null
}

/**
 * Admin-demo stock reads are re-seeded on every GET; PATCH was a no-op for persisted fields.
 * Keep merged rows in memory so Expiration Tracking (and similar) can "save" during demo sessions.
 */
const demoStockPurchasePatchesByKey = new Map<string, any>()
const demoStockProductPatchesByKey = new Map<string, any>()

const demoStockPatchKey = (scope: Scope, kind: "purchase" | "product", entityId: string) =>
  `${String(scope.companyId || ADMIN_DEMO_COMPANY_ID)}|${String(scope.siteId || "")}|${String(scope.subsiteId || "")}|${kind}|${String(entityId || "")}`

function mergeDemoPurchasePayload(base: any, patch: any): any {
  if (!base || typeof base !== "object") return patch && typeof patch === "object" ? { ...patch } : base || {}
  if (!patch || typeof patch !== "object") return { ...base }
  const out: any = { ...base, ...patch }
  const bi = Array.isArray(base.items) ? base.items : []
  const pi = Array.isArray(patch.items) ? patch.items : []
  if (bi.length === 0 && pi.length === 0) return out
  const len = Math.max(bi.length, pi.length)
  out.items = Array.from({ length: len }, (_, i) => ({
    ...(bi[i] && typeof bi[i] === "object" ? bi[i] : {}),
    ...(pi[i] && typeof pi[i] === "object" ? pi[i] : {}),
  }))
  return out
}

function mergeDemoProductPayload(base: any, patch: any): any {
  if (!base || typeof base !== "object") return patch && typeof patch === "object" ? { ...patch } : {}
  if (!patch || typeof patch !== "object") return { ...base }
  const be = base.expiration && typeof base.expiration === "object" ? base.expiration : {}
  const pe = patch.expiration && typeof patch.expiration === "object" ? patch.expiration : {}
  return {
    ...base,
    ...patch,
    expiration: { ...be, ...pe },
  }
}

const DAY_MS = 24 * 60 * 60 * 1000
const DEMO_EMPLOYEE_COUNT = 40
const DEMO_BOOKING_COUNT = 180
const DEMO_TABLE_COUNT = 40
const DEMO_CUSTOMER_COUNT = 140
const DEMO_WAITLIST_COUNT = 30
const DEMO_STOCK_ITEM_COUNT = 100
const DEMO_STOCK_COUNT_COUNT = 40
const DEMO_FINANCE_TRANSACTION_COUNT = 140
const DEMO_POS_BILL_COUNT = 100
const DEMO_PURCHASE_ORDER_COUNT = 20
const DEMO_SUPPLY_CLIENT_COUNT = 20
const DEMO_SUPPLY_ORDER_COUNT = 60
const DEMO_SUPPLY_DELIVERY_COUNT = 30
const DEMO_NOTIFICATION_COUNT = 60
const DEMO_LOCATION_PRODUCT_COUNT = 30
const DEMO_SERVICE_CHARGE_EMPLOYEE_COUNT = 25

const baseAddress = (street: string, city = "London") => ({
  street,
  city,
  state: "Greater London",
  zipCode: "EC1A 1AA",
  country: "United Kingdom",
})

const dataManagement = {
  accessibleModules: {
    stock: "site",
    hr: "site",
    finance: "company",
    bookings: "site",
    pos: "site",
    messenger: "company",
    supply: "site",
  },
  accessibleSites: [],
  accessibleSubsites: [],
} as const

const now = () => Date.now()
const atTime = (dayOffset: number, hours: number, minutes = 0) => {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + dayOffset)
  date.setHours(hours, minutes, 0, 0)
  return date.getTime()
}
const iso = (ms: number) => new Date(ms).toISOString()

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")

const roleForVenue = (venueType: string) => {
  switch (venueType) {
    case "cafe":
      return "Barista"
    case "pub":
      return "Duty Manager"
    case "restaurant":
      return "Head Waiter"
    default:
      return "Bar Supervisor"
  }
}

const productCategoryForVenue = (venueType: string) => {
  switch (venueType) {
    case "cafe":
      return "Coffee"
    case "pub":
      return "Draft Beer"
    case "restaurant":
      return "Fresh Produce"
    default:
      return "Spirits"
  }
}

const venues = [
  {
    siteID: "demo-site-cafe",
    subsiteID: "demo-subsite-cafe-floor",
    siteType: "cafe",
    name: "Harbour Cafe",
    description: "Counter-service breakfast and brunch cafe with takeaway trade.",
    address: baseAddress("12 Harbour Lane"),
    covers: 42,
    averageSpend: 14,
  },
  {
    siteID: "demo-site-pub",
    subsiteID: "demo-subsite-pub-main",
    siteType: "pub",
    name: "Fox & Lantern Pub",
    description: "Neighbourhood pub with cask ale, sports nights, and Sunday roast.",
    address: baseAddress("88 Lantern Street"),
    covers: 96,
    averageSpend: 23,
  },
  {
    siteID: "demo-site-restaurant",
    subsiteID: "demo-subsite-restaurant-dining",
    siteType: "restaurant",
    name: "Oak Table Restaurant",
    description: "Full-service dinner venue with bookings, events, and tasting menus.",
    address: baseAddress("4 Orchard Square"),
    covers: 74,
    averageSpend: 39,
  },
  {
    siteID: "demo-site-bar",
    subsiteID: "demo-subsite-bar-main",
    siteType: "bar",
    name: "Northlight Bar",
    description: "Late-night cocktail bar with live DJs and premium table bookings.",
    address: baseAddress("27 Northlight Yard"),
    covers: 68,
    averageSpend: 29,
  },
] as const

const buildSites = (): Site[] => {
  const stamp = now()
  return venues.map((venue) => ({
    siteID: venue.siteID,
    companyID: ADMIN_DEMO_COMPANY_ID,
    name: venue.name,
    siteName: venue.name,
    description: venue.description,
    address: venue.address,
    teams: {
      [`${venue.siteID}-ops`]: {
        teamID: `${venue.siteID}-ops`,
        name: `${venue.name} Ops`,
        description: `${venue.name} operations team`,
        members: [],
        createdAt: stamp - DAY_MS * 30,
        updatedAt: stamp,
      },
    },
    subsites: {
      [venue.subsiteID]: {
        subsiteID: venue.subsiteID,
        name: venue.siteType === "restaurant" ? "Dining Room" : venue.siteType === "cafe" ? "Main Floor" : venue.siteType === "pub" ? "Main Bar" : "Cocktail Floor",
        description: `${venue.name} primary trading floor`,
        location: venue.siteID,
        address: venue.address,
        teams: {},
        createdAt: stamp - DAY_MS * 30,
        updatedAt: stamp,
        dataManagement: { ...dataManagement },
      },
    },
    createdAt: stamp - DAY_MS * 30,
    updatedAt: stamp,
    dataManagement: { ...dataManagement },
  })) as unknown as Site[]
}

const buildStockMeasures = (siteId: string, venueType: string = "cafe") => {
  const stamp = now()
  const mk = (idSuffix: string, props: Record<string, any>) => ({
    id: `${siteId}-measure-${idSuffix}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: siteId,
    created_at: stamp - DAY_MS * 30,
    updated_at: stamp,
    ...props,
  })

  const base = [
    mk("each", { name: "Each", abbreviation: "ea", unit: "each", baseUnit: "each", quantity: 1 }),
    mk("g", { name: "Gram", abbreviation: "g", unit: "g", baseUnit: "g", quantity: 1 }),
    mk("ml", { name: "Millilitre", abbreviation: "ml", unit: "ml", baseUnit: "ml", quantity: 1 }),
    mk("kg", { name: "Kilogram", abbreviation: "kg", unit: "kg", baseUnit: "g", quantity: 1 }),
    mk("l", { name: "Litre", abbreviation: "l", unit: "l", baseUnit: "ml", quantity: 1 }),
    mk("tsp", { name: "Teaspoon", abbreviation: "tsp", unit: "ml", baseUnit: "ml", quantity: 5 }),
    mk("tbsp", { name: "Tablespoon", abbreviation: "tbsp", unit: "ml", baseUnit: "ml", quantity: 15 }),
    mk("cup", { name: "Cup", abbreviation: "cup", unit: "ml", baseUnit: "ml", quantity: 250 }),
    mk("shot", { name: "Shot", abbreviation: "shot", unit: "ml", baseUnit: "ml", quantity: 30 }),
  ]

  if (venueType === "pub") {
    return [
      ...base,
      mk("pint", { name: "Pint", abbreviation: "pt", unit: "ml", baseUnit: "ml", quantity: 568 }),
      mk("halfpint", { name: "Half Pint", abbreviation: "1/2pt", unit: "ml", baseUnit: "ml", quantity: 284 }),
      mk("bottle", { name: "Bottle", abbreviation: "btl", unit: "each", baseUnit: "each", quantity: 1 }),
      mk("keg50", { name: "Keg (50L)", abbreviation: "keg", unit: "l", baseUnit: "ml", quantity: 50 }),
      mk("case", { name: "Case (24)", abbreviation: "case", unit: "each", baseUnit: "each", quantity: 24 }),
    ]
  }

  if (venueType === "bar") {
    return [
      ...base,
      mk("jigger", { name: "Jigger", abbreviation: "jig", unit: "ml", baseUnit: "ml", quantity: 45 }),
      mk("dash", { name: "Dash", abbreviation: "dsh", unit: "ml", baseUnit: "ml", quantity: 1 }),
      mk("bottle", { name: "Bottle", abbreviation: "btl", unit: "each", baseUnit: "each", quantity: 1 }),
      mk("case", { name: "Case (12)", abbreviation: "case", unit: "each", baseUnit: "each", quantity: 12 }),
    ]
  }

  if (venueType === "restaurant") {
    return [
      ...base,
      mk("portion", { name: "Portion", abbreviation: "pt", unit: "each", baseUnit: "each", quantity: 1 }),
      mk("bottle", { name: "Bottle", abbreviation: "btl", unit: "each", baseUnit: "each", quantity: 1 }),
      mk("case12", { name: "Case (12)", abbreviation: "case12", unit: "each", baseUnit: "each", quantity: 12 }),
    ]
  }

  return base
}

const buildStockTaxonomy = (siteId: string, venueType: string = "cafe") => {
  const stamp = now()
  const mk = (idSuffix: string, props: Record<string, any>) => ({
    id: `${siteId}-cat-${idSuffix}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: siteId,
    created_at: stamp - DAY_MS * 30,
    updated_at: stamp,
    active: true,
    ...props,
  })

  if (venueType === "pub") {
    const divDraft = mk("div-draft", { kind: "SaleDivision", name: "Draft", color: "#b45309" })
    const divSpirits = mk("div-spirits", { kind: "SaleDivision", name: "Spirits & Wine", color: "#7c3aed" })
    const divFood = mk("div-food", { kind: "SaleDivision", name: "Pub Food", color: "#16a34a" })
    const divPackaging = mk("div-packaging", { kind: "SaleDivision", name: "Bar Consumables", color: "#f59e0b" })

    const catCask = mk("cat-cask", { kind: "Category", name: "Cask Ale", color: "#92400e", salesDivisionId: divDraft.id })
    const catKeg = mk("cat-keg", { kind: "Category", name: "Keg Lager & Cider", color: "#d97706", salesDivisionId: divDraft.id })
    const catSpirits = mk("cat-spirits", { kind: "Category", name: "Spirits", color: "#7c3aed", salesDivisionId: divSpirits.id })
    const catWine = mk("cat-wine", { kind: "Category", name: "Wine", color: "#a21caf", salesDivisionId: divSpirits.id })
    const catMixers = mk("cat-mixers", { kind: "Category", name: "Mixers & Soft", color: "#0ea5e9", salesDivisionId: divSpirits.id })
    const catMains = mk("cat-mains", { kind: "Category", name: "Mains", color: "#16a34a", salesDivisionId: divFood.id })
    const catSnacks = mk("cat-snacks", { kind: "Category", name: "Bar Snacks", color: "#22c55e", salesDivisionId: divFood.id })
    const catConsumables = mk("cat-consumables", { kind: "Category", name: "Glassware & Disposables", color: "#fbbf24", salesDivisionId: divPackaging.id })

    const subAle = mk("sub-ale", { kind: "Subcategory", name: "Cask Ales", parentCategoryId: catCask.id, salesDivisionId: divDraft.id, color: "#92400e" })
    const subLager = mk("sub-lager", { kind: "Subcategory", name: "Lager", parentCategoryId: catKeg.id, salesDivisionId: divDraft.id, color: "#d97706" })
    const subCider = mk("sub-cider", { kind: "Subcategory", name: "Cider", parentCategoryId: catKeg.id, salesDivisionId: divDraft.id, color: "#f59e0b" })
    const subVodka = mk("sub-vodka", { kind: "Subcategory", name: "Vodka", parentCategoryId: catSpirits.id, salesDivisionId: divSpirits.id, color: "#7c3aed" })
    const subGin = mk("sub-gin", { kind: "Subcategory", name: "Gin", parentCategoryId: catSpirits.id, salesDivisionId: divSpirits.id, color: "#8b5cf6" })
    const subWhisky = mk("sub-whisky", { kind: "Subcategory", name: "Whisky", parentCategoryId: catSpirits.id, salesDivisionId: divSpirits.id, color: "#6d28d9" })
    const subRed = mk("sub-red", { kind: "Subcategory", name: "Red Wine", parentCategoryId: catWine.id, salesDivisionId: divSpirits.id, color: "#9f1239" })
    const subWhite = mk("sub-white", { kind: "Subcategory", name: "White Wine", parentCategoryId: catWine.id, salesDivisionId: divSpirits.id, color: "#a21caf" })
    const subSoft = mk("sub-soft", { kind: "Subcategory", name: "Soft Drinks", parentCategoryId: catMixers.id, salesDivisionId: divSpirits.id, color: "#0ea5e9" })
    const subTonic = mk("sub-tonic", { kind: "Subcategory", name: "Tonic & Mixers", parentCategoryId: catMixers.id, salesDivisionId: divSpirits.id, color: "#0284c7" })
    const subBurger = mk("sub-burger", { kind: "Subcategory", name: "Burgers", parentCategoryId: catMains.id, salesDivisionId: divFood.id, color: "#16a34a" })
    const subRoast = mk("sub-roast", { kind: "Subcategory", name: "Sunday Roast", parentCategoryId: catMains.id, salesDivisionId: divFood.id, color: "#15803d" })
    const subCrisps = mk("sub-crisps", { kind: "Subcategory", name: "Crisps & Nuts", parentCategoryId: catSnacks.id, salesDivisionId: divFood.id, color: "#22c55e" })
    const subGlassware = mk("sub-glassware", { kind: "Subcategory", name: "Glassware", parentCategoryId: catConsumables.id, salesDivisionId: divPackaging.id, color: "#fbbf24" })

    return [divDraft, divSpirits, divFood, divPackaging, catCask, catKeg, catSpirits, catWine, catMixers, catMains, catSnacks, catConsumables, subAle, subLager, subCider, subVodka, subGin, subWhisky, subRed, subWhite, subSoft, subTonic, subBurger, subRoast, subCrisps, subGlassware]
  }

  if (venueType === "restaurant") {
    const divFood = mk("div-food", { kind: "SaleDivision", name: "Kitchen", color: "#16a34a" })
    const divDrinks = mk("div-drinks", { kind: "SaleDivision", name: "Beverage", color: "#2563eb" })
    const divPackaging = mk("div-packaging", { kind: "SaleDivision", name: "Service & Cleaning", color: "#f59e0b" })

    const catProteins = mk("cat-proteins", { kind: "Category", name: "Proteins", color: "#dc2626", salesDivisionId: divFood.id })
    const catProduce = mk("cat-produce", { kind: "Category", name: "Fresh Produce", color: "#16a34a", salesDivisionId: divFood.id })
    const catPantry = mk("cat-pantry", { kind: "Category", name: "Pantry & Dry Goods", color: "#a16207", salesDivisionId: divFood.id })
    const catDairy = mk("cat-dairy", { kind: "Category", name: "Dairy", color: "#fbbf24", salesDivisionId: divFood.id })
    const catWine = mk("cat-wine", { kind: "Category", name: "Wine List", color: "#9f1239", salesDivisionId: divDrinks.id })
    const catSoft = mk("cat-soft", { kind: "Category", name: "Soft Drinks", color: "#0ea5e9", salesDivisionId: divDrinks.id })
    const catService = mk("cat-service", { kind: "Category", name: "Service Items", color: "#f59e0b", salesDivisionId: divPackaging.id })
    const catCleaning = mk("cat-cleaning", { kind: "Category", name: "Cleaning", color: "#0284c7", salesDivisionId: divPackaging.id })

    const subBeef = mk("sub-beef", { kind: "Subcategory", name: "Beef", parentCategoryId: catProteins.id, salesDivisionId: divFood.id, color: "#dc2626" })
    const subFish = mk("sub-fish", { kind: "Subcategory", name: "Fish & Seafood", parentCategoryId: catProteins.id, salesDivisionId: divFood.id, color: "#0ea5e9" })
    const subPoultry = mk("sub-poultry", { kind: "Subcategory", name: "Poultry", parentCategoryId: catProteins.id, salesDivisionId: divFood.id, color: "#f59e0b" })
    const subVeg = mk("sub-veg", { kind: "Subcategory", name: "Vegetables", parentCategoryId: catProduce.id, salesDivisionId: divFood.id, color: "#16a34a" })
    const subHerbs = mk("sub-herbs", { kind: "Subcategory", name: "Herbs", parentCategoryId: catProduce.id, salesDivisionId: divFood.id, color: "#15803d" })
    const subPasta = mk("sub-pasta", { kind: "Subcategory", name: "Pasta & Rice", parentCategoryId: catPantry.id, salesDivisionId: divFood.id, color: "#a16207" })
    const subOils = mk("sub-oils", { kind: "Subcategory", name: "Oils & Vinegars", parentCategoryId: catPantry.id, salesDivisionId: divFood.id, color: "#ca8a04" })
    const subCheese = mk("sub-cheese", { kind: "Subcategory", name: "Cheese", parentCategoryId: catDairy.id, salesDivisionId: divFood.id, color: "#fbbf24" })
    const subRed = mk("sub-red", { kind: "Subcategory", name: "Red", parentCategoryId: catWine.id, salesDivisionId: divDrinks.id, color: "#9f1239" })
    const subWhite = mk("sub-white", { kind: "Subcategory", name: "White", parentCategoryId: catWine.id, salesDivisionId: divDrinks.id, color: "#fde047" })
    const subWater = mk("sub-water", { kind: "Subcategory", name: "Mineral Water", parentCategoryId: catSoft.id, salesDivisionId: divDrinks.id, color: "#0ea5e9" })
    const subNapery = mk("sub-napery", { kind: "Subcategory", name: "Linen & Napery", parentCategoryId: catService.id, salesDivisionId: divPackaging.id, color: "#f59e0b" })
    const subSanitisers = mk("sub-sanitisers", { kind: "Subcategory", name: "Sanitisers", parentCategoryId: catCleaning.id, salesDivisionId: divPackaging.id, color: "#0284c7" })

    return [divFood, divDrinks, divPackaging, catProteins, catProduce, catPantry, catDairy, catWine, catSoft, catService, catCleaning, subBeef, subFish, subPoultry, subVeg, subHerbs, subPasta, subOils, subCheese, subRed, subWhite, subWater, subNapery, subSanitisers]
  }

  if (venueType === "bar") {
    const divSpirits = mk("div-spirits", { kind: "SaleDivision", name: "Spirits", color: "#7c3aed" })
    const divCocktails = mk("div-cocktails", { kind: "SaleDivision", name: "Cocktail Programme", color: "#db2777" })
    const divMixers = mk("div-mixers", { kind: "SaleDivision", name: "Mixers & Soft", color: "#0ea5e9" })
    const divPackaging = mk("div-packaging", { kind: "SaleDivision", name: "Glassware & Cleaning", color: "#f59e0b" })

    const catVodka = mk("cat-vodka", { kind: "Category", name: "Vodka", color: "#7c3aed", salesDivisionId: divSpirits.id })
    const catGin = mk("cat-gin", { kind: "Category", name: "Gin", color: "#8b5cf6", salesDivisionId: divSpirits.id })
    const catWhisky = mk("cat-whisky", { kind: "Category", name: "Whisky & Bourbon", color: "#6d28d9", salesDivisionId: divSpirits.id })
    const catRum = mk("cat-rum", { kind: "Category", name: "Rum", color: "#a855f7", salesDivisionId: divSpirits.id })
    const catTequila = mk("cat-tequila", { kind: "Category", name: "Tequila & Mezcal", color: "#a21caf", salesDivisionId: divSpirits.id })
    const catLiqueurs = mk("cat-liqueurs", { kind: "Category", name: "Liqueurs & Bitters", color: "#db2777", salesDivisionId: divCocktails.id })
    const catCitrus = mk("cat-citrus", { kind: "Category", name: "Citrus & Garnishes", color: "#facc15", salesDivisionId: divCocktails.id })
    const catTonic = mk("cat-tonic", { kind: "Category", name: "Tonic & Soda", color: "#0ea5e9", salesDivisionId: divMixers.id })
    const catSoft = mk("cat-soft", { kind: "Category", name: "Soft Drinks", color: "#0284c7", salesDivisionId: divMixers.id })
    const catGlassware = mk("cat-glassware", { kind: "Category", name: "Glassware", color: "#f59e0b", salesDivisionId: divPackaging.id })
    const catCleaning = mk("cat-cleaning", { kind: "Category", name: "Cleaning", color: "#0ea5e9", salesDivisionId: divPackaging.id })

    const subPremiumVodka = mk("sub-premium-vodka", { kind: "Subcategory", name: "Premium Vodka", parentCategoryId: catVodka.id, salesDivisionId: divSpirits.id, color: "#7c3aed" })
    const subPremiumGin = mk("sub-premium-gin", { kind: "Subcategory", name: "Premium Gin", parentCategoryId: catGin.id, salesDivisionId: divSpirits.id, color: "#8b5cf6" })
    const subBourbon = mk("sub-bourbon", { kind: "Subcategory", name: "Bourbon", parentCategoryId: catWhisky.id, salesDivisionId: divSpirits.id, color: "#6d28d9" })
    const subAgedRum = mk("sub-aged-rum", { kind: "Subcategory", name: "Aged Rum", parentCategoryId: catRum.id, salesDivisionId: divSpirits.id, color: "#a855f7" })
    const subBlanco = mk("sub-blanco", { kind: "Subcategory", name: "Blanco Tequila", parentCategoryId: catTequila.id, salesDivisionId: divSpirits.id, color: "#a21caf" })
    const subBitters = mk("sub-bitters", { kind: "Subcategory", name: "Bitters", parentCategoryId: catLiqueurs.id, salesDivisionId: divCocktails.id, color: "#be185d" })
    const subVermouth = mk("sub-vermouth", { kind: "Subcategory", name: "Vermouth", parentCategoryId: catLiqueurs.id, salesDivisionId: divCocktails.id, color: "#db2777" })
    const subSyrups = mk("sub-syrups", { kind: "Subcategory", name: "Cocktail Syrups", parentCategoryId: catLiqueurs.id, salesDivisionId: divCocktails.id, color: "#ec4899" })
    const subFreshCitrus = mk("sub-fresh-citrus", { kind: "Subcategory", name: "Fresh Citrus", parentCategoryId: catCitrus.id, salesDivisionId: divCocktails.id, color: "#facc15" })
    const subHerbsGarnish = mk("sub-herbs-garnish", { kind: "Subcategory", name: "Herbs & Garnishes", parentCategoryId: catCitrus.id, salesDivisionId: divCocktails.id, color: "#84cc16" })
    const subTonicBtl = mk("sub-tonic-btl", { kind: "Subcategory", name: "Tonic Bottles", parentCategoryId: catTonic.id, salesDivisionId: divMixers.id, color: "#0ea5e9" })
    const subSoda = mk("sub-soda", { kind: "Subcategory", name: "Soda Water", parentCategoryId: catTonic.id, salesDivisionId: divMixers.id, color: "#0284c7" })
    const subCola = mk("sub-cola", { kind: "Subcategory", name: "Cola & Lemonade", parentCategoryId: catSoft.id, salesDivisionId: divMixers.id, color: "#075985" })
    const subRocks = mk("sub-rocks", { kind: "Subcategory", name: "Rocks & Coupe", parentCategoryId: catGlassware.id, salesDivisionId: divPackaging.id, color: "#f59e0b" })
    const subSanitisers = mk("sub-sanitisers", { kind: "Subcategory", name: "Sanitisers", parentCategoryId: catCleaning.id, salesDivisionId: divPackaging.id, color: "#0ea5e9" })

    return [divSpirits, divCocktails, divMixers, divPackaging, catVodka, catGin, catWhisky, catRum, catTequila, catLiqueurs, catCitrus, catTonic, catSoft, catGlassware, catCleaning, subPremiumVodka, subPremiumGin, subBourbon, subAgedRum, subBlanco, subBitters, subVermouth, subSyrups, subFreshCitrus, subHerbsGarnish, subTonicBtl, subSoda, subCola, subRocks, subSanitisers]
  }

  // Cafe taxonomy (default). IDs are stable and referenced by buildHarbourCafeProducts.
  const divCoffee = mk("div-coffee", { kind: "SaleDivision", name: "Coffee", color: "#2563eb" })
  const divFood = mk("div-food", { kind: "SaleDivision", name: "Food", color: "#16a34a" })
  const divPackaging = mk("div-packaging", { kind: "SaleDivision", name: "Packaging", color: "#f59e0b" })
  const divCleaning = mk("div-cleaning", { kind: "SaleDivision", name: "Cleaning", color: "#0ea5e9" })

  const catBeans = mk("cat-beans", { kind: "Category", name: "Coffee Beans", color: "#1d4ed8", salesDivisionId: divCoffee.id })
  const catMilk = mk("cat-milk", { kind: "Category", name: "Milk & Alternatives", color: "#3b82f6", salesDivisionId: divCoffee.id })
  const catSyrups = mk("cat-syrups", { kind: "Category", name: "Syrups & Sweeteners", color: "#60a5fa", salesDivisionId: divCoffee.id })
  const catBakery = mk("cat-bakery", { kind: "Category", name: "Bakery", color: "#22c55e", salesDivisionId: divFood.id })
  const catBreakfast = mk("cat-breakfast", { kind: "Category", name: "Breakfast", color: "#4ade80", salesDivisionId: divFood.id })
  const catCups = mk("cat-cups", { kind: "Category", name: "Cups & Lids", color: "#f59e0b", salesDivisionId: divPackaging.id })
  const catConsumables = mk("cat-consumables", { kind: "Category", name: "Consumables", color: "#fbbf24", salesDivisionId: divPackaging.id })
  const catChemicals = mk("cat-chemicals", { kind: "Category", name: "Chemicals", color: "#0ea5e9", salesDivisionId: divCleaning.id })

  const subEspresso = mk("sub-espresso", { kind: "Subcategory", name: "Espresso Blend", parentCategoryId: catBeans.id, salesDivisionId: divCoffee.id, color: "#1e40af" })
  const subDecaf = mk("sub-decaf", { kind: "Subcategory", name: "Decaf", parentCategoryId: catBeans.id, salesDivisionId: divCoffee.id, color: "#1e3a8a" })
  const subDairy = mk("sub-dairy", { kind: "Subcategory", name: "Dairy Milk", parentCategoryId: catMilk.id, salesDivisionId: divCoffee.id, color: "#2563eb" })
  const subAltMilk = mk("sub-altmilk", { kind: "Subcategory", name: "Alt Milks", parentCategoryId: catMilk.id, salesDivisionId: divCoffee.id, color: "#3b82f6" })
  const subFlavours = mk("sub-flavours", { kind: "Subcategory", name: "Flavoured Syrups", parentCategoryId: catSyrups.id, salesDivisionId: divCoffee.id, color: "#60a5fa" })
  const subPastries = mk("sub-pastries", { kind: "Subcategory", name: "Pastries", parentCategoryId: catBakery.id, salesDivisionId: divFood.id, color: "#22c55e" })
  const subBread = mk("sub-bread", { kind: "Subcategory", name: "Bread", parentCategoryId: catBakery.id, salesDivisionId: divFood.id, color: "#16a34a" })
  const subHotBreakfast = mk("sub-hotbreakfast", { kind: "Subcategory", name: "Hot Breakfast", parentCategoryId: catBreakfast.id, salesDivisionId: divFood.id, color: "#4ade80" })
  const subColdBreakfast = mk("sub-coldbreakfast", { kind: "Subcategory", name: "Cold Breakfast", parentCategoryId: catBreakfast.id, salesDivisionId: divFood.id, color: "#86efac" })
  const subHotCups = mk("sub-hotcups", { kind: "Subcategory", name: "Hot Cups", parentCategoryId: catCups.id, salesDivisionId: divPackaging.id, color: "#f59e0b" })
  const subColdCups = mk("sub-coldcups", { kind: "Subcategory", name: "Cold Cups", parentCategoryId: catCups.id, salesDivisionId: divPackaging.id, color: "#fbbf24" })
  const subNapkins = mk("sub-napkins", { kind: "Subcategory", name: "Napkins", parentCategoryId: catConsumables.id, salesDivisionId: divPackaging.id, color: "#fde68a" })
  const subSanitisers = mk("sub-sanitisers", { kind: "Subcategory", name: "Sanitisers", parentCategoryId: catChemicals.id, salesDivisionId: divCleaning.id, color: "#0ea5e9" })

  return [
    divCoffee,
    divFood,
    divPackaging,
    divCleaning,
    catBeans,
    catMilk,
    catSyrups,
    catBakery,
    catBreakfast,
    catCups,
    catConsumables,
    catChemicals,
    subEspresso,
    subDecaf,
    subDairy,
    subAltMilk,
    subFlavours,
    subPastries,
    subBread,
    subHotBreakfast,
    subColdBreakfast,
    subHotCups,
    subColdCups,
    subNapkins,
    subSanitisers,
  ]
}

const buildHarbourCafeSuppliers = (siteId: string) => {
  const stamp = now()
  const mk = (idSuffix: string, props: Record<string, any>) => ({
    id: `${siteId}-supplier-${idSuffix}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: siteId,
    status: "active",
    created_at: stamp - DAY_MS * 40,
    updated_at: stamp - DAY_MS,
    ...props,
  })

  return [
    mk("roaster", {
      name: "Harbour Roasters",
      category: "Coffee Roaster",
      email: "orders@harbourroasters.demo",
      phone: "+44 20 7000 5101",
      leadTimeDays: 2,
    }),
    mk("dairy", {
      name: "Coastal Dairy Co",
      category: "Dairy & Alt Milk",
      email: "trade@coastaldairy.demo",
      phone: "+44 20 7000 5102",
      leadTimeDays: 1,
    }),
    mk("bakery", {
      name: "Laneway Bakery",
      category: "Bakery",
      email: "hello@lanewaybakery.demo",
      phone: "+44 20 7000 5103",
      leadTimeDays: 1,
    }),
    mk("wholesale", {
      name: "Harbour Wholesale",
      category: "Food & Packaging Wholesale",
      email: "orders@harbourwholesale.demo",
      phone: "+44 20 7000 5104",
      leadTimeDays: 2,
    }),
    mk("cleaning", {
      name: "Northlight Hygiene",
      category: "Cleaning & Hygiene",
      email: "support@northlighthygiene.demo",
      phone: "+44 20 7000 5105",
      leadTimeDays: 3,
    }),
  ]
}

const buildHarbourCafeProducts = (siteId: string) => {
  const stamp = now()

  const measures = {
    each: `${siteId}-measure-each`,
    g: `${siteId}-measure-g`,
    kg: `${siteId}-measure-kg`,
    ml: `${siteId}-measure-ml`,
    l: `${siteId}-measure-l`,
    shot: `${siteId}-measure-shot`,
    tsp: `${siteId}-measure-tsp`,
  } as const

  const taxonomy = {
    divCoffee: `${siteId}-cat-div-coffee`,
    divFood: `${siteId}-cat-div-food`,
    divPackaging: `${siteId}-cat-div-packaging`,
    divCleaning: `${siteId}-cat-div-cleaning`,
    catBeans: `${siteId}-cat-cat-beans`,
    catMilk: `${siteId}-cat-cat-milk`,
    catSyrups: `${siteId}-cat-cat-syrups`,
    catBakery: `${siteId}-cat-cat-bakery`,
    catBreakfast: `${siteId}-cat-cat-breakfast`,
    catCups: `${siteId}-cat-cat-cups`,
    catConsumables: `${siteId}-cat-cat-consumables`,
    catChemicals: `${siteId}-cat-cat-chemicals`,
    subEspresso: `${siteId}-cat-sub-espresso`,
    subDecaf: `${siteId}-cat-sub-decaf`,
    subDairy: `${siteId}-cat-sub-dairy`,
    subAltMilk: `${siteId}-cat-sub-altmilk`,
    subFlavours: `${siteId}-cat-sub-flavours`,
    subPastries: `${siteId}-cat-sub-pastries`,
    subColdBreakfast: `${siteId}-cat-sub-coldbreakfast`,
    subHotCups: `${siteId}-cat-sub-hotcups`,
    subNapkins: `${siteId}-cat-sub-napkins`,
    subSanitisers: `${siteId}-cat-sub-sanitisers`,
  } as const

  const suppliers = {
    roaster: `${siteId}-supplier-roaster`,
    dairy: `${siteId}-supplier-dairy`,
    bakery: `${siteId}-supplier-bakery`,
    wholesale: `${siteId}-supplier-wholesale`,
    cleaning: `${siteId}-supplier-cleaning`,
  } as const

  const mk = (idSuffix: string, props: Record<string, any>) => ({
    id: `${siteId}-product-${idSuffix}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: siteId,
    created_at: stamp - DAY_MS * 25,
    updated_at: stamp,
    active: true,
    featured: false,
    predictedStock: 0,
    // Provide some wastage so the "Wastage" series renders in demo dashboards.
    // Units are not important for the dashboard; it's treated as a cost/value proxy.
    wastage:
      String(props?.type || "") === "inventory"
        ? 0
        : Math.round((0.5 + ((idSuffix.length * 7) % 9) / 10) * 10) / 10,
    ...props,
  })

  // Ingredients / inventory products
  const espressoBeans = mk("espresso-beans-1kg", {
    name: "Espresso Beans (1kg)",
    type: "inventory",
    salesDivisionId: taxonomy.divCoffee,
    categoryId: taxonomy.catBeans,
    subcategoryId: taxonomy.subEspresso,
    sku: "HC-BEANS-ESP-1KG",
    purchasePrice: 18.5,
    salesPrice: 0,
    purchase: { price: 18.5, measure: measures.kg, quantity: 1, supplierId: suppliers.roaster, defaultMeasure: measures.kg, units: [{ measure: measures.kg, price: 18.5, supplierId: suppliers.roaster, quantity: 1 }] },
    sale: { price: 0, measure: measures.g, quantity: 1, supplierId: suppliers.roaster, defaultMeasure: measures.g, units: [{ measure: measures.g, price: 0 }] },
  })

  const wholeMilk = mk("whole-milk-2l", {
    name: "Whole Milk (2L)",
    type: "inventory",
    salesDivisionId: taxonomy.divCoffee,
    categoryId: taxonomy.catMilk,
    subcategoryId: taxonomy.subDairy,
    sku: "HC-MLK-WHOLE-2L",
    purchasePrice: 2.9,
    salesPrice: 0,
    purchase: { price: 2.9, measure: measures.l, quantity: 2, supplierId: suppliers.dairy, defaultMeasure: measures.l, units: [{ measure: measures.l, price: 2.9, supplierId: suppliers.dairy, quantity: 2 }] },
    sale: { price: 0, measure: measures.ml, quantity: 1, supplierId: suppliers.dairy, defaultMeasure: measures.ml, units: [{ measure: measures.ml, price: 0 }] },
  })

  const vanillaSyrup = mk("vanilla-syrup-1l", {
    name: "Vanilla Syrup (1L)",
    type: "inventory",
    salesDivisionId: taxonomy.divCoffee,
    categoryId: taxonomy.catSyrups,
    subcategoryId: taxonomy.subFlavours,
    sku: "HC-SYR-VAN-1L",
    purchasePrice: 7.9,
    salesPrice: 0,
    purchase: { price: 7.9, measure: measures.l, quantity: 1, supplierId: suppliers.wholesale, defaultMeasure: measures.l, units: [{ measure: measures.l, price: 7.9, supplierId: suppliers.wholesale, quantity: 1 }] },
    sale: { price: 0, measure: measures.ml, quantity: 1, supplierId: suppliers.wholesale, defaultMeasure: measures.ml, units: [{ measure: measures.ml, price: 0 }] },
  })

  // Packaging
  const hotCup12 = mk("hot-cup-12oz", {
    name: "Hot Cup 12oz (50)",
    type: "inventory",
    salesDivisionId: taxonomy.divPackaging,
    categoryId: taxonomy.catCups,
    subcategoryId: taxonomy.subHotCups,
    sku: "HC-CUP-HOT-12OZ-50",
    purchasePrice: 6.5,
    salesPrice: 0,
    purchase: { price: 6.5, measure: measures.each, quantity: 50, supplierId: suppliers.wholesale, defaultMeasure: measures.each, units: [{ measure: measures.each, price: 6.5, supplierId: suppliers.wholesale, quantity: 50 }] },
    sale: { price: 0, measure: measures.each, quantity: 1, supplierId: suppliers.wholesale, defaultMeasure: measures.each, units: [{ measure: measures.each, price: 0 }] },
  })
  const napkins = mk("napkins", {
    name: "Napkins (500)",
    type: "inventory",
    salesDivisionId: taxonomy.divPackaging,
    categoryId: taxonomy.catConsumables,
    subcategoryId: taxonomy.subNapkins,
    sku: "HC-NAPKIN-500",
    purchasePrice: 8.4,
    salesPrice: 0,
    purchase: { price: 8.4, measure: measures.each, quantity: 500, supplierId: suppliers.wholesale, defaultMeasure: measures.each, units: [{ measure: measures.each, price: 8.4, supplierId: suppliers.wholesale, quantity: 500 }] },
    sale: { price: 0, measure: measures.each, quantity: 1, supplierId: suppliers.wholesale, defaultMeasure: measures.each, units: [{ measure: measures.each, price: 0 }] },
  })

  // Cleaning
  const sanitiser = mk("surface-sanitiser-5l", {
    name: "Surface Sanitiser (5L)",
    type: "inventory",
    salesDivisionId: taxonomy.divCleaning,
    categoryId: taxonomy.catChemicals,
    subcategoryId: taxonomy.subSanitisers,
    sku: "HC-SAN-5L",
    purchasePrice: 14.2,
    salesPrice: 0,
    purchase: { price: 14.2, measure: measures.l, quantity: 5, supplierId: suppliers.cleaning, defaultMeasure: measures.l, units: [{ measure: measures.l, price: 14.2, supplierId: suppliers.cleaning, quantity: 5 }] },
    sale: { price: 0, measure: measures.ml, quantity: 1, supplierId: suppliers.cleaning, defaultMeasure: measures.ml, units: [{ measure: measures.ml, price: 0 }] },
  })

  // Bakery inventory
  const croissant = mk("croissant", {
    name: "Butter Croissant",
    type: "inventory",
    salesDivisionId: taxonomy.divFood,
    categoryId: taxonomy.catBakery,
    subcategoryId: taxonomy.subPastries,
    sku: "HC-BAK-CROISS",
    purchasePrice: 1.15,
    salesPrice: 3.1,
    purchase: { price: 1.15, measure: measures.each, quantity: 1, supplierId: suppliers.bakery, defaultMeasure: measures.each, units: [{ measure: measures.each, price: 1.15, supplierId: suppliers.bakery, quantity: 1 }] },
    sale: { price: 3.1, measure: measures.each, quantity: 1, supplierId: suppliers.bakery, defaultMeasure: measures.each, units: [{ measure: measures.each, price: 3.1, quantity: 1 }] },
  })

  // Recipe products
  const espressoShot = mk("espresso-shot", {
    name: "Espresso Shot",
    type: "recipe",
    salesDivisionId: taxonomy.divCoffee,
    categoryId: taxonomy.catBeans,
    subcategoryId: taxonomy.subEspresso,
    sku: "HC-RECIPE-ESP-SHOT",
    purchasePrice: 0,
    salesPrice: 2.2,
    purchase: { price: 0, measure: measures.each, quantity: 1, supplierId: suppliers.roaster, defaultMeasure: measures.each, units: [{ measure: measures.each, price: 0, quantity: 1 }] },
    sale: {
      price: 2.2,
      measure: measures.shot,
      quantity: 1,
      supplierId: suppliers.roaster,
      defaultMeasure: measures.shot,
      units: [
        {
          measure: measures.shot,
          price: 2.2,
          quantity: 1,
          recipe: {
            ingredients: [{ type: "product", itemId: espressoBeans.id, measure: measures.g, quantity: 18 }],
            instructions: "Grind and pull a standard espresso shot.",
            prepTime: 1,
            cookTime: 0,
            servings: 1,
            difficulty: "easy",
          },
        },
      ],
    },
  })

  const flatWhite = mk("flat-white", {
    name: "Flat White",
    type: "recipe",
    salesDivisionId: taxonomy.divCoffee,
    categoryId: taxonomy.catMilk,
    subcategoryId: taxonomy.subDairy,
    sku: "HC-RECIPE-FLATWHITE",
    purchasePrice: 0,
    salesPrice: 3.4,
    purchase: { price: 0, measure: measures.each, quantity: 1, supplierId: suppliers.dairy, defaultMeasure: measures.each, units: [{ measure: measures.each, price: 0, quantity: 1 }] },
    sale: {
      price: 3.4,
      measure: measures.each,
      quantity: 1,
      supplierId: suppliers.dairy,
      defaultMeasure: measures.each,
      units: [
        {
          measure: measures.each,
          price: 3.4,
          quantity: 1,
          recipe: {
            ingredients: [
              { type: "product", itemId: espressoShot.id, measure: measures.shot, quantity: 2 },
              { type: "product", itemId: wholeMilk.id, measure: measures.ml, quantity: 160 },
              { type: "product", itemId: hotCup12.id, measure: measures.each, quantity: 1 },
            ],
            instructions: "Pull espresso, steam milk, pour microfoam.",
            prepTime: 2,
            cookTime: 0,
            servings: 1,
            difficulty: "medium",
          },
        },
      ],
    },
  })

  const vanillaLatte = mk("vanilla-latte", {
    name: "Vanilla Latte",
    type: "recipe",
    salesDivisionId: taxonomy.divCoffee,
    categoryId: taxonomy.catSyrups,
    subcategoryId: taxonomy.subFlavours,
    sku: "HC-RECIPE-VANLATTE",
    purchasePrice: 0,
    salesPrice: 3.9,
    purchase: { price: 0, measure: measures.each, quantity: 1, supplierId: suppliers.wholesale, defaultMeasure: measures.each, units: [{ measure: measures.each, price: 0, quantity: 1 }] },
    sale: {
      price: 3.9,
      measure: measures.each,
      quantity: 1,
      supplierId: suppliers.wholesale,
      defaultMeasure: measures.each,
      units: [
        {
          measure: measures.each,
          price: 3.9,
          quantity: 1,
          recipe: {
            ingredients: [
              { type: "product", itemId: espressoShot.id, measure: measures.shot, quantity: 2 },
              { type: "product", itemId: wholeMilk.id, measure: measures.ml, quantity: 220 },
              { type: "product", itemId: vanillaSyrup.id, measure: measures.tsp, quantity: 2 },
              { type: "product", itemId: hotCup12.id, measure: measures.each, quantity: 1 },
            ],
            instructions: "Add syrup, pull espresso, steam milk and combine.",
            prepTime: 2,
            cookTime: 0,
            servings: 1,
            difficulty: "medium",
          },
        },
      ],
    },
  })

  // A handful of additional realistic inventory items so the catalogue still feels populated
  // without overwhelming the demo. Previously padded with 60 placeholder rows.
  const oatMilk = mk("oat-milk-1l", {
    name: "Oat Milk (1L)",
    type: "inventory",
    salesDivisionId: taxonomy.divCoffee,
    categoryId: taxonomy.catMilk,
    subcategoryId: taxonomy.subAltMilk,
    sku: "HC-MLK-OAT-1L",
    purchasePrice: 2.1,
    salesPrice: 0,
    purchase: { price: 2.1, measure: measures.l, quantity: 1, supplierId: suppliers.dairy, defaultMeasure: measures.l, units: [{ measure: measures.l, price: 2.1, supplierId: suppliers.dairy, quantity: 1 }] },
    sale: { price: 0, measure: measures.ml, quantity: 1, supplierId: suppliers.dairy, defaultMeasure: measures.ml, units: [{ measure: measures.ml, price: 0 }] },
  })
  const caramelSyrup = mk("caramel-syrup-1l", {
    name: "Caramel Syrup (1L)",
    type: "inventory",
    salesDivisionId: taxonomy.divCoffee,
    categoryId: taxonomy.catSyrups,
    subcategoryId: taxonomy.subFlavours,
    sku: "HC-SYR-CAR-1L",
    purchasePrice: 7.6,
    salesPrice: 0,
    purchase: { price: 7.6, measure: measures.l, quantity: 1, supplierId: suppliers.wholesale, defaultMeasure: measures.l, units: [{ measure: measures.l, price: 7.6, supplierId: suppliers.wholesale, quantity: 1 }] },
    sale: { price: 0, measure: measures.ml, quantity: 1, supplierId: suppliers.wholesale, defaultMeasure: measures.ml, units: [{ measure: measures.ml, price: 0 }] },
  })
  const blueberryMuffin = mk("blueberry-muffin", {
    name: "Blueberry Muffin",
    type: "inventory",
    salesDivisionId: taxonomy.divFood,
    categoryId: taxonomy.catBakery,
    subcategoryId: taxonomy.subPastries,
    sku: "HC-BAK-MUFFIN",
    purchasePrice: 0.95,
    salesPrice: 2.8,
    purchase: { price: 0.95, measure: measures.each, quantity: 1, supplierId: suppliers.bakery, defaultMeasure: measures.each, units: [{ measure: measures.each, price: 0.95, supplierId: suppliers.bakery, quantity: 1 }] },
    sale: { price: 2.8, measure: measures.each, quantity: 1, supplierId: suppliers.bakery, defaultMeasure: measures.each, units: [{ measure: measures.each, price: 2.8, quantity: 1 }] },
  })
  const americano = mk("americano", {
    name: "Americano",
    type: "recipe",
    salesDivisionId: taxonomy.divCoffee,
    categoryId: taxonomy.catBeans,
    subcategoryId: taxonomy.subEspresso,
    sku: "HC-RECIPE-AMERICANO",
    purchasePrice: 0,
    salesPrice: 2.9,
    purchase: { price: 0, measure: measures.each, quantity: 1, supplierId: suppliers.roaster, defaultMeasure: measures.each, units: [{ measure: measures.each, price: 0, quantity: 1 }] },
    sale: {
      price: 2.9, measure: measures.each, quantity: 1, supplierId: suppliers.roaster, defaultMeasure: measures.each,
      units: [{ measure: measures.each, price: 2.9, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: espressoShot.id, measure: measures.shot, quantity: 2 }, { type: "product", itemId: hotCup12.id, measure: measures.each, quantity: 1 }], instructions: "Pull espresso, top with hot water.", prepTime: 1, cookTime: 0, servings: 1, difficulty: "easy" } }],
    },
  })
  const cappuccino = mk("cappuccino", {
    name: "Cappuccino",
    type: "recipe",
    salesDivisionId: taxonomy.divCoffee,
    categoryId: taxonomy.catMilk,
    subcategoryId: taxonomy.subDairy,
    sku: "HC-RECIPE-CAPP",
    purchasePrice: 0,
    salesPrice: 3.5,
    purchase: { price: 0, measure: measures.each, quantity: 1, supplierId: suppliers.dairy, defaultMeasure: measures.each, units: [{ measure: measures.each, price: 0, quantity: 1 }] },
    sale: {
      price: 3.5, measure: measures.each, quantity: 1, supplierId: suppliers.dairy, defaultMeasure: measures.each,
      units: [{ measure: measures.each, price: 3.5, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: espressoShot.id, measure: measures.shot, quantity: 2 }, { type: "product", itemId: wholeMilk.id, measure: measures.ml, quantity: 150 }, { type: "product", itemId: hotCup12.id, measure: measures.each, quantity: 1 }], instructions: "Pull espresso, steam milk with thicker foam.", prepTime: 2, cookTime: 0, servings: 1, difficulty: "medium" } }],
    },
  })

  return [espressoBeans, wholeMilk, oatMilk, vanillaSyrup, caramelSyrup, hotCup12, napkins, sanitiser, croissant, blueberryMuffin, espressoShot, flatWhite, vanillaLatte, americano, cappuccino]
}

const buildHarbourCafeStockCounts = (siteId: string, products: any[], suppliers: any[]) => {
  const stamp = now()
  const measureEach = `${siteId}-measure-each`
  const measureKg = `${siteId}-measure-kg`
  const measureL = `${siteId}-measure-l`

  const pick = (suffix: string) => (products || []).find((p) => String(p?.id || "").endsWith(suffix))
  const beans = pick("espresso-beans-1kg")
  const milk = pick("whole-milk-2l")
  const syrup = pick("vanilla-syrup-1l")
  const cups = pick("hot-cup-12oz")
  const pastry = pick("croissant")

  const supplierId = String(suppliers?.[0]?.id || `${siteId}-supplier-wholesale`)

  const base = [
    beans ? { productId: beans.id, id: beans.id, productName: beans.name, measureId: measureKg, countedTotal: 7 } : null,
    milk ? { productId: milk.id, id: milk.id, productName: milk.name, measureId: measureL, countedTotal: 9 } : null,
    syrup ? { productId: syrup.id, id: syrup.id, productName: syrup.name, measureId: measureL, countedTotal: 3 } : null,
    cups ? { productId: cups.id, id: cups.id, productName: cups.name, measureId: measureEach, countedTotal: 22 } : null,
    pastry ? { productId: pastry.id, id: pastry.id, productName: pastry.name, measureId: measureEach, countedTotal: 18 } : null,
  ].filter(Boolean) as any[]

  // Add a few more deterministic items so the counts page is non-trivial.
  const extras = (products || [])
    .filter((p) => String(p?.type || "") === "inventory")
    .slice(0, 12)
    .map((p: any, idx: number) => ({
      productId: p.id,
      id: p.id,
      productName: p.name,
      measureId: measureEach,
      countedTotal: 10 + (idx % 7),
    }))

  const items = [...base, ...extras].slice(0, 20)

  // Provide multiple historical counts so dashboards and reports have real trends.
  const dayOffsets = [29, 22, 15, 8, 1]
  return dayOffsets.map((dOff, idx) => {
    const when = stamp - dOff * DAY_MS
    const date = new Date(when).toISOString()
    const jitter = (n: number) => Math.max(0, Math.round(n + (idx % 2 === 0 ? 1 : -1) * (idx % 3)))
    const itemsJittered = items.map((it: any, i: number) => ({
      ...it,
      countedTotal: jitter(Number(it.countedTotal || 0) + (i % 3 === 0 ? idx : 0)),
    }))
    return {
      id: `${siteId}-stock-count-${Math.floor(when / DAY_MS)}`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: siteId,
      supplier_id: supplierId,
      supplierId,
      status: "submitted",
      dateUK: new Date(when).toLocaleDateString("en-GB"),
      date,
      created_at: when,
      updated_at: when,
      items: itemsJittered,
    }
  })
}

const buildHarbourCafePurchases = (siteId: string, suppliers: any[], products: any[] = []) => {
  const stamp = now()
  const supA = suppliers?.[0] || { id: `${siteId}-supplier-roaster`, name: "Harbour Roasters" }
  const supB = suppliers?.[3] || { id: `${siteId}-supplier-wholesale`, name: "Harbour Wholesale" }
  const supC = suppliers?.[5] || suppliers?.[2] || { id: `${siteId}-supplier-bakery`, name: "Dockside Bakery" }

  const purchaseProducts = (products || []).filter((product: any) => String(product?.type || "") === "inventory")
  const measureNameById: Record<string, string> = {
    [`${siteId}-measure-each`]: "Each",
    [`${siteId}-measure-g`]: "Gram",
    [`${siteId}-measure-ml`]: "Millilitre",
    [`${siteId}-measure-kg`]: "Kilogram",
    [`${siteId}-measure-l`]: "Litre",
    [`${siteId}-measure-tsp`]: "Teaspoon",
    [`${siteId}-measure-tbsp`]: "Tablespoon",
    [`${siteId}-measure-cup`]: "Cup",
    [`${siteId}-measure-shot`]: "Shot",
    [`${siteId}-measure-pint`]: "Pint",
    [`${siteId}-measure-halfpint`]: "Half Pint",
    [`${siteId}-measure-bottle`]: "Bottle",
    [`${siteId}-measure-keg50`]: "Keg (50L)",
    [`${siteId}-measure-case`]: "Case",
    [`${siteId}-measure-jigger`]: "Jigger",
    [`${siteId}-measure-dash`]: "Dash",
    [`${siteId}-measure-portion`]: "Portion",
    [`${siteId}-measure-case12`]: "Case (12)",
  }

  const buildItems = (purchaseId: string, sup: any, targetTotal: number, seed: number, targetCount: number) => {
    const supplierProducts = purchaseProducts.filter((product: any) => {
      const units = Array.isArray(product?.purchase?.units) ? product.purchase.units : []
      return String(product?.purchase?.supplierId || product?.purchase?.defaultSupplier || units[0]?.supplierId || "") === String(sup.id)
    })
    const candidates = supplierProducts.length > 0 ? supplierProducts : purchaseProducts
    const selected = candidates.slice(seed % Math.max(candidates.length, 1)).concat(candidates).slice(0, Math.max(1, targetCount))
    const baseItems = selected.map((product: any, index: number) => {
      const units = Array.isArray(product?.purchase?.units) ? product.purchase.units : []
      const unit = units.find((entry: any) => String(entry?.supplierId || sup.id) === String(sup.id)) || units[0] || {}
      const measureId = String(unit.measure || product?.purchase?.defaultMeasure || product?.purchase?.measure || `${siteId}-measure-each`)
      const quantity = 2 + ((seed + index) % 5)
      const unitPrice = Number(unit.price ?? product?.purchase?.price ?? product?.purchasePrice ?? 1) || 1
      return {
        id: `${purchaseId}-item-${index + 1}`,
        itemID: product.id,
        productId: product.id,
        name: product.name,
        productName: product.name,
        supplierId: sup.id,
        measureId,
        measureName: measureNameById[measureId] || measureId.split("-").pop() || "Each",
        quantity,
        unitPrice,
        totalPrice: quantity * unitPrice,
        taxPercent: Number(unit.taxPercent ?? product?.purchase?.taxPercent ?? product?.taxPercent ?? 20) || 20,
        salesDivisionId: product.salesDivisionId || "",
        categoryId: product.categoryId || "",
        subcategoryId: product.subcategoryId || "",
        type: product.type || "",
      }
    })
    const subtotal = baseItems.reduce((sum: number, item: any) => sum + item.totalPrice, 0)
    const multiplier = subtotal > 0 ? targetTotal / subtotal : 1
    return baseItems.map((item: any) => {
      const totalPrice = Math.round(item.totalPrice * multiplier * 100) / 100
      const unitPrice = Math.round((totalPrice / Math.max(Number(item.quantity || 1), 1)) * 100) / 100
      const taxAmount = Math.round(((totalPrice * item.taxPercent) / (100 + item.taxPercent)) * 100) / 100
      return {
        ...item,
        unitPrice,
        totalPrice,
        taxAmount,
        priceExcludingVAT: Math.round((totalPrice - taxAmount) * 100) / 100,
      }
    })
  }

  const mk = (i: number, sup: any, daysAgo: number, total: number, status: string) => {
    const when = stamp - daysAgo * DAY_MS
    const itemCount = 4 + (i % 6)
    const purchaseId = `${siteId}-purchase-${i}`
    const items = buildItems(purchaseId, sup, total, i, itemCount)
    return {
      id: purchaseId,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: siteId,
      supplier_id: sup.id,
      supplierId: sup.id,
      supplier_name: sup.name,
      supplierName: sup.name,
      status,
      dateUK: new Date(when).toLocaleDateString("en-GB"),
      orderDate: new Date(when).toISOString(),
      expected_delivery: new Date(when + 2 * DAY_MS).toISOString(),
      invoiceNumber: `HC-INV-${String(i).padStart(4, "0")}`,
      totalAmount: total,
      totalValue: total,
      total_value: total,
      total_amount: total,
      itemCount: items.length,
      item_count: items.length,
      notes: "Demo purchase order.",
      createdAt: new Date(when).toISOString(),
      updatedAt: new Date(when).toISOString(),
      created_at: when,
      updated_at: when,
      items,
    }
  }

  // A richer set so supplier tables + trend widgets have meaningful data.
  return [
    mk(1, supA, 3, 185.2, "received"),
    mk(2, supB, 7, 96.7, "received"),
    mk(3, supC, 10, 74.4, "received"),
    mk(4, supA, 14, 212.6, "received"),
    mk(5, supB, 18, 121.9, "received"),
    mk(6, supC, 21, 63.2, "received"),
    mk(7, supA, 25, 198.4, "received"),
    mk(8, supB, 29, 109.1, "received"),
    mk(9, supC, 33, 58.9, "received"),
    mk(10, supA, 37, 241.7, "received"),
    mk(11, supB, 41, 134.5, "received"),
    mk(12, supA, 2, 96.3, "ordered"),
    mk(13, supB, 1, 52.8, "draft"),
  ]
}

const buildHarbourCafeStockSales = (siteId: string, products: any[]) => {
  const stamp = now()
  const rows: any[] = []
  const saleProducts = (products || []).filter((p: any) => String(p?.type || "") !== "inventory").slice(0, 12)
  const measureEach = `${siteId}-measure-each`

  for (let dayAgo = 30; dayAgo >= 0; dayAgo--) {
    const dayBase = stamp - dayAgo * DAY_MS
    for (let i = 0; i < saleProducts.length; i++) {
      const p = saleProducts[i]
      const qty = Math.max(0, Math.round(6 + (i % 4) * 3 + ((30 - dayAgo) % 5)))
      if (qty === 0) continue
      const price = Number(p?.sale?.price ?? p?.salesPrice ?? p?.sellingPrice ?? 0) || 0
      rows.push({
        id: `${siteId}-sale-${dayAgo}-${i}`,
        company_id: ADMIN_DEMO_COMPANY_ID,
        site_id: siteId,
        productId: p.id,
        itemID: p.id,
        measureId: String(p?.sale?.defaultMeasure || p?.sale?.measure || measureEach),
        quantity: qty,
        salePrice: price,
        totalValue: price * qty,
        created_at: dayBase,
        updated_at: dayBase,
        createdAt: iso(dayBase),
        updatedAt: iso(dayBase),
        date: iso(dayBase),
      })
    }
  }
  return rows
}

const buildVenueParLevels = (siteId: string, products: any[]) => {
  const stamp = now()
  const inventory = (products || []).filter((p: any) => String(p?.type || "") === "inventory").slice(0, 6)
  return inventory.map((product: any, idx: number) => {
    const min = 4 + (idx % 4) * 2
    const max = min + 8 + (idx % 3) * 2
    return {
      id: `${siteId}-par-${idx + 1}`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: siteId,
      productId: product?.id,
      product_id: product?.id,
      productName: product?.name,
      min,
      max,
      reorderPoint: min,
      reorderQuantity: Math.max(1, Math.floor((max - min) * 0.8)),
      active: true,
      created_at: stamp - DAY_MS * 20,
      updated_at: stamp - DAY_MS,
    }
  })
}

const buildVenueParLevelProfiles = (siteId: string, products: any[]) => {
  const stamp = now()
  const inventory = (products || []).filter((p: any) => String(p?.type || "") === "inventory").slice(0, 12)
  const parLevels = inventory.reduce((acc: Record<string, { parLevel: number; measureId: string; lowStockValue: number }>, product: any, idx: number) => {
    const parLevel = 8 + (idx % 5) * 3
    const measureId = String(product?.purchase?.defaultMeasure || product?.purchase?.measure || `${siteId}-measure-each`)
    acc[String(product?.id || `${siteId}-product-${idx + 1}`)] = {
      parLevel,
      measureId,
      lowStockValue: Math.max(1, Math.floor(parLevel * 0.45)),
    }
    return acc
  }, {})

  return [
    {
      id: `${siteId}-par-profile-standard`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: siteId,
      name: "Standard Par Levels",
      description: "Default demo par levels for daily stock replenishment.",
      parType: "Standard",
      parLevels,
      isActive: true,
      isDefault: true,
      createdAt: iso(stamp - DAY_MS * 20),
      updatedAt: iso(stamp - DAY_MS),
      created_at: stamp - DAY_MS * 20,
      updated_at: stamp - DAY_MS,
    },
  ]
}

// =====================================================================
// Fox & Lantern Pub - suppliers + product catalogue
// =====================================================================
const buildFoxLanternPubSuppliers = (siteId: string) => {
  const stamp = now()
  const mk = (idSuffix: string, props: Record<string, any>) => ({
    id: `${siteId}-supplier-${idSuffix}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: siteId,
    status: "active",
    created_at: stamp - DAY_MS * 40,
    updated_at: stamp - DAY_MS,
    ...props,
  })
  return [
    mk("brewery", { name: "Lantern Cask Brewery", category: "Cask Ale Brewery", email: "trade@lanternbrewery.demo", phone: "+44 20 7000 5201", leadTimeDays: 3 }),
    mk("kegs", { name: "Northern Keg Co", category: "Lager & Cider Kegs", email: "orders@northernkeg.demo", phone: "+44 20 7000 5202", leadTimeDays: 2 }),
    mk("spirits", { name: "City Spirits Wholesale", category: "Spirits & Wine", email: "sales@cityspirits.demo", phone: "+44 20 7000 5203", leadTimeDays: 2 }),
    mk("foodservice", { name: "Pub Kitchen Supplies", category: "Frozen & Chilled Food", email: "kitchen@pubsupplies.demo", phone: "+44 20 7000 5204", leadTimeDays: 2 }),
    mk("snacks", { name: "Tavern Snacks Direct", category: "Bar Snacks", email: "orders@tavernsnacks.demo", phone: "+44 20 7000 5205", leadTimeDays: 4 }),
  ]
}

const buildFoxLanternPubProducts = (siteId: string) => {
  const stamp = now()
  const m = {
    each: `${siteId}-measure-each`,
    g: `${siteId}-measure-g`,
    kg: `${siteId}-measure-kg`,
    ml: `${siteId}-measure-ml`,
    l: `${siteId}-measure-l`,
    pint: `${siteId}-measure-pint`,
    bottle: `${siteId}-measure-bottle`,
    keg50: `${siteId}-measure-keg50`,
    case: `${siteId}-measure-case`,
    shot: `${siteId}-measure-shot`,
  } as const
  const tx = {
    divDraft: `${siteId}-cat-div-draft`,
    divSpirits: `${siteId}-cat-div-spirits`,
    divFood: `${siteId}-cat-div-food`,
    divPackaging: `${siteId}-cat-div-packaging`,
    catCask: `${siteId}-cat-cat-cask`,
    catKeg: `${siteId}-cat-cat-keg`,
    catSpirits: `${siteId}-cat-cat-spirits`,
    catWine: `${siteId}-cat-cat-wine`,
    catMixers: `${siteId}-cat-cat-mixers`,
    catMains: `${siteId}-cat-cat-mains`,
    catSnacks: `${siteId}-cat-cat-snacks`,
    catConsumables: `${siteId}-cat-cat-consumables`,
    subAle: `${siteId}-cat-sub-ale`,
    subLager: `${siteId}-cat-sub-lager`,
    subCider: `${siteId}-cat-sub-cider`,
    subVodka: `${siteId}-cat-sub-vodka`,
    subGin: `${siteId}-cat-sub-gin`,
    subWhisky: `${siteId}-cat-sub-whisky`,
    subRed: `${siteId}-cat-sub-red`,
    subWhite: `${siteId}-cat-sub-white`,
    subSoft: `${siteId}-cat-sub-soft`,
    subTonic: `${siteId}-cat-sub-tonic`,
    subBurger: `${siteId}-cat-sub-burger`,
    subRoast: `${siteId}-cat-sub-roast`,
    subCrisps: `${siteId}-cat-sub-crisps`,
    subGlassware: `${siteId}-cat-sub-glassware`,
  } as const
  const s = {
    brewery: `${siteId}-supplier-brewery`,
    kegs: `${siteId}-supplier-kegs`,
    spirits: `${siteId}-supplier-spirits`,
    foodservice: `${siteId}-supplier-foodservice`,
    snacks: `${siteId}-supplier-snacks`,
  } as const
  const mk = (idSuffix: string, props: Record<string, any>) => ({
    id: `${siteId}-product-${idSuffix}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: siteId,
    created_at: stamp - DAY_MS * 25,
    updated_at: stamp,
    active: true,
    featured: false,
    predictedStock: 0,
    wastage: String(props?.type || "") === "inventory" ? 0 : Math.round((0.5 + ((idSuffix.length * 7) % 9) / 10) * 10) / 10,
    ...props,
  })

  const inv = (idSuffix: string, name: string, sku: string, div: string, cat: string, sub: string, sup: string, price: number, measure: string, qty = 1): any =>
    mk(idSuffix, {
      name, type: "inventory", salesDivisionId: div, categoryId: cat, subcategoryId: sub, sku,
      purchasePrice: price, salesPrice: 0,
      purchase: { price, measure, quantity: qty, supplierId: sup, defaultMeasure: measure, units: [{ measure, price, supplierId: sup, quantity: qty }] },
      sale: { price: 0, measure: m.ml, quantity: 1, supplierId: sup, defaultMeasure: m.ml, units: [{ measure: m.ml, price: 0 }] },
    })

  const caskAle = inv("cask-ale-firkin", "Lantern Best Bitter (Firkin)", "FLP-ALE-FIRKIN", tx.divDraft, tx.catCask, tx.subAle, s.brewery, 92, m.l, 72)
  const kegLager = inv("keg-lager-50l", "Premium Lager Keg (50L)", "FLP-LAG-50L", tx.divDraft, tx.catKeg, tx.subLager, s.kegs, 118, m.keg50, 1)
  const kegCider = inv("keg-cider-50l", "Orchard Cider Keg (50L)", "FLP-CID-50L", tx.divDraft, tx.catKeg, tx.subCider, s.kegs, 124, m.keg50, 1)
  const houseRed = inv("house-red-bottle", "House Red Wine (Bottle)", "FLP-WINE-RED", tx.divSpirits, tx.catWine, tx.subRed, s.spirits, 7.5, m.bottle, 1)
  const houseWhite = inv("house-white-bottle", "House White Wine (Bottle)", "FLP-WINE-WHT", tx.divSpirits, tx.catWine, tx.subWhite, s.spirits, 7.2, m.bottle, 1)
  const vodka = inv("vodka-1l", "House Vodka (1L)", "FLP-VOD-1L", tx.divSpirits, tx.catSpirits, tx.subVodka, s.spirits, 16.5, m.l, 1)
  const gin = inv("gin-1l", "Premium Gin (1L)", "FLP-GIN-1L", tx.divSpirits, tx.catSpirits, tx.subGin, s.spirits, 22.0, m.l, 1)
  const whisky = inv("whisky-1l", "Blended Scotch Whisky (1L)", "FLP-WSK-1L", tx.divSpirits, tx.catSpirits, tx.subWhisky, s.spirits, 26.0, m.l, 1)
  const tonic = inv("tonic-case", "Premium Tonic (24 x 200ml)", "FLP-TON-CASE", tx.divSpirits, tx.catMixers, tx.subTonic, s.spirits, 18.0, m.case, 24)
  const cola = inv("cola-case", "Cola (24 x 330ml)", "FLP-COLA-CASE", tx.divSpirits, tx.catMixers, tx.subSoft, s.spirits, 14.5, m.case, 24)
  const crisps = inv("crisps-multipack", "Salted Crisps (24 pack)", "FLP-CRISP-24", tx.divFood, tx.catSnacks, tx.subCrisps, s.snacks, 9.6, m.case, 24)
  const peanuts = inv("peanuts-bag", "Dry Roasted Peanuts (1kg)", "FLP-PNUT-1KG", tx.divFood, tx.catSnacks, tx.subCrisps, s.snacks, 5.4, m.kg, 1)
  const burgers = inv("burger-pack", "Beef Burger Patty (24 x 6oz)", "FLP-BRGR-24", tx.divFood, tx.catMains, tx.subBurger, s.foodservice, 28.4, m.each, 24)
  const buns = inv("burger-buns", "Brioche Burger Buns (24)", "FLP-BUN-24", tx.divFood, tx.catMains, tx.subBurger, s.foodservice, 9.2, m.each, 24)
  const pintGlasses = inv("pint-glass-24", "Pint Glasses (24)", "FLP-GLASS-PINT", tx.divPackaging, tx.catConsumables, tx.subGlassware, s.foodservice, 32.0, m.each, 24)

  const pintLager = mk("pint-lager", {
    name: "Pint of Lager", type: "recipe",
    salesDivisionId: tx.divDraft, categoryId: tx.catKeg, subcategoryId: tx.subLager,
    sku: "FLP-RECIPE-PINT-LAGER", purchasePrice: 0, salesPrice: 5.4,
    purchase: { price: 0, measure: m.each, quantity: 1, supplierId: s.kegs, defaultMeasure: m.each, units: [{ measure: m.each, price: 0, quantity: 1 }] },
    sale: {
      price: 5.4, measure: m.pint, quantity: 1, supplierId: s.kegs, defaultMeasure: m.pint,
      units: [{ measure: m.pint, price: 5.4, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: kegLager.id, measure: m.ml, quantity: 568 }, { type: "product", itemId: pintGlasses.id, measure: m.each, quantity: 1 }], instructions: "Pour pint, two-stage head.", prepTime: 1, cookTime: 0, servings: 1, difficulty: "easy" } }],
    },
  })
  const pintAle = mk("pint-ale", {
    name: "Pint of Cask Ale", type: "recipe",
    salesDivisionId: tx.divDraft, categoryId: tx.catCask, subcategoryId: tx.subAle,
    sku: "FLP-RECIPE-PINT-ALE", purchasePrice: 0, salesPrice: 5.2,
    purchase: { price: 0, measure: m.each, quantity: 1, supplierId: s.brewery, defaultMeasure: m.each, units: [{ measure: m.each, price: 0, quantity: 1 }] },
    sale: {
      price: 5.2, measure: m.pint, quantity: 1, supplierId: s.brewery, defaultMeasure: m.pint,
      units: [{ measure: m.pint, price: 5.2, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: caskAle.id, measure: m.ml, quantity: 568 }, { type: "product", itemId: pintGlasses.id, measure: m.each, quantity: 1 }], instructions: "Hand-pull cask ale, settle head.", prepTime: 1, cookTime: 0, servings: 1, difficulty: "easy" } }],
    },
  })
  const ginTonic = mk("gin-tonic", {
    name: "Gin & Tonic", type: "recipe",
    salesDivisionId: tx.divSpirits, categoryId: tx.catSpirits, subcategoryId: tx.subGin,
    sku: "FLP-RECIPE-GT", purchasePrice: 0, salesPrice: 7.8,
    purchase: { price: 0, measure: m.each, quantity: 1, supplierId: s.spirits, defaultMeasure: m.each, units: [{ measure: m.each, price: 0, quantity: 1 }] },
    sale: {
      price: 7.8, measure: m.each, quantity: 1, supplierId: s.spirits, defaultMeasure: m.each,
      units: [{ measure: m.each, price: 7.8, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: gin.id, measure: m.shot, quantity: 1 }, { type: "product", itemId: tonic.id, measure: m.each, quantity: 1 }], instructions: "Build over ice, garnish with citrus.", prepTime: 2, cookTime: 0, servings: 1, difficulty: "easy" } }],
    },
  })
  const burgerChips = mk("burger-chips", {
    name: "Pub Burger & Chips", type: "recipe",
    salesDivisionId: tx.divFood, categoryId: tx.catMains, subcategoryId: tx.subBurger,
    sku: "FLP-RECIPE-BURGER", purchasePrice: 0, salesPrice: 14.5,
    purchase: { price: 0, measure: m.each, quantity: 1, supplierId: s.foodservice, defaultMeasure: m.each, units: [{ measure: m.each, price: 0, quantity: 1 }] },
    sale: {
      price: 14.5, measure: m.each, quantity: 1, supplierId: s.foodservice, defaultMeasure: m.each,
      units: [{ measure: m.each, price: 14.5, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: burgers.id, measure: m.each, quantity: 1 }, { type: "product", itemId: buns.id, measure: m.each, quantity: 1 }], instructions: "Grill patty 4 mins each side, assemble in bun with chips.", prepTime: 4, cookTime: 8, servings: 1, difficulty: "medium" } }],
    },
  })
  const sundayRoast = mk("sunday-roast", {
    name: "Sunday Roast", type: "recipe",
    salesDivisionId: tx.divFood, categoryId: tx.catMains, subcategoryId: tx.subRoast,
    sku: "FLP-RECIPE-ROAST", purchasePrice: 0, salesPrice: 16.5,
    purchase: { price: 0, measure: m.each, quantity: 1, supplierId: s.foodservice, defaultMeasure: m.each, units: [{ measure: m.each, price: 0, quantity: 1 }] },
    sale: {
      price: 16.5, measure: m.each, quantity: 1, supplierId: s.foodservice, defaultMeasure: m.each,
      units: [{ measure: m.each, price: 16.5, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: burgers.id, measure: m.g, quantity: 200 }], instructions: "Slow roast beef, plate with roasties, veg and Yorkshire pudding.", prepTime: 15, cookTime: 90, servings: 1, difficulty: "medium" } }],
    },
  })

  return [caskAle, kegLager, kegCider, houseRed, houseWhite, vodka, gin, whisky, tonic, cola, crisps, peanuts, burgers, buns, pintGlasses, pintLager, pintAle, ginTonic, burgerChips, sundayRoast]
}

// =====================================================================
// Oak Table Restaurant - suppliers + product catalogue
// =====================================================================
const buildOakTableRestaurantSuppliers = (siteId: string) => {
  const stamp = now()
  const mk = (idSuffix: string, props: Record<string, any>) => ({
    id: `${siteId}-supplier-${idSuffix}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: siteId,
    status: "active",
    created_at: stamp - DAY_MS * 40,
    updated_at: stamp - DAY_MS,
    ...props,
  })
  return [
    mk("butcher", { name: "Orchard Square Butchers", category: "Butcher", email: "trade@orchardbutchers.demo", phone: "+44 20 7000 5301", leadTimeDays: 1 }),
    mk("fishmonger", { name: "Northlight Fishmongers", category: "Fish & Seafood", email: "orders@northlightfish.demo", phone: "+44 20 7000 5302", leadTimeDays: 1 }),
    mk("produce", { name: "Greenfields Produce", category: "Fresh Produce", email: "sales@greenfields.demo", phone: "+44 20 7000 5303", leadTimeDays: 1 }),
    mk("drygoods", { name: "Pantry Provisions Co", category: "Dry Goods Wholesale", email: "hello@pantryprovisions.demo", phone: "+44 20 7000 5304", leadTimeDays: 3 }),
    mk("winemerchant", { name: "Old Vine Wine Merchants", category: "Wine Merchant", email: "trade@oldvinewine.demo", phone: "+44 20 7000 5305", leadTimeDays: 4 }),
  ]
}

const buildOakTableRestaurantProducts = (siteId: string) => {
  const stamp = now()
  const m = {
    each: `${siteId}-measure-each`,
    g: `${siteId}-measure-g`,
    kg: `${siteId}-measure-kg`,
    ml: `${siteId}-measure-ml`,
    l: `${siteId}-measure-l`,
    bottle: `${siteId}-measure-bottle`,
    case12: `${siteId}-measure-case12`,
    portion: `${siteId}-measure-portion`,
  } as const
  const tx = {
    divFood: `${siteId}-cat-div-food`,
    divDrinks: `${siteId}-cat-div-drinks`,
    divPackaging: `${siteId}-cat-div-packaging`,
    catProteins: `${siteId}-cat-cat-proteins`,
    catProduce: `${siteId}-cat-cat-produce`,
    catPantry: `${siteId}-cat-cat-pantry`,
    catDairy: `${siteId}-cat-cat-dairy`,
    catWine: `${siteId}-cat-cat-wine`,
    catSoft: `${siteId}-cat-cat-soft`,
    catService: `${siteId}-cat-cat-service`,
    catCleaning: `${siteId}-cat-cat-cleaning`,
    subBeef: `${siteId}-cat-sub-beef`,
    subFish: `${siteId}-cat-sub-fish`,
    subPoultry: `${siteId}-cat-sub-poultry`,
    subVeg: `${siteId}-cat-sub-veg`,
    subHerbs: `${siteId}-cat-sub-herbs`,
    subPasta: `${siteId}-cat-sub-pasta`,
    subOils: `${siteId}-cat-sub-oils`,
    subCheese: `${siteId}-cat-sub-cheese`,
    subRed: `${siteId}-cat-sub-red`,
    subWhite: `${siteId}-cat-sub-white`,
    subWater: `${siteId}-cat-sub-water`,
    subNapery: `${siteId}-cat-sub-napery`,
    subSanitisers: `${siteId}-cat-sub-sanitisers`,
  } as const
  const s = {
    butcher: `${siteId}-supplier-butcher`,
    fishmonger: `${siteId}-supplier-fishmonger`,
    produce: `${siteId}-supplier-produce`,
    drygoods: `${siteId}-supplier-drygoods`,
    wine: `${siteId}-supplier-winemerchant`,
  } as const
  const mk = (idSuffix: string, props: Record<string, any>) => ({
    id: `${siteId}-product-${idSuffix}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: siteId,
    created_at: stamp - DAY_MS * 25,
    updated_at: stamp,
    active: true,
    featured: false,
    predictedStock: 0,
    wastage: String(props?.type || "") === "inventory" ? 0 : Math.round((0.5 + ((idSuffix.length * 7) % 9) / 10) * 10) / 10,
    ...props,
  })

  const inv = (idSuffix: string, name: string, sku: string, div: string, cat: string, sub: string, sup: string, price: number, measure: string, qty = 1): any =>
    mk(idSuffix, {
      name, type: "inventory", salesDivisionId: div, categoryId: cat, subcategoryId: sub, sku,
      purchasePrice: price, salesPrice: 0,
      purchase: { price, measure, quantity: qty, supplierId: sup, defaultMeasure: measure, units: [{ measure, price, supplierId: sup, quantity: qty }] },
      sale: { price: 0, measure: m.g, quantity: 1, supplierId: sup, defaultMeasure: m.g, units: [{ measure: m.g, price: 0 }] },
    })

  const sirloin = inv("sirloin-kg", "Sirloin Steak (kg)", "OT-BEEF-SIR", tx.divFood, tx.catProteins, tx.subBeef, s.butcher, 32.0, m.kg, 1)
  const salmon = inv("salmon-kg", "Scottish Salmon Fillet (kg)", "OT-FISH-SAL", tx.divFood, tx.catProteins, tx.subFish, s.fishmonger, 28.0, m.kg, 1)
  const chicken = inv("chicken-kg", "Free-Range Chicken Breast (kg)", "OT-POULT-CHK", tx.divFood, tx.catProteins, tx.subPoultry, s.butcher, 14.5, m.kg, 1)
  const tomatoes = inv("cherry-tomatoes", "Cherry Tomatoes (kg)", "OT-VEG-CTOM", tx.divFood, tx.catProduce, tx.subVeg, s.produce, 6.5, m.kg, 1)
  const rocket = inv("rocket-bag", "Wild Rocket (1kg)", "OT-VEG-ROCK", tx.divFood, tx.catProduce, tx.subVeg, s.produce, 8.2, m.kg, 1)
  const basil = inv("fresh-basil", "Fresh Basil (100g)", "OT-HERB-BAS", tx.divFood, tx.catProduce, tx.subHerbs, s.produce, 2.4, m.g, 100)
  const parmesan = inv("parmesan-1kg", "Parmesan Reggiano (1kg)", "OT-CHE-PARM", tx.divFood, tx.catDairy, tx.subCheese, s.drygoods, 18.5, m.kg, 1)
  const olive = inv("olive-oil-5l", "Extra Virgin Olive Oil (5L)", "OT-OIL-EVOO", tx.divFood, tx.catPantry, tx.subOils, s.drygoods, 38.0, m.l, 5)
  const pasta = inv("pasta-dry-10kg", "Spaghetti (10kg)", "OT-PAS-DRY", tx.divFood, tx.catPantry, tx.subPasta, s.drygoods, 22.0, m.kg, 10)
  const sourdough = inv("sourdough-loaf", "Sourdough Loaf", "OT-BREAD-SOU", tx.divFood, tx.catPantry, tx.subPasta, s.drygoods, 3.4, m.each, 1)
  const houseRed = inv("house-red-bottle", "House Red Wine (Bottle)", "OT-WINE-RED", tx.divDrinks, tx.catWine, tx.subRed, s.wine, 11.0, m.bottle, 1)
  const houseWhite = inv("house-white-bottle", "House White Wine (Bottle)", "OT-WINE-WHT", tx.divDrinks, tx.catWine, tx.subWhite, s.wine, 10.5, m.bottle, 1)
  const stillWater = inv("still-water-case", "Still Mineral Water (12 x 750ml)", "OT-WAT-STILL", tx.divDrinks, tx.catSoft, tx.subWater, s.drygoods, 14.4, m.case12, 12)
  const napery = inv("napkins-linen", "Linen Napkins (50)", "OT-NAP-LIN", tx.divPackaging, tx.catService, tx.subNapery, s.drygoods, 28.0, m.each, 50)
  const sanitiser = inv("kitchen-sanitiser", "Kitchen Sanitiser (5L)", "OT-SAN-5L", tx.divPackaging, tx.catCleaning, tx.subSanitisers, s.drygoods, 16.0, m.l, 5)

  const steakFrites = mk("steak-frites", {
    name: "Sirloin Steak Frites", type: "recipe",
    salesDivisionId: tx.divFood, categoryId: tx.catProteins, subcategoryId: tx.subBeef,
    sku: "OT-RECIPE-STEAK", purchasePrice: 0, salesPrice: 28.5,
    purchase: { price: 0, measure: m.each, quantity: 1, supplierId: s.butcher, defaultMeasure: m.each, units: [{ measure: m.each, price: 0, quantity: 1 }] },
    sale: {
      price: 28.5, measure: m.portion, quantity: 1, supplierId: s.butcher, defaultMeasure: m.portion,
      units: [{ measure: m.portion, price: 28.5, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: sirloin.id, measure: m.g, quantity: 220 }, { type: "product", itemId: olive.id, measure: m.ml, quantity: 15 }], instructions: "Sear sirloin to order, rest 3 mins, serve with thrice-cooked frites.", prepTime: 5, cookTime: 8, servings: 1, difficulty: "medium" } }],
    },
  })
  const panSalmon = mk("pan-salmon", {
    name: "Pan-Seared Salmon", type: "recipe",
    salesDivisionId: tx.divFood, categoryId: tx.catProteins, subcategoryId: tx.subFish,
    sku: "OT-RECIPE-SALMON", purchasePrice: 0, salesPrice: 24.0,
    purchase: { price: 0, measure: m.each, quantity: 1, supplierId: s.fishmonger, defaultMeasure: m.each, units: [{ measure: m.each, price: 0, quantity: 1 }] },
    sale: {
      price: 24.0, measure: m.portion, quantity: 1, supplierId: s.fishmonger, defaultMeasure: m.portion,
      units: [{ measure: m.portion, price: 24.0, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: salmon.id, measure: m.g, quantity: 180 }, { type: "product", itemId: rocket.id, measure: m.g, quantity: 40 }], instructions: "Crisp-skin salmon, rest, plate with rocket salad.", prepTime: 4, cookTime: 7, servings: 1, difficulty: "medium" } }],
    },
  })
  const caesar = mk("caesar-salad", {
    name: "Caesar Salad", type: "recipe",
    salesDivisionId: tx.divFood, categoryId: tx.catProduce, subcategoryId: tx.subVeg,
    sku: "OT-RECIPE-CAESAR", purchasePrice: 0, salesPrice: 12.5,
    purchase: { price: 0, measure: m.each, quantity: 1, supplierId: s.produce, defaultMeasure: m.each, units: [{ measure: m.each, price: 0, quantity: 1 }] },
    sale: {
      price: 12.5, measure: m.portion, quantity: 1, supplierId: s.produce, defaultMeasure: m.portion,
      units: [{ measure: m.portion, price: 12.5, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: rocket.id, measure: m.g, quantity: 80 }, { type: "product", itemId: parmesan.id, measure: m.g, quantity: 20 }, { type: "product", itemId: sourdough.id, measure: m.g, quantity: 30 }], instructions: "Toss greens with dressing, parmesan, sourdough croutons.", prepTime: 5, cookTime: 0, servings: 1, difficulty: "easy" } }],
    },
  })
  const carbonara = mk("carbonara", {
    name: "Spaghetti Carbonara", type: "recipe",
    salesDivisionId: tx.divFood, categoryId: tx.catPantry, subcategoryId: tx.subPasta,
    sku: "OT-RECIPE-CARB", purchasePrice: 0, salesPrice: 16.5,
    purchase: { price: 0, measure: m.each, quantity: 1, supplierId: s.drygoods, defaultMeasure: m.each, units: [{ measure: m.each, price: 0, quantity: 1 }] },
    sale: {
      price: 16.5, measure: m.portion, quantity: 1, supplierId: s.drygoods, defaultMeasure: m.portion,
      units: [{ measure: m.portion, price: 16.5, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: pasta.id, measure: m.g, quantity: 120 }, { type: "product", itemId: parmesan.id, measure: m.g, quantity: 30 }], instructions: "Cook pasta al dente, emulsify with pancetta, egg, parmesan.", prepTime: 4, cookTime: 10, servings: 1, difficulty: "medium" } }],
    },
  })
  const tiramisu = mk("tiramisu", {
    name: "Tiramisu", type: "recipe",
    salesDivisionId: tx.divFood, categoryId: tx.catDairy, subcategoryId: tx.subCheese,
    sku: "OT-RECIPE-TIRA", purchasePrice: 0, salesPrice: 8.5,
    purchase: { price: 0, measure: m.each, quantity: 1, supplierId: s.drygoods, defaultMeasure: m.each, units: [{ measure: m.each, price: 0, quantity: 1 }] },
    sale: {
      price: 8.5, measure: m.portion, quantity: 1, supplierId: s.drygoods, defaultMeasure: m.portion,
      units: [{ measure: m.portion, price: 8.5, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: parmesan.id, measure: m.g, quantity: 10 }], instructions: "Layered mascarpone, espresso-soaked savoiardi, cocoa dust.", prepTime: 20, cookTime: 0, servings: 1, difficulty: "medium" } }],
    },
  })

  return [sirloin, salmon, chicken, tomatoes, rocket, basil, parmesan, olive, pasta, sourdough, houseRed, houseWhite, stillWater, napery, sanitiser, steakFrites, panSalmon, caesar, carbonara, tiramisu]
}

// =====================================================================
// Northlight Bar - suppliers + product catalogue
// =====================================================================
const buildNorthlightBarSuppliers = (siteId: string) => {
  const stamp = now()
  const mk = (idSuffix: string, props: Record<string, any>) => ({
    id: `${siteId}-supplier-${idSuffix}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: siteId,
    status: "active",
    created_at: stamp - DAY_MS * 40,
    updated_at: stamp - DAY_MS,
    ...props,
  })
  return [
    mk("spiritsprime", { name: "Northlight Premium Spirits", category: "Premium Spirits", email: "trade@northlightspirits.demo", phone: "+44 20 7000 5401", leadTimeDays: 3 }),
    mk("cocktail", { name: "Mixology Supplies Co", category: "Cocktail Ingredients", email: "orders@mixologysupplies.demo", phone: "+44 20 7000 5402", leadTimeDays: 2 }),
    mk("garnish", { name: "Citrus & Sprig", category: "Fresh Garnishes", email: "hello@citrussprig.demo", phone: "+44 20 7000 5403", leadTimeDays: 1 }),
    mk("glassware", { name: "Bar Glassware Direct", category: "Glassware", email: "sales@barglassware.demo", phone: "+44 20 7000 5404", leadTimeDays: 5 }),
    mk("mixers", { name: "Premium Mixers Trading", category: "Tonic & Soft Drinks", email: "trade@premiummixers.demo", phone: "+44 20 7000 5405", leadTimeDays: 2 }),
  ]
}

const buildNorthlightBarProducts = (siteId: string) => {
  const stamp = now()
  const m = {
    each: `${siteId}-measure-each`,
    g: `${siteId}-measure-g`,
    kg: `${siteId}-measure-kg`,
    ml: `${siteId}-measure-ml`,
    l: `${siteId}-measure-l`,
    bottle: `${siteId}-measure-bottle`,
    case: `${siteId}-measure-case`,
    shot: `${siteId}-measure-shot`,
    jigger: `${siteId}-measure-jigger`,
    dash: `${siteId}-measure-dash`,
  } as const
  const tx = {
    divSpirits: `${siteId}-cat-div-spirits`,
    divCocktails: `${siteId}-cat-div-cocktails`,
    divMixers: `${siteId}-cat-div-mixers`,
    divPackaging: `${siteId}-cat-div-packaging`,
    catVodka: `${siteId}-cat-cat-vodka`,
    catGin: `${siteId}-cat-cat-gin`,
    catWhisky: `${siteId}-cat-cat-whisky`,
    catRum: `${siteId}-cat-cat-rum`,
    catTequila: `${siteId}-cat-cat-tequila`,
    catLiqueurs: `${siteId}-cat-cat-liqueurs`,
    catCitrus: `${siteId}-cat-cat-citrus`,
    catTonic: `${siteId}-cat-cat-tonic`,
    catSoft: `${siteId}-cat-cat-soft`,
    catGlassware: `${siteId}-cat-cat-glassware`,
    catCleaning: `${siteId}-cat-cat-cleaning`,
    subPremiumVodka: `${siteId}-cat-sub-premium-vodka`,
    subPremiumGin: `${siteId}-cat-sub-premium-gin`,
    subBourbon: `${siteId}-cat-sub-bourbon`,
    subAgedRum: `${siteId}-cat-sub-aged-rum`,
    subBlanco: `${siteId}-cat-sub-blanco`,
    subBitters: `${siteId}-cat-sub-bitters`,
    subVermouth: `${siteId}-cat-sub-vermouth`,
    subSyrups: `${siteId}-cat-sub-syrups`,
    subFreshCitrus: `${siteId}-cat-sub-fresh-citrus`,
    subHerbsGarnish: `${siteId}-cat-sub-herbs-garnish`,
    subTonicBtl: `${siteId}-cat-sub-tonic-btl`,
    subSoda: `${siteId}-cat-sub-soda`,
    subCola: `${siteId}-cat-sub-cola`,
    subRocks: `${siteId}-cat-sub-rocks`,
    subSanitisers: `${siteId}-cat-sub-sanitisers`,
  } as const
  const s = {
    spirits: `${siteId}-supplier-spiritsprime`,
    cocktail: `${siteId}-supplier-cocktail`,
    garnish: `${siteId}-supplier-garnish`,
    glass: `${siteId}-supplier-glassware`,
    mixers: `${siteId}-supplier-mixers`,
  } as const
  const mk = (idSuffix: string, props: Record<string, any>) => ({
    id: `${siteId}-product-${idSuffix}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: siteId,
    created_at: stamp - DAY_MS * 25,
    updated_at: stamp,
    active: true,
    featured: false,
    predictedStock: 0,
    wastage: String(props?.type || "") === "inventory" ? 0 : Math.round((0.5 + ((idSuffix.length * 7) % 9) / 10) * 10) / 10,
    ...props,
  })

  const inv = (idSuffix: string, name: string, sku: string, div: string, cat: string, sub: string, sup: string, price: number, measure: string, qty = 1): any =>
    mk(idSuffix, {
      name, type: "inventory", salesDivisionId: div, categoryId: cat, subcategoryId: sub, sku,
      purchasePrice: price, salesPrice: 0,
      purchase: { price, measure, quantity: qty, supplierId: sup, defaultMeasure: measure, units: [{ measure, price, supplierId: sup, quantity: qty }] },
      sale: { price: 0, measure: m.ml, quantity: 1, supplierId: sup, defaultMeasure: m.ml, units: [{ measure: m.ml, price: 0 }] },
    })

  const vodka = inv("premium-vodka-700", "Premium Vodka (700ml)", "NL-VOD-700", tx.divSpirits, tx.catVodka, tx.subPremiumVodka, s.spirits, 24.0, m.ml, 700)
  const gin = inv("premium-gin-700", "Premium London Dry Gin (700ml)", "NL-GIN-700", tx.divSpirits, tx.catGin, tx.subPremiumGin, s.spirits, 28.0, m.ml, 700)
  const bourbon = inv("bourbon-700", "Small-Batch Bourbon (700ml)", "NL-BOUR-700", tx.divSpirits, tx.catWhisky, tx.subBourbon, s.spirits, 36.0, m.ml, 700)
  const agedRum = inv("aged-rum-700", "Aged Caribbean Rum (700ml)", "NL-RUM-700", tx.divSpirits, tx.catRum, tx.subAgedRum, s.spirits, 32.0, m.ml, 700)
  const tequila = inv("blanco-tequila-700", "Blanco Tequila (700ml)", "NL-TEQ-700", tx.divSpirits, tx.catTequila, tx.subBlanco, s.spirits, 38.0, m.ml, 700)
  const campari = inv("campari-1l", "Campari (1L)", "NL-CMP-1L", tx.divCocktails, tx.catLiqueurs, tx.subBitters, s.cocktail, 22.0, m.l, 1)
  const sweetVermouth = inv("sweet-vermouth-1l", "Sweet Vermouth (1L)", "NL-VER-SW", tx.divCocktails, tx.catLiqueurs, tx.subVermouth, s.cocktail, 14.5, m.l, 1)
  const tripleSec = inv("triple-sec-700", "Triple Sec (700ml)", "NL-TRPL-700", tx.divCocktails, tx.catLiqueurs, tx.subSyrups, s.cocktail, 16.0, m.ml, 700)
  const simpleSyrup = inv("simple-syrup-1l", "Simple Syrup (1L)", "NL-SYR-1L", tx.divCocktails, tx.catLiqueurs, tx.subSyrups, s.cocktail, 5.5, m.l, 1)
  const lemons = inv("fresh-lemons", "Fresh Lemons (per kg)", "NL-LEM-KG", tx.divCocktails, tx.catCitrus, tx.subFreshCitrus, s.garnish, 3.2, m.kg, 1)
  const limes = inv("fresh-limes", "Fresh Limes (per kg)", "NL-LIM-KG", tx.divCocktails, tx.catCitrus, tx.subFreshCitrus, s.garnish, 3.6, m.kg, 1)
  const mint = inv("fresh-mint", "Fresh Mint Bunch", "NL-MNT-BCH", tx.divCocktails, tx.catCitrus, tx.subHerbsGarnish, s.garnish, 1.4, m.each, 1)
  const tonic = inv("tonic-bottles", "Premium Tonic (24 x 200ml)", "NL-TON-24", tx.divMixers, tx.catTonic, tx.subTonicBtl, s.mixers, 22.0, m.case, 12)
  const soda = inv("soda-water-case", "Soda Water (12 x 200ml)", "NL-SODA-12", tx.divMixers, tx.catTonic, tx.subSoda, s.mixers, 9.6, m.case, 12)
  const cola = inv("cola-mixer-case", "Premium Cola (12 x 200ml)", "NL-COLA-12", tx.divMixers, tx.catSoft, tx.subCola, s.mixers, 10.5, m.case, 12)
  const rocksGlasses = inv("rocks-glasses-12", "Rocks Glasses (12)", "NL-GLASS-ROCK", tx.divPackaging, tx.catGlassware, tx.subRocks, s.glass, 36.0, m.each, 12)

  const negroni = mk("negroni", {
    name: "Negroni", type: "recipe",
    salesDivisionId: tx.divCocktails, categoryId: tx.catLiqueurs, subcategoryId: tx.subBitters,
    sku: "NL-RECIPE-NEG", purchasePrice: 0, salesPrice: 12.5,
    purchase: { price: 0, measure: m.each, quantity: 1, supplierId: s.cocktail, defaultMeasure: m.each, units: [{ measure: m.each, price: 0, quantity: 1 }] },
    sale: {
      price: 12.5, measure: m.each, quantity: 1, supplierId: s.cocktail, defaultMeasure: m.each,
      units: [{ measure: m.each, price: 12.5, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: gin.id, measure: m.ml, quantity: 30 }, { type: "product", itemId: campari.id, measure: m.ml, quantity: 30 }, { type: "product", itemId: sweetVermouth.id, measure: m.ml, quantity: 30 }, { type: "product", itemId: lemons.id, measure: m.g, quantity: 10 }, { type: "product", itemId: rocksGlasses.id, measure: m.each, quantity: 1 }], instructions: "Stir over ice, strain into rocks glass, orange twist.", prepTime: 2, cookTime: 0, servings: 1, difficulty: "medium" } }],
    },
  })
  const oldFashioned = mk("old-fashioned", {
    name: "Old Fashioned", type: "recipe",
    salesDivisionId: tx.divCocktails, categoryId: tx.catWhisky, subcategoryId: tx.subBourbon,
    sku: "NL-RECIPE-OF", purchasePrice: 0, salesPrice: 13.5,
    purchase: { price: 0, measure: m.each, quantity: 1, supplierId: s.spirits, defaultMeasure: m.each, units: [{ measure: m.each, price: 0, quantity: 1 }] },
    sale: {
      price: 13.5, measure: m.each, quantity: 1, supplierId: s.spirits, defaultMeasure: m.each,
      units: [{ measure: m.each, price: 13.5, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: bourbon.id, measure: m.ml, quantity: 60 }, { type: "product", itemId: simpleSyrup.id, measure: m.ml, quantity: 5 }, { type: "product", itemId: campari.id, measure: m.dash, quantity: 2 }, { type: "product", itemId: rocksGlasses.id, measure: m.each, quantity: 1 }], instructions: "Stir bourbon, sugar, bitters over ice; orange twist.", prepTime: 3, cookTime: 0, servings: 1, difficulty: "medium" } }],
    },
  })
  const espressoMartini = mk("espresso-martini", {
    name: "Espresso Martini", type: "recipe",
    salesDivisionId: tx.divCocktails, categoryId: tx.catVodka, subcategoryId: tx.subPremiumVodka,
    sku: "NL-RECIPE-EM", purchasePrice: 0, salesPrice: 12.0,
    purchase: { price: 0, measure: m.each, quantity: 1, supplierId: s.spirits, defaultMeasure: m.each, units: [{ measure: m.each, price: 0, quantity: 1 }] },
    sale: {
      price: 12.0, measure: m.each, quantity: 1, supplierId: s.spirits, defaultMeasure: m.each,
      units: [{ measure: m.each, price: 12.0, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: vodka.id, measure: m.ml, quantity: 40 }, { type: "product", itemId: simpleSyrup.id, measure: m.ml, quantity: 10 }, { type: "product", itemId: tripleSec.id, measure: m.ml, quantity: 10 }], instructions: "Shake hard with fresh espresso, double-strain, three beans.", prepTime: 3, cookTime: 0, servings: 1, difficulty: "medium" } }],
    },
  })
  const margarita = mk("margarita", {
    name: "Margarita", type: "recipe",
    salesDivisionId: tx.divCocktails, categoryId: tx.catTequila, subcategoryId: tx.subBlanco,
    sku: "NL-RECIPE-MARG", purchasePrice: 0, salesPrice: 12.5,
    purchase: { price: 0, measure: m.each, quantity: 1, supplierId: s.spirits, defaultMeasure: m.each, units: [{ measure: m.each, price: 0, quantity: 1 }] },
    sale: {
      price: 12.5, measure: m.each, quantity: 1, supplierId: s.spirits, defaultMeasure: m.each,
      units: [{ measure: m.each, price: 12.5, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: tequila.id, measure: m.ml, quantity: 50 }, { type: "product", itemId: tripleSec.id, measure: m.ml, quantity: 20 }, { type: "product", itemId: limes.id, measure: m.g, quantity: 30 }], instructions: "Shake with lime juice, strain into salted coupe.", prepTime: 2, cookTime: 0, servings: 1, difficulty: "easy" } }],
    },
  })
  const mojito = mk("mojito", {
    name: "Mojito", type: "recipe",
    salesDivisionId: tx.divCocktails, categoryId: tx.catRum, subcategoryId: tx.subAgedRum,
    sku: "NL-RECIPE-MOJ", purchasePrice: 0, salesPrice: 11.5,
    purchase: { price: 0, measure: m.each, quantity: 1, supplierId: s.spirits, defaultMeasure: m.each, units: [{ measure: m.each, price: 0, quantity: 1 }] },
    sale: {
      price: 11.5, measure: m.each, quantity: 1, supplierId: s.spirits, defaultMeasure: m.each,
      units: [{ measure: m.each, price: 11.5, quantity: 1, recipe: { ingredients: [{ type: "product", itemId: agedRum.id, measure: m.ml, quantity: 50 }, { type: "product", itemId: limes.id, measure: m.g, quantity: 25 }, { type: "product", itemId: mint.id, measure: m.each, quantity: 1 }, { type: "product", itemId: soda.id, measure: m.ml, quantity: 60 }], instructions: "Muddle mint and lime, build in highball over crushed ice, top with soda.", prepTime: 3, cookTime: 0, servings: 1, difficulty: "easy" } }],
    },
  })

  return [vodka, gin, bourbon, agedRum, tequila, campari, sweetVermouth, tripleSec, simpleSyrup, lemons, limes, mint, tonic, soda, cola, rocksGlasses, negroni, oldFashioned, espressoMartini, margarita, mojito]
}


export const getAdminDemoCompanyRecord = () => {
  const created = atTime(-45, 10)
  const updated = atTime(0, 9, 15)
  return {
    id: ADMIN_DEMO_COMPANY_ID,
    companyID: ADMIN_DEMO_COMPANY_ID,
    companyName: ADMIN_DEMO_COMPANY_NAME,
    companyLogo: "",
    companyAddress: "1Stop Internal Demo Estate, London, UK",
    companyPhone: "+44 20 7946 0100",
    companyEmail: "demo-admin@1stop.local",
    companyWebsite: "https://demo.1stop.local",
    companyDescription: "Internal admin-only hospitality demo tenant used for support walkthroughs and QA.",
    companyIndustry: "Hospitality",
    companySize: "4 venues",
    companyType: "hospitality",
    companyStatus: "active",
    companyCreated: iso(created),
    companyUpdated: iso(updated),
    legalName: "1Stop Admin Demo Group Ltd",
    permissions: DEFAULT_PERMISSIONS,
    dataManagement,
    visibility: "admin-only",
  }
}

export const getAdminDemoPermissions = (): CompanyPermissions => DEFAULT_PERMISSIONS

export const getAdminDemoSetup = () => {
  const created = atTime(-45, 10)
  const updated = atTime(0, 9, 15)

  return {
    id: ADMIN_DEMO_COMPANY_ID,
    name: ADMIN_DEMO_COMPANY_NAME,
    legalName: "1Stop Admin Demo Group Ltd",
    companyType: "hospitality",
    description: "Internal admin-only hospitality demo tenant used for support walkthroughs and QA.",
    address: {
      street: "1Stop Internal Demo Estate",
      line2: "Operations House",
      line3: "Demo Quarter",
      city: "London",
      state: "",
      county: "Greater London",
      zipCode: "SW1A 1AA",
      country: "United Kingdom",
    },
    contact: {
      email: "demo-admin@1stop.local",
      phone: "+44 20 7946 0100",
      website: "https://demo.1stop.local",
    },
    business: {
      taxId: "GB123456789",
      registrationNumber: "ADMIN-DEMO-001",
      industry: "Hospitality",
      businessType: "Corporation",
      businessName: ADMIN_DEMO_COMPANY_NAME,
      businessAddress: "1Stop Internal Demo Estate, London",
      businessPhone: "+44 20 7946 0100",
      businessEmail: "demo-admin@1stop.local",
    },
    settings: {
      currency: "GBP",
      timezone: "Europe/London",
      dateFormat: "DD/MM/YYYY",
      fiscalYearStart: "04/01",
      enableNotifications: true,
      enableMultiLocation: true,
      workingDays: ["1", "2", "3", "4", "5", "6", "7"],
      workingHours: {
        start: "08:00",
        end: "23:00",
      },
    },
    branding: {
      logo: "",
      primaryColor: "#0B1F3A",
      secondaryColor: "#F8FAFC",
    },
    labels: {
      singular: "Company",
      plural: "Companies",
    },
    notes: "Admin-only seeded demo tenant. Do not assign normal user memberships.",
    createdAt: created,
    updatedAt: updated,
  }
}

export const getAdminDemoCompanyUsers = () => {
  const baseRow = {
    company_id: ADMIN_DEMO_COMPANY_ID,
    user_id: "admin-support",
    uid: "admin-support",
    userId: "admin-support",
    role: "owner",
    department: "operations",
    access_level: "company",
    firstName: "Support",
    lastName: "Demo",
    first_name: "Support",
    last_name: "Demo",
    email: "support@demo.1stop.local",
    displayName: "Support Demo",
    isActive: true,
    is_active: true,
    data: {
      companyID: ADMIN_DEMO_COMPANY_ID,
      companyName: ADMIN_DEMO_COMPANY_NAME,
      role: "owner",
      note: "Virtual support membership for admin-only demo access.",
    },
  }

  // Surface every seeded venue employee as a company user so the messenger
  // contact list, mention picker, and chat-recipient picker have realistic
  // people to pick from. Without this the demo company only exposes the
  // virtual "admin-support" user and the messenger looks empty.
  const employeeRows = getAllRows().employees.map((employee: any) => {
    const first = String(employee?.firstName || "").trim()
    const last = String(employee?.lastName || "").trim()
    const displayName = `${first} ${last}`.trim() || String(employee?.name || "Team Member")
    return {
      company_id: ADMIN_DEMO_COMPANY_ID,
      user_id: String(employee?.id || ""),
      uid: String(employee?.id || ""),
      userId: String(employee?.id || ""),
      role: String(employee?.role || "staff"),
      accountRole: String(employee?.role || "staff"),
      department: String(employee?.department || ""),
      access_level: "site",
      site_id: String(employee?.site_id || ""),
      assigned_sites: employee?.site_id ? [employee.site_id] : [],
      assignedSites: employee?.site_id ? [employee.site_id] : [],
      firstName: first,
      lastName: last,
      first_name: first,
      last_name: last,
      email: String(employee?.email || ""),
      displayName,
      isActive: employee?.status !== "inactive",
      is_active: employee?.status !== "inactive",
      data: {
        companyID: ADMIN_DEMO_COMPANY_ID,
        firstName: first,
        lastName: last,
        email: String(employee?.email || ""),
        accountRole: String(employee?.role || "staff"),
        siteId: String(employee?.site_id || ""),
      },
    }
  })

  return [baseRow, ...employeeRows]
}

const companyPath = () => `companies/${ADMIN_DEMO_COMPANY_ID}/data`
const sitePath = (siteId: string) => `${companyPath()}/sites/${siteId}`
const supplyPath = (siteId: string) => `companies/${ADMIN_DEMO_COMPANY_ID}/sites/${siteId}/data/supply`

const rowsForVenue = (venue: (typeof venues)[number]) => {
  const siteBasePath = `${companyPath()}/${venue.siteID}`
  const venueIndex = venues.findIndex((entry) => entry.siteID === venue.siteID)
  let roleRecords = [
    { id: `${venue.siteID}-role-manager`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Manager", created_at: atTime(-50, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-role-ops`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: roleForVenue(venue.siteType), created_at: atTime(-50, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-role-foh`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Front of House", created_at: atTime(-50, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-role-kp`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Kitchen Porter", created_at: atTime(-50, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-role-host`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Host", created_at: atTime(-50, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-role-specialist`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: venue.siteType === "bar" ? "Bartender" : venue.siteType === "cafe" ? "Barista" : "Server", created_at: atTime(-50, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-role-kitchen`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: venue.siteType === "restaurant" ? "Chef de Partie" : "Runner", created_at: atTime(-50, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-role-duty`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Duty Manager", created_at: atTime(-50, 9), updated_at: atTime(-1, 9) },
  ]
  let departmentRecords = [
    { id: `${venue.siteID}-department-ops`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Operations", created_at: atTime(-50, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-department-kitchen`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Kitchen", created_at: atTime(-50, 9), updated_at: atTime(-1, 9) },
  ]
  let employees = Array.from({ length: DEMO_EMPLOYEE_COUNT }).map((_, index) => {
    const firstNames = ["Alex", "Sam", "Jamie", "Taylor", "Jordan", "Casey", "Morgan", "Riley"]
    const lastNames = ["Baker", "Reed", "Morgan", "Shaw", "Patel", "Clarke", "Turner", "Hughes"]
    const roleIndex = index % 8
    const roleRecord = roleRecords[roleIndex]
    const departmentRecord = departmentRecords[roleIndex === 3 || roleIndex === 6 ? 1 : 0]
    const role = String(roleRecord?.name || roleForVenue(venue.siteType))
    return {
      id: `${venue.siteID}-emp-${index + 1}`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      subsite_id: venue.subsiteID,
      base_path: siteBasePath,
      firstName: firstNames[index % firstNames.length],
      lastName: lastNames[Math.floor(index / firstNames.length) % lastNames.length],
      name: `${firstNames[index % firstNames.length]} ${lastNames[Math.floor(index / firstNames.length) % lastNames.length]}`,
      role,
      roleID: roleRecord.id,
      role_id: roleRecord.id,
      department: roleIndex === 3 || roleIndex === 6 ? "Kitchen" : "Operations",
      departmentID: departmentRecord.id,
      department_id: departmentRecord.id,
      email: `${slugify(venue.siteType)}.${index + 1}@demo.1stop.local`,
      status: "active",
      employmentStatus: "active",
      isActive: true,
      hourlyRate: 11.75 + index * 0.85,
      startDate: iso(atTime(-(120 - index * 10), 9)),
      hireDate: atTime(-(120 - index * 10), 9),
      created_at: atTime(-120, 9),
      updated_at: atTime(0, 8, 30),
      createdAt: atTime(-120, 9),
      updatedAt: atTime(0, 8, 30),
    }
  })

  // Enrich HR relationships + shapes to match UI/provider expectations.
  // Applied to every venue so each site has realistic role/department linkages
  // and a mix of active / on-leave / inactive staff.
  roleRecords = roleRecords.map((r) => ({
    ...r,
    departmentId: r.id.includes("-role-kp") || r.id.includes("-role-kitchen") ? departmentRecords[1].id : departmentRecords[0].id,
    department_id: r.id.includes("-role-kp") || r.id.includes("-role-kitchen") ? departmentRecords[1].id : departmentRecords[0].id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }))

  const opsManager = employees.find((e: any) => String(e?.roleID || "").endsWith("-role-manager")) || employees[0]
  const kitchenManager = employees.find((e: any) => String(e?.roleID || "").endsWith("-role-duty")) || employees[7]
  departmentRecords = departmentRecords.map((d, idx) => ({
    ...d,
    managerId: idx === 0 ? opsManager?.id : kitchenManager?.id,
    manager_id: idx === 0 ? opsManager?.id : kitchenManager?.id,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  }))

  employees = employees.map((e: any, idx: number) => ({
    ...e,
    status: idx === 13 ? "on_leave" : idx === 26 ? "inactive" : "active",
    employmentStatus: idx === 13 ? "on_leave" : idx === 26 ? "inactive" : "active",
    phone: `+44 7700 900${String(100 + venueIndex * 50 + idx).slice(-3)}`,
  }))

  const shiftDayOffsets = Array.from({ length: 16 }).map((_, index) => index - 5)

  const schedules = employees.flatMap((employee, employeeIndex) =>
    shiftDayOffsets.map((dayOffset) => ({
      id: `${employee.id}-schedule-${dayOffset + 2}`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      subsite_id: venue.subsiteID,
      employee_id: employee.id,
      employeeId: employee.id,
      employee_name: employee.name,
      employeeName: employee.name,
      role: employee.role,
      roleID: employee.roleID,
      role_id: employee.roleID,
      departmentID: employee.departmentID,
      department_id: employee.departmentID,
      status: dayOffset < 0 ? "completed" : dayOffset === 0 ? "in_progress" : "scheduled",
      shift_date: iso(atTime(dayOffset, 0)),
      date: iso(atTime(dayOffset, 0)).slice(0, 10),
      start_time: dayOffset === 0 && employeeIndex === 0 ? "08:00" : employeeIndex % 2 === 0 ? "09:00" : "14:00",
      end_time: employeeIndex % 2 === 0 ? "17:00" : "22:00",
      startTime: dayOffset === 0 && employeeIndex === 0 ? "08:00" : employeeIndex % 2 === 0 ? "09:00" : "14:00",
      endTime: employeeIndex % 2 === 0 ? "17:00" : "22:00",
      department: employee.department,
      created_at: atTime(-14, 10),
      updated_at: atTime(0, 7, 30),
      createdAt: iso(atTime(-14, 10)),
      updatedAt: iso(atTime(0, 7, 30)),
    })),
  )

  const attendances = employees.slice(0, 24).map((employee, index) => ({
    id: `${employee.id}-attendance-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    subsite_id: venue.subsiteID,
    employee_id: employee.id,
    employeeId: employee.id,
    employee_name: employee.name,
    employeeName: employee.name,
    roleID: employee.roleID,
    role_id: employee.roleID,
    clock_in: atTime(0, 8 + index, 15),
    clock_out: index === 23 ? null : atTime(0, 8 + (index % 10), 20),
    clockIn: iso(atTime(0, 8 + index, 15)),
    clockOut: index === 23 ? null : iso(atTime(0, 8 + (index % 10), 20)),
    status: index === 23 ? "clocked_in" : "completed",
    created_at: atTime(-(Math.floor(index / 8)), 8 + (index % 8), 15),
    updated_at: atTime(-(Math.floor(index / 8)), 15 + (index % 8), 20),
    createdAt: iso(atTime(-(Math.floor(index / 8)), 8 + (index % 8), 15)),
    updatedAt: iso(atTime(-(Math.floor(index / 8)), 15 + (index % 8), 20)),
  }))

  const timeOffs = [
    {
      id: `${venue.siteID}-timeoff-1`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      employee_id: employees[1].id,
      employeeId: employees[1].id,
      employee_name: employees[1].name,
      employeeName: employees[1].name,
      type: "holiday",
      status: "approved",
      startDate: iso(atTime(2, 0)),
      endDate: iso(atTime(4, 23, 59)),
      reason: "Pre-booked annual leave",
      created_at: atTime(-3, 11),
      updated_at: atTime(-2, 15),
    },
    {
      id: `${venue.siteID}-timeoff-2`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      employee_id: employees[4].id,
      employeeId: employees[4].id,
      employee_name: employees[4].name,
      employeeName: employees[4].name,
      type: "sick",
      status: "pending",
      startDate: iso(atTime(1, 0)),
      endDate: iso(atTime(1, 23, 59)),
      reason: "Awaiting manager review",
      created_at: atTime(0, 6, 45),
      updated_at: atTime(0, 6, 45),
    },
    {
      id: `${venue.siteID}-timeoff-3`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      employee_id: employees[5].id,
      employeeId: employees[5].id,
      employee_name: employees[5].name,
      employeeName: employees[5].name,
      type: "training",
      status: "approved",
      startDate: iso(atTime(6, 9)),
      endDate: iso(atTime(6, 17)),
      reason: venue.siteType === "bar" ? "Cocktail training session" : "Menu and upsell training session",
      created_at: atTime(-2, 9),
      updated_at: atTime(-1, 15),
    },
    ...Array.from({ length: 12 }).map((_, index) => ({
      id: `${venue.siteID}-timeoff-extra-${index + 1}`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      employee_id: employees[(index + 6) % employees.length].id,
      employeeId: employees[(index + 6) % employees.length].id,
      employee_name: employees[(index + 6) % employees.length].name,
      employeeName: employees[(index + 6) % employees.length].name,
      type: index % 3 === 0 ? "holiday" : index % 3 === 1 ? "training" : "personal",
      status: index % 4 === 0 ? "pending" : "approved",
      startDate: iso(atTime((index % 18) - 6, 0)),
      endDate: iso(atTime((index % 18) - 6 + (index % 2), 23, 59)),
      reason: index % 3 === 0 ? "Planned leave" : index % 3 === 1 ? "Training and onboarding" : "Personal appointment",
      created_at: atTime(-(index % 8) - 1, 9),
      updated_at: atTime(-(index % 6), 15),
    })),
  ]
  const warnings = employees.slice(2, 6).map((employee: any, index: number) => ({
    id: `${venue.siteID}-warning-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    subsite_id: venue.subsiteID,
    employeeId: employee.id,
    employee_id: employee.id,
    employeeName: employee.name,
    employee_name: employee.name,
    issuedBy: opsManager?.id,
    issuedByName: opsManager?.name,
    issuedDate: atTime(-(index + 1) * 9, 10),
    type: index === 0 ? "verbal" : index === 1 ? "written" : index === 2 ? "final" : "suspension",
    reason: index % 2 === 0 ? "Repeated lateness" : "Cash-up procedure not followed",
    description: index % 2 === 0 ? "Arrived late for scheduled shift without prior notice." : "End-of-day cash handling checklist was not completed correctly.",
    consequences: "Further incidents may lead to escalation under the disciplinary policy.",
    improvementPlan: "Review expectations with duty manager and complete follow-up check-in within two weeks.",
    status: index === 3 ? "resolved" : "active",
    createdAt: atTime(-(index + 1) * 9, 10),
    updatedAt: atTime(-(index + 1) * 8, 10),
    created_at: atTime(-(index + 1) * 9, 10),
    updated_at: atTime(-(index + 1) * 8, 10),
  }))

  const performanceReviews = employees.slice(0, 10).map((employee: any, index: number) => ({
    id: `${venue.siteID}-performance-review-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    subsite_id: venue.subsiteID,
    employeeId: employee.id,
    employee_id: employee.id,
    employeeName: employee.name,
    employee_name: employee.name,
    reviewerId: opsManager?.id,
    reviewerName: opsManager?.name,
    reviewPeriod: "Quarterly",
    reviewType: "Quarterly",
    reviewDate: atTime(-(index + 1) * 6, 11),
    startDate: atTime(-(index + 1) * 6 - 90, 11),
    endDate: atTime(-(index + 1) * 6, 11),
    dueDate: atTime(-(index + 1) * 6 + 14, 11),
    status: index % 4 === 0 ? "draft" : index % 4 === 1 ? "submitted" : index % 4 === 2 ? "approved" : "completed",
    overallScore: Math.round((3.4 + (index % 5) * 0.3) * 10) / 10,
    overallRating: Math.round(3.4 + (index % 5) * 0.3),
    categoryRatings: [{ category: "Service", rating: 4, weight: 40 }, { category: "Teamwork", rating: 4, weight: 30 }, { category: "Reliability", rating: 3 + (index % 3), weight: 30 }],
    qualificationAssessment: [{ qualification: employee.role, currentLevel: index % 3 === 0 ? "intermediate" : "advanced", targetLevel: "expert", evidence: ["Shift feedback"], developmentPlan: "Complete next skills checklist." }],
    lengthOfServiceBonus: { months: 6 + index, bonusPercentage: index % 3, applied: index % 2 === 0 },
    goals: [{ description: "Improve upselling consistency", status: index % 2 === 0 ? "in_progress" : "completed", dueDate: atTime(30, 11) }],
    strengths: ["Guest rapport", "Team communication"],
    areasForImprovement: ["Pre-shift preparation", "Checklist completion"],
    comments: "Seeded demo performance review.",
    createdAt: atTime(-(index + 1) * 6, 11),
    updatedAt: atTime(-(index + 1) * 5, 11),
    created_at: atTime(-(index + 1) * 6, 11),
    updated_at: atTime(-(index + 1) * 5, 11),
  }))

  const jobs = [
    { id: `${venue.siteID}-job-1`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, title: venue.siteType === "restaurant" ? "Chef de Partie" : venue.siteType === "bar" ? "Senior Bartender" : "Lead Team Member", department: venue.siteType === "restaurant" ? "Kitchen" : "Operations", location: venue.name, employmentType: "full_time", description: "Busy hospitality role in the demo venue.", requirements: ["Hospitality experience", "Flexible availability"], responsibilities: ["Guest service", "Shift standards"], salaryRange: { min: 26000, max: 32000, currency: "GBP" }, benefits: ["Meals on shift", "Tips/tronc"], status: "published", postedDate: atTime(-12, 9), closingDate: atTime(18, 23, 59), hiringManager: opsManager?.id, createdAt: atTime(-12, 9), updatedAt: atTime(-1, 10) },
    { id: `${venue.siteID}-job-2`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, title: "Part Time Team Member", department: "Operations", location: venue.name, employmentType: "part_time", description: "Flexible part-time service role.", requirements: ["Positive attitude", "Weekend availability"], responsibilities: ["Serve guests", "Maintain standards"], salaryRange: { min: 12, max: 14, currency: "GBP" }, benefits: ["Flexible rota", "Staff discount"], status: "published", postedDate: atTime(-5, 9), closingDate: atTime(25, 23, 59), hiringManager: opsManager?.id, createdAt: atTime(-5, 9), updatedAt: atTime(-1, 10) },
  ]

  const candidates = ["Mia Foster", "Noah Green", "Ava Cole", "Leo Price", "Ella Stone", "Oscar Hill"].map((name, index) => {
    const job = jobs[index % jobs.length]
    const [firstName, lastName] = name.split(" ")
    return { id: `${venue.siteID}-candidate-${index + 1}`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, jobPostingId: job.id, firstName, lastName, name, email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}@candidate.demo`, phone: `+44 7700 91${String(venueIndex * 10 + index).padStart(2, "0")}`, status: index === 0 ? "interview" : index === 1 ? "screening" : index === 2 ? "offer" : index === 3 ? "applied" : index === 4 ? "hired" : "rejected", source: index % 3 === 0 ? "website" : index % 3 === 1 ? "referral" : "indeed", notes: ["Seeded demo candidate"], interviews: [{ id: `${venue.siteID}-interview-${index + 1}`, type: index % 2 === 0 ? "in_person" : "video", scheduledDate: atTime(index - 1, 10), interviewer: opsManager?.id, rating: index < 4 ? 3 + (index % 3) : undefined }], appliedDate: atTime(-(index + 2) * 2, 13), createdAt: atTime(-(index + 2) * 2, 13), updatedAt: atTime(-index, 15) }
  })

  const interviews = candidates.flatMap((candidate: any) => (candidate.interviews || []).map((interview: any) => ({ ...interview, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, candidateId: candidate.id, candidateName: candidate.name, jobPostingId: candidate.jobPostingId, interviewerId: interview.interviewer, interviewerName: opsManager?.name, status: interview.scheduledDate < now() ? "completed" : "scheduled", createdAt: candidate.createdAt, updatedAt: candidate.updatedAt })))



  const announcements = [
    { id: `${venue.siteID}-announcement-1`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, title: "Weekend service briefing", content: "Please review the new service checklist before Friday evening service.", publishDate: atTime(-2, 9), expiryDate: atTime(14, 23, 59), audience: "All", priority: "high", author: opsManager?.id || "demo-manager", readBy: employees.slice(0, 8).map((employee: any) => employee.id), date: iso(atTime(-2, 9)).slice(0, 10), time: "09:00", sendEmail: true, createdAt: atTime(-2, 9), updatedAt: atTime(-1, 9), created_at: atTime(-2, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-announcement-2`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, title: "Menu and allergen update", content: "New allergen matrix is available for the latest seasonal menu items.", publishDate: atTime(-7, 10), expiryDate: atTime(21, 23, 59), audience: "Department", audienceTarget: "Operations", priority: "medium", author: kitchenManager?.id || opsManager?.id || "demo-manager", readBy: employees.slice(3, 14).map((employee: any) => employee.id), date: iso(atTime(-7, 10)).slice(0, 10), time: "10:00", sendEmail: false, createdAt: atTime(-7, 10), updatedAt: atTime(-6, 10), created_at: atTime(-7, 10), updated_at: atTime(-6, 10) },
  ]

  const events = [
    {
      id: `${venue.siteID}-event-team-briefing`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      title: "Monthly team briefing",
      description: "Review trading results, guest feedback, and priorities for the month ahead.",
      type: "meeting",
      startDate: atTime(3, 10),
      endDate: atTime(3, 11),
      startTime: "10:00",
      endTime: "11:00",
      location: venue.name,
      isVirtual: false,
      organizer: opsManager?.id || "demo-manager",
      organizerName: opsManager?.name,
      attendees: employees.slice(0, 18).map((employee) => employee.id),
      maxAttendees: 30,
      isPublic: true,
      requiresRSVP: true,
      status: "published",
      tags: ["briefing", "operations"],
      createdAt: atTime(-6, 9),
      updatedAt: atTime(-1, 9),
      created_at: atTime(-6, 9),
      updated_at: atTime(-1, 9),
    },
    {
      id: `${venue.siteID}-event-training-day`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      title: venue.siteType === "bar" ? "Cocktail skills workshop" : "Guest experience workshop",
      description: "Hands-on development session for service standards and product knowledge.",
      type: "training",
      startDate: atTime(9, 14),
      endDate: atTime(9, 16),
      startTime: "14:00",
      endTime: "16:00",
      location: venue.name,
      isVirtual: false,
      organizer: kitchenManager?.id || opsManager?.id || "demo-manager",
      organizerName: kitchenManager?.name || opsManager?.name,
      attendees: employees.slice(4, 20).map((employee) => employee.id),
      maxAttendees: 20,
      isPublic: true,
      requiresRSVP: true,
      status: "published",
      tags: ["training", "skills"],
      createdAt: atTime(-4, 9),
      updatedAt: atTime(-1, 9),
      created_at: atTime(-4, 9),
      updated_at: atTime(-1, 9),
    },
    {
      id: `${venue.siteID}-event-social`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      title: "Team social",
      description: "Informal team get-together after the weekend trading period.",
      type: "social",
      startDate: atTime(16, 18),
      endDate: atTime(16, 20),
      startTime: "18:00",
      endTime: "20:00",
      location: venue.name,
      isVirtual: false,
      organizer: opsManager?.id || "demo-manager",
      organizerName: opsManager?.name,
      attendees: employees.slice(0, 24).map((employee) => employee.id),
      maxAttendees: 40,
      isPublic: true,
      requiresRSVP: false,
      status: "published",
      tags: ["social", "team"],
      createdAt: atTime(-3, 12),
      updatedAt: atTime(-1, 12),
      created_at: atTime(-3, 12),
      updated_at: atTime(-1, 12),
    },
  ]

  const trainings = employees.slice(0, 12).map((employee: any, index: number) => ({
    id: `${venue.siteID}-training-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    subsite_id: venue.subsiteID,
    employeeId: employee.id,
    employee_id: employee.id,
    employeeName: employee.name,
    title: index % 3 === 0 ? "Food safety refresher" : index % 3 === 1 ? "Guest experience coaching" : "Opening and closing procedures",
    description: "Seeded HR demo training record.",
    startDate: atTime(index - 6, 9),
    endDate: atTime(index - 6, 11),
    status: index % 4 === 0 ? "scheduled" : index % 4 === 1 ? "in_progress" : index % 4 === 2 ? "completed" : "completed",
    type: index % 3 === 0 ? "compliance" : index % 3 === 1 ? "skills" : "onboarding",
    provider: "1Stop Academy",
    location: venue.name,
    cost: index % 3 === 0 ? 35 : 0,
    notes: "Demo training progress for HR module.",
    completionRate: index % 4 === 0 ? 0 : index % 4 === 1 ? 55 : 100,
    createdAt: atTime(-20 + index, 9),
    updatedAt: atTime(-5 + index, 10),
    created_at: atTime(-20 + index, 9),
    updated_at: atTime(-5 + index, 10),
  }))

  const benefits = [
    { id: `${venue.siteID}-benefit-tronc`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Tronc participation", description: "Shared service charge and tips allocation for eligible team members.", type: "other", provider: "1Stop Payroll", cost: { employer: 0, employee: 0, frequency: "monthly" }, eligibility: { employmentTypes: ["full_time", "part_time"], waitingPeriod: 0, waitingPeriodUnit: "days", minimumHours: 8 }, coverageDetails: "Included for active hourly hospitality team members.", active: true, category: "Hospitality", status: "active", eligibilityRequirements: ["Active employment", "On rota"], createdAt: atTime(-45, 9), updatedAt: atTime(-2, 9), created_at: atTime(-45, 9), updated_at: atTime(-2, 9) },
    { id: `${venue.siteID}-benefit-meals`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Meals on shift", description: "Staff meal allowance for qualifying shifts.", type: "other", provider: venue.name, cost: { employer: 4.5, employee: 0, frequency: "weekly" }, eligibility: { employmentTypes: ["full_time", "part_time", "contract"], waitingPeriod: 0, waitingPeriodUnit: "days", minimumHours: 6 }, coverageDetails: "Available for shifts longer than six hours.", active: true, category: "Wellbeing", status: "active", eligibilityRequirements: ["Shift over six hours"], createdAt: atTime(-45, 9), updatedAt: atTime(-2, 9), created_at: atTime(-45, 9), updated_at: atTime(-2, 9) },
    { id: `${venue.siteID}-benefit-training`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Training budget", description: "Annual skills and compliance training support.", type: "other", provider: "1Stop Academy", cost: { employer: 250, employee: 0, frequency: "annually" }, eligibility: { employmentTypes: ["full_time", "part_time"], waitingPeriod: 1, waitingPeriodUnit: "months", minimumHours: 16 }, coverageDetails: "Covers approved hospitality courses and compliance renewals.", active: true, category: "Development", status: "active", eligibilityRequirements: ["Manager approval"], createdAt: atTime(-45, 9), updatedAt: atTime(-2, 9), created_at: atTime(-45, 9), updated_at: atTime(-2, 9) },
  ]

  const demoPeople = [
    { first: "Aisha", last: "Khan" },
    { first: "Oliver", last: "Smith" },
    { first: "Amelia", last: "Brown" },
    { first: "Noah", last: "Taylor" },
    { first: "Isla", last: "Wilson" },
    { first: "Leo", last: "Davies" },
    { first: "Mia", last: "Evans" },
    { first: "James", last: "Johnson" },
    { first: "Sofia", last: "Martinez" },
    { first: "Ethan", last: "White" },
    { first: "Grace", last: "Thomas" },
    { first: "Hugo", last: "Walker" },
    { first: "Zara", last: "Patel" },
    { first: "Luca", last: "Rossi" },
    { first: "Ella", last: "Clark" },
    { first: "Finn", last: "Lewis" },
    { first: "Chloe", last: "Hall" },
    { first: "Jack", last: "Young" },
    { first: "Ruby", last: "Allen" },
    { first: "Mason", last: "King" },
  ]

  const bookings = Array.from({ length: DEMO_BOOKING_COUNT }).map((_, index) => {
    // Spread across last 35 days, with busier Fri/Sat evenings.
    const dayOffset = (index % 35) - 21
    const dow = new Date(atTime(dayOffset, 0)).getDay() // 0 Sun .. 6 Sat
    const isWeekend = dow === 5 || dow === 6
    const isFriday = dow === 5

    const slotBase = isWeekend ? 18 : 12
    const slot = slotBase + (index % (isWeekend ? 5 : 4))
    const minute = index % 4 === 0 ? 0 : index % 4 === 1 ? 15 : index % 4 === 2 ? 30 : 45
    const bookingTime = atTime(dayOffset, slot, minute)

    const person = demoPeople[index % demoPeople.length]
    const customerIndex = index % DEMO_CUSTOMER_COUNT
    const hour = new Date(bookingTime).getHours()
    const isMorning = hour < 11
    const isLunch = hour >= 11 && hour < 15
    const isAfternoon = hour >= 15 && hour < 17
    const isEvening = hour >= 17

    const bookingTypeId =
      venue.siteType === "cafe"
        ? isMorning
          ? `${venue.siteID}-booking-type-breakfast`
          : isLunch
            ? (isWeekend ? `${venue.siteID}-booking-type-brunch` : `${venue.siteID}-booking-type-lunch`)
            : isAfternoon
              ? `${venue.siteID}-booking-type-coffee-cake`
              : index % 4 === 0
                ? `${venue.siteID}-booking-type-walkin`
                : `${venue.siteID}-booking-type-dining`
        : isEvening || isWeekend
          ? `${venue.siteID}-booking-type-dining`
          : index % 3 === 0
            ? `${venue.siteID}-booking-type-walkin`
            : `${venue.siteID}-booking-type-dining`

    // Status distribution: most confirmed/completed, some pending, small cancelled/no-show.
    const mod = index % 20
    const status =
      mod === 0
        ? "cancelled"
        : mod === 1
          ? "no-show"
          : mod === 2
            ? "pending"
            : mod === 3
              ? "seated"
              : bookingTime < Date.now() - 2 * 60 * 60 * 1000
                ? "completed"
                : "confirmed"
    const bookingStatusId =
      status === "confirmed"
        ? `${venue.siteID}-booking-status-confirmed`
        : status === "seated" || status === "completed"
          ? `${venue.siteID}-booking-status-seated`
          : status === "pending"
            ? `${venue.siteID}-booking-status-pending`
            : status === "no-show"
              ? `${venue.siteID}-booking-status-no-show`
              : `${venue.siteID}-booking-status-cancelled`
    const bookingTableId = `${venue.siteID}-table-${(index % DEMO_TABLE_COUNT) + 1}`
    const bookingTagId = index % 14 === 0 ? `${venue.siteID}-tag-vip` : index % 11 === 0 ? `${venue.siteID}-tag-birthday` : undefined
    const bookingTagName = bookingTagId?.includes("birthday") ? "Birthday" : bookingTagId?.includes("vip") ? "VIP" : undefined
    const bookingTypeName =
      bookingTypeId.includes("breakfast")
        ? "Breakfast"
        : bookingTypeId.includes("brunch")
          ? "Brunch"
          : bookingTypeId.includes("lunch")
            ? "Lunch"
            : bookingTypeId.includes("coffee-cake")
              ? "Coffee & Cake"
              : bookingTypeId.includes("walkin")
                ? "Walk-in"
                : venue.siteType === "restaurant"
                  ? "Dinner Reservation"
                  : venue.siteType === "bar"
                    ? "Table Reservation"
                    : "General Booking"

    const partySizeBase = isWeekend ? 2 + (index % 5) : 1 + (index % 4)
    const partySize = Math.min(venue.siteType === "bar" ? 12 : venue.siteType === "restaurant" ? 10 : 8, Math.max(1, partySizeBase))
    const avgSpend = Number(venue.averageSpend || 0) || 18
    const spendExpected = Math.round((partySize * avgSpend * (isWeekend ? 1.15 : 1)) * 100) / 100

    const source = index % 6 === 0 ? "phone" : index % 6 === 1 ? "walk_in" : index % 6 === 2 ? "instagram" : index % 6 === 3 ? "google" : "website"
    const occasion =
      bookingTagId?.includes("birthday") ? "birthday" : index % 29 === 0 ? "anniversary" : index % 41 === 0 ? "business_meeting" : ""
    const notes =
      bookingTagId?.includes("vip")
        ? "VIP guest — preferred seating if available."
        : occasion === "birthday"
          ? "Birthday — small cake plate requested."
          : index % 17 === 0
            ? "Allergy note: peanuts."
            : ""

    const bookingDateOnly = iso(bookingTime).slice(0, 10)
    return {
      id: `${venue.siteID}-booking-${index + 1}`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      subsite_id: venue.subsiteID,
      customerId: `${venue.siteID}-customer-${customerIndex + 1}`,
      customer_id: `${venue.siteID}-customer-${customerIndex + 1}`,
      customerName: `${person.first} ${person.last}`,
      firstName: person.first,
      lastName: person.last,
      email: `${slugify(person.first)}.${slugify(person.last)}@demo.1stop.local`,
      phone: `+44 7700 9${String(10000 + ((index * 37) % 89999)).slice(-5)}`,
      // Bookings UI (list/calendar/diary/reports) expects `date` as a `yyyy-MM-dd`
      // string and filters using strict equality. Keep the full ISO timestamp in
      // `bookingDate` for any consumers that need the original time.
      bookingDate: iso(bookingTime),
      date: bookingDateOnly,
      time: new Date(bookingTime).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }),
      arrivalTime: new Date(bookingTime).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }),
      startTime: new Date(bookingTime).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }),
      endTime: new Date(bookingTime + 90 * 60 * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }),
      guests: partySize,
      guestCount: partySize,
      partySize,
      covers: partySize,
      status,
      statusId: bookingStatusId,
      status_id: bookingStatusId,
      bookingTypeId,
      booking_type_id: bookingTypeId,
      bookingType: bookingTypeId,
      bookingTypeName,
      booking_type_name: bookingTypeName,
      tableId: bookingTableId,
      table_id: bookingTableId,
      tableIds: [bookingTableId],
      location: venue.subsiteID,
      locationId: venue.subsiteID,
      locationName: venue.siteType === "restaurant" ? "Dining Room" : venue.siteType === "cafe" ? "Main Floor" : venue.siteType === "pub" ? "Main Bar" : "Cocktail Floor",
      tagIds: bookingTagId ? [bookingTagId] : [],
      tags: bookingTagName ? [bookingTagName] : [],
      source,
      occasion,
      notes,
      spendExpected,
      totalAmount: spendExpected,
      depositAmount:
        bookingTypeId.includes("dining") && (venue.siteType === "restaurant" || venue.siteType === "bar") && partySize >= 6
          ? Math.round(partySize * 5)
          : 0,
      created_at: bookingTime - DAY_MS,
      updated_at: bookingTime - 2 * 60 * 60 * 1000,
      createdAt: iso(bookingTime - DAY_MS),
      updatedAt: iso(bookingTime - 2 * 60 * 60 * 1000),
    }
  })

  const bookingTables = Array.from({ length: DEMO_TABLE_COUNT }).map((_, index) => ({
    id: `${venue.siteID}-table-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    subsite_id: venue.subsiteID,
    name: `T${index + 1}`,
    capacity: 2 + (index % 3) * 2,
    order: index + 1,
    minPartySize: 2,
    maxPartySize: 2 + (index % 3) * 2,
    location: venue.siteType === "bar" ? "Main Lounge" : venue.siteType === "restaurant" ? "Dining Room" : venue.siteType === "pub" ? "Main Bar" : "Floor",
    locationId: venue.subsiteID,
    typeId: index % 2 === 0 ? `${venue.siteID}-table-type-standard` : `${venue.siteID}-table-type-window`,
    type_id: index % 2 === 0 ? `${venue.siteID}-table-type-standard` : `${venue.siteID}-table-type-window`,
    area: venue.siteType === "bar" ? "Main Lounge" : venue.siteType === "restaurant" ? "Dining Room" : "Floor",
    active: true,
    created_at: atTime(-40, 10),
    updated_at: atTime(-1, 11),
    createdAt: iso(atTime(-40, 10)),
    updatedAt: iso(atTime(-1, 11)),
  }))

  const tableTypes = [
    { id: `${venue.siteID}-table-type-standard`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Standard", description: "Standard service table", color: "#1f6feb", created_at: atTime(-35, 9), updated_at: atTime(-1, 9), createdAt: iso(atTime(-35, 9)), updatedAt: iso(atTime(-1, 9)) },
    { id: `${venue.siteID}-table-type-window`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: venue.siteType === "bar" ? "Booth" : "Window", description: "Preferred seating area", color: "#2da44e", created_at: atTime(-35, 9), updated_at: atTime(-1, 9), createdAt: iso(atTime(-35, 9)), updatedAt: iso(atTime(-1, 9)) },
  ]

  const bookingTypes = [
    // Cafe-style types (also reasonable fallbacks for other venue types).
    { id: `${venue.siteID}-booking-type-walkin`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Walk-in", description: "On-the-day guest seating", color: "#3b82f6", defaultDuration: 1.0, durationMinutes: 60, requiresDeposit: false, depositRequired: false, depositAmount: 0, autoSendPreorders: false, preorderProfileId: "", active: true, minAdvanceHours: 0, maxAdvanceDays: 7, depositType: "fixed", availableDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], availableTimeSlots: ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "13:00", "13:30", "14:00", "14:30"], created_at: atTime(-35, 9), updated_at: atTime(-1, 9), createdAt: iso(atTime(-35, 9)), updatedAt: iso(atTime(-1, 9)) },
    { id: `${venue.siteID}-booking-type-coffee-cake`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Coffee & Cake", description: "Short visit (coffee + cake)", color: "#a855f7", defaultDuration: 0.75, durationMinutes: 45, requiresDeposit: false, depositRequired: false, depositAmount: 0, autoSendPreorders: false, preorderProfileId: "", active: true, minAdvanceHours: 0, maxAdvanceDays: 14, depositType: "fixed", availableDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], availableTimeSlots: ["10:00", "10:30", "11:00", "11:30", "15:00", "15:30", "16:00"], created_at: atTime(-35, 9), updated_at: atTime(-1, 9), createdAt: iso(atTime(-35, 9)), updatedAt: iso(atTime(-1, 9)) },
    { id: `${venue.siteID}-booking-type-breakfast`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Breakfast", description: "Breakfast seating", color: "#f59e0b", defaultDuration: 1.25, durationMinutes: 75, requiresDeposit: false, depositRequired: false, depositAmount: 0, autoSendPreorders: false, preorderProfileId: "", active: true, minAdvanceHours: 1, maxAdvanceDays: 21, depositType: "fixed", availableDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], availableTimeSlots: ["09:00", "09:30", "10:00", "10:30", "11:00"], created_at: atTime(-35, 9), updated_at: atTime(-1, 9), createdAt: iso(atTime(-35, 9)), updatedAt: iso(atTime(-1, 9)) },
    { id: `${venue.siteID}-booking-type-brunch`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Brunch", description: "Brunch seating", color: "#10b981", defaultDuration: 1.5, durationMinutes: 90, requiresDeposit: false, depositRequired: false, depositAmount: 0, autoSendPreorders: false, preorderProfileId: "", active: true, minAdvanceHours: 1, maxAdvanceDays: 30, depositType: "fixed", availableDays: ["Saturday", "Sunday"], availableTimeSlots: ["10:30", "11:00", "11:30", "12:00", "12:30", "13:00"], created_at: atTime(-35, 9), updated_at: atTime(-1, 9), createdAt: iso(atTime(-35, 9)), updatedAt: iso(atTime(-1, 9)) },
    { id: `${venue.siteID}-booking-type-lunch`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Lunch", description: "Lunch booking", color: "#22c55e", defaultDuration: 1.5, durationMinutes: 90, requiresDeposit: false, depositRequired: false, depositAmount: 0, autoSendPreorders: false, preorderProfileId: "", active: true, minAdvanceHours: 1, maxAdvanceDays: 30, depositType: "fixed", availableDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], availableTimeSlots: ["12:00", "12:30", "13:00", "13:30", "14:00"], created_at: atTime(-35, 9), updated_at: atTime(-1, 9), createdAt: iso(atTime(-35, 9)), updatedAt: iso(atTime(-1, 9)) },
    // Generic booking/dining type for restaurant/bar/pubs.
    { id: `${venue.siteID}-booking-type-dining`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: venue.siteType === "restaurant" ? "Dinner Reservation" : venue.siteType === "bar" ? "Table Reservation" : "General Booking", description: "Advance booking with confirmation flow", color: "#14b8a6", defaultDuration: venue.siteType === "restaurant" ? 2 : 1.5, durationMinutes: venue.siteType === "restaurant" ? 120 : 90, requiresDeposit: venue.siteType === "bar" || venue.siteType === "restaurant", depositRequired: venue.siteType === "bar" || venue.siteType === "restaurant", depositAmount: venue.siteType === "bar" ? 10 : venue.siteType === "restaurant" ? 15 : 0, autoSendPreorders: venue.siteType !== "cafe", preorderProfileId: `${venue.siteID}-preorder-1`, active: true, minAdvanceHours: 1, maxAdvanceDays: 45, depositType: "fixed", availableDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], availableTimeSlots: ["17:30", "18:00", "18:30", "19:00", "19:30", "20:00"], created_at: atTime(-35, 9), updated_at: atTime(-1, 9), createdAt: iso(atTime(-35, 9)), updatedAt: iso(atTime(-1, 9)) },
  ]

  const bookingStatuses = [
    { id: `${venue.siteID}-booking-status-confirmed`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "confirmed", label: "Confirmed", description: "Booking confirmed with guest", color: "#2da44e", isDefault: true, allowsEditing: true, allowsSeating: true, countsAsAttended: false, active: true, order: 1, created_at: atTime(-35, 9), updated_at: atTime(-1, 9), createdAt: iso(atTime(-35, 9)), updatedAt: iso(atTime(-1, 9)) },
    { id: `${venue.siteID}-booking-status-seated`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "seated", label: "Seated", description: "Guest is currently seated", color: "#1f6feb", isDefault: false, allowsEditing: false, allowsSeating: true, countsAsAttended: true, active: true, order: 2, created_at: atTime(-35, 9), updated_at: atTime(-1, 9), createdAt: iso(atTime(-35, 9)), updatedAt: iso(atTime(-1, 9)) },
    { id: `${venue.siteID}-booking-status-pending`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "pending", label: "Pending", description: "Awaiting confirmation", color: "#d29922", isDefault: false, allowsEditing: true, allowsSeating: false, countsAsAttended: false, active: true, order: 3, created_at: atTime(-35, 9), updated_at: atTime(-1, 9), createdAt: iso(atTime(-35, 9)), updatedAt: iso(atTime(-1, 9)) },
    { id: `${venue.siteID}-booking-status-cancelled`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "cancelled", label: "Cancelled", description: "Booking cancelled by guest or venue", color: "#cf222e", isDefault: false, allowsEditing: false, allowsSeating: false, countsAsAttended: false, active: true, order: 4, created_at: atTime(-35, 9), updated_at: atTime(-1, 9), createdAt: iso(atTime(-35, 9)), updatedAt: iso(atTime(-1, 9)) },
    { id: `${venue.siteID}-booking-status-no-show`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "no-show", label: "No Show", description: "Guest did not attend", color: "#8b949e", isDefault: false, allowsEditing: false, allowsSeating: false, countsAsAttended: false, active: true, order: 5, created_at: atTime(-35, 9), updated_at: atTime(-1, 9), createdAt: iso(atTime(-35, 9)), updatedAt: iso(atTime(-1, 9)) },
  ]

  const customerPeople = [
    { first: "Aisha", last: "Khan" },
    { first: "Oliver", last: "Smith" },
    { first: "Amelia", last: "Brown" },
    { first: "Noah", last: "Taylor" },
    { first: "Isla", last: "Wilson" },
    { first: "Leo", last: "Davies" },
    { first: "Mia", last: "Evans" },
    { first: "James", last: "Johnson" },
    { first: "Sofia", last: "Martinez" },
    { first: "Ethan", last: "White" },
    { first: "Grace", last: "Thomas" },
    { first: "Hugo", last: "Walker" },
    { first: "Zara", last: "Patel" },
    { first: "Luca", last: "Rossi" },
    { first: "Ella", last: "Clark" },
    { first: "Finn", last: "Lewis" },
    { first: "Chloe", last: "Hall" },
    { first: "Jack", last: "Young" },
    { first: "Ruby", last: "Allen" },
    { first: "Mason", last: "King" },
  ]

  const bookingCustomers = Array.from({ length: DEMO_CUSTOMER_COUNT }).map((_, index) => {
    const p = customerPeople[index % customerPeople.length]
    const created = atTime(-(60 - index), 10 + (index % 7))
    const updated = atTime(-(index % 25), 14 + (index % 6))
    const email = `${slugify(p.first)}.${slugify(p.last)}@demo.1stop.local`
    return {
    id: `${venue.siteID}-customer-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    firstName: p.first,
    lastName: p.last,
    name: `${p.first} ${p.last}`,
    email,
    phone: `+44 7700 9${String(10000 + ((index * 91) % 89999)).slice(-5)}`,
    visits: 1 + index,
    lastVisitAt: iso(atTime(-(index % 28), 13 + (index % 6), (index % 4) * 15)),
    vip: index === 0 || index === 4,
    created_at: created,
    updated_at: updated,
    createdAt: iso(created),
    updatedAt: iso(updated),
    marketingOptIn: index % 3 !== 0,
    tags: index === 0 ? ["VIP"] : index === 4 ? ["VIP"] : [],
  }
  })

  const bookingTags = [
    { id: `${venue.siteID}-tag-vip`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "VIP", color: "#bf8700", created_at: atTime(-21, 9), updated_at: atTime(-1, 9), createdAt: iso(atTime(-21, 9)), updatedAt: iso(atTime(-1, 9)) },
    { id: `${venue.siteID}-tag-birthday`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Birthday", color: "#8250df", created_at: atTime(-21, 9), updated_at: atTime(-1, 9), createdAt: iso(atTime(-21, 9)), updatedAt: iso(atTime(-1, 9)) },
  ]

  const preorderProfiles = [
    {
      id: `${venue.siteID}-preorder-1`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      name: venue.siteType === "restaurant" ? "Tasting Menu Preorder" : venue.siteType === "bar" ? "Bottle Service Preorder" : "Group Booking Preorder",
      minimumCovers: 6,
      courses: venue.siteType === "restaurant" ? ["Welcome", "Starter", "Main", "Dessert"] : ["Arrival", "Main Service"],
      active: true,
      created_at: atTime(-18, 9),
      updated_at: atTime(-1, 9),
    },
  ]

  const waitlist = Array.from({ length: DEMO_WAITLIST_COUNT }).map((_, index) => ({
    id: `${venue.siteID}-waitlist-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    customer_name: bookingCustomers[index % bookingCustomers.length]?.name || `Walk-in Party ${index + 1}`,
    name: bookingCustomers[index % bookingCustomers.length]?.name || `Walk-in Party ${index + 1}`,
    contact: bookingCustomers[index % bookingCustomers.length]?.phone || `+44 7700 8002${index % 10}`,
    covers: Math.min(8, 2 + (index % 6)),
    partySize: Math.min(8, 2 + (index % 6)),
    requested_time: iso(atTime(0, 11 + (index % 6) * 1.5, (index % 4) * 15)),
    status: index % 5 === 0 ? "left" : index % 5 === 1 ? "notified" : index % 5 === 2 ? "seated" : "waiting",
    notes: index % 9 === 0 ? "Can do outdoor seating." : index % 11 === 0 ? "Pram space needed." : "",
    created_at: atTime(0, 10 + Math.floor(index / 2), (index % 4) * 15),
    updated_at: atTime(0, 10 + Math.floor(index / 2), (index % 4) * 15 + 7),
    timeAdded: iso(atTime(0, 10 + Math.floor(index / 2), (index % 4) * 15)),
  }))

  const floorPlans = [
    {
      id: `${venue.siteID}-floorplan-main`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      subsite_id: venue.subsiteID,
      name: venue.siteType === "restaurant" ? "Dining Room Layout" : venue.siteType === "bar" ? "Main Cocktail Floor" : venue.siteType === "pub" ? "Main Bar Layout" : "Cafe Floor Layout",
      width: 1200,
      height: 800,
      active: true,
      created_at: atTime(-20, 9),
      updated_at: atTime(-1, 9),
      createdAt: iso(atTime(-20, 9)),
      updatedAt: iso(atTime(-1, 9)),
    },
  ]

  const floorPlanTables = bookingTables.map((table, index) => ({
    id: `${venue.siteID}-floor-table-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    floor_plan_id: floorPlans[0].id,
    floorPlanId: floorPlans[0].id,
    table_id: table.id,
    tableId: table.id,
    name: table.name,
    shape: index % 2 === 0 ? "round" : "square",
    x: 110 + (index % 3) * 220,
    y: 120 + Math.floor(index / 3) * 220,
    width: 90,
    height: 90,
    covers: table.capacity,
    seats: table.capacity,
    created_at: atTime(-20, 9),
    updated_at: atTime(-1, 9),
  }))

  ;(floorPlans[0] as any).tables = floorPlanTables

  const bookingMessages = bookings.flatMap((booking, index) => [
    {
      id: `${booking.id}-message-1`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      booking_id: booking.id,
      direction: "outbound",
      channel: index % 2 === 0 ? "sms" : "email",
      body: index % 2 === 0 ? `Booking reminder for ${venue.name} at ${booking.time}.` : `Thanks for booking ${venue.name}. We look forward to welcoming you.`,
      created_at: booking.created_at,
      updated_at: booking.created_at,
    },
  ])

  const bookingSettings = [
    {
      id: `${venue.siteID}-booking-settings`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      openTimes: {
        Monday: ["09:00", "17:00"],
        Tuesday: ["09:00", "17:00"],
        Wednesday: ["09:00", "17:00"],
        Thursday: ["09:00", venue.siteType === "bar" ? "00:00" : "21:00"],
        Friday: ["09:00", venue.siteType === "bar" ? "01:00" : "22:00"],
        Saturday: ["09:00", venue.siteType === "bar" ? "01:00" : "22:00"],
        Sunday: ["10:00", "18:00"],
      },
      bookingTypes: {
        [`${venue.siteID}-booking-type-walkin`]: true,
        [`${venue.siteID}-booking-type-dining`]: true,
      },
      businessHours: [
        { day: "Monday", open: "09:00", close: "17:00" },
        { day: "Tuesday", open: "09:00", close: "17:00" },
        { day: "Wednesday", open: "09:00", close: "17:00" },
        { day: "Thursday", open: "09:00", close: venue.siteType === "bar" ? "00:00" : "21:00" },
        { day: "Friday", open: "09:00", close: venue.siteType === "bar" ? "01:00" : "22:00" },
        { day: "Saturday", open: "09:00", close: venue.siteType === "bar" ? "01:00" : "22:00" },
        { day: "Sunday", open: "10:00", close: "18:00" },
      ],
      blackoutDates: [],
      allowOnlineBookings: true,
      maxDaysInAdvance: 45,
      minHoursInAdvance: 1,
      timeSlotInterval: 15,
      defaultDuration: venue.siteType === "restaurant" ? 2 : 1.5,
      maxPartySize: venue.siteType === "bar" ? 12 : venue.siteType === "restaurant" ? 10 : 8,
      slotIntervalMinutes: 15,
      leadTimeDays: 45,
      allowWalkIns: true,
      autoConfirm: venue.siteType === "cafe",
      created_at: atTime(-15, 9),
      updated_at: atTime(-1, 9),
      createdAt: iso(atTime(-15, 9)),
      updatedAt: iso(atTime(-1, 9)),
    },
  ]

  const bookingStats = [
    {
      id: `${venue.siteID}-booking-stats`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      confirmedCount: bookings.filter((row) => row.status === "confirmed").length,
      pendingCount: bookings.filter((row) => row.status === "pending").length,
      seatedCount: bookings.filter((row) => row.status === "seated").length,
      coversToday: bookings.filter((row) => String(row.date).slice(0, 10) === iso(atTime(0, 0)).slice(0, 10)).reduce((sum, row) => sum + Number(row.covers || 0), 0),
      noShowRate: 0.04 + venueIndex * 0.01,
      averageSpend: venue.averageSpend,
      created_at: atTime(0, 9),
      updated_at: atTime(0, 9),
    },
  ]

  let stockItems: any[] = []
  let stockProducts: any[] = []

  // Each venue gets its own realistic product catalogue rather than generic
  // "Draft Beer Item N" placeholders. Mirror the catalogue into the legacy items list
  // so the Items screen is populated without showing the old fake rows.
  const venueProductBuilder =
    venue.siteType === "pub"
      ? buildFoxLanternPubProducts
      : venue.siteType === "restaurant"
        ? buildOakTableRestaurantProducts
        : venue.siteType === "bar"
          ? buildNorthlightBarProducts
          : buildHarbourCafeProducts

  stockProducts = venueProductBuilder(venue.siteID) as any

  stockItems = ((stockProducts || []) as any[]).map((p: any, index: number) => {
    const purchaseUnit = Array.isArray(p?.purchase?.units) ? p.purchase.units[0] : null
    const costPrice = Number(purchaseUnit?.price ?? p?.purchasePrice ?? p?.costPrice ?? 0) || 0
    const sellUnit = Array.isArray(p?.sale?.units) ? p.sale.units[0] : null
    const sellingPrice = Number(sellUnit?.price ?? p?.salesPrice ?? p?.sellingPrice ?? 0) || 0
    const category = String(p?.categoryName || p?.category || p?.categoryId || p?.salesCategoryId || "Uncategorised")
    const unit = String(purchaseUnit?.measureName || purchaseUnit?.measure || p?.unit || "each")

    return {
      id: String(p?.id || `${venue.siteID}-stock-item-derived-${index + 1}`),
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      name: String(p?.name || `Item ${index + 1}`),
      description: String(p?.description || ""),
      sku: String(p?.sku || ""),
      barcode: String(p?.barcode || ""),
      category,
      supplier: String(p?.supplierName || ""),
      costPrice,
      sellingPrice,
      currentStock: Number(p?.predictedStock ?? p?.stockLevel ?? p?.currentStock ?? 0) || 0,
      reorderLevel: Number(p?.purchase?.reorderLevel ?? p?.reorderLevel ?? 0) || 0,
      maxStock: Number(p?.purchase?.maxStock ?? p?.maxStock ?? 0) || undefined,
      unit,
      trackStock: p?.type === "recipe" ? false : true,
      active: p?.active !== false,
      createdAt: typeof p?.created_at === "number" ? iso(p.created_at) : iso(atTime(-20, 9)),
      updatedAt: typeof p?.updated_at === "number" ? iso(p.updated_at) : iso(atTime(-1, 9)),
      created_at: typeof p?.created_at === "number" ? p.created_at : atTime(-20, 9),
      updated_at: typeof p?.updated_at === "number" ? p.updated_at : atTime(-1, 9),
    }
  }) as any

  const stockCourses = [
    {
      id: `${venue.siteID}-stock-course-drinks`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      name: venue.siteType === "restaurant" ? "Beverage Stock" : "Drinks Stock",
      description: "Stock used for bar, drinks service and beverage sales.",
      color: "#2563eb",
      displayOrder: 0,
      order: 1,
      duration: 60,
      price: 0,
      active: true,
      isDefault: true,
      createdAt: iso(atTime(-22, 9)),
      updatedAt: iso(atTime(-1, 9)),
      created_at: atTime(-22, 9),
      updated_at: atTime(-1, 9),
    },
    {
      id: `${venue.siteID}-stock-course-food`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      name:
        venue.siteType === "bar"
          ? "Bar Food"
          : venue.siteType === "cafe"
            ? "Cafe Food"
            : "Kitchen Stock",
      description: "Food, kitchen and prepared-product stock course.",
      color: "#16a34a",
      displayOrder: 1,
      order: 2,
      duration: 60,
      price: 0,
      active: true,
      isDefault: false,
      createdAt: iso(atTime(-22, 9)),
      updatedAt: iso(atTime(-1, 9)),
      created_at: atTime(-22, 9),
      updated_at: atTime(-1, 9),
    },
    {
      id: `${venue.siteID}-stock-course-consumables`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      name: "Consumables",
      description: "Service, packaging, cleaning and non-saleable consumables.",
      color: "#f59e0b",
      displayOrder: 2,
      order: 3,
      duration: 60,
      price: 0,
      active: true,
      isDefault: false,
      createdAt: iso(atTime(-18, 9)),
      updatedAt: iso(atTime(-1, 9)),
      created_at: atTime(-18, 9),
      updated_at: atTime(-1, 9),
    },
  ]

  const stockCounts = stockItems.slice(0, DEMO_STOCK_COUNT_COUNT).map((item, index) => ({
    id: `${item.id}-count-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    item_id: item.id,
    item_name: item.name,
    countedQuantity: item.quantity - index,
    variance: -index,
    status: "submitted",
    counted_at: atTime(-(index % 21) - 1, 22, 15),
    created_at: atTime(-(index % 21) - 1, 22, 15),
    updated_at: atTime(-(index % 21) - 1, 22, 20),
  }))

  const stockLocations = [
    {
      id: `${venue.siteID}-location-1`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      name: "Main Store",
      description: "Primary stock room",
      created_at: atTime(-60, 10),
      updated_at: atTime(-2, 9),
    },
    {
      id: `${venue.siteID}-location-2`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      name: venue.siteType === "restaurant" ? "Kitchen Fridge" : "Back Bar",
      description: "Fast-access service stock",
      created_at: atTime(-60, 10),
      updated_at: atTime(-1, 9),
    },
  ]

  const stockTransfers = [
    {
      id: `${venue.siteID}-transfer-1`,
      groupId: `${venue.siteID}-transfer-1`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      subsite_id: venue.subsiteID,
      date: iso(atTime(-3, 0)).slice(0, 10),
      dateUK: iso(atTime(-3, 0)).slice(0, 10),
      timeUK: "15:20",
      status: "Approved",
      approvedBySource: true,
      approvedByDestination: true,
      sourceApprovedAt: iso(atTime(-3, 15, 35)),
      destinationApprovedAt: iso(atTime(-3, 16, 10)),
      stockAdjustedAt: iso(atTime(-3, 16, 12)),
      stockAdjustedBy: "admin-support",
      reference: `${slugify(venue.siteType).toUpperCase()}-TR-001`,
      description: `Transfer to ${venues[(venueIndex + 1) % venues.length].name}`,
      notes: "Demo inter-site top-up transfer.",
      transferType: "sent",
      fromSiteId: venue.siteID,
      fromSubsiteId: venue.subsiteID,
      toSiteId: venues[(venueIndex + 1) % venues.length].siteID,
      toSubsiteId: venues[(venueIndex + 1) % venues.length].subsiteID,
      fromLocation: stockLocations[0].name,
      toLocation: stockLocations[1].name,
      createdBy: opsManager?.id || "admin-support",
      items: stockProducts.slice(0, 4).map((product: any, itemIndex: number) => ({
        productId: product.id,
        productName: product.name,
        measureId: product?.purchase?.defaultMeasure || product?.purchase?.units?.[0]?.measure || "",
        unitName: product?.purchaseMeasure || product?.purchase?.units?.[0]?.measureName || "Unit",
        quantity: 2 + itemIndex,
      })),
      createdAt: iso(atTime(-3, 15, 20)),
      updatedAt: iso(atTime(-3, 16, 12)),
      created_at: atTime(-3, 15, 20),
      updated_at: atTime(-3, 16, 12),
    },
    {
      id: `${venues[(venueIndex + venues.length - 1) % venues.length].siteID}-transfer-1`,
      groupId: `${venues[(venueIndex + venues.length - 1) % venues.length].siteID}-transfer-1`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      subsite_id: venue.subsiteID,
      date: iso(atTime(-4, 0)).slice(0, 10),
      dateUK: iso(atTime(-4, 0)).slice(0, 10),
      timeUK: "11:45",
      status: "Approved",
      approvedBySource: true,
      approvedByDestination: true,
      sourceApprovedAt: iso(atTime(-4, 12, 5)),
      destinationApprovedAt: iso(atTime(-4, 12, 30)),
      stockAdjustedAt: iso(atTime(-4, 12, 32)),
      stockAdjustedBy: "admin-support",
      reference: `${slugify(venue.siteType).toUpperCase()}-TR-IN`,
      description: `Transfer from ${venues[(venueIndex + venues.length - 1) % venues.length].name}`,
      notes: "Demo received inter-site transfer.",
      transferType: "received",
      fromSiteId: venues[(venueIndex + venues.length - 1) % venues.length].siteID,
      fromSubsiteId: venues[(venueIndex + venues.length - 1) % venues.length].subsiteID,
      toSiteId: venue.siteID,
      toSubsiteId: venue.subsiteID,
      fromLocation: "Main Store",
      toLocation: stockLocations[1].name,
      createdBy: "admin-support",
      items: stockProducts.slice(4, 8).map((product: any, itemIndex: number) => ({
        productId: product.id,
        productName: product.name,
        measureId: product?.purchase?.defaultMeasure || product?.purchase?.units?.[0]?.measure || "",
        unitName: product?.purchaseMeasure || product?.purchase?.units?.[0]?.measureName || "Unit",
        quantity: 1 + itemIndex,
      })),
      createdAt: iso(atTime(-4, 11, 45)),
      updatedAt: iso(atTime(-4, 12, 32)),
      created_at: atTime(-4, 11, 45),
      updated_at: atTime(-4, 12, 32),
    },
  ]

  const venueSupplierBuilder =
    venue.siteType === "pub"
      ? buildFoxLanternPubSuppliers
      : venue.siteType === "restaurant"
        ? buildOakTableRestaurantSuppliers
        : venue.siteType === "bar"
          ? buildNorthlightBarSuppliers
          : buildHarbourCafeSuppliers

  const stockSuppliers = venueSupplierBuilder(venue.siteID) as any

  // Derive counts / purchases / par levels from each venue's real product list.
  const demoPurchases: any[] = buildHarbourCafePurchases(venue.siteID, stockSuppliers, stockProducts)
  const demoStockSales: any[] = buildHarbourCafeStockSales(venue.siteID, stockProducts)
  const demoParLevels: any[] = buildVenueParLevels(venue.siteID, stockProducts)
  const demoParLevelProfiles: any[] = buildVenueParLevelProfiles(venue.siteID, stockProducts)
  const stockCountsOverride: any[] = buildHarbourCafeStockCounts(venue.siteID, stockProducts, stockSuppliers)

  const purchaseOrders =
    Array.isArray(demoPurchases) && demoPurchases.length > 0
      ? demoPurchases
      : Array.from({ length: DEMO_PURCHASE_ORDER_COUNT }).map((_, index) => ({
          id: `${venue.siteID}-purchase-order-${index + 1}`,
          company_id: ADMIN_DEMO_COMPANY_ID,
          site_id: venue.siteID,
          supplier_id: stockSuppliers[index % stockSuppliers.length].id,
          supplier_name: stockSuppliers[index % stockSuppliers.length].name,
          status: index % 4 === 0 ? "ordered" : index % 4 === 1 ? "received" : index % 4 === 2 ? "draft" : "part_received",
          expected_delivery: iso(atTime((index % 14) - 4, 8 + (index % 6))),
          total_value: 265 + venueIndex * 80 + index * 48,
          item_count: 4 + (index % 8),
          created_at: atTime(-(index % 16) - 1, 10 + (index % 5)),
          updated_at: atTime((index % 4 === 1 ? -1 : 0), 8 + (index % 7)),
        }))

  const stockTargets = [
    {
      id: `${venue.siteID}-stock-target-1`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      name: "Weekly Waste Target",
      metric: "waste_percentage",
      target: 2.5 + venueIndex * 0.3,
      actual: 2.1 + venueIndex * 0.25,
      period: "weekly",
      created_at: atTime(-12, 9),
      updated_at: atTime(0, 8),
    },
  ]

  const stockIntegrations = [
    {
      id: `${venue.siteID}-stock-integration-1`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      name: "Supplier Portal Sync",
      provider: "demo-supplier-hub",
      status: "connected",
      lastSyncAt: iso(atTime(0, 5, 30)),
      created_at: atTime(-22, 9),
      updated_at: atTime(0, 5, 30),
    },
  ]

  const stockSettings = [
    {
      id: `${venue.siteID}-stock-settings`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      autoVarianceAlerts: true,
      defaultCountFrequency: "weekly",
      allowNegativeStock: false,
      created_at: atTime(-12, 9),
      updated_at: atTime(-1, 9),
    },
  ]

  const financeBasePath = `${companyPath()}/finance`
  const financeAccounts = [
    {
      id: `${venue.siteID}-finance-account-sales`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      base_path: financeBasePath,
      code: `4${venue.siteID.slice(-1)}00`,
      name: `${venue.name} Sales`,
      type: "revenue",
      balance: 12650 + venue.covers * 19,
      currency: "GBP",
      created_at: atTime(-90, 9),
      updated_at: atTime(0, 8),
    },
    {
      id: `${venue.siteID}-finance-account-cogs`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      base_path: financeBasePath,
      code: `5${venue.siteID.slice(-1)}10`,
      name: `${venue.name} Cost of Sales`,
      type: "expense",
      balance: 4950 + venue.covers * 7,
      currency: "GBP",
      created_at: atTime(-90, 9),
      updated_at: atTime(0, 8),
    },
  ]

  const financeContacts = [
    {
      id: `${venue.siteID}-contact-supplier`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      name: `${venue.name} Primary Supplier`,
      type: "supplier",
      email: `${slugify(venue.siteType)}-supplier@demo.1stop.local`,
      phone: "+44 20 7000 2000",
      created_at: atTime(-70, 9),
      updated_at: atTime(-2, 9),
    },
    {
      id: `${venue.siteID}-contact-corporate`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      name: `${venue.name} Corporate Bookings`,
      type: "customer",
      email: `${slugify(venue.siteType)}-events@demo.1stop.local`,
      phone: "+44 20 7000 3000",
      created_at: atTime(-65, 9),
      updated_at: atTime(-1, 9),
    },
  ]

  const financeBills = [
    {
      id: `${venue.siteID}-bill-1`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      base_path: financeBasePath,
      supplierName: financeContacts[0].name,
      amount: 1280 + venue.averageSpend * 10,
      status: "due",
      dueDate: iso(atTime(2, 0)),
      issueDate: iso(atTime(-5, 0)),
      created_at: atTime(-5, 8),
      updated_at: atTime(-1, 14),
    },
    {
      id: `${venue.siteID}-bill-2`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      base_path: financeBasePath,
      supplierName: "Utilities Provider",
      amount: 640,
      status: "paid",
      dueDate: iso(atTime(-3, 0)),
      issueDate: iso(atTime(-10, 0)),
      created_at: atTime(-10, 8),
      updated_at: atTime(-3, 16),
    },
  ]

  const financeInvoices = Array.from({ length: 18 }).map((_, index) => {
    // Ensure invoices exist in "Today" / last 7 days ranges.
    const dayOffset = -(index % 10) // 0..-9
    const created = atTime(dayOffset, 9 + (index % 7), (index % 4) * 15)
    const customer = financeContacts[1 + (index % Math.max(1, financeContacts.length - 1))]?.name || financeContacts[0]?.name || "Customer"
    const gross = Math.round((220 + (index % 7) * 85 + (index % 3) * 40 + venue.averageSpend * (2 + (index % 5))) * 100) / 100
    const vatRate = 0.2
    const net = Math.round((gross / (1 + vatRate)) * 100) / 100
    const tax = Math.round((gross - net) * 100) / 100
    const status = index < 12 ? "paid" : index < 16 ? "sent" : "draft"
    return {
      id: `${venue.siteID}-invoice-${index + 1}`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      base_path: financeBasePath,
      customerName: customer,
      customer: customer,
      status,
      invoiceDate: iso(created),
      dueDate: iso(atTime(dayOffset + 14, 0)),
      // common amount fields used across UI reducers
      amount: gross,
      totalAmount: gross,
      grossAmount: gross,
      netAmount: net,
      taxAmount: tax,
      vatAmount: tax,
      created_at: created,
      updated_at: created,
      createdAt: iso(created),
      updatedAt: iso(created),
    }
  })

  const financeTransactions = Array.from({ length: DEMO_FINANCE_TRANSACTION_COUNT }).map((_, index) => ({
    id: `${venue.siteID}-transaction-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    base_path: financeBasePath,
    account_id: financeAccounts[index % financeAccounts.length].id,
    accountId: financeAccounts[index % financeAccounts.length].id,
    contact_id: financeContacts[index % financeContacts.length].id,
    contactId: financeContacts[index % financeContacts.length].id,
    description: index % 2 === 0 ? "Card takings settlement" : "Supplier payment",
    amount: index % 2 === 0 ? 420 + index * 65 : -(110 + index * 35),
    date: iso(atTime((index % 35) - 14, 9 + (index % 8))),
    status: index === 0 ? "pending" : "posted",
    created_at: atTime((index % 35) - 14, 9 + (index % 8)),
    updated_at: atTime((index % 35) - 14, 10 + (index % 8)),
  }))

  const financePayments = [
    {
      id: `${venue.siteID}-payment-1`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      amount: 640,
      method: "bank_transfer",
      status: "completed",
      paidAt: iso(atTime(-3, 16)),
      created_at: atTime(-3, 16),
      updated_at: atTime(-3, 16),
    },
  ]

  const financeBudgets = [
    {
      id: `${venue.siteID}-budget-1`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      base_path: financeBasePath,
      name: `${venue.name} Weekly Budget`,
      // Fields used by dashboards (budget vs actual).
      budgeted: 9500 + venue.covers * 20,
      actual: Math.round((8800 + venue.covers * 18) * (0.95 + 0.12 * ((venueIndex + 1) % 3))) ,
      amount: 9500 + venue.covers * 20,
      period: "weekly",
      is_active: true,
      startDate: iso(atTime(-2, 0)),
      endDate: iso(atTime(4, 23, 59)),
      created_at: atTime(-14, 9),
      updated_at: atTime(-1, 10),
    },
    {
      id: `${venue.siteID}-budget-2`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      base_path: financeBasePath,
      name: `${venue.name} Monthly Budget`,
      budgeted: 42000 + venue.covers * 80,
      actual: Math.round((40500 + venue.covers * 74) * (0.96 + 0.08 * (venueIndex % 4))) ,
      period: "monthly",
      is_active: true,
      startDate: iso(atTime(-30, 0)),
      endDate: iso(atTime(0, 23, 59)),
      created_at: atTime(-40, 9),
      updated_at: atTime(-1, 10),
    },
  ]

  const financeJournals = Array.from({ length: 3 }).map((_, index) => ({
    id: `${venue.siteID}-journal-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    base_path: financeBasePath,
    reference: `JRNL-${venueIndex + 1}0${index + 1}`,
    description: index === 0 ? "Daily takings accrual" : index === 1 ? "Supplier invoice posting" : "Payroll cost allocation",
    status: index === 0 ? "draft" : index === 1 ? "posted" : "approved",
    postedAt: index === 0 ? null : iso(atTime(-index, 18)),
    amount: 320 + index * 180,
    created_at: atTime(-(index + 1), 17),
    updated_at: atTime(-(index === 0 ? 0 : index), 18),
  }))

  const financeDimensions = [
    { id: `${venue.siteID}-dimension-department`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Department", values: ["Operations", "Kitchen", "Bar"], created_at: atTime(-25, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-dimension-service`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Service Period", values: ["Breakfast", "Lunch", "Dinner"], created_at: atTime(-25, 9), updated_at: atTime(-1, 9) },
  ]

  const financePeriodLocks = [
    { id: `${venue.siteID}-period-lock-1`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, month: "2026-03", locked: true, lockedBy: "Admin Demo", created_at: atTime(-20, 9), updated_at: atTime(-3, 18) },
  ]

  const financeOpeningBalances = financeAccounts.map((account, index) => ({
    id: `${account.id}-opening-balance`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    account_id: account.id,
    amount: index === 0 ? 10500 + venueIndex * 200 : -3800 - venueIndex * 150,
    asOf: "2026-04-01",
    created_at: atTime(-24, 9),
    updated_at: atTime(-24, 9),
  }))

  const financeSettings = [
    {
      id: `${venue.siteID}-finance-settings`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      defaultCurrency: "GBP",
      taxRate: 20,
      budgetAlertPercent: 90,
      created_at: atTime(-20, 9),
      updated_at: atTime(-1, 9),
    },
  ]

  const financeIntegrations = [
    {
      id: `${venue.siteID}-finance-integration-1`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      name: "Accounting Export",
      provider: "demo-ledger",
      status: "connected",
      lastSyncAt: iso(atTime(0, 6)),
      created_at: atTime(-20, 9),
      updated_at: atTime(0, 6),
    },
  ]

  // Per-venue POS item catalogues so the Item Sales / Top Items / Sales by Category
  // widgets show realistic, on-brand items for each venue type (and not just cafe
  // espresso-shop items for the pub/restaurant/bar).
  type PosItem = { name: string; categoryName: string; group: string; course: string; price: number }
  const posItemCatalogByType: Record<string, PosItem[]> = {
    cafe: [
      { name: "Flat White", categoryName: "Coffee", group: "hot-drinks", course: "drinks", price: 3.6 },
      { name: "Latte", categoryName: "Coffee", group: "hot-drinks", course: "drinks", price: 3.9 },
      { name: "Cappuccino", categoryName: "Coffee", group: "hot-drinks", course: "drinks", price: 3.7 },
      { name: "Americano", categoryName: "Coffee", group: "hot-drinks", course: "drinks", price: 3.2 },
      { name: "Croissant", categoryName: "Bakery", group: "food", course: "mains", price: 2.8 },
      { name: "Avocado Toast", categoryName: "Brunch", group: "food", course: "mains", price: 8.5 },
      { name: "Orange Juice", categoryName: "Cold Drinks", group: "cold-drinks", course: "drinks", price: 3.2 },
      { name: "Cake Slice", categoryName: "Desserts", group: "food", course: "dessert", price: 4.1 },
    ],
    pub: [
      { name: "Pint of Lager", categoryName: "Draught", group: "beer", course: "drinks", price: 5.4 },
      { name: "Pint of Cask Ale", categoryName: "Draught", group: "beer", course: "drinks", price: 5.2 },
      { name: "House Red Wine 175ml", categoryName: "Wine", group: "wine", course: "drinks", price: 6.2 },
      { name: "Gin & Tonic", categoryName: "Spirits", group: "spirits", course: "drinks", price: 7.5 },
      { name: "Pub Burger & Chips", categoryName: "Mains", group: "food", course: "mains", price: 14.5 },
      { name: "Fish & Chips", categoryName: "Mains", group: "food", course: "mains", price: 15.0 },
      { name: "Sunday Roast", categoryName: "Mains", group: "food", course: "mains", price: 16.5 },
      { name: "Bowl of Chips", categoryName: "Sides", group: "food", course: "sides", price: 4.0 },
    ],
    restaurant: [
      { name: "Sirloin Steak Frites", categoryName: "Mains", group: "food", course: "mains", price: 28.0 },
      { name: "Pan-Seared Salmon", categoryName: "Mains", group: "food", course: "mains", price: 24.0 },
      { name: "Spaghetti Carbonara", categoryName: "Pasta", group: "food", course: "mains", price: 18.5 },
      { name: "Caesar Salad", categoryName: "Starters", group: "food", course: "starters", price: 11.0 },
      { name: "House Red 175ml", categoryName: "Wine", group: "wine", course: "drinks", price: 8.5 },
      { name: "Sparkling Water", categoryName: "Soft Drinks", group: "drinks", course: "drinks", price: 4.0 },
      { name: "Tiramisu", categoryName: "Desserts", group: "food", course: "dessert", price: 8.5 },
      { name: "Espresso", categoryName: "Coffee", group: "hot-drinks", course: "drinks", price: 3.0 },
    ],
    bar: [
      { name: "Negroni", categoryName: "Cocktails", group: "cocktails", course: "drinks", price: 11.0 },
      { name: "Old Fashioned", categoryName: "Cocktails", group: "cocktails", course: "drinks", price: 12.5 },
      { name: "Espresso Martini", categoryName: "Cocktails", group: "cocktails", course: "drinks", price: 12.0 },
      { name: "Margarita", categoryName: "Cocktails", group: "cocktails", course: "drinks", price: 11.5 },
      { name: "Mojito", categoryName: "Cocktails", group: "cocktails", course: "drinks", price: 11.5 },
      { name: "House Red 175ml", categoryName: "Wine", group: "wine", course: "drinks", price: 9.0 },
      { name: "Bottled Lager", categoryName: "Beer", group: "beer", course: "drinks", price: 6.5 },
      { name: "Bar Snacks Board", categoryName: "Bar Bites", group: "food", course: "sides", price: 12.5 },
    ],
  }
  const posItemCatalog: PosItem[] = posItemCatalogByType[venue.siteType] || posItemCatalogByType.cafe

  // Build items first; each bill's total is the sum of its items so the
  // POS widgets that derive sales from bill.items aggregate correctly.
  // Short venue code used to make POS receipt / transaction numbers look like real
  // till output (e.g. `CAFE-20260603-0042`) instead of internal slugs.
  const venueCode = String(venue.siteType || "pos")
    .replace(/[^a-z0-9]/gi, "")
    .toUpperCase()
    .slice(0, 4) || "POS"

  const posBills = Array.from({ length: DEMO_POS_BILL_COUNT }).map((_, index) => {
    const opened = atTime(index < 10 ? 0 : index < 20 ? -1 : -2, 9 + (index % 11), (index * 7) % 60)
    const openedMs = Number(opened) || Date.now()
    const closedMs = openedMs + 18 * 60 * 1000
    const method = index % 5 === 0 ? "Cash" : index % 5 === 1 ? "Card" : index % 5 === 2 ? "Card" : index % 5 === 3 ? "Online" : "Card"
    const status = index % 9 === 0 ? "open" : "paid"

    // Realistic receipt number: <VENUE>-<YYYYMMDD>-<seq>. Used as the bill id so the
    // Bills page and POS dashboards show a believable reference rather than a slug.
    const seq = String(index + 1).padStart(4, "0")
    const dateCode = iso(opened).slice(0, 10).replace(/-/g, "")
    const billId = `${venueCode}-${dateCode}-${seq}`

    const a = posItemCatalog[index % posItemCatalog.length]
    const b = posItemCatalog[(index + 2) % posItemCatalog.length]
    const c = posItemCatalog[(index + 5) % posItemCatalog.length]
    const qa = 1 + (index % 3)
    const qb = 1
    const qc = index % 4 === 0 ? 1 : 0 // optional third line on every 4th bill
    const lineTotal = (item: PosItem, qty: number) => Math.round(item.price * qty * 100) / 100
    const items = [
      {
        id: `${billId}-L1`,
        bill_id: billId,
        company_id: ADMIN_DEMO_COMPANY_ID,
        site_id: venue.siteID,
        group_id: `${venue.siteID}-group-${a.group}`,
        course_id: `${venue.siteID}-course-${a.course}`,
        name: a.name,
        itemName: a.name,
        productName: a.name,
        categoryName: a.categoryName,
        category: a.categoryName,
        groupName: a.group,
        courseName: a.course,
        quantity: qa,
        qty: qa,
        price: a.price,
        unitPrice: a.price,
        totalPrice: lineTotal(a, qa),
        total: lineTotal(a, qa),
        amount: lineTotal(a, qa),
        created_at: opened,
        updated_at: closedMs,
      },
      {
        id: `${billId}-L2`,
        bill_id: billId,
        company_id: ADMIN_DEMO_COMPANY_ID,
        site_id: venue.siteID,
        group_id: `${venue.siteID}-group-${b.group}`,
        course_id: `${venue.siteID}-course-${b.course}`,
        name: b.name,
        itemName: b.name,
        productName: b.name,
        categoryName: b.categoryName,
        category: b.categoryName,
        groupName: b.group,
        courseName: b.course,
        quantity: qb,
        qty: qb,
        price: b.price,
        unitPrice: b.price,
        totalPrice: lineTotal(b, qb),
        total: lineTotal(b, qb),
        amount: lineTotal(b, qb),
        created_at: opened,
        updated_at: closedMs,
      },
      ...(qc > 0
        ? [
            {
              id: `${billId}-L3`,
              bill_id: billId,
              company_id: ADMIN_DEMO_COMPANY_ID,
              site_id: venue.siteID,
              group_id: `${venue.siteID}-group-${c.group}`,
              course_id: `${venue.siteID}-course-${c.course}`,
              name: c.name,
              itemName: c.name,
              productName: c.name,
              categoryName: c.categoryName,
              category: c.categoryName,
              groupName: c.group,
              courseName: c.course,
              quantity: qc,
              qty: qc,
              price: c.price,
              unitPrice: c.price,
              totalPrice: lineTotal(c, qc),
              total: lineTotal(c, qc),
              amount: lineTotal(c, qc),
              created_at: opened,
              updated_at: closedMs,
            },
          ]
        : []),
    ]
    const total = Math.round(items.reduce((sum, line) => sum + line.totalPrice, 0) * 100) / 100
    const table = index < 6 ? bookingTables[index % bookingTables.length] : null
    const posTableId = table ? `${table.id}-pos` : null

    return {
      id: billId,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      subsite_id: venue.subsiteID,
      billNumber: billId,
      tableId: posTableId,
      table_id: posTableId,
      tableName: table?.name || "Walk-in",
      table_name: table?.name || "Walk-in",
      total,
      totalAmount: total,
      amount: total,
      status,
      paymentMethod: method,
      paymentType: method,
      // POS dashboards and the Item Sales tab iterate `bill.items[]` directly
      // (POS.tsx::itemSalesRows / buildPosSalesByCategoryData). Inline them so the
      // widgets aggregate without needing a separate posBillItems join.
      items,
      lineItems: items,
      openedAt: iso(opened),
      closedAt: status === "paid" ? iso(closedMs) : null,
      paidAt: status === "paid" ? iso(closedMs) : null,
      createdAt: iso(opened),
      updatedAt: iso(closedMs),
      created_at: opened,
      updated_at: closedMs,
    }
  })

  // Flat posBillItems list is still exposed via /pos/entities/billItems for
  // anything that reads the join collection directly.
  const posBillItems = posBills.flatMap((bill) =>
    (bill.items || []).map((item) => ({ ...item, bill_id: bill.id })),
  )

  const posSales = posBills.map((bill, index) => {
    // Realistic transaction reference, e.g. `CAFE-TXN-20260603-000042`.
    const txnDateCode = String(bill.createdAt || "").slice(0, 10).replace(/-/g, "")
    const txnSeq = String(index + 1).padStart(6, "0")
    return {
      id: `${venueCode}-TXN-${txnDateCode}-${txnSeq}`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      bill_id: bill.id,
      billNumber: bill.id,
      payment_type_id: index % 2 === 0 ? `${venue.siteID}-payment-card` : `${venue.siteID}-payment-cash`,
      device_id: index % 2 === 0 ? `${venue.siteID}-device-front` : `${venue.siteID}-device-handheld`,
      grossSales: bill.total,
      netSales: bill.total * 0.8333,
      vat: bill.total * 0.1667,
      soldAt: iso(atTime(0, 12 + index, 40)),
      created_at: atTime(0, 12 + index, 40),
      updated_at: atTime(0, 12 + index, 40),
    }
  })

  const posPaymentTypes = [
    { id: `${venue.siteID}-payment-card`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Card", active: true, created_at: atTime(-30, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-payment-cash`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Cash", active: true, created_at: atTime(-30, 9), updated_at: atTime(-1, 9) },
  ]

  const posDevices = [
    { id: `${venue.siteID}-device-front`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: `${venue.name} Front Till`, status: "online", created_at: atTime(-25, 9), updated_at: atTime(0, 8, 50) },
    { id: `${venue.siteID}-device-handheld`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: `${venue.name} Handheld`, status: "charging", created_at: atTime(-25, 9), updated_at: atTime(0, 8, 55) },
  ]

  const posTables = bookingTables.map((table) => ({
    id: `${table.id}-pos`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    subsite_id: venue.subsiteID,
    name: table.name,
    covers: table.capacity,
    active: true,
    created_at: table.created_at,
    updated_at: table.updated_at,
  }))

  const posDiscounts = [
    { id: `${venue.siteID}-discount-hh`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Happy Hour", type: "percentage", value: venue.siteType === "bar" ? 20 : 10, active: true, created_at: atTime(-18, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-discount-staff`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Staff Meal", type: "fixed", value: 5, active: true, created_at: atTime(-18, 9), updated_at: atTime(-1, 9) },
  ]

  const posPromotions = [
    { id: `${venue.siteID}-promotion-1`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: venue.siteType === "cafe" ? "Pastry Bundle" : venue.siteType === "pub" ? "Burger & Pint" : venue.siteType === "restaurant" ? "Pre-Theatre Menu" : "Two Cocktails Bundle", status: "active", startDate: iso(atTime(-2, 0)), endDate: iso(atTime(5, 23, 59)), created_at: atTime(-5, 9), updated_at: atTime(-1, 9) },
  ]

  const posCorrections = [
    { id: `${venue.siteID}-correction-1`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, reason: "Void duplicate item", amount: -4.5, approvedBy: employees[0].name, created_at: atTime(0, 13, 40), updated_at: atTime(0, 13, 42) },
  ]

  // Bag check is a cloakroom feature: customers check coats/bags in for a small fee
  // and collect them later. The UI keys off customerName/itemType/price/isReturned/
  // qrCode and a numeric `createdAt`, filtered to the selected day, so seed believable
  // same-day check-ins (a mix of still-held and already-returned items).
  const bagCheckSeeds: Array<{
    initials: string
    name: string
    phone: string
    itemType: "bag" | "coat" | "other"
    description: string
    returned: boolean
    hour: number
  }> = [
    { initials: "J.M.", name: "James Miller", phone: "07700 900118", itemType: "coat", description: "Navy wool overcoat", returned: true, hour: 12 },
    { initials: "S.K.", name: "Sara Khan", phone: "07700 900145", itemType: "bag", description: "Black leather holdall", returned: false, hour: 13 },
    { initials: "L.O.", name: "Liam O'Brien", phone: "07700 900162", itemType: "coat", description: "Grey parka with fur hood", returned: false, hour: 14 },
    { initials: "A.P.", name: "Aisha Patel", phone: "07700 900173", itemType: "bag", description: "Cabin trolley case", returned: true, hour: 15 },
    { initials: "T.W.", name: "Tom Wright", phone: "07700 900184", itemType: "other", description: "Umbrella and motorcycle helmet", returned: false, hour: 16 },
    { initials: "E.R.", name: "Ella Roberts", phone: "07700 900195", itemType: "coat", description: "Beige trench coat", returned: false, hour: 18 },
    { initials: "D.S.", name: "Daniel Singh", phone: "07700 900206", itemType: "bag", description: "Canvas rucksack", returned: true, hour: 19 },
  ]
  const bagCheckPrice = (type: string) => (type === "bag" ? 5 : type === "coat" ? 3 : 2)
  const posBagCheckItems = bagCheckSeeds.map((seed, index) => {
    const created = atTime(0, seed.hour, (index * 11) % 60)
    const returnedAt = seed.returned ? atTime(0, seed.hour + 2, (index * 7) % 60) : null
    return {
      id: `${venue.siteID}-bagcheck-${index + 1}`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      subsite_id: venue.subsiteID,
      customerName: seed.name,
      customerInitials: seed.initials,
      customerPhone: seed.phone,
      itemType: seed.itemType,
      description: seed.description,
      price: bagCheckPrice(seed.itemType),
      paymentMethod: index % 2 === 0 ? "card" : "cash",
      isReturned: seed.returned,
      returnedAt: returnedAt ? Number(returnedAt) : null,
      returnedBy: seed.returned ? employees[index % employees.length]?.name || "Floor Team" : null,
      qrCode: `BAG-${venueCode}-${String(index + 1).padStart(3, "0")}`,
      createdAt: Number(created),
      updatedAt: Number(returnedAt || created),
      created_at: created,
      updated_at: returnedAt || created,
    }
  })

  const posBagCheckConfig = [
    {
      id: `${venue.siteID}-bagcheck-config`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      bagPrice: 5,
      coatPrice: 3,
      otherPrice: 2,
      requirePhone: false,
      requireInitials: true,
      autoGenerateQR: true,
      isActive: true,
      created_at: atTime(-18, 9),
      updated_at: atTime(-1, 9),
      updatedAt: Number(atTime(-1, 9)),
    },
  ]

  const posLocationSeeds: Array<{ key: string; name: string; type: string; capacity: number }> =
    venue.siteType === "restaurant"
      ? [
          { key: "dining", name: "Dining Room", type: "dining_room", capacity: 64 },
          { key: "bar", name: "Bar Counter", type: "bar", capacity: 14 },
          { key: "private", name: "Private Room", type: "private_room", capacity: 20 },
        ]
      : venue.siteType === "bar"
        ? [
            { key: "main", name: "Main Lounge", type: "bar", capacity: 80 },
            { key: "terrace", name: "Terrace", type: "patio", capacity: 30 },
          ]
        : venue.siteType === "pub"
          ? [
              { key: "bar", name: "Main Bar", type: "bar", capacity: 70 },
              { key: "garden", name: "Beer Garden", type: "patio", capacity: 40 },
            ]
          : [
              { key: "floor", name: "Main Floor", type: "dining_room", capacity: 36 },
              { key: "counter", name: "Takeaway Counter", type: "takeaway", capacity: 6 },
            ]
  const posLocations = posLocationSeeds.map((seed, index) => ({
    id: `${venue.siteID}-pos-location-${seed.key}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    name: seed.name,
    description: `${seed.name} at ${venue.name || venue.siteType}`,
    type: seed.type,
    capacity: seed.capacity,
    isActive: true,
    active: true,
    order: index + 1,
    created_at: atTime(-18, 9),
    updated_at: atTime(-1, 9),
    createdAt: iso(atTime(-18, 9)),
    updatedAt: iso(atTime(-1, 9)),
  }))

  const posPaymentIntegrations = [
    { id: `${venue.siteID}-payment-int-1`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, provider: "Demo Payments", terminalCount: 2, status: "connected", lastSyncAt: iso(atTime(0, 7, 10)), created_at: atTime(-18, 9), updated_at: atTime(0, 7, 10) },
  ]

  // Tickets are sellable admission/experience products (quiz nights, tastings, etc.),
  // each with a name/description/price/isActive/qrCode. The Ticket Sales tab then logs
  // same-day purchases of those tickets.
  const ticketCatalog: Array<{ key: string; name: string; description: string; price: number; active: boolean }> =
    venue.siteType === "pub"
      ? [
          { key: "quiz", name: "Quiz Night Entry", description: "Tuesday pub quiz — teams of up to six.", price: 3, active: true },
          { key: "live-music", name: "Live Music Cover", description: "Friday live band entry.", price: 8, active: true },
          { key: "beer-fest", name: "Beer Festival Wristband", description: "Spring cask ale festival, includes tasting glass.", price: 15, active: true },
          { key: "comedy", name: "Comedy Night", description: "Monthly stand-up showcase.", price: 10, active: false },
        ]
      : venue.siteType === "bar"
        ? [
            { key: "masterclass", name: "Cocktail Masterclass", description: "90-minute hands-on cocktail session.", price: 35, active: true },
            { key: "dj", name: "Friday DJ Entry", description: "After-9pm entry with a welcome drink.", price: 10, active: true },
            { key: "brunch", name: "Bottomless Brunch", description: "Two hours of brunch cocktails.", price: 30, active: true },
            { key: "gin-flight", name: "Gin Tasting Flight", description: "Guided flight of five premium gins.", price: 22, active: false },
          ]
        : venue.siteType === "restaurant"
          ? [
              { key: "wine", name: "Wine Tasting Evening", description: "Sommelier-led tasting of six wines.", price: 45, active: true },
              { key: "chefs-table", name: "Chef's Table Experience", description: "Seven-course tasting menu at the pass.", price: 85, active: true },
              { key: "festive", name: "Festive Set Menu Deposit", description: "Per-head deposit for festive bookings.", price: 20, active: true },
              { key: "cookery", name: "Cookery Demonstration", description: "Seasonal cookery demo with tastings.", price: 40, active: false },
            ]
          : [
              { key: "latte-art", name: "Latte Art Workshop", description: "Beginner-friendly latte art class.", price: 25, active: true },
              { key: "pastry", name: "Pastry Class", description: "Morning viennoiserie masterclass.", price: 30, active: true },
              { key: "coffee-pass", name: "Monthly Coffee Pass", description: "One coffee a day for a month.", price: 18, active: true },
              { key: "cupping", name: "Coffee Cupping Session", description: "Guided single-origin cupping.", price: 15, active: false },
            ]

  const posTickets = ticketCatalog.map((seed, index) => ({
    id: `${venue.siteID}-ticket-${seed.key}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    subsite_id: venue.subsiteID,
    name: seed.name,
    description: seed.description,
    price: seed.price,
    isActive: seed.active,
    active: seed.active,
    qrCode: `TKT-${venueCode}-${seed.key.toUpperCase()}`,
    createdAt: iso(atTime(-30 + index, 10)),
    updatedAt: iso(atTime(-1, 10)),
    created_at: atTime(-30 + index, 10),
    updated_at: atTime(-1, 10),
  }))

  const posTicketSales = posTickets.flatMap((ticket, tIdx) => {
    if (!ticket.isActive) return []
    return Array.from({ length: 3 }).map((_, sIdx) => {
      const quantity = 1 + ((tIdx + sIdx) % 3)
      const total = Math.round(ticket.price * quantity * 100) / 100
      const soldHour = 11 + ((tIdx * 3 + sIdx) % 9)
      const sold = atTime(0, soldHour, (sIdx * 17) % 60)
      return {
        id: `${ticket.id}-sale-${sIdx + 1}`,
        company_id: ADMIN_DEMO_COMPANY_ID,
        site_id: venue.siteID,
        ticket_id: ticket.id,
        ticketId: ticket.id,
        ticketName: ticket.name,
        quantity,
        total,
        amount: total,
        paymentMethod: (tIdx + sIdx) % 2 === 0 ? "card" : "cash",
        isRedeemed: sIdx === 0,
        qrCode: `TKS-${venueCode}-${tIdx + 1}-${sIdx + 1}`,
        soldAt: iso(sold),
        createdAt: iso(sold),
        created_at: sold,
        updated_at: sold,
      }
    })
  })

  const posPaymentTransactions = posBills.map((bill, index) => ({
    id: `${bill.id}-payment`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    bill_id: bill.id,
    payment_type_id: index % 2 === 0 ? `${venue.siteID}-payment-card` : `${venue.siteID}-payment-cash`,
    device_id: index % 2 === 0 ? `${venue.siteID}-device-front` : `${venue.siteID}-device-handheld`,
    paymentType: index % 3 === 0 ? "cash" : "card",
    amount: bill.total,
    status: index === 2 ? "authorised" : "captured",
    created_at: bill.created_at,
    updated_at: bill.updated_at,
  }))

  const posGroups = [
    { id: `${venue.siteID}-group-hot-drinks`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: venue.siteType === "cafe" ? "Hot Drinks" : "Drinks", active: true, created_at: atTime(-22, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-group-food`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Food", active: true, created_at: atTime(-22, 9), updated_at: atTime(-1, 9) },
  ]

  const posCourses = [
    { id: `${venue.siteID}-course-drinks`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Drinks", order: 1, created_at: atTime(-22, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-course-mains`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: venue.siteType === "restaurant" ? "Mains" : "Service", order: 2, created_at: atTime(-22, 9), updated_at: atTime(-1, 9) },
  ]

  const posCards = [
    { id: `${venue.siteID}-card-1`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, cardType: "gift_card", holderName: "Demo Guest", balance: 35, status: "active", created_at: atTime(-15, 9), updated_at: atTime(-1, 9) },
  ]

  const posFloorPlans = [
    { id: `${venue.siteID}-pos-floorplan`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "POS Floor View", tableCount: posTables.length, created_at: atTime(-18, 9), updated_at: atTime(-1, 9) },
  ]

  const posTillScreens = [
    { id: `${venue.siteID}-screen-main`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Main Sales Screen", layout: "grid", active: true, created_at: atTime(-20, 9), updated_at: atTime(-1, 9) },
  ]

  const posSettings = [
    { id: `${venue.siteID}-pos-settings`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, defaultServiceChargePercent: venue.siteType === "restaurant" ? 12.5 : venue.siteType === "bar" ? 10 : 0, requireTableOnOpenBill: venue.siteType !== "cafe", created_at: atTime(-18, 9), updated_at: atTime(-1, 9) },
  ]

  const posIntegrations = [
    { id: `${venue.siteID}-pos-integration-1`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, provider: "Demo POS Bridge", status: "connected", lastSyncAt: iso(atTime(0, 6, 45)), created_at: atTime(-18, 9), updated_at: atTime(0, 6, 45) },
  ]

  const serviceChargeRules = [
    { id: `${venue.siteID}-service-charge-rule-1`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Evening Service Charge", percent: venue.siteType === "restaurant" ? 12.5 : 10, active: venue.siteType !== "cafe", appliesAfter: "17:00", created_at: atTime(-16, 9), updated_at: atTime(-1, 9) },
  ]

  const serviceChargeAllocations = [
    { id: `${venue.siteID}-service-charge-allocation-1`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, periodStart: iso(atTime(-6, 0)), periodEnd: iso(atTime(0, 23, 59)), totalAmount: 480 + venueIndex * 95, status: "draft", created_at: atTime(0, 8), updated_at: atTime(0, 8, 5) },
  ]

  const serviceChargeEmployeeAllocations = employees.slice(0, DEMO_SERVICE_CHARGE_EMPLOYEE_COUNT).map((employee, index) => ({
    id: `${venue.siteID}-service-charge-employee-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    allocation_id: serviceChargeAllocations[0].id,
    employee_id: employee.id,
    employee_name: employee.name,
    amount: 95 + index * 24,
    created_at: atTime(0, 8),
    updated_at: atTime(0, 8, 5),
  }))

  const supplyClients = Array.from({ length: DEMO_SUPPLY_CLIENT_COUNT }).map((_, index) => ({
    id: `${venue.siteID}-supply-client-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    supply_path: supplyPath(venue.siteID),
    name:
      index % 3 === 0
        ? `${venue.name} Retail Partner ${index + 1}`
        : index % 3 === 1
          ? `${venue.name} Events Partner ${index + 1}`
          : `${venue.name} Wholesale Buyer ${index + 1}`,
    status: index % 5 === 0 ? "prospect" : "active",
    email: `${slugify(venue.siteType)}-client-${index + 1}@demo.1stop.local`,
    created_at: atTime(-(50 - (index % 20)), 9),
    updated_at: atTime(-(index % 4), 9 + (index % 3)),
  }))

  const supplyOrders = Array.from({ length: DEMO_SUPPLY_ORDER_COUNT }).map((_, index) => ({
    id: `${venue.siteID}-supply-order-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    supply_path: supplyPath(venue.siteID),
    client_id: index % 4 === 3 ? null : supplyClients[index % supplyClients.length].id,
    client_name: index % 4 === 3 ? "Festival Catering" : supplyClients[index % supplyClients.length].name,
    status: index === 0 ? "processing" : index === 1 ? "dispatched" : index === 2 ? "scheduled" : index === 3 ? "completed" : index === 4 ? "processing" : "draft",
    delivery_date: iso(atTime((index % 4) - 1, 10 + index)),
    total_value: 860 + venue.averageSpend * 4 + index * 125,
    created_at: atTime(-(index + 1), 13),
    updated_at: atTime(index < 2 ? 0 : -1, 8 + index, 20),
  }))

  const supplyDeliveries = Array.from({ length: DEMO_SUPPLY_DELIVERY_COUNT }).map((_, index) => ({
    id: `${venue.siteID}-delivery-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    supply_path: supplyPath(venue.siteID),
    order_id: supplyOrders[(index + 1) % supplyOrders.length].id,
    status: index % 4 === 0 ? "scheduled" : index % 4 === 1 ? "in_transit" : index % 4 === 2 ? "arrived" : "delayed",
    eta: iso(atTime(index % 5 === 2 ? -1 : 0, 8 + (index % 10), 30)),
    created_at: atTime(-(index % 12) - 1, 16),
    updated_at: atTime(0, 7 + (index % 8), 50),
  }))

  const supplyClientInvites = [
    {
      id: `${venue.siteID}-client-invite-1`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      code: `${slugify(venue.siteType)}-invite`,
      email: `buyer@${slugify(venue.siteType)}-partner.demo`,
      status: "pending",
      created_at: atTime(-3, 10),
      updated_at: atTime(-1, 9),
    },
  ]

  const supplyGlobalInvites = [
    {
      id: `${venue.siteID}-global-invite-1`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      code: `${slugify(venue.siteType)}-global`,
      status: "active",
      expiresAt: iso(atTime(14, 23, 59)),
      created_at: atTime(-7, 9),
      updated_at: atTime(-1, 9),
    },
  ]

  const supplierConnection = [
    {
      id: `${venue.siteID}-supplier-connection`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      status: "connected",
      supplierName: stockSuppliers[0].name,
      connectedAt: iso(atTime(-28, 10)),
      updated_at: atTime(-1, 9),
      created_at: atTime(-28, 10),
    },
  ]

  const supplySettings = [
    {
      id: `${venue.siteID}-supply-settings`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      orderCutoffHour: 15,
      defaultLeadTimeDays: 2,
      autoConfirmOrders: false,
      created_at: atTime(-12, 9),
      updated_at: atTime(-1, 9),
    },
  ]

  // ============================================================
  // Messenger demo data — realistic scripted conversations per venue
  // with replies, reactions, pinned notes, mixed read/delivered
  // statuses, and natural chronological pacing. Sender id
  // "admin-support" represents the currently signed-in admin user
  // (so those messages render as "my" bubbles in the UI).
  // ============================================================

  const findEmpByRoleSuffix = (suffix: string, fallbackIdx: number) =>
    employees.find((e: any) => String(e?.roleID || "").endsWith(suffix)) || employees[fallbackIdx] || employees[0]

  const venueEmpManager = findEmpByRoleSuffix("-role-manager", 0)
  const venueEmpDuty = findEmpByRoleSuffix("-role-duty", 7)
  const venueEmpFoh = findEmpByRoleSuffix("-role-foh", 2)
  const venueEmpHost = findEmpByRoleSuffix("-role-host", 4)
  const venueEmpSpecialist = findEmpByRoleSuffix("-role-specialist", 5)
  const venueEmpKp = findEmpByRoleSuffix("-role-kp", 3)
  const venueEmpKitchen = findEmpByRoleSuffix("-role-kitchen", 6)
  const venueEmpOps = findEmpByRoleSuffix("-role-ops", 1)

  const buildSender = (id: string) => {
    if (id === "admin-support") {
      return { id: "admin-support", name: "Support Demo", first: "Support", last: "Demo" }
    }
    const emp = employees.find((e: any) => String(e?.id) === String(id)) || employees[0]
    const [first, ...rest] = String(emp.name || "Team Member").split(" ")
    return { id: String(emp.id), name: String(emp.name), first: first || "Team", last: rest.join(" ") || "" }
  }

  const firstNameOf = (id: string) => buildSender(id).first

  type ScriptedMessage = {
    by: string
    text: string
    minutesAgo: number
    pinned?: boolean
    replyToIndex?: number
    reactions?: Record<string, string[]>
    attachmentName?: string
    edited?: boolean
  }

  const buildConversationMessages = (
    chatId: string,
    script: ScriptedMessage[],
    options: { siteId?: string | null; participants: string[] } = { participants: [] },
  ) => {
    const sortedScript = script
      .map((entry, originalIndex) => ({ entry, originalIndex }))
      .sort((a, b) => b.entry.minutesAgo - a.entry.minutesAgo)
    const out: any[] = []
    const indexMap = new Map<number, number>()
    sortedScript.forEach(({ originalIndex }, sortedIndex) => {
      indexMap.set(originalIndex, sortedIndex)
    })

    sortedScript.forEach(({ entry }, sortedIndex) => {
      const sender = buildSender(entry.by)
      const createdMs = now() - entry.minutesAgo * 60 * 1000
      const replyTargetIndex =
        entry.replyToIndex != null ? indexMap.get(entry.replyToIndex) : undefined
      const replyTarget = replyTargetIndex != null ? out[replyTargetIndex] : undefined

      const isLatestFew = sortedIndex >= sortedScript.length - 2
      const readers = isLatestFew
        ? Array.from(new Set([sender.id, "admin-support"])).filter(Boolean)
        : Array.from(
            new Set([
              sender.id,
              "admin-support",
              ...options.participants.slice(0, 4),
            ]),
          ).filter(Boolean)

      out.push({
        id: `${chatId}-msg-${sortedIndex + 1}`,
      company_id: ADMIN_DEMO_COMPANY_ID,
        site_id: options.siteId === null ? "" : options.siteId || venue.siteID,
      conversation_id: chatId,
      chatId,
      chat_id: chatId,
      sender_id: sender.id,
      senderId: sender.id,
      uid: sender.id,
      sender_name: sender.name,
      senderName: sender.name,
      firstName: sender.first,
      lastName: sender.last,
        content: entry.text,
        text: entry.text,
        message: entry.text,
        body: entry.text,
        status: isLatestFew ? "delivered" : "read",
        readBy: readers,
      timestamp: iso(createdMs),
      date: iso(createdMs).slice(0, 10),
        time: new Date(createdMs).toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }),
      created_at: createdMs,
      updated_at: createdMs,
      createdAt: iso(createdMs),
      updatedAt: iso(createdMs),
        isPinned: Boolean(entry.pinned),
        isEdited: Boolean(entry.edited),
        ...(replyTarget
          ? {
              replyTo: {
                id: replyTarget.id,
                text: replyTarget.text,
              },
            }
          : {}),
        ...(entry.reactions ? { reactions: entry.reactions } : {}),
        ...(entry.attachmentName
          ? {
              attachments: [
                {
                  id: `${chatId}-attach-${sortedIndex + 1}`,
                  name: entry.attachmentName,
                  type: "document" as const,
                  url: "",
                  size: 124000,
                  mimeType: "application/pdf",
                  metadata: {},
                },
              ],
            }
          : {}),
      })
    })
    return out
  }

  // Pre-resolve short first names used inside scripted dialogue text.
  const nDuty = firstNameOf(venueEmpDuty.id)
  const nFoh = firstNameOf(venueEmpFoh.id)
  const nSpec = firstNameOf(venueEmpSpecialist.id)
  const nKp = firstNameOf(venueEmpKp.id)
  const nKitchen = firstNameOf(venueEmpKitchen.id)

  const handoverChatId = `${venue.siteID}-conversation-handover`
  const kitchenChatId = `${venue.siteID}-conversation-kitchen`
  const fohChatId = `${venue.siteID}-conversation-foh`
  const dmManagerDutyId = `${venue.siteID}-dm-manager-duty`
  const dmSupportFohId = `${venue.siteID}-dm-support-foh`

  const handoverParticipants = [
    venueEmpManager.id,
    venueEmpDuty.id,
    venueEmpFoh.id,
    venueEmpHost.id,
    venueEmpSpecialist.id,
    venueEmpKp.id,
    venueEmpKitchen.id,
    venueEmpOps.id,
    "admin-support",
  ].filter(Boolean) as string[]

  const fohParticipants = [
    venueEmpManager.id,
    venueEmpFoh.id,
    venueEmpHost.id,
    venueEmpSpecialist.id,
    "admin-support",
  ].filter(Boolean) as string[]

  const kitchenParticipants = [
    venueEmpDuty.id,
    venueEmpKp.id,
    venueEmpKitchen.id,
    venueEmpOps.id,
    "admin-support",
  ].filter(Boolean) as string[]

  const venueSpecialistTitle =
    venue.siteType === "bar"
      ? "bartender"
      : venue.siteType === "cafe"
        ? "barista"
        : venue.siteType === "restaurant"
          ? "server"
          : "specialist"

  const handoverScript: ScriptedMessage[] = [
    { by: venueEmpManager.id, text: `Morning team — doors open in 30. ${venue.name} prep sheet pinned by the pass.`, minutesAgo: 360, pinned: true, attachmentName: `${slugify(venue.name)}-prep-sheet.pdf` },
    { by: venueEmpFoh.id, text: "Floors mopped, candles topped up, music tested. VIP table 12 booked for 19:30.", minutesAgo: 352 },
    { by: venueEmpHost.id, text: "Walked the diary — 4 overnight cancellations, slots reopened in OpenTable.", minutesAgo: 345 },
    { by: "admin-support", text: `Thanks ${nFoh}! Make sure the 19:30 VIP preorder is captured before service.`, minutesAgo: 330, replyToIndex: 1 },
    { by: venueEmpFoh.id, text: "Already in POS — allergens flagged (nut + shellfish). Still water on the table for arrival.", minutesAgo: 322, reactions: { "👍": ["admin-support", venueEmpManager.id, venueEmpHost.id] } },
    { by: venueEmpDuty.id, text: "Last night's stock count is up. 3 SKUs flagged below par.", minutesAgo: 305 },
    { by: venueEmpDuty.id, text: "Draught lager, soda water, lemons. I'll add them to today's PO before cutoff.", minutesAgo: 304 },
    { by: "admin-support", text: "Approved — push the PO before 15:00 to make tomorrow's morning slot.", minutesAgo: 290, reactions: { "✅": [venueEmpDuty.id] } },
    { by: venueEmpKp.id, text: `KP rota: I'm in 14:00–22:00 tonight, swapped with ${nKitchen}. They'll cover Friday close.`, minutesAgo: 240 },
    { by: venueEmpManager.id, text: `Heads up — ${venue.name} fire alarm test 11:00 tomorrow. Front doors stay open during the drill.`, minutesAgo: 180, pinned: true },
    { by: venueEmpHost.id, text: "Got it. Adding it to the daily sheet and briefing AM hosts.", minutesAgo: 175 },
    { by: venueEmpFoh.id, text: "Card machine 2 was glitchy this morning — rebooted, fine now. Logged in maintenance.", minutesAgo: 120 },
    { by: "admin-support", text: "Nice work. If it happens again, swap with the backup machine in the office.", minutesAgo: 115, replyToIndex: 11 },
    { by: venueEmpSpecialist.id, text: `Bar/kitchen pass briefed. ${nSpec} on the front station tonight.`, minutesAgo: 90 },
    { by: venueEmpDuty.id, text: "PO confirmed by supplier — ETA 09:00 Wednesday. I'll handle goods-in.", minutesAgo: 55 },
    { by: venueEmpManager.id, text: "Mid-service check: 28 covers in, 6 walk-ins on the wait list.", minutesAgo: 20 },
    { by: "admin-support", text: "Great pace. Push for table turn at 21:00 to clear the wait list.", minutesAgo: 8 },
  ]

  const kitchenScript: ScriptedMessage[] = [
    { by: venueEmpKitchen.id, text: `Prep list for today — focus on ${venue.siteType === "restaurant" ? "the tasting menu" : "weekend specials"}.`, minutesAgo: 480, pinned: true },
    { by: venueEmpKp.id, text: "Walk-in is clean and labelled. New delivery stickers printed.", minutesAgo: 460 },
    { by: venueEmpDuty.id, text: "Allergen matrix updated for the new menu. Anyone needs a print, shout.", minutesAgo: 430, attachmentName: "allergen-matrix-v3.pdf" },
    { by: "admin-support", text: `Thanks ${nDuty}. I'll cross-check it against the booking notes for tonight.`, minutesAgo: 420, replyToIndex: 2 },
    { by: venueEmpKitchen.id, text: "Fish delivery arrived — quality is great, salmon a touch under-portioned, I've raised it with the supplier.", minutesAgo: 360 },
    { by: venueEmpKp.id, text: "Fryer 2 is making a noise — turned it off and put a ticket in for engineering.", minutesAgo: 300 },
    { by: venueEmpDuty.id, text: "Confirmed — I've raised it with Yale Repairs. Engineer ETA tomorrow AM.", minutesAgo: 295, replyToIndex: 5 },
    { by: venueEmpKitchen.id, text: "Sauce base prepped for tonight, covered and labelled. Vegan ragu also done.", minutesAgo: 200, reactions: { "🔥": [venueEmpDuty.id, "admin-support"] } },
    { by: venueEmpDuty.id, text: "Service plan: 6pm soft start, 7:30 first push, 9pm peak. Plate counts in the office.", minutesAgo: 120 },
    { by: "admin-support", text: "Looking solid. Flag anything that's not 5/5 quality — let's hold the line.", minutesAgo: 60 },
    { by: venueEmpKp.id, text: "Pass is set, mise en place complete. Ready when you are 👨‍🍳", minutesAgo: 15 },
  ]

  const fohScript: ScriptedMessage[] = [
    { by: venueEmpManager.id, text: "Pre-service brief at 5pm sharp — meet at the host stand.", minutesAgo: 420, pinned: true },
    { by: venueEmpHost.id, text: "Diary printed and table plan up. Two birthdays in tonight (table 7 and 14).", minutesAgo: 400 },
    { by: venueEmpFoh.id, text: "Wine list updated — 3 by-the-glass changes. Specials briefed to the team.", minutesAgo: 360, attachmentName: "wine-by-the-glass-update.pdf" },
    { by: "admin-support", text: `Nice work ${nFoh}. Push the new Riesling — margin is healthy and it pairs with the special.`, minutesAgo: 350, replyToIndex: 2, reactions: { "🍷": [venueEmpFoh.id, venueEmpHost.id] } },
    { by: venueEmpSpecialist.id, text: `Service ${venueSpecialistTitle} here — ice ready, glassware polished, coffee machine calibrated.`, minutesAgo: 320 },
    { by: venueEmpHost.id, text: "Heads up: walk-in family of 6 just called, ETA 7pm. I've held a window on table 5.", minutesAgo: 280 },
    { by: venueEmpFoh.id, text: "Pre-allocating high chairs and a kids' menu pack to that table.", minutesAgo: 275, replyToIndex: 5, reactions: { "👌": [venueEmpHost.id] } },
    { by: venueEmpManager.id, text: "Reminder: tip-out at end of shift via the new service charge module. No cash splits this week.", minutesAgo: 210 },
    { by: "admin-support", text: "Yep, the new module routes everything cleanly. Any issues, ping me directly.", minutesAgo: 205 },
    { by: venueEmpFoh.id, text: "Got a corkage request for table 14 — bottle of champagne for the birthday. £20 charge added to bill.", minutesAgo: 90 },
    { by: venueEmpHost.id, text: "Front looking calm — 18 covers seated, 4 to land in the next 15 mins.", minutesAgo: 25 },
    { by: venueEmpManager.id, text: "Great work team. Hold the energy through second push 🙌", minutesAgo: 5 },
  ]

  const dmManagerDutyScript: ScriptedMessage[] = [
    { by: venueEmpManager.id, text: `Hey ${nDuty}, can we go over the labour plan for next week before tomorrow's brief?`, minutesAgo: 1440 },
    { by: venueEmpDuty.id, text: "Yes — I've drafted it. We're slightly over on Thursday because of the private event.", minutesAgo: 1430 },
    { by: venueEmpManager.id, text: "Let's see if we can flex one shift. Maybe move someone to Friday close where we're light.", minutesAgo: 1420, replyToIndex: 1 },
    { by: venueEmpDuty.id, text: `I'll ask ${nKp} — they prefer Friday closes anyway.`, minutesAgo: 1400, reactions: { "👍": [venueEmpManager.id] } },
    { by: venueEmpManager.id, text: "Perfect. Also — the new POS update goes live Monday, please brief the team.", minutesAgo: 720 },
    { by: venueEmpDuty.id, text: "Done. I've added a 10-min training slot to the AM brief tomorrow.", minutesAgo: 710 },
    { by: venueEmpManager.id, text: "Top stuff. See you in the morning.", minutesAgo: 45 },
  ]

  const dmSupportFohScript: ScriptedMessage[] = [
    { by: "admin-support", text: `Hi ${nFoh}, just checking in — how did the new wine pour test go yesterday?`, minutesAgo: 360 },
    { by: venueEmpFoh.id, text: "Hi! Went really well — team picked it up quickly. We're already up-selling the Albariño.", minutesAgo: 350 },
    { by: "admin-support", text: "Brilliant. I'll share the results with the other venues on Monday.", minutesAgo: 345, reactions: { "🎉": [venueEmpFoh.id] } },
    { by: venueEmpFoh.id, text: "One thing — can we get an extra wine fridge under the bar? We're tight on chilled whites at peak.", minutesAgo: 200 },
    { by: "admin-support", text: "Send me the dimensions and I'll get a quote sorted this week.", minutesAgo: 190, replyToIndex: 3 },
    { by: venueEmpFoh.id, text: "Will measure tonight after close and pop it across in the morning. Thanks!", minutesAgo: 30 },
  ]

  const venueMessages = [
    ...buildConversationMessages(handoverChatId, handoverScript, { participants: handoverParticipants }),
    ...buildConversationMessages(kitchenChatId, kitchenScript, { participants: kitchenParticipants }),
    ...buildConversationMessages(fohChatId, fohScript, { participants: fohParticipants }),
    ...buildConversationMessages(dmManagerDutyId, dmManagerDutyScript, {
      participants: [venueEmpManager.id, venueEmpDuty.id],
    }),
    ...buildConversationMessages(dmSupportFohId, dmSupportFohScript, {
      participants: [venueEmpFoh.id, "admin-support"],
    }),
  ]

  // ----- Cross-venue / company-wide chats (seeded only once, on the first venue) -----
  const groupChats: any[] = []
  const groupMessages: any[] = []
  const groupMembers: any[] = []

  if (venueIndex === 0) {
    // Pull a manager from every venue so the senior-managers chat has a
    // realistic cross-site cast. We'll do this lazily via the role suffix.
    const allManagerIds = venues.map((v) => `${v.siteID}-emp-1`)
    const seniorChatId = "admin-demo-conversation-senior-managers"
    const announceChatId = "admin-demo-conversation-group-announcements"

    const seniorScript: ScriptedMessage[] = [
      { by: "admin-support", text: "Welcome to the group managers thread — use this for cross-venue ops, escalations, and group-wide updates.", minutesAgo: 4320, pinned: true },
      { by: allManagerIds[0], text: "Quick win this week: Harbour Cafe beat its labour target by 4%.", minutesAgo: 2880 },
      { by: allManagerIds[1], text: "Nice! Fox & Lantern is launching the Sunday roast preorder bundle this weekend — keep an eye on POS for any quirks.", minutesAgo: 2820, replyToIndex: 1 },
      { by: allManagerIds[2], text: "Oak Table tasting menu is fully booked Saturday — 4 seatings of 12. Bringing in an extra runner.", minutesAgo: 1440 },
      { by: "admin-support", text: "Brilliant week, team. I'll line up the cross-venue training day for the FoH leads next month.", minutesAgo: 720 },
      { by: allManagerIds[3], text: "Northlight is in for that — our junior bartender would benefit massively.", minutesAgo: 600, reactions: { "🙌": ["admin-support", allManagerIds[0]] } },
      { by: allManagerIds[0], text: "Sending a quick update from Harbour: new espresso supplier confirmed, first delivery Tuesday.", minutesAgo: 240, attachmentName: "harbour-espresso-spec.pdf" },
      { by: "admin-support", text: "Great. Let's compare yields after 2 weeks and roll it across the group if it lands.", minutesAgo: 60 },
    ]

    const announceScript: ScriptedMessage[] = [
      { by: "admin-support", text: "Welcome to the Group Announcements board — non-urgent updates for the whole group will land here.", minutesAgo: 7200, pinned: true },
      { by: "admin-support", text: "Payroll cutoff this month moves to the 27th. Please submit your final timesheets by 17:00.", minutesAgo: 4320, pinned: true },
      { by: allManagerIds[1], text: "Got it — Fox & Lantern team briefed.", minutesAgo: 4200, reactions: { "✅": ["admin-support"] } },
      { by: allManagerIds[2], text: "Oak Table confirmed.", minutesAgo: 4100, reactions: { "✅": ["admin-support"] } },
      { by: allManagerIds[0], text: "Harbour Cafe — same.", minutesAgo: 4000, reactions: { "✅": ["admin-support"] } },
      { by: allManagerIds[3], text: "Northlight team noted.", minutesAgo: 3900, reactions: { "✅": ["admin-support"] } },
      { by: "admin-support", text: "Reminder: group safeguarding refresher webinar this Friday at 10:00. Calendar invite sent.", minutesAgo: 1440 },
      { by: "admin-support", text: "Q3 group P&L summary is in the Finance tab. Let me know if anything looks off.", minutesAgo: 360, attachmentName: "group-q3-pnl-summary.pdf" },
    ]

    const seniorParticipants = [...allManagerIds, "admin-support"]
    const announceParticipants = [...allManagerIds, "admin-support"]

    const seniorMessages = buildConversationMessages(seniorChatId, seniorScript, {
      participants: seniorParticipants,
      siteId: null,
    })
    const announceMessages = buildConversationMessages(announceChatId, announceScript, {
      participants: announceParticipants,
      siteId: null,
    })

    const lastSeniorMessage = seniorMessages[seniorMessages.length - 1]
    const lastAnnounceMessage = announceMessages[announceMessages.length - 1]

    groupChats.push(
      {
        id: seniorChatId,
        company_id: ADMIN_DEMO_COMPANY_ID,
        companyId: ADMIN_DEMO_COMPANY_ID,
        site_id: "",
        siteId: "",
        title: "Group — Senior Managers",
        name: "Group — Senior Managers",
        description: "Cross-venue managers thread for escalations and group ops.",
        type: "group" as const,
        participants: seniorParticipants,
        createdBy: "admin-support",
        created_by: "admin-support",
        isPrivate: true,
        isArchived: false,
        pinnedMessages: seniorMessages.filter((m) => m.isPinned).map((m) => m.id),
        lastMessage: lastSeniorMessage
          ? {
              id: lastSeniorMessage.id,
              text: lastSeniorMessage.text,
              timestamp: lastSeniorMessage.timestamp,
              senderId: lastSeniorMessage.senderId,
              senderName: lastSeniorMessage.senderName,
            }
          : undefined,
        created_at: now() - 30 * DAY_MS,
        updated_at: lastSeniorMessage ? new Date(lastSeniorMessage.timestamp).getTime() : now(),
        createdAt: iso(now() - 30 * DAY_MS),
        updatedAt: lastSeniorMessage ? lastSeniorMessage.timestamp : iso(now()),
      },
      {
        id: announceChatId,
        company_id: ADMIN_DEMO_COMPANY_ID,
        companyId: ADMIN_DEMO_COMPANY_ID,
        site_id: "",
        siteId: "",
        title: "Group Announcements",
        name: "Group Announcements",
        description: "Group-wide updates, policy reminders, and shared briefings.",
        type: "company" as const,
        participants: announceParticipants,
        createdBy: "admin-support",
        created_by: "admin-support",
        isPrivate: false,
        isArchived: false,
        pinnedMessages: announceMessages.filter((m) => m.isPinned).map((m) => m.id),
        lastMessage: lastAnnounceMessage
          ? {
              id: lastAnnounceMessage.id,
              text: lastAnnounceMessage.text,
              timestamp: lastAnnounceMessage.timestamp,
              senderId: lastAnnounceMessage.senderId,
              senderName: lastAnnounceMessage.senderName,
            }
          : undefined,
        created_at: now() - 60 * DAY_MS,
        updated_at: lastAnnounceMessage ? new Date(lastAnnounceMessage.timestamp).getTime() : now(),
        createdAt: iso(now() - 60 * DAY_MS),
        updatedAt: lastAnnounceMessage ? lastAnnounceMessage.timestamp : iso(now()),
      },
    )

    groupMessages.push(...seniorMessages, ...announceMessages)

    seniorParticipants.forEach((uid, idx) => {
      groupMembers.push({
        id: `${seniorChatId}-member-${idx + 1}`,
        company_id: ADMIN_DEMO_COMPANY_ID,
        site_id: "",
        conversation_id: seniorChatId,
        user_id: uid,
        name: buildSender(uid).name,
        created_at: now() - 30 * DAY_MS,
        updated_at: now() - 30 * DAY_MS,
      })
    })
    announceParticipants.forEach((uid, idx) => {
      groupMembers.push({
        id: `${announceChatId}-member-${idx + 1}`,
        company_id: ADMIN_DEMO_COMPANY_ID,
        site_id: "",
        conversation_id: announceChatId,
        user_id: uid,
        name: buildSender(uid).name,
        created_at: now() - 60 * DAY_MS,
        updated_at: now() - 60 * DAY_MS,
      })
    })
  }

  const messages = [...venueMessages, ...groupMessages]

  // Build venue conversation descriptors with last-message hydration.
  type ChatType = "direct" | "group" | "company" | "site" | "department" | "role"
  const venueChatDescriptors: Array<{
    id: string
    title: string
    description: string
    type: ChatType
    participants: string[]
    createdMs: number
    isPrivate: boolean
  }> = [
    {
      id: handoverChatId,
      title: `${venue.name} — Shift Handover`,
      description: "Daily handover notes between AM and PM shifts.",
      type: "group",
      participants: handoverParticipants,
      createdMs: now() - 30 * DAY_MS,
      isPrivate: false,
    },
    {
      id: kitchenChatId,
      title: `${venue.name} — Kitchen Crew`,
      description: "Kitchen prep, allergens, deliveries and equipment notes.",
      type: "group",
      participants: kitchenParticipants,
      createdMs: now() - 28 * DAY_MS,
      isPrivate: false,
    },
    {
      id: fohChatId,
      title: `${venue.name} — Front of House`,
      description: "FoH briefings, guest notes, wine and service updates.",
      type: "group",
      participants: fohParticipants,
      createdMs: now() - 25 * DAY_MS,
      isPrivate: false,
    },
    {
      id: dmManagerDutyId,
      title: `${venueEmpManager.name} ↔ ${venueEmpDuty.name}`,
      description: "Direct chat between the GM and duty manager.",
      type: "direct",
      participants: [venueEmpManager.id, venueEmpDuty.id].filter(Boolean) as string[],
      createdMs: now() - 14 * DAY_MS,
      isPrivate: true,
    },
    {
      id: dmSupportFohId,
      title: `Support ↔ ${venueEmpFoh.name}`,
      description: "Direct chat with group support.",
      type: "direct",
      participants: ["admin-support", venueEmpFoh.id].filter(Boolean) as string[],
      createdMs: now() - 10 * DAY_MS,
      isPrivate: true,
    },
  ]

  const venueConversations = venueChatDescriptors.map((descriptor) => {
    const chatMessages = venueMessages.filter((m) => m.conversation_id === descriptor.id)
    const lastMessage = chatMessages[chatMessages.length - 1]
    const updatedMs = lastMessage ? new Date(lastMessage.timestamp).getTime() : descriptor.createdMs
    return {
      id: descriptor.id,
      company_id: ADMIN_DEMO_COMPANY_ID,
      companyId: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      siteId: venue.siteID,
      title: descriptor.title,
      name: descriptor.title,
      description: descriptor.description,
      type: descriptor.type,
      participants: descriptor.participants,
      createdBy: descriptor.participants[0] || "admin-support",
      created_by: descriptor.participants[0] || "admin-support",
      isPrivate: descriptor.isPrivate,
      isArchived: false,
      pinnedMessages: chatMessages.filter((m) => m.isPinned).map((m) => m.id),
      lastMessage: lastMessage
        ? {
            id: lastMessage.id,
            text: lastMessage.text,
            timestamp: lastMessage.timestamp,
            senderId: lastMessage.senderId,
            senderName: lastMessage.senderName,
          }
        : undefined,
      created_at: descriptor.createdMs,
      updated_at: updatedMs,
      createdAt: iso(descriptor.createdMs),
      updatedAt: iso(updatedMs),
    }
  })

  const conversations = [...venueConversations, ...groupChats]

  const conversationMembers: any[] = [
    ...venueChatDescriptors.flatMap((descriptor) =>
      descriptor.participants.map((uid, idx) => ({
        id: `${descriptor.id}-member-${idx + 1}`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
        conversation_id: descriptor.id,
        user_id: uid,
        name: buildSender(uid).name,
        created_at: descriptor.createdMs,
        updated_at: descriptor.createdMs,
      })),
    ),
    ...groupMembers,
  ]

  const messengerContacts = employees.map((employee, index) => ({
    id: `${venue.siteID}-contact-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    user_id: employee.id,
    contact_user_id: employee.id,
    name: employee.name,
    firstName: employee.firstName,
    lastName: employee.lastName,
    email: employee.email,
    role: employee.role,
    department: employee.department,
    type: "work",
    status: "accepted",
    isFavorite: index < 4,
    lastSeenAt: iso(now() - (index * 7 + 5) * 60 * 1000),
    created_at: now() - 30 * DAY_MS,
    updated_at: now() - (index * 7 + 5) * 60 * 1000,
  }))

  const messengerCategories = [
    { id: `${venue.siteID}-category-ops`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Operations", color: "#2A9D8F", icon: "BusinessIcon", order: 1, isDefault: true, created_at: atTime(-20, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-category-handover`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Shift Handover", color: "#F4A261", icon: "ScheduleIcon", order: 2, isDefault: false, created_at: atTime(-20, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-category-kitchen`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Kitchen", color: "#E76F51", icon: "RestaurantIcon", order: 3, isDefault: false, created_at: atTime(-20, 9), updated_at: atTime(-1, 9) },
    { id: `${venue.siteID}-category-foh`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, name: "Front of House", color: "#264653", icon: "GroupIcon", order: 4, isDefault: false, created_at: atTime(-20, 9), updated_at: atTime(-1, 9) },
  ]

  const messengerUserSettings = [
    { id: `${venue.siteID}-messenger-user-settings`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, muteMentions: false, desktopNotifications: true, created_at: atTime(-10, 9), updated_at: atTime(-1, 9) },
  ]

  const messengerDrafts = [
    { id: `${venue.siteID}-draft-handover`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, conversation_id: handoverChatId, content: "Need to confirm the late booking prep before 17:00 — shall we hold a section?", created_at: now() - 12 * 60 * 1000, updated_at: now() - 4 * 60 * 1000 },
    { id: `${venue.siteID}-draft-foh`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, conversation_id: fohChatId, content: "Birthday cake to land at table 14 around 21:15 — please coordinate with kitchen.", created_at: now() - 30 * 60 * 1000, updated_at: now() - 30 * 60 * 1000 },
  ]

  const messengerStatuses = [
    { id: `${venue.siteID}-status-manager`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, user_id: venueEmpManager.id, uid: venueEmpManager.id, user_name: venueEmpManager.name, status: "online", customStatus: "On the floor", lastActive: iso(now() - 2 * 60 * 1000), created_at: now() - 2 * 60 * 1000, updated_at: now() - 2 * 60 * 1000 },
    { id: `${venue.siteID}-status-duty`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, user_id: venueEmpDuty.id, uid: venueEmpDuty.id, user_name: venueEmpDuty.name, status: "busy", customStatus: "In stock count", lastActive: iso(now() - 12 * 60 * 1000), created_at: now() - 12 * 60 * 1000, updated_at: now() - 12 * 60 * 1000 },
    { id: `${venue.siteID}-status-foh`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, user_id: venueEmpFoh.id, uid: venueEmpFoh.id, user_name: venueEmpFoh.name, status: "online", lastActive: iso(now() - 1 * 60 * 1000), created_at: now() - 1 * 60 * 1000, updated_at: now() - 1 * 60 * 1000 },
    { id: `${venue.siteID}-status-kitchen`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, user_id: venueEmpKitchen.id, uid: venueEmpKitchen.id, user_name: venueEmpKitchen.name, status: "away", customStatus: "On break", lastActive: iso(now() - 25 * 60 * 1000), created_at: now() - 25 * 60 * 1000, updated_at: now() - 25 * 60 * 1000 },
    { id: `${venue.siteID}-status-kp`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, user_id: venueEmpKp.id, uid: venueEmpKp.id, user_name: venueEmpKp.name, status: "online", lastActive: iso(now() - 3 * 60 * 1000), created_at: now() - 3 * 60 * 1000, updated_at: now() - 3 * 60 * 1000 },
    { id: `${venue.siteID}-status-support`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, user_id: "admin-support", uid: "admin-support", user_name: "Support Demo", status: "online", customStatus: "Group support", lastActive: iso(now()), created_at: now(), updated_at: now() },
  ]

  const notifications = Array.from({ length: DEMO_NOTIFICATION_COUNT }).map((_, index) => {
    const createdAt = atTime(-(index % 10), 8 + (index % 10), 5 + (index % 40))
    const updatedAt = atTime(-(index % 10), 8 + (index % 10), 5 + (index % 40))
    const isRead = index === 1 || index === 4
    const isInsight = index % 11 === 0
    const category = isInsight ? "insight" : index === 2 ? "warning" : index === 4 ? "success" : "info"
    const severity = index === 2 ? "high" : index === 5 ? "medium" : "low"
    const actor = employees[(index + venueIndex) % Math.max(1, employees.length)] || employees[0]
    const actorUid = String(actor?.id || "admin-support")
    const actorName = String(actor?.name || "Demo user")

    const insightTypes = ["hr", "stock", "booking", "finance", "pos", "supply", "company"] as const
    const insightType = insightTypes[(index + venueIndex) % insightTypes.length]
    const type =
      isInsight
        ? insightType
        : index === 0 ? "hr" :
          index === 1 ? "booking" :
          index === 2 ? "stock" :
          index === 3 ? "supply" :
          index === 4 ? "finance" :
          "hr"

    const page =
      isInsight
        ? (type === "stock" ? "PurchaseOrders" :
          type === "booking" ? "Bookings" :
          type === "finance" ? "Reports" :
          type === "pos" ? "Management" :
          type === "supply" ? "Orders" :
          type === "company" ? "Reports" :
          "Scheduling")
        : index === 0 ? "Scheduling" :
          index === 1 ? "Bookings" :
          index === 2 ? "Management" :
          index === 3 ? "Deliveries" :
          index === 4 ? "Settlements" :
          "Scheduling"

    let insightAssessmentLabel = "Assessment"
    if (isInsight) {
      const insightAssessmentByType: Record<(typeof insightTypes)[number], string[]> = {
        hr: ["Understaffed peaks", "Rota gap risk", "Coverage shortfall"],
        stock: ["Below-par SKUs", "Par shortfall", "Reorder before stockout"],
        booking: ["Underbooked sittings", "Soft peak covers", "Demand under plan"],
        finance: ["Cash runway tight", "Liquidity squeeze", "Payables spike risk"],
        pos: ["Unusual voids", "Discounts out of band", "Void pattern drift"],
        supply: ["Lead time slippage", "Inbound delays", "Supplier ETA drift"],
        company: ["Venue variance", "Site KPI spread", "Performance band drift"],
      }
      const insightAssessmentLabels = insightAssessmentByType[insightType]
      insightAssessmentLabel =
        insightAssessmentLabels[(index + venueIndex) % insightAssessmentLabels.length] || "Assessment"
    }

    const actionLabel =
      isInsight ? insightAssessmentLabel :
      index === 0 ? "Labour Check" :
      index === 1 ? "Upcoming Booking" :
      index === 2 ? "Low Stock" :
      index === 3 ? "Supplier ETA" :
      index === 4 ? "Payout Ready" :
      "Rota Update"

    const action =
      isInsight ? "ai_insight" :
      index === 2 ? "low_stock" :
      index === 1 ? "reminder" :
      index === 4 ? "approved" :
      "updated"

    const priority =
      severity === "high" ? "high" :
      severity === "medium" ? "medium" :
      "low"

    const title =
      isInsight
        ? `AI insight: ${insightAssessmentLabel}`
        : index === 0
        ? `${venue.name} labour check`
        : index === 1
          ? `${venue.name} upcoming booking`
          : index === 2
            ? `${venue.name} low stock alert`
            : index === 3
              ? `${venue.name} supplier ETA`
              : index === 4
                ? `${venue.name} payout ready`
                : `${venue.name} rota update`

    const message =
      isInsight
        ? (
            type === "stock"
              ? "AI flagged 3 items trending below par levels. Add them to the next purchase order and review par levels."
              : type === "booking"
                ? "AI expects higher covers next week. Review peak sittings and prep staffing coverage before service."
                : type === "finance"
                  ? "AI predicts a tighter cash position in the next 14 days. Review bills due and expected settlements."
                  : type === "pos"
                    ? "AI spotted unusual void/discount patterns. Review staff permissions and daily exception reports."
                    : type === "supply"
                      ? "AI sees delayed deliveries risk. Confirm ETAs and place backup orders for critical items."
                      : type === "company"
                        ? "AI highlights variance across venues. Compare KPIs and replicate the strongest playbook."
                        : "AI sees rota gaps on upcoming peak services. Add cover before demand rises."
          )
        : index === 0
        ? `Wage spend is ${(18 + venues.indexOf(venue) * 2).toFixed(0)}% of projected sales today.`
        : index === 1
          ? `Largest booking in the next 24h is for ${8 + venues.indexOf(venue) * 2} covers.`
          : index === 2
            ? `${productCategoryForVenue(venue.siteType)} Item ${index + 1} is close to minimum level.`
            : index === 3
              ? `Next delivery window is scheduled for ${new Date(atTime(1, 10)).toLocaleDateString("en-GB")}.`
              : index === 4
                ? `Yesterday's settlements have been posted to finance.`
                : `Two shifts changed in the next 48 hours and need review.`

    return {
      // Scope fields used by the demo router filter
      id: `${venue.siteID}-notification-${index + 1}`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      subsite_id: venue.subsiteID,

      // Fields expected by the in-app Notifications UI
      companyId: ADMIN_DEMO_COMPANY_ID,
      siteId: venue.siteID,
      subsiteId: venue.subsiteID,
      userId: "admin-support",
      type,
      action,
      title,
      message,
      read: isRead,
      priority,
      category,
      timestamp: createdAt,
      createdAt,
      updatedAt,
      metadata: {
        section: type,
        page,
        actionLabel,
        siteName: venue.name,
        subsiteName: venue.subsiteID,
        actorUid,
        actorName,
        path:
          isInsight
            ? (
                type === "stock" ? "/Stock/PurchaseOrders" :
                type === "booking" ? "/Bookings" :
                type === "finance" ? "/Finance/Reports" :
                type === "pos" ? "/POS/Management" :
                type === "supply" ? "/Supply/Orders" :
                type === "company" ? "/Company/Reports" :
                "/HR/Scheduling/ScheduleManager"
              )
            : type === "hr" ? "/HR/Scheduling" :
              type === "booking" ? "/Bookings" :
              type === "stock" ? "/Stock" :
              type === "supply" ? "/Supply" :
              type === "finance" ? "/Finance" :
              "/App",
        aiInsight: isInsight,
        insightKey: isInsight ? `${venue.siteID}:demo:${type}:${index}` : undefined,
        demo: true,
        venueName: venue.name,
      },

      // Legacy demo-only fields (kept for filtering endpoints that use status/severity)
      status: isRead ? "read" : "unread",
      severity,
      created_at: createdAt,
      updated_at: updatedAt,
    }
  })

  const notificationSettings = [
    {
      id: `${venue.siteID}-notification-settings`,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      email: true,
      push: true,
      sms: false,
      created_at: atTime(-20, 9),
      updated_at: atTime(-1, 9),
    },
  ]

  const locations = stockLocations.map((location) => ({
    id: location.id,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    name: location.name,
    description: location.description,
    created_at: location.created_at,
    updated_at: location.updated_at,
  }))

  const locationProducts = stockItems.slice(0, DEMO_LOCATION_PRODUCT_COUNT).map((item, index) => ({
    id: `${venue.siteID}-location-product-${index + 1}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: venue.siteID,
    location_id: stockLocations[index % stockLocations.length].id,
    product_id: stockProducts[index].id,
    quantity: item.quantity - index * 2,
    created_at: atTime(-2, 9),
    updated_at: atTime(0, 7),
  }))

  const makeChecklist = (
    suffix: string,
    title: string,
    category: string,
    sectionTitle: string,
    itemTitles: string[],
    frequency: "daily" | "weekly" | "monthly" | "continuous" = "daily",
  ) => {
    const id = `${venue.siteID}-checklist-${suffix}`
    const items = itemTitles.map((itemTitle, index) => ({
      id: `${id}-item-${index + 1}`,
      title: itemTitle,
      description: "",
      type: "yesno",
      required: true,
    }))
    return {
      id,
      company_id: ADMIN_DEMO_COMPANY_ID,
      companyId: ADMIN_DEMO_COMPANY_ID,
      site_id: venue.siteID,
      siteId: venue.siteID,
      subsite_id: venue.subsiteID,
      subsiteId: venue.subsiteID,
      title,
      description: `${title} for ${venue.name}.`,
      category,
      status: "active",
      isGlobalAccess: false,
      assignedTo: roleRecords.slice(0, 3).map((role) => role.id),
      assignedToTeams: departmentRecords.slice(0, 1).map((department) => department.id),
      assignments: {
        roles: roleRecords.slice(0, 3).map((role) => role.id),
        departments: departmentRecords.slice(0, 1).map((department) => department.id),
        employees: employees.slice(0, 4).map((employee) => employee.id),
      },
      items,
      sections: [
        {
          id: `${id}-section-1`,
          title: sectionTitle,
          description: "",
          sectionType: "standard",
          order: 1,
          items,
        },
      ],
      schedule: {
        id: `${id}-schedule`,
        type: frequency === "continuous" ? "continuous" : "daily",
        frequency,
        time: suffix === "close" ? "22:30" : "08:00",
        openingDay: "monday",
        closingDay: "sunday",
        openingTime: suffix === "close" ? "21:30" : "07:30",
        closingTime: suffix === "close" ? "23:30" : "10:00",
        repeatDays: { monday: true, tuesday: true, wednesday: true, thursday: true, friday: true, saturday: true, sunday: true },
        timezone: "Europe/London",
        expireTime: 12,
      },
      tracking: {
        requireNotes: suffix === "incident",
        requireSignature: suffix === "close",
        requirePhotos: suffix === "maintenance",
        requireLocation: false,
      },
      createdBy: opsManager?.id || employees[0]?.id || "demo-manager",
      createdAt: atTime(-24, 9),
      updatedAt: atTime(-1, 9),
      created_at: atTime(-24, 9),
      updated_at: atTime(-1, 9),
    }
  }

  const checklists = [
    makeChecklist("open", "Opening Readiness", "Operations", "Opening checks", ["Front door and till area ready", "Coffee/bar station stocked", "Toilets checked", "Team briefing complete"]),
    makeChecklist("close", "Closing Handover", "Operations", "Closing checks", ["Cash-up completed", "Fridges locked and labelled", "Cleaning checklist complete", "Manager sign-off captured"]),
    makeChecklist("maintenance", "Weekly Safety Walk", "Safety", "Safety checks", ["Fire exits clear", "First aid kit stocked", "Trip hazards reviewed", "Equipment defects logged"], "weekly"),
    makeChecklist("incident", "Service Incident Review", "Compliance", "Incident review", ["Incident notes recorded", "Customer follow-up assigned", "Manager reviewed", "Preventative action agreed"], "continuous"),
  ]

  const checklistStatusPattern = ["completed", "completed", "late", "completed", "in_progress", "expired", "completed"]
  const checklistCompletions = checklists.flatMap((checklist, checklistIndex) =>
    Array.from({ length: 7 }).map((_, index) => {
      const status = checklistStatusPattern[(index + checklistIndex) % checklistStatusPattern.length]
      const isLate = status === "late"
      const completedAt = atTime(-index, checklistIndex % 2 === 0 ? 9 : 22, 10 + index)
      const score = status === "completed" ? 100 - ((index + checklistIndex) % 2) * 4 : status === "late" ? 84 : status === "expired" ? 68 : 52
      const responseEntries = (checklist.items || []).map((item: any) => [
        item.id,
        {
          itemId: item.id,
          itemTitle: item.title,
          sectionTitle: checklist.sections?.[0]?.title,
          type: item.type,
          value: status === "in_progress" && item.id.endsWith("-4") ? false : true,
          completed: status !== "in_progress" || !item.id.endsWith("-4"),
          explanation:
            status === "late" && item.id.endsWith("-2")
              ? "Completed after the target window during the demo service."
              : status === "expired" && item.id.endsWith("-3")
                ? "Follow-up required by the duty manager."
                : "",
        },
      ])
      return {
        id: `${checklist.id}-completion-${index + 1}`,
        completionId: `${checklist.id}-completion-${index + 1}`,
        checklistId: checklist.id,
        checklist_id: checklist.id,
        checklistTitle: checklist.title,
        company_id: ADMIN_DEMO_COMPANY_ID,
        companyId: ADMIN_DEMO_COMPANY_ID,
        site_id: venue.siteID,
        siteId: venue.siteID,
        subsite_id: venue.subsiteID,
        subsiteId: venue.subsiteID,
        completedBy: employees[(index + checklistIndex) % employees.length]?.id || "demo-user",
        completed_by: employees[(index + checklistIndex) % employees.length]?.id || "demo-user",
        completedAt,
        completed_at: completedAt,
        status,
        responses: Object.fromEntries(responseEntries),
        completionScore: score,
        score,
        isLate,
        late: isLate,
        dueAt: atTime(-index, checklistIndex % 2 === 0 ? 9 : 22, 0),
        due_at: atTime(-index, checklistIndex % 2 === 0 ? 9 : 22, 0),
        startedAt: atTime(-index, checklistIndex % 2 === 0 ? 8 : 21, 45),
        started_at: atTime(-index, checklistIndex % 2 === 0 ? 8 : 21, 45),
        overallNotes:
          status === "completed"
            ? index === 0
              ? "All checks completed for demo service."
              : "Routine checklist completed with no blockers."
            : status === "late"
              ? "Completed late after a busy service period."
              : status === "expired"
                ? "Checklist expired before final manager sign-off."
                : "Checklist started and awaiting final item completion.",
        signatureName: checklist.tracking?.requireSignature ? employees[(index + checklistIndex) % employees.length]?.name : "",
        photoUrls: checklist.tracking?.requirePhotos ? [`https://placehold.co/320x240?text=${encodeURIComponent(checklist.title)}`] : [],
        created_at: completedAt,
        updated_at: completedAt,
      }
    }),
  )

  return {
    employees,
    schedules,
    attendances,
    timeOffs,
    warnings,
    performanceReviews,
    jobs,
    candidates,
    interviews,
    announcements,
    events,
    trainings,
    benefits,
    roles: roleRecords,
    departments: departmentRecords,
    contracts: [
      { id: `${venue.siteID}-contract-1`, company_id: ADMIN_DEMO_COMPANY_ID, site_id: venue.siteID, employee_id: employees[0].id, role_id: employees[0].roleID, department_id: employees[0].departmentID, title: "Full-time contract", status: "active", created_at: atTime(-90, 9), updated_at: atTime(-10, 9) },
    ],
    checklists,
    checklistCompletions,
    bookings,
    bookingTables,
    tableTypes,
    bookingTypes,
    bookingStatuses,
    bookingCustomers,
    bookingTags,
    preorderProfiles,
    waitlist,
    floorPlans,
    floorPlanTables,
    bookingMessages,
    bookingSettings,
    bookingStats,
    stockSuppliers,
    stockItems,
    stockProducts,
    stockMeasures: buildStockMeasures(venue.siteID, venue.siteType),
    stockCategories: buildStockTaxonomy(venue.siteID, venue.siteType),
    stockCourses,
    stockParLevels: demoParLevels,
    stockParLevelProfiles: demoParLevelProfiles,
    stockPurchases: demoPurchases,
    stockSales: demoStockSales,
    purchaseOrders,
    stockCounts: stockCountsOverride || stockCounts,
    stockSettings,
    stockTargets,
    stockIntegrations,
    stockLocations,
    stockTransfers,
    financeAccounts,
    financeContacts,
    financeBills,
    financeInvoices,
    financeTransactions,
    financePayments,
    financeBudgets,
    financeJournals,
    financeDimensions,
    financePeriodLocks,
    financeOpeningBalances,
    financeSettings,
    financeIntegrations,
    posBills,
    posBillItems,
    posSales,
    posPaymentTypes,
    posDevices,
    posTables,
    posDiscounts,
    posPromotions,
    posCorrections,
    posBagCheckItems,
    posBagCheckConfig,
    posLocations,
    posPaymentIntegrations,
    posTickets,
    posTicketSales,
    posPaymentTransactions,
    posGroups,
    posCourses,
    posCards,
    posFloorPlans,
    posTillScreens,
    posSettings,
    posIntegrations,
    serviceChargeRules,
    serviceChargeAllocations,
    serviceChargeEmployeeAllocations,
    supplyClients,
    supplyOrders,
    supplyDeliveries,
    supplyClientInvites,
    supplyGlobalInvites,
    supplierConnection,
    supplySettings,
    conversations,
    messages,
    conversationMembers,
    messengerContacts,
    messengerCategories,
    messengerUserSettings,
    messengerDrafts,
    messengerStatuses,
    notifications,
    notificationSettings,
    locations,
    locationProducts,
  }
}

// `rowsForVenue` is deterministic for a given venue + "today". Building it is
// expensive (~80 array allocations of seeded employees/schedules/products/
// sales/bills/etc per venue) and used to run on EVERY `authedDataFetch` call.
// Cache the per-venue payload and the aggregated dataset at module scope so
// the work happens exactly once per session.
let rowsForVenueCache: Map<string, ReturnType<typeof rowsForVenue>> | null = null
let allRowsCache: Record<string, any[]> | null = null

// -----------------------------------------------------------------------------
// Editable demo overlay (create / edit / delete that survives reloads + resets daily)
// -----------------------------------------------------------------------------
// Historically every write to the admin demo tenant was discarded as a no-op, so
// the UI looked read-only. To let users genuinely create/edit/delete data we keep
// a small "overlay" of their changes layered on top of the deterministic seed.
// The overlay is persisted in localStorage and stamped with the calendar day it
// was created on; on the first load of a new day (or via the manual "Reset demo
// data" control) it is discarded so the tenant returns to its default seeded
// state. This keeps the demo fully interactive while still resetting itself daily.
const DEMO_OVERLAY_STORAGE_KEY = ADMIN_DEMO_OVERLAY_STORAGE_KEY

type DemoOverlayEntry = { upserts: Record<string, any>; deletes: string[] }
type DemoOverlay = Record<string, DemoOverlayEntry>

let demoOverlayCache: DemoOverlay | null = null
// Generic KV store overrides (`/settings/generic/<key>`). Many "create/edit"
// surfaces (HR recruitment/training/warnings/announcements/benefits, all module
// settings, business settings, etc.) persist through this KV channel rather than
// a REST resource, so we record their writes here too. Value is the full payload
// last written for that key.
let demoGenericKvCache: Record<string, any> | null = null

const demoTodayKey = (): string => {
  const d = new Date()
  const month = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${d.getFullYear()}-${month}-${day}`
}

const getDemoStorage = (): Storage | null => {
  try {
    if (typeof window !== "undefined" && window.localStorage) return window.localStorage
  } catch {
    // localStorage access can throw in private-mode / sandboxed contexts.
  }
  return null
}

const ensureDemoOverlayLoaded = (): void => {
  if (demoOverlayCache && demoGenericKvCache) return
  const store = getDemoStorage()
  if (store) {
    try {
      const raw = store.getItem(DEMO_OVERLAY_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as { day?: string; data?: DemoOverlay; kv?: Record<string, any> }
        // Calendar-day reset: anything stamped before today is discarded so the
        // tenant reseeds to its default state on the first load of a new day.
        if (parsed && parsed.day === demoTodayKey()) {
          demoOverlayCache = parsed.data && typeof parsed.data === "object" ? parsed.data : {}
          demoGenericKvCache = parsed.kv && typeof parsed.kv === "object" ? parsed.kv : {}
          return
        }
        store.removeItem(DEMO_OVERLAY_STORAGE_KEY)
      }
    } catch {
      // Corrupt payload — start from a clean overlay.
    }
  }
  demoOverlayCache = {}
  demoGenericKvCache = {}
}

const loadDemoOverlay = (): DemoOverlay => {
  ensureDemoOverlayLoaded()
  return demoOverlayCache as DemoOverlay
}

const loadDemoGenericKv = (): Record<string, any> => {
  ensureDemoOverlayLoaded()
  return demoGenericKvCache as Record<string, any>
}

const persistDemoOverlay = (): void => {
  const store = getDemoStorage()
  if (!store) return
  try {
    store.setItem(
      DEMO_OVERLAY_STORAGE_KEY,
      JSON.stringify({ day: demoTodayKey(), data: demoOverlayCache || {}, kv: demoGenericKvCache || {} }),
    )
  } catch {
    // Quota / privacy mode — the overlay still works for the live session.
  }
}

// Returns the last-written payload for a generic-KV key, or `undefined` if the
// user has not overridden it this session/day.
const getDemoGenericKvOverride = (key: string): any => {
  const kv = loadDemoGenericKv()
  return Object.prototype.hasOwnProperty.call(kv, key) ? kv[key] : undefined
}

const setDemoGenericKvOverride = (key: string, value: any): void => {
  const kv = loadDemoGenericKv()
  kv[key] = value
  persistDemoOverlay()
}

// Single-row module settings (bookings/finance/pos/supply settings, etc.) are
// saved through dedicated REST endpoints rather than the generic KV channel.
// We persist them via the same KV overlay under a synthetic scoped key so those
// settings pages also survive reloads until the daily / manual reset.
const demoSettingsKey = (moduleName: string, scope: Scope, extra = ""): string =>
  `__settings__|${moduleName}|${String(scope.companyId || ADMIN_DEMO_COMPANY_ID)}|${String(scope.siteId || "")}|${String(scope.subsiteId || "")}|${extra}`

const readDemoSettings = (moduleName: string, scope: Scope, seed: any, extra = ""): any => {
  const override = getDemoGenericKvOverride(demoSettingsKey(moduleName, scope, extra))
  return override !== undefined ? override : seed
}

const writeDemoSettings = (moduleName: string, scope: Scope, seed: any, patch: any, extra = ""): any => {
  const current = readDemoSettings(moduleName, scope, seed, extra)
  const merged = { ...(current || {}), ...(patch || {}) }
  setDemoGenericKvOverride(demoSettingsKey(moduleName, scope, extra), merged)
  return merged
}

const rowIdOf = (row: any): string => String(row?.id ?? "")

const stripUndefined = (row: any): any => {
  if (!row || typeof row !== "object") return row
  const out: any = {}
  for (const [key, value] of Object.entries(row)) {
    if (value !== undefined) out[key] = value
  }
  return out
}

// Maps an HTTP `${module}:${resource}` pair to the aggregate collection key it is
// backed by. Mirrors the read switch in `getRowsForResource` so writes land in the
// exact array reads pull from. Single-row settings/stats resources are handled by
// dedicated branches and intentionally omitted here.
const DEMO_COLLECTION_BY_RESOURCE: Record<string, string> = {
  "hr:employees": "employees",
  "hr:schedules": "schedules",
  "hr:attendances": "attendances",
  "hr:timeOffs": "timeOffs",
  "hr:warnings": "warnings",
  "hr:performanceReviews": "performanceReviews",
  "hr:jobs": "jobs",
  "hr:candidates": "candidates",
  "hr:interviews": "interviews",
  "hr:announcements": "announcements",
  "hr:events": "events",
  "hr:trainings": "trainings",
  "hr:benefits": "benefits",
  "hr:roles": "roles",
  "hr:departments": "departments",
  "hr:contracts": "contracts",
  "hr:serviceChargeRules": "serviceChargeRules",
  "hr:serviceChargeAllocations": "serviceChargeAllocations",
  "hr:serviceChargeEmployeeAllocations": "serviceChargeEmployeeAllocations",
  "bookings:bookings": "bookings",
  "bookings:tables": "bookingTables",
  "bookings:locations": "bookingTables",
  "bookings:tableTypes": "tableTypes",
  "bookings:bookingTypes": "bookingTypes",
  "bookings:types": "bookingTypes",
  "bookings:statuses": "bookingStatuses",
  "bookings:customers": "bookingCustomers",
  "bookings:tags": "bookingTags",
  "bookings:bookingTags": "bookingTags",
  "bookings:preorderProfiles": "preorderProfiles",
  "bookings:waitlist": "waitlist",
  "bookings:floorPlans": "floorPlans",
  "bookings:messages": "bookingMessages",
  "stock:suppliers": "stockSuppliers",
  "stock:items": "stockItems",
  "stock:products": "stockProducts",
  "stock:measures": "stockMeasures",
  "stock:categories": "stockCategories",
  "stock:courses": "stockCourses",
  "stock:purchases": "stockPurchases",
  "stock:sales": "stockSales",
  "stock:parLevels": "stockParLevels",
  "stock:parLevelProfiles": "stockParLevelProfiles",
  "stock:purchaseOrders": "purchaseOrders",
  "stock:stockCounts": "stockCounts",
  "stock:counts": "stockCounts",
  "stock:targets": "stockTargets",
  "stock:integrations": "stockIntegrations",
  "stock:locations": "stockLocations",
  "stock:transfers": "stockTransfers",
  "finance:accounts": "financeAccounts",
  "finance:contacts": "financeContacts",
  "finance:bills": "financeBills",
  "finance:invoices": "financeInvoices",
  "finance:transactions": "financeTransactions",
  "finance:payments": "financePayments",
  "finance:budgets": "financeBudgets",
  "finance:journals": "financeJournals",
  "finance:dimensions": "financeDimensions",
  "finance:periodLocks": "financePeriodLocks",
  "finance:openingBalances": "financeOpeningBalances",
  "finance:integrations": "financeIntegrations",
  "pos:bills": "posBills",
  "pos:billItems": "posBillItems",
  "pos:sales": "posSales",
  "pos:transactions": "posPaymentTransactions",
  "pos:paymentTypes": "posPaymentTypes",
  "pos:devices": "posDevices",
  "pos:tables": "posTables",
  "pos:discounts": "posDiscounts",
  "pos:promotions": "posPromotions",
  "pos:corrections": "posCorrections",
  "pos:bagCheckItems": "posBagCheckItems",
  "pos:bagCheckConfig": "posBagCheckConfig",
  "pos:locations": "posLocations",
  "pos:paymentIntegrations": "posPaymentIntegrations",
  "pos:tickets": "posTickets",
  "pos:ticketSales": "posTicketSales",
  "pos:paymentTransactions": "posPaymentTransactions",
  "pos:groups": "posGroups",
  "pos:courses": "posCourses",
  "pos:cards": "posCards",
  "pos:floorplans": "posFloorPlans",
  "pos:tillscreens": "posTillScreens",
  "supply:clients": "supplyClients",
  "supply:orders": "supplyOrders",
  "supply:deliveries": "supplyDeliveries",
  "supply:clientInvites": "supplyClientInvites",
  "supply:globalInvites": "supplyGlobalInvites",
  "messenger:conversations": "conversations",
  "messenger:messages": "messages",
  "messenger:members": "conversationMembers",
  "messenger:contacts": "messengerContacts",
  "messenger:categories": "messengerCategories",
  "messenger:userSettings": "messengerUserSettings",
  "messenger:drafts": "messengerDrafts",
  "messenger:statuses": "messengerStatuses",
  "notifications:notifications": "notifications",
  "location:locations": "locations",
  "location:products": "locationProducts",
}

const resolveDemoCollection = (moduleName: string, resource: string): string | null =>
  DEMO_COLLECTION_BY_RESOURCE[`${moduleName}:${resource}`] || null

// Replay the persisted overlay on top of a freshly-seeded aggregate so reloads
// keep the user's same-day changes.
const applyOverlayToAggregate = (aggregate: Record<string, any[]>): void => {
  const overlay = loadDemoOverlay()
  for (const [collection, entry] of Object.entries(overlay)) {
    if (!entry) continue
    const current = Array.isArray(aggregate[collection]) ? aggregate[collection] : (aggregate[collection] = [])
    const deletes = new Set((entry.deletes || []).map(String))
    let next = deletes.size ? current.filter((row) => !deletes.has(rowIdOf(row))) : current
    for (const [id, row] of Object.entries(entry.upserts || {})) {
      const idx = next.findIndex((existing) => rowIdOf(existing) === String(id))
      if (idx >= 0) next[idx] = { ...next[idx], ...row }
      else next.push(row)
    }
    aggregate[collection] = next
  }
}

// Records a single create/update/delete: persists it to the overlay AND mirrors
// it onto the live aggregate cache so the change is visible immediately without a
// full reseed.
const recordDemoMutation = (
  collection: string | null,
  op: "upsert" | "delete",
  id: string,
  row?: any,
): void => {
  if (!collection || !id) return
  const overlay = loadDemoOverlay()
  const entry = overlay[collection] || (overlay[collection] = { upserts: {}, deletes: [] })
  const cleanRow = op === "upsert" ? stripUndefined(row) : undefined

  if (op === "delete") {
    delete entry.upserts[id]
    if (!entry.deletes.includes(id)) entry.deletes.push(id)
  } else {
    entry.upserts[id] = { ...(entry.upserts[id] || {}), ...cleanRow, id }
    entry.deletes = entry.deletes.filter((existing) => existing !== id)
  }
  persistDemoOverlay()

  if (allRowsCache) {
    const current = Array.isArray(allRowsCache[collection])
      ? allRowsCache[collection]
      : (allRowsCache[collection] = [])
    if (op === "delete") {
      allRowsCache[collection] = current.filter((existing) => rowIdOf(existing) !== String(id))
    } else {
      const idx = current.findIndex((existing) => rowIdOf(existing) === String(id))
      if (idx >= 0) current[idx] = { ...current[idx], ...cleanRow, id }
      else current.push({ ...cleanRow, id })
    }
  }
}

/**
 * Wipe all same-day demo edits and restore the default seeded dataset. Wired to
 * the manual "Reset demo data" control and safe to call at any time.
 */
export const resetAdminDemoData = (): void => {
  demoOverlayCache = {}
  demoGenericKvCache = {}
  const store = getDemoStorage()
  if (store) {
    try {
      store.removeItem(DEMO_OVERLAY_STORAGE_KEY)
    } catch {
      // ignore — nothing persisted to clear
    }
  }
  demoStockPurchasePatchesByKey.clear()
  demoStockProductPatchesByKey.clear()
  allRowsCache = null
  rowsForVenueCache = null
  try {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(ADMIN_DEMO_RESET_EVENT))
    }
  } catch {
    // ignore — event dispatch is best-effort
  }
}

const getRowsForVenueCached = (venue: (typeof venues)[number]) => {
  if (!rowsForVenueCache) rowsForVenueCache = new Map()
  const cached = rowsForVenueCache.get(venue.siteID)
  if (cached) return cached
  const built = rowsForVenue(venue)
  rowsForVenueCache.set(venue.siteID, built)
  return built
}

/**
 * Force the demo dataset cache to populate ahead of any HTTP fetch. Called
 * once by `preloadAdminDemoData` so the first navigation in a demo session
 * doesn't pay the ~50ms cost of seeding four venues × ~80 collections each.
 */
export const warmAdminDemoCache = (): void => {
  getAllRows()
}

const getAllRows = () => {
  if (allRowsCache) return allRowsCache
  const aggregate: Record<string, any[]> = {
    employees: [],
    schedules: [],
    attendances: [],
    timeOffs: [],
    warnings: [],
    performanceReviews: [],
    jobs: [],
    candidates: [],
    interviews: [],
    announcements: [],
    events: [],
    trainings: [],
    benefits: [],
    roles: [],
    departments: [],
    contracts: [],
    checklists: [],
    checklistCompletions: [],
    bookings: [],
    bookingTables: [],
    tableTypes: [],
    bookingTypes: [],
    bookingStatuses: [],
    bookingCustomers: [],
    bookingTags: [],
    preorderProfiles: [],
    waitlist: [],
    floorPlans: [],
    floorPlanTables: [],
    bookingMessages: [],
    bookingSettings: [],
    bookingStats: [],
    stockSuppliers: [],
    stockItems: [],
    stockProducts: [],
    stockMeasures: [],
    stockCategories: [],
    stockCourses: [],
    stockParLevels: [],
    stockParLevelProfiles: [],
    stockPurchases: [],
    stockSales: [],
    purchaseOrders: [],
    stockCounts: [],
    stockSettings: [],
    stockTargets: [],
    stockIntegrations: [],
    stockLocations: [],
    stockTransfers: [],
    financeAccounts: [],
    financeContacts: [],
    financeBills: [],
    financeInvoices: [],
    financeTransactions: [],
    financePayments: [],
    financeBudgets: [],
    financeJournals: [],
    financeDimensions: [],
    financePeriodLocks: [],
    financeOpeningBalances: [],
    financeSettings: [],
    financeIntegrations: [],
    posBills: [],
    posBillItems: [],
    posSales: [],
    posPaymentTypes: [],
    posDevices: [],
    posTables: [],
    posDiscounts: [],
    posPromotions: [],
    posCorrections: [],
    posBagCheckItems: [],
    posBagCheckConfig: [],
    posLocations: [],
    posPaymentIntegrations: [],
    posTickets: [],
    posTicketSales: [],
    posPaymentTransactions: [],
    posGroups: [],
    posCourses: [],
    posCards: [],
    posFloorPlans: [],
    posTillScreens: [],
    posSettings: [],
    posIntegrations: [],
    serviceChargeRules: [],
    serviceChargeAllocations: [],
    serviceChargeEmployeeAllocations: [],
    supplyClients: [],
    supplyOrders: [],
    supplyDeliveries: [],
    supplyClientInvites: [],
    supplyGlobalInvites: [],
    supplierConnection: [],
    supplySettings: [],
    conversations: [],
    messages: [],
    conversationMembers: [],
    messengerContacts: [],
    messengerCategories: [],
    messengerUserSettings: [],
    messengerDrafts: [],
    messengerStatuses: [],
    notifications: [],
    notificationSettings: [],
    locations: [],
    locationProducts: [],
  }

  venues.forEach((venue) => {
    const venueRows = getRowsForVenueCached(venue)
    Object.entries(venueRows).forEach(([key, rows]) => {
      aggregate[key] = [...(aggregate[key] || []), ...rows]
    })
  })

  // Enrich stock products/items with category & measure NAMES alongside the
  // existing IDs. The UI (StockTable, StockDashboardFull, etc.) looks up IDs in
  // state.categories/state.measures and falls back to the raw ID when the
  // lookup misses — which previously surfaced as "Unknown Unit" chips on the
  // items list and category IDs in the Stock dashboard's category breakdown
  // whenever a product referenced a sales-division/subcategory id (or before
  // categories finished loading). Carrying the resolved name on the row makes
  // the rendering deterministic and removes the dependency on load order.
  decorateStockRowsWithNames(aggregate)

  // Layer any persisted same-day user edits on top of the fresh seed so
  // create/edit/delete survive reloads (until the daily / manual reset).
  applyOverlayToAggregate(aggregate)

  allRowsCache = aggregate
  return aggregate
}

const decorateStockRowsWithNames = (aggregate: Record<string, any[]>): void => {
  const measureName = new Map<string, string>()
  for (const m of aggregate.stockMeasures || []) {
    const id = String(m?.id || "")
    if (!id) continue
    const name = String(m?.name || m?.abbreviation || m?.unit || "").trim()
    if (name) measureName.set(id, name)
  }

  // Build a single map covering Categories, Subcategories AND SaleDivisions so a
  // product whose `categoryId` happens to reference a sales-division row (a
  // legitimate shape elsewhere in the codebase) still resolves to a name.
  const taxonomyName = new Map<string, string>()
  const taxonomyKind = new Map<string, string>()
  for (const c of aggregate.stockCategories || []) {
    const id = String(c?.id || "")
    if (!id) continue
    const name = String(c?.name || "").trim()
    if (name) taxonomyName.set(id, name)
    const kind = String(c?.kind || "").trim()
    if (kind) taxonomyKind.set(id, kind)
  }

  const lookupTaxName = (id?: unknown): string => {
    if (!id) return ""
    return taxonomyName.get(String(id)) || ""
  }
  const lookupMeasureName = (id?: unknown): string => {
    if (!id) return ""
    return measureName.get(String(id)) || ""
  }

  const enrichUnits = (units: any): any => {
    if (!Array.isArray(units)) return units
    return units.map((u: any) => {
      if (!u || typeof u !== "object") return u
      if (u.measureName) return u
      const name = lookupMeasureName(u.measure)
      return name ? { ...u, measureName: name } : u
    })
  }

  const enrichPurchase = (purchase: any): any => {
    if (!purchase || typeof purchase !== "object") return purchase
    const next: any = { ...purchase }
    const defaultName = lookupMeasureName(purchase.defaultMeasure || purchase.measure)
    if (defaultName && !next.measureName) next.measureName = defaultName
    if (Array.isArray(purchase.units)) next.units = enrichUnits(purchase.units)
    return next
  }

  // Deterministic hash → [0,1). Keeps the demo "feel" identical across reloads
  // while still spreading stock levels across the no-stock / low-stock / in-
  // stock buckets so the Items KPI breakdown bar isn't 100% red.
  const hashUnit = (input: string): number => {
    let h = 2166136261 >>> 0
    for (let i = 0; i < input.length; i += 1) {
      h ^= input.charCodeAt(i)
      h = Math.imul(h, 16777619) >>> 0
    }
    return (h >>> 0) / 0xffffffff
  }

  aggregate.stockProducts = (aggregate.stockProducts || []).map((p: any) => {
    if (!p || typeof p !== "object") return p
    const next: any = { ...p }
    const catName = lookupTaxName(p.categoryId)
    if (catName && !next.categoryName) next.categoryName = catName
    const subName = lookupTaxName(p.subcategoryId)
    if (subName && !next.subcategoryName) next.subcategoryName = subName
    const divName = lookupTaxName(p.salesDivisionId)
    if (divName && !next.salesDivisionName) next.salesDivisionName = divName
    if (next.purchase) next.purchase = enrichPurchase(next.purchase)
    if (next.sale) next.sale = enrichPurchase(next.sale)

    // Stock level distribution. Recipes are made-to-order so we leave them at
    // 0; only inventory items contribute to the In stock / Low stock / No
    // stock breakdown so the bar tells a realistic story (~12% no stock,
    // ~22% low stock, ~66% in stock).
    if (String(next.type || "inventory") === "inventory") {
      const id = String(next.id || next.sku || next.name || "")
      const seed = hashUnit(`stock-level|${id}`)
      const reorderSeed = hashUnit(`reorder|${id}`)
      const reorderLevel = Math.max(2, Math.round(4 + reorderSeed * 18)) // 4..22
      let qty: number
      if (seed < 0.12) {
        qty = 0
      } else if (seed < 0.34) {
        // strictly below the reorder level so the "low stock" bucket fires
        qty = Math.max(1, Math.round(reorderLevel * (0.2 + (seed - 0.12) * 1.6)))
        if (qty >= reorderLevel) qty = Math.max(1, reorderLevel - 1)
      } else {
        // comfortably above the reorder level
        qty = Math.round(reorderLevel * (1.4 + seed * 4))
      }

      if (!next.predictedStock || next.predictedStock === 0) next.predictedStock = qty
      if (!next.currentStock || next.currentStock === 0) next.currentStock = qty

      const existingPurchase = next.purchase && typeof next.purchase === "object" ? next.purchase : {}
      const existingReorder = Number(existingPurchase.reorderLevel ?? 0)
      if (!existingReorder) {
        next.purchase = { ...existingPurchase, reorderLevel }
      }
      if (!next.parLevel) next.parLevel = reorderLevel
    }

    return next
  })

  // Mirror the same stock numbers onto the legacy `stockItems` list so the
  // Items page and any consumer of /stock/items sees realistic on-hand values
  // instead of zero for every row.
  const productStockById = new Map<string, { current: number; reorder: number }>()
  for (const product of aggregate.stockProducts || []) {
    const id = String(product?.id || "")
    if (!id) continue
    productStockById.set(id, {
      current: Number(product?.currentStock ?? product?.predictedStock ?? 0) || 0,
      reorder: Number(product?.purchase?.reorderLevel ?? product?.parLevel ?? 0) || 0,
    })
  }

  aggregate.stockItems = (aggregate.stockItems || []).map((row: any) => {
    if (!row || typeof row !== "object") return row
    const next: any = { ...row }
    const rawCategory = String(next.category || "")
    if (rawCategory && taxonomyName.has(rawCategory)) {
      next.category = taxonomyName.get(rawCategory) as string
    }
    const rawUnit = String(next.unit || "")
    if (rawUnit && measureName.has(rawUnit)) {
      next.unit = measureName.get(rawUnit) as string
    }
    const stock = productStockById.get(String(next.id || ""))
    if (stock) {
      if (!next.currentStock || next.currentStock === 0) next.currentStock = stock.current
      if (!next.reorderLevel || next.reorderLevel === 0) next.reorderLevel = stock.reorder
    }
    return next
  })

  // Silence unused-locals lint for now-unused kind map (kept for future
  // breakdown filters that may need to know if an id is a SaleDivision).
  void taxonomyKind
}

const parseScopePath = (path?: string | null) => {
  const parts = String(path || "").split("/").filter(Boolean)
  const scope: Scope = {}
  for (let index = 0; index < parts.length - 1; index += 1) {
    if (parts[index] === "companies") scope.companyId = parts[index + 1]
    if (parts[index] === "sites") scope.siteId = parts[index + 1]
    if (parts[index] === "subsites") scope.subsiteId = parts[index + 1]
  }
  return scope
}

export const getAdminDemoScope = (params: URLSearchParams, body?: any, routeId?: string): Scope => {
  const basePath = params.get("basePath") || params.get("path") || body?.basePath || body?.path || null
  const supplyPathValue = params.get("supplyPath") || body?.supplyPath || null
  const pathScope = parseScopePath(basePath || supplyPathValue)
  // Several modules (bookings types/tags/preorders, HR/business settings, etc.) read
  // from the generic KV store via `/settings/generic/<encoded-key>` WITHOUT passing a
  // `basePath`/`companyId` query param — the scope lives entirely inside the route id
  // (e.g. `companies/<id>/data/bookings/tags`). Decode and parse it so these requests
  // resolve to the correct (demo) tenant instead of falling through to the empty backend.
  const decodedRouteId = (() => {
    if (!routeId) return null
    try {
      return decodeURIComponent(routeId)
    } catch {
      return routeId
    }
  })()
  const routeScope = parseScopePath(decodedRouteId)
  const companyId =
    body?.companyId ||
    params.get("companyId") ||
    pathScope.companyId ||
    routeScope.companyId ||
    (routeId && (routeId === ADMIN_DEMO_COMPANY_ID || decodedRouteId === ADMIN_DEMO_COMPANY_ID)
      ? ADMIN_DEMO_COMPANY_ID
      : undefined)
  const siteId = body?.siteId || params.get("siteId") || pathScope.siteId || routeScope.siteId || null
  const subsiteId =
    body?.subsiteId || params.get("subsiteId") || pathScope.subsiteId || routeScope.subsiteId || null
  return {
    companyId: companyId || undefined,
    siteId,
    subsiteId,
    basePath,
    supplyPath: supplyPathValue,
  }
}

const filterRowsByScope = (rows: any[], scope: Scope) => {
  // Fast path: when the only filter is the demo company itself (no specific
  // site or subsite), every seeded row already belongs to that company, so
  // we can return the source array as-is. This skips a ~thousands-of-rows
  // .filter() allocation on every `authedDataFetch` call to a company-scoped
  // resource (analytics, assistant, all-sites views, etc.).
  if (!scope.siteId && !scope.subsiteId) return rows
  return rows.filter((row) => {
    if (!row) return false
    if (scope.companyId && String(row.company_id || row.companyID || ADMIN_DEMO_COMPANY_ID) !== String(scope.companyId)) return false
    if (scope.siteId && String(row.site_id || row.siteId || "") !== String(scope.siteId)) return false
    if (scope.subsiteId && String(row.subsite_id || row.subsiteId || "") !== String(scope.subsiteId)) return false
    return true
  })
}

const getRowsForResource = (moduleName: string, resource: string, scope: Scope) => {
  const allRows = getAllRows()

  // Site-scoped modules normally need a `siteId` to avoid leaking placeholder
  // rows ("Draft Beer", "Spirits") into the wrong venue UI. However, the
  // assistant, analytics summaries and any other "all sites" view legitimately
  // want company-level aggregation. We treat the guard as defensive against a
  // *missing* basePath (`scope.basePath` absent) and let an explicit
  // company-scoped basePath (`companies/<id>` with no `/sites/<id>`) fall
  // through to the cross-venue aggregate below.
  const isCompanyScopedRequest =
    typeof scope.basePath === "string" && scope.basePath.length > 0
  const requiresSite =
    moduleName === "stock" ||
    moduleName === "hr" ||
    moduleName === "pos" ||
    moduleName === "bookings" ||
    moduleName === "supply"
  if (requiresSite && !scope.siteId && !isCompanyScopedRequest) return []
  // Messenger is intentionally a company-wide hub (dataManagement.messenger === "company"),
  // so `getBasePath("messenger")` returns `companies/{id}` with no site segment. Always allow
  // the read; per-venue conversations from every site aggregate into one inbox.
  // Finance may be company-scoped (`.../data/finance` with no `/sites/{id}/`); do not require siteId here.

  switch (`${moduleName}:${resource}`) {
    case "hr:employees":
      return filterRowsByScope(allRows.employees, scope)
    case "hr:schedules":
      return filterRowsByScope(allRows.schedules, scope)
    case "hr:attendances":
      return filterRowsByScope(allRows.attendances, scope)
    case "hr:timeOffs":
      return filterRowsByScope(allRows.timeOffs, scope)
    case "hr:warnings":
      return filterRowsByScope(allRows.warnings, scope)
    case "hr:performanceReviews":
      return filterRowsByScope(allRows.performanceReviews, scope)
    case "hr:jobs":
      return filterRowsByScope(allRows.jobs, scope)
    case "hr:candidates":
      return filterRowsByScope(allRows.candidates, scope)
    case "hr:interviews":
      return filterRowsByScope(allRows.interviews, scope)
    case "hr:announcements":
      return filterRowsByScope(allRows.announcements, scope)
    case "hr:events":
      return filterRowsByScope(allRows.events, scope)
    case "hr:trainings":
      return filterRowsByScope(allRows.trainings, scope)
    case "hr:benefits":
      return filterRowsByScope(allRows.benefits, scope)
    case "hr:roles":
      return filterRowsByScope(allRows.roles, scope)
    case "hr:departments":
      return filterRowsByScope(allRows.departments, scope)
    case "hr:contracts":
      return filterRowsByScope(allRows.contracts, scope)
    case "hr:serviceChargeRules":
      return filterRowsByScope(allRows.serviceChargeRules, scope)
    case "hr:serviceChargeAllocations":
      return filterRowsByScope(allRows.serviceChargeAllocations, scope)
    case "hr:serviceChargeEmployeeAllocations":
      return filterRowsByScope(allRows.serviceChargeEmployeeAllocations, scope)
    case "bookings:bookings":
      return filterRowsByScope(allRows.bookings, scope)
    case "bookings:tables":
    case "bookings:locations":
      return filterRowsByScope(allRows.bookingTables, scope)
    case "bookings:tableTypes":
      return filterRowsByScope(allRows.tableTypes, scope)
    case "bookings:bookingTypes":
    case "bookings:types":
      return filterRowsByScope(allRows.bookingTypes, scope)
    case "bookings:statuses":
      return filterRowsByScope(allRows.bookingStatuses, scope)
    case "bookings:customers":
      return filterRowsByScope(allRows.bookingCustomers, scope)
    case "bookings:tags":
    case "bookings:bookingTags":
      return filterRowsByScope(allRows.bookingTags, scope)
    case "bookings:preorderProfiles":
      return filterRowsByScope(allRows.preorderProfiles, scope)
    case "bookings:waitlist":
      return filterRowsByScope(allRows.waitlist, scope)
    case "bookings:floorPlans":
      return filterRowsByScope(allRows.floorPlans, scope)
    case "bookings:messages":
      return filterRowsByScope(allRows.bookingMessages, scope)
    case "bookings:settings":
      return filterRowsByScope(allRows.bookingSettings, scope)
    case "bookings:stats":
      return filterRowsByScope(allRows.bookingStats, scope)
    case "stock:suppliers":
      return filterRowsByScope(allRows.stockSuppliers, scope)
    case "stock:items":
      return filterRowsByScope(allRows.stockItems, scope)
    case "stock:products": {
      const rows = filterRowsByScope(allRows.stockProducts, scope)
      return rows.map((row) => {
        const id = String(row?.id || "")
        if (!id) return row
        const key = demoStockPatchKey(scope, "product", id)
        const patch = demoStockProductPatchesByKey.get(key)
        if (!patch) return row
        return mergeDemoProductPayload(row, patch)
      })
    }
    case "stock:measures":
      return filterRowsByScope(allRows.stockMeasures, scope)
    case "stock:categories":
      return filterRowsByScope(allRows.stockCategories, scope)
    case "stock:courses":
      return filterRowsByScope((allRows as any).stockCourses || [], scope)
    case "stock:purchases": {
      const rows = filterRowsByScope(allRows.stockPurchases, scope)
      return rows.map((row) => {
        const id = String(row?.id || "")
        if (!id) return row
        const key = demoStockPatchKey(scope, "purchase", id)
        const patch = demoStockPurchasePatchesByKey.get(key)
        if (!patch) return row
        return mergeDemoPurchasePayload(row, patch)
      })
    }
    case "stock:sales":
      return filterRowsByScope((allRows as any).stockSales || [], scope)
    case "stock:parLevels":
      return filterRowsByScope(allRows.stockParLevels, scope)
    case "stock:parLevelProfiles":
      return filterRowsByScope(allRows.stockParLevelProfiles, scope)
    case "stock:purchaseOrders":
      return filterRowsByScope(allRows.purchaseOrders, scope)
    case "stock:stockCounts":
      return filterRowsByScope(allRows.stockCounts, scope)
    // Supabase Stock provider uses the `/stock/counts` resource name.
    case "stock:counts":
      return filterRowsByScope(allRows.stockCounts, scope)
    case "stock:settings":
      return filterRowsByScope(allRows.stockSettings, scope)
    case "stock:targets":
      return filterRowsByScope(allRows.stockTargets, scope)
    case "stock:integrations":
      return filterRowsByScope(allRows.stockIntegrations, scope)
    case "stock:locations":
      return filterRowsByScope(allRows.stockLocations, scope)
    case "stock:transfers":
      return filterRowsByScope(allRows.stockTransfers, scope)
    case "finance:accounts":
      return filterRowsByScope(allRows.financeAccounts, scope)
    case "finance:contacts":
      return filterRowsByScope(allRows.financeContacts, scope)
    case "finance:bills":
      return filterRowsByScope(allRows.financeBills, scope)
    case "finance:invoices":
      return filterRowsByScope(allRows.financeInvoices, scope)
    case "finance:transactions":
      return filterRowsByScope(allRows.financeTransactions, scope)
    case "finance:payments":
      return filterRowsByScope(allRows.financePayments, scope)
    case "finance:budgets":
      return filterRowsByScope(allRows.financeBudgets, scope)
    case "finance:journals":
      return filterRowsByScope(allRows.financeJournals, scope)
    case "finance:dimensions":
      return filterRowsByScope(allRows.financeDimensions, scope)
    case "finance:periodLocks":
      return filterRowsByScope(allRows.financePeriodLocks, scope)
    case "finance:openingBalances":
      return filterRowsByScope(allRows.financeOpeningBalances, scope)
    case "finance:settings":
      return filterRowsByScope(allRows.financeSettings, scope)
    case "finance:integrations":
      return filterRowsByScope(allRows.financeIntegrations, scope)
    case "pos:bills":
      return filterRowsByScope(allRows.posBills, scope)
    case "pos:billItems":
      return filterRowsByScope(allRows.posBillItems, scope)
    case "pos:sales":
      return filterRowsByScope(allRows.posSales, scope)
    case "pos:transactions":
      return filterRowsByScope(allRows.posPaymentTransactions, scope)
    case "pos:paymentTypes":
      return filterRowsByScope(allRows.posPaymentTypes, scope)
    case "pos:devices":
      return filterRowsByScope(allRows.posDevices, scope)
    case "pos:tables":
      return filterRowsByScope(allRows.posTables, scope)
    case "pos:discounts":
      return filterRowsByScope(allRows.posDiscounts, scope)
    case "pos:promotions":
      return filterRowsByScope(allRows.posPromotions, scope)
    case "pos:corrections":
      return filterRowsByScope(allRows.posCorrections, scope)
    case "pos:bagCheckItems":
      return filterRowsByScope(allRows.posBagCheckItems, scope)
    case "pos:bagCheckConfig":
      return filterRowsByScope(allRows.posBagCheckConfig, scope)
    case "pos:locations":
      return filterRowsByScope(allRows.posLocations, scope)
    case "pos:paymentIntegrations":
      return filterRowsByScope(allRows.posPaymentIntegrations, scope)
    case "pos:tickets":
      return filterRowsByScope(allRows.posTickets, scope)
    case "pos:ticketSales":
      return filterRowsByScope(allRows.posTicketSales, scope)
    case "pos:paymentTransactions":
      return filterRowsByScope(allRows.posPaymentTransactions, scope)
    case "pos:groups":
      return filterRowsByScope(allRows.posGroups, scope)
    case "pos:courses":
      return filterRowsByScope(allRows.posCourses, scope)
    case "pos:cards":
      return filterRowsByScope(allRows.posCards, scope)
    case "pos:floorplans":
      return filterRowsByScope(allRows.posFloorPlans, scope)
    case "pos:tillscreens":
      return filterRowsByScope(allRows.posTillScreens, scope)
    case "pos:settings":
      return filterRowsByScope(allRows.posSettings, scope)
    case "pos:integrations":
      return filterRowsByScope(allRows.posIntegrations, scope)
    case "supply:clients":
      return filterRowsByScope(allRows.supplyClients, scope)
    case "supply:orders":
      return filterRowsByScope(allRows.supplyOrders, scope)
    case "supply:deliveries":
      return filterRowsByScope(allRows.supplyDeliveries, scope)
    case "supply:clientInvites":
      return filterRowsByScope(allRows.supplyClientInvites, scope)
    case "supply:globalInvites":
      return filterRowsByScope(allRows.supplyGlobalInvites, scope)
    case "supply:supplierConnection":
      return filterRowsByScope(allRows.supplierConnection, scope)
    case "supply:settings":
      return filterRowsByScope(allRows.supplySettings, scope)
    case "messenger:conversations":
      return filterRowsByScope(allRows.conversations, scope)
    case "messenger:messages":
      return filterRowsByScope(allRows.messages, scope)
    case "messenger:members":
      return filterRowsByScope(allRows.conversationMembers, scope)
    case "messenger:contacts":
      return filterRowsByScope(allRows.messengerContacts, scope)
    case "messenger:categories":
      return filterRowsByScope(allRows.messengerCategories, scope)
    case "messenger:userSettings":
      return filterRowsByScope(allRows.messengerUserSettings, scope)
    case "messenger:drafts":
      return filterRowsByScope(allRows.messengerDrafts, scope)
    case "messenger:statuses":
      return filterRowsByScope(allRows.messengerStatuses, scope)
    case "notifications:notifications":
      return filterRowsByScope(allRows.notifications, scope)
    case "notifications:settings":
      return filterRowsByScope(allRows.notificationSettings, scope)
    case "location:locations":
      return filterRowsByScope(allRows.locations, scope)
    case "location:products":
      return filterRowsByScope(allRows.locationProducts, scope)
    default:
      return []
  }
}

const findById = (rows: any[], id?: string) => rows.find((row) => String(row?.id || "") === String(id || ""))

const firstRow = (moduleName: string, resource: string, scope: Scope) => getRowsForResource(moduleName, resource, scope)[0] || null

const getCompanySectionSettings = (siteId: string | null, subsiteId: string | null, section: string) => ({
  dashboard: {
    widgets: ["sales", "labour", "bookings", "stockAlerts", "notifications"],
    compactMode: false,
  },
  bookings: {
    defaultView: "timeline",
    showWaitlist: true,
    highlightVipGuests: true,
  },
  hr: {
    showAttendanceWarnings: true,
    rotaWindowDays: 14,
  },
  stock: {
    showValueColumns: true,
    lowStockThresholdMode: "item",
  },
  finance: {
    showGrossNetSplit: true,
    defaultPeriod: "this-month",
  },
  pos: {
    defaultFloor: siteId || "company",
    showOpenBillsFirst: true,
  },
  messenger: {
    defaultCategory: "Operations",
    pinShiftHandover: true,
  },
  supply: {
    defaultSection: "orders",
    showUpcomingDeliveries: true,
  },
  company: {
    siteId,
    subsiteId,
    showKpis: true,
  },
}[section] || { siteId, subsiteId, enabled: true, section })

const buildCompanyOperationalReports = (siteId: string | null, subsiteId: string | null, reportType: string) => {
  const scopedVenues = siteId ? venues.filter((venue) => venue.siteID === siteId) : venues
  const targetVenues = scopedVenues.length ? scopedVenues : venues
  const selectedType = String(reportType || "").trim().toLowerCase()
  const reportTypes = selectedType ? [selectedType] : ["shift", "finance", "bookings", "maintenance", "stock"]

  const reports = targetVenues.flatMap((venue, venueIndex) => {
    const dayOffset = venueIndex + 1
    const shiftDate = iso(atTime(-dayOffset, 0)).slice(0, 10)
    const updatedAt = atTime(-dayOffset, 18, 30)
    const baseSections = {
      shift: `${venue.name} completed service with strong handover coverage. Peak trading was managed by the floor lead and close-down checks were signed off.`,
      finance: `Estimated takings were GBP ${Math.round(venue.averageSpend * (72 + venueIndex * 18)).toLocaleString("en-GB")}. Cash variance stayed inside tolerance and card settlement matched the till summary.`,
      bookings: `${18 + venueIndex * 7} bookings covered ${54 + venueIndex * 16} guests. No-show risk was low and two walk-ins were converted during the evening.`,
      maintenance: `Daily safety checks passed. One minor follow-up was logged for ${venue.siteType === "cafe" ? "coffee station deep clean" : venue.siteType === "bar" ? "ice well drainage" : "kitchen equipment inspection"}.`,
      stock: `Core stock lines were reviewed after service. ${venue.siteType === "restaurant" ? "Kitchen prep" : "Bar service"} items are ready for the next trading window.`,
    }

    return reportTypes.map((type, index) => {
      const titlePrefix =
        type === "finance"
          ? "Finance"
          : type === "bookings"
            ? "Bookings"
            : type === "maintenance"
              ? "Maintenance"
              : type === "stock"
                ? "Stock"
                : "Shift"
      const sections = {
        shift: type === "shift" ? baseSections.shift : "",
        finance: type === "finance" ? baseSections.finance : "",
        bookings: type === "bookings" ? baseSections.bookings : "",
        maintenance: type === "maintenance" ? baseSections.maintenance : "",
        stock: type === "stock" ? baseSections.stock : "",
      }
      const content = Object.values(sections).filter(Boolean).join("\n\n") || baseSections.shift
      return {
        id: `${venue.siteID}-company-report-${type}-${index + 1}`,
        company_id: ADMIN_DEMO_COMPANY_ID,
        companyId: ADMIN_DEMO_COMPANY_ID,
        site_id: venue.siteID,
        siteId: venue.siteID,
        subsite_id: subsiteId || venue.subsiteID,
        subsiteId: subsiteId || venue.subsiteID,
        title: `${venue.name} ${titlePrefix} Report`,
        name: `${venue.name} ${titlePrefix} Report`,
        content,
        category: titlePrefix,
        tags: [venue.siteType, type, "demo"],
        status: index % 2 === 0 ? "published" : "draft",
        sections,
        shiftDate,
        reportType: type,
        createdAt: atTime(-(dayOffset + 2), 12),
        updatedAt,
        created_at: atTime(-(dayOffset + 2), 12),
        updated_at: updatedAt,
        createdBy: `${venue.siteID}-employee-1`,
        updatedBy: `${venue.siteID}-employee-2`,
      }
    })
  })

  return reports.filter((report) => {
    if (siteId && String(report.siteId || "") !== String(siteId)) return false
    if (subsiteId && String(report.subsiteId || "") !== String(subsiteId)) return false
    return true
  })
}

const getCompanyReports = (siteId: string | null, subsiteId: string | null, reportType: string) =>
  buildCompanyOperationalReports(siteId, subsiteId, reportType)

export const getAdminDemoCompanySectionSettings = (siteId: string | null, subsiteId: string | null, section: string) =>
  getCompanySectionSettings(siteId, subsiteId, section)

export const getAdminDemoCompanyReports = (siteId: string | null, subsiteId: string | null, reportType: string) =>
  getCompanyReports(siteId, subsiteId, reportType)

export const getAdminDemoCompanyChecklists = (siteId: string | null, subsiteId: string | null) =>
  filterRowsByScope(getAllRows().checklists || [], {
    companyId: ADMIN_DEMO_COMPANY_ID,
    siteId,
    subsiteId,
  })

export const getAdminDemoChecklistCompletions = (siteId: string | null, subsiteId: string | null) =>
  filterRowsByScope(getAllRows().checklistCompletions || [], {
    companyId: ADMIN_DEMO_COMPANY_ID,
    siteId,
    subsiteId,
  })

export const getAdminDemoCompanyReport = (reportId: string) =>
  ["shift", "finance", "bookings", "maintenance", "stock"]
    .flatMap((type) => getCompanyReports(null, null, type))
    .find((report) => report.id === reportId) || null

export const getAdminDemoRouteResponse = (request: RouteRequest) => {
  const scope = getAdminDemoScope(request.params, request.body, request.id)
  const isDemo =
    isAdminDemoCompanyId(scope.companyId) ||
    isAdminDemoBasePath(scope.basePath) ||
    isAdminDemoBasePath(scope.supplyPath) ||
    (request.moduleName === "company" && request.resource === "companies" && isAdminDemoCompanyId(request.id))

  if (!isDemo) return null

  // Generic settings KV used by HR (and other modules). In prod this is backed by DB.
  // For the demo tenant we return deterministic seeded payloads for known keys and accept writes as no-ops.
  if (request.moduleName === "settings" && request.resource === "generic" && request.id) {
    const key = decodeURIComponent(String(request.id || ""))
    const nowStamp = now()

    // Per-venue HR profile data. Each venue gets its own brand identity,
    // hourly rate baseline and email-from configuration so the HR pages look
    // realistic when switching between sites.
    type VenueHRProfile = {
      siteId: string
      brandName: string
      domain: string
      hourlyRate: number
      autoClockOutTime: string
      maxShiftHours: number
      defaultBreakMinutes: number
      expenseCategories: string[]
      expenseSuppliers: string[]
      baselineDailyRevenue: number
      forecastJitter: number
    }
    const venueHRProfiles: VenueHRProfile[] = [
      { siteId: "demo-site-cafe", brandName: "Harbour Cafe", domain: "harbourcafe.demo.1stop.local", hourlyRate: 12.5, autoClockOutTime: "20:00", maxShiftHours: 10, defaultBreakMinutes: 30, expenseCategories: ["Utilities", "Coffee Supplies", "Marketing"], expenseSuppliers: ["Harbour Wholesale", "Harbour Roasters", "Laneway Bakery"], baselineDailyRevenue: 950, forecastJitter: 35 },
      { siteId: "demo-site-pub", brandName: "Fox & Lantern Pub", domain: "foxandlantern.demo.1stop.local", hourlyRate: 13.25, autoClockOutTime: "00:30", maxShiftHours: 12, defaultBreakMinutes: 30, expenseCategories: ["Cellar Maintenance", "Bar Supplies", "Live Music"], expenseSuppliers: ["Lantern Cask Brewery", "Northern Keg Co", "City Spirits Wholesale"], baselineDailyRevenue: 1650, forecastJitter: 90 },
      { siteId: "demo-site-restaurant", brandName: "Oak Table Restaurant", domain: "oaktable.demo.1stop.local", hourlyRate: 14.5, autoClockOutTime: "23:30", maxShiftHours: 11, defaultBreakMinutes: 45, expenseCategories: ["Produce", "Wine List", "Linen & Laundry"], expenseSuppliers: ["Orchard Square Butchers", "Greenfields Produce", "Old Vine Wine Merchants"], baselineDailyRevenue: 2400, forecastJitter: 140 },
      { siteId: "demo-site-bar", brandName: "Northlight Bar", domain: "northlightbar.demo.1stop.local", hourlyRate: 13.75, autoClockOutTime: "02:30", maxShiftHours: 12, defaultBreakMinutes: 30, expenseCategories: ["Spirits", "Cocktail Programme", "Door Security"], expenseSuppliers: ["Northlight Premium Spirits", "Mixology Supplies Co", "Citrus & Sprig"], baselineDailyRevenue: 1800, forecastJitter: 110 },
    ]

    const payloadByKey: Record<string, any> = {}

    const allRowsForGeneric = getAllRows()
    const toPayloadMap = (rows: any[]) => Object.fromEntries((rows || []).map((row: any) => [String(row?.id || ""), row]).filter(([id]: any[]) => id))
    const setPayloadAliases = (keys: Array<string | null | undefined>, payload: any) => {
      keys.forEach((key) => {
        if (key) payloadByKey[key] = payload
      })
    }

    for (const profile of venueHRProfiles) {
      const sid = profile.siteId
      const venue = venues.find((entry) => entry.siteID === sid)
      const subsiteId = venue?.subsiteID || null
      const siteRoot = `companies/${ADMIN_DEMO_COMPANY_ID}/sites/${sid}`
      const legacySiteRoot = `companies/${ADMIN_DEMO_COMPANY_ID}/data/sites/${sid}`
      const subsiteRoot = subsiteId ? `${siteRoot}/subsites/${subsiteId}` : null
      const hrSettingsRoot = `companies/${ADMIN_DEMO_COMPANY_ID}/settings/hr/sites/${sid}`
      const hrSubsiteSettingsRoot = subsiteId ? `${hrSettingsRoot}/subsites/${subsiteId}` : null
      const hrRoots = [
        `${siteRoot}/data/hr`,
        `${siteRoot}/hr`,
        `${legacySiteRoot}/data/hr`,
        `${legacySiteRoot}/hr`,
        subsiteRoot ? `${subsiteRoot}/data/hr` : null,
        subsiteRoot ? `${subsiteRoot}/hr` : null,
      ]
      const bookingRoots = [
        `${siteRoot}/data/bookings`,
        `${siteRoot}/bookings`,
        `${legacySiteRoot}/data/bookings`,
        `${legacySiteRoot}/bookings`,
        subsiteRoot ? `${subsiteRoot}/data/bookings` : null,
        subsiteRoot ? `${subsiteRoot}/bookings` : null,
      ]
      const rowsForSite = (rows: any[]) =>
        (rows || []).filter((row: any) => String(row?.site_id || row?.siteId || "") === String(sid))
      const employeeDefaultsPayload = {
        defaultDepartmentId: `${sid}-department-ops`,
        defaultRoleId: `${sid}-role-ops`,
        defaultHourlyRate: profile.hourlyRate,
        autoClockOutEnabled: true,
        autoClockOutTime: profile.autoClockOutTime,
      }
      const payrollSettingsPayload = {
        currency: "GBP",
        payFrequency: "weekly",
        weekStartsOn: 1,
        holidayYearStartMonth: 1,
        holidayYearStartDay: 1,
        includeBreaksInPaidHours: false,
        splitSalaryAndHourlyCosts: true,
        salaryDividedByDay: false,
      }
      const emailConfigPayload = {
        fromName: `${profile.brandName} HR`,
        fromEmail: `hr@${profile.domain}`,
        replyTo: `manager@${profile.domain}`,
        enabled: true,
      }
      const generalPayload = {
        rotaWindowDays: 14,
        showAttendanceWarnings: true,
        requireManagerApprovalForTimeOff: true,
        allowEmployeeShiftSwap: true,
        defaultBreakMinutes: profile.defaultBreakMinutes,
        maxShiftHours: profile.maxShiftHours,
      }
      const hrPayloads: Record<string, any> = {
        employeeDefaults: employeeDefaultsPayload,
        payrollSettings: payrollSettingsPayload,
        emailConfig: emailConfigPayload,
        analytics: {},
        general: generalPayload,
        trainings: toPayloadMap(rowsForSite(allRowsForGeneric.trainings)),
        warnings: toPayloadMap(rowsForSite(allRowsForGeneric.warnings)),
        jobs: toPayloadMap(rowsForSite(allRowsForGeneric.jobs)),
        candidates: toPayloadMap(rowsForSite(allRowsForGeneric.candidates)),
        interviews: toPayloadMap(rowsForSite(allRowsForGeneric.interviews)),
        announcements: toPayloadMap(rowsForSite(allRowsForGeneric.announcements)),
        benefits: toPayloadMap(rowsForSite(allRowsForGeneric.benefits)),
        performanceReviews: toPayloadMap(rowsForSite(allRowsForGeneric.performanceReviews)),
      }
      const reviewTemplatesPayload = {
        [`${sid}-review-template-service`]: {
          id: `${sid}-review-template-service`,
          company_id: ADMIN_DEMO_COMPANY_ID,
          site_id: sid,
          name: "Hospitality Service Review",
          description: "Demo template for service, teamwork, reliability, and development goals.",
          categories: {
            Service: 40,
            Teamwork: 30,
            Reliability: 30,
          },
          ratingOptions: [
            { value: 1, label: "Needs support" },
            { value: 3, label: "Meets expectations" },
            { value: 5, label: "Exceeds expectations" },
          ],
          active: true,
          createdAt: nowStamp - DAY_MS * 30,
          updatedAt: nowStamp - DAY_MS,
        },
      }
      hrPayloads.reviewTemplates = reviewTemplatesPayload
      hrPayloads.performanceReviewTemplates = reviewTemplatesPayload
      Object.entries(hrPayloads).forEach(([section, payload]) => {
        setPayloadAliases(hrRoots.map((root) => (root ? `${root}/${section}` : null)), payload)
      })
      setPayloadAliases([`${hrSettingsRoot}/general`, hrSubsiteSettingsRoot ? `${hrSubsiteSettingsRoot}/general` : null], generalPayload)
      setPayloadAliases([`${hrSettingsRoot}/compliance`, hrSubsiteSettingsRoot ? `${hrSubsiteSettingsRoot}/compliance` : null], {
        rightToWorkChecks: true,
        trainingRenewalDays: 365,
        warningEscalationEnabled: true,
        documentExpiryAlerts: true,
      })

      const bookingPayloads: Record<string, any> = {
        types: toPayloadMap(rowsForSite(allRowsForGeneric.bookingTypes)),
        bookingTypes: toPayloadMap(rowsForSite(allRowsForGeneric.bookingTypes)),
        tags: toPayloadMap(rowsForSite(allRowsForGeneric.bookingTags)),
        bookingTags: toPayloadMap(rowsForSite(allRowsForGeneric.bookingTags)),
        preorderProfiles: toPayloadMap(rowsForSite(allRowsForGeneric.preorderProfiles)),
      }
      Object.entries(bookingPayloads).forEach(([section, payload]) => {
        setPayloadAliases(bookingRoots.map((root) => (root ? `${root}/${section}` : null)), payload)
      })
    }

    // Company-level booking stores. When no site is selected the bookings basePath is
    // `companies/<id>/data/bookings`, which is NOT covered by the per-site aliases above.
    // Booking types/tags/preorders live in the generic KV store (unlike bookings, which have a
    // dedicated company-scoped route), so seed an aggregated, de-duplicated set here to avoid an
    // empty Booking Types page at company scope.
    const dedupeByName = (rows: any[]): any[] => {
      const seen = new Set<string>()
      const out: any[] = []
      for (const row of rows || []) {
        const name = String(row?.name || row?.label || row?.id || "").trim().toLowerCase()
        if (!name || seen.has(name)) continue
        seen.add(name)
        out.push(row)
      }
      return out
    }
    const companyBookingRoots = [
      `companies/${ADMIN_DEMO_COMPANY_ID}/data/bookings`,
      `companies/${ADMIN_DEMO_COMPANY_ID}/bookings`,
    ]
    const companyBookingPayloads: Record<string, any> = {
      types: toPayloadMap(dedupeByName(allRowsForGeneric.bookingTypes)),
      bookingTypes: toPayloadMap(dedupeByName(allRowsForGeneric.bookingTypes)),
      tags: toPayloadMap(dedupeByName(allRowsForGeneric.bookingTags)),
      bookingTags: toPayloadMap(dedupeByName(allRowsForGeneric.bookingTags)),
      preorderProfiles: toPayloadMap(dedupeByName(allRowsForGeneric.preorderProfiles)),
    }
    Object.entries(companyBookingPayloads).forEach(([section, payload]) => {
      setPayloadAliases(companyBookingRoots.map((root) => `${root}/${section}`), payload)
    })

    // Finance module uses a generic KV store for some collections (e.g. expenses, dailyForecasts).
    // Seed company-wide aggregated lists so finance dashboards have realistic data
    // sourced from every venue, not just one.
    const financeBasePath = `companies/${ADMIN_DEMO_COMPANY_ID}/data/finance`
    const allExpenses: any[] = []
    const allForecasts: any[] = []
    venueHRProfiles.forEach((profile, vIdx) => {
      const expensesForVenue = Array.from({ length: 6 }).map((_, index) => {
        const created = atTime(-Math.max(1, index + vIdx * 2), 10 + (index % 7))
        const category = profile.expenseCategories[index % profile.expenseCategories.length]
        const supplier = profile.expenseSuppliers[index % profile.expenseSuppliers.length]
        const amount = Math.round((profile.baselineDailyRevenue / 18 + (index % 5) * 24 + vIdx * 12) * 100) / 100
        return {
          id: `${profile.siteId}-expense-${index + 1}`,
          base_path: financeBasePath,
          company_id: ADMIN_DEMO_COMPANY_ID,
          site_id: profile.siteId,
          date: iso(created),
          createdAt: iso(created),
          updatedAt: iso(created),
          created_at: created,
          updated_at: created,
          category,
          supplier,
          description: `${category} - ${supplier}`,
          amount,
          status: index < 1 ? "pending" : "posted",
        }
      })
      const forecastsForVenue = Array.from({ length: 21 }).map((_, index) => {
        const d = atTime(-(20 - index), 0)
        const wave = 0.9 + 0.15 * Math.sin(((index + vIdx * 3) / 20) * Math.PI * 2)
        const amount = Math.round(profile.baselineDailyRevenue * wave + (index % 4) * profile.forecastJitter)
        return {
          id: `${profile.siteId}-forecast-${index + 1}`,
          base_path: financeBasePath,
          company_id: ADMIN_DEMO_COMPANY_ID,
          site_id: profile.siteId,
          date: iso(d).slice(0, 10),
          amount,
          createdAt: iso(d),
          updatedAt: iso(d),
        }
      })
      allExpenses.push(...expensesForVenue)
      allForecasts.push(...forecastsForVenue)
    })

    payloadByKey[`${financeBasePath}/expenses`] = allExpenses
    payloadByKey[`${financeBasePath}/dailyForecasts`] = allForecasts
    payloadByKey[`${financeBasePath}/daily_forecasts`] = allForecasts

    const seededPayload = key in payloadByKey ? payloadByKey[key] : null
    const override = getDemoGenericKvOverride(key)
    const payload = override !== undefined ? override : seededPayload
    if (request.method === "GET") {
      return { row: { key, payload, createdAt: nowStamp, updatedAt: nowStamp }, success: true }
    }
    // Persist KV writes to the editable demo overlay so HR recruitment/training/
    // warnings/announcements/benefits and module settings survive reloads (until
    // the daily / manual reset). The write fully replaces the payload for the key,
    // matching how the providers read-modify-write the whole map.
    const nextPayload = request.body?.data ?? payload ?? null
    setDemoGenericKvOverride(key, nextPayload)
    return { success: true, row: { key, payload: nextPayload, updatedAt: nowStamp } }
  }

  if (request.moduleName === "company" && request.resource === "companies") {
    if (request.extraSegments[0] === "sites") {
      if (request.extraSegments[1]) {
        const site = buildSites().find((entry) => entry.siteID === request.extraSegments[1])
        if (request.extraSegments[2] === "subsites" && request.extraSegments[3]) {
          const subsite = site?.subsites?.[request.extraSegments[3]]
          return { subsite: subsite || null, row: subsite || null }
        }
        return { site: site || null, row: site || null }
      }
      return { rows: buildSites() }
    }

    if (request.extraSegments[0] === "permissions") {
      return { permissions: getAdminDemoPermissions(), row: getAdminDemoPermissions() }
    }

    if (request.extraSegments[0] === "config") {
      return { config: ["dashboard", "company", "bookings", "hr", "stock", "finance", "pos", "messenger", "supply"], row: { config: ["dashboard", "company", "bookings", "hr", "stock", "finance", "pos", "messenger", "supply"] } }
    }

    if (request.extraSegments[0] === "setup") {
      return { setup: getAdminDemoSetup(), row: getAdminDemoSetup() }
    }

    return { company: getAdminDemoCompanyRecord(), row: getAdminDemoCompanyRecord() }
  }

  if (request.moduleName === "bookings" && request.resource === "settings") {
    const seed = firstRow("bookings", "settings", scope)
    const row = readDemoSettings("bookings", scope, seed)
    if (request.method === "GET") return { row, settings: row }
    const merged = writeDemoSettings("bookings", scope, seed, request.body || {})
    return { row: merged, settings: merged, success: true }
  }

  if (request.moduleName === "bookings" && request.resource === "stats") {
    const row = firstRow("bookings", "stats", scope)
    return { row, stats: row }
  }

  if (request.moduleName === "bookings" && request.resource === "floorPlans" && request.id && request.extraSegments[0] === "tables") {
    const rows = filterRowsByScope(getAllRows().floorPlanTables, scope).filter((row) => String(row.floor_plan_id) === String(request.id))
    if (request.method === "GET") {
      if (request.extraSegments[1]) return { row: findById(rows, request.extraSegments[1]) || null }
      return { rows }
    }
    const tableId = String(
      request.extraSegments[1] || request.body?.id || `demo-floor-table-${Math.random().toString(36).slice(2, 8)}`,
    )
    if (request.method === "DELETE") {
      recordDemoMutation("floorPlanTables", "delete", tableId)
      return { success: true }
    }
    const tableRow = {
      ...(request.body || {}),
      id: tableId,
      floor_plan_id: request.id,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: scope.siteId || undefined,
      subsite_id: scope.subsiteId || undefined,
    }
    recordDemoMutation("floorPlanTables", "upsert", tableId, tableRow)
    return { row: tableRow, success: true }
  }

  if (request.moduleName === "pos" && request.resource === "entities" && request.id) {
    const entity = request.id
    const entityId = request.extraSegments[0]
    const rows = getRowsForResource("pos", entity, scope)
    return entityId ? { row: findById(rows, entityId) || null } : { rows }
  }

  if (request.moduleName === "bookings" && request.resource === "bookings" && request.id === "byDate") {
    const date = request.params.get("date")
    const rows = getRowsForResource("bookings", "bookings", scope).filter((row) =>
      date ? String(row?.bookingDate || row?.date || "").slice(0, 10) === String(date).slice(0, 10) : true,
    )
    return { rows }
  }

  if (request.moduleName === "bookings" && request.resource === "bookings" && request.id && request.extraSegments[0] === "messages") {
    const rows = getRowsForResource("bookings", "messages", scope).filter((row) => String(row.booking_id) === String(request.id))
    if (request.method === "GET") return { rows }
    const messageId = String(request.body?.id || `demo-booking-message-${Math.random().toString(36).slice(2, 8)}`)
    const messageRow = {
      ...(request.body || {}),
      booking_id: request.id,
      id: messageId,
      company_id: ADMIN_DEMO_COMPANY_ID,
      site_id: scope.siteId || undefined,
      subsite_id: scope.subsiteId || undefined,
    }
    recordDemoMutation("bookingMessages", "upsert", messageId, messageRow)
    return { row: messageRow, success: true }
  }

  if (request.moduleName === "stock" && request.resource === "settings") {
    const seed = firstRow("stock", "settings", scope)
    const row = readDemoSettings("stock", scope, seed)
    if (request.method === "GET") return { ...row }
    const merged = writeDemoSettings("stock", scope, seed, request.body?.settings || request.body || {})
    return { row: merged, success: true }
  }

  if (request.moduleName === "stock" && request.resource === "targets") {
    const rows = getRowsForResource("stock", "targets", scope)
    if (request.method === "GET" && !request.id) return { targets: rows }
  }

  if (request.moduleName === "stock" && request.resource === "integrations") {
    const rows = getRowsForResource("stock", "integrations", scope)
    if (request.method === "GET") return request.id ? { row: findById(rows, request.id) || null } : { integrations: rows }
  }

  if (request.moduleName === "hr" && request.resource === "serviceChargeRules" && request.id === "config") {
    return { row: { enabled: true, allocationMethod: "hours_worked", reviewRequired: true }, success: true }
  }

  if (request.moduleName === "finance" && request.resource === "settings") {
    const seed = firstRow("finance", "settings", scope)
    const row = readDemoSettings("finance", scope, seed)
    if (request.method === "GET") return { ...row }
    const merged = writeDemoSettings("finance", scope, seed, request.body?.settings || request.body || {})
    return { row: merged, success: true }
  }

  if (request.moduleName === "finance" && request.resource === "integrations") {
    const rows = getRowsForResource("finance", "integrations", scope)
    if (request.method === "GET") return request.id ? { row: findById(rows, request.id) || null } : { integrations: rows }
  }

  if (request.moduleName === "finance" && request.resource === "journals" && request.id && request.extraSegments.length > 0) {
    const journal = findById(getRowsForResource("finance", "journals", scope), request.id)
    return { row: { ...journal, status: request.extraSegments[0] === "post" ? "posted" : request.extraSegments[0] === "approve" ? "approved" : "reversed" }, success: true }
  }

  if (request.moduleName === "pos" && request.resource === "settings") {
    const seed = firstRow("pos", "settings", scope)
    const row = readDemoSettings("pos", scope, seed)
    if (request.method === "GET") return { ...row }
    const merged = writeDemoSettings("pos", scope, seed, request.body?.settings || request.body || {})
    return { row: merged, success: true }
  }

  if (request.moduleName === "pos" && request.resource === "integrations") {
    const rows = getRowsForResource("pos", "integrations", scope)
    if (request.method === "GET") return request.id ? { row: findById(rows, request.id) || null } : { integrations: rows }
  }

  if (request.moduleName === "supply" && request.resource === "clientInvites" && request.id) {
    const rows = getRowsForResource("supply", "clientInvites", scope)
    const row = rows.find((entry) => String(entry.code) === String(request.id)) || null
    if (request.method === "GET") return { row }
    return { row: { ...row, ...(request.body?.updates || request.body || {}) }, success: true }
  }

  if (request.moduleName === "supply" && request.resource === "globalInvites" && request.id) {
    const rows = getRowsForResource("supply", "globalInvites", scope)
    const row = rows.find((entry) => String(entry.code) === String(request.id)) || null
    if (request.method === "GET") return { row }
    return { row: { ...row, ...(request.body?.updates || request.body || {}) }, success: true }
  }

  if (request.moduleName === "supply" && request.resource === "supplierConnection") {
    const seed = firstRow("supply", "supplierConnection", scope)
    const row = readDemoSettings("supply", scope, seed, "supplierConnection")
    if (request.method === "GET") return { row }
    const merged = writeDemoSettings("supply", scope, seed, request.body?.params || request.body || {}, "supplierConnection")
    return { row: merged, success: true }
  }

  if (request.moduleName === "supply" && request.resource === "settings") {
    const section = request.params.get("section") || ""
    const seed = firstRow("supply", "settings", scope)
    const row = readDemoSettings("supply", scope, seed, `settings:${section}`)
    if (request.method === "GET") {
      return { value: section ? { ...(row || {}), section } : row }
    }
    const merged = writeDemoSettings("supply", scope, seed, request.body?.data || request.body || {}, `settings:${section}`)
    return { row: merged, success: true }
  }

  if (request.moduleName === "notifications" && request.resource === "notifications" && request.id === "filter") {
    const rows = getRowsForResource("notifications", "notifications", scope).filter((row) => {
      const status = request.body?.status
      const severity = request.body?.severity
      if (status && row.status !== status) return false
      if (severity && row.severity !== severity) return false
      return true
    })
    return { rows }
  }

  if (request.moduleName === "notifications" && request.resource === "notifications" && request.id === "readAll") {
    return { success: true }
  }

  if (request.moduleName === "notifications" && request.resource === "notifications" && request.id && request.extraSegments[0] === "read") {
    const row = findById(getRowsForResource("notifications", "notifications", scope), request.id)
    return { row: row ? { ...row, status: "read" } : null, success: true }
  }

  if (request.moduleName === "notifications" && request.resource === "unreadCount") {
    const count = getRowsForResource("notifications", "notifications", scope).filter((row) => row.status !== "read").length
    return { count, unreadCount: count }
  }

  if (request.moduleName === "notifications" && request.resource === "history") {
    return { rows: getRowsForResource("notifications", "notifications", scope) }
  }

  if (request.moduleName === "notifications" && request.resource === "cleanup") {
    return { success: true, cleaned: 0 }
  }

  if (request.moduleName === "notifications" && request.resource === "settings") {
    const seed = firstRow("notifications", "settings", scope)
    const row = readDemoSettings("notifications", scope, seed)
    if (request.method === "GET") return { row, settings: row }
    const merged = writeDemoSettings("notifications", scope, seed, request.body?.settings || request.body || {})
    return { row: merged, settings: merged, success: true }
  }

  if (request.moduleName === "stock" && request.resource === "purchases" && request.id) {
    const pid = decodeURIComponent(String(request.id))
    if (request.method === "PATCH" || request.method === "PUT") {
      const body = request.body || {}
      const updates = body.updates || body.data || {}
      const inner =
        updates.payload && typeof updates.payload === "object" && !Array.isArray(updates.payload)
          ? updates.payload
          : updates
      const key = demoStockPatchKey(scope, "purchase", pid)
      const baseRows = filterRowsByScope(getAllRows().stockPurchases, scope)
      const seed = findById(baseRows, pid) || { id: pid }
      const prev = demoStockPurchasePatchesByKey.get(key)
      const base = prev ? mergeDemoPurchasePayload(seed, prev) : seed
      const merged = mergeDemoPurchasePayload(base, inner || {})
      demoStockPurchasePatchesByKey.set(key, merged)
      recordDemoMutation("stockPurchases", "upsert", pid, merged)
      return { row: merged, id: pid, success: true }
    }
  }

  if (request.moduleName === "stock" && request.resource === "products" && request.id) {
    const pid = decodeURIComponent(String(request.id))
    if (request.method === "PATCH" || request.method === "PUT") {
      const body = request.body || {}
      const updates = body.updates || body.data || {}
      const inner =
        updates.payload && typeof updates.payload === "object" && !Array.isArray(updates.payload)
          ? updates.payload
          : updates
      const key = demoStockPatchKey(scope, "product", pid)
      const baseRows = filterRowsByScope(getAllRows().stockProducts, scope)
      const seed = findById(baseRows, pid) || { id: pid }
      const prev = demoStockProductPatchesByKey.get(key)
      const base = prev ? mergeDemoProductPayload(seed, prev) : seed
      const merged = mergeDemoProductPayload(base, inner || {})
      demoStockProductPatchesByKey.set(key, merged)
      recordDemoMutation("stockProducts", "upsert", pid, merged)
      return { row: merged, id: pid, success: true }
    }
  }

  const rows = getRowsForResource(request.moduleName, request.resource, scope)
  if (request.method === "GET") {
    if (request.id) return { row: findById(rows, request.id) || null }
    // Messenger messages are returned across all conversations; the front-end
    // calls /messenger/messages?chatId=... when opening a specific chat so we
    // honour that filter (and the optional `limit`) here.
    if (request.moduleName === "messenger" && request.resource === "messages") {
      const chatId = request.params.get("chatId")
      const limitRaw = request.params.get("limit")
      let filtered = rows as any[]
      if (chatId) {
        filtered = filtered.filter(
          (row) => String(row?.conversation_id || row?.chatId || row?.chat_id || "") === String(chatId),
        )
      }
      const limit = limitRaw ? Number(limitRaw) : NaN
      if (Number.isFinite(limit) && limit > 0) {
        filtered = filtered.slice(0, limit)
      }
      return { rows: filtered }
    }
    return { rows }
  }

  const collection = resolveDemoCollection(request.moduleName, request.resource)

  if (request.method === "DELETE") {
    if (collection && request.id) recordDemoMutation(collection, "delete", String(request.id))
    return { success: true }
  }

  const existing = request.id ? findById(rows, String(request.id)) : null
  const payload = {
    ...(existing || {}),
    ...(request.body?.data || request.body?.updates || request.body || {}),
    id: request.id || request.body?.id || `demo-${request.resource}-${Math.random().toString(36).slice(2, 9)}`,
    company_id: ADMIN_DEMO_COMPANY_ID,
    site_id: scope.siteId || (existing as any)?.site_id || (existing as any)?.siteId || undefined,
    subsite_id: scope.subsiteId || (existing as any)?.subsite_id || (existing as any)?.subsiteId || undefined,
    updated_at: now(),
    created_at: (existing as any)?.created_at || request.body?.created_at || now(),
  }

  if (collection) recordDemoMutation(collection, "upsert", String(payload.id), payload)
  return { row: payload, id: payload.id, success: true }
}

// -----------------------------------------------------------------------------
// AI rota generator (demo short-circuit)
// -----------------------------------------------------------------------------
// The production rota solver lives in Supabase Edge `rota-generate` and reads
// employees/schedules straight from Postgres. The admin demo dataset lives in
// memory in this file, so the Edge Function sees zero employees and warns
// "0/1 Front of House available". For demo mode we synthesize a plausible
// response from the in-memory demo data instead of hitting the Edge Function.

type AdminDemoRotaInput = {
  basePath: string
  startDate: string
  numDays: number
  periodBudget?: number
}

type AdminDemoRotaShift = {
  id: string
  employeeId: string
  employeeName: string
  date: string
  startTime: string
  endTime: string
  department: string
  role: string
  notes: string
  status: "draft"
  shiftType: "regular"
  payType: "hourly"
  payRate: number
  breakDuration: number
  aiConfidence: number
  dayPart: "lunch" | "dinner"
  roleKey: "front_of_house" | "back_of_house" | "manager"
  covers: number
  demandKey: string
  penalty: number
}

const DEMO_DAYPARTS: Array<{
  key: "lunch" | "dinner"
  startTime: string
  endTime: string
  durationHours: number
}> = [
  { key: "lunch", startTime: "10:30", endTime: "16:00", durationHours: 5.5 },
  { key: "dinner", startTime: "16:30", endTime: "23:00", durationHours: 6.5 },
]

const DEMO_ROLE_LABELS: Record<"front_of_house" | "back_of_house" | "manager", string> = {
  front_of_house: "Front of House",
  back_of_house: "Back of House",
  manager: "Manager",
}

const normalizeDemoRoleKey = (
  value: string,
): "front_of_house" | "back_of_house" | "manager" => {
  const v = String(value || "").toLowerCase()
  if (v.includes("chef") || v.includes("kitchen") || v.includes("cook") || v.includes("back"))
    return "back_of_house"
  if (v.includes("manager") || v.includes("supervisor") || v.includes("lead"))
    return "manager"
  return "front_of_house"
}

const addDemoDays = (date: string, offset: number): string => {
  const d = new Date(`${date}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}

const isDemoWeekend = (date: string): boolean => {
  const day = new Date(`${date}T00:00:00.000Z`).getUTCDay()
  return day === 0 || day === 6
}

// Hard constraints the demo rota must respect — match the spirit of the
// Edge solver so the in-memory demo behaves the same way a real venue would.
const DEMO_MIN_REST_HOURS = 8 // user requirement: never schedule shifts closer than 8h apart
const DEMO_MAX_CONSECUTIVE_DAYS = 6 // user requirement: never schedule a 7th consecutive day

const dayPartMinutes = (time: string): number => {
  const [hh = "0", mm = "0"] = String(time || "0:0").split(":")
  return Math.max(0, Number(hh) * 60 + Number(mm))
}

const dayPartStartTimestamp = (date: string, time: string): number => {
  const minutes = dayPartMinutes(time)
  const t = Date.parse(`${date}T00:00:00.000Z`)
  return Number.isFinite(t) ? t + minutes * 60 * 1000 : 0
}

const dayPartEndTimestamp = (date: string, time: string, durationHours: number): number => {
  return dayPartStartTimestamp(date, time) + durationHours * 60 * 60 * 1000
}

// ISO week key (yyyy-Www) so per-week hour caps roll over correctly even when
// the suggestion window spans a Monday boundary.
const isoWeekKey = (date: string): string => {
  const d = new Date(`${date}T00:00:00.000Z`)
  const day = (d.getUTCDay() + 6) % 7 // 0=Mon..6=Sun
  d.setUTCDate(d.getUTCDate() - day + 3)
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4))
  const week = 1 + Math.round(((d.getTime() - firstThursday.getTime()) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7)
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`
}

type EmployeeShiftInterval = { startAt: number; endAt: number }

type EmployeeState = {
  /** Hours per ISO week from BOTH existing data and new suggestions. Kept
   * mainly for diagnostics / rationale. */
  weeklyHours: Map<string, number>
  /** Hours per ISO week assigned DURING THIS RUN only. The weekly hour cap is
   * checked against this — the demo seeds 16 consecutive days × 8h per
   * employee, which is enough to blow past the 40h cap before the rota
   * generator even starts; counting only new hours preserves the
   * spirit of the cap ("don't schedule more than 40h NEW work in a week")
   * without making the demo unusable. */
  runWeeklyHours: Map<string, number>
  /** Every date the employee has any shift on (existing demo data + new
   * suggestions). Used to prevent same-day double-booking. */
  workedDates: Set<string>
  /** Dates the employee has been assigned WITHIN THIS RUN only. Used for the
   * 6-consecutive-days check so the rule applies to NEW scheduling decisions
   * and isn't tripped by the demo's pre-seeded 16-day historical streaks. */
  runAssignedDates: Set<string>
  /** All known shift intervals for this employee (existing demo data + any
   * suggestion made earlier in this run), kept sorted by `startAt`. The 8h
   * rest check compares the candidate slot against the closest interval on
   * each side, not against an aggregate min/max — that earlier bug made every
   * future slot fail when the employee had any past shift on record. */
  intervals: EmployeeShiftInterval[]
  /** Number of shifts assigned in this suggestion run so far — used for
   * least-loaded scoring to spread work fairly. */
  assignedCount: number
  /** Soft preference inferred from existing shifts: which daypart this person
   * usually works. Either "lunch" if their typical start time is before 14:00,
   * "dinner" otherwise, or "any" if no history. */
  preferredDayPart: "lunch" | "dinner" | "any"
}

const blankEmployeeState = (): EmployeeState => ({
  weeklyHours: new Map(),
  runWeeklyHours: new Map(),
  workedDates: new Set(),
  runAssignedDates: new Set(),
  intervals: [],
  assignedCount: 0,
  preferredDayPart: "any",
})

const insertInterval = (intervals: EmployeeShiftInterval[], interval: EmployeeShiftInterval) => {
  // Maintain sorted order by start time so the neighbour lookup in the
  // eligibility check stays O(n) and predictable.
  let i = intervals.length
  while (i > 0 && intervals[i - 1].startAt > interval.startAt) i -= 1
  intervals.splice(i, 0, interval)
}

export const getAdminDemoRotaResponse = (input: AdminDemoRotaInput) => {
  const scope = parseScopePath(input.basePath)
  const allRows = getAllRows()

  // Filter demo employees down to the requested site/subsite scope. If the
  // caller is at company scope we still synthesize across every site so the
  // demo "all venues" view returns something meaningful instead of empty.
  const allEmployees = (allRows.employees || []) as any[]
  const employees = allEmployees
    .filter((emp) => {
      if (!emp) return false
      if (scope.siteId && String(emp.site_id || emp.siteId || "") !== String(scope.siteId)) return false
      if (scope.subsiteId && String(emp.subsite_id || emp.subsiteId || "") !== String(scope.subsiteId)) return false
      const status = String(emp.status || emp.employmentStatus || "active").toLowerCase()
      if (status === "inactive" || status === "terminated" || status === "left" || status === "archived")
        return false
      if (emp.isActive === false || emp.active === false) return false
      return true
    })
    .map((emp) => ({
      id: String(emp.id || emp.employeeId || ""),
      name: String(emp.name || `${emp.firstName || ""} ${emp.lastName || ""}`.trim() || "Team Member"),
      role: String(emp.role || ""),
      roleKey: normalizeDemoRoleKey(String(emp.role || "")),
      department: String(emp.department || "Operations"),
      hourlyRate: typeof emp.hourlyRate === "number" ? emp.hourlyRate : 12.5,
      maxHoursPerWeek: typeof emp.maxHoursPerWeek === "number" ? emp.maxHoursPerWeek : 40,
      siteId: String(emp.site_id || emp.siteId || ""),
    }))

  // Pre-compute per-employee state from existing schedules so the AI
  // suggestions respect what's already been planned: hours already used in
  // the relevant week, last shift end time (for the 8h rest rule),
  // consecutive working days, and preferred daypart pattern. This is the
  // "based on previous shifts" requirement.
  const stateById = new Map<string, EmployeeState>()
  const ensureState = (id: string) => {
    let st = stateById.get(id)
    if (!st) {
      st = blankEmployeeState()
      stateById.set(id, st)
    }
    return st
  }

  const dayPartHoursFor = (start: string, end: string): number => {
    const startMin = dayPartMinutes(start)
    const endMinRaw = dayPartMinutes(end)
    const endMin = endMinRaw <= startMin ? endMinRaw + 24 * 60 : endMinRaw
    return Math.max(0, (endMin - startMin) / 60)
  }

  const allSchedules = (allRows.schedules || []) as any[]
  // Cache the existing (employee, date) combos so we don't double-book onto a
  // shift the venue already has scheduled — same rule as the Edge solver.
  const scheduleBlock = new Set<string>()
  // Used for inferring `preferredDayPart`: count how often each employee
  // historically worked lunch vs dinner.
  const dayPartHistogram = new Map<string, { lunch: number; dinner: number }>()
  for (const sched of allSchedules) {
    if (!sched) continue
    if (scope.siteId && String(sched.site_id || sched.siteId || "") !== String(scope.siteId)) continue
    const empId = String(sched.employee_id || sched.employeeId || "")
    const date = String(sched.date || sched.shift_date || "").slice(0, 10)
    if (!empId || !date) continue
    scheduleBlock.add(`${empId}|${date}`)

    const startTime = String(sched.start_time || sched.startTime || "09:00")
    const endTime = String(sched.end_time || sched.endTime || "17:00")
    const hours = dayPartHoursFor(startTime, endTime)
    if (hours <= 0) continue
    const startAt = dayPartStartTimestamp(date, startTime)
    const endAt = startAt + hours * 60 * 60 * 1000

    const st = ensureState(empId)
    const weekKey = isoWeekKey(date)
    st.weeklyHours.set(weekKey, (st.weeklyHours.get(weekKey) || 0) + hours)
    st.workedDates.add(date)
    insertInterval(st.intervals, { startAt, endAt })

    const startMin = dayPartMinutes(startTime)
    const hist = dayPartHistogram.get(empId) || { lunch: 0, dinner: 0 }
    if (startMin < 14 * 60) hist.lunch += 1
    else hist.dinner += 1
    dayPartHistogram.set(empId, hist)
  }
  for (const [empId, hist] of dayPartHistogram.entries()) {
    const st = ensureState(empId)
    st.preferredDayPart = hist.lunch > hist.dinner ? "lunch" : hist.dinner > hist.lunch ? "dinner" : "any"
  }

  // Bucket employees by role. The pool selector below scores all candidates
  // (no round-robin cursor) so the demo always finds a viable assignee when
  // one exists, instead of bailing out after a few cursor misses.
  const byRole: Record<"front_of_house" | "back_of_house" | "manager", typeof employees> = {
    front_of_house: employees.filter((e) => e.roleKey === "front_of_house"),
    back_of_house: employees.filter((e) => e.roleKey === "back_of_house"),
    manager: employees.filter((e) => e.roleKey === "manager"),
  }

  const periodBudget =
    typeof input.periodBudget === "number" && Number.isFinite(input.periodBudget) && input.periodBudget > 0
      ? input.periodBudget
      : 5000

  const suggestions: AdminDemoRotaShift[] = []
  const warnings: string[] = []
  const structuredWarnings: Array<{ type: "understaff" | "budget" | "soft" | "other"; message: string; detail?: string }> = []
  const rationale: Array<{ topic: string; detail: string }> = []
  let estimatedCost = 0
  let totalIdealStaff = 0
  let totalAssignedStaff = 0

  // Hard-constraint check: returns null if the candidate is eligible for this
  // (date, daypart) slot, otherwise returns the reason it was filtered out.
  // Reasons are surfaced into warnings so the user understands WHY a slot
  // ended up understaffed (rather than the cryptic "0/1 available").
  const eligibilityFailure = (
    candidate: (typeof employees)[number],
    date: string,
    dayPart: (typeof DEMO_DAYPARTS)[number],
  ): string | null => {
    if (scheduleBlock.has(`${candidate.id}|${date}`)) return "already scheduled this day"
    const state = stateById.get(candidate.id) || blankEmployeeState()
    if (state.workedDates.has(date)) return "already assigned earlier in this run"

    const weekKey = isoWeekKey(date)
    const projectedWeek = (state.runWeeklyHours.get(weekKey) || 0) + dayPart.durationHours
    if (projectedWeek > candidate.maxHoursPerWeek) return "weekly hour cap"

    // 6 consecutive days rule: only counts shifts assigned WITHIN THIS RUN.
    // The demo seeds 16 consecutive days of historical shifts for every
    // employee; applying the rule against that history would block every
    // forward suggestion. The user-facing intent is "don't schedule someone
    // for a 7th day IN A ROW WITHIN THIS PLAN", so we measure streaks only
    // against what the rota generator itself is proposing.
    let streak = 0
    for (let back = 1; back <= DEMO_MAX_CONSECUTIVE_DAYS; back += 1) {
      const lookback = addDemoDays(date, -back)
      if (lookback < input.startDate) break
      if (state.runAssignedDates.has(lookback)) streak += 1
      else break
    }
    if (streak >= DEMO_MAX_CONSECUTIVE_DAYS) return `would be ${streak + 1}th consecutive day this plan`

    // 8h rest between shifts rule: applies in BOTH directions, but only
    // against the NEIGHBOURING intervals (the latest one that ends before
    // this slot starts, and the earliest one that starts after this slot
    // ends). Comparing to aggregate min/max would incorrectly block any
    // future slot whenever the employee has ANY past shift on record.
    const slotStartAt = dayPartStartTimestamp(date, dayPart.startTime)
    const slotEndAt = dayPartEndTimestamp(date, dayPart.startTime, dayPart.durationHours)
    const minGapMs = DEMO_MIN_REST_HOURS * 60 * 60 * 1000
    let prevEndAt = -Infinity
    let nextStartAt = Infinity
    for (const interval of state.intervals) {
      if (interval.endAt <= slotStartAt && interval.endAt > prevEndAt) prevEndAt = interval.endAt
      if (interval.startAt >= slotEndAt && interval.startAt < nextStartAt) nextStartAt = interval.startAt
      // Overlapping interval = same-day conflict, also disallowed.
      if (interval.startAt < slotEndAt && interval.endAt > slotStartAt) return "overlaps an existing shift"
    }
    if (Number.isFinite(prevEndAt) && slotStartAt - prevEndAt < minGapMs) return "needs 8h rest from last shift"
    if (Number.isFinite(nextStartAt) && nextStartAt - slotEndAt < minGapMs) return "needs 8h rest before next shift"

    return null
  }

  const numDays = Math.max(1, Math.min(31, Number(input.numDays) || 7))
  for (let d = 0; d < numDays; d += 1) {
    const date = addDemoDays(input.startDate, d)
    const weekend = isDemoWeekend(date)

    for (const dayPart of DEMO_DAYPARTS) {
      // Realistic-looking demand: heavier on weekends and at dinner.
      const baseCovers = weekend ? 95 : 70
      const covers = Math.round(
        baseCovers * (dayPart.key === "dinner" ? 1.2 : 0.85),
      )

      const roleDemand: Array<{
        roleKey: "front_of_house" | "back_of_house" | "manager"
        minStaff: number
        idealStaff: number
      }> = [
        {
          roleKey: "manager",
          minStaff: 1,
          idealStaff: 1,
        },
        {
          roleKey: "front_of_house",
          minStaff: 1,
          idealStaff: Math.max(1, Math.ceil(covers / 30)),
        },
        {
          roleKey: "back_of_house",
          minStaff: 1,
          idealStaff: Math.max(1, Math.ceil(covers / 35)),
        },
      ]

      for (const demand of roleDemand) {
        totalIdealStaff += demand.idealStaff
        const pool = byRole[demand.roleKey]
        if (pool.length === 0) {
          warnings.push(
            `${date} ${dayPart.key}: no ${DEMO_ROLE_LABELS[demand.roleKey]} on file for this site`,
          )
          structuredWarnings.push({
            type: "understaff",
            message: `${date} ${dayPart.key}: missing ${DEMO_ROLE_LABELS[demand.roleKey]}`,
          })
          continue
        }

        // Sort the pool so we always look at the most preferred + least loaded
        // candidate first. The "preferred daypart" tilt makes the suggestions
        // feel like they were learned from each person's existing pattern.
        const ranked = pool
          .map((candidate) => {
            const st = stateById.get(candidate.id) || blankEmployeeState()
            const preferenceBonus =
              st.preferredDayPart === dayPart.key ? -0.5 : st.preferredDayPart === "any" ? 0 : 0.4
            // Lower score = picked first. We prefer least-loaded employees so
            // hours spread evenly across the team instead of stacking on the
            // first few names in the pool.
            const score = st.assignedCount + preferenceBonus
            return { candidate, score }
          })
          .sort((a, b) => a.score - b.score)

        let assigned = 0
        const filterReasons = new Map<string, number>()
        for (const { candidate } of ranked) {
          if (assigned >= demand.idealStaff) break
          const failure = eligibilityFailure(candidate, date, dayPart)
          if (failure) {
            filterReasons.set(failure, (filterReasons.get(failure) || 0) + 1)
            continue
          }

          const breakDuration = dayPart.durationHours >= 6 ? 30 : 0
          const billableHours = dayPart.durationHours - breakDuration / 60
          const cost = billableHours * candidate.hourlyRate
          estimatedCost += cost

          const st = ensureState(candidate.id)
          const weekKey = isoWeekKey(date)
          st.weeklyHours.set(weekKey, (st.weeklyHours.get(weekKey) || 0) + dayPart.durationHours)
          st.runWeeklyHours.set(weekKey, (st.runWeeklyHours.get(weekKey) || 0) + dayPart.durationHours)
          st.workedDates.add(date)
          st.runAssignedDates.add(date)
          const slotStartAt = dayPartStartTimestamp(date, dayPart.startTime)
          const slotEndAt = dayPartEndTimestamp(date, dayPart.startTime, dayPart.durationHours)
          insertInterval(st.intervals, { startAt: slotStartAt, endAt: slotEndAt })
          st.assignedCount += 1

          suggestions.push({
            id: `demo-rota-${candidate.id}-${date}-${dayPart.key}`,
            employeeId: candidate.id,
            employeeName: candidate.name,
            date,
            startTime: dayPart.startTime,
            endTime: dayPart.endTime,
            department: candidate.department || DEMO_ROLE_LABELS[demand.roleKey],
            role: candidate.role || DEMO_ROLE_LABELS[demand.roleKey],
            notes: `AI demo suggestion · ${dayPart.key} · forecast ${covers} covers`,
            status: "draft",
            shiftType: "regular",
            payType: "hourly",
            payRate: candidate.hourlyRate,
            breakDuration,
            aiConfidence:
              demand.roleKey === "manager" ? 0.92 : demand.roleKey === "back_of_house" ? 0.86 : 0.82,
            dayPart: dayPart.key,
            roleKey: demand.roleKey,
            covers,
            demandKey: `${date}|${dayPart.key}|${demand.roleKey}`,
            penalty: weekend ? 0.6 : 0.2,
          })
          assigned += 1
          totalAssignedStaff += 1
        }

        if (assigned < demand.minStaff) {
          const reasonDetail = filterReasons.size
            ? Array.from(filterReasons.entries())
                .map(([reason, count]) => `${count}× ${reason}`)
                .join(", ")
            : `pool of ${pool.length}`
          warnings.push(
            `${date} ${dayPart.key}: only ${assigned}/${demand.minStaff} ${DEMO_ROLE_LABELS[demand.roleKey]} could be scheduled (${reasonDetail}). Adjust hour caps, existing shifts, or the 8h rest / 6-day rules to free someone up.`,
          )
          structuredWarnings.push({
            type: "understaff",
            message: `${date} ${dayPart.key} ${DEMO_ROLE_LABELS[demand.roleKey]} short`,
            detail: `Assigned ${assigned}, needed at least ${demand.minStaff}. Blocked by: ${reasonDetail}`,
          })
        }

        rationale.push({
          topic: `${date} ${dayPart.key} ${DEMO_ROLE_LABELS[demand.roleKey]}`,
          detail: `Forecast ${covers} covers → ideal ${demand.idealStaff}, assigned ${assigned} from a pool of ${pool.length}. Respected ≥${DEMO_MIN_REST_HOURS}h rest between shifts and ≤${DEMO_MAX_CONSECUTIVE_DAYS} consecutive days.`,
        })
      }
    }
  }

  if (estimatedCost > periodBudget) {
    warnings.push(
      `Estimated wage cost £${estimatedCost.toFixed(2)} exceeds period budget £${periodBudget.toFixed(2)}.`,
    )
    structuredWarnings.push({
      type: "budget",
      message: `Estimated cost over budget by £${(estimatedCost - periodBudget).toFixed(2)}`,
    })
  }

  rationale.push({
    topic: "Budget",
    detail: `Estimated wage cost £${estimatedCost.toFixed(2)} against period budget £${periodBudget.toFixed(2)}.`,
  })
  rationale.push({
    topic: "Constraints applied",
    detail: `Maximum ${DEMO_MAX_CONSECUTIVE_DAYS} consecutive days per employee, minimum ${DEMO_MIN_REST_HOURS}h rest between shifts, weekly hour caps honoured, and preferences inferred from each person's existing shift history.`,
  })

  const coveragePercent =
    totalIdealStaff > 0 ? Math.round((totalAssignedStaff / totalIdealStaff) * 100) : 100
  const qualityScore = Math.max(0, Math.min(100, coveragePercent - structuredWarnings.length * 2))

  return {
    ok: true,
    startDate: input.startDate,
    numDays,
    basePath: input.basePath,
    estimatedCost,
    solverSettings: {
      periodBudget,
      lunchServiceRatio: 0.42,
      dinnerServiceRatio: 0.58,
      minRestHours: DEMO_MIN_REST_HOURS,
      maxConsecutiveDaysDefault: DEMO_MAX_CONSECUTIVE_DAYS,
      weights: {
        preferenceMiss: 8,
        weekendFairness: 4,
        closeFairness: 3,
        overtime: 5,
        hoursCapPressure: 1,
      },
    },
    suggestions,
    rationale,
    warnings,
    structuredWarnings,
    coverageSummary: {
      totalDemandSlots: numDays * DEMO_DAYPARTS.length * 3,
      totalIdealStaff,
      totalAssignedStaff,
      coveragePercent,
      qualityScore,
    },
    dataSummary: {
      employees: employees.length,
      schedules: allSchedules.length,
      timeOffRequests: (allRows.timeOffs || []).length,
      roles: (allRows.roles || []).length,
      bookings: (allRows.bookings || []).length,
      baselines: 0,
      weather: 0,
    },
    forecast: Array.from({ length: numDays }).map((_, dayIndex) => {
      const date = addDemoDays(input.startDate, dayIndex)
      const weekend = isDemoWeekend(date)
      const baseCovers = weekend ? 95 : 70
      return {
        date,
        totalForecastCovers: Math.round(baseCovers * 2.05),
        baselineCovers: baseCovers,
        bookingsCovers: Math.round(baseCovers * 0.4),
        weatherMultiplier: weekend ? 1.05 : 1,
        bankHoliday: false,
        schoolHoliday: false,
        factors: weekend ? ["weekend uplift", "demo baseline"] : ["demo baseline"],
      }
    }),
    scoreBreakdown: {
      softScore: Math.round(coveragePercent / 2),
      understaffPenalty: structuredWarnings.filter((w) => w.type === "understaff").length * 5,
      budgetPressure: Math.max(0, estimatedCost - periodBudget) / Math.max(1, periodBudget),
      swapCount: 0,
      coveragePercent,
      qualityScore,
    },
  }
}

