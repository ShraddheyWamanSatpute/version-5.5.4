"use strict";
/** Read `isEnabled` from Supabase `pos_integration_settings` for mirror gating. */
Object.defineProperty(exports, "__esModule", { value: true });
exports.isPosIntegrationEnabled = exports.posIntegrationSettingsRowId = void 0;
const supabaseMembership_1 = require("./supabaseMembership");
function scopeKeys(siteId, subsiteId) {
    const s = String(siteId !== null && siteId !== void 0 ? siteId : "").trim();
    const ss = String(subsiteId !== null && subsiteId !== void 0 ? subsiteId : "").trim();
    return {
        sitePart: s && s !== "default" ? s : "company",
        subsitePart: ss && ss !== "default" ? ss : "none",
    };
}
function posIntegrationSettingsRowId(provider, companyId, siteId, subsiteId) {
    const { sitePart, subsitePart } = scopeKeys(siteId, subsiteId);
    return `${provider}:${String(companyId).trim()}:${sitePart}:${subsitePart}`;
}
exports.posIntegrationSettingsRowId = posIntegrationSettingsRowId;
async function isPosIntegrationEnabled(provider, companyId, siteId, subsiteId) {
    var _a;
    const rowId = posIntegrationSettingsRowId(provider, companyId, siteId, subsiteId);
    const rows = await (0, supabaseMembership_1.restGetRows)(`pos_integration_settings?id=eq.${encodeURIComponent(rowId)}&select=value`);
    const v = (_a = rows === null || rows === void 0 ? void 0 : rows[0]) === null || _a === void 0 ? void 0 : _a.value;
    if (!v || typeof v !== "object" || Array.isArray(v))
        return false;
    return v.isEnabled === true;
}
exports.isPosIntegrationEnabled = isPosIntegrationEnabled;
//# sourceMappingURL=posIntegrationEnabled.js.map