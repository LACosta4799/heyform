import { createHash } from 'crypto'

import { applyLogicToFields, fieldValuesToAnswers, flattenFields } from '@heyform-inc/answer-utils'
import { Answer, FieldKindEnum, HiddenFieldAnswer } from '@heyform-inc/shared-types-enums'
import { helper } from '@heyform-inc/utils'

// Never part of a partial response: files and signatures are uploaded on
// submit, and a payment only exists once the form is submitted
const EXCLUDED_KINDS = new Set<string>([
  FieldKindEnum.FILE_UPLOAD,
  FieldKindEnum.SIGNATURE,
  FieldKindEnum.PAYMENT
])

export const PARTIAL_VISIT_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/

// Partial responses accepted from one opening of the form. A respondent sends
// one per answered question, so this only stops a script replaying a token.
export const PARTIAL_RESPONSES_PER_VISIT = 80

/**
 * The valid answers the respondent has given so far, on the route their
 * answers lead to. Questions not answered yet, and values that fail their
 * question's validation, are left out instead of raising an error.
 */
export function partialResponseAnswers(
  form: { fields?: any[]; logics?: any[]; variables?: any[] },
  values: Record<string, any>
): Answer[] {
  const flattenedFields = flattenFields(form.fields, true)
  const { fields } = applyLogicToFields(flattenedFields, form.logics, form.variables, values || {})

  return fieldValuesToAnswers(
    fields.filter(field => !EXCLUDED_KINDS.has(field.kind)),
    values || {},
    true
  ).filter(answer => helper.isValid(answer.value))
}

export function hasAcceptedTerms(answers: Answer[]): boolean {
  return answers.some(answer => answer.kind === FieldKindEnum.LEGAL_TERMS && answer.value === true)
}

// The `event_id` the form page stores with every submission: the same for
// the partial responses and the completed submission of one visit
export function partialVisitId(hiddenFields: HiddenFieldAnswer[]): string | undefined {
  const value = hiddenFields.find(field => field.name === 'event_id')?.value

  return typeof value === 'string' && PARTIAL_VISIT_ID_PATTERN.test(value) ? value : undefined
}

/** Counts the partial responses of each open token, in memory. */
export class PartialResponseLimiter {
  private readonly counts = new Map<string, { count: number; expiresAt: number }>()

  constructor(
    private readonly max = PARTIAL_RESPONSES_PER_VISIT,
    private readonly ttlMs = 24 * 60 * 60_000,
    private readonly maxEntries = 20_000
  ) {}

  /** False once the token has used up its partial responses. */
  take(openToken: string, now = Date.now()): boolean {
    const key = createHash('sha256').update(openToken).digest('base64')
    const entry = this.counts.get(key)

    if (!entry || entry.expiresAt <= now) {
      if (this.counts.size >= this.maxEntries) {
        this.prune(now)
      }

      this.counts.set(key, { count: 1, expiresAt: now + this.ttlMs })
      return true
    }

    if (entry.count >= this.max) {
      return false
    }

    entry.count += 1
    return true
  }

  private prune(now: number) {
    for (const [key, entry] of this.counts) {
      if (entry.expiresAt <= now) {
        this.counts.delete(key)
      }
    }

    // Still full of live visits: drop the oldest ones rather than grow without bound
    for (const key of this.counts.keys()) {
      if (this.counts.size < this.maxEntries) {
        break
      }

      this.counts.delete(key)
    }
  }
}
