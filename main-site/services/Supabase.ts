import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { APP_KEYS } from "../../app/backend/config/keys"

let _client: SupabaseClient | null = null

export function siteSupabase(): SupabaseClient {
  if (_client) return _client
  const url = String((APP_KEYS as any)?.supabase?.url || "")
  const anonKey = String((APP_KEYS as any)?.supabase?.anonKey || "")
  if (!url || !anonKey) {
    throw new Error("Missing Supabase keys (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)")
  }
  _client = createClient(url, anonKey)
  return _client
}

