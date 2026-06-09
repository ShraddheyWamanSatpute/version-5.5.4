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
  lightspeed: {
    clientId?: string
    clientSecret?: string
    redirectUri?: string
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
    clientId?: string
    clientSecret?: string
    redirectUri?: string
    webhookSignatureKey?: string
  }
  squareSchedule: {
    tickSecret?: string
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

/** Same value as app `KEY_STRINGS.firebase.projectId` when you set FIREBASE_PROJECT_ID; otherwise parsed from the RTDB service account JSON. */
function resolveFirebaseProjectId(): string {
  const direct = getEnv("FIREBASE_PROJECT_ID")
  if (direct) return direct
  const sa = getEnv("FIREBASE_SERVICE_ACCOUNT_JSON")
  if (sa) {
    try {
      const j = JSON.parse(sa) as { project_id?: string }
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
  lightspeed: {
    clientId: getEnv("LIGHTSPEEDK_CLIENT_ID"),
    clientSecret: getEnv("LIGHTSPEEDK_CLIENT_SECRET"),
    redirectUri: getEnv("LIGHTSPEEDK_REDIRECT_URI"),
  },
  firebaseRtdb: {
    databaseUrl: getEnv("FIREBASE_DATABASE_URL"),
    serviceAccountJson: getEnv("FIREBASE_SERVICE_ACCOUNT_JSON"),
  },
  lightspeedSchedule: {
    tickSecret: getEnv("LIGHTSPEED_K_SCHEDULE_SECRET"),
  },
  square: {
    clientId: getEnv("SQUAREK_APPLICATION_ID") || getEnv("SQUAREK_CLIENT_ID"),
    clientSecret: getEnv("SQUAREK_APPLICATION_SECRET") || getEnv("SQUAREK_CLIENT_SECRET"),
    redirectUri: getEnv("SQUAREK_REDIRECT_URI"),
    webhookSignatureKey: getEnv("SQUARE_WEBHOOK_SIGNATURE_KEY"),
  },
  squareSchedule: {
    tickSecret: getEnv("SQUARE_K_SCHEDULE_SECRET"),
  },
}

