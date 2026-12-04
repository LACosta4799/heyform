// "Partial responses" app: what a respondent answered so far is passed on to the app's endpoint,
// only with the terms accepted (unless the form owner turned that off), never with files,
// signatures or payments, and never without the visit's event_id.
import { FieldKindEnum } from '@heyform-inc/shared-types-enums'
import * as assert from 'assert'

import partialresponses, { termsFlag } from '../src/apps/partialresponses'
import { validateAppConfig } from '../src/apps/validate-config'
import { IntegrationStatusEnum } from '../src/model'
import { SavePartialResponseResolver } from '../src/resolver/endpoint/save-partial-response.resolver'
import { assertOpenToken } from '../src/utils/endpoint'
import {
  PartialResponseLimiter,
  hasAcceptedTerms,
  partialResponseAnswers,
  partialVisitId
} from '../src/utils/partial-response'

const question = (id: string, kind: FieldKindEnum, required = false) => ({
  id,
  title: id,
  kind,
  validations: { required },
  properties: {}
})

const form = {
  id: 'form_1',
  teamId: 'team_1',
  name: 'Contact',
  suspended: false,
  fields: [
    question('terms', FieldKindEnum.LEGAL_TERMS, true),
    question('phone', FieldKindEnum.SHORT_TEXT, true),
    question('email', FieldKindEnum.EMAIL, true),
    question('file', FieldKindEnum.FILE_UPLOAD),
    question('sign', FieldKindEnum.SIGNATURE),
    question('story', FieldKindEnum.LONG_TEXT, true),
    { id: 'end', title: 'end', kind: FieldKindEnum.THANK_YOU, properties: {} }
  ],
  hiddenFields: [],
  logics: [],
  variables: [] as any[],
  settings: { active: true, displayIpAddress: true }
}

const VISIT = { id: 'auto_event_id', name: 'event_id', value: 'visit-12345678' }

function testOnlyValidAnswersSoFarAreKept() {
  const answers = partialResponseAnswers(form, {
    terms: true,
    phone: '37999112233',
    email: 'not-an-email',
    file: { filename: 'a.pdf', url: 'https://example.com/a.pdf', size: 1 },
    sign: 'data:image/png;base64,AAAA'
  })

  // The half-typed email, the file, the signature and the unanswered question are left out,
  // and the missing required answers raise nothing
  assert.deepStrictEqual(
    answers.map(answer => answer.id),
    ['terms', 'phone']
  )
  assert.strictEqual(answers[1].kind, FieldKindEnum.SHORT_TEXT)
  assert.strictEqual(answers[1].title, 'phone')
  assert.deepStrictEqual(partialResponseAnswers(form, {}), [])
  assert.deepStrictEqual(partialResponseAnswers(form, undefined as any), [])
}

function testTermsCountOnlyWhenAccepted() {
  assert.strictEqual(hasAcceptedTerms(partialResponseAnswers(form, { terms: true })), true)
  assert.strictEqual(hasAcceptedTerms(partialResponseAnswers(form, { terms: false, phone: '1' })), false)
  assert.strictEqual(hasAcceptedTerms(partialResponseAnswers(form, { phone: '1' })), false)
}

function testTheVisitIdComesFromTheEventId() {
  assert.strictEqual(partialVisitId([VISIT]), 'visit-12345678')
  assert.strictEqual(partialVisitId([{ ...VISIT, value: 'short' }]), undefined)
  assert.strictEqual(partialVisitId([{ ...VISIT, value: 'has spaces and/slashes' }]), undefined)
  assert.strictEqual(partialVisitId([{ id: 'x', name: 'utm_source', value: 'visit-12345678' }]), undefined)
}

function testTheLimiterCountsEachOpenToken() {
  const limiter = new PartialResponseLimiter(2, 1_000, 2)

  assert.strictEqual(limiter.take('a', 0), true)
  assert.strictEqual(limiter.take('a', 1), true)
  assert.strictEqual(limiter.take('a', 2), false)
  assert.strictEqual(limiter.take('b', 2), true)
  // Expired: counts again
  assert.strictEqual(limiter.take('a', 1_001), true)
  // Full of live visits: still accepts a new one
  assert.strictEqual(limiter.take('c', 1_002), true)
  assert.strictEqual(limiter.take('d', 1_003), true)
}

