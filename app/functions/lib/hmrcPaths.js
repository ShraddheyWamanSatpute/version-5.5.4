"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getHMRCSecretsPath = exports.getHMRCSettingsPath = void 0;
function getHMRCSettingsPath(params) {
    const { companyId, siteId, subsiteId, level } = params;
    if (level === "subsite" && siteId && subsiteId) {
        return `companies/${companyId}/sites/${siteId}/subsites/${subsiteId}/data/company/hmrcSettings`;
    }
    if (level === "site" && siteId) {
        return `companies/${companyId}/sites/${siteId}/data/company/hmrcSettings`;
    }
    return `companies/${companyId}/data/company/hmrcSettings`;
}
exports.getHMRCSettingsPath = getHMRCSettingsPath;
function getHMRCSecretsPath(params) {
    const { companyId, siteId, subsiteId, level } = params;
    if (level === "subsite" && siteId && subsiteId) {
        return `companies/${companyId}/sites/${siteId}/subsites/${subsiteId}/data/company/hmrcSecrets`;
    }
    if (level === "site" && siteId) {
        return `companies/${companyId}/sites/${siteId}/data/company/hmrcSecrets`;
    }
    return `companies/${companyId}/data/company/hmrcSecrets`;
}
exports.getHMRCSecretsPath = getHMRCSecretsPath;
//# sourceMappingURL=hmrcPaths.js.map