import { consentFlag, normalizeTagId, requireConsentSetting } from './tracking-shared'
import { AppConfig, AppError, defineApp } from './types'

// Google Ads conversion IDs look like `AW-123456789`
export const GOOGLE_ADS_ID_PATTERN = /^AW-\d{6,15}$/
// The part after the slash in `send_to: 'AW-123456789/AbC-D_efG-h12_34-567'`
export const GOOGLE_ADS_LABEL_PATTERN = /^[A-Za-z0-9_-]{4,64}$/

const normalizeConversionId = (value: unknown) =>
  normalizeTagId(
    value,
    GOOGLE_ADS_ID_PATTERN,
    'Enter a conversion ID that starts with AW-, e.g. AW-123456789'
  )

// Labels are case-sensitive, and are often pasted as `AW-123456789/label`
export function normalizeConversionLabel(value: unknown): string {
  const label = (typeof value === 'string' ? value.trim() : '').replace(/^AW-\d+\//i, '')

  if (!GOOGLE_ADS_LABEL_PATTERN.test(label)) {
    throw new AppError(
      "Enter the conversion label: the part after the slash in the tag's send_to value",
      { retryable: false }
    )
  }

  return label
}

export default defineApp({
  id: 'googleads',
  name: 'Google Ads',
  description:
    'Records a Google Ads conversion when the form is submitted, so campaigns can optimise for submissions.',
  icon: '/static/googleads.svg',
  settings: [
    {
      type: 'text',
      name: 'conversionId',
      label: 'Conversion ID',
      description:
        'In Google Ads, open the conversion action and choose "Use Google Tag Manager" to see it. It starts with AW-.',
      placeholder: 'AW-123456789',
      required: true
    },
    {
      type: 'text',
      name: 'conversionLabel',
      label: 'Conversion label',
      description: 'Shown next to the conversion ID in the same place.',
      placeholder: 'AbC-D_efG-h12_34-567',
      required: true
    },
    requireConsentSetting
  ],
  validate: async (config: AppConfig) => ({
    ...config,
    conversionId: normalizeConversionId(config.conversionId),
    conversionLabel: normalizeConversionLabel(config.conversionLabel)
  }),
  page: config => ({
    conversionId: normalizeConversionId(config.conversionId),
    conversionLabel: normalizeConversionLabel(config.conversionLabel),
    consent: consentFlag(config)
  })
})
