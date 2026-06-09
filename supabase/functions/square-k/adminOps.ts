import type { SupabaseClient } from "npm:@supabase/supabase-js@2"
import {
  listCompaniesFromSupabase,
  listSitesFromSupabase,
  listSubsitesFromSupabase,
} from "../lightspeed-k/adminSupabaseDirectory.ts"
import {
  K_OPERATOR_TABLE,
  normalizeSquareKOauthScopes,
  operatorOAuthDocId,
  squarePosRowMeta,
  SQUARE_K_DEFAULT_SCOPES,
  tokenDocId,
} from "./constants.ts"
import {
  appendSquareIntegrationAudit,
  getSquarePosIntegrationValue,
  mergeSquarePosIntegrationValue,
} from "./posIntegration.ts"
import { runSquareKSyncCore } from "./syncRun.ts"
import {
  buildLocationOptions,
  fetchLocations,
  listPayments,
  searchCatalogObjects,
  searchOrders,
} from "./squareHttp.ts"
import {
  loadOperatorOAuthRow,
  loadValidToken,
  type EnvName,
} from "./tokenStore.ts"

type JsonFn = (data: unknown, status?: number) => Response

export async function handleSquareAdminOp(
  op: string,
  req: Request,
  url: URL,
  supabase: SupabaseClient,
  json: JsonFn,
  defaultCallbackUrl: (req: Request) => string,
  userUid: string,
): Promise<Response | null> {
  if (op === "admin-status" && req.method === "GET") {
    const company_id = String(url.searchParams.get("company_id") || "").trim()
    const site_id = String(url.searchParams.get("site_id") || "default").trim() || "default"
    const subsite_id = String(url.searchParams.get("subsite_id") || "default").trim() || "default"
    if (!company_id) return json({ error: "Missing company_id" }, 400)
    const site = site_id === "default" ? undefined : site_id
    const subsite = subsite_id === "default" ? undefined : subsite_id
    const meta = squarePosRowMeta(company_id, site, subsite)
    const raw = await getSquarePosIntegrationValue(supabase, company_id, site, subsite)
    const { data: opRow } = await supabase.from(K_OPERATOR_TABLE).select("*").eq("id", operatorOAuthDocId(company_id, site_id, subsite_id)).maybeSingle()
    const hasOpSecret = Boolean(opRow && String((opRow as any).client_secret || "").trim())
    const tokId = tokenDocId(company_id, site, subsite)
    const { data: tokRow } = await supabase.from("pos_oauth_tokens").select("id").eq("id", tokId).maybeSingle()
    const auditSource = Array.isArray(raw?.integrationAudit) ? raw.integrationAudit as unknown[] : []
    const audit = auditSource
      .filter((row) => row && typeof row === "object")
      .sort((a: any, b: any) => Number(b.ts || 0) - Number(a.ts || 0))
    const { integrationAudit: _omit, ...rawSettings } = raw || {}
    return json({
      settingsPath: meta.rowId,
      settings: {
        ...rawSettings,
        clientId: (raw as any)?.clientId || (opRow as any)?.client_id || "",
        redirectUri: (raw as any)?.redirectUri || (opRow as any)?.redirect_uri || "",
        scope: (raw as any)?.scope || (opRow as any)?.scope || "",
        env: (raw as any)?.environment || (opRow as any)?.environment || "production",
        isConnected: Boolean((raw as any)?.isConnected) || Boolean(tokRow),
        hasServerSecret: Boolean((raw as any)?.hasServerSecret) || hasOpSecret,
      },
      audit: audit.slice(0, 50),
    })
  }

  if (op === "admin-preview" && req.method === "GET") {
    const company_id = String(url.searchParams.get("company_id") || "").trim()
    const site_id = String(url.searchParams.get("site_id") || "default").trim() || "default"
    const subsite_id = String(url.searchParams.get("subsite_id") || "default").trim() || "default"
    const orders_from = String(url.searchParams.get("orders_from") || "").trim()
    const orders_to = String(url.searchParams.get("orders_to") || "").trim()
    const locRaw = String(url.searchParams.get("square_location_id") || "").trim()
    if (!company_id) return json({ error: "Missing company_id" }, 400)
    const s = site_id === "default" ? undefined : site_id
    const ss = subsite_id === "default" ? undefined : subsite_id
    const { token, accessToken } = await loadValidToken(supabase, company_id, s, ss)
    const env = (token.environment || "production") as EnvName
    const rawLoc = await fetchLocations(env, accessToken)
    const locations = buildLocationOptions(rawLoc)
    const settings = await getSquarePosIntegrationValue(supabase, company_id, s, ss)
    const selectedId = locRaw || String(settings.squareLocationId || "")
    let itemCount = 0
    let orderCount = 0
    let selectedLocationName: string | null = null
    if (selectedId) {
      const match = locations.find((l) => l.squareLocationId === selectedId)
      selectedLocationName = match?.locationName || null
      const objects = await searchCatalogObjects(env, accessToken)
      itemCount = objects.filter((o) => String(o.type) === "ITEM_VARIATION").length
      const orders = await searchOrders(env, accessToken, selectedId, orders_from || undefined, orders_to || undefined)
      orderCount = orders.length
    }
    return json({
      locations,
      selectedSquareLocationId: selectedId || null,
      selectedLocationName,
      itemCount,
      orderCount,
    })
  }

  if (op === "admin-save-credentials" && req.method === "POST") {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>
    const company_id = String(body.company_id ?? "").trim()
    const site_id = String(body.site_id || "default").trim() || "default"
    const subsite_id = String(body.subsite_id || "default").trim() || "default"
    const env = String(body.env || "production") === "trial" ? "trial" : "production"
    const client_id = String(body.client_id || "").trim()
    const client_secret = String(body.client_secret || "").trim()
    const redirect_uri = String(body.redirect_uri || "").trim() || defaultCallbackUrl(req)
    const scope = normalizeSquareKOauthScopes(String(body.scope ?? ""))
    if (!company_id || !client_id) return json({ error: "Missing company_id or client_id" }, 400)
    const docId = operatorOAuthDocId(company_id, site_id, subsite_id)
    const firePayload: Record<string, unknown> = {
      id: docId,
      company_id,
      site_id,
      subsite_id,
      client_id,
      redirect_uri: redirect_uri || null,
      scope,
      environment: env,
      updated_at: new Date().toISOString(),
      updated_by_uid: userUid,
    }
    if (client_secret) firePayload.client_secret = client_secret
    const { error: upOp } = await supabase.from(K_OPERATOR_TABLE).upsert(firePayload, { onConflict: "id" })
    if (upOp) return json({ error: upOp.message }, 500)
    const oRow = await loadOperatorOAuthRow(supabase, company_id, site_id, subsite_id)
    const site = site_id === "default" ? undefined : site_id
    const subsite = subsite_id === "default" ? undefined : subsite_id
    await mergeSquarePosIntegrationValue(supabase, company_id, site, subsite, {
      clientId: client_id,
      redirectUri: redirect_uri || null,
      scope,
      environment: env,
      hasServerSecret: Boolean(client_secret || oRow?.client_secret),
      updatedAt: Date.now(),
    })
    await appendSquareIntegrationAudit(supabase, company_id, site, subsite, {
      ts: Date.now(),
      action: "admin_save_credentials",
      actorUid: userUid,
    })
    return json({ ok: true })
  }

  if (op === "admin-save-location" && req.method === "POST") {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>
    const company_id = String(body.company_id || "").trim()
    const site_id = String(body.site_id || "default").trim() || "default"
    const subsite_id = String(body.subsite_id || "default").trim() || "default"
    const square_location_id = String(body.square_location_id ?? "").trim()
    if (!company_id || !square_location_id) return json({ error: "Missing company_id or square_location_id" }, 400)
    const s = site_id === "default" ? undefined : site_id
    const ss = subsite_id === "default" ? undefined : subsite_id
    const { token, accessToken } = await loadValidToken(supabase, company_id, s, ss)
    const env = (token.environment || "production") as EnvName
    const rawLoc = await fetchLocations(env, accessToken)
    const locations = buildLocationOptions(rawLoc)
    const match = locations.find((l) => l.squareLocationId === square_location_id)
    await mergeSquarePosIntegrationValue(supabase, company_id, s, ss, {
      squareLocationId: square_location_id,
      squareLocationName: match?.locationName || "",
      updatedAt: Date.now(),
    })
    await appendSquareIntegrationAudit(supabase, company_id, s, ss, {
      ts: Date.now(),
      action: "admin_save_location",
      actorUid: userUid,
      squareLocationId: square_location_id,
    })
    return json({ ok: true })
  }

  if ((op === "admin-sync-catalog" || op === "admin-sync-orders") && req.method === "POST") {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>
    const companyId = String(body.company_id || "").trim()
    const siteId = String(body.site_id || "default").trim()
    const subsiteId = String(body.subsite_id || "default").trim()
    const square_location_id = String(body.square_location_id ?? "").trim()
    if (!companyId || !square_location_id) return json({ error: "Missing company_id or square_location_id" }, 400)
    const s = siteId === "default" ? undefined : siteId
    const ss = subsiteId === "default" ? undefined : subsiteId
    const syncBody: Record<string, unknown> = {
      companyId,
      siteId: s,
      subsiteId: ss,
      squareLocationId: square_location_id,
      syncProducts: op === "admin-sync-catalog",
      syncInventory: op === "admin-sync-catalog",
      syncSales: op === "admin-sync-orders",
      syncPayments: op === "admin-sync-orders",
    }
    if (body.orders_from) syncBody.startDate = String(body.orders_from)
    if (body.orders_to) syncBody.endDate = String(body.orders_to)
    const result = await runSquareKSyncCore({
      supabase,
      triggeredBy: "http",
      companyId,
      siteId: s,
      subsiteId: ss,
      startDate: syncBody.startDate as string | undefined,
      endDate: syncBody.endDate as string | undefined,
      body: syncBody,
    })
    return json(result)
  }

  if (op === "admin-list-companies" && req.method === "GET") {
    const companies = await listCompaniesFromSupabase(supabase)
    return json({ companies })
  }

  if (op === "admin-list-sites" && req.method === "GET") {
    const company_id = String(url.searchParams.get("company_id") || "").trim()
    if (!company_id) return json({ error: "Missing company_id" }, 400)
    const sites = await listSitesFromSupabase(supabase, company_id)
    return json({ sites })
  }

  if (op === "admin-list-subsites" && req.method === "GET") {
    const company_id = String(url.searchParams.get("company_id") || "").trim()
    const site_id = String(url.searchParams.get("site_id") || "").trim()
    if (!company_id || !site_id) return json({ error: "Missing company_id or site_id" }, 400)
    const subsites = await listSubsitesFromSupabase(supabase, company_id, site_id)
    return json({ subsites })
  }

  return null
}
