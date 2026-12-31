# Intake API

`POST /api/intake/submissions` accepts the same field values as the StereoBuyers JotForm and saves them
through the same mapper and save path as the JotForm webhook. It's there so a custom form can replace
JotForm later without changing what lands in the workflow table.

The JotForm webhook still works as before. Nothing calls this endpoint yet.

## How it fits

| Step | JotForm webhook | Intake API |
| --- | --- | --- |
| Receive | `ingestSubmissionWebhook.ts` gets a submission ID | `handlers/intake/submitIntake.ts` gets the field values |
| Build submission | Fetched from the JotForm API | `buildSubmissionFromIntakeFields` (`providers/jotform/fieldSubmission.ts`) |
| Map | `mapJotFormSubmissionToWorkflowItems` | same |
| Save | `createSaveWorkflowIntakeItems` (create / refresh Pending Review / skip) | same |

## Auth

Send the key in `X-Intake-Api-Key: <key>` (or `Authorization: Bearer <key>`). The key is `INTAKE_API_KEY`
(SAM parameter `IntakeApiKey`). It's empty by default, and while it's empty the endpoint returns
`503 INTAKE_API_NOT_CONFIGURED`. The key is never read from the query string.

The key is a server-to-server secret. Don't put it in a browser form. The stereobuyers.com form uses the
public route below instead.

## Request

```json
{
  "submissionId": "optional-idempotency-key",
  "formId": "optional",
  "fields": {
    "name": { "first": "Pat", "last": "Seller" },
    "email": "pat@example.com",
    "brand243": "McIntosh",
    "model244": "MC275",
    "pictures249": ["https://files.example.com/front.jpg"]
  }
}
```

- `fields` keys are JotForm question names. JotForm's own form-post naming also works (`q243_brand243`).
- Values can be text, a list of text, or an object such as a full name (`{ first, last }`). Text over
  5000 characters, lists over 20 entries, or the same field sent twice is a `400`.
- Unknown keys aren't saved. They come back in `ignoredFields`.
- `submissionId` (8–64 letters, numbers, `-`, `_`) makes retries safe: the same ID updates the rows while
  they're still Pending Review and is skipped after that, like a repeated JotForm webhook. If you leave it
  out, the API generates one. Stored IDs always start with `api-`, so they can't collide with JotForm IDs.
- Picture fields need public `https` URLs. The server downloads them into the intake image archive.
- At least one item needs a brand or model, or the response is `400 INTAKE_NO_ITEMS`.

## Response

The same shape as the webhook, plus `ignoredFields`:

```json
{
  "formId": "intake-api",
  "submissionId": "api-optional-idempotency-key",
  "items": [{ "recordId": "rec…", "submissionId": "api-…-slot1", "action": "created", "imageCount": 1 }],
  "ignoredFields": []
}
```

## Field names

Seller fields, sent once per submission:

| Field | Saves to |
| --- | --- |
| `name` | Acquired From |
| `email` | Seller Email |
| `typeA19` | Seller Phone |
| `zipCode` | Seller Zip Code |
| `whereAre` | Seller Location |
| `typeA162` | How Did You Hear |
| `joinOur` | Mailing List Opt In (any value = yes) |
| `anythingMore161` | Customer Inclusion Notes |

Item fields, one set per slot. A slot is saved only when its brand or model has a value.

| Slot | Brand | Model | Cosmetic condition | Issues | Pictures | Original owner | Original packaging | Smoke exposure |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `brand243` | `model244` | `cosmeticCondition247` | `anyIssues250` | `pictures249` | `originalOwner245` | `originalPackaging246` | `exposureTo` |
| 2 | `brand234` | `model235` | `cosmeticCondition238` | `anyIssues241` | `pictures240` | `originalOwner236` | `originalPackaging237` | `exposureTo239` |
| 3 | `brand225` | `model226` | `cosmeticCondition229` | `anyIssues232` | `pictures231` | `originalOwner227` | `originalPackaging228` | `exposureTo230` |
| 4 | `brand216` | `model217` | `cosmeticCondition220` | `anyIssues223` | `pictures222` | `originalOwner218` | `originalPackaging219` | `exposureTo221` |
| 5 | `brand207` | `model208` | `cosmeticCondition211` | `anyIssues214` | `pictures213` | `originalOwner209` | `originalPackaging210` | `exposureTo212` |
| 6 | `brand198` | `model199` | `cosmeticCondition202` | `anyIssues205` | `pictures204` | `originalOwner200` | `originalPackaging201` | `exposureTo203` |
| 7 | `brand189` | `model190` | `cosmeticCondition193` | `anyIssues196` | `pictures195` | `originalOwner191` | `originalPackaging192` | `exposureTo194` |
| 8 | `brand180` | `model181` | `cosmeticCondition184` | `anyIssues187` | `pictures186` | `originalOwner182` | `originalPackaging183` | `exposureTo185` |
| 9 | `brand` | `model` | `cosmeticCondition` | `anyIssues178` | `pictures` | `originalOwner173` | `originalPackaging` | `exposureTo176` |
| 10 | `typeA13` | `typeA15` | `typeA26` | `anyIssues` | `fileUpload` | `typeA23` | `originalOwner` | `typeA28` |

