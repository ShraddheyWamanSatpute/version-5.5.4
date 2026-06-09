export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'temporary'

const EMPLOYMENT_TYPE_VALUES: EmploymentType[] = ['full_time', 'part_time', 'contract', 'temporary']

/** Maps legacy / display employment types (e.g. "Contract", "Full Time") to select values. */
export function normalizeEmploymentType(value: string | undefined | null): EmploymentType {
  if (!value) return 'full_time'
  const key = String(value).trim().toLowerCase().replace(/[\s-]+/g, '_')
  if (key === 'fulltime' || key === 'full_time') return 'full_time'
  if (key === 'parttime' || key === 'part_time') return 'part_time'
  if (key === 'contract') return 'contract'
  if (key === 'temporary' || key === 'temp') return 'temporary'
  if (EMPLOYMENT_TYPE_VALUES.includes(key as EmploymentType)) return key as EmploymentType
  return 'full_time'
}

/** Display label: full_time / full-time → Full Time */
export function formatEmploymentTypeLabel(value: string | undefined | null): string {
  const raw = String(value ?? '').trim()
  if (!raw) return 'Not specified'
  return raw
    .replace(/[_-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ')
}

/** Ensures MUI Select sort value is always one of the provided options (avoids out-of-range warnings). */
export function coerceSortValue(
  sortValue: string | undefined,
  sortOptions: { value: string }[],
  fallback?: string,
): string {
  if (!sortOptions.length) return sortValue ?? ''
  if (sortValue && sortOptions.some((o) => o.value === sortValue)) return sortValue
  return fallback ?? sortOptions[0].value
}

/** Blur focused control before opening a modal so MUI does not leave focus under aria-hidden #root. */
export function blurActiveElementBeforeModal(): void {
  try {
    const active = document.activeElement as HTMLElement | null
    if (!active || active === document.body) return
    if (active.closest('.MuiModal-root, .MuiDialog-root, [role="dialog"]')) return
    active.blur()
    if (document.activeElement === active) {
      document.body.setAttribute('tabindex', '-1')
      document.body.focus({ preventScroll: true })
      document.body.removeAttribute('tabindex')
    }
  } catch {
    // ignore
  }
}