async function testTheAppOnlyTellsThePageThatItIsOn() {
  assert.strictEqual(partialresponses.run, undefined)
  assert.deepStrictEqual(
    partialresponses.page!({ endpointUrl: 'https://crm.example.com/hook/secret', requireTerms: true }),
    { enabled: '1', terms: '1' }
  )
  assert.deepStrictEqual(
    partialresponses.page!({ endpointUrl: 'https://crm.example.com/hook/secret', requireTerms: false }),
    { enabled: '1', terms: '0' }
  )
  // A config saved without the switch waits for the terms
  assert.strictEqual(termsFlag({}), '1')

  await assert.rejects(
    validateAppConfig(partialresponses, { endpointUrl: 'http://127.0.0.1/hook' }, { form: { id: 'f' } as any })
  )
}

interface Sent {
  config: any
  payload: any
}

function resolverFor(integration: any, formOverride: any = form) {
  const sent: Sent[] = []
  const now = Math.floor(Date.now() / 1_000)
  const resolver = new SavePartialResponseResolver(
    { decryptToken: () => ({ formId: 'form_1', timestamp: now - 30 }), assertOpenToken } as any,
    { findById: async () => structuredClone(formOverride) } as any,
    { findAllInFormByApps: async () => (integration ? [integration] : []) } as any
  )

  ;(resolver as any).deliver = async (config: any, payload: any) => {
    sent.push({ config, payload })
    return ''
  }

  const save = (
    answers: Record<string, any>,
    hiddenFields: any[] = [VISIT],
    openToken = 't',
    completed?: boolean
  ) =>
    resolver.savePartialResponse(
      { ip: '203.0.113.10', deviceId: 'd', lang: 'en', userAgent: {} } as any,
      'anonymous_1',
      { formId: 'form_1', answers, hiddenFields, openToken, completed } as any
    )

  return { sent, save }
}

const integration = (config: Record<string, any>, status = IntegrationStatusEnum.ACTIVE) => ({
  status,
  config: new Map(Object.entries({ endpointUrl: 'https://crm.example.com/hook', ...config }))
})

async function testAnAcceptedPartialResponseIsPassedOn() {
  const { sent, save } = resolverFor(integration({ requireTerms: true }))

  assert.strictEqual(
    await save({ terms: true, phone: '37999112233' }, [VISIT, { id: 'x', name: 'gclid', value: 'G-1' }]),
    true
  )
  assert.strictEqual(sent.length, 1)
  assert.strictEqual(sent[0].config.endpointUrl, 'https://crm.example.com/hook')

  const { payload } = sent[0]

  assert.strictEqual(payload.id, 'partial-visit-12345678')
  assert.strictEqual(payload.partial, true)
  assert.strictEqual(payload.visitId, 'visit-12345678')
  assert.strictEqual(payload.formId, 'form_1')
  assert.strictEqual(payload.formName, 'Contact')
  assert.strictEqual(payload.ip, '203.0.113.10')
  assert.deepStrictEqual(
    payload.answers.map((answer: any) => answer.id),
    ['terms', 'phone']
  )
  assert.deepStrictEqual(
    payload.hiddenFields.map((field: any) => field.name).sort(),
    ['event_id', 'gclid']
  )
}

async function testNothingLeavesWithoutTheTermsOrTheVisit() {
  const strict = resolverFor(integration({}))

  assert.strictEqual(await strict.save({ phone: '37999112233' }), false)
  assert.strictEqual(await strict.save({ terms: false, phone: '37999112233' }), false)
  assert.strictEqual(await strict.save({}), false)
  assert.strictEqual(await strict.save({ terms: true, phone: '37999112233' }, []), false)
  assert.strictEqual(strict.sent.length, 0)

  // The form owner turned the terms requirement off
  const loose = resolverFor(integration({ requireTerms: false }))

  assert.strictEqual(await loose.save({ phone: '37999112233' }), true)
  assert.strictEqual(loose.sent.length, 1)
}

