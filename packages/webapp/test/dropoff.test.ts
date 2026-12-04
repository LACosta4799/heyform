import { expect, test } from 'vitest'

import { buildDropoffRows } from '../src/pages/form/Analytics/dropoff'

const QUESTIONS = [
  { id: 'terms', title: 'Terms' },
  { id: 'phone', title: 'Phone' },
  { id: 'story', title: 'Story' }
]

test('rows follow the form: opened, each question, submitted', () => {
  const rows = buildDropoffRows(QUESTIONS, [
    { step: 'story', count: 10 },
    { step: '$submitted', count: 8 },
    { step: '$opened', count: 40 },
    { step: 'terms', count: 30 },
    { step: 'phone', count: 12 },
    { step: 'removed-question', count: 99 }
  ])

  expect(rows.map(row => [row.step, row.count, row.percent, row.lost])).toEqual([
    ['$opened', 40, 100, 0],
    ['terms', 30, 75, 10],
    ['phone', 12, 30, 18],
    ['story', 10, 25, 2],
    ['$submitted', 8, 20, 2]
  ])
  expect(rows.filter(row => row.isBiggestLoss).map(row => row.step)).toEqual(['phone'])
  expect(rows[1].title).toBe('Terms')
})

test('nothing to show before the first visit', () => {
  expect(buildDropoffRows(QUESTIONS, [])).toEqual([])
  expect(buildDropoffRows(QUESTIONS, undefined)).toEqual([])
  expect(buildDropoffRows(QUESTIONS, [{ step: 'terms', count: 3 }])).toEqual([])
})

test('a question skipped by a jump never shows a negative loss, and no step exceeds the visits', () => {
  const rows = buildDropoffRows(QUESTIONS, [
    { step: '$opened', count: 10 },
    { step: 'terms', count: 10 },
    { step: 'phone', count: 2 },
    { step: 'story', count: 9 },
    { step: '$submitted', count: 12 }
  ])

  expect(rows.map(row => row.lost)).toEqual([0, 0, 8, 0, 0])
  expect(rows[4].count).toBe(10)
  expect(rows[4].percent).toBe(100)
})

test('nobody left: no row is the biggest loss', () => {
  const rows = buildDropoffRows(QUESTIONS.slice(0, 1), [
    { step: '$opened', count: 3 },
    { step: 'terms', count: 3 },
    { step: '$submitted', count: 3 }
  ])

  expect(rows.some(row => row.isBiggestLoss)).toBe(false)
})
