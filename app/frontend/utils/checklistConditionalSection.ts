import type { ChecklistItem, ChecklistSection } from "../../backend/interfaces/Checklist"
import { getYesNoAllowedAnswersForCompletion } from "./checklistYesNoValidation"

export const CHECKLIST_SECTION_TYPE_LOGS = "logs"
export const CHECKLIST_SECTION_TYPE_CONDITIONAL = "conditional"
export const CHECKLIST_SECTION_TYPE_NORMAL = "normal"

export type ChecklistSectionLike = Pick<ChecklistSection, "id" | "sectionType" | "conditionalItemId" | "items">

export const sanitizeChecklistItemId = (id: string) => id.replace(/[.#$\[\]/]/g, "_")

const normalizeSectionType = (sectionType?: string) =>
  String(sectionType || CHECKLIST_SECTION_TYPE_NORMAL).toLowerCase().trim()

export const isLogSection = (section: { sectionType?: string }) =>
  normalizeSectionType(section.sectionType) === CHECKLIST_SECTION_TYPE_LOGS

export const isConditionalSection = (section: {
  sectionType?: string
  conditionalItemId?: string
}) =>
  normalizeSectionType(section.sectionType) === CHECKLIST_SECTION_TYPE_CONDITIONAL ||
  Boolean(String(section.conditionalItemId || "").trim())

export const idsReferToSameChecklistItem = (a: string, b: string) => {
  const left = String(a || "").trim()
  const right = String(b || "").trim()
  if (!left || !right) return false
  if (left === right) return true
  return sanitizeChecklistItemId(left) === sanitizeChecklistItemId(right)
}

export const getConditionalGateItem = (section: ChecklistSectionLike): ChecklistItem | undefined => {
  const items = section.items || []
  if (items.length === 0) return undefined

  const gateId = String(section.conditionalItemId || "").trim()
  if (!gateId) {
    return isConditionalSection(section) ? items[0] : undefined
  }

  return (
    items.find((item) => idsReferToSameChecklistItem(item.id, gateId)) ??
    (isConditionalSection(section) ? items[0] : undefined)
  )
}

/** Sections + items shape varies by storage; normalize before completion UI. */
export const normalizeChecklistSectionsForCompletion = (checklist: {
  sections?: unknown
  items?: ChecklistItem[]
}): ChecklistSectionLike[] => {
  let sections: ChecklistSectionLike[] = []

  const raw = checklist.sections as unknown
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw)
      sections = Array.isArray(parsed) ? parsed : Object.values(parsed || {})
    } catch {
      sections = []
    }
  } else if (Array.isArray(raw)) {
    sections = raw as ChecklistSectionLike[]
  } else if (raw && typeof raw === "object") {
    sections = Object.values(raw as Record<string, ChecklistSectionLike>)
  }

  if (sections.length === 0 && (checklist.items?.length || 0) > 0) {
    sections = [
      {
        id: "default-section",
        title: "Checklist",
        sectionType: CHECKLIST_SECTION_TYPE_NORMAL,
        items: checklist.items || [],
      },
    ]
  }

  return sections.map((section, index) => {
    const items = Array.isArray(section.items) ? section.items : []
    const sectionType = normalizeSectionType(section.sectionType)
    const conditionalItemId = String(section.conditionalItemId || "").trim() || undefined
    const isConditional =
      sectionType === CHECKLIST_SECTION_TYPE_CONDITIONAL || Boolean(conditionalItemId)

    return {
      ...section,
      id: String(section.id || `section-${index}`),
      sectionType: isConditional ? CHECKLIST_SECTION_TYPE_CONDITIONAL : sectionType,
      items,
      conditionalItemId:
        conditionalItemId || (isConditional && items[0] ? items[0].id : undefined),
    }
  })
}

export const isConditionalGateItem = (
  section: ChecklistSectionLike,
  item: ChecklistItem,
): boolean => {
  const gate = getConditionalGateItem(section)
  return gate ? idsReferToSameChecklistItem(item.id, gate.id) : false
}

/** The conditional (gate) item has been answered. */
export const isConditionalGateAnswered = (
  section: ChecklistSectionLike,
  isItemCompleted: (item: ChecklistItem, response?: unknown) => boolean,
  getResponse: (item: ChecklistItem) => unknown,
): boolean => {
  const gate = getConditionalGateItem(section)
  if (!gate) return false
  return isItemCompleted(gate, getResponse(gate))
}

const isYesNoValue = (value: unknown) => ({
  isYes: value === true || value === "yes",
  isNo: value === false || value === "no",
})

/** Passing answer on the conditional item (e.g. Yes on yes_only). */
export const isConditionalGateAnswerCorrect = (
  gate: ChecklistItem,
  response: unknown,
  isItemCompleted: (item: ChecklistItem, response?: unknown) => boolean,
): boolean => {
  if (!isItemCompleted(gate, response)) return false

  if (gate.type === "checkbox" || gate.type === "yesno") {
    const { isYes, isNo } = isYesNoValue((response as { value?: unknown })?.value)
    const allowed = getYesNoAllowedAnswersForCompletion(
      gate.validation as Record<string, unknown> | undefined,
    )
    if (allowed === "yes_only") return isYes
    if (allowed === "no_only") return isNo
    return isYes || isNo
  }

  return true
}

