# Changes in this fork

This is a modified version of [HeyForm](https://github.com/heyform/heyform) v3.0.8, licensed under
the AGPL-3.0 like the original (see `LICENSE`). Changes are on the `captare` branch of
https://github.com/LACosta4799/heyform, and every page served by this version links to it in its
`<head>` (`source-code` meta tag).

## 2026-12-04 — tracking per form

- **Four page apps** (Integrations tab of each form): Meta Pixel, Google Analytics 4, Google Ads
  and Google Tag Manager. Server definitions in `packages/server/src/apps/`, browser loaders in
  `packages/webapp/src/pages/form/Render/utils/page-apps.ts`.
  - Meta Pixel: `PageView` when the tag loads, `Lead` on submission, with `eventID`.
  - Google Analytics 4: page view when the tag loads, `form_submit` on submission.
  - Google Ads: `conversion` on submission, sent to `<conversion ID>/<label>`, with `transaction_id`.
  - Google Tag Manager: `heyform_opened` and `heyform_submitted` in the data layer, with
    `form_id`, `form_name` and `event_id`.
- **Cookie consent**: each of these apps has an "Ask for cookie consent first" switch, on by
  default. While on, the form shows a cookie notice and the tag is only loaded after the respondent
  accepts. The answer is kept per form in the browser's local storage. A tag loaded after the form
  was opened or submitted is told the events it missed.
- **Where the respondent came from**: campaign parameters and ad click ids in the form's URL
  (`utm_*`, `gclid`, `gbraid`, `wbraid`, `fbclid`, …), the ids in the cookies of accepted tags
  (`fbp`, `fbc`, `ga_client_id`, `ga_session_id`), the visit's `event_id`, `page_url` and
  `referrer` are stored with each submission as hidden fields, without declaring them in the form.
  They are sent to webhooks in `hiddenFields`, with ids starting with `auto_`. The server only keeps
  the names in `AUTO_HIDDEN_FIELD_NAMES` (`packages/server/src/utils/submission.ts`).
- **Redirect on completion** now runs. The public form page never received the setting that
  allowed it, so the redirect configured on an ending never happened. It waits at least 0.8 s so
  the conversion events are sent before the page is left.

## 2026-12-04 — partial responses

- **"Partial responses" app** (Integrations tab of each form): each time the respondent answers a
  question and moves on, what they have answered so far is posted to the app's endpoint URL, in
  the webhook format plus `"partial": true`, `visitId` and `id: "partial-<visitId>"`. The visit id
  is the `event_id` hidden field, the same one the completed submission carries, so the receiver
  can tell that a visit was finished. When the form is submitted after partial responses were
  sent, a last body with `"completed": true` and no answers says so too. Nothing is stored by HeyForm, and a failed delivery is not
  retried: the next answer sends everything again.
  - Server: `packages/server/src/apps/partialresponses.ts`, the `savePartialResponse` mutation
    (`packages/server/src/resolver/endpoint/save-partial-response.resolver.ts`) and
    `packages/server/src/utils/partial-response.ts`.
  - Browser: `packages/webapp/src/pages/form/Render/utils/partial-response.ts`, and the new
    `onProgress` prop of the form renderer.
- **Consent first**: with the "Only after the terms are accepted" switch (on by default), nothing
  leaves the browser, and nothing is passed on by the server, until a "Legal terms" question of
  the form has been accepted.
- File uploads, signatures and payments are never part of a partial response. Answers that fail
  their question's validation are left out. A single opening of the form can send at most 80
  partial responses.

## 2026-12-04 — drop-off funnel

- **Drop-off per question** in the form's Analytics tab: how many visits opened the form, answered
  each question and submitted it, with the question that loses the most respondents marked.
  - The form page reports each step of a visit once (`trackFormProgress` mutation: `$opened`, a
    question id, `$submitted`). Only the step is sent, never an answer.
  - The server keeps one counter per form, day and step (`FormProgressModel`,
    `packages/server/src/service/form-progress.service.ts`) and returns the totals of a period in
    the `formDropoff` query. Counting starts when this version is installed.
  - Screen: `packages/webapp/src/pages/form/Analytics/Dropoff.tsx`.
- The form renderer's `onProgress` now also receives the id of the question just answered, and is
  called for the last question right before the form is submitted.
