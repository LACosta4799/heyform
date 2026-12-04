import { FieldKindEnum } from '@heyform-inc/shared-types-enums'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import {
  createPartialResponseSender,
  hasAcceptedTerms,
  partialResponseValues,
  partialResponsesConfig
} from '../src/pages/form/Render/utils/partial-response'

const FIELDS: any[] = [
  { id: 'terms', kind: FieldKindEnum.LEGAL_TERMS },
  {
    id: 'group',
    kind: FieldKindEnum.GROUP,
    properties: {
      fields: [
        { id: 'phone', kind: FieldKindEnum.PHONE_NUMBER },
        { id: 'file', kind: FieldKindEnum.FILE_UPLOAD }
      ]
    }
  },
  { id: 'sign', kind: FieldKindEnum.SIGNATURE },
  { id: 'story', kind: FieldKindEnum.LONG_TEXT }
]

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

test('the app is on only when the page config says so, and waits for the terms by default', () => {
  expect(partialResponsesConfig(undefined)).toBeUndefined()
  expect(partialResponsesConfig({ metapixel: { pixelId: '1' } })).toBeUndefined()
  expect(partialResponsesConfig({ partialresponses: { enabled: '0' } })).toBeUndefined()
  expect(partialResponsesConfig({ partialresponses: { enabled: '1' } })).toEqual({ requireTerms: true })
  expect(partialResponsesConfig({ partialresponses: { enabled: '1', terms: '1' } })).toEqual({
    requireTerms: true
  })
  expect(partialResponsesConfig({ partialresponses: { enabled: '1', terms: '0' } })).toEqual({
    requireTerms: false
  })
})

test('nothing is sent before the terms are accepted', () => {
  expect(hasAcceptedTerms(FIELDS, { phone: '+5537999112233' })).toBe(false)
  expect(hasAcceptedTerms(FIELDS, { terms: false })).toBe(false)
  expect(hasAcceptedTerms(FIELDS, { terms: true })).toBe(true)

  expect(partialResponseValues({ requireTerms: true }, FIELDS, { phone: '+5537999112233' })).toBeUndefined()
  expect(
    partialResponseValues({ requireTerms: true }, FIELDS, { terms: true, phone: '+5537999112233' })
  ).toEqual({ terms: true, phone: '+5537999112233' })
  expect(partialResponseValues({ requireTerms: false }, FIELDS, { phone: '+5537999112233' })).toEqual({
    phone: '+5537999112233'
  })
})

test('files, signatures and blank answers stay on the page', () => {
  expect(
    partialResponseValues({ requireTerms: false }, FIELDS, {
      phone: '+5537999112233',
      file: { name: 'a.pdf' },
      sign: 'data:image/png;base64,AAAA',
      story: '',
      other: undefined
    })
  ).toEqual({ phone: '+5537999112233' })
  expect(partialResponseValues({ requireTerms: false }, FIELDS, { story: '' })).toBeUndefined()
})

test('quick answers are sent once, with the latest values', () => {
  const send = vi.fn()
  const sender = createPartialResponseSender(send, 1500)

  sender.push({ a: 1 })
  vi.advanceTimersByTime(1000)
  sender.push({ a: 1, b: 2 })
  vi.advanceTimersByTime(1499)
  expect(send).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(send).toHaveBeenCalledTimes(1)
  expect(send).toHaveBeenCalledWith({ a: 1, b: 2 })
})

test('leaving the page sends what is waiting; submitting drops it', () => {
  const send = vi.fn()
  const leaving = createPartialResponseSender(send, 1500)

  leaving.push({ a: 1 })
  leaving.flush()
  expect(send).toHaveBeenCalledTimes(1)
  leaving.flush()
  vi.advanceTimersByTime(5000)
  expect(send).toHaveBeenCalledTimes(1)

  const submitted = createPartialResponseSender(send, 1500)

  submitted.push({ a: 1 })
  submitted.stop()
  submitted.flush()
  submitted.push({ a: 2 })
  vi.advanceTimersByTime(5000)
  expect(send).toHaveBeenCalledTimes(1)
})