export const isConditionalGateSatisfied = (
  section: ChecklistSectionLike,
  isItemCompleted: (item: ChecklistItem, response?: unknown) => boolean,
  getResponse: (item: ChecklistItem) => unknown,
): boolean => {
  const gate = getConditionalGateItem(section)
  if (!gate) return false
  return isConditionalGateAnswerCorrect(gate, getResponse(gate), isItemCompleted)
}

/**
 * Conditional sections ignore per-item `required` flags.
 * Conditional answered correctly → other items optional.
 * Conditional wrong or not answered → other items must be completed (gate always required).
 */
export const isSectionItemRequiredForSubmit = (
  section: ChecklistSectionLike,
  item: ChecklistItem,
  isItemCompleted: (item: ChecklistItem, response?: unknown) => boolean,
  getResponse: (item: ChecklistItem) => unknown,
): boolean => {
  if (isLogSection(section)) return false
  if (!isConditionalSection(section)) return Boolean(item.required)

  if (isConditionalGateItem(section, item)) {
    return true
  }

  if (isConditionalGateSatisfied(section, isItemCompleted, getResponse)) {
    return false
  }

  return true
}

export const getSectionProgressForConditional = (
  section: ChecklistSectionLike,
  isItemCompleted: (item: ChecklistItem, response?: unknown) => boolean,
  getResponse: (item: ChecklistItem) => unknown,
): { completed: number; total: number; label: string } => {
  const items = section.items || []
  if (items.length === 0) {
    return { completed: 0, total: 0, label: "No items" }
  }

  if (!isConditionalSection(section)) {
    const required = items.filter((item) => item.required)
    const completed = required.filter((item) => isItemCompleted(item, getResponse(item))).length
    return {
      completed,
      total: required.length,
      label: required.length > 0 ? `${completed}/${required.length} completed` : "No required items",
    }
  }

  const gate = getConditionalGateItem(section)
  if (!gate) {
    const completed = items.filter((item) => isItemCompleted(item, getResponse(item))).length
    return {
      completed,
      total: items.length,
      label:
        items.length > 0
          ? `${completed}/${items.length} completed (pick a conditional item)`
          : "No items",
    }
  }

  const gateAnswered = isConditionalGateAnswered(section, isItemCompleted, getResponse)

  if (!gateAnswered) {
    const gateComplete = isItemCompleted(gate, getResponse(gate)) ? 1 : 0
    return {
      completed: gateComplete,
      total: 1,
      label: "Answer the conditional item first",
    }
  }

  if (isConditionalGateSatisfied(section, isItemCompleted, getResponse)) {
    return { completed: 1, total: 1, label: "Conditional met" }
  }

  const completed = items.filter((item) => isItemCompleted(item, getResponse(item))).length
  return {
    completed,
    total: items.length,
    label: `${completed}/${items.length} completed (complete all items when conditional is not met)`,
  }
}

export type ChecklistCompletionProgress = {
  completed: number
  total: number
  percent: number
  isReadyToSubmit: boolean
}

export const getChecklistCompletionProgress = (
  sections: ChecklistSectionLike[],
  isItemCompleted: (item: ChecklistItem, response?: unknown) => boolean,
  getResponse: (item: ChecklistItem) => unknown,
): ChecklistCompletionProgress => {
  let completed = 0
  let total = 0

  for (const section of sections) {
    if (isLogSection(section)) continue

    const items = section.items || []

    if (isConditionalSection(section)) {
      const gate = getConditionalGateItem(section)
      if (!gate) {
        total += items.length
        completed += items.filter((item) => isItemCompleted(item, getResponse(item))).length
        continue
      }

      if (!isConditionalGateAnswered(section, isItemCompleted, getResponse)) {
        total += 1
        completed += isItemCompleted(gate, getResponse(gate)) ? 1 : 0
        continue
      }

      if (isConditionalGateSatisfied(section, isItemCompleted, getResponse)) {
        total += 1
        completed += 1
        continue
      }

      total += items.length
      completed += items.filter((item) => isItemCompleted(item, getResponse(item))).length
      continue
    }

    const required = items.filter((item) => item.required)
    total += required.length
    completed += required.filter((item) => isItemCompleted(item, getResponse(item))).length
  }

  const percent = total > 0 ? Math.round((completed / total) * 100) : 100

  return {
    completed,
    total,
    percent,
    isReadyToSubmit: percent >= 100,
  }
}

/** Conditional gate items never require a reason/explanation field. */
export const isConditionalGateExplanationOptional = (
  section: ChecklistSectionLike,
  item: ChecklistItem,
): boolean => isConditionalSection(section) && isConditionalGateItem(section, item)

/** @deprecated Use isConditionalGateAnswered */
export const isGateItemComplete = isConditionalGateAnswered
