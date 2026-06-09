import type { Warning } from "../../backend/interfaces/HRs"

export type WarningFormType = "verbal" | "written" | "final" | "disciplinary_action"
export type WarningFormCategory =
  | "attendance"
  | "performance"
  | "conduct"
  | "safety"
  | "policy_violation"
  | "other"
export type WarningFormSeverity = "minor" | "moderate" | "serious" | "severe"
export type WarningFormStatus = "active" | "resolved" | "escalated" | "dismissed"

export type WarningFormRecord = {
  id?: string
  employeeId: string
  issuedBy: string
  type: WarningFormType
  category: WarningFormCategory
  severity: WarningFormSeverity
  title: string
  description: string
  incidentDate: Date
  issuedDate: Date
  witnessIds: string[]
  actionTaken: string
  expectedImprovement: string
  followUpDate?: Date
  followUpNotes?: string
  employeeResponse?: string
  employeeAcknowledged: boolean
  acknowledgedDate?: Date
  status: WarningFormStatus
  escalationLevel: number
  previousWarnings: string[]
  createdAt: Date
  updatedAt: Date
}

export function parseWarningDate(value: unknown, fallback?: Date): Date | undefined {
  if (value == null || value === "") return fallback
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? fallback : value
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    const d = new Date(value)
    return Number.isNaN(d.getTime()) ? fallback : d
  }
  if (typeof value === "string") {
    const trimmed = value.trim()
    if (!trimmed) return fallback
    if (/^\d+$/.test(trimmed)) {
      const d = new Date(Number(trimmed))
      if (!Number.isNaN(d.getTime())) return d
    }
    const d = new Date(trimmed)
    return Number.isNaN(d.getTime()) ? fallback : d
  }
  return fallback
}

function parseNotesField(notes: string | undefined, label: string): string {
  if (!notes) return ""
  const prefix = `${label}:`
  const line = notes.split("\n").find((row) => row.trim().toLowerCase().startsWith(prefix.toLowerCase()))
  if (!line) return ""
  const idx = line.indexOf(":")
  return idx >= 0 ? line.slice(idx + 1).trim() : ""
}

function parseIncidentDateFromNotes(notes?: string): Date | undefined {
  const raw = parseNotesField(notes, "Incident")
  if (!raw) return undefined
  return parseWarningDate(raw)
}

function mapTypeToForm(value: unknown): WarningFormType {
  const t = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
  if (t === "suspension" || t === "disciplinary_action" || t === "disciplinary") return "disciplinary_action"
  if (t === "written") return "written"
  if (t === "final") return "final"
  return "verbal"
}

function mapCategoryToForm(value: unknown): WarningFormCategory {
  const c = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
  if (c === "attendance") return "attendance"
  if (c === "performance") return "performance"
  if (c === "conduct") return "conduct"
  if (c === "safety") return "safety"
  if (c === "policy_violation" || c === "policy") return "policy_violation"
  return "other"
}

function mapSeverityToForm(value: unknown): WarningFormSeverity {
  const s = String(value || "").trim().toLowerCase()
  if (s === "minor" || s === "low") return "minor"
  if (s === "moderate" || s === "medium") return "moderate"
  if (s === "serious" || s === "high") return "serious"
  if (s === "severe" || s === "critical") return "severe"
  return "minor"
}

function mapStatusToForm(value: unknown): WarningFormStatus {
  const s = String(value || "").trim().toLowerCase()
  if (s === "resolved") return "resolved"
  if (s === "escalated") return "escalated"
  if (s === "dismissed") return "dismissed"
  if (s === "expired") return "resolved"
  return "active"
}

function escalationFromType(type: WarningFormType): number {
  switch (type) {
    case "verbal":
      return 1
    case "written":
      return 2
    case "final":
      return 3
    case "disciplinary_action":
      return 4
    default:
      return 1
  }
}

