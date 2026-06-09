import type { AppSettings } from "../../interfaces/Settings"
import { authedAdminDataFetch } from "./http"

export async function getSettings(): Promise<AppSettings | null> {
  const result = await authedAdminDataFetch(`/settings`, { method: "GET" })
  return (result?.row || null) as AppSettings | null
}
