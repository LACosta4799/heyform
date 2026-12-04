import { consentFlag, normalizeTagId, requireConsentSetting } from './tracking-shared'
import { AppConfig, defineApp } from './types'

// Google Tag Manager container IDs look like `GTM-ABC1234`
export const GTM_CONTAINER_ID_PATTERN = /^GTM-[A-Z0-9]{4,12}$/

const normalizeContainerId = (value: unknown) =>
  normalizeTagId(
    value,
    GTM_CONTAINER_ID_PATTERN,
    'Enter a container ID that starts with GTM-, e.g. GTM-ABC1234'
  )

export default defineApp({
  id: 'googletagmanager',
  name: 'Google Tag Manager',
  description:
    'Loads your Google Tag Manager container on the form and pushes heyform_opened and heyform_submitted events to the data layer, with form_id, form_name and event_id.',
  icon: '/static/googletagmanager.svg',
  settings: [
    {
      type: 'text',
      name: 'containerId',
      label: 'Container ID',
      description: 'Shown at the top of your Google Tag Manager workspace. It starts with GTM-.',
      placeholder: 'GTM-XXXXXXX',
      required: true
    },
    requireConsentSetting
  ],
  validate: async (config: AppConfig) => ({
    ...config,
    containerId: normalizeContainerId(config.containerId)
  }),
  page: config => ({
    containerId: normalizeContainerId(config.containerId),
    consent: consentFlag(config)
  })
})
