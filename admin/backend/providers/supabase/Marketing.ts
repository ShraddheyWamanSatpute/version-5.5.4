import type { MarketingEvent } from "../../interfaces/Marketing"
import { authedAdminDataFetch } from "./http"

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue
    search.set(key, String(value))
  }
  const suffix = search.toString()
  return suffix ? `?${suffix}` : ""
}

export async function getMarketingEvents(adminId?: string): Promise<MarketingEvent[]> {
  const result = await authedAdminDataFetch(`/marketing/events${query({ adminId })}`, { method: "GET" })
  return (result?.rows || []) as MarketingEvent[]
}

export async function addMarketingEvent(eventData: any): Promise<string> {
  const result = await authedAdminDataFetch(`/marketing/events`, {
    method: "POST",
    body: JSON.stringify({ data: eventData }),
  })
  return String(result?.id || "")
}

export async function updateMarketingEvent(eventId: string, updates: any): Promise<boolean> {
  await authedAdminDataFetch(`/marketing/events/${encodeURIComponent(eventId)}`, {
    method: "PATCH",
    body: JSON.stringify({ updates }),
  })
  return true
}

export async function deleteMarketingEvent(eventId: string): Promise<boolean> {
  await authedAdminDataFetch(`/marketing/events/${encodeURIComponent(eventId)}`, {
    method: "DELETE",
  })
  return true
}
