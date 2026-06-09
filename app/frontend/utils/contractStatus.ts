import { format } from "date-fns"

export type ContractWorkflowStatus = "draft" | "sent" | "signed"

export function normalizeContractStatus(
  status: string | undefined | null,
  signedDate?: number | null,
): ContractWorkflowStatus {
  if (signedDate) return "signed"
  const raw = String(status || "")
    .trim()
    .toLowerCase()
  if (raw === "signed") return "signed"
  if (raw === "sent" || raw === "pending_signature") return "sent"
  if (raw === "active") return "sent"
  return "draft"
}

export function formatContractStatusLabel(
  status: string | undefined | null,
  signedDate?: number | null,
): string {
  const normalized = normalizeContractStatus(status, signedDate)
  const labels: Record<ContractWorkflowStatus, string> = {
    draft: "Draft",
    sent: "Sent",
    signed: "Signed",
  }
  return labels[normalized]
}

export function getContractStatusChipColor(
  status: string | undefined | null,
  signedDate?: number | null,
): "default" | "warning" | "success" {
  const normalized = normalizeContractStatus(status, signedDate)
  if (normalized === "signed") return "success"
  if (normalized === "sent") return "warning"
  return "default"
}

const SIGNED_FOOTER_STYLE =
  "margin-top:24px;padding-top:16px;border-top:1px solid #ddd"

export function buildSignedContractHtml(bodyHtml: string, signedDate?: number): string {
  const base = String(bodyHtml || "").trim()
  if (!base) return base
  const signedAt =
    signedDate && !Number.isNaN(signedDate)
      ? format(new Date(signedDate), "dd MMM yyyy HH:mm")
      : format(new Date(), "dd MMM yyyy HH:mm")
  return `${base}<div style="${SIGNED_FOOTER_STYLE}"><p><strong>Digitally signed</strong></p><p>${signedAt}</p></div>`
}
