import { callCallableProxy } from "../services/callableProxy"
import type { HMRCSettings } from "../interfaces/Company"

type SettingsLevel = "company" | "site" | "subsite"

export async function fetchHMRCSettings(
  companyId: string,
  siteId: string | null,
  subsiteId: string | null,
): Promise<{ settings: Partial<HMRCSettings>; foundAt: SettingsLevel | null }> {
  const res = await callCallableProxy("hmrcSettings.fetch", { companyId, siteId, subsiteId })
  return (res?.data || res || { settings: {}, foundAt: null }) as any
}

export async function saveHMRCSettings(
  companyId: string,
  siteId: string | null,
  subsiteId: string | null,
  level: SettingsLevel,
  settings: Partial<HMRCSettings>,
): Promise<void> {
  await callCallableProxy("hmrcSettings.save", { companyId, siteId, subsiteId, level, settings })
}

