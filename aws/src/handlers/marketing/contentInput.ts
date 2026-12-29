import {
  CONTENT_SITES, CONTENT_STAGES, FACT_STATUSES, type ContentInput, type ContentSite, type ContentStage, type FactInput, type FactStatus,
} from '../../db/marketing.js';
import { optionalText } from '../crm/leadInput.js';
import { badRequest, requireText } from '../crm/shared.js';

type Body = Record<string, unknown>;
const ID = /^[a-z0-9-]{1,60}$/;
const QUESTION_ID = /^[A-Z]\d{1,3}$/;

const invalid = (message: string) => badRequest(message, 'MARKETING_INVALID_BODY');

function oneOf<T extends string>(value: unknown, label: string, allowed: readonly T[]): T {
  if (!allowed.includes(value as T)) throw invalid(`${label} is not supported`);
  return value as T;
}

/** Each id once, in the order given. */
function idList(value: unknown, label: string, pattern: RegExp, clean: (id: string) => string): string[] {
  if (!Array.isArray(value) || value.length > 50) throw invalid(`${label} must be a list of up to 50 ids`);
  return [...new Set(value.map((entry) => {
    const id = clean(requireText(entry, label, 60));
    if (!pattern.test(id)) throw invalid(`${id} is not a valid id in ${label}`);
    return id;
  }))];
}

function optionalDay(value: unknown, label: string): string | null {
  const day = optionalText(value, label, 10);
  if (!day) return null;
  const date = new Date(`${day}T00:00:00Z`);
  // The round trip also turns away days that don't exist, such as 2026-02-30.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) throw invalid(`${label} should look like 2026-12-31`);
  return day;
}

function optionalLink(value: unknown, label: string): string | null {
  const link = optionalText(value, label, 500);
  if (link && !(link.startsWith('https://') && URL.canParse(link))) throw invalid(`${label} should start with https://`);
  return link;
}

const CONTENT_FIELDS: { [K in keyof ContentInput]: (value: unknown) => ContentInput[K] } = {
  title: (value) => requireText(value, 'title', 200),
  site: (value) => oneOf<ContentSite>(value, 'site', CONTENT_SITES),
  stage: (value) => oneOf<ContentStage>(value, 'stage', CONTENT_STAGES),
  questionIds: (value) => idList(value, 'questionIds', QUESTION_ID, (id) => id.toUpperCase()),
  factIds: (value) => idList(value, 'factIds', ID, (id) => id),
  owner: (value) => optionalText(value, 'owner', 200),
  dueOn: (value) => optionalDay(value, 'dueOn'),
  draftUrl: (value) => optionalLink(value, 'draftUrl'),
  publishedUrl: (value) => optionalLink(value, 'publishedUrl'),
  notes: (value) => optionalText(value, 'notes', 2000),
};

const FACT_FIELDS: { [K in keyof FactInput]: (value: unknown) => FactInput[K] } = {
  topic: (value) => requireText(value, 'topic', 60),
  question: (value) => requireText(value, 'question', 500),
  answer: (value) => optionalText(value, 'answer', 2000),
  status: (value) => oneOf<FactStatus>(value, 'status', FACT_STATUSES),
};

function parseChanges<T extends object>(body: Body, fields: { [K in keyof T]: (value: unknown) => T[K] }): Partial<T> {
  const changes: Partial<T> = {};
  for (const key of Object.keys(fields) as Array<keyof T & string>) {
    if (body[key] !== undefined) changes[key] = fields[key](body[key]);
  }
  if (Object.keys(changes).length === 0) throw invalid('Nothing to save');
  return changes;
}

/** A new article. Only the title and site are needed. */
export function parseContent(body: Body): ContentInput {
  return {
    title: CONTENT_FIELDS.title(body.title), site: CONTENT_FIELDS.site(body.site), stage: CONTENT_FIELDS.stage(body.stage ?? 'idea'),
    questionIds: CONTENT_FIELDS.questionIds(body.questionIds ?? []), factIds: CONTENT_FIELDS.factIds(body.factIds ?? []), owner: CONTENT_FIELDS.owner(body.owner),
    dueOn: CONTENT_FIELDS.dueOn(body.dueOn), draftUrl: CONTENT_FIELDS.draftUrl(body.draftUrl), publishedUrl: CONTENT_FIELDS.publishedUrl(body.publishedUrl),
    notes: CONTENT_FIELDS.notes(body.notes),
  };
}

export const parseContentChanges = (body: Body): Partial<ContentInput> => parseChanges<ContentInput>(body, CONTENT_FIELDS);

/** A new fact always starts out to be confirmed. */
export function parseFact(body: Body): Omit<FactInput, 'status'> {
  return { topic: FACT_FIELDS.topic(body.topic), question: FACT_FIELDS.question(body.question), answer: FACT_FIELDS.answer(body.answer) };
}

export const parseFactChanges = (body: Body): Partial<FactInput> => parseChanges<FactInput>(body, FACT_FIELDS);

export function parseId(value: string, label: string): string {
  if (!ID.test(value)) throw badRequest(`${label} is not valid`, 'MARKETING_INVALID_ID');
  return value;
}
