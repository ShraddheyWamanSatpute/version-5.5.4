import { randomUUID } from "crypto"
import { fetchLightspeedStockProductMap, lsScopeKey } from "./lightspeedKSupabaseMirror"
import { fetchSquareStockProductMap } from "./squareKSupabaseMirror"
import { isPosIntegrationEnabled } from "./posIntegrationEnabled"
import { assertCompanyMembership as assertCompanyAccess } from "./supabaseMembership"

type AppAuthedUser = {
  uid: string
  email?: string
}

type Scope = {
  companyId: string
  siteId?: string | null
  subsiteId?: string | null
  basePath: string
}

type HandlerArgs = {
  req: any
  res: any
  path: string
  body: any
  user: AppAuthedUser
}

const json = (res: any, status: number, body: any) => {
  res.set("Cache-Control", "no-store")
  res.status(status).json(body)
}

const stripUndefinedDeep = (value: any): any => {
  if (Array.isArray(value)) return value.map(stripUndefinedDeep)
  if (value && typeof value === "object") {
    const out: Record<string, any> = {}
    for (const [key, child] of Object.entries(value)) {
      if (child === undefined) continue
      out[key] = stripUndefinedDeep(child)
    }
    return out
  }
  return value
}

const normalizeBasePath = (raw: string): string => String(raw || "").trim().replace(/\/+$/, "")

const parseScope = (rawBasePath: string): Scope => {
  const basePath = normalizeBasePath(rawBasePath)
  const match = basePath.match(/^companies\/([^/]+)(?:\/sites\/([^/]+))?(?:\/subsites\/([^/]+))?(?:\/data\/[^/]+)?$/i)

  if (!match) {
    throw Object.assign(new Error("Invalid product basePath"), { status: 400 })
  }

  return {
    companyId: match[1],
    siteId: match[2] || null,
    subsiteId: match[3] || null,
    basePath,
  }
}

const getSupabaseConfig = () => {
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "")
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim()

  if (!url || !serviceRoleKey) {
    throw Object.assign(
      new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for Product provider"),
      { status: 500 },
    )
  }

  return { url, serviceRoleKey }
}

const supabaseRequest = async (path: string, init?: RequestInit) => {
  const { url, serviceRoleKey } = getSupabaseConfig()
  const res = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  })

  if (!res.ok) {
    const text = await res.text().catch(() => "")
    throw Object.assign(new Error(text || `Supabase request failed (${res.status})`), { status: 502 })
  }

  const text = await res.text().catch(() => "")
  return text ? JSON.parse(text) : null
}

const getSingleRow = async (table: string, filters: Record<string, string>) => {
  const params = new URLSearchParams()
  params.set("select", "*")
  params.set("limit", "1")
  for (const [key, value] of Object.entries(filters)) {
    params.set(key, `eq.${value}`)
  }
  const rows = (await supabaseRequest(`${table}?${params.toString()}`, { method: "GET" })) as Array<any>
  return rows?.[0] || null
}

const listRows = async (table: string, basePath: string) => {
  const params = new URLSearchParams()
  params.set("base_path", `eq.${basePath}`)
  params.set("select", "id,payload")
  params.set("order", "created_at.asc")
  const rows = (await supabaseRequest(`${table}?${params.toString()}`, { method: "GET" })) as Array<any>
  return (rows || []).map((row) => ({ ...(row?.payload || {}), id: row?.id }))
}

const insertRow = async (table: string, row: any) => {
  const rows = (await supabaseRequest(`${table}`, {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(row),
  })) as Array<any>
  return rows?.[0] || null
}

