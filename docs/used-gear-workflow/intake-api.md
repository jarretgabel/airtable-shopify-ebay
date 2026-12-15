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

The key is a server-to-server secret. Don't put it in a browser form. A public custom form should post to
something server-side that adds the key, or this endpoint needs bot protection before it's opened up.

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

The source of truth is `ITEM_SLOTS` in `aws/src/providers/jotform/workflowIngestMapper.ts`.

## Not done yet

- Rows are saved with Workflow Source `JotForm`, so existing views and filters show them unchanged. Rename the
  source when JotForm goes away.
- Image upload for a custom form. The API takes image URLs only, so a custom form needs somewhere to upload
  photos first, such as presigned S3 uploads.
- Bot protection, if the endpoint will be called straight from a public browser form.

## Try it locally

```bash
# .env.local: INTAKE_API_KEY=some-local-key, then npm run dev:full
curl -X POST http://127.0.0.1:3001/api/intake/submissions \
  -H 'content-type: application/json' -H 'x-intake-api-key: some-local-key' \
  -d '{"submissionId":"localtest01","fields":{"name":"Test Seller","brand243":"NAD","model244":"3020"}}'
```

Running this writes a real row to whichever data backend your local setup points at.
