// The respondent's answer to the form's cookie notice. Kept per form, since
// each form can load the tags of a different advertiser.

export type ConsentChoice = 'granted' | 'denied'

const key = (formId: string) => `heyform_cookie_consent_${formId}`

export function readConsent(formId: string): ConsentChoice | null {
  try {
    const value = window.localStorage.getItem(key(formId))
    return value === 'granted' || value === 'denied' ? value : null
  } catch {
    // Storage can be blocked, e.g. in a third-party iframe: ask again
    return null
  }
}

export function saveConsent(formId: string, choice: ConsentChoice) {
  try {
    window.localStorage.setItem(key(formId), choice)
  } catch {
    // The choice still holds for this visit
  }
}
