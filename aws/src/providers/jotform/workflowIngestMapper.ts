import type { JotFormAnswer, JotFormSubmission } from './client.js';
import {
  buildUsedGearIntakeBaseFields,
  buildUsedGearWorkflowFields,
} from '../../shared/contracts/usedGearIntakeFields.js';
import { buildUsedGearItemTitle } from '../../shared/contracts/usedGearItemTitle.js';
import { JOTFORM_ITEM_SLOTS, JOTFORM_SELLER_FIELDS } from '../../shared/contracts/jotformIntakeFields.js';
import { JOTFORM_SOURCE, SB_FORM_ID, SB_FORM_SOURCE } from '../../shared/contracts/workflowSource.js';

export interface NormalizedJotFormWorkflowItem {
  submissionId: string;       // per-slot unique ID used for Airtable upsert idempotency
  pickUpId: string;           // seeded from submission.id until pickup assignment is known
  airtableFields: Record<string, unknown>;
  imageUrls: string[];
}

function toAnswerString(answer: JotFormAnswer): string {
  // prettyFormat is the highest-quality human-readable string JotForm provides (e.g. full name joins).
  if (answer.prettyFormat?.trim()) {
    return answer.prettyFormat.trim();
  }

  const rawValue = answer.answer;

  if (typeof rawValue === 'string') {
    return rawValue.trim();
  }

  if (Array.isArray(rawValue)) {
    return rawValue
      .map((entry) => String(entry).trim())
      .filter(Boolean)
      .join(', ');
  }

  if (rawValue && typeof rawValue === 'object') {
    return Object.values(rawValue)
      .map((entry) => String(entry).trim())
      .filter(Boolean)
      .join(' ');
  }

  return '';
}

// Look up an answer by its JotForm question `name` and return its string value.
function getAnswerByName(answers: Record<string, JotFormAnswer>, name: string): string {
  const answer = Object.values(answers).find((a) => a.name === name);
  return answer ? toAnswerString(answer) : '';
}

// Collect image URLs from a slot's file upload question.
function collectSlotImageUrls(answers: Record<string, JotFormAnswer>, picturesFieldName: string): string[] {
  const answer = Object.values(answers).find((a) => a.name === picturesFieldName);
  if (!answer) return [];

  const rawValue = answer.answer;
  const values = Array.isArray(rawValue)
    ? rawValue
    : typeof rawValue === 'string'
      ? [rawValue]
      : [];

  return values
    .map((v) => String(v).trim())
    .filter((v) => v.startsWith('http://') || v.startsWith('https://'));
}

export function mapJotFormSubmissionToWorkflowItems(submission: JotFormSubmission): NormalizedJotFormWorkflowItem[] {
  const answers = submission.answers ?? {};

  // Shared fields — filled once per submission and copied onto every item row.
  const acquiredFrom = getAnswerByName(answers, JOTFORM_SELLER_FIELDS.name) || undefined;
  const customerInclusionNotes = getAnswerByName(answers, JOTFORM_SELLER_FIELDS.anythingMore) || undefined;
  const sellerEmail = getAnswerByName(answers, JOTFORM_SELLER_FIELDS.email) || undefined;
  const sellerPhone = getAnswerByName(answers, JOTFORM_SELLER_FIELDS.phone) || undefined;
  const sellerZipCode = getAnswerByName(answers, JOTFORM_SELLER_FIELDS.zipCode) || undefined;
  const sellerLocation = getAnswerByName(answers, JOTFORM_SELLER_FIELDS.location) || undefined;
  const howDidYouHear = getAnswerByName(answers, JOTFORM_SELLER_FIELDS.howDidYouHear) || undefined;
  // joinOur is a checkbox — treat any non-empty answer as opted in.
  const joinOurRaw = getAnswerByName(answers, JOTFORM_SELLER_FIELDS.mailingListOptIn);
  const mailingListOptIn = joinOurRaw ? true : undefined;

  // Seed Pick Up ID from submission id so multi-item submissions group immediately.
  const pickUpId = submission.id;

  const items: NormalizedJotFormWorkflowItem[] = [];

  for (const slot of JOTFORM_ITEM_SLOTS) {
    const brand = getAnswerByName(answers, slot.brand);
    const model = getAnswerByName(answers, slot.model);

    // A slot is active only if the user entered a brand or model.
    if (!brand && !model) {
      continue;
    }

    const cosmeticCondition = getAnswerByName(answers, slot.cosmeticCondition) || undefined;
    const anyIssues = getAnswerByName(answers, slot.anyIssues) || undefined;
    const originalOwner = getAnswerByName(answers, slot.originalOwner) || undefined;
    const originalPackaging = getAnswerByName(answers, slot.originalPackaging) || undefined;
    const smokeExposure = getAnswerByName(answers, slot.exposureTo) || undefined;
    const imageUrls = collectSlotImageUrls(answers, slot.pictures);

    // Per-slot ID ensures each Airtable row is idempotently upsertable.
    const slotSubmissionId = `${submission.id}-slot${slot.slotIndex}`;

    const airtableFields = {
      ...buildUsedGearIntakeBaseFields({
        acquiredFrom,
        make: brand || undefined,
        model: model || undefined,
        // Cosmetic condition dropdown value becomes the customer cosmetic notes field.
        customerCosmeticNotes: cosmeticCondition,
        // "Any issues? Anything else included?" maps to customer functional notes.
        customerFunctionalNotes: anyIssues,
        // "Anything more you'd like us to know?" maps to customer inclusion notes.
        customerInclusionNotes,
        originalBox: originalPackaging,
        originalOwner,
        smokeExposure,
        sellerEmail,
        sellerPhone,
        sellerZipCode,
        sellerLocation,
        howDidYouHear,
        mailingListOptIn,
      }),
      ...buildUsedGearWorkflowFields({
        workflowSource: submission.form_id === SB_FORM_ID ? SB_FORM_SOURCE : JOTFORM_SOURCE,
        workflowStatus: 'Pending Review',
        pickUpId,
        qualificationComplete: false,
        jotFormSubmissionId: slotSubmissionId,
      }),
      'Item Title': buildUsedGearItemTitle({
        make: brand || undefined,
        model: model || undefined,
        jotFormSubmissionId: slotSubmissionId,
        pickUpId,
      }),
    };

    items.push({
      submissionId: slotSubmissionId,
      pickUpId,
      airtableFields,
      imageUrls,
    });
  }

  return items;
}
