import type { ContentPost, PlatformSettings } from "../../interfaces/Content"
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

export async function getContentSchedule(adminId?: string): Promise<ContentPost[]> {
  const result = await authedAdminDataFetch(`/content/posts${query({ adminId })}`, { method: "GET" })
  return (result?.rows || []) as ContentPost[]
}

export async function addContentPost(postData: any): Promise<string> {
  const result = await authedAdminDataFetch(`/content/posts`, {
    method: "POST",
    body: JSON.stringify({ data: postData }),
  })
  return String(result?.id || "")
}

export async function updateContentPost(postId: string, updates: any): Promise<boolean> {
  await authedAdminDataFetch(`/content/posts/${encodeURIComponent(postId)}`, {
    method: "PATCH",
    body: JSON.stringify({ updates }),
  })
  return true
}

export async function publishContentPost(postId: string, publishedDate?: number): Promise<boolean> {
  await authedAdminDataFetch(`/content/posts/${encodeURIComponent(postId)}`, {
    method: "PATCH",
    body: JSON.stringify({
      updates: {
        status: "published",
        publishedDate: publishedDate || Date.now(),
      },
    }),
  })
  return true
}

export async function deleteContentPost(postId: string): Promise<boolean> {
  await authedAdminDataFetch(`/content/posts/${encodeURIComponent(postId)}`, {
    method: "DELETE",
  })
  return true
}

export async function getPlatformSettings(): Promise<PlatformSettings[]> {
  const result = await authedAdminDataFetch(`/content/platforms`, { method: "GET" })
  return (result?.rows || []) as PlatformSettings[]
}

export async function addPlatformSettings(settingsData: any): Promise<string> {
  const result = await authedAdminDataFetch(`/content/platforms`, {
    method: "POST",
    body: JSON.stringify({ data: settingsData }),
  })
  return String(result?.id || "")
}

export async function updatePlatformSettings(settingsId: string, updates: any): Promise<boolean> {
  await authedAdminDataFetch(`/content/platforms/${encodeURIComponent(settingsId)}`, {
    method: "PATCH",
    body: JSON.stringify({ updates }),
  })
  return true
}
