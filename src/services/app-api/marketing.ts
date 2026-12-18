import { AppApiHttpError } from './errors';
import { getJson } from './http';
import type { SeoSiteId } from './seo';

export type ContentStage = 'idea' | 'facts' | 'drafting' | 'review' | 'published';
export type ContentSite = SeoSiteId | 'both';

/** One piece of content as the Content board expects it from GET /api/marketing/content (not built yet). */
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

/** One fact Adam confirms once, so every article can use it (GET /api/marketing/facts, not built yet). */
export interface MarketingFact {
  id: string;
  topic: string;
  question: string;
  answer: string | null;
  status: FactStatus;
  confirmedBy: string | null;
  confirmedOn: string | null;
}

async function listOr404<T>(path: string, key: string): Promise<{ ready: boolean; rows: T[] }> {
  try {
    const body = await getJson<Record<string, T[]>>(path);
    return { ready: true, rows: body[key] ?? [] };
  } catch (error) {
    if (error instanceof AppApiHttpError && error.statusCode === 404) return { ready: false, rows: [] };
    throw error;
  }
}

export function listContentItems(): Promise<{ ready: boolean; rows: ContentItem[] }> {
  return listOr404<ContentItem>('/api/marketing/content', 'items');
}

export function listMarketingFacts(): Promise<{ ready: boolean; rows: MarketingFact[] }> {
  return listOr404<MarketingFact>('/api/marketing/facts', 'facts');
}
