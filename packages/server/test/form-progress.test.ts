// Drop-off funnel: a visit reports each step once (opened, a question, submitted), only for
// steps the form has, and only with a valid open token. Nothing but counters is stored.
import { FieldKindEnum } from '@heyform-inc/shared-types-enums'
import * as assert from 'assert'

import { TrackFormProgressResolver } from '../src/resolver/endpoint/track-form-progress.resolver'
import { formProgressDay } from '../src/service/form-progress.service'
import { assertOpenToken } from '../src/utils/endpoint'
import { FormProgressSeen, formProgressSteps } from '../src/utils/form-progress'

const field = (id: string, kind: FieldKindEnum, properties: any = {}) => ({
  id,
  title: id,
  kind,
  validations: {},
  properties
})

const form = {
  id: 'form_1',
  suspended: false,
  fields: [
    field('hello', FieldKindEnum.WELCOME),
    field('terms', FieldKindEnum.LEGAL_TERMS),
    field('note', FieldKindEnum.STATEMENT),
    field('group', FieldKindEnum.GROUP, {
      fields: [field('phone', FieldKindEnum.PHONE_NUMBER), field('name', FieldKindEnum.SHORT_TEXT)]
    }),
    field('bye', FieldKindEnum.THANK_YOU)
  ],
  settings: { active: true }
}

function testOnlyQuestionsAndTheTwoEndsAreSteps() {
  assert.deepStrictEqual([...formProgressSteps(form)], ['$opened', 'terms', 'phone', 'name', '$submitted'])
}

function testAStepCountsOncePerVisit() {
  const seen = new FormProgressSeen(1_000, 2, 3)

  assert.strictEqual(seen.add('a', 'q1', 0), true)
  assert.strictEqual(seen.add('a', 'q1', 1), false)
  assert.strictEqual(seen.add('a', 'q2', 1), true)
  assert.strictEqual(seen.add('b', 'q1', 1), true)
  // No more than maxSteps per visit
  assert.strictEqual(seen.add('a', 'q3', 2), true)
  assert.strictEqual(seen.add('a', 'q4', 2), false)
  // Expired: a new visit
  assert.strictEqual(seen.add('a', 'q1', 1_001), true)
  // Full of live visits: still takes a new one
  assert.strictEqual(seen.add('c', 'q1', 1_002), true)
}

function testDaysAreUtc() {
  assert.strictEqual(formProgressDay(new Date('2026-12-04T23:59:59Z')), '2026-12-04')
}

function resolverFor(formOverride: any = form, tokenFormId = 'form_1') {
  const counted: string[] = []
  const now = Math.floor(Date.now() / 1_000)
  const resolver = new TrackFormProgressResolver(
    { decryptToken: () => ({ formId: tokenFormId, timestamp: now - 30 }), assertOpenToken } as any,
    { findById: async () => (formOverride ? structuredClone(formOverride) : null) } as any,
    {
      increment: async (formId: string, step: string) => {
        counted.push(`${formId}:${step}`)
      }
    } as any
  )
  const track = (step: string, openToken = 't') =>
    resolver.trackFormProgress({ formId: 'form_1', step, openToken } as any)

  return { counted, track }
}

async function testAVisitIsCountedStepByStep() {
  const { counted, track } = resolverFor()

  assert.strictEqual(await track('$opened'), true)
  assert.strictEqual(await track('terms'), true)
  assert.strictEqual(await track('terms'), false)
  assert.strictEqual(await track('phone'), true)
  assert.strictEqual(await track('$submitted'), true)
  // Another visit counts again
  assert.strictEqual(await track('terms', 'other'), true)
  assert.deepStrictEqual(counted, [
    'form_1:$opened',
    'form_1:terms',
    'form_1:phone',
    'form_1:$submitted',
    'form_1:terms'
  ])
}

async function testUnknownStepsAndBadVisitsCountNothing() {
  const known = resolverFor()

  assert.strictEqual(await known.track('hello'), false)
  assert.strictEqual(await known.track('group'), false)
  assert.strictEqual(await known.track('made-up'), false)
  assert.strictEqual(await known.track('$anything'), false)

  const closed = resolverFor({ ...form, settings: { active: false } })
  await assert.rejects(closed.track('terms'))

  const missing = resolverFor(null)
  await assert.rejects(missing.track('terms'))

  const otherForm = resolverFor(form, 'form_2')
  await assert.rejects(otherForm.track('terms'), /Invalid form token/)

  assert.strictEqual(
    known.counted.length + closed.counted.length + missing.counted.length + otherForm.counted.length,
    0
  )
}

async function run() {
  testOnlyQuestionsAndTheTwoEndsAreSteps()
  testAStepCountsOncePerVisit()
  testDaysAreUtc()
  await testAVisitIsCountedStepByStep()
  await testUnknownStepsAndBadVisitsCountNothing()
}

if (require.main === module) {
  run().catch(error => {
    process.stderr.write(`${error instanceof Error ? (error.stack ?? error.message) : error}\n`)
    process.exitCode = 1
  })
}
