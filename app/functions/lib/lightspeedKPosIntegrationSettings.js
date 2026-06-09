"use strict";
/**
 * Lightspeed K-Series non-secret integration settings in Supabase `pos_integration_settings`
 * (same row id shape as app/frontend/components/pos/POSIntegrationSettings.tsx).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.appendLightspeedIntegrationAudit = exports.mergeLightspeedPosIntegrationValue = exports.getLightspeedPosIntegrationValue = exports.lightspeedPosRowMeta = void 0;
const TABLE = "pos_integration_settings";
const PROVIDER = "lightspeed";
function getSupabaseConfig() {
    const url = String(process.env.SUPABASE_URL || "")
        .trim()
        .replace(/\/+$/, "");
    const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
    if (!url || !serviceRoleKey) {
        throw Object.assign(new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY"), { status: 500 });
    }
    return { url, serviceRoleKey };
}
async function supabaseRequest(path, init) {
    const { url, serviceRoleKey } = getSupabaseConfig();
    const res = await fetch(`${url}/rest/v1/${path}`, Object.assign(Object.assign({}, init), { headers: Object.assign({ apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, Accept: "application/json", "Content-Type": "application/json" }, ((init === null || init === void 0 ? void 0 : init.headers) || {})) }));
    if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw Object.assign(new Error(text || `Supabase request failed (${res.status})`), { status: 502 });
    }
    const text = await res.text().catch(() => "");
    return text ? JSON.parse(text) : null;
}
function normalizeScope(siteId, subsiteId) {
    const s = String(siteId !== null && siteId !== void 0 ? siteId : "").trim();
    const ss = String(subsiteId !== null && subsiteId !== void 0 ? subsiteId : "").trim();
    return {
        siteId: !s || s === "default" ? undefined : s,
        subsiteId: !ss || ss === "default" ? undefined : ss,
    };
}
/** Row id + FK columns for `pos_integration_settings` (matches POS UI). */
function lightspeedPosRowMeta(companyId, siteId, subsiteId) {
    const { siteId: s, subsiteId: ss } = normalizeScope(siteId, subsiteId);
    const idSid = s || "company";
    const idSsid = ss || "none";
    return {
        rowId: `lightspeed:${String(companyId).trim()}:${idSid}:${idSsid}`,
        company_id: String(companyId).trim(),
        site_id: s !== null && s !== void 0 ? s : null,
        subsite_id: ss !== null && ss !== void 0 ? ss : null,
    };
}
exports.lightspeedPosRowMeta = lightspeedPosRowMeta;
function stripUndefinedShallow(obj) {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
        if (v !== undefined)
            out[k] = v;
    }
    return out;
}
async function getLightspeedPosIntegrationValue(companyId, siteId, subsiteId) {
    var _a;
    const { rowId } = lightspeedPosRowMeta(companyId, siteId, subsiteId);
    const rows = (await supabaseRequest(`${TABLE}?id=eq.${encodeURIComponent(rowId)}&select=value`, { method: "GET" }));
    const v = (_a = rows === null || rows === void 0 ? void 0 : rows[0]) === null || _a === void 0 ? void 0 : _a.value;
    return v && typeof v === "object" ? v : {};
}
exports.getLightspeedPosIntegrationValue = getLightspeedPosIntegrationValue;
async function getLightspeedPosIntegrationRow(companyId, siteId, subsiteId) {
    const { rowId } = lightspeedPosRowMeta(companyId, siteId, subsiteId);
    const rows = (await supabaseRequest(`${TABLE}?id=eq.${encodeURIComponent(rowId)}&select=*`, { method: "GET" }));
    return (rows === null || rows === void 0 ? void 0 : rows[0]) || null;
}
/** Merge `patch` into the JSON `value` column (shallow merge at root of value). Creates row if missing. */
async function mergeLightspeedPosIntegrationValue(companyId, siteId, subsiteId, patch) {
    const meta = lightspeedPosRowMeta(companyId, siteId, subsiteId);
    const now = Date.now();
    const prev = await getLightspeedPosIntegrationValue(companyId, siteId, subsiteId);
    const nextValue = Object.assign(Object.assign({}, prev), stripUndefinedShallow(patch));
    const existing = await getLightspeedPosIntegrationRow(companyId, siteId, subsiteId);
    if (existing) {
        await supabaseRequest(`${TABLE}?id=eq.${encodeURIComponent(meta.rowId)}`, {
            method: "PATCH",
            headers: { Prefer: "return=minimal" },
            body: JSON.stringify({ value: nextValue, updated_at: now }),
        });
        return;
    }
    await supabaseRequest(TABLE, {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
            id: meta.rowId,
            company_id: meta.company_id,
            site_id: meta.site_id,
            subsite_id: meta.subsite_id,
            provider: PROVIDER,
            value: nextValue,
            created_at: now,
            updated_at: now,
        }),
    });
}
exports.mergeLightspeedPosIntegrationValue = mergeLightspeedPosIntegrationValue;
async function appendLightspeedIntegrationAudit(companyId, siteId, subsiteId, entry) {
    const val = await getLightspeedPosIntegrationValue(companyId, siteId, subsiteId);
    const list = Array.isArray(val.integrationAudit) ? val.integrationAudit.slice() : [];
    list.push(Object.assign({}, entry));
    await mergeLightspeedPosIntegrationValue(companyId, siteId, subsiteId, {
        integrationAudit: list.slice(-200),
    });
}
exports.appendLightspeedIntegrationAudit = appendLightspeedIntegrationAudit;
//# sourceMappingURL=lightspeedKPosIntegrationSettings.js.map