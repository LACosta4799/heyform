import { BadRequestException, Headers, UseGuards } from '@nestjs/common'

import { SavePartialResponseInput } from '@graphql'
import { EndpointAnonymousIdGuard } from '@guard'
import { timestamp } from '@heyform-inc/utils'
import { IntegrationStatusEnum } from '@model'
import { Args, Mutation, Resolver } from '@nestjs/graphql'
import { EndpointService, FormService, IntegrationService } from '@service'
import {
  ClientInfo,
  GqlClient,
  Logger,
  PartialResponseLimiter,
  assertFormIsAcceptingSubmissions,
  hasAcceptedTerms,
  isSubmissionIpVisible,
  mapToObject,
  normalizeSubmissionHiddenFields,
  partialResponseAnswers,
  partialVisitId
} from '@utils'

import partialresponses, {
  PartialResponsePayload,
  deliverPartialResponse,
  termsFlag
} from '../../apps/partialresponses'

// Largest `answers` object accepted, as JSON
const MAX_ANSWERS_BYTES = 64 * 1024

@Resolver()
@UseGuards(EndpointAnonymousIdGuard)
export class SavePartialResponseResolver {
  private readonly logger = new Logger(SavePartialResponseResolver.name)
  private readonly limiter = new PartialResponseLimiter()
  // A property so tests can replace the HTTP call
  private deliver = deliverPartialResponse

  constructor(
    private readonly endpointService: EndpointService,
    private readonly formService: FormService,
    private readonly integrationService: IntegrationService
  ) {}

  /**
   * Passes on what the respondent has answered so far to the endpoint of the
   * form's "Partial responses" app. Nothing is stored here. Returns false
   * when there was nothing to send: the app isn't connected, the terms
   * weren't accepted yet, or no question has a valid answer.
   */
  @Mutation(returns => Boolean)
  async savePartialResponse(
    @GqlClient() client: ClientInfo,
    @Headers('x-anonymous-id') anonymousId: string,
    @Args('input') input: SavePartialResponseInput
  ): Promise<boolean> {
    const form = await this.formService.findById(input.formId)

    if (!form || form.suspended || form.settings.active !== true) {
      throw new BadRequestException('The form does not exist')
    }

    const now = timestamp()
    assertFormIsAcceptingSubmissions(form.settings, now)

    if (form.settings.requirePassword) {
      const passwordToken = this.endpointService.decryptToken(input.passwordToken)
      this.endpointService.assertFormPasswordToken(
        passwordToken,
        form.id,
        anonymousId,
        form.settings.password!,
        now
      )
    }

    const openToken = this.endpointService.decryptToken(input.openToken)
    this.endpointService.assertOpenToken(openToken, input.formId, form.settings, now, {
      allowTimeUpGrace: true
    })

    const [integration] = await this.integrationService.findAllInFormByApps(form.id, [
      partialresponses.id
    ])

    if (!integration || integration.status !== IntegrationStatusEnum.ACTIVE) {
      return false
    }

    if (JSON.stringify(input.answers ?? {}).length > MAX_ANSWERS_BYTES) {
      throw new BadRequestException('The response is too large')
    }

    const config = mapToObject(integration.config)
    const hiddenFields = normalizeSubmissionHiddenFields(form.hiddenFields, input.hiddenFields)
    const visitId = partialVisitId(hiddenFields)

    if (!visitId) {
      return false
    }

    // The form was submitted: the endpoint only needs to know which visit it was
    if (input.completed === true) {
      if (!this.limiter.take(input.openToken)) {
        throw new BadRequestException('Too many partial responses')
      }

      this.send(form.id, config, {
        id: `partial-${visitId}`,
        partial: true,
        completed: true,
        visitId,
        formId: form.id,
        formName: form.name,
        answers: [],
        hiddenFields: hiddenFields.filter(field => field.name === 'event_id')
      })

      return true
    }

    const answers = partialResponseAnswers(form, input.answers)

    if (answers.length < 1 || (termsFlag(config) === '1' && !hasAcceptedTerms(answers))) {
      return false
    }

    if (!this.limiter.take(input.openToken)) {
      throw new BadRequestException('Too many partial responses')
    }

    this.send(form.id, config, {
      id: `partial-${visitId}`,
      partial: true,
      visitId,
      formId: form.id,
      formName: form.name,
      answers,
      hiddenFields,
      ...(isSubmissionIpVisible(form as any) && { ip: client.ip })
    })

    return true
  }

  // The respondent doesn't wait for the endpoint
  private send(formId: string, config: Record<string, any>, payload: PartialResponsePayload) {
    this.deliver(config, payload).catch(err => {
      this.logger.warn(`Partial response of form ${formId} was not delivered: ${err?.message}`)
    })
  }
}
