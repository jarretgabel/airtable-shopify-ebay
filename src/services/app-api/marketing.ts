import { patchJson, postJson } from './http';
import { listOr404 } from './optionalList';
import type { SeoSiteId } from './seo';

export type ContentStage = 'idea' | 'facts' | 'drafting' | 'review' | 'published';
export type ContentSite = SeoSiteId | 'both';

/** One piece of content on the Content board (GET /api/marketing/content). */
export interface ContentItem {
  id: string;
  title: string;
  site: ContentSite;
  stage: ContentStage;
  questionIds: string[];
  factIds: string[];
  owner: string | null;
  dueOn: string | null;
  draftUrl: string | null;
  publishedUrl: string | null;
  notes: string | null;
  updatedAt: string | null;
}

export type FactStatus = 'to-confirm' | 'confirmed';

/** One fact Adam confirms once, so every article can use it (GET /api/marketing/facts). */
export interface MarketingFact {
  id: string;
  topic: string;
  question: string;
  answer: string | null;
  status: FactStatus;
  confirmedBy: string | null;
  confirmedOn: string | null;
}

export function listContentItems(): Promise<{ ready: boolean; rows: ContentItem[] }> {
  return listOr404<ContentItem>('/api/marketing/content', 'items');
}

export function listMarketingFacts(): Promise<{ ready: boolean; rows: MarketingFact[] }> {
  return listOr404<MarketingFact>('/api/marketing/facts', 'facts');
}

export type ContentInput = Omit<ContentItem, 'id' | 'updatedAt'>;
export type FactInput = Pick<MarketingFact, 'topic' | 'question' | 'answer' | 'status'>;

export async function addContentItem(input: ContentInput): Promise<ContentItem> {
  return (await postJson<{ item: ContentItem }>('/api/marketing/content', input)).item;
}

/** Saves only the fields given. */
export async function updateContentItem(id: string, changes: Partial<ContentInput>): Promise<ContentItem> {
  return (await patchJson<{ item: ContentItem }>(`/api/marketing/content/${encodeURIComponent(id)}`, changes)).item;
}

/** A new fact always starts out to be confirmed. */
export async function addMarketingFact(input: Omit<FactInput, 'status'>): Promise<MarketingFact> {
  return (await postJson<{ fact: MarketingFact }>('/api/marketing/facts', input)).fact;
}

/** Saves only the fields given. Confirming records the signed-in user's name and today's date. */
export async function updateMarketingFact(id: string, changes: Partial<FactInput>): Promise<MarketingFact> {
  return (await patchJson<{ fact: MarketingFact }>(`/api/marketing/facts/${encodeURIComponent(id)}`, changes)).fact;
}
