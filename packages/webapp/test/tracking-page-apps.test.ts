// @vitest-environment jsdom
import { beforeEach, expect, test } from 'vitest'

import { readConsent, saveConsent } from '../src/pages/form/Render/utils/consent'
import {
  loadPageApps,
  pageAppsNeedConsent,
  resetPageApps,
  trackPageApps
} from '../src/pages/form/Render/utils/page-apps'
import {
  collectTrackingParams,
  gaClientId,
  gaSessionId,
  parseCookies,
  trackingHiddenFields
} from '../src/pages/form/Render/utils/tracking-params'

const CTX = { formId: 'f1', formName: 'Contato', eventId: 'evt-1' }
const INTEGRATIONS = {
  metapixel: { pixelId: '1234567890123456', consent: '1' },
  googleanalytics: { measurementId: 'G-ABC123DEF4', consent: '1' },
  googleads: { conversionId: 'AW-123456789', conversionLabel: 'AbC-D_efG', consent: '1' },
  googletagmanager: { containerId: 'GTM-ABC1234', consent: '0' }
}

const scripts = () =>
  Array.from(document.head.querySelectorAll('script')).map(script => script.src)
const layerEvents = () => (window.dataLayer || []).map((row: any) => Array.from(row?.length ? row : [row]))
const gtagCalls = () =>
  (window.dataLayer || []).filter((row: any) => typeof row?.length === 'number').map((row: any) => Array.from(row))

beforeEach(() => {
  resetPageApps()
  document.head.innerHTML = ''
  delete (window as any).fbq
  delete (window as any)._fbq
  delete (window as any).dataLayer
  window.localStorage.clear()
})

test('tags that need consent are not loaded until it is granted', () => {
  expect(pageAppsNeedConsent(INTEGRATIONS)).toBe(true)
  expect(pageAppsNeedConsent({ googletagmanager: INTEGRATIONS.googletagmanager })).toBe(false)
  expect(pageAppsNeedConsent({ privatusanalytics: { siteId: 'pa_X' } })).toBe(false)

  loadPageApps(INTEGRATIONS, CTX)

  // Only the tag whose owner collects consent elsewhere
  expect(scripts()).toEqual(['https://www.googletagmanager.com/gtm.js?id=GTM-ABC1234'])
  expect(window.fbq).toBeUndefined()

  loadPageApps(INTEGRATIONS, CTX, true)

  expect(scripts()).toEqual([
    'https://www.googletagmanager.com/gtm.js?id=GTM-ABC1234',
    'https://connect.facebook.net/en_US/fbevents.js',
    'https://www.googletagmanager.com/gtag/js?id=G-ABC123DEF4'
  ])
  expect(window.fbq.queue).toEqual([
    ['init', '1234567890123456'],
    ['trackSingle', '1234567890123456', 'PageView']
  ])
  expect(gtagCalls().filter(call => call[0] === 'config')).toEqual([
    ['config', 'G-ABC123DEF4'],
    ['config', 'AW-123456789']
  ])
  // Consent Mode is told once, before any Google tag starts
  expect(gtagCalls().filter(call => call[0] === 'consent')).toHaveLength(1)
  expect(layerEvents()[0][0]).toBe('consent')

  // Loading again changes nothing
  loadPageApps(INTEGRATIONS, CTX, true)
  expect(scripts()).toHaveLength(3)
  expect(window.fbq.queue).toHaveLength(2)
})

test('a submission is reported to every loaded tag with the visit event id', () => {
  loadPageApps(INTEGRATIONS, CTX, true)
  trackPageApps(INTEGRATIONS, 'FORM_OPENED', CTX)
  trackPageApps(INTEGRATIONS, 'FORM_SUBMITTED', CTX)

  expect(window.fbq.queue.slice(2)).toEqual([
    [
      'trackSingle',
      '1234567890123456',
      'Lead',
      { content_name: 'Contato', content_ids: ['f1'] },
      { eventID: 'evt-1' }
    ]
  ])
  expect(gtagCalls().filter(call => call[0] === 'event')).toEqual([
    ['event', 'form_submit', { send_to: 'G-ABC123DEF4', form_id: 'f1', form_name: 'Contato' }],
    ['event', 'conversion', { send_to: 'AW-123456789/AbC-D_efG', transaction_id: 'evt-1' }]
  ])
  expect((window.dataLayer || []).filter((row: any) => row?.event?.startsWith?.('heyform_'))).toEqual([
    { event: 'heyform_opened', form_id: 'f1', form_name: 'Contato', event_id: 'evt-1' },
    { event: 'heyform_submitted', form_id: 'f1', form_name: 'Contato', event_id: 'evt-1' }
  ])
})