async function testASubmittedVisitIsReportedWithoutAnswers() {
  const { sent, save } = resolverFor(integration({}))

  assert.strictEqual(
    await save({ terms: true, phone: '37999112233' }, [VISIT, { id: 'x', name: 'gclid', value: 'G-1' }], 't', true),
    true
  )
  assert.deepStrictEqual(sent[0].payload, {
    id: 'partial-visit-12345678',
    partial: true,
    completed: true,
    visitId: 'visit-12345678',
    formId: 'form_1',
    formName: 'Contact',
    answers: [],
    hiddenFields: [VISIT]
  })
  // Without the visit there is nothing to report
  assert.strictEqual(await save({}, [], 't', true), false)
  assert.strictEqual(sent.length, 1)
}

async function testNothingLeavesWhenTheAppIsNotConnected() {
  const none = resolverFor(undefined)
  const disabled = resolverFor(integration({}, IntegrationStatusEnum.DISABLED))

  assert.strictEqual(await none.save({ terms: true, phone: '1' }), false)
  assert.strictEqual(await disabled.save({ terms: true, phone: '1' }), false)
  assert.strictEqual(none.sent.length + disabled.sent.length, 0)
}

async function testClosedFormsAndOversizedAnswersAreRejected() {
  const closed = resolverFor(integration({}), { ...form, settings: { active: false } })
  await assert.rejects(closed.save({ terms: true, phone: '1' }))

  const suspended = resolverFor(integration({}), { ...form, suspended: true })
  await assert.rejects(suspended.save({ terms: true, phone: '1' }))

  const big = resolverFor(integration({}))
  await assert.rejects(big.save({ terms: true, story: 'x'.repeat(70_000) }), /too large/)
  assert.strictEqual(closed.sent.length + suspended.sent.length + big.sent.length, 0)
}

async function testAVisitCannotSendWithoutEnd() {
  const { sent, save } = resolverFor(integration({}))
  let rejected = 0

  for (let i = 0; i < 100; i++) {
    await save({ terms: true, phone: '37999112233' }).catch(() => rejected++)
  }

  assert.strictEqual(sent.length, 80)
  assert.strictEqual(rejected, 20)
  // Another opening of the form has its own count
  assert.strictEqual(await save({ terms: true, phone: '37999112233' }, [VISIT], 'other-token'), true)
}

async function testADeliveryFailureDoesNotReachTheRespondent() {
  const now = Math.floor(Date.now() / 1_000)
  const instance = new SavePartialResponseResolver(
    { decryptToken: () => ({ formId: 'form_1', timestamp: now - 30 }), assertOpenToken } as any,
    { findById: async () => structuredClone(form) } as any,
    { findAllInFormByApps: async () => [integration({})] } as any
  )
  const warnings: string[] = []

  ;(instance as any).deliver = async () => {
    throw new Error('endpoint is down')
  }
  ;(instance as any).logger = { warn: (message: string) => warnings.push(message) }

  assert.strictEqual(
    await instance.savePartialResponse(
      { ip: '203.0.113.10' } as any,
      'anonymous_1',
      { formId: 'form_1', answers: { terms: true, phone: '1' }, hiddenFields: [VISIT], openToken: 't' } as any
    ),
    true
  )
  await new Promise(resolve => setImmediate(resolve))
  assert.strictEqual(warnings.length, 1)
  assert.match(warnings[0], /endpoint is down/)
}

async function run() {
  testOnlyValidAnswersSoFarAreKept()
  testTermsCountOnlyWhenAccepted()
  testTheVisitIdComesFromTheEventId()
  testTheLimiterCountsEachOpenToken()
  await testTheAppOnlyTellsThePageThatItIsOn()
  await testAnAcceptedPartialResponseIsPassedOn()
  await testNothingLeavesWithoutTheTermsOrTheVisit()
  await testASubmittedVisitIsReportedWithoutAnswers()
  await testNothingLeavesWhenTheAppIsNotConnected()
  await testClosedFormsAndOversizedAnswersAreRejected()
  await testAVisitCannotSendWithoutEnd()
  await testADeliveryFailureDoesNotReachTheRespondent()
}

if (require.main === module) {
  run().catch(error => {
    process.stderr.write(`${error instanceof Error ? (error.stack ?? error.message) : error}\n`)
    process.exitCode = 1
  })
}