The source of truth is `JOTFORM_ITEM_SLOTS` in `aws/src/shared/contracts/jotformIntakeFields.ts`.

## Public route for stereobuyers.com

`POST /api/intake/public-submissions` is for the public form on stereobuyers.com, a static Astro site.
A browser can't keep a key secret, so this route doesn't use one. It's protected in layers instead:

| Layer | Where | What it does |
| --- | --- | --- |
| Same-origin path | stereobuyers.com CloudFront | The form posts to `stereobuyers.com/api/intake/public-submissions`; CloudFront forwards it to the API |
| Origin secret header | CloudFront → our Lambda | CloudFront adds `x-intake-origin-secret`; calls straight to the API Gateway URL (skipping WAF) get 403 |
| WAF rate rule | stereobuyers.com CloudFront | 30 POSTs per IP per 10 minutes on `/api/intake/public-*` |
| Origin check | Lambda | `Origin` must be in `INTAKE_PUBLIC_ALLOWED_ORIGINS` |
| Size cap | Lambda | 64 KB body |
| Bot traps | Lambda | A filled-in `website` honeypot, or a form sent under 3 seconds (or over 24 hours) after loading, gets a normal-looking success but isn't saved. A `startedAt` in the future is allowed: it means the seller's clock runs fast |
| Rate limits | Lambda + Postgres | Per IP 10/hour and 30/day, per email 6/day; alert at 30/hour site-wide, pause at 300/hour |
| Create-only, server IDs | Lambda | `submissionId` from the client is ignored; existing rows are never updated |
| Our uploads only | Lambda | Picture fields and `documents` take upload IDs from `public-uploads`, never URLs |
| Upload limits | Lambda + Postgres | 200 files per IP and 2,000 site-wide per day, photos and documents together. Unlike submissions, uploads stop if Postgres can't be reached |
| Route throttle | API Gateway | 5 requests/second, bursts of 20: a hard cost ceiling |
| Off switch | Lambda | `INTAKE_PUBLIC_ENABLED` must be `true` |

Items from this route are saved with Workflow Source `SB form` (JotForm items stay `JotForm`). Both count as quote
requests: use `QUOTE_FORM_SOURCES` in `aws/src/shared/contracts/workflowSource.ts`, not the bare `JotForm` value.

The rate limiter fails open: if Postgres can't be reached, submissions go through (WAF and the route throttle
still apply) and the error is logged. IPs and emails are stored only as keyed hashes in
`intake_public_events`, and rows older than 2 days are deleted.

### Settings

| Env var (SAM parameter) | Notes |
| --- | --- |
| `INTAKE_PUBLIC_ENABLED` (`IntakePublicEnabled`) | `false` by default |
| `INTAKE_PUBLIC_ORIGIN_SECRET` | Generated by the stack as `<stack name>/intake-origin-secret` in Secrets Manager. CloudFront reads the same secret. Also keys the IP/email hashes. Set it by hand only in `.env.local` |
| `INTAKE_PUBLIC_ALLOWED_ORIGINS` (`IntakePublicAllowedOrigins`) | `https://www.stereobuyers.com,https://stereobuyers.com` |
| `INTAKE_PUBLIC_RATE_LIMITS` (`IntakePublicRateLimits`) | Optional, e.g. `ipHour=10,ipDay=30,emailDay=6,alertHour=30,pauseHour=300`. `0` turns a limit off |
| `INTAKE_ALERT_EMAIL` (`IntakeAlertEmail`) | Volume alerts via SES; falls back to `SALE_ALERT_EMAIL` |

The route is off unless it's enabled and both the secret and the allowed origins are set.

### Request from the Astro form

```json
{
  "startedAt": 1765750000000,
  "website": "",
  "fields": { "name": "Pat Seller", "email": "pat@example.com", "brand243": "McIntosh", "model244": "MC275" }
}
```

- `startedAt`: `Date.now()` when the form was shown. Required.
- `website`: a hidden input real people never see or fill in (keep it out of tab order and screen readers with
  `tabindex="-1"` and `aria-hidden="true"` on its wrapper).
- `fields`: the same JotForm field names as the keyed route. Picture fields take a list of upload IDs (see below).
- Disable the submit button after the first click.

Responses:

| Status | Body | Show the seller |
| --- | --- | --- |
| 200 | `{ "received": true, "reference": "api-…" }` | Thank-you message (the reference helps with support) |
| 400 / 413 | `{ "message": "…", "code": "…" }` | `message` |
| 429 / 503 | `{ "message": "…", "code": "INTAKE_RATE_LIMITED" / "INTAKE_BUSY" / "INTAKE_PUBLIC_DISABLED" }` | `message` (already friendly, with a call/email fallback) |
| Other | | A generic "please try again, or call or email us" |

### Photos

1. The form posts `{ startedAt, website, photos: [{ "type": "image/jpeg", "size": 2400000 }] }` to
   `/api/intake/public-uploads` and gets `{ "uploads": [{ "id": "…", "url": "…" }] }`, one per photo in order.
