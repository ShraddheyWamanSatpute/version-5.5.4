"use strict";
/** Mirror Lightspeed K sync data into Postgres (replaces RTDB stock/products and pos/bills for this worker). */
Object.defineProperty(exports, "__esModule", { value: true });
exports.upsertLightspeedPosBill = exports.fetchLightspeedPosBillPayloadMap = exports.upsertLightspeedStockProduct = exports.fetchLightspeedStockProductMap = exports.lsScopeKey = void 0;
const supabaseMembership_1 = require("./supabaseMembership");
const STOCK_PK = "company_id,site_key,subsite_key,product_id";
const BILLS_PK = "company_id,site_key,subsite_key,bill_id";
function lsScopeKey(siteId, subsiteId) {
    return {
        site_key: String(siteId !== null && siteId !== void 0 ? siteId : "").trim() || "default",
        subsite_key: String(subsiteId !== null && subsiteId !== void 0 ? subsiteId : "").trim() || "default",
    };
}
exports.lsScopeKey = lsScopeKey;
async function fetchLightspeedStockProductMap(companyId, site_key, subsite_key) {
    var _a;
    const params = new URLSearchParams({
        select: "product_id,payload",
        company_id: `eq.${companyId}`,
        site_key: `eq.${site_key}`,
        subsite_key: `eq.${subsite_key}`,
    });
    const rows = await (0, supabaseMembership_1.restGetRows)(`lightspeed_stock_products?${params.toString()}`);
    const out = {};
    for (const r of rows || []) {
        const pid = String((_a = r === null || r === void 0 ? void 0 : r.product_id) !== null && _a !== void 0 ? _a : "").trim();
        if (!pid)
            continue;
        const pload = (r === null || r === void 0 ? void 0 : r.payload) && typeof r.payload === "object" ? r.payload : {};
        const merged = Object.assign(Object.assign({}, pload), { id: pid });
        out[pid] = merged;
    }
    return out;
}
exports.fetchLightspeedStockProductMap = fetchLightspeedStockProductMap;
async function upsertLightspeedStockProduct(companyId, site_key, subsite_key, product) {
    var _a;
    const id = String((_a = product.id) !== null && _a !== void 0 ? _a : "").trim();
    if (!id)
        return;
    await (0, supabaseMembership_1.restUpsertMerge)("lightspeed_stock_products", STOCK_PK, {
        company_id: companyId,
        site_key,
        subsite_key,
        product_id: id,
        payload: product,
        updated_at: Date.now(),
    });
}
exports.upsertLightspeedStockProduct = upsertLightspeedStockProduct;
async function fetchLightspeedPosBillPayloadMap(companyId, site_key, subsite_key) {
    var _a;
    const params = new URLSearchParams({
        select: "bill_id,payload",
        company_id: `eq.${companyId}`,
        site_key: `eq.${site_key}`,
        subsite_key: `eq.${subsite_key}`,
    });
    const rows = await (0, supabaseMembership_1.restGetRows)(`lightspeed_pos_bills?${params.toString()}`);
    const out = {};
    for (const r of rows || []) {
        const bid = String((_a = r === null || r === void 0 ? void 0 : r.bill_id) !== null && _a !== void 0 ? _a : "").trim();
        if (!bid)
            continue;
        out[bid] = (r === null || r === void 0 ? void 0 : r.payload) && typeof r.payload === "object" ? r.payload : {};
    }
    return out;
}
exports.fetchLightspeedPosBillPayloadMap = fetchLightspeedPosBillPayloadMap;
async function upsertLightspeedPosBill(companyId, site_key, subsite_key, bill) {
    var _a;
    const id = String((_a = bill.id) !== null && _a !== void 0 ? _a : "").trim();
    if (!id)
        return;
    await (0, supabaseMembership_1.restUpsertMerge)("lightspeed_pos_bills", BILLS_PK, {
        company_id: companyId,
        site_key,
        subsite_key,
        bill_id: id,
        payload: bill,
        updated_at: Date.now(),
    });
}
exports.upsertLightspeedPosBill = upsertLightspeedPosBill;
//# sourceMappingURL=lightspeedKSupabaseMirror.js.map