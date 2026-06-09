import type { AdminProfile } from "../../interfaces/AdminProfile"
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

export async function getAdminProfile(uid: string): Promise<AdminProfile | null> {
  const result = await authedAdminDataFetch(`/profile${query({ uid })}`, { method: "GET" })
  return (result?.row || null) as AdminProfile | null
}

export async function setAdminProfile(profile: AdminProfile): Promise<boolean> {
  await authedAdminDataFetch(`/profile/${encodeURIComponent(profile.uid)}`, {
    method: "PUT",
    body: JSON.stringify({ profile }),
  })
  return true
}

export async function updateAdminProfile(
  uid: string,
  updates: Partial<AdminProfile>,
): Promise<boolean> {
  await authedAdminDataFetch(`/profile/${encodeURIComponent(uid)}`, {
    method: "PATCH",
    body: JSON.stringify({ updates }),
  })
  return true
}

export async function deleteAdminProfile(uid: string): Promise<boolean> {
  await authedAdminDataFetch(`/profile/${encodeURIComponent(uid)}`, {
    method: "DELETE",
  })
  return true
}
