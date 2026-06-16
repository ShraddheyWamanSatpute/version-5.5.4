import { parseJsonSecret } from "./jsonSecret.ts"

export type EdgeServerKeys = {
  supabase: {
    url: string
    serviceRoleKey: string
  }
  firebase: {
    projectId: string
  }
  secrets: {
    masterKey: string
  }
  ai: {
    geminiApiKey?: string
    geminiModel: string
  }
  webPush: {
    vapidPrivateJwk?: string
    adminContact?: string
  }
  firebaseRtdb: {
    databaseUrl?: string
    /** JSON key for service account (RTDB + optional user profile reads). */
    serviceAccountJson?: string
  }
  lightspeedSchedule: {
    /** Shared secret for `op=schedule-tick` (call from pg_cron or external cron). */
    tickSecret?: string
  }
  square: {
    webhookSignatureKey?: string
    webhookNotificationUrl?: string
  }
  squareSchedule: {
    tickSecret?: string
  }
  stripeTerminal: {
    /** Shared secret that allows trusted POS Hub instances to resolve encrypted Stripe credentials. */
    resolveSecret?: string
  }
}

// Supabase Edge Functions run on Deno; this keeps TS tooling happy in the repo.
declare const Deno: {
  env: {
    get(name: string): string | undefined
  }
}

export function getEnv(name: string): string | undefined {
  const v = (Deno.env.get(name) || "").trim()
  return v ? v : undefined
}

export function requireEnv(name: string): string {
  const v = getEnv(name)
  if (!v) throw new Error(`Missing ${name}`)
  return v
}

/** Hosted Supabase Edge injects `SUPABASE_SERVICE_ROLE_KEY`; CLI secrets often use `SB_SERVICE_ROLE_KEY` (SUPABASE_* blocked). */
function resolveServiceRoleKey(): string {
  const k = getEnv("SB_SERVICE_ROLE_KEY") || getEnv("SUPABASE_SERVICE_ROLE_KEY")
  if (!k) {
    throw new Error(
      "Missing service role JWT: set SB_SERVICE_ROLE_KEY via `supabase secrets set`, or use hosted Edge (SUPABASE_SERVICE_ROLE_KEY is injected automatically).",
    )
  }
  return k
}

/** Prefer base64 secret (reliable on Windows uploads); fall back to raw JSON. */
function resolveFirebaseServiceAccountJson(): string | undefined {
  const b64 = getEnv("FIREBASE_SERVICE_ACCOUNT_JSON_BASE64")
  if (b64) {
    try {
      return atob(b64.trim())
    } catch {
      // fall through to raw
    }
  }
  return getEnv("FIREBASE_SERVICE_ACCOUNT_JSON")
}

function resolveFirebaseProjectId(): string {
  const direct = getEnv("FIREBASE_PROJECT_ID")
  if (direct) return direct
  const sa = resolveFirebaseServiceAccountJson()
  if (sa) {
    try {
      const j = parseJsonSecret<{ project_id?: string }>(sa, "FIREBASE_SERVICE_ACCOUNT_JSON")
      const pid = String(j?.project_id || "").trim()
      if (pid) return pid
    } catch {
      // ignore invalid JSON
    }
  }
  throw new Error(
    "Missing FIREBASE_PROJECT_ID: set it explicitly, or ensure FIREBASE_SERVICE_ACCOUNT_JSON contains project_id (same JSON as Firebase Admin uses).",
  )
}

export const SERVER_KEYS: EdgeServerKeys = {
  supabase: {
    // SUPABASE_URL is provided automatically in Edge Functions.
    url: requireEnv("SUPABASE_URL").replace(/\/+$/, ""),
    serviceRoleKey: resolveServiceRoleKey(),
  },
  firebase: {
    projectId: resolveFirebaseProjectId(),
  },
  secrets: {
    masterKey: requireEnv("EDGE_SECRETS_MASTER_KEY"),
  },
  ai: {
    // Support either env var name.
    geminiApiKey: getEnv("GEMINI_API_KEY") || getEnv("GOOGLE_API_KEY"),
    geminiModel: getEnv("GEMINI_MODEL") || "gemini-2.5-flash",
  },
  webPush: {
    vapidPrivateJwk: getEnv("WEB_PUSH_VAPID_PRIVATE_JWK"),
    adminContact: getEnv("WEB_PUSH_ADMIN_CONTACT"),
  },
  firebaseRtdb: {
    databaseUrl: getEnv("FIREBASE_DATABASE_URL"),
    serviceAccountJson: resolveFirebaseServiceAccountJson(),
  },
  lightspeedSchedule: {
    tickSecret: getEnv("LIGHTSPEED_K_SCHEDULE_SECRET"),
  },
  square: {
    webhookSignatureKey: getEnv("SQUARE_WEBHOOK_SIGNATURE_KEY"),
    webhookNotificationUrl: getEnv("SQUARE_WEBHOOK_NOTIFICATION_URL"),
  },
  squareSchedule: {
    tickSecret: getEnv("SQUARE_K_SCHEDULE_SECRET"),
  },
  stripeTerminal: {
    resolveSecret: getEnv("STRIPE_TERMINAL_RESOLVE_SECRET"),
  },
}
