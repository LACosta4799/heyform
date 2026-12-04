export const DROPOFF_OPENED = '$opened'
export const DROPOFF_SUBMITTED = '$submitted'

export interface DropoffStep {
  step: string
  count: number
}

export interface DropoffRow {
  step: string
  title?: string
  count: number
  // Share of the visits that opened the form, 0 to 100
  percent: number
  // Visits that reached the previous row and not this one
  lost: number
  isBiggestLoss: boolean
}

/**
 * The funnel rows in the order of the form: opened, each question, submitted.
 * Counts of questions no longer in the form are ignored. A question a logic
 * jump lets respondents skip can show fewer visits than the one after it, so
 * its loss is never negative.
 */
export function buildDropoffRows(
  questions: Array<{ id: string; title?: string }>,
  steps: DropoffStep[] = []
): DropoffRow[] {
  const counts = new Map(steps.map(row => [row.step, row.count]))
  const opened = counts.get(DROPOFF_OPENED) || 0

  if (opened < 1) {
    return []
  }

  const ordered = [
    { id: DROPOFF_OPENED },
    ...questions,
    { id: DROPOFF_SUBMITTED }
  ] as Array<{ id: string; title?: string }>

  let previous = opened
  const rows = ordered.map(({ id, title }) => {
    // A visit can't be counted on a step more often than it opened the form
    const count = Math.min(counts.get(id) || 0, opened)
    const row: DropoffRow = {
      step: id,
      title,
      count,
      percent: Math.round((count * 1000) / opened) / 10,
      lost: Math.max(0, previous - count),
      isBiggestLoss: false
    }

    previous = count
    return row
  })

  const biggest = rows.reduce((prev, next) => (next.lost > prev.lost ? next : prev), rows[0])

  if (biggest.lost > 0) {
    biggest.isBiggestLoss = true
  }

  return rows
}
