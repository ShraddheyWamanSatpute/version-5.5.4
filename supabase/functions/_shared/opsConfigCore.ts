import { rtdbGetJson, rtdbPutJson } from "./firebaseRtdbRest.ts";
import { getEnv, SERVER_KEYS } from "./serverKeys.ts";

const CONFIG_PATH = "admin/ops/config";

export type OpsConfig = {
  devBaseUrl?: string;
  prodBaseUrl?: string;
  updatedAt?: number;
  updatedBy?: { uid?: string; email?: string | null };
};

function rtdbOpts() {
  const databaseUrl = SERVER_KEYS.firebaseRtdb.databaseUrl;
  const serviceAccountJson = SERVER_KEYS.firebaseRtdb.serviceAccountJson;
  if (!databaseUrl || !serviceAccountJson) {
    throw new Error(
      "Missing FIREBASE_DATABASE_URL or FIREBASE_SERVICE_ACCOUNT_JSON for ops config",
    );
  }
  return { databaseUrl, serviceAccountJson };
}

const BLOCKED_BASE_HOSTS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "yahoo.com",
  "icloud.com",
  "live.com",
]);

function safeUrl(maybeUrl: unknown): string | null {
  const raw = String(maybeUrl ?? "").trim();
  if (!raw || raw.includes("@")) return null;
  try {
    const u = new URL(raw.includes("://") ? raw : `https://${raw}`);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (u.username || u.password) return null;
    if (BLOCKED_BASE_HOSTS.has(u.hostname.toLowerCase())) return null;
    return u.origin;
  } catch {
    return null;
  }
}

