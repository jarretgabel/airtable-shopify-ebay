import { randomUUID } from 'node:crypto';
import { HttpError } from '../../shared/errors.js';
import type { JotFormAnswer, JotFormSubmission } from './client.js';
import {
  JOTFORM_ITEM_SLOT_FIELD_NAMES,
  JOTFORM_PICTURE_FIELD_NAMES,
  JOTFORM_SHARED_FIELD_NAMES,
} from '../../shared/contracts/jotformIntakeFields.js';

// Intake API submissions are stored with this prefix so they never collide with real JotForm IDs.
export const API_INTAKE_SUBMISSION_PREFIX = 'api-';
const DEFAULT_API_INTAKE_FORM_ID = 'intake-api';
const MAX_TEXT_LENGTH = 5000;
const MAX_LIST_ENTRIES = 20;
const MAX_REPORTED_IGNORED_FIELDS = 50;
const SUBMISSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const FORM_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
// JotForm's own HTML form posts prefix each question name with its id, e.g. q243_brand243.
const JOTFORM_POST_PREFIX = /^q\d+_/;

const KNOWN_FIELD_NAMES = new Set<string>([...JOTFORM_SHARED_FIELD_NAMES, ...JOTFORM_ITEM_SLOT_FIELD_NAMES]);
const PICTURE_FIELD_NAMES = new Set<string>(JOTFORM_PICTURE_FIELD_NAMES);

export interface IntakeFieldSubmissionBody {
  submissionId?: unknown;
  formId?: unknown;
  fields?: unknown;
}

export interface IntakeFieldSubmission {
  submission: JotFormSubmission;
  ignoredFields: string[];
}

type AnswerValue = NonNullable<JotFormAnswer['answer']>;

function badRequest(message: string, code: string): HttpError {
  return new HttpError(400, message, { service: 'intake', code, retryable: false });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function resolveIntakeFieldName(rawKey: string): string | undefined {
  const key = rawKey.trim();
  if (KNOWN_FIELD_NAMES.has(key)) {
    return key;
  }

  const unprefixed = key.replace(JOTFORM_POST_PREFIX, '');
  return KNOWN_FIELD_NAMES.has(unprefixed) ? unprefixed : undefined;
}

function readText(name: string, value: unknown): string {
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  if (typeof value !== 'string') {
    throw badRequest(`Field ${name} must be text.`, 'INTAKE_INVALID_FIELD_VALUE');
  }

  const trimmed = value.trim();
  if (trimmed.length > MAX_TEXT_LENGTH) {
    throw badRequest(`Field ${name} is longer than ${MAX_TEXT_LENGTH} characters.`, 'INTAKE_FIELD_TOO_LONG');
  }

  return trimmed;
}

// Image URLs are fetched server-side, so only public https hosts are accepted.
export function isAcceptedImageUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || !host.includes('.')) {
    return false;
  }

  const isIpLiteral = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[');
  return !isIpLiteral && host !== 'localhost' && !host.endsWith('.localhost') && !host.endsWith('.internal');
}

function normalizeList(name: string, values: unknown[]): string[] {
  if (values.length > MAX_LIST_ENTRIES) {
    throw badRequest(`Field ${name} has more than ${MAX_LIST_ENTRIES} entries.`, 'INTAKE_FIELD_TOO_LONG');
  }

  return values.map((entry) => readText(name, entry)).filter(Boolean);
}

function normalizePictures(name: string, value: unknown): string[] {
  const urls = Array.isArray(value) ? normalizeList(name, value) : [readText(name, value)].filter(Boolean);
  const rejected = urls.find((url) => !isAcceptedImageUrl(url));
  if (rejected) {
    throw badRequest(`Field ${name} must contain public https image URLs.`, 'INTAKE_INVALID_IMAGE_URL');
  }

  return urls;
}

function normalizeFieldValue(name: string, value: unknown): AnswerValue | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  if (PICTURE_FIELD_NAMES.has(name)) {
    const urls = normalizePictures(name, value);
    return urls.length > 0 ? urls : undefined;
  }

  if (Array.isArray(value)) {
    const entries = normalizeList(name, value);
    return entries.length > 0 ? entries : undefined;
  }

  // Compound answers such as a full name: { first: 'Pat', last: 'Seller' }.
  if (isPlainObject(value)) {
    const entries = Object.entries(value)
      .map(([key, entry]) => [key, readText(name, entry)] as const)
      .filter(([, entry]) => entry.length > 0);
    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
  }

  const text = readText(name, value);
  return text ? text : undefined;
}

function resolveSubmissionId(raw: unknown): string {
  if (raw === undefined || raw === null || raw === '') {
    return `${API_INTAKE_SUBMISSION_PREFIX}${randomUUID()}`;
  }

  if (typeof raw !== 'string' || !SUBMISSION_ID_PATTERN.test(raw.trim())) {
    throw badRequest('submissionId must be 8-64 letters, numbers, dashes or underscores.', 'INTAKE_INVALID_SUBMISSION_ID');
  }

  return `${API_INTAKE_SUBMISSION_PREFIX}${raw.trim()}`;
}

function resolveFormId(raw: unknown): string {
  if (typeof raw === 'string' && FORM_ID_PATTERN.test(raw.trim())) {
    return raw.trim();
  }

  if (raw === undefined || raw === null || raw === '') {
    return DEFAULT_API_INTAKE_FORM_ID;
  }

  throw badRequest('formId must be up to 64 letters, numbers, dashes or underscores.', 'INTAKE_INVALID_FORM_ID');
}

// Builds a JotForm-shaped submission from posted field values, so the intake API runs
// through the same mapper as the JotForm webhook.
export function buildSubmissionFromIntakeFields(body: unknown, now: Date = new Date()): IntakeFieldSubmission {
  if (!isPlainObject(body) || !isPlainObject(body.fields)) {
    throw badRequest('Body must be JSON with a fields object of JotForm field names to values.', 'INTAKE_INVALID_FIELDS');
  }

  const input = body as IntakeFieldSubmissionBody;
  const answers: Record<string, JotFormAnswer> = {};
  const ignoredFields: string[] = [];
  const seenNames = new Set<string>();

  Object.entries(body.fields).forEach(([rawKey, rawValue], index) => {
    const name = resolveIntakeFieldName(rawKey);
    if (!name) {
      if (ignoredFields.length < MAX_REPORTED_IGNORED_FIELDS) ignoredFields.push(rawKey);
      return;
    }

    if (seenNames.has(name)) {
      throw badRequest(`Field ${name} was sent more than once.`, 'INTAKE_DUPLICATE_FIELD');
    }
    seenNames.add(name);

    const answer = normalizeFieldValue(name, rawValue);
    if (answer === undefined) {
      return;
    }

    const order = String(index + 1);
    answers[order] = {
      name,
      order,
      text: name,
      type: PICTURE_FIELD_NAMES.has(name) ? 'control_fileupload' : 'control_api',
      answer,
    };
  });

  return {
    submission: {
      id: resolveSubmissionId(input.submissionId),
      form_id: resolveFormId(input.formId),
      ip: '',
      created_at: now.toISOString(),
      status: 'ACTIVE',
      new: '1',
      flag: '0',
      notes: '',
      answers,
    },
    ignoredFields,
  };
}
