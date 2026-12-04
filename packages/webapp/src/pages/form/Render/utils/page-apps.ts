/**
 * Loaders for page apps: integrations that run in the respondent's browser on
 * the public form page, such as analytics. The server sends what each active
 * page app needs in `form.integrations`, keyed by app id (see `page()` in the
 * server's `src/apps/types.ts`), and only apps with a loader here are loaded.
 */

export type PageAppEvent = 'FORM_OPENED' | 'FORM_SUBMITTED'

export interface PageAppContext {
  formId: string
  formName?: string
  // Unique per form visit. Sent with the conversion events and stored with
  // the submission (the `event_id` hidden field), so the same conversion
  // reported from a server can be matched with the browser's.
  eventId?: string
}

type PageAppConfig = Record<string, string>

interface PageApp {
  load(config: PageAppConfig, ctx: PageAppContext): void
  track?(event: PageAppEvent, ctx: PageAppContext, config: PageAppConfig): void
}

// A page app whose config has `consent: '1'` sets cookies, and is only loaded
// once the respondent has accepted them on the form page (see ConsentBanner)
export const requiresConsent = (config: PageAppConfig) => config?.consent === '1'

export const META_PIXEL_ID_PATTERN = /^\d{5,20}$/
export const GA4_MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]{4,20}$/
export const GOOGLE_ADS_ID_PATTERN = /^AW-\d{6,15}$/
export const GOOGLE_ADS_LABEL_PATTERN = /^[A-Za-z0-9_-]{4,64}$/
export const GTM_CONTAINER_ID_PATTERN = /^GTM-[A-Z0-9]{4,12}$/

const valid = (value: unknown, pattern: RegExp): value is string =>
  typeof value === 'string' && pattern.test(value)

function addScript(id: string, src: string) {
  if (document.getElementById(id)) {
    return
  }

  const script = document.createElement('script')
  script.id = id
  script.src = src
  script.async = true
  document.head.appendChild(script)
}

// The data layer only understands the `arguments` object gtag.js itself pushes
function gtag(..._args: unknown[]) {
  window.dataLayer = window.dataLayer || []
  // eslint-disable-next-line prefer-rest-params
  window.dataLayer.push(arguments)
}

// A tag is only loaded once it may set cookies: after the respondent accepted,
// or because the form owner collects consent elsewhere. So consent is granted
// by the time any Google tag starts, which Consent Mode needs to be told.
let googleConsentSet = false

function grantGoogleConsent() {
  if (googleConsentSet) {
    return
  }

  googleConsentSet = true
  gtag('consent', 'default', {
    ad_storage: 'granted',
    ad_user_data: 'granted',
    ad_personalization: 'granted',
    analytics_storage: 'granted'
  })
}

// Google Analytics and Google Ads share one gtag.js
function loadGtag(id: string) {
  grantGoogleConsent()

  if (!document.getElementById('google-gtag')) {
    gtag('js', new Date())
    addScript('google-gtag', `https://www.googletagmanager.com/gtag/js?id=${id}`)
  }

  gtag('config', id)
}

export const PRIVATUS_SITE_ID_PATTERN = /^pa_[A-Za-z0-9]{1,64}$/
export const PRIVATUS_SCRIPT_URL = 'https://privatusstats.com/js/pa.js'

const PRIVATUS_EVENTS: Record<PageAppEvent, string> = {
  FORM_OPENED: 'Form opened',
  FORM_SUBMITTED: 'Form submitted'
}

