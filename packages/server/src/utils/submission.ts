import {
  ActionEnum,
  Answer,
  CHOICES_FIELD_KINDS,
  FieldKindEnum,
  FormField,
  HiddenField,
  HiddenFieldAnswer,
  Logic,
  Property
} from '@heyform-inc/shared-types-enums'
import { BadRequestException } from '@nestjs/common'

import {
  APP_HOMEPAGE_URL,
  DISABLE_SUBMISSION_IP,
  S3_BUCKET,
  S3_ENDPOINT,
  S3_PUBLIC_URL
} from '@environments'

import { isAllowedUrlOrigin } from './outbound-url'

const s3UploadUrl =
  S3_PUBLIC_URL ||
  (S3_ENDPOINT && S3_BUCKET ? `${S3_ENDPOINT.replace(/\/+$/, '')}/${S3_BUCKET}` : undefined)

export const TRUSTED_UPLOAD_ORIGINS = [APP_HOMEPAGE_URL, s3UploadUrl].filter(
  (origin): origin is string => typeof origin === 'string' && origin.length > 0
)

// Keep the existing export for callers that only validate signature answers.
export const TRUSTED_SIGNATURE_ORIGINS = TRUSTED_UPLOAD_ORIGINS

export function isTrustedUploadUrl(
  value: unknown,
  allowedOrigins: string[] = TRUSTED_UPLOAD_ORIGINS
): value is string {
  if (typeof value !== 'string') {
    return false
  }

  try {
    const url = new URL(value)

    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      isAllowedUrlOrigin(url, allowedOrigins)
    )
  } catch {
    return false
  }
}

function getFileUploadAnswerUrl(value: unknown): unknown {
  if (typeof value === 'string') {
    return value
  }

  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return
  }

  const file = value as Record<string, unknown>

  if (typeof file.url === 'string') {
    return file.url
  }

  const prefix = file.urlPrefix ?? file.cdnUrlPrefix
  const key = file.key ?? file.cdnKey

  if (typeof prefix === 'string' && typeof key === 'string' && key.length > 0) {
    return `${prefix.replace(/\/$/, '')}/${key.replace(/^\//, '')}`
  }
}

export function isTrustedFileUploadAnswer(
  value: unknown,
  allowedOrigins: string[] = TRUSTED_UPLOAD_ORIGINS
): boolean {
  return isTrustedUploadUrl(getFileUploadAnswerUrl(value), allowedOrigins)
}

export function isTrustedStripeReceiptUrl(value: unknown): boolean {
  if (value === undefined || value === null) {
    return true
  }

  if (typeof value !== 'string') {
    return false
  }

  try {
    const url = new URL(value)
    const hostname = url.hostname.toLowerCase().replace(/\.$/, '')

    return (
      url.protocol === 'https:' &&
      url.port === '' &&
      url.username === '' &&
      url.password === '' &&
      (hostname === 'stripe.com' || hostname.endsWith('.stripe.com'))
    )
  } catch {
    return false
  }
}

export function isTrustedSignatureUrl(
  value: unknown,
  allowedOrigins: string[] = TRUSTED_UPLOAD_ORIGINS
): value is string {
  if (typeof value !== 'string') {
    return false
  }

  if (value.startsWith('data:image/png;base64,')) {
    return true
  }

  try {
    const url = new URL(value)

    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      isAllowedUrlOrigin(url, allowedOrigins)
    )
  } catch {
    return false
  }
}

interface EvaluatedFormField extends FormField {
  isTouched?: boolean
}

// A partial submission must stop at a jump field the answers did not resolve, so a client
// can't call a submission partial to skip required questions. The time limit's own
// submission (allowUnresolved) is the exception: the respondent ran out of time.
export function selectSubmissionFields(
  fields: EvaluatedFormField[],
  logics: Logic[] = [],
  partialSubmission = false,
  allowUnresolved = false
): FormField[] {
  if (!partialSubmission) {
    return fields
  }

  const navigationFieldIds = new Set(
    logics
      .filter(logic => logic.payloads?.some(payload => payload.action.kind === ActionEnum.NAVIGATE))
      .map(logic => logic.fieldId)
  )
  const terminalIndex = fields.findIndex(
    field => navigationFieldIds.has(field.id) && field.isTouched !== true
  )

  if (terminalIndex < 0) {
    if (allowUnresolved) {
      return fields
    }

    throw new BadRequestException('Invalid partial submission')
  }

  return fields.slice(0, terminalIndex + 1)
}

// Lives next to resolveEnding so the renderer's tests can check both sides agree
export { isSubmissionDiscarded } from '@heyform-inc/answer-utils'

export interface ChoiceLimit {
  fieldId: string
  choiceId: string
  label: string
  limit: number
}

/**
 * Limits of the choices a respondent picked. They are read from the form definition.
 */
