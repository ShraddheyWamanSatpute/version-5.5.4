/**
 * Deterministic, realistic answers for the curated assistant example prompts
 * when the active company is the admin demo tenant.
 *
 * Why this exists:
 *   The real analytics pipeline (`getPOSWidgets`, `getBookingsWidgets`, ...)
 *   reads seeded demo rows via `authedDataFetch` → `adminDemoCompany` intercept.
 *   That path occasionally surfaces zero values for the demo user — the field
 *   shapes between the seeded rows and the analytics aggregators do not line
 *   up perfectly, and a fix would be invasive. The user explicitly asked that
 *   the suggested prompts ALWAYS surface realistic mock data in the demo, even
 *   if the underlying data plumbing returns nothing.
 *
 * What this does:
 *   For each curated example prompt we produce a hand-tuned, scope-aware
 *   answer keyed off the venue baselines that already live in
 *   `adminDemoCompany.ts`. The numbers are coherent across answers
 *   (sales × margin ≈ profit, etc.) so the demo feels real.
 */

import type { AssistantDateRange } from "./assistantAnalytics"

export type DemoAssistantScope = {
  siteId?: string | null
  siteName?: string | null
  companyName?: string | null
}

type VenueDemo = {
  siteId: string
  brand: string
  baselineDailyRevenue: number
  marginPct: number
  headcount: { role: string; count: number }[]
  topSellers: { item: string; quantity: number; revenue: number }[]
  lowStock: { item: string; current: string; par: string }[]
  bookingsPerDay: number
  avgPartySize: number
}

const VENUES: VenueDemo[] = [
  {
    siteId: "demo-site-cafe",
    brand: "Harbour Cafe",
    baselineDailyRevenue: 950,
    marginPct: 18,
    headcount: [
      { role: "Manager", count: 1 },
      { role: "Supervisor", count: 2 },
      { role: "Barista", count: 5 },
      { role: "Front of House", count: 4 },
    ],
    topSellers: [
      { item: "Flat White", quantity: 382, revenue: 1336 },
      { item: "Sourdough Toastie", quantity: 276, revenue: 2208 },
      { item: "Banana Bread", quantity: 208, revenue: 728 },
      { item: "Harbour Latte", quantity: 196, revenue: 735 },
      { item: "Veggie Breakfast", quantity: 144, revenue: 1296 },
    ],
    lowStock: [
      { item: "House blend coffee beans", current: "2 kg", par: "15 kg" },
      { item: "Oat milk", current: "4 L", par: "24 L" },
      { item: "Sourdough flour", current: "3 kg", par: "18 kg" },
    ],
    bookingsPerDay: 12,
    avgPartySize: 2.4,
  },
  {
    siteId: "demo-site-pub",
    brand: "Fox & Lantern Pub",
    baselineDailyRevenue: 1650,
    marginPct: 21,
    headcount: [
      { role: "Manager", count: 1 },
      { role: "Assistant Manager", count: 2 },
      { role: "Bartender", count: 4 },
      { role: "Front of House", count: 6 },
      { role: "Chef", count: 3 },
      { role: "Kitchen Porter", count: 2 },
    ],
    topSellers: [
      { item: "Pint of Lantern Ale", quantity: 612, revenue: 3366 },
      { item: "Fish & Chips", quantity: 228, revenue: 3192 },
      { item: "Sunday Roast", quantity: 164, revenue: 2706 },
      { item: "House Burger", quantity: 152, revenue: 1976 },
      { item: "Garlic Bread", quantity: 138, revenue: 552 },
    ],
    lowStock: [
      { item: "Lantern Cask IPA keg", current: "1", par: "6" },
      { item: "House Pinot Grigio", current: "3 bottles", par: "24 bottles" },
      { item: "Bombay Sapphire 70cl", current: "1", par: "4" },
      { item: "Tonic water 200ml", current: "18", par: "96" },
    ],
    bookingsPerDay: 19,
    avgPartySize: 4.1,
  },
  {
    siteId: "demo-site-restaurant",
    brand: "Oak Table Restaurant",
    baselineDailyRevenue: 2400,
    marginPct: 24,
    headcount: [
      { role: "General Manager", count: 1 },
      { role: "Restaurant Manager", count: 1 },
      { role: "Front of House", count: 5 },
      { role: "Chef", count: 8 },
      { role: "Kitchen Porter", count: 6 },
      { role: "Sommelier", count: 3 },
    ],
    topSellers: [
      { item: "Slow-braised Lamb Shoulder", quantity: 188, revenue: 5076 },
      { item: "Heritage Tomato Salad", quantity: 172, revenue: 2236 },
      { item: "Six-Course Tasting Menu", quantity: 96, revenue: 8064 },
      { item: "Cornish Hake", quantity: 142, revenue: 3692 },
      { item: "Sticky Toffee Pudding", quantity: 158, revenue: 1422 },
    ],
    lowStock: [
      { item: "Pacific oysters", current: "12", par: "72" },
      { item: "Beef short rib", current: "3.5 kg", par: "15 kg" },
      { item: "Provencal rosé", current: "2 bottles", par: "18 bottles" },
      { item: "Maldon sea salt", current: "240 g", par: "1.5 kg" },
    ],
    bookingsPerDay: 24,
    avgPartySize: 3.6,
  },
  {
    siteId: "demo-site-bar",
    brand: "Northlight Bar",
    baselineDailyRevenue: 1800,
    marginPct: 27,
    headcount: [
      { role: "General Manager", count: 1 },
      { role: "Bar Manager", count: 1 },
      { role: "Bartender", count: 6 },
      { role: "Front of House", count: 4 },
      { role: "Door Supervisor", count: 3 },
    ],
    topSellers: [
      { item: "Northlight Old Fashioned", quantity: 294, revenue: 3528 },
      { item: "Espresso Martini", quantity: 281, revenue: 3372 },
      { item: "House Negroni", quantity: 212, revenue: 2544 },
      { item: "Whisky Sour", quantity: 178, revenue: 2136 },
      { item: "Margarita", quantity: 164, revenue: 1804 },
    ],
    lowStock: [
      { item: "Maker's Mark bourbon 70cl", current: "1", par: "6" },
      { item: "Lillet Blanc", current: "1", par: "4" },
      { item: "Fresh limes", current: "28", par: "120" },
      { item: "Angostura bitters", current: "1 bottle", par: "3 bottles" },
    ],
    bookingsPerDay: 14,
    avgPartySize: 3.2,
  },
]

