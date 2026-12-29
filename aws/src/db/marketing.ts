import { insertRow, updateRow, type RowValues } from './crmRows.js';
import type { Queryable } from './sellersSummary.js';

export const CONTENT_SITES = ['resolutionav', 'stereobuyers', 'both'] as const;
export type ContentSite = (typeof CONTENT_SITES)[number];
export const CONTENT_STAGES = ['idea', 'facts', 'drafting', 'review', 'published'] as const;
export type ContentStage = (typeof CONTENT_STAGES)[number];
export const FACT_STATUSES = ['to-confirm', 'confirmed'] as const;
export type FactStatus = (typeof FACT_STATUSES)[number];

export interface ContentInput {
  title: string; site: ContentSite; stage: ContentStage; questionIds: string[]; factIds: string[]; owner: string | null; dueOn: string | null;
  draftUrl: string | null; publishedUrl: string | null; notes: string | null;
}
export interface ContentItem extends ContentInput { id: string; updatedAt: string }

export interface FactInput { topic: string; question: string; answer: string | null; status: FactStatus }
export interface MarketingFact extends FactInput { id: string; confirmedBy: string | null; confirmedOn: string | null }

/** Who is saving. `day` is today in New York, stamped on a confirmed fact. */
export interface FactEditor { email: string; name: string; day: string }
export type FactSave = 'saved' | 'missing' | 'needs-answer';

const text = (value: unknown): string | null => (value == null ? null : String(value));

const CONTENT_COLUMNS: Record<keyof ContentInput, string> = {
  title: 'title', site: 'site', stage: 'stage', questionIds: 'question_ids', factIds: 'fact_ids', owner: 'owner', dueOn: 'due_on',
  draftUrl: 'draft_url', publishedUrl: 'published_url', notes: 'notes',
};
const contentRow = (input: Partial<ContentInput>): RowValues =>
  Object.fromEntries((Object.keys(input) as Array<keyof ContentInput>).map((key) => [CONTENT_COLUMNS[key], input[key] ?? null]));

export async function listContent(db: Queryable, id: string | null = null): Promise<ContentItem[]> {
  const result = await db.query(
    `SELECT *, due_on::text AS due_day FROM marketing_content WHERE $1::text IS NULL OR id = $1 ORDER BY due_on NULLS LAST, created_at, lower(title), id`, [id],
  );
  return result.rows.map((row) => ({
    id: String(row.id), title: String(row.title), site: row.site as ContentSite, stage: row.stage as ContentStage, questionIds: row.question_ids as string[],
    factIds: row.fact_ids as string[], owner: text(row.owner), dueOn: text(row.due_day), draftUrl: text(row.draft_url), publishedUrl: text(row.published_url),
    notes: text(row.notes), updatedAt: new Date(row.updated_at as string | Date).toISOString(),
  }));
}

/** The ids that are not in the facts library. */
export async function unknownFacts(db: Queryable, ids: string[]): Promise<string[]> {
  const result = await db.query(`SELECT x.id FROM unnest($1::text[]) AS x (id) WHERE NOT EXISTS (SELECT 1 FROM marketing_facts f WHERE f.id = x.id)`, [ids]);
  return result.rows.map((row) => String(row.id));
}

export function addContent(db: Queryable, input: ContentInput, by: string): Promise<string> {
  return insertRow(db, 'marketing-content', contentRow(input), by);
}

/** Saves only the fields given, so moving a card leaves the rest alone. */
export function updateContent(db: Queryable, id: string, changes: Partial<ContentInput>, by: string): Promise<boolean> {
  return updateRow(db, 'marketing-content', id, contentRow(changes), by);
}

const factFrom = (row: Record<string, unknown>): MarketingFact => ({
  id: String(row.id), topic: String(row.topic), question: String(row.question), answer: text(row.answer), status: row.status as FactStatus,
  confirmedBy: text(row.confirmed_by), confirmedOn: text(row.confirmed_day),
});

export async function listFacts(db: Queryable, id: string | null = null): Promise<MarketingFact[]> {
  const result = await db.query(
    `SELECT *, confirmed_on::text AS confirmed_day FROM marketing_facts WHERE $1::text IS NULL OR id = $1 ORDER BY lower(topic), created_at, id`, [id],
  );
  return result.rows.map(factFrom);
}

/** Adds a fact, still to be confirmed. */
export function addFact(db: Queryable, input: Omit<FactInput, 'status'>, by: string): Promise<string> {
  return insertRow(db, 'marketing-fact', { ...input }, by);
}

/**
 * Saves the fields given. Confirming stamps who did it and when.
 * A new question or answer on a confirmed fact is stamped again, so the name on it always belongs to the words shown.
 */
export async function updateFact(db: Queryable, id: string, changes: Partial<FactInput>, editor: FactEditor): Promise<FactSave> {
  const row = (await db.query(`SELECT *, confirmed_on::text AS confirmed_day FROM marketing_facts WHERE id = $1 FOR UPDATE`, [id])).rows[0];
  if (!row) return 'missing';
  const before = factFrom(row);
  const { topic, question, answer, status } = { ...before, ...changes };
  if (status === 'confirmed' && !answer) return 'needs-answer';
  const sameWords = before.status === 'confirmed' && before.question === question && before.answer === answer;
  const stamp = status !== 'confirmed' ? { confirmed_by: null, confirmed_on: null }
    : sameWords ? { confirmed_by: before.confirmedBy, confirmed_on: before.confirmedOn }
      : { confirmed_by: editor.name, confirmed_on: editor.day };
  await updateRow(db, 'marketing-fact', id, { topic, question, answer, status, ...stamp }, editor.email);
  return 'saved';
}