export function collectChoiceLimits(fields: FormField[], answers: Answer[]): ChoiceLimit[] {
  const result: ChoiceLimit[] = []

  for (const answer of answers) {
    const picked = answer.value?.value

    if (!CHOICES_FIELD_KINDS.includes(answer.kind) || !Array.isArray(picked)) {
      continue
    }

    const field = fields.find(row => row.id === answer.id)

    for (const choice of field?.properties?.choices || []) {
      if (picked.includes(choice.id) && Number.isSafeInteger(choice.limit) && choice.limit! >= 1) {
        result.push({
          fieldId: answer.id,
          choiceId: choice.id,
          label: choice.label,
          limit: choice.limit!
        })
      }
    }
  }

  return result
}

export function assertSafeSpecialFieldAnswers(
  fields: FormField[],
  values: Record<string, any>
): void {
  for (const field of fields) {
    const value = values?.[field.id]

    if (value === undefined || value === null) {
      continue
    }

    let valid = true

    switch (field.kind) {
      case FieldKindEnum.LEGAL_TERMS:
        valid =
          typeof value === 'boolean' && (field.validations?.required !== true || value === true)
        break

      case FieldKindEnum.INPUT_TABLE:
        valid =
          Array.isArray(value) &&
          value.every(row => row !== null && typeof row === 'object' && !Array.isArray(row))
        break

      case FieldKindEnum.SIGNATURE:
        valid = isTrustedSignatureUrl(value)
        break

      case FieldKindEnum.FILE_UPLOAD:
        valid = isTrustedFileUploadAnswer(value)
        break

      case FieldKindEnum.PAYMENT:
        valid =
          typeof value === 'object' &&
          !Array.isArray(value) &&
          isTrustedStripeReceiptUrl((value as Record<string, unknown>).receiptUrl)
        break
    }

    if (!valid) {
      throw new BadRequestException({
        id: field.id,
        kind: field.kind,
        message: 'Invalid field value',
        title: field.title
      })
    }
  }
}

export function resolvePaymentConfiguration(
  properties: Property | undefined,
  variables: Record<string, any>
): { amount: number; currency: string } {
  const price = properties?.price
  const priceValue = price?.type === 'variable' ? variables[price.ref] : price?.value
  const currency = properties?.currency
  const amount = typeof priceValue === 'number' ? Math.round(priceValue * 100) : Number.NaN

  if (!Number.isSafeInteger(amount) || amount < 1) {
    throw new BadRequestException('Invalid payment amount')
  }

  if (typeof currency !== 'string' || !/^[a-z]{3}$/i.test(currency)) {
    throw new BadRequestException('Invalid payment currency')
  }

  return {
    amount,
    currency: currency.toLowerCase()
  }
}

// Where the respondent came from. The form page sends these with every
// submission, read from its URL and from the cookies of the tracking tags the
// respondent accepted, without the form owner declaring a hidden field for
// each one. Stored with the declared hidden fields under an `auto_` id.
export const AUTO_HIDDEN_FIELD_NAMES = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'utm_id',
  'gclid',
  'gbraid',
  'wbraid',
  'gad_source',
  'gad_campaignid',
  'fbclid',
  'fbp',
  'fbc',
  'msclkid',
  'ttclid',
  'campaign_id',
  'adset_id',
  'ad_id',
  'matchtype',
  'device',
  'network',
  'ga_client_id',
  'ga_session_id',
  'event_id',
  'page_url',
  'referrer'
]
export const AUTO_HIDDEN_FIELD_MAX_LENGTH = 1000

export function normalizeSubmissionHiddenFields(
  definitions: HiddenField[] = [],
  submitted: HiddenFieldAnswer[] = []
): HiddenFieldAnswer[] {
  const used = new Set<string>()
  const usedNames = new Set<string>()

  const declared = definitions
    .map(definition => {
      if (used.has(definition.id)) {
        return
      }

      const answer = submitted.find(
        row => row?.id === definition.id || row?.name === definition.name
      )

      if (!answer) {
        return
      }

      used.add(definition.id)
      usedNames.add(definition.name)

      return {
        id: definition.id,
        name: definition.name,
        value: answer.value === undefined || answer.value === null ? '' : String(answer.value)
      }
    })
    .filter(Boolean) as HiddenFieldAnswer[]

  // A name the form declares is the form owner's: its declared field wins
  const declaredNames = new Set(definitions.map(definition => definition.name))
  const auto: HiddenFieldAnswer[] = []

  for (const name of AUTO_HIDDEN_FIELD_NAMES) {
    if (declaredNames.has(name) || usedNames.has(name)) {
      continue
    }

    const answer = submitted.find(row => row?.name === name)
    const value = typeof answer?.value === 'string' ? answer.value.trim() : ''

    if (!value) {
      continue
    }

    usedNames.add(name)
    auto.push({
      id: `auto_${name}`,
      name,
      value: value.slice(0, AUTO_HIDDEN_FIELD_MAX_LENGTH)
    })
  }

  return [...declared, ...auto]
}

// Whether a form's submissions show the respondent's IP address: in the
// dashboard, the CSV export and webhook payloads
export function isSubmissionIpVisible(form: { settings?: { displayIpAddress?: boolean } }) {
  return !DISABLE_SUBMISSION_IP && form.settings?.displayIpAddress === true
}
