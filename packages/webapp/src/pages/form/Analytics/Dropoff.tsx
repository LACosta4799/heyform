import { QUESTION_FIELD_KINDS } from '@heyform-inc/shared-types-enums'
import { useRequest } from 'ahooks'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormService } from '@/services'
import { useParam } from '@/utils'
import { flattenFields, htmlUtils } from '@heyform-inc/answer-utils'
import { helper } from '@heyform-inc/utils'

import { Select, Skeleton } from '@/components'
import { useFormStore } from '@/store'

import { DROPOFF_OPENED, DROPOFF_SUBMITTED, buildDropoffRows } from './dropoff'

const RANGES = ['7d', '1m', '3m', '6m', '1y'].map(value => ({
  label: `form.analytics.${value}`,
  value
}))

// How far respondents get in the form: opened, each question, submitted
export default function FormAnalyticsDropoff() {
  const { t } = useTranslation()

  const { formId } = useParam()
  const { form } = useFormStore()
  const [range, setRange] = useState('7d')

  const { loading, data } = useRequest(async () => FormService.dropoff(formId, range), {
    refreshDeps: [formId, range]
  })

  const rows = useMemo(() => {
    const questions = flattenFields(form?.drafts)
      .filter(field => QUESTION_FIELD_KINDS.includes(field.kind))
      .map(field => ({
        id: field.id,
        title: helper.isArray(field.title)
          ? htmlUtils.plain(htmlUtils.serialize(field.title as any))
          : (field.title as string | undefined)
      }))

    return buildDropoffRows(questions, data?.steps)
  }, [form?.drafts, data])

  function label(step: string, title?: string) {
    if (step === DROPOFF_OPENED) {
      return t('form.analytics.dropoff.opened')
    }

    if (step === DROPOFF_SUBMITTED) {
      return t('form.analytics.dropoff.submitted')
    }

    return title || step
  }

  return (
    <>
      <div className="mt-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-base/6 font-semibold">{t('form.analytics.dropoff.headline')}</h2>
          <p className="text-secondary mt-1 max-w-2xl text-sm/6">
            {t('form.analytics.dropoff.description')}
          </p>
        </div>
        <Select
          className="w-full sm:w-40"
          value={range}
          options={RANGES}
          placeholder={t('form.analytics.7d')}
          disabled={loading}
          multiLanguage
          onChange={setRange}
        />
      </div>

      <Skeleton className="mt-4 h-24" loading={loading}>
        {rows.length < 1 ? (
          <p className="text-secondary mt-4 text-sm/6">{t('form.analytics.dropoff.empty')}</p>
        ) : (
          <ol className="mt-4 space-y-2" data-heyform-dropoff>
            {rows.map(row => (
              <li key={row.step}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm/6">
                  <span className="min-w-0 truncate font-medium">{label(row.step, row.title)}</span>
                  <span className="text-secondary shrink-0">
                    {t('form.analytics.dropoff.visits', { count: row.count })}
                    {' · '}
                    {t('form.analytics.dropoff.ofOpened', { percent: row.percent })}
                    {row.lost > 0 && (
                      <span className={row.isBiggestLoss ? 'font-medium text-red-600' : undefined}>
                        {' · '}
                        {t('form.analytics.dropoff.lost', { count: row.lost })}
                        {row.isBiggestLoss && ` (${t('form.analytics.dropoff.biggest')})`}
                      </span>
                    )}
                  </span>
                </div>
                <div className="bg-accent-light mt-1 h-2 overflow-hidden rounded-full">
                  <div
                    className="bg-primary h-full rounded-full"
                    style={{ width: `${Math.max(row.percent, row.count > 0 ? 1 : 0)}%` }}
                  />
                </div>
              </li>
            ))}
          </ol>
        )}
      </Skeleton>
    </>
  )
}
