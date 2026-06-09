export type YesNoAllowedAnswers = "yes_only" | "no_only" | "both"

/** Used in checklist builder — new Yes/No items store `yes_only` explicitly. */
export function getYesNoAllowedAnswers(validation?: Record<string, unknown>): YesNoAllowedAnswers {
  const allowed = validation?.allowedAnswers
  if (allowed === "yes_only" || allowed === "no_only" || allowed === "both") {
    return allowed
  }
  return "both"
}

/** Legacy checklists without allowedAnswers used "both" as the implicit default. */
export function getYesNoAllowedAnswersForCompletion(
  validation?: Record<string, unknown>,
): YesNoAllowedAnswers {
  const allowed = validation?.allowedAnswers
  if (allowed === "yes_only" || allowed === "no_only" || allowed === "both") {
    return allowed
  }
  return "both"
}

export function yesNoAnswerRequiresExplanation(
  validation: Record<string, unknown> | undefined,
  value: unknown,
): boolean {
  const isYes = value === true || value === "yes"
  const isNo = value === false || value === "no"
  if (!isYes && !isNo) return false

  const allowed = getYesNoAllowedAnswersForCompletion(validation)

  if (allowed === "yes_only") return isNo
  if (allowed === "no_only") return isYes
  if (allowed === "both") return false

  return (
    (isNo && Boolean(validation?.requireExplanationWhenNo)) ||
    (isYes && Boolean(validation?.requireExplanationWhenYes))
  )
}

export function applyYesNoAllowedAnswers(
  validation: Record<string, unknown> | undefined,
  mode: YesNoAllowedAnswers,
): Record<string, unknown> {
  const base = { ...(validation || {}) }
  base.allowedAnswers = mode
  delete base.requireExplanationWhenNo
  delete base.requireExplanationWhenYes
  return base
}
