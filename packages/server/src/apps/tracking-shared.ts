import { AppError, AppSetting } from './types'

// Setting shared by the tracking page apps (Meta Pixel, Google Analytics,
// Google Ads, Google Tag Manager): whether the respondent has to accept
// cookies on the form page before the tag is loaded.
export const requireConsentSetting: AppSetting = {
  type: 'switch',
  name: 'requireConsent',
  label: 'Ask for cookie consent first',
  description:
    'Shows a cookie notice on the form and only loads this tag after the respondent accepts. Turn it off only if consent is collected elsewhere, e.g. on the page the form is embedded in.',
  defaultValue: true
}

// The id is copied into a script URL in the respondent's browser, so only
// the exact format of each service is accepted
export function normalizeTagId(value: unknown, pattern: RegExp, message: string): string {
  const id = typeof value === 'string' ? value.trim().toUpperCase() : ''

  if (!pattern.test(id)) {
    throw new AppError(message, { retryable: false })
  }

  return id
}

// Page configs are string maps: '1' asks for consent, '0' doesn't. Anything
// but an explicit `false` asks, so a config saved without the switch is safe.
export function consentFlag(config: Record<string, any>): string {
  return config?.requireConsent === false ? '0' : '1'
}