test('a tag accepted late is told what happened before it loaded', () => {
  loadPageApps(INTEGRATIONS, CTX)
  trackPageApps(INTEGRATIONS, 'FORM_OPENED', CTX)
  trackPageApps(INTEGRATIONS, 'FORM_SUBMITTED', CTX)
  expect(window.fbq).toBeUndefined()

  loadPageApps(INTEGRATIONS, CTX, true)

  expect(window.fbq.queue.map((call: any[]) => call[2] ?? call[0])).toEqual(['init', 'PageView', 'Lead'])
  // And never twice
  loadPageApps(INTEGRATIONS, CTX, true)
  expect(window.fbq.queue).toHaveLength(3)
})

test('a malformed id never becomes a script', () => {
  loadPageApps(
    {
      metapixel: { pixelId: '1"><script>', consent: '0' },
      googleanalytics: { measurementId: 'G-A&b=1', consent: '0' },
      googleads: { conversionId: 'AW-x', conversionLabel: 'l', consent: '0' },
      googletagmanager: { containerId: 'GTM-A1&l=x', consent: '0' }
    },
    CTX
  )
  trackPageApps({ googleads: { conversionId: 'AW-123456789', conversionLabel: 'a/b', consent: '0' } }, 'FORM_SUBMITTED', CTX)

  expect(scripts()).toEqual([])
  expect(window.fbq).toBeUndefined()
})

test('consent is remembered per form', () => {
  expect(readConsent('f1')).toBeNull()
  saveConsent('f1', 'denied')
  expect(readConsent('f1')).toBe('denied')
  expect(readConsent('f2')).toBeNull()
  saveConsent('f1', 'granted')
  expect(readConsent('f1')).toBe('granted')
})

test('reads the ids of the Google Analytics cookies', () => {
  const cookies = parseCookies(
    '_ga=GA1.1.1234567890.1700000000; _ga_ABC123=GS2.1.s1765432100$o1$g0$t1765432100$j60$l0$h0; _fbp=fb.1.1700000000000.123456789; other=a%20b'
  )

  expect(cookies.other).toBe('a b')
  expect(gaClientId(cookies)).toBe('1234567890.1700000000')
  expect(gaSessionId(cookies)).toBe('1765432100')
  expect(gaSessionId({ _ga_X: 'GS1.1.1700000123.2.1.1700000456.0.0.0' })).toBe('1700000123')
  expect(gaClientId({ _ga: 'nonsense' })).toBe('')
  expect(gaSessionId({})).toBe('')
})

test('collects campaign parameters, click ids and tag ids', () => {
  const params = collectTrackingParams({
    query: {
      utm_source: 'google',
      utm_campaign: ['black-friday', 'second'],
      gclid: ' Cj0abc ',
      fbclid: 'IwAR1',
      nome: 'Maria',
      utm_term: ''
    },
    cookie: '_ga=GA1.1.111.222; _fbp=fb.1.1.2',
    pageUrl: 'https://form.example.com/form/abc',
    referrer: 'https://lp.example.com/',
    eventId: 'evt-1',
    now: 1700000000000
  })

  expect(params).toEqual({
    utm_source: 'google',
    utm_campaign: 'black-friday',
    gclid: 'Cj0abc',
    fbclid: 'IwAR1',
    fbp: 'fb.1.1.2',
    fbc: 'fb.1.1700000000000.IwAR1',
    ga_client_id: '111.222',
    event_id: 'evt-1',
    page_url: 'https://form.example.com/form/abc',
    referrer: 'https://lp.example.com/'
  })
})

test('without accepted tags only the URL is used', () => {
  expect(collectTrackingParams({ query: { fbclid: 'IwAR1' }, cookie: '' })).toEqual({ fbclid: 'IwAR1' })
})

test('names the form declares are left to its own hidden fields', () => {
  expect(
    trackingHiddenFields({ query: { utm_source: 'meta', gclid: 'g1' }, cookie: '' }, ['utm_source'])
  ).toEqual([{ id: 'auto_gclid', name: 'gclid', value: 'g1' }])
})
