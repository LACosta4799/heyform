import got from 'got'

import { assertSafeOutboundRequest, assertSafeOutboundUrl } from '@utils'

import { AppConfig, defineApp } from './types'
import { readLimitedWebhookResponse } from './webhook'

// Page config flags are strings: '1' waits for an accepted "legal terms"
// question before anything is sent. Anything but an explicit `false` waits,
// so a config saved without the switch is the careful one.
export const termsFlag = (config: Record<string, any>): string =>
  config?.requireTerms === false ? '0' : '1'

// The JSON body posted each time the respondent answers a question. It has
// the shape of the webhook app's body, plus `partial: true`.
export interface PartialResponsePayload {
  id: string
  partial: true
  // Sent once, with no answers, when the visit ends in a submission
  completed?: true
  visitId: string
  formId: string
  formName?: string
  answers: unknown[]
  hiddenFields: unknown[]
  ip?: string
}

/**
 * Posts what the respondent has answered so far. Not queued and not retried:
 * the next answered question sends everything again.
 */
export async function deliverPartialResponse(
  config: AppConfig,
  payload: PartialResponsePayload
): Promise<string> {
  const { lookup, url: endpointUrl } = await assertSafeOutboundRequest(config.endpointUrl)

  const response = got.stream.post(endpointUrl.toString(), {
    followRedirect: false,
    lookup,
    retry: 0,
    timeout: {
      connect: 5_000,
      secureConnect: 5_000,
      send: 5_000,
      response: 10_000,
      socket: 10_000,
      request: 15_000
    },
    body: JSON.stringify(payload),
    headers: { 'content-type': 'application/json' }
  })

  return readLimitedWebhookResponse(response)
}

export default defineApp({
  id: 'partialresponses',
  name: 'Partial responses',
  description:
    "Sends what a respondent has answered so far to a URL each time they answer a question, so you can follow up with people who started the form and didn't finish it. The body has the webhook format plus \"partial\": true, and a last one with \"completed\": true is sent if they do submit. File uploads, signatures and payments are never included.",
  icon: '/static/partialresponses.svg',
  settings: [
    {
      type: 'url',
      name: 'endpointUrl',
      label: 'Endpoint URL',
      placeholder: 'https://webhook.example.com',
      required: true
    },
    {
      type: 'switch',
      name: 'requireTerms',
      label: 'Only after the terms are accepted',
      description:
        'Nothing is sent until the respondent has accepted a "Legal terms" question of the form. Put that question before the ones you want to capture. Turn it off only if you have another legal basis to keep unfinished responses.',
      defaultValue: true
    }
  ],
  validate: async config => {
    await assertSafeOutboundUrl(config.endpointUrl)
  },
  // The page only learns that partial responses are on, never the endpoint
  page: config => ({
    enabled: '1',
    terms: termsFlag(config)
  })
})