/** Normalise backend Warning, list row, or partial form payload into form state. */
export function mapToWarningFormRecord(source: unknown): WarningFormRecord | null {
  if (!source || typeof source !== "object") return null
  const w = source as Record<string, unknown>
  const notes = String(w.notes || w.resolutionNotes || "")

  const now = new Date()
  const issuedDate =
    parseWarningDate(w.issuedDate) ??
    parseWarningDate(w.dateIssued) ??
    parseWarningDate(w.createdAt) ??
    now
  const incidentDate =
    parseWarningDate(w.incidentDate) ?? parseIncidentDateFromNotes(notes) ?? issuedDate
  const followUpDate =
    parseWarningDate(w.followUpDate) ?? parseWarningDate(w.expiryDate) ?? undefined
  const acknowledgedDate =
    parseWarningDate(w.acknowledgedDate) ??
    parseWarningDate((w.acknowledgement as { date?: unknown } | undefined)?.date)

  const type = mapTypeToForm(w.type)
  const categoryFromNotes = parseNotesField(notes, "Category")
  const severityFromNotes = parseNotesField(notes, "Severity")
  const ack =
    w.employeeAcknowledged === true ||
    (w.acknowledgement as { acknowledged?: boolean } | undefined)?.acknowledged === true

  return {
    id: w.id ? String(w.id) : undefined,
    employeeId: String(w.employeeId || ""),
    issuedBy: String(w.issuedBy || ""),
    type,
    category: mapCategoryToForm(w.category || categoryFromNotes),
    severity: mapSeverityToForm(w.severity || severityFromNotes),
    title: String(w.title || w.reason || "").trim() || "Warning",
    description: String(w.description || ""),
    incidentDate,
    issuedDate,
    witnessIds: Array.isArray(w.witnessIds)
      ? (w.witnessIds as string[])
      : Array.isArray(w.witnesses)
        ? (w.witnesses as string[])
        : [],
    actionTaken: String(w.actionTaken || w.consequences || parseNotesField(notes, "Action taken") || ""),
    expectedImprovement: String(
      w.expectedImprovement || w.improvementPlan || parseNotesField(notes, "Expected improvement") || "",
    ),
    followUpDate,
    followUpNotes: String(w.followUpNotes || parseNotesField(notes, "Follow-up notes") || ""),
    employeeResponse: String(w.employeeResponse || parseNotesField(notes, "Employee response") || ""),
    employeeAcknowledged: ack,
    acknowledgedDate: ack ? acknowledgedDate ?? issuedDate : undefined,
    status: mapStatusToForm(w.status),
    escalationLevel: Number(w.escalationLevel) || escalationFromType(type),
    previousWarnings: Array.isArray(w.previousWarnings) ? (w.previousWarnings as string[]) : [],
    createdAt: parseWarningDate(w.createdAt, now) ?? now,
    updatedAt: parseWarningDate(w.updatedAt, now) ?? now,
  }
}

export function mapWarningFormToBackendPayload(
  formData: WarningFormRecord,
  options?: { existingCreatedAt?: unknown; warningId?: string },
): Partial<Warning> & Record<string, unknown> {
  const now = Date.now()
  const issuedDateMs = parseWarningDate(formData.issuedDate)?.getTime() ?? now
  const incidentDateMs = parseWarningDate(formData.incidentDate)?.getTime() ?? issuedDateMs
  const followUpMs = parseWarningDate(formData.followUpDate)?.getTime()

  const payload: Partial<Warning> & Record<string, unknown> = {
    employeeId: formData.employeeId,
    issuedBy: formData.issuedBy,
    issuedDate: issuedDateMs,
    type: formData.type === "disciplinary_action" ? "suspension" : formData.type,
    reason: formData.title.trim() || "Warning",
    description: formData.description || "",
    status:
      formData.status === "dismissed"
        ? "resolved"
        : formData.status === "escalated"
          ? "active"
          : formData.status === "resolved"
            ? "resolved"
            : "active",
    witnesses: formData.witnessIds?.length ? formData.witnessIds : undefined,
    consequences: formData.actionTaken || undefined,
    improvementPlan: formData.expectedImprovement || undefined,
    notes: [
      formData.category ? `Category: ${formData.category}` : null,
      formData.severity ? `Severity: ${formData.severity}` : null,
      formData.actionTaken ? `Action taken: ${formData.actionTaken}` : null,
      formData.expectedImprovement ? `Expected improvement: ${formData.expectedImprovement}` : null,
      formData.employeeResponse ? `Employee response: ${formData.employeeResponse}` : null,
      incidentDateMs ? `Incident: ${new Date(incidentDateMs).toISOString()}` : null,
      formData.followUpNotes ? `Follow-up notes: ${formData.followUpNotes}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
    createdAt: parseWarningDate(options?.existingCreatedAt)?.getTime() ?? now,
    updatedAt: now,
  }

  if (followUpMs && Number.isFinite(followUpMs)) {
    payload.expiryDate = followUpMs
  }

  if (formData.employeeAcknowledged) {
    payload.acknowledgement = {
      acknowledged: true,
      date: parseWarningDate(formData.acknowledgedDate)?.getTime() ?? now,
    }
  }

  Object.keys(payload).forEach((k) => {
    if (payload[k as keyof typeof payload] === undefined) {
      delete payload[k]
    }
  })

  return payload
}
