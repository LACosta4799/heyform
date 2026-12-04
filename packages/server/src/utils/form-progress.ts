import { createHash } from 'crypto'

import { flattenFields } from '@heyform-inc/answer-utils'
import { FieldKindEnum } from '@heyform-inc/shared-types-enums'

import { FORM_PROGRESS_OPENED, FORM_PROGRESS_SUBMITTED } from '../model/form-progress.model'

// Screens that are shown, not answered
const NOT_QUESTIONS = new Set<string>([
  FieldKindEnum.WELCOME,
  FieldKindEnum.THANK_YOU,
  FieldKindEnum.STATEMENT,
  FieldKindEnum.GROUP
])

/** The steps a visit to the form can report: opened, each question, submitted. */
export function formProgressSteps(form: { fields?: any[] }): Set<string> {
  return new Set([
    FORM_PROGRESS_OPENED,
    ...flattenFields(form.fields, true)
      .filter(field => !NOT_QUESTIONS.has(field.kind))
      .map(field => field.id),
    FORM_PROGRESS_SUBMITTED
  ])
}

/**
 * Remembers which steps each open token has reported, in memory, so going back
 * to a question or replaying a request counts once. Losing it (a restart) only
 * lets a visit in progress count a step twice.
 */
export class FormProgressSeen {
  private readonly seen = new Map<string, { steps: Set<string>; expiresAt: number }>()

  constructor(
    private readonly ttlMs = 24 * 60 * 60_000,
    private readonly maxEntries = 50_000,
    private readonly maxSteps = 500
  ) {}

  /** True the first time the token reports the step. */
  add(openToken: string, step: string, now = Date.now()): boolean {
    const key = createHash('sha256').update(openToken).digest('base64')
    let entry = this.seen.get(key)

    if (!entry || entry.expiresAt <= now) {
      if (this.seen.size >= this.maxEntries) {
        this.prune(now)
      }

      entry = { steps: new Set(), expiresAt: now + this.ttlMs }
      this.seen.set(key, entry)
    }

    if (entry.steps.has(step) || entry.steps.size >= this.maxSteps) {
      return false
    }

    entry.steps.add(step)
    return true
  }

  private prune(now: number) {
    for (const [key, entry] of this.seen) {
      if (entry.expiresAt <= now) {
        this.seen.delete(key)
      }
    }

    for (const key of this.seen.keys()) {
      if (this.seen.size < this.maxEntries) {
        break
      }

      this.seen.delete(key)
    }
  }
}
