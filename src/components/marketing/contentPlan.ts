import type { ContentItem, ContentStage, MarketingFact } from '@/services/app-api/marketing';

export const MARKETING_CONTENT_PATH = '/marketing/content';
export const MARKETING_FACTS_PATH = '/marketing/facts';

export const CONTENT_STAGES: ContentStage[] = ['idea', 'facts', 'drafting', 'review', 'published'];

export const CONTENT_STAGE_LABELS: Record<ContentStage, string> = {
  idea: 'Idea',
  facts: 'Waiting on facts',
  drafting: 'Drafting',
  review: 'Adam reviews',
  published: 'Published',
};

export const CONTENT_STAGE_HINTS: Record<ContentStage, string> = {
  idea: 'A question worth answering, not started.',
  facts: 'Needs facts from Adam before anyone writes.',
  drafting: 'Being written.',
  review: 'With Adam for a read. Nothing goes live without his OK.',
  published: 'Live on the site.',
};

/**
 * The facts every article leans on. Adam confirms each once; articles stay in "Waiting on facts" until theirs are in.
 * From the GMG first-10 article plan (2026-12-14). None are confirmed yet, so no answers are filled in.
 */
export const STARTER_FACTS: MarketingFact[] = [
  { id: 'seller-site', topic: 'Selling', question: 'Should seller articles name StereoBuyers, Resolution AV or both?', answer: null, status: 'to-confirm', confirmedBy: null, confirmedOn: null },
  { id: 'pickup', topic: 'Selling', question: 'Pickup: free in the tri-state? Large speakers? Shipping or movers outside the area?', answer: null, status: 'to-confirm', confirmedBy: null, confirmedOn: null },
  { id: 'payment', topic: 'Selling', question: 'Payment: on the spot or later, which method, and timing for shipped gear?', answer: null, status: 'to-confirm', confirmedBy: null, confirmedOn: null },
  { id: 'consignment', topic: 'Selling', question: 'Consignment and appraisals: offered or not, and on what terms?', answer: null, status: 'to-confirm', confirmedBy: null, confirmedOn: null },
  { id: 'estates', topic: 'Selling', question: 'Estates and whole collections: handled, and any size limits?', answer: null, status: 'to-confirm', confirmedBy: null, confirmedOn: null },
  { id: 'brands-bought', topic: 'Selling', question: 'Are Audio Research, Krell, JBL, Altec and Klipsch bought?', answer: null, status: 'to-confirm', confirmedBy: null, confirmedOn: null },
  { id: 'trade-ins', topic: 'Trade-ins', question: 'Do trade-ins apply to new, pre-owned or both? How is a trade value set? Which brands?', answer: null, status: 'to-confirm', confirmedBy: null, confirmedOn: null },
  { id: 'testing', topic: 'Pre-owned', question: 'What are the testing steps for pre-owned gear, who does them, and how is it packed and shipped?', answer: null, status: 'to-confirm', confirmedBy: null, confirmedOn: null },
  { id: 'warranty', topic: 'Pre-owned', question: 'Warranty and returns on pre-owned: what applies, if anything?', answer: null, status: 'to-confirm', confirmedBy: null, confirmedOn: null },
  { id: 'mcintosh', topic: 'Pre-owned', question: 'What does RAV check and restore on McIntosh? Is there stock on hand?', answer: null, status: 'to-confirm', confirmedBy: null, confirmedOn: null },
  { id: 'turntables', topic: 'Pre-owned', question: 'Which turntable brands are in stock? Is setup or service offered with a sale?', answer: null, status: 'to-confirm', confirmedBy: null, confirmedOn: null },
  { id: 'listening-room', topic: 'Showroom', question: 'Listening-room address, hours and how to book, after the move?', answer: null, status: 'to-confirm', confirmedBy: null, confirmedOn: null },
  { id: 'demo-brands', topic: 'Showroom', question: 'Which brands can be heard in the room now? Appointment only or walk-in?', answer: null, status: 'to-confirm', confirmedBy: null, confirmedOn: null },
  { id: 'first-visit', topic: 'Showroom', question: 'What is a first visit like? Share budget ranges or not?', answer: null, status: 'to-confirm', confirmedBy: null, confirmedOn: null },
];

function starter(id: string, title: string, site: ContentItem['site'], questionIds: string[], factIds: string[]): ContentItem {
  return { id, title, site, stage: 'facts', questionIds, factIds, owner: null, dueOn: null, draftUrl: null, publishedUrl: null, notes: null, updatedAt: null };
}

