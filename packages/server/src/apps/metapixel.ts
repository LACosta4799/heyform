import { consentFlag, normalizeTagId, requireConsentSetting } from './tracking-shared'
import { AppConfig, defineApp } from './types'

// Meta Pixel (dataset) IDs are numeric, e.g. 1234567890123456
export const META_PIXEL_ID_PATTERN = /^\d{5,20}$/

const normalizePixelId = (value: unknown) =>
  normalizeTagId(
    value,
    META_PIXEL_ID_PATTERN,
    'Enter the numeric Pixel ID from Meta Events Manager, e.g. 1234567890123456'
  )

export default defineApp({
  id: 'metapixel',
  name: 'Meta Pixel',
  description:
    'Sends a PageView when the form opens and a Lead event when it is submitted to your Meta (Facebook and Instagram) Pixel, so campaigns can optimise for submissions.',
  icon: '/static/metapixel.svg',
  settings: [
    {
      type: 'text',
      name: 'pixelId',
      label: 'Pixel ID',
      description: 'The numeric ID of the pixel (dataset) in Meta Events Manager.',
      placeholder: '1234567890123456',
      required: true
    },
    requireConsentSetting
  ],
  validate: async (config: AppConfig) => ({ ...config, pixelId: normalizePixelId(config.pixelId) }),
  // Pixel IDs are public: they're in the page of every site that uses the pixel
  page: config => ({ pixelId: normalizePixelId(config.pixelId), consent: consentFlag(config) })
})
