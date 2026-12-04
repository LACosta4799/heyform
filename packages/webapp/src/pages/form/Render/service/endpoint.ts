import { HiddenFieldAnswer } from '@heyform-inc/shared-types-enums'

import { axios, getAnonymousId } from '../utils/axios'

const OPEN_FORM_GQL = `query openForm($input: OpenFormInput!) {
  openForm(input: $input)
}`

const VERIFY_FORM_PASSWORD_GQL = `query verifyFormPassword($input: VerifyPasswordInput!) {
  verifyFormPassword(input: $input)
}`

const TRACK_FORM_PROGRESS_GQL = `mutation trackFormProgress($input: TrackFormProgressInput!) {
  trackFormProgress(input: $input)
}`

const SAVE_PARTIAL_RESPONSE_GQL = `mutation savePartialResponse($input: SavePartialResponseInput!) {
  savePartialResponse(input: $input)
}`

const UPLOAD_FILE_TOKEN_GQL = `mutation uploadFileToken($input: UploadFormFileInput!) {
  uploadFileToken(input: $input) {
    token
    urlPrefix
    key
  }
}`

const COMPLETE_SUBMISSION_GQL = `mutation completeSubmission($input: CompleteSubmissionInput!) {
	completeSubmission(input: $input) {
	  clientSecret
	  pseudonymId
	}
}`

export class EndpointService {
  static async openForm(formId: string): Promise<string> {
    const result = await axios({
      query: OPEN_FORM_GQL,
      variables: {
        input: {
          formId
        }
      }
    })
    return result.openForm
  }

  static async verifyFormPassword(formId: string, password: string): Promise<string> {
    const result = await axios({
      query: VERIFY_FORM_PASSWORD_GQL,
      variables: {
        input: {
          formId,
          password
        }
      }
    })
    return result.verifyFormPassword
  }

  static async uploadFileToken(
    formId: string,
    filename: string,
    mime: string
  ): Promise<{
    token: string
    urlPrefix: string
    key: string
  }> {
    const result = await axios({
      query: UPLOAD_FILE_TOKEN_GQL,
      variables: {
        input: {
          formId,
          filename,
          mime
        }
      }
    })
    return result.uploadFileToken
  }

  // A step of the visit for the drop-off funnel: `$opened`, a question id
  // or `$submitted`. No answer is sent.
  static async trackFormProgress(input: {
    formId: string
    openToken: string
    step: string
  }): Promise<void> {
    await fetch('/graphql', {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        'X-Anonymous-ID': getAnonymousId()
      },
      body: JSON.stringify({
        query: TRACK_FORM_PROGRESS_GQL,
        variables: {
          input
        }
      })
    })
  }

  // What the respondent has answered so far ("Partial responses" app)
  static async savePartialResponse(input: {
    formId: string
    openToken: string
    passwordToken?: string
    answers: Record<string, Any>
    hiddenFields: HiddenFieldAnswer[]
    // The form was submitted
    completed?: boolean
  }): Promise<boolean> {
    // fetch with keepalive, so a request made while the page is being closed
    // still goes out
    const response = await fetch('/graphql', {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        'X-Anonymous-ID': getAnonymousId()
      },
      body: JSON.stringify({
        query: SAVE_PARTIAL_RESPONSE_GQL,
        variables: {
          input
        }
      })
    })
    const result = await response.json()

    return result?.data?.savePartialResponse === true
  }

  static async completeSubmission(input: {
    formId: string
    contactId?: string
    openToken: string
    passwordToken?: string
    answers: Record<string, Any>
    hiddenFields: HiddenFieldAnswer[]
    // Google reCAPTCHA token
    recaptchaToken?: string
    partialSubmission?: boolean
  }): Promise<{ clientSecret?: string; pseudonymId?: string }> {
    const result = await axios({
      query: COMPLETE_SUBMISSION_GQL,
      variables: {
        input
      }
    })
    return result.completeSubmission
  }
}
