import type { ContentInput, ContentItem, ContentStage, FactInput, MarketingFact } from '@/services/app-api/marketing';
import { readiness } from './contentPlan';
import { QUESTIONS } from './questionBank';

/** What the article and fact forms hold while someone types, and what they send. */
export interface ContentDraft {
  title: string;
  site: ContentItem['site'];
  stage: ContentStage;
  questionIds: string;
  factIds: string[];
  owner: string;
  dueOn: string;
  draftUrl: string;
  publishedUrl: string;
  notes: string;
}

export type ContentErrors = Partial<Record<'title' | 'questionIds' | 'dueOn' | 'draftUrl' | 'publishedUrl', string>>;

export function emptyContent(questionIds: string[] = [], title = '', site: ContentItem['site'] = 'resolutionav'): ContentDraft {
  return { title, site, stage: 'idea', questionIds: questionIds.join(', '), factIds: [], owner: '', dueOn: '', draftUrl: '', publishedUrl: '', notes: '' };
}

export function draftFromContent(item: ContentItem): ContentDraft {
  return {
    title: item.title, site: item.site, stage: item.stage, questionIds: item.questionIds.join(', '), factIds: item.factIds, owner: item.owner ?? '',
    dueOn: item.dueOn ?? '', draftUrl: item.draftUrl ?? '', publishedUrl: item.publishedUrl ?? '', notes: item.notes ?? '',
  };
}

const splitIds = (text: string): string[] => [...new Set(text.toUpperCase().split(/[\s,;]+/).filter(Boolean))];
const orNull = (text: string): string | null => text.trim() || null;
const badLink = (text: string): boolean => Boolean(text.trim()) && !(text.trim().startsWith('https://') && URL.canParse(text.trim()));

export function validateContent(draft: ContentDraft): ContentErrors {
  const errors: ContentErrors = {};
  if (!draft.title.trim()) errors.title = 'Add a title.';
  const unknown = splitIds(draft.questionIds).filter((id) => !QUESTIONS.some((question) => question.id === id));
  if (unknown.length) errors.questionIds = `Not on the Article topics page: ${unknown.join(', ')}.`;
  if (draft.dueOn && !/^\d{4}-\d{2}-\d{2}$/.test(draft.dueOn)) errors.dueOn = 'Due date should look like 2026-12-31.';
  if (badLink(draft.draftUrl)) errors.draftUrl = 'Links start with https://';
  if (badLink(draft.publishedUrl)) errors.publishedUrl = 'Links start with https://';
  return errors;
}

export function contentInput(draft: ContentDraft): ContentInput {
  return {
    title: draft.title.trim(), site: draft.site, stage: draft.stage, questionIds: splitIds(draft.questionIds), factIds: draft.factIds, owner: orNull(draft.owner),
    dueOn: orNull(draft.dueOn), draftUrl: orNull(draft.draftUrl), publishedUrl: orNull(draft.publishedUrl), notes: orNull(draft.notes),
  };
}

/** Only what changed, so an edit doesn't undo what someone else saved in the other fields. */
export function changedFields<T extends object>(before: T, input: T): Partial<T> {
  return Object.fromEntries(Object.entries(input).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key as keyof T]))) as Partial<T>;
}

/** Said when an article is past "Waiting on facts" while Adam hasn't confirmed all of its facts. It warns; it doesn't stop the save. */
export function factsWarning(article: Pick<ContentItem, 'stage' | 'factIds'>, facts: MarketingFact[]): string | null {
  if (article.stage === 'idea' || article.stage === 'facts') return null;
  const left = readiness(article, facts).missing.length;
  if (left === 0) return null;
  return `${left === 1 ? '1 fact is' : `${left} facts are`} not confirmed yet. Leave ${left === 1 ? 'it' : 'them'} out of the article until Adam confirms.`;
}

export interface FactDraft { topic: string; question: string; answer: string; confirmed: boolean }
export type FactErrors = Partial<Record<'topic' | 'question' | 'answer', string>>;

export const EMPTY_FACT: FactDraft = { topic: '', question: '', answer: '', confirmed: false };

export function draftFromFact(fact: MarketingFact): FactDraft {
  return { topic: fact.topic, question: fact.question, answer: fact.answer ?? '', confirmed: fact.status === 'confirmed' };
}

export function validateFact(draft: FactDraft): FactErrors {
  const errors: FactErrors = {};
  if (!draft.topic.trim()) errors.topic = 'Add a topic.';
  if (!draft.question.trim()) errors.question = 'Add the question.';
  if (draft.confirmed && !draft.answer.trim()) errors.answer = 'Add the answer before confirming it.';
  return errors;
}

export function factInput(draft: FactDraft): FactInput {
  return { topic: draft.topic.trim(), question: draft.question.trim(), answer: orNull(draft.answer), status: draft.confirmed ? 'confirmed' : 'to-confirm' };
}
