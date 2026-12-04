import { HiddenFieldAnswer } from '@heyform-inc/shared-types-enums'

/**
 * Where the respondent came from, sent with every submission as hidden fields
 * the form owner doesn't have to declare: campaign parameters and ad click
 * ids from the form's URL, and the ids of the tracking tags the respondent
 * accepted, from their cookies. The server keeps only the names it knows
 * (AUTO_HIDDEN_FIELD_NAMES in the server's `utils/submission.ts`).
 */

// Read from the form's URL. An embedding page can also pass the cookie-based
// ones (fbp, fbc, ga_client_id, ga_session_id) this way.
export const TRACKING_QUERY_NAMES = [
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
  'ga_session_id'
]

const MAX_LENGTH = 1000

function first(value: unknown): string {
  const item = Array.isArray(value) ? value[0] : value
  return typeof item === 'string' || typeof item === 'number' ? String(item).trim() : ''
}

export function parseCookies(cookie: string): Record<string, string> {
  const result: Record<string, string> = {}

  for (const part of (cookie || '').split(';')) {
    const index = part.indexOf('=')

    if (index < 1) {
      continue
    }

    const name = part.slice(0, index).trim()

    try {
      result[name] = decodeURIComponent(part.slice(index + 1).trim())
    } catch {
      result[name] = part.slice(index + 1).trim()
    }
  }

  return result
}

// `_ga` is `GA1.1.<random>.<timestamp>`; the client id is the last two parts
export function gaClientId(cookies: Record<string, string>): string {
  return /^GA\d\.\d+\.(\d+\.\d+)$/.exec(cookies._ga || '')?.[1] || ''
}

// `_ga_<stream>` is `GS1.1.<session id>.…` or `GS2.1.s<session id>$o1$…`
export function gaSessionId(cookies: Record<string, string>): string {
  for (const [name, value] of Object.entries(cookies)) {
    if (!name.startsWith('_ga_')) {
      continue
    }

    const match = /^GS1\.\d+\.(\d{8,12})\./.exec(value) || /^GS2\.\d+\.s(\d{8,12})/.exec(value)

    if (match) {
      return match[1]
    }
  }

  return ''
}

interface TrackingSource {
  query: Record<string, unknown>
  cookie?: string
  pageUrl?: string
  referrer?: string
  eventId?: string
  now?: number
}

export function collectTrackingParams(source: TrackingSource): Record<string, string> {
  const params: Record<string, string> = {}

  for (const name of TRACKING_QUERY_NAMES) {
    const value = first(source.query?.[name])

    if (value) {
      params[name] = value
    }
  }

  const cookies = parseCookies(source.cookie || '')

  params.fbp = params.fbp || cookies._fbp || ''
  // Meta's format for a click id that has no `_fbc` cookie yet
  params.fbc =
    params.fbc ||
    cookies._fbc ||
    (params.fbclid && cookies._fbp ? `fb.1.${source.now ?? Date.now()}.${params.fbclid}` : '')
  params.ga_client_id = params.ga_client_id || gaClientId(cookies)
  params.ga_session_id = params.ga_session_id || gaSessionId(cookies)
  params.event_id = source.eventId || ''
  params.page_url = source.pageUrl || ''
  params.referrer = source.referrer || ''

  return Object.fromEntries(
    Object.entries(params)
      .filter(([, value]) => value)
      .map(([name, value]) => [name, value.slice(0, MAX_LENGTH)])
  )
}

// As hidden field answers, leaving out the names the form declares itself
export function trackingHiddenFields(
  source: TrackingSource,
  declaredNames: string[] = []
): HiddenFieldAnswer[] {
  return Object.entries(collectTrackingParams(source))
    .filter(([name]) => !declaredNames.includes(name))
    .map(([name, value]) => ({ id: `auto_${name}`, name, value }))
}

export function newEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }

  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}
