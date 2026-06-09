import type { Note } from "../../interfaces/Notes"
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

export async function getNotes(adminId?: string): Promise<Note[]> {
  const result = await authedAdminDataFetch(`/notes${query({ adminId })}`, { method: "GET" })
  return (result?.rows || []) as Note[]
}

export async function addNote(noteData: any): Promise<string> {
  const result = await authedAdminDataFetch(`/notes`, {
    method: "POST",
    body: JSON.stringify({ data: noteData }),
  })
  return String(result?.id || "")
}

export async function updateNote(noteId: string, updates: any): Promise<boolean> {
  await authedAdminDataFetch(`/notes/${encodeURIComponent(noteId)}`, {
    method: "PATCH",
    body: JSON.stringify({ updates }),
  })
  return true
}

export async function deleteNote(noteId: string): Promise<boolean> {
  await authedAdminDataFetch(`/notes/${encodeURIComponent(noteId)}`, {
    method: "DELETE",
  })
  return true
}
