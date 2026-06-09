import { HttpsError } from "firebase-functions/v2/https"
import { decryptString, encryptString, isEncryptedValue } from "./hrCrypto"
import type { HMRCLevel } from "./hmrcPaths"
import { resolveHmcrConfiguration } from "./hmrcPostgresStore"

export type { HMRCLevel } from "./hmrcPaths"
export { getHMRCSecretsPath, getHMRCSettingsPath } from "./hmrcPaths"

/** Prefer Postgres row, then legacy RTDB hmrcSettings path existence. */
export async function findHMRCLevel(
  companyId: string,
  siteId?: string | null,
  subsiteId?: string | null,
): Promise<HMRCLevel | null> {
  const r = await resolveHmcrConfiguration(companyId, siteId, subsiteId)
  return r?.level ?? null
}

export function getHMRCEncryptionKey(): string {
  const key = String(process.env.HMRC_ENCRYPTION_KEY || "").trim()
  if (!key || key.length < 32) {
    throw new HttpsError("failed-precondition", "Missing HMRC_ENCRYPTION_KEY (min 32 chars)")
  }
  return key
}

export function encryptSecret(value: string, key: string): string {
  if (!value) return value
  if (isEncryptedValue(value)) return value
  return encryptString(value, key)
}

export function decryptSecret(value: string | undefined | null, key: string): string | undefined {
  if (!value) return undefined
  if (!isEncryptedValue(value)) return value
  return decryptString(value, key)
}
