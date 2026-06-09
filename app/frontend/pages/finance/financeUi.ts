import type { SxProps, Theme } from "@mui/material/styles"

export const financeTableHeaderCellSx: SxProps<Theme> = {
  padding: "16px 16px",
  textAlign: "center !important",
  userSelect: "none",
  whiteSpace: "nowrap",
}

export const financeTableCellSx: SxProps<Theme> = {
  verticalAlign: "middle",
}

export const financeClickableRowSx: SxProps<Theme> = {
  cursor: "pointer",
  "& > td": { paddingTop: 1, paddingBottom: 1 },
}

export function formatUkDate(value?: string | number | Date | null): string {
  if (!value) return "-"
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return "-"
  return date.toLocaleDateString("en-GB")
}

export function formatPascalCase(value?: string | number | null): string {
  if (value == null || value === "") return "-"
  return String(value)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ")
}

export function formatCurrency(value?: number | null, currency = "GBP"): string {
  const amount = Number(value || 0)
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

export function dateStringToDate(value?: string | null): Date | null {
  if (!value) return null
  const [year, month, day] = value.split("-").map(Number)
  if (!year || !month || !day) return null
  const date = new Date(year, month - 1, day)
  return Number.isNaN(date.getTime()) ? null : date
}

export function dateToDateString(value: Date | null): string {
  if (!value || Number.isNaN(value.getTime())) return ""
  const year = value.getFullYear()
  const month = String(value.getMonth() + 1).padStart(2, "0")
  const day = String(value.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export function numberFieldValue(value?: number | string | null): number | string {
  if (value === "" || value == null) return ""
  const numeric = typeof value === "number" ? value : Number(value)
  return numeric === 0 || Number.isNaN(numeric) ? "" : value
}

export function blankNumberValue(value: string, fallback = 0): number {
  if (value === "") return fallback
  const numeric = Number(value)
  return Number.isNaN(numeric) ? fallback : numeric
}
