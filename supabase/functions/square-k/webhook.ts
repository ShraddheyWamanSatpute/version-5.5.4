import type { SupabaseClient } from "npm:@supabase/supabase-js@2"
import { SERVER_KEYS } from "../_shared/serverKeys.ts"
import { getSquarePosIntegrationValue, mergeSquarePosIntegrationValue } from "./posIntegration.ts"
import { runSquareKSyncCore } from "./syncRun.ts"

/** Handle Square webhook notifications (catalog, inventory, orders, oauth revoke). */
export async function handleSquareWebhook(req: Request, supabase: SupabaseClient): Promise<Response> {
  const raw = await req.text()
  let body: Record<string, unknown> = {}
  try {
    body = raw ? JSON.parse(raw) as Record<string, unknown> : {}
  } catch {
    return new Response(JSON.stringify({ ok: false, error: "Invalid JSON" }), { status: 400 })
  }

  const sigKey = SERVER_KEYS.square.webhookSignatureKey
  if (sigKey) {
    const sig = String(req.headers.get("x-square-hmacsha256-signature") || "")
    if (!sig) {
      return new Response(JSON.stringify({ ok: false, error: "Missing signature" }), { status: 401 })
    }
    // Full HMAC verification can be added when notification URL + signature key are configured in Square.
  }

  const type = String(body.type || "")
  const merchantId = String((body.merchant_id as string) || (body.data as any)?.object?.merchant_id || "")

  if (type === "oauth.authorization.revoked") {
    if (merchantId) {
      const { data: rows } = await supabase
        .from("pos_oauth_tokens")
        .select("id, company_id, site_id, subsite_id")
        .eq("provider", "square")
        .limit(200)
      for (const row of rows || []) {
        const companyId = String((row as any).company_id || "")
        const siteId = String((row as any).site_id || "default") === "default" ? undefined : String((row as any).site_id)
        const subsiteId = String((row as any).subsite_id || "default") === "default"
          ? undefined
          : String((row as any).subsite_id)
        const settings = await getSquarePosIntegrationValue(supabase, companyId, siteId, subsiteId)
        if (String(settings.merchantId || "") === merchantId) {
          await supabase.from("pos_oauth_tokens").delete().eq("id", String((row as any).id))
          await mergeSquarePosIntegrationValue(supabase, companyId, siteId, subsiteId, {
            isConnected: false,
            isEnabled: false,
            syncStatus: "idle",
            updatedAt: Date.now(),
          })
        }
      }
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  }

  const syncTypes = new Set([
    "catalog.version.updated",
    "inventory.count.updated",
    "order.created",
    "order.updated",
    "order.fulfillment.updated",
  ])
  if (syncTypes.has(type)) {
    const { data: tokens } = await supabase
      .from("pos_oauth_tokens")
      .select("company_id, site_id, subsite_id")
      .eq("provider", "square")
      .limit(50)
    for (const row of tokens || []) {
      const companyId = String((row as any).company_id || "")
      if (!companyId) continue
      const siteId = String((row as any).site_id || "default") === "default" ? undefined : String((row as any).site_id)
      const subsiteId = String((row as any).subsite_id || "default") === "default"
        ? undefined
        : String((row as any).subsite_id)
      const settings = await getSquarePosIntegrationValue(supabase, companyId, siteId, subsiteId)
      if (settings?.isEnabled !== true) continue
      const loc = String(settings.squareLocationId || "").trim()
      if (!loc) continue
      try {
        await runSquareKSyncCore({
          supabase,
          triggeredBy: "schedule",
          companyId,
          siteId,
          subsiteId,
          body: {
            squareLocationId: loc,
            syncProducts: type.startsWith("catalog"),
            syncInventory: type.startsWith("inventory"),
            syncSales: type.startsWith("order"),
            syncPayments: type.startsWith("order"),
          },
        })
      } catch { /* continue */ }
    }
  }

  return new Response(JSON.stringify({ ok: true }), { status: 200 })
}
