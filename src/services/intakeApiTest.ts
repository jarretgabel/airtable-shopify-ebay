import { JOTFORM_ITEM_SLOTS, JOTFORM_SELLER_FIELDS } from '@contracts/jotformIntakeFields';
import type { IntakeRequestBody } from '@/services/app-api/intake';

export type IntakeTestSellerKey = Exclude<keyof typeof JOTFORM_SELLER_FIELDS, 'mailingListOptIn'>;
export type IntakeTestSeller = Record<IntakeTestSellerKey, string> & { mailingListOptIn: boolean };

export const INTAKE_TEST_ITEM_KEYS = [
  'brand',
  'model',
  'cosmeticCondition',
  'anyIssues',
  'originalOwner',
  'originalPackaging',
  'exposureTo',
] as const;
export type IntakeTestItemKey = (typeof INTAKE_TEST_ITEM_KEYS)[number];
export type IntakeTestItem = Record<IntakeTestItemKey, string> & { id: string; pictureUrls: string };

export interface IntakeTestForm {
  submissionId: string;
  seller: IntakeTestSeller;
  items: IntakeTestItem[];
}

export const INTAKE_TEST_MAX_ITEMS = JOTFORM_ITEM_SLOTS.length;

export const INTAKE_TEST_SELLER_LABELS: Record<IntakeTestSellerKey, string> = {
  name: 'Seller name',
  email: 'Email',
  phone: 'Phone',
  zipCode: 'Zip code',
  location: 'Where are you located?',
  howDidYouHear: 'How did you hear about us?',
  anythingMore: 'Anything more we should know?',
};

export const INTAKE_TEST_ITEM_LABELS: Record<IntakeTestItemKey, string> = {
  brand: 'Brand',
  model: 'Model',
  cosmeticCondition: 'Cosmetic condition',
  anyIssues: 'Any issues? Anything else included?',
  originalOwner: 'Original owner?',
  originalPackaging: 'Original packaging?',
  exposureTo: 'Exposure to smoke?',
};

let nextItemId = 1;

export function createIntakeTestItem(values: Partial<IntakeTestItem> = {}): IntakeTestItem {
  const empty = Object.fromEntries(INTAKE_TEST_ITEM_KEYS.map((key) => [key, ''])) as Record<IntakeTestItemKey, string>;
  return { ...empty, pictureUrls: '', ...values, id: `item-${nextItemId++}` };
}

// Sample values make test rows easy to spot (and trash) in Parking Lot.
export function createDefaultIntakeTestForm(): IntakeTestForm {
  return {
    submissionId: '',
    seller: {
      name: 'Intake API Test',
      email: 'intake-test@example.com',
      phone: '',
      zipCode: '',
      location: '',
      howDidYouHear: '',
      anythingMore: '',
      mailingListOptIn: false,
    },
    items: [createIntakeTestItem({ brand: 'Test Brand', model: 'Test Model' })],
  };
}

function setIfPresent(fields: IntakeRequestBody['fields'], name: string, value: string | string[]): void {
  if (Array.isArray(value) ? value.length > 0 : value.trim()) {
    fields[name] = Array.isArray(value) ? value : value.trim();
  }
}

// Turns the form into the JotForm question names the intake API expects, slot by slot.
export function buildIntakeFields(form: IntakeTestForm): IntakeRequestBody['fields'] {
  const fields: IntakeRequestBody['fields'] = {};
  (Object.keys(INTAKE_TEST_SELLER_LABELS) as IntakeTestSellerKey[]).forEach((key) => {
    setIfPresent(fields, JOTFORM_SELLER_FIELDS[key], form.seller[key]);
  });
  if (form.seller.mailingListOptIn) {
    fields[JOTFORM_SELLER_FIELDS.mailingListOptIn] = 'Yes';
  }

  form.items.slice(0, INTAKE_TEST_MAX_ITEMS).forEach((item, index) => {
    const slot = JOTFORM_ITEM_SLOTS[index];
    INTAKE_TEST_ITEM_KEYS.forEach((key) => setIfPresent(fields, slot[key], item[key]));
    const urls = item.pictureUrls.split('\n').map((url) => url.trim()).filter(Boolean);
    setIfPresent(fields, slot.pictures, urls);
  });

  return fields;
}

export function buildIntakeRequestBody(form: IntakeTestForm): IntakeRequestBody {
  const submissionId = form.submissionId.trim();
  return { ...(submissionId ? { submissionId } : {}), fields: buildIntakeFields(form) };
}

// The same body sent to the public endpoint, with the key left as a shell variable.
export function buildIntakeCurl(body: IntakeRequestBody, origin: string): string {
  const json = JSON.stringify(body).replace(/'/g, `'\\''`);
  return [
    `curl -X POST ${origin}/api/intake/submissions \\`,
    `  -H 'content-type: application/json' -H "x-intake-api-key: $INTAKE_API_KEY" \\`,
    `  -d '${json}'`,
  ].join('\n');
}
