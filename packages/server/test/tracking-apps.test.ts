import assert from 'assert'

import { validateAppConfig } from '../src/apps/validate-config'
import { normalizeSubmissionHiddenFields } from '../src/utils/submission'

import googleads, { normalizeConversionLabel } from '../src/apps/googleads'
import googleanalytics from '../src/apps/googleanalytics'
import googletagmanager from '../src/apps/googletagmanager'
import metapixel from '../src/apps/metapixel'

const FORM = { id: 'form-1' } as any

// --- the four tracking apps ---------------------------------------------------

function testTrackingAppsOnlyRunOnThePage() {
  for (const app of [metapixel, googleanalytics, googleads, googletagmanager]) {
    assert.strictEqual(typeof app.page, 'function', app.id)
    assert.strictEqual(app.run, undefined, app.id)
    assert.deepStrictEqual(app.auth, { type: 'none' }, app.id)
  }
}

async function testSavingNormalisesIds() {
  assert.deepStrictEqual(await validateAppConfig(metapixel, { pixelId: ' 1234567890123456 ' }, { form: FORM }), {
    pixelId: '1234567890123456',
    requireConsent: true
  })
  assert.deepStrictEqual(
    await validateAppConfig(googleanalytics, { measurementId: 'g-abc123def4', requireConsent: false }, { form: FORM }),
    { measurementId: 'G-ABC123DEF4', requireConsent: false }
  )
  assert.deepStrictEqual(
    await validateAppConfig(
      googleads,
      { conversionId: 'aw-123456789', conversionLabel: 'AW-123456789/AbC-D_efG' },
      { form: FORM }
    ),
    { conversionId: 'AW-123456789', conversionLabel: 'AbC-D_efG', requireConsent: true }
  )
  assert.deepStrictEqual(await validateAppConfig(googletagmanager, { containerId: 'gtm-abc1234' }, { form: FORM }), {
    containerId: 'GTM-ABC1234',
    requireConsent: true
  })
}

async function testSavingRejectsWhatCouldBecomeAScriptUrl() {
  const bad: Array<[any, Record<string, string>]> = [
    [metapixel, { pixelId: '123"><script>' }],
    [metapixel, { pixelId: 'abc' }],
    [googleanalytics, { measurementId: 'UA-12345-1' }],
    [googleanalytics, { measurementId: 'G-ABC&x=1' }],
    [googleads, { conversionId: 'AW-1', conversionLabel: 'label' }],
    [googleads, { conversionId: 'AW-123456789', conversionLabel: 'a/b?c' }],
    [googletagmanager, { containerId: 'GTM-ABC1234&l=x' }]
  ]

  for (const [app, config] of bad) {
    await assert.rejects(() => validateAppConfig(app, config, { form: FORM }), undefined, JSON.stringify(config))
  }
}

function testThePageGetsOnlyIdsAndTheConsentFlag() {
  assert.deepStrictEqual(metapixel.page!({ pixelId: '1234567890123456', requireConsent: true, extra: 'x' }), {
    pixelId: '1234567890123456',
    consent: '1'
  })
  assert.deepStrictEqual(googleanalytics.page!({ measurementId: 'G-ABC123DEF4', requireConsent: false }), {
    measurementId: 'G-ABC123DEF4',
    consent: '0'
  })
  // A config saved without the switch still asks for consent
  assert.deepStrictEqual(googleads.page!({ conversionId: 'AW-123456789', conversionLabel: 'AbC-D_efG' }), {
    conversionId: 'AW-123456789',
    conversionLabel: 'AbC-D_efG',
    consent: '1'
  })
  assert.deepStrictEqual(googletagmanager.page!({ containerId: 'GTM-ABC1234', requireConsent: true }), {
    containerId: 'GTM-ABC1234',
    consent: '1'
  })
  // An id that went bad in storage never reaches the page
  assert.throws(() => metapixel.page!({ pixelId: 'x' }))
}

function testConversionLabelsKeepTheirCase() {
  assert.strictEqual(normalizeConversionLabel(' AbC-D_efG-h12 '), 'AbC-D_efG-h12')
  assert.throws(() => normalizeConversionLabel(''))
}

// --- where the respondent came from -------------------------------------------

function testKnownTrackingNamesAreStoredWithoutBeingDeclared() {
  const result = normalizeSubmissionHiddenFields(
    [{ id: 'h1', name: 'plano' }],
    [
      { id: 'h1', name: 'plano', value: 'ouro' },
      { id: 'auto_gclid', name: 'gclid', value: ' abc123 ' },
      { id: 'auto_utm_source', name: 'utm_source', value: 'google' },
      { id: 'auto_event_id', name: 'event_id', value: 'e-1' },
      { id: 'x', name: 'is_admin', value: 'true' },
      { id: 'auto_fbclid', name: 'fbclid', value: '' }
    ] as any
  )

  assert.deepStrictEqual(result, [
    { id: 'h1', name: 'plano', value: 'ouro' },
    { id: 'auto_utm_source', name: 'utm_source', value: 'google' },
    { id: 'auto_gclid', name: 'gclid', value: 'abc123' },
    { id: 'auto_event_id', name: 'event_id', value: 'e-1' }
  ])
}

function testADeclaredNameIsNeverDuplicated() {
  // The form declares utm_source itself: its field is the only one stored, even unanswered
  assert.deepStrictEqual(
    normalizeSubmissionHiddenFields(
      [{ id: 'h1', name: 'utm_source' }],
      [{ id: 'h1', name: 'utm_source', value: 'meta' }] as any
    ),
    [{ id: 'h1', name: 'utm_source', value: 'meta' }]
  )
  assert.deepStrictEqual(
    normalizeSubmissionHiddenFields([{ id: 'h1', name: 'utm_source' }], [
      { id: 'other', name: 'gclid', value: 'g' },
      { id: 'auto_gclid', name: 'gclid', value: 'second' }
    ] as any),
    [{ id: 'auto_gclid', name: 'gclid', value: 'g' }]
  )
}

function testLongAndNonTextValuesAreCut() {
  const result = normalizeSubmissionHiddenFields([], [
    { id: 'a', name: 'referrer', value: 'x'.repeat(5000) },
    { id: 'b', name: 'gclid', value: { $ne: null } },
    { id: 'c', name: 'fbclid', value: 123 }
  ] as any)

  assert.strictEqual(result.length, 1)
  assert.strictEqual(result[0].name, 'referrer')
  assert.strictEqual(result[0].value!.length, 1000)
}

async function run() {
  testTrackingAppsOnlyRunOnThePage()
  await testSavingNormalisesIds()
  await testSavingRejectsWhatCouldBecomeAScriptUrl()
  testThePageGetsOnlyIdsAndTheConsentFlag()
  testConversionLabelsKeepTheirCase()
  testKnownTrackingNamesAreStoredWithoutBeingDeclared()
  testADeclaredNameIsNeverDuplicated()
  testLongAndNonTextValuesAreCut()
}

if (require.main === module) {
  run().catch(error => {
    process.stderr.write(`${error instanceof Error ? (error.stack ?? error.message) : error}\n`)
    process.exitCode = 1
  })
}
