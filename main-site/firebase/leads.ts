import { siteSupabase } from "../services/Supabase"

export interface Lead {
  id?: string
  name: string
  email: string
  phone: string
  restaurantName: string
  message: string
  timestamp?: number
  status: "new" | "contacted" | "converted" | "closed"
}

// Add a new lead
export const addLead = async (leadData: Omit<Lead, "id" | "timestamp" | "status">) => {
  try {
    const sb = siteSupabase()
    const id = `${Date.now()}_${crypto.randomUUID().replace(/-/g, "")}`
    const row = {
      id,
      value: { ...leadData, status: "new", timestamp: Date.now() },
      created_at: Date.now(),
    }
    const { error } = await sb.from("site_leads").insert(row)
    if (error) throw error
    return id
  } catch (error) {
    console.error("Error adding lead:", error)
    throw error
  }
}

// Get all leads
export const getLeads = async (): Promise<Lead[]> => {
  try {
    const sb = siteSupabase()
    const { data, error } = await sb.from("site_leads").select("id, value, created_at").order("created_at", { ascending: false })
    if (error) throw error
    return (data || []).map((r: any) => ({ id: r.id, ...(r.value || {}) })) as Lead[]
  } catch (error) {
    console.error("Error getting leads:", error)
    throw error
  }
}