2. The browser sends each file with `PUT` to its `url`, with the same `Content-Type`. Links last 15 minutes and
   only accept that exact type and size.
3. The form sends the IDs in the item's picture field, for example `"pictures249": ["…", "…"]`.

Limits: JPG, PNG, WebP or HEIC, 15 MB each, 10 per item, 40 per submission.

Photos go to a private bucket (`IntakeUploadBucket`) that is never served and deletes files after 7 days. Before
saving, the route checks that every photo arrived and is a real image. Copying the photos onto the items
(converting HEIC to JPG) runs in the background in `IntakePhotoArchiveFunction`, so photos show up in
Pending Review shortly after the item. AWS retries a failed copy twice.

### Documents

Sellers can also send gear lists: PDF, Excel (`xls`, `xlsx`), CSV, Word (`doc`, `docx`) and zip, 15 MB each, 5 per
submission. They belong to the whole request, not to one item.

1. Add `documents: [{ "name": "Gear list.pdf", "size": 120000 }]` to the `public-uploads` request. `photos` can be left
   out when there are none. The reply adds `documentUploads: [{ "id": "…", "url": "…", "type": "application/pdf" }]`.
2. `PUT` each file to its `url` with `Content-Type` set to the returned `type`. The type comes from the file name,
   because browsers often report it wrong.
3. Send `"documents": [{ "id": "…", "name": "Gear list.pdf" }]` next to `fields` (not inside it) in the submission.

Before saving, `aws/src/shared/documentFormat.ts` checks that each file's content matches its extension. It refuses
password-protected Office files and zips, Office files with macros, and zips that list programs, scripts, macro files or
other archives. Files are never unpacked. This is not a virus scan, so open sellers' files with the usual care.

The background function saves documents to `request_documents` under the request ID, so they show under "Documents from
the seller" on every item of the request. The daily data check does not cover them: it compares against JotForm, and
nothing else keeps a list of what was sent.

### Log codes

`INTAKE_PHOTO_SKIPPED` and `INTAKE_DOCUMENT_SKIPPED` (one file couldn't be used), and `INTAKE_PHOTOS_NOT_QUEUED` (the
copy never started; covers documents too). Within 7 days, run the photo function again with the logged
`{ "jobs": [...], "documents": {...} }` to fix a copy that never ran.

### CloudFront and WAF setup (stereobuyers.com distribution)

This is code in the Stereo Buyers repo (`infra/lib/`). It has:


1. **Origin:** the API Gateway domain (`<api-id>.execute-api.us-east-1.amazonaws.com`), HTTPS only, with the
   custom origin header `x-intake-origin-secret`, read from Secrets Manager.
2. **Behavior:** path pattern `/api/intake/public-*` only (not `/api/*`), allowed methods including
   POST, cache policy `CachingDisabled`, and an origin request policy that forwards the `Origin`, `Content-Type`
   and `CloudFront-Viewer-Address` headers but not `Host`.
3. **WAF web ACL** (CloudFront scope, created in us-east-1) on that distribution, with one rule scoped to
   POST requests to that path: rate-based, by IP, evaluation window 600 seconds, limit 30, action Block.

There is no WAF Challenge rule on purpose. Its browser script is only offered with AWS's paid bot-control rule
groups, and without the script a Challenge rule would block every real submission. Add it only if bots get past
the other layers.

### Rollout

1. Run the database migration (`npm --prefix aws run db:migrate`), then deploy with `IntakePublicEnabled=false`.
   The stack creates the origin secret and the upload bucket.
2. Test from a computer first. Set `IntakePublicEnabled=true`; until CloudFront has the secret, only someone who
   can read it can use the route. Run the Stereo Buyers site locally with its intake proxy (see that repo's
   `.env.example`), send real submissions with photos, and trash them from Pending Review.
3. Deploy the Stereo Buyers CloudFront and WAF changes.
4. Publish the form page. JotForm stays on until it is switched off on purpose.

## Not done yet

- Rows are saved with Workflow Source `JotForm`, so existing views and filters show them unchanged. Rename the
  source when JotForm goes away.

## Developer test form

Developer accounts see an **Intake API Test** section at the bottom of Account Settings. It sends the same body
through `POST /api/intake/test-submissions`, which uses the signed-in session (developer role only) instead of
the API key, then runs the same mapping and save code.

- **Preview mapping** shows the workflow fields each item would get, without saving.
- **Save to workflow** creates real Pending Review rows and links to the group. Trash test rows when you're done.
- Reuse a submission ID to check that a resend updates the same rows.
- The request body and a curl command for the public endpoint are under the form.

Slot and seller field names live in `aws/src/shared/contracts/jotformIntakeFields.ts`, shared by the mapper
and the form.

## Try it locally

```bash
# .env.local: INTAKE_API_KEY=some-local-key, then npm run dev:full
curl -X POST http://127.0.0.1:3001/api/intake/submissions \
  -H 'content-type: application/json' -H 'x-intake-api-key: some-local-key' \
  -d '{"submissionId":"localtest01","fields":{"name":"Test Seller","brand243":"NAD","model244":"3020"}}'
```

Running this writes a real row to whichever data backend your local setup points at.
