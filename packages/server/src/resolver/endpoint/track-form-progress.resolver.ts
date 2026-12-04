import { BadRequestException, UseGuards } from '@nestjs/common'

import { TrackFormProgressInput } from '@graphql'
import { EndpointAnonymousIdGuard } from '@guard'
import { timestamp } from '@heyform-inc/utils'
import { Args, Mutation, Resolver } from '@nestjs/graphql'
import { EndpointService, FormProgressService, FormService } from '@service'
import { FormProgressSeen, formProgressSteps } from '@utils'

@Resolver()
@UseGuards(EndpointAnonymousIdGuard)
export class TrackFormProgressResolver {
  private readonly seen = new FormProgressSeen()

  constructor(
    private readonly endpointService: EndpointService,
    private readonly formService: FormService,
    private readonly formProgressService: FormProgressService
  ) {}

  /**
   * Counts a step of the visit for the form's drop-off funnel. Returns false
   * when the step isn't one of the form's or this visit already reported it.
   */
  @Mutation(returns => Boolean)
  async trackFormProgress(@Args('input') input: TrackFormProgressInput): Promise<boolean> {
    const form = await this.formService.findById(input.formId)

    if (!form || form.suspended || form.settings.active !== true) {
      throw new BadRequestException('The form does not exist')
    }

    const openToken = this.endpointService.decryptToken(input.openToken)
    this.endpointService.assertOpenToken(openToken, input.formId, form.settings, timestamp(), {
      allowTimeUpGrace: true
    })

    if (!formProgressSteps(form).has(input.step) || !this.seen.add(input.openToken, input.step)) {
      return false
    }

    await this.formProgressService.increment(form.id, input.step)

    return true
  }
}
