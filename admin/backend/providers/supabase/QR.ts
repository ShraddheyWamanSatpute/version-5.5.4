import type { GenericQR, Lead, PersonalQR } from "../../interfaces/QR"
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

export async function addPersonalQR(qrData: any): Promise<string> {
  const result = await authedAdminDataFetch(`/qr/personal`, {
    method: "POST",
    body: JSON.stringify({ data: qrData }),
  })
  return String(result?.id || "")
}

export async function getPersonalQRs(adminId: string): Promise<PersonalQR[]> {
  const result = await authedAdminDataFetch(`/qr/personal${query({ adminId })}`, { method: "GET" })
  return (result?.rows || []) as PersonalQR[]
}

export async function getPersonalQRByUrl(url: string): Promise<PersonalQR | null> {
  const result = await authedAdminDataFetch(`/qr/personal`, { method: "GET" })
  const rows = (result?.rows || []) as PersonalQR[]
  const baseUrl = url.split("?")[0]
  return rows.find((row) => row.landingPageUrl === url || row.landingPageUrl === baseUrl) || null
}

export async function updatePersonalQR(qrId: string, updates: any): Promise<boolean> {
  await authedAdminDataFetch(`/qr/personal/${encodeURIComponent(qrId)}`, {
    method: "PATCH",
    body: JSON.stringify({ updates }),
  })
  return true
}

export async function incrementQRScans(qrId: string, isPersonal = true): Promise<boolean> {
  const entity = isPersonal ? "personal" : "generic"
  const result = await authedAdminDataFetch(`/qr/${entity}/${encodeURIComponent(qrId)}`, { method: "GET" })
  const current = result?.row || null
  if (!current) return false
  await authedAdminDataFetch(`/qr/${entity}/${encodeURIComponent(qrId)}`, {
    method: "PATCH",
    body: JSON.stringify({ updates: { scans: Number(current.scans || 0) + 1 } }),
  })
  return true
}

export async function addGenericQR(qrData: any): Promise<string> {
  const result = await authedAdminDataFetch(`/qr/generic`, {
    method: "POST",
    body: JSON.stringify({ data: qrData }),
  })
  return String(result?.id || "")
}

export async function getGenericQRs(adminId: string): Promise<GenericQR[]> {
  const result = await authedAdminDataFetch(`/qr/generic${query({ adminId })}`, { method: "GET" })
  return (result?.rows || []) as GenericQR[]
}

export async function addLead(leadData: any): Promise<string> {
  const result = await authedAdminDataFetch(`/qr/leads`, {
    method: "POST",
    body: JSON.stringify({ data: leadData }),
  })
  return String(result?.id || "")
}

export async function getLeads(adminId?: string): Promise<Lead[]> {
  const result = await authedAdminDataFetch(`/qr/leads${query({ adminId })}`, { method: "GET" })
  return (result?.rows || []) as Lead[]
}
