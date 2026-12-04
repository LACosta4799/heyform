/**
 * "Partial responses" page app: while it's connected to the form, what the
 * respondent has answered so far is sent each time they answer a question
 * (server side: `savePartialResponse`). The page only knows that it's on and
 * whether it has to wait for an accepted "legal terms" question.
 */
import { flattenFields } from '@heyform-inc/answer-utils'
import { FieldKindEnum, FormField } from '@heyform-inc/shared-types-enums'

export interface PartialResponsesConfig {
  requireTerms: boolean
}

// Sent on submit only: files and signatures are uploaded then, and a payment
// doesn't exist before
const EXCLUDED_KINDS = new Set<string>([
  FieldKindEnum.FILE_UPLOAD,
  FieldKindEnum.SIGNATURE,
  FieldKindEnum.PAYMENT
])

export function partialResponsesConfig(integrations: unknown): PartialResponsesConfig | undefined {
  const config = (integrations as Record<string, Record<string, string>> | undefined)
    ?.partialresponses

  if (config?.enabled !== '1') {
    return
  }

  // Anything but an explicit '0' waits for the terms
  return { requireTerms: config.terms !== '0' }
}

export function hasAcceptedTerms(fields: FormField[] = [], values: Record<string, Any> = {}) {
  return flattenFields(fields).some(
    field => field.kind === FieldKindEnum.LEGAL_TERMS && values[field.id] === true
  )
}

/**
 * The values to send, or undefined when nothing may be sent yet: no answer,
 * or the terms are required and not accepted.
 */
export function partialResponseValues(
  config: PartialResponsesConfig,
  fields: FormField[] = [],
  values: Record<string, Any> = {}
): Record<string, Any> | undefined {
  if (config.requireTerms && !hasAcceptedTerms(fields, values)) {
    return
  }

  const excluded = new Set(
    flattenFields(fields)
      .filter(field => EXCLUDED_KINDS.has(field.kind))
      .map(field => field.id)
  )
  const result: Record<string, Any> = {}

  for (const [id, value] of Object.entries(values)) {
    const isBlank = value === undefined || value === null || value === ''
    const isFile = typeof File !== 'undefined' && value instanceof File

    if (!excluded.has(id) && !isBlank && !isFile) {
      result[id] = value
    }
  }

  return Object.keys(result).length > 0 ? result : undefined
}

/**
 * Runs `send` with the latest values after a short pause, so answering
 * quickly sends once. `flush` sends right away what is waiting (the page is
 * being hidden or closed); `stop` drops it (the form was submitted).
 */
export function createPartialResponseSender(
  send: (values: Record<string, Any>) => void,
  delay = 1500
) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: Record<string, Any> | undefined
  let stopped = false

  function flush() {
    if (timer) {
      clearTimeout(timer)
      timer = undefined
    }

    if (pending && !stopped) {
      const values = pending
      pending = undefined
      send(values)
    }
  }

  return {
    push(values: Record<string, Any>) {
      if (stopped) {
        return
      }

      pending = values

      if (timer) {
        clearTimeout(timer)
      }

      timer = setTimeout(flush, delay)
    },
    flush,
    stop() {
      stopped = true
      pending = undefined

      if (timer) {
        clearTimeout(timer)
        timer = undefined
      }
    }
  }
}
