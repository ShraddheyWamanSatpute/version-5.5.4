"use strict";
/**
 * Company/site/subsite listing for Cloud Functions via Supabase REST (mirrors Edge adminSupabaseDirectory).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.listAdminIntegrationSubsites = exports.listAdminIntegrationSites = exports.listAdminIntegrationCompanies = void 0;
const supabaseMembership_1 = require("./supabaseMembership");
async function upsertCompaniesFromMembershipTables(ids) {
    const tables = ["company_sites", "company_user_memberships", "company_subsites"];
    for (const table of tables) {
        const rows = await (0, supabaseMembership_1.restGetRows)(`${table}?select=company_id`);
        for (const r of rows || []) {
            const id = String((r === null || r === void 0 ? void 0 : r.company_id) || "").trim();
            if (id)
                ids.add(id);
        }
    }
}
function quoteInClauseToken(id) {
    return `"${String(id).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
/** Union of distinct company IDs known to Postgres, with display names from companies_directory where present. */
async function listAdminIntegrationCompanies() {
    const ids = new Set();
    await upsertCompaniesFromMembershipTables(ids);
    const sorted = [...ids].sort((a, b) => a.localeCompare(b));
    const nameMap = new Map();
    const chunkSize = 150;
    for (let i = 0; i < sorted.length; i += chunkSize) {
        const chunk = sorted.slice(i, i + chunkSize);
        const inClause = `(${chunk.map(quoteInClauseToken).join(",")})`;
        const rows = await (0, supabaseMembership_1.restGetRows)(`companies_directory?select=id,display_name&id=in.${inClause}`);
        for (const r of rows || []) {
            const id = String((r === null || r === void 0 ? void 0 : r.id) || "").trim();
            if (!id)
                continue;
            nameMap.set(id, String((r === null || r === void 0 ? void 0 : r.display_name) || id));
        }
    }
    return sorted.map((id) => ({ id, name: nameMap.get(id) || id }));
}
exports.listAdminIntegrationCompanies = listAdminIntegrationCompanies;
async function listAdminIntegrationSites(companyId) {
    const cid = String(companyId || "").trim();
    if (!cid)
        return [];
    const rows = await (0, supabaseMembership_1.restGetRows)(`company_sites?select=id,payload&company_id=eq.${encodeURIComponent(cid)}`);
    const sites = (rows || []).map((row) => {
        const p = row.payload && typeof row.payload === "object" ? row.payload : {};
        return {
            id: String(row.id),
            name: String(p.name || p.siteName || row.id),
        };
    });
    sites.sort((a, b) => a.name.localeCompare(b.name));
    return sites;
}
exports.listAdminIntegrationSites = listAdminIntegrationSites;
async function listAdminIntegrationSubsites(companyId, siteId) {
    const cid = String(companyId || "").trim();
    const sid = String(siteId || "").trim();
    if (!cid || !sid)
        return [];
    const rows = await (0, supabaseMembership_1.restGetRows)(`company_subsites?select=id,payload&company_id=eq.${encodeURIComponent(cid)}&site_id=eq.${encodeURIComponent(sid)}`);
    const subsites = (rows || []).map((row) => {
        const p = row.payload && typeof row.payload === "object" ? row.payload : {};
        return {
            id: String(row.id),
            name: String(p.name || p.subsiteName || row.id),
        };
    });
    subsites.sort((a, b) => a.name.localeCompare(b.name));
    return subsites;
}
exports.listAdminIntegrationSubsites = listAdminIntegrationSubsites;
//# sourceMappingURL=supabaseDirectory.js.map