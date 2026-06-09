import { siteSupabase } from "../services/Supabase"

export interface SocialMediaSettings {
  facebook: string
  twitter: string
  linkedin: string
  instagram: string
}

export interface CompanySettings {
  email: string
  phone: string
  address: string
  companyName: string
  website: string
}

export interface AppSettings {
  socialMedia: SocialMediaSettings
  company: CompanySettings
  updatedAt: Date
}

const SETTINGS_DOC_ID = "app-settings"

const shouldUseDefaultSettings = (error: any) => {
  const errorMessage = String(error?.message || "").toLowerCase()
  const errorCode = String(error?.code || "").toLowerCase()
  return (
    errorMessage.includes("not available") ||
    errorMessage.includes("firestore") ||
    errorMessage.includes("insufficient permissions") ||
    errorMessage.includes("missing or insufficient permissions") ||
    errorCode.includes("permission-denied")
  )
}

// Get settings from database
export const getSettings = async (): Promise<AppSettings | null> => {
  try {
    const sb = siteSupabase()
    const { data, error } = await sb.from("site_settings").select("value, updated_at").eq("id", SETTINGS_DOC_ID).maybeSingle()
    if (error) throw error
    if (!data) return null
    const v = (data as any).value || {}
    return { ...(v as any), updatedAt: new Date(Number((data as any).updated_at || Date.now())) } as AppSettings
  } catch (error: any) {
    console.error("Error fetching settings:", error)
    return null
  }
}

// Save settings to database
export const saveSettings = async (settings: Partial<AppSettings>): Promise<boolean> => {
  try {
    const sb = siteSupabase()
    const now = Date.now()
    // Merge with existing
    const current = (await getSettings()) || ({} as any)
    const next = { ...(current as any), ...(settings as any), updatedAt: new Date(now) }
    const { error } = await sb.from("site_settings").upsert(
      { id: SETTINGS_DOC_ID, value: next, updated_at: now },
      { onConflict: "id" },
    )
    if (error) throw error
    return true
  } catch (error: any) {
    console.error("Error saving settings:", error)
    return false
  }
}

// Save social media settings
export const saveSocialMediaSettings = async (socialMedia: SocialMediaSettings): Promise<boolean> => {
  return saveSettings({ socialMedia })
}

// Save company settings
export const saveCompanySettings = async (company: CompanySettings): Promise<boolean> => {
  return saveSettings({ company })
}

// Listen to settings changes in real-time
export const subscribeToSettings = (callback: (settings: AppSettings | null) => void) => {
  try {
    const sb = siteSupabase()
    let unsubscribed = false

    const load = () => {
      getSettings()
        .then((s) => {
          if (!unsubscribed) callback(s)
        })
        .catch(() => {
          if (!unsubscribed) callback(null)
        })
    }

    load()

    const channel = sb
      .channel("site:settings")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "site_settings", filter: `id=eq.${SETTINGS_DOC_ID}` },
        () => load(),
      )
      .subscribe()

    return () => {
      unsubscribed = true
      sb.removeChannel(channel)
    }
  } catch (error: any) {
    console.error("Error setting up settings subscription:", error)
    callback(null)
    return () => {} // Return no-op unsubscribe function
  }
}

// Default settings
export const getDefaultSettings = (): AppSettings => ({
  socialMedia: {
    facebook: "https://facebook.com/onestopsolutions",
    twitter: "https://twitter.com/onestopsolutions",
    linkedin: "https://linkedin.com/company/onestopsolutions",
    instagram: "https://instagram.com/onestopsolutions",
  },
  company: {
    email: "hello@1stop-solutions.com",
    phone: "+1 (555) 123-4567",
    address: "123 Business Ave, Suite 100, City, State 12345",
    companyName: "One-Stop Solutions",
    website: "https://1stop-solutions.com",
  },
  updatedAt: new Date(),
})