export const pageApps: Record<string, PageApp> = {
  privatusanalytics: {
    load(config) {
      const siteId = config?.siteId

      if (typeof siteId !== 'string' || !PRIVATUS_SITE_ID_PATTERN.test(siteId)) {
        return
      }

      if (document.getElementById('privatus-analytics')) {
        return
      }

      const script = document.createElement('script')
      script.id = 'privatus-analytics'
      script.src = PRIVATUS_SCRIPT_URL
      script.defer = true
      script.dataset.site = siteId
      // Not `auto`, whose own form submit event would count every submit
      // click, even one that fails validation. FORM_SUBMITTED below is sent
      // once the submission is saved.
      script.dataset.modules = 'engage,vitals,clicks,ask'
      document.head.appendChild(script)
    },

    track(event, { formId, formName }) {
      const args = [PRIVATUS_EVENTS[event], { form_id: formId, form_name: formName }]
      const privatus = window.privatus

      if (typeof privatus?.track === 'function') {
        privatus.track(...args)
        return
      }

      // pa.js loads with defer, and sends what was queued here once it has
      window.privatus = Array.isArray(privatus?.q) ? privatus : { q: [] }
      window.privatus.q.push(['track', args])
    }
  },

  metapixel: {
    load(config) {
      if (!valid(config?.pixelId, META_PIXEL_ID_PATTERN)) {
        return
      }

      if (!window.fbq) {
        // Meta's own stub: calls queue up until fbevents.js has loaded
        const fbq: Any = function (...args: unknown[]) {
          if (fbq.callMethod) {
            fbq.callMethod(...args)
          } else {
            fbq.queue.push(args)
          }
        }
        fbq.push = fbq
        fbq.loaded = true
        fbq.version = '2.0'
        fbq.queue = []
        window.fbq = fbq
        window._fbq = window._fbq || fbq
        addScript('meta-pixel', 'https://connect.facebook.net/en_US/fbevents.js')
      }

      window.fbq('init', config.pixelId)
      window.fbq('trackSingle', config.pixelId, 'PageView')
    },

    track(event, { formId, formName, eventId }, config) {
      if (event !== 'FORM_SUBMITTED' || typeof window.fbq !== 'function') {
        return
      }

      window.fbq(
        'trackSingle',
        config.pixelId,
        'Lead',
        { content_name: formName, content_ids: [formId] },
        eventId ? { eventID: eventId } : undefined
      )
    }
  },

  googleanalytics: {
    load(config) {
      if (valid(config?.measurementId, GA4_MEASUREMENT_ID_PATTERN)) {
        // `config` sends the page view
        loadGtag(config.measurementId)
      }
    },

    track(event, { formId, formName }, config) {
      if (event === 'FORM_SUBMITTED' && valid(config?.measurementId, GA4_MEASUREMENT_ID_PATTERN)) {
        gtag('event', 'form_submit', {
          send_to: config.measurementId,
          form_id: formId,
          form_name: formName
        })
      }
    }
  },

  googleads: {
    load(config) {
      if (valid(config?.conversionId, GOOGLE_ADS_ID_PATTERN)) {
        loadGtag(config.conversionId)
      }
    },

    track(event, { eventId }, config) {
      if (
        event === 'FORM_SUBMITTED' &&
        valid(config?.conversionId, GOOGLE_ADS_ID_PATTERN) &&
        valid(config?.conversionLabel, GOOGLE_ADS_LABEL_PATTERN)
      ) {
        gtag('event', 'conversion', {
          send_to: `${config.conversionId}/${config.conversionLabel}`,
          // Google Ads counts a conversion with the same transaction once
          ...(eventId && { transaction_id: eventId })
        })
      }
    }
  },

  googletagmanager: {
    load(config) {
      if (!valid(config?.containerId, GTM_CONTAINER_ID_PATTERN)) {
        return
      }

      grantGoogleConsent()
      window.dataLayer = window.dataLayer || []
      window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' })
      addScript(
        'google-tag-manager',
        `https://www.googletagmanager.com/gtm.js?id=${config.containerId}`
      )
    },

    track(event, { formId, formName, eventId }) {
      window.dataLayer = window.dataLayer || []
      window.dataLayer.push({
        event: event === 'FORM_SUBMITTED' ? 'heyform_submitted' : 'heyform_opened',
        form_id: formId,
        form_name: formName,
        event_id: eventId
      })
    }
  }
}

function activePageApps(integrations: unknown): Array<[string, PageApp, PageAppConfig]> {
  if (!integrations || typeof integrations !== 'object') {
    return []
  }

  return Object.entries(integrations as Record<string, PageAppConfig>)
    .filter(([id]) => Object.prototype.hasOwnProperty.call(pageApps, id))
    .map(([id, config]) => [id, pageApps[id], config || {}])
}

// A page app that fails must never stop the form from working
function safely(fn: () => void) {
  try {
    fn()
  } catch (err) {
    console.error(err)
  }
}

// Apps loaded so far, and the events so far: an app that waits for consent is
// loaded later than the form opens, and is then told what it missed
const loadedApps = new Set<string>()
const pastEvents: Array<[PageAppEvent, PageAppContext]> = []

export function resetPageApps() {
  loadedApps.clear()
  pastEvents.length = 0
  googleConsentSet = false
}

// Whether the form has to ask the respondent to accept cookies
export function pageAppsNeedConsent(integrations: unknown): boolean {
  return activePageApps(integrations).some(([, , config]) => requiresConsent(config))
}

/**
 * Loads the form's page apps that aren't loaded yet. Apps that need consent
 * are skipped until this is called with `consentGranted`.
 */
export function loadPageApps(integrations: unknown, ctx: PageAppContext, consentGranted = false) {
  for (const [id, app, config] of activePageApps(integrations)) {
    if (loadedApps.has(id) || (requiresConsent(config) && !consentGranted)) {
      continue
    }

    loadedApps.add(id)
    safely(() => app.load(config, ctx))

    for (const [event, eventCtx] of pastEvents) {
      if (app.track) {
        safely(() => app.track!(event, eventCtx, config))
      }
    }
  }
}

export function trackPageApps(integrations: unknown, event: PageAppEvent, ctx: PageAppContext) {
  pastEvents.push([event, ctx])

  for (const [id, app, config] of activePageApps(integrations)) {
    if (app.track && loadedApps.has(id)) {
      safely(() => app.track!(event, ctx, config))
    }
  }
}
