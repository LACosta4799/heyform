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
