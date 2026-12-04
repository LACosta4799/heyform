import { consentFlag, normalizeTagId, requireConsentSetting } from './tracking-shared'
import { AppConfig, defineApp } from './types'

// GA4 measurement IDs look like `G-ABC123DEF4`
export const GA4_MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]{4,20}$/

const normalizeMeasurementId = (value: unknown) =>
  normalizeTagId(
    value,
    GA4_MEASUREMENT_ID_PATTERN,
    'Enter a measurement ID that starts with G-, e.g. G-ABC123DEF4'
  )

export default defineApp({
  id: 'googleanalytics',
  name: 'Google Analytics 4',
  description:
    'Sends a page view when the form opens and a form_submit event when it is submitted to your Google Analytics 4 property.',
  icon: '/static/googleanalytics.svg',
  settings: [
    {
      type: 'text',
      name: 'measurementId',
      label: 'Measurement ID',
      description: 'Copy it from Admin → Data streams in Google Analytics. It starts with G-.',
      placeholder: 'G-XXXXXXXXXX',
      required: true
    },
    requireConsentSetting
  ],
  validate: async (config: AppConfig) => ({
    ...config,
    measurementId: normalizeMeasurementId(config.measurementId)
  }),
  page: config => ({
    measurementId: normalizeMeasurementId(config.measurementId),
    consent: consentFlag(config)
  })
})