const patchRow = async (table: string, filters: Record<string, string>, patch: any) => {
  const params = new URLSearchParams()
  params.set("select", "*")
  for (const [key, value] of Object.entries(filters)) {
    params.set(key, `eq.${value}`)
  }
  const rows = (await supabaseRequest(`${table}?${params.toString()}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(stripUndefinedDeep(patch)),
  })) as Array<any>
  return rows?.[0] || null
}

const deleteRow = async (table: string, filters: Record<string, string>) => {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    params.set(key, `eq.${value}`)
  }
  await supabaseRequest(`${table}?${params.toString()}`, {
    method: "DELETE",
    headers: { Prefer: "return=minimal" },
  })
}

const createRow = (scope: Scope, id: string, payload: any) => {
  const cleaned = stripUndefinedDeep(payload)
  return {
    id,
    company_id: scope.companyId,
    site_id: scope.siteId,
    subsite_id: scope.subsiteId,
    base_path: scope.basePath,
    name: String(cleaned?.name || id),
    code: cleaned?.sku || cleaned?.barcode || null,
    status: cleaned?.active === false ? "inactive" : "active",
    payload: {
      ...cleaned,
      id,
    },
    created_at: Date.parse(cleaned?.createdAt || new Date().toISOString()),
    updated_at: Date.now(),
  }
}

const upsertEntity = async (table: string, scope: Scope, id: string, payload: any) => {
  const existing = await getSingleRow(table, { id, base_path: scope.basePath })
  const row = createRow(scope, id, {
    ...(existing?.payload || {}),
    ...payload,
    id,
  })
  if (!existing) await insertRow(table, row)
  else await patchRow(table, { id, base_path: scope.basePath }, row)
  return { ...(row.payload || {}), id }
}

async function listProductsMergedWithPosMirrors(scope: Scope) {
  const locals = await listRows("app_products", scope.basePath)
  const { site_key, subsite_key } = lsScopeKey(scope.siteId, scope.subsiteId)
  const [lsOn, sqOn] = await Promise.all([
    isPosIntegrationEnabled("lightspeed", scope.companyId, scope.siteId, scope.subsiteId),
    isPosIntegrationEnabled("square", scope.companyId, scope.siteId, scope.subsiteId),
  ])
  const lsMap = lsOn ? await fetchLightspeedStockProductMap(scope.companyId, site_key, subsite_key) : {}
  const sqMap = sqOn ? await fetchSquareStockProductMap(scope.companyId, site_key, subsite_key) : {}
  const byId = new Map<string, Record<string, unknown>>()
  for (const r of locals) byId.set(String(r.id), { ...r })
  for (const [pid, payload] of Object.entries(lsMap)) {
    const id = String(pid)
    const prev = byId.get(id) || {}
    byId.set(id, { ...prev, ...(payload as Record<string, unknown>), id })
  }
  for (const [pid, payload] of Object.entries(sqMap)) {
    const id = String(pid)
    const prev = byId.get(id) || {}
    byId.set(id, { ...prev, ...(payload as Record<string, unknown>), id })
  }
  return Array.from(byId.values())
}

async function getSingleProductMergedWithPosMirrors(scope: Scope, productId: string) {
  const local = await getSingleRow("app_products", { id: productId, base_path: scope.basePath })
  const localFlat = local ? { ...(local.payload || {}), id: productId } : null
  const { site_key, subsite_key } = lsScopeKey(scope.siteId, scope.subsiteId)
  const [lsOn, sqOn] = await Promise.all([
    isPosIntegrationEnabled("lightspeed", scope.companyId, scope.siteId, scope.subsiteId),
    isPosIntegrationEnabled("square", scope.companyId, scope.siteId, scope.subsiteId),
  ])
  const lsMap = lsOn ? await fetchLightspeedStockProductMap(scope.companyId, site_key, subsite_key) : {}
  const sqMap = sqOn ? await fetchSquareStockProductMap(scope.companyId, site_key, subsite_key) : {}
  const lsPayload = lsMap[productId] as Record<string, unknown> | undefined
  const sqPayload = sqMap[productId] as Record<string, unknown> | undefined
  if (!localFlat && !lsPayload && !sqPayload) return null
  if (!localFlat) return { ...lsPayload, ...sqPayload, id: productId }
  return { ...localFlat, ...lsPayload, ...sqPayload, id: productId }
}

export const handleProductDataRequest = async ({ req, res, path, body, user }: HandlerArgs) => {
  const method = String(req.method || "GET").toUpperCase()
  const pathname = String(path || "").replace(/\/+$/, "")
  const send = (status: number, payload: any) => json(res, status, payload)
  const getQuery = (name: string) => String(req.query?.[name] || "").trim()

  const entityMap = {
    products: "app_products",
    productCategories: "app_product_categories",
  } as const

  const listMatch = pathname.match(/^\/data\/product\/(products|productCategories)$/)
  if (listMatch && method === "GET") {
    const scope = parseScope(getQuery("basePath"))
    await assertCompanyAccess(user.uid, scope.companyId)
    const key = listMatch[1] as keyof typeof entityMap
    const rows =
      key === "products" ? await listProductsMergedWithPosMirrors(scope) : await listRows(entityMap[key], scope.basePath)
    send(200, { ok: true, rows })
    return
  }

  if (listMatch && method === "POST") {
    const scope = parseScope(String(body?.basePath || ""))
    await assertCompanyAccess(user.uid, scope.companyId)
    const table = entityMap[listMatch[1] as keyof typeof entityMap]
    const id = String(body?.data?.id || randomUUID())
    const row = await upsertEntity(table, scope, id, body?.data || {})
    send(200, { ok: true, id, row })
    return
  }

  const itemMatch = pathname.match(/^\/data\/product\/(products|productCategories)\/([^/]+)$/)
  if (itemMatch && method === "GET") {
    const scope = parseScope(getQuery("basePath"))
    await assertCompanyAccess(user.uid, scope.companyId)
    const key = itemMatch[1] as keyof typeof entityMap
    const entityId = decodeURIComponent(itemMatch[2])
    const table = entityMap[key]
    if (key === "products") {
      const row = await getSingleProductMergedWithPosMirrors(scope, entityId)
      send(200, { ok: true, row })
      return
    }
    const raw = await getSingleRow(table, { id: entityId, base_path: scope.basePath })
    send(200, {
      ok: true,
      row: raw ? { ...(raw.payload || {}), id: entityId } : null,
    })
    return
  }

  if (itemMatch && method === "PATCH") {
    const scope = parseScope(String(body?.basePath || ""))
    await assertCompanyAccess(user.uid, scope.companyId)
    const key = itemMatch[1] as keyof typeof entityMap
    const table = entityMap[key]
    const id = decodeURIComponent(itemMatch[2])
    const updates = body?.updates || {}
    if (key === "products") {
      const current = await getSingleProductMergedWithPosMirrors(scope, id)
      if (!current) throw Object.assign(new Error("Product not found"), { status: 404 })
      const row = await upsertEntity(table, scope, id, {
        ...(current as Record<string, unknown>),
        ...updates,
        id,
      })
      send(200, { ok: true, row })
      return
    }
    const row = await upsertEntity(table, scope, id, updates)
    send(200, { ok: true, row })
    return
  }

  if (itemMatch && method === "DELETE") {
    const scope = parseScope(getQuery("basePath"))
    await assertCompanyAccess(user.uid, scope.companyId)
    const table = entityMap[itemMatch[1] as keyof typeof entityMap]
    const id = decodeURIComponent(itemMatch[2])
    await deleteRow(table, { id, base_path: scope.basePath })
    send(200, { ok: true })
    return
  }

  throw Object.assign(new Error("Not found"), { status: 404 })
}
