/**
 * Supabase Service
 * Provides Supabase client and authentication helpers
 */

import { createClient } from '@supabase/supabase-js'
import { APP_KEYS } from '../config/keys'

// Get Supabase configuration
const supabaseUrl = APP_KEYS.supabase.url
const supabaseAnonKey = APP_KEYS.supabase.anonKey

// Create Supabase client
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    storageKey: "sb-app-auth-token",
  },
})

// Export auth helpers
export const supabaseAuth = supabase.auth
