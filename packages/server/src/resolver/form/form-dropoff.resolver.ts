import { Auth, FormGuard } from '@decorator'
import { FormAnalyticInput, FormDropoffType } from '@graphql'
import { date } from '@heyform-inc/utils'
import { FormAnalyticRangeEnum } from '@model'
import { Args, Query, Resolver } from '@nestjs/graphql'
import { FormProgressService } from '@service'

const RANGE_START: Record<FormAnalyticRangeEnum, [number, 'days' | 'months' | 'years']> = {
  [FormAnalyticRangeEnum.WEEK]: [7, 'days'],
  [FormAnalyticRangeEnum.MONTH]: [1, 'months'],
  [FormAnalyticRangeEnum.THREE_MONTH]: [3, 'months'],
  [FormAnalyticRangeEnum.SIX_MONTH]: [6, 'months'],
  [FormAnalyticRangeEnum.YEAR]: [1, 'years']
}

@Resolver()
@Auth()
export class FormDropoffResolver {
  constructor(private readonly formProgressService: FormProgressService) {}

  /** How many visits reached each step of the form in the range. */
  @Query(returns => FormDropoffType)
  @FormGuard()
  async formDropoff(@Args('input') input: FormAnalyticInput): Promise<FormDropoffType> {
    const now = date()
    const [amount, unit] = RANGE_START[input.range]
    const totals = await this.formProgressService.totals(
      input.formId,
      now.subtract(amount, unit).toDate(),
      now.toDate()
    )

    return {
      steps: Object.entries(totals).map(([step, count]) => ({ step, count }))
    }
  }
}
