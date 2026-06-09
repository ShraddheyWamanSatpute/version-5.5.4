"use strict";
/** Mirror Square K sync data into Postgres (parallel to Lightspeed K mirror). */
Object.defineProperty(exports, "__esModule", { value: true });
exports.fetchSquarePosBillPayloadMap = exports.fetchSquareStockProductMap = void 0;
const supabaseMembership_1 = require("./supabaseMembership");
async function fetchSquareStockProductMap(companyId, site_key, subsite_key) {
    var _a;
    const params = new URLSearchParams({
        select: "product_id,payload",
        company_id: `eq.${companyId}`,
        site_key: `eq.${site_key}`,
        subsite_key: `eq.${subsite_key}`,
    });
    const rows = await (0, supabaseMembership_1.restGetRows)(`square_stock_products?${params.toString()}`);
    const out = {};
    for (const r of rows || []) {
        const pid = String((_a = r === null || r === void 0 ? void 0 : r.product_id) !== null && _a !== void 0 ? _a : "").trim();
        if (!pid)
            continue;
        const pload = (r === null || r === void 0 ? void 0 : r.payload) && typeof r.payload === "object" ? r.payload : {};
        out[pid] = Object.assign(Object.assign({}, pload), { id: pid });
    }
    return out;
}
exports.fetchSquareStockProductMap = fetchSquareStockProductMap;
async function fetchSquarePosBillPayloadMap(companyId, site_key, subsite_key) {
    var _a;
    const params = new URLSearchParams({
        select: "bill_id,payload",
        company_id: `eq.${companyId}`,
        site_key: `eq.${site_key}`,
        subsite_key: `eq.${subsite_key}`,
    });
    const rows = await (0, supabaseMembership_1.restGetRows)(`square_pos_bills?${params.toString()}`);
    const out = {};
    for (const r of rows || []) {
        const bid = String((_a = r === null || r === void 0 ? void 0 : r.bill_id) !== null && _a !== void 0 ? _a : "").trim();
        if (!bid)
            continue;
        out[bid] = (r === null || r === void 0 ? void 0 : r.payload) && typeof r.payload === "object" ? r.payload : {};
    }
    return out;
}
exports.fetchSquarePosBillPayloadMap = fetchSquarePosBillPayloadMap;
//# sourceMappingURL=squareKSupabaseMirror.js.map