function parseIntEnv(name: string, fallback: number): number {
  const raw = String(getEnv(name) || "").trim();
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

function githubRepoConfig() {
  const owner = String(
    getEnv("GITHUB_OWNER") || getEnv("GITHUB_CI_OWNER") || "",
  ).trim();
  const repo = String(
    getEnv("GITHUB_REPO") || getEnv("GITHUB_CI_REPO") || "",
  ).trim();
  const token = String(
    getEnv("GITHUB_TOKEN") || getEnv("GITHUB_CI_TOKEN") || "",
  ).trim();
  const ref =
    String(getEnv("GITHUB_CI_REF") || getEnv("GITHUB_DEFAULT_REF") || "main")
      .trim() || "main";
  return { owner, repo, token, ref };
}

function joinUrl(base: string | undefined, suffix = ""): string | null {
  const root = safeUrl(base);
  if (!root) return null;
  const path = String(suffix || "").trim();
  if (!path) return root;
  return `${root}${path.startsWith("/") ? path : `/${path}`}`;
}

function firebaseDeployConfig() {
  return {
    dev: {
      projectId:
        String(getEnv("OPS_FIREBASE_PROJECT_DEV") || "stop-test-8025f").trim() ||
        "stop-test-8025f",
      hostingTarget:
        String(getEnv("OPS_FIREBASE_HOSTING_TARGET_DEV") || "dev").trim() ||
        "dev",
      sites: {
        mainSite:
          String(getEnv("OPS_FIREBASE_SITE_DEV_MAIN_SITE") || "stop-test-8025f")
            .trim() || "stop-test-8025f",
        app: String(getEnv("OPS_FIREBASE_SITE_DEV_APP") || "").trim() || null,
        admin:
          String(getEnv("OPS_FIREBASE_SITE_DEV_ADMIN") || "").trim() || null,
        mobile:
          String(getEnv("OPS_FIREBASE_SITE_DEV_MOBILE") || "").trim() || null,
      },
    },
    prod: {
      projectId:
        String(getEnv("OPS_FIREBASE_PROJECT_PROD") || "stop-stock-a22f5")
          .trim() || "stop-stock-a22f5",
      hostingTarget:
        String(getEnv("OPS_FIREBASE_HOSTING_TARGET_PROD") || "prod").trim() ||
        "prod",
      sites: {
        mainSite:
          String(
            getEnv("OPS_FIREBASE_SITE_PROD_MAIN_SITE") || "onestop-f493a",
          ).trim() || "onestop-f493a",
        app: String(getEnv("OPS_FIREBASE_SITE_PROD_APP") || "").trim() || null,
        admin:
          String(getEnv("OPS_FIREBASE_SITE_PROD_ADMIN") || "").trim() || null,
        mobile:
          String(getEnv("OPS_FIREBASE_SITE_PROD_MOBILE") || "").trim() || null,
      },
    },
    functionsRegion:
      String(
        getEnv("OPS_FIREBASE_FUNCTIONS_REGION") ||
          getEnv("FUNCTIONS_REGION") ||
          "us-central1",
      ).trim() || "us-central1",
  };
}

function opsServiceCatalog() {
  return [
    {
      key: "main-site",
      label: "Main Site",
      buildCommand: "build:main-site",
      deployOnly: "hosting",
    },
    {
      key: "app",
      label: "App",
      buildCommand: "build:app",
      deployOnly: "hosting",
    },
    {
      key: "admin",
      label: "Admin",
      buildCommand: "build:admin",
      deployOnly: "hosting",
    },
    {
      key: "mobile",
      label: "Mobile",
      buildCommand: "build:mobile",
      deployOnly: "hosting",
    },
    {
      key: "api",
      label: "API",
      buildCommand: "app/functions build",
      deployOnly: "functions",
    },
    {
      key: "all",
      label: "All",
      buildCommand: "build:all + app/functions build",
      deployOnly: "hosting + functions",
    },
  ];
}

export function buildOpsCatalog(config: OpsConfig) {
  const gh = githubRepoConfig();
  const fb = firebaseDeployConfig();
  const dispatchToken = String(getEnv("GITHUB_CI_TOKEN") || "").trim();
  const dispatchWorkflow = String(getEnv("GITHUB_CI_WORKFLOW") || "").trim();
  const approvalsFallback = parseIntEnv("OPS_APPROVALS_REQUIRED", 1);
  return {
    services: opsServiceCatalog(),
    urls: {
      dev: {
        base: joinUrl(config.devBaseUrl),
        mainSite: joinUrl(config.devBaseUrl),
        app: joinUrl(config.devBaseUrl, "/App"),
        admin: joinUrl(config.devBaseUrl, "/Admin"),
        mobile: joinUrl(config.devBaseUrl, "/Mobile"),
        apiVersion: joinUrl(config.devBaseUrl, "/api/version"),
      },
      prod: {
        base: joinUrl(config.prodBaseUrl),
        mainSite: joinUrl(config.prodBaseUrl),
        app: joinUrl(config.prodBaseUrl, "/App"),
        admin: joinUrl(config.prodBaseUrl, "/Admin"),
        mobile: joinUrl(config.prodBaseUrl, "/Mobile"),
        apiVersion: joinUrl(config.prodBaseUrl, "/api/version"),
      },
    },
    firebase: fb,
    github: {
      owner: gh.owner || null,
      repo: gh.repo || null,
      ref: gh.ref || "main",
      workflow: dispatchWorkflow || null,
      downloadLatestConfigured: Boolean(gh.owner && gh.repo && gh.token),
      dispatchConfigured: Boolean(
        gh.owner && gh.repo && dispatchToken && dispatchWorkflow,
      ),
    },
    ops: {
      executionEnabled:
        String(getEnv("OPS_ENABLE_EXECUTION") || "").trim().toLowerCase() ===
        "true",
      allowSelfApprove:
        String(getEnv("OPS_ALLOW_SELF_APPROVE") || "").trim().toLowerCase() ===
        "true",
      approvalsRequired: {
        dev: parseIntEnv("OPS_APPROVALS_REQUIRED_DEV", approvalsFallback),
        prod: parseIntEnv("OPS_APPROVALS_REQUIRED_PROD", approvalsFallback),
      },
    },
  };
}

export async function readOpsConfig(): Promise<OpsConfig> {
  try {
    const v = (await rtdbGetJson({ ...rtdbOpts(), path: CONFIG_PATH })) as
      | Record<string, unknown>
      | null;
    return {
      devBaseUrl: safeUrl(v?.devBaseUrl) || undefined,
      prodBaseUrl: safeUrl(v?.prodBaseUrl) || undefined,
      updatedAt: typeof v?.updatedAt === "number" ? v.updatedAt : undefined,
      updatedBy: (v?.updatedBy as OpsConfig["updatedBy"]) || undefined,
    };
  } catch {
    return {};
  }
}

export async function writeOpsConfig(
  actor: { uid: string; email?: string },
  body: Record<string, unknown>,
): Promise<OpsConfig> {
  const next = {
    devBaseUrl: safeUrl(body?.devBaseUrl),
    prodBaseUrl: safeUrl(body?.prodBaseUrl),
    updatedAt: Date.now(),
    updatedBy: { uid: actor.uid, email: actor.email || null },
  };
  await rtdbPutJson({ ...rtdbOpts(), path: CONFIG_PATH, body: next });
  return readOpsConfig();
}