/** The first 10 articles from the GMG plan (2026-12-14), in its ranked order. Titles are questions; no prices or promises. */
export const STARTER_CONTENT: ContentItem[] = [
  starter('a1', 'What is the best way to sell used hi-fi equipment?', 'stereobuyers', ['S8'], ['consignment', 'payment', 'pickup', 'seller-site']),
  starter('a2', 'Can I trade in my old amplifier toward new gear?', 'resolutionav', ['G2'], ['trade-ins']),
  starter('a3', 'Buying used McIntosh: what to check before you buy', 'resolutionav', ['R4'], ['mcintosh', 'warranty']),
  starter('a4', 'How is pre-owned hi-fi tested before it ships?', 'resolutionav', ['R3', 'R5', 'G5'], ['testing', 'warranty']),
  starter('a5', 'How do I sell an inherited or estate stereo collection?', 'stereobuyers', ['S4'], ['estates', 'consignment', 'pickup']),
  starter('a6', 'Downsizing? How to sell your stereo without the hassle', 'stereobuyers', ['S6'], ['pickup', 'payment']),
  starter('a7', 'Who buys used Audio Research and Krell amplifiers?', 'stereobuyers', ['S7'], ['brands-bought', 'pickup']),
  starter('a8', 'Buying a used turntable: dealer or marketplace?', 'resolutionav', ['R6'], ['turntables', 'warranty']),
  starter('a9', 'Your first serious two-channel system in New York', 'resolutionav', ['G14', 'G13'], ['listening-room', 'first-visit']),
  starter('a10', 'Where to hear DeVore, Leben and Fyne speakers in NYC', 'resolutionav', ['G8', 'G9', 'G12'], ['demo-brands', 'listening-room']),
];

/** question id -> ids of the content that answers it. */
export function articlesByQuestion(items: ContentItem[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const item of items) {
    for (const questionId of item.questionIds) map.set(questionId, [...(map.get(questionId) ?? []), item.id]);
  }
  return map;
}

export interface Readiness {
  confirmed: number;
  needed: number;
  missing: MarketingFact[];
}

/** How many of an article's facts Adam has confirmed. A fact id with no row counts as missing. */
export function readiness(item: ContentItem, facts: MarketingFact[]): Readiness {
  const byId = new Map(facts.map((fact) => [fact.id, fact]));
  const missing: MarketingFact[] = [];
  let confirmed = 0;
  for (const id of item.factIds) {
    const fact = byId.get(id);
    if (fact?.status === 'confirmed') confirmed += 1;
    else missing.push(fact ?? { id, topic: 'Unknown', question: id, answer: null, status: 'to-confirm', confirmedBy: null, confirmedOn: null });
  }
  return { confirmed, needed: item.factIds.length, missing };
}

export interface ContentColumn {
  stage: ContentStage;
  items: ContentItem[];
}

export function groupContent(items: ContentItem[], site: ContentItem['site'] | 'all', search: string): ContentColumn[] {
  const term = search.trim().toLowerCase();
  const shown = items.filter((item) => (site === 'all' || item.site === site || item.site === 'both')
    && (!term || `${item.title} ${item.questionIds.join(' ')} ${item.owner ?? ''}`.toLowerCase().includes(term)));
  return CONTENT_STAGES.map((stage) => ({ stage, items: shown.filter((item) => item.stage === stage) }));
}

/** fact id -> the content waiting on it, so the facts library shows what each answer unblocks. */
export function contentByFact(items: ContentItem[]): Map<string, ContentItem[]> {
  const map = new Map<string, ContentItem[]>();
  for (const item of items) {
    if (item.stage === 'published') continue;
    for (const factId of item.factIds) map.set(factId, [...(map.get(factId) ?? []), item]);
  }
  return map;
}

/** Facts sorted so the ones blocking the most articles come first. */
export function rankFacts(facts: MarketingFact[], items: ContentItem[]): Array<MarketingFact & { blocks: ContentItem[] }> {
  const blocking = contentByFact(items);
  return facts
    .map((fact) => ({ ...fact, blocks: blocking.get(fact.id) ?? [] }))
    .sort((a, b) => Number(a.status === 'confirmed') - Number(b.status === 'confirmed') || b.blocks.length - a.blocks.length || a.topic.localeCompare(b.topic));
}

export interface ContentDraft {
  title: string;
  site: ContentItem['site'];
  stage: ContentStage;
  questionIds: string;
  owner: string;
  dueOn: string;
  notes: string;
}

export function emptyContent(questionIds: string[] = [], title = '', site: ContentItem['site'] = 'resolutionav'): ContentDraft {
  return { title, site, stage: 'idea', questionIds: questionIds.join(', '), owner: '', dueOn: '', notes: '' };
}

export function validateContent(draft: ContentDraft): string[] {
  const errors: string[] = [];
  if (!draft.title.trim()) errors.push('Add a title.');
  if (draft.dueOn && !/^\d{4}-\d{2}-\d{2}$/.test(draft.dueOn)) errors.push('Due date should look like 2026-12-31.');
  return errors;
}