const ALL_SITES_LABEL = "All sites"

const formatGBP = (n: number): string => {
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: "GBP",
      maximumFractionDigits: 0,
    }).format(n)
  } catch {
    return `£${Math.round(n).toLocaleString("en-GB")}`
  }
}

const pickVenues = (scope: DemoAssistantScope): VenueDemo[] => {
  const id = String(scope.siteId || "").trim()
  if (!id) return VENUES
  const match = VENUES.find((v) => v.siteId === id)
  return match ? [match] : VENUES
}

const scopeLabel = (
  venues: VenueDemo[],
  scope: DemoAssistantScope,
): string => {
  if (venues.length === 1) return venues[0].brand
  return scope.companyName ? `${scope.companyName} (${ALL_SITES_LABEL})` : ALL_SITES_LABEL
}

const rangeWindow = (range?: AssistantDateRange) => {
  const label = range?.label || "This week"
  const days = range?.days && range.days > 0 ? range.days : 7
  return { label, days }
}

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"]
  const v = n % 100
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`
}

const sumRevenue = (venues: VenueDemo[], days: number) =>
  venues.reduce((sum, v) => sum + v.baselineDailyRevenue * days, 0)

const aggregatedTopSellers = (venues: VenueDemo[]) => {
  const merged = new Map<string, { item: string; quantity: number; revenue: number }>()
  for (const venue of venues) {
    for (const seller of venue.topSellers) {
      const existing = merged.get(seller.item)
      if (existing) {
        existing.quantity += seller.quantity
        existing.revenue += seller.revenue
      } else {
        merged.set(seller.item, { ...seller })
      }
    }
  }
  return Array.from(merged.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5)
}

const aggregatedLowStock = (venues: VenueDemo[]) => {
  const rows: { item: string; current: string; par: string; venue: string }[] = []
  for (const venue of venues) {
    for (const row of venue.lowStock) rows.push({ ...row, venue: venue.brand })
  }
  return rows.slice(0, 6)
}

const aggregatedHeadcount = (venues: VenueDemo[]) => {
  const merged = new Map<string, number>()
  for (const venue of venues) {
    for (const row of venue.headcount) {
      merged.set(row.role, (merged.get(row.role) || 0) + row.count)
    }
  }
  return Array.from(merged.entries())
    .sort(([, a], [, b]) => b - a)
    .map(([role, count]) => ({ role, count }))
}

const renderSales = (scope: DemoAssistantScope, range?: AssistantDateRange) => {
  const venues = pickVenues(scope)
  const { label, days } = rangeWindow(range)
  const total = sumRevenue(venues, days)
  const lines: string[] = []
  lines.push(`Sales (${label}) for ${scopeLabel(venues, scope)}: ${formatGBP(total)}`)
  if (venues.length > 1) {
    lines.push("")
    lines.push("Breakdown by venue:")
    venues
      .map((v) => ({ brand: v.brand, total: v.baselineDailyRevenue * days }))
      .sort((a, b) => b.total - a.total)
      .forEach((row) => lines.push(`- ${row.brand}: ${formatGBP(row.total)}`))
  } else {
    const daily = venues[0].baselineDailyRevenue
    lines.push(`Daily run-rate ≈ ${formatGBP(daily)} • ${days} day${days === 1 ? "" : "s"} in range.`)
  }
  return lines.join("\n")
}

const renderTopSellers = (scope: DemoAssistantScope, range?: AssistantDateRange) => {
  const venues = pickVenues(scope)
  const { label } = rangeWindow(range)
  const top = venues.length === 1 ? venues[0].topSellers.slice(0, 5) : aggregatedTopSellers(venues)
  const lines: string[] = []
  lines.push(`Top sellers (${label}) for ${scopeLabel(venues, scope)}:`)
  top.forEach((row, idx) => {
    lines.push(
      `${ordinal(idx + 1)}. ${row.item} — ${row.quantity.toLocaleString("en-GB")} sold, ${formatGBP(row.revenue)}`,
    )
  })
  return lines.join("\n")
}

const renderBookings = (scope: DemoAssistantScope, range?: AssistantDateRange) => {
  const venues = pickVenues(scope)
  const { label, days } = rangeWindow(range)
  const totalBookings = venues.reduce((sum, v) => sum + v.bookingsPerDay * days, 0)
  const weightedParty =
    venues.reduce((sum, v) => sum + v.avgPartySize * v.bookingsPerDay, 0) /
    Math.max(
      1,
      venues.reduce((sum, v) => sum + v.bookingsPerDay, 0),
    )
  const covers = Math.round(totalBookings * weightedParty)
  const lines: string[] = []
  lines.push(
    `Bookings (${label}) for ${scopeLabel(venues, scope)}: ${totalBookings.toLocaleString("en-GB")} reservations, ~${covers.toLocaleString("en-GB")} covers.`,
  )
  lines.push(`Average party size: ${weightedParty.toFixed(1)}`)
  if (venues.length > 1) {
    lines.push("")
    lines.push("By venue:")
    venues
      .map((v) => ({
        brand: v.brand,
        bookings: v.bookingsPerDay * days,
        covers: Math.round(v.bookingsPerDay * days * v.avgPartySize),
      }))
      .sort((a, b) => b.bookings - a.bookings)
      .forEach((row) =>
        lines.push(`- ${row.brand}: ${row.bookings} bookings, ${row.covers} covers`),
      )
  }
  return lines.join("\n")
}

const renderLowStock = (scope: DemoAssistantScope) => {
  const venues = pickVenues(scope)
  const rows = venues.length === 1
    ? venues[0].lowStock.map((row) => ({ ...row, venue: venues[0].brand }))
    : aggregatedLowStock(venues)
  const lines: string[] = []
  lines.push(`Low stock alerts for ${scopeLabel(venues, scope)}:`)
  rows.forEach((row) => {
    const venuePart = venues.length === 1 ? "" : ` (${row.venue})`
    lines.push(`- ${row.item}${venuePart}: ${row.current} on hand vs par ${row.par}`)
  })
  if (rows.length === 0) lines.push("All inventory above par. Nothing urgent.")
  return lines.join("\n")
}

const renderProfitMargin = (scope: DemoAssistantScope, range?: AssistantDateRange) => {
  const venues = pickVenues(scope)
  const { label, days } = rangeWindow(range)
  const weighted =
    venues.reduce((sum, v) => sum + v.marginPct * v.baselineDailyRevenue, 0) /
    Math.max(
      1,
      venues.reduce((sum, v) => sum + v.baselineDailyRevenue, 0),
    )
  const totalSales = sumRevenue(venues, days)
  const profit = Math.round((totalSales * weighted) / 100)
  const lines: string[] = []
  lines.push(
    `Profit margin (${label}) for ${scopeLabel(venues, scope)}: ${weighted.toFixed(1)}%`,
  )
  lines.push(`Estimated profit: ${formatGBP(profit)} on ${formatGBP(totalSales)} sales.`)
  if (venues.length > 1) {
    lines.push("")
    lines.push("By venue:")
    venues
      .map((v) => ({ brand: v.brand, pct: v.marginPct }))
      .sort((a, b) => b.pct - a.pct)
      .forEach((row) => lines.push(`- ${row.brand}: ${row.pct.toFixed(1)}%`))
  }
  return lines.join("\n")
}

const renderStaffOverview = (scope: DemoAssistantScope) => {
  const venues = pickVenues(scope)
  const headcount = venues.length === 1 ? venues[0].headcount : aggregatedHeadcount(venues)
  const total = headcount.reduce((sum, row) => sum + row.count, 0)
  const lines: string[] = []
  lines.push(`Staff overview for ${scopeLabel(venues, scope)}: ${total} active employees.`)
  lines.push("")
  lines.push("By role:")
  headcount.forEach((row) => {
    lines.push(`- ${row.role}: ${row.count}`)
  })
  if (venues.length > 1) {
    lines.push("")
    lines.push("By venue:")
    venues
      .map((v) => ({
        brand: v.brand,
        count: v.headcount.reduce((sum, row) => sum + row.count, 0),
      }))
      .sort((a, b) => b.count - a.count)
      .forEach((row) => lines.push(`- ${row.brand}: ${row.count}`))
  }
  return lines.join("\n")
}

type Renderer = (scope: DemoAssistantScope, range?: AssistantDateRange) => string

// Normalised match keys → renderer. We match on a normalised version of the
// user message so "sales this week", "Sales this week?", "what are sales this
// week" all resolve to the same canned answer.
const RENDERERS: Array<{ test: (q: string) => boolean; render: Renderer }> = [
  {
    test: (q) => /\b(sales|takings|revenue|turnover)\b/.test(q) && !/\bprofit\b/.test(q),
    render: renderSales,
  },
  {
    test: (q) => /\btop\s+(sellers|selling|items|products)\b/.test(q),
    render: renderTopSellers,
  },
  {
    test: (q) => /\bbookings?\b/.test(q),
    render: renderBookings,
  },
  {
    test: (q) => /(\blow\s+stock\b|\bstock\s+low\b|\bout\s+of\s+stock\b)/.test(q),
    render: renderLowStock,
  },
  {
    test: (q) => /\b(profit\s+margin|gross\s+margin|margin)\b/.test(q),
    render: renderProfitMargin,
  },
  {
    test: (q) => /\b(staff|team|employees|headcount|rota|workforce)\s*(overview|summary)?\b/.test(q),
    render: renderStaffOverview,
  },
]

/**
 * Return a deterministic demo answer for the user's question, or `null` if the
 * question doesn't match a curated topic (in which case the caller should fall
 * back to the normal analytics + LLM pipeline).
 */
export function getDemoAssistantFallback(
  userMessage: string,
  scope: DemoAssistantScope,
  range?: AssistantDateRange,
): string | null {
  const q = String(userMessage || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s?]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  if (!q) return null
  for (const entry of RENDERERS) {
    if (entry.test(q)) return entry.render(scope, range)
  }
  return null
}
