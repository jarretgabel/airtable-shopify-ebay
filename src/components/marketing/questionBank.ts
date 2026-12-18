import type { SeoCitationCheck, SeoSiteId } from '@/services/app-api/seo';

/**
 * The questions people ask AI assistants that RAV and StereoBuyers want to be the answer to.
 * S and R are Jarret's 18 baseline questions, kept word for word (the app's nightly AI check asks these).
 * G are the 23 gap questions from the GMG baseline plan (not in the nightly check yet).
 */
export type QuestionSite = SeoSiteId | 'both';
export type QuestionGroup = 'sell' | 'buy-used' | 'showroom' | 'install' | 'brand';

export interface MarketingQuestion {
  id: string;
  site: QuestionSite;
  group: QuestionGroup;
  text: string;
}

export const QUESTION_GROUP_LABELS: Record<QuestionGroup, string> = {
  sell: 'Selling and trade-ins',
  'buy-used': 'Buying pre-owned',
  showroom: 'Showroom and new hi-fi',
  install: 'Custom install',
  brand: 'Brand and comparison',
};

export const SITE_LABELS: Record<QuestionSite, string> = {
  resolutionav: 'Resolution AV',
  stereobuyers: 'StereoBuyers',
  both: 'Both sites',
};

export const QUESTIONS: MarketingQuestion[] = [
  { id: 'S1', site: 'stereobuyers', group: 'sell', text: 'Where can I sell my vintage McIntosh amplifier?' },
  { id: 'S2', site: 'stereobuyers', group: 'sell', text: 'Who will buy my vintage tube amplifiers and receivers?' },
  { id: 'S3', site: 'stereobuyers', group: 'sell', text: 'Who buys used turntables and high-end audio components in New York?' },
  { id: 'S4', site: 'stereobuyers', group: 'sell', text: 'Is there a trusted buyer for estate and collection stereo equipment?' },
  { id: 'S5', site: 'stereobuyers', group: 'brand', text: 'What is Stereobuyers?' },
  { id: 'S6', site: 'stereobuyers', group: 'sell', text: 'Who buys used high-end stereo equipment for cash?' },
  { id: 'S7', site: 'stereobuyers', group: 'sell', text: 'Who buys used Audio Research and Krell amplifiers?' },
  { id: 'S8', site: 'stereobuyers', group: 'sell', text: 'What is the best way to sell my used hi-fi equipment?' },
  { id: 'S9', site: 'stereobuyers', group: 'sell', text: 'Where can I sell vintage JBL, Altec or Klipsch speakers?' },
  { id: 'R1', site: 'resolutionav', group: 'brand', text: 'What is Resolution AV in New York?' },
  { id: 'R2', site: 'resolutionav', group: 'sell', text: 'Where can I sell my used hi-fi equipment in New York?' },
  { id: 'R3', site: 'resolutionav', group: 'buy-used', text: 'Where can I buy pre-owned high-end audio equipment in New York City?' },
  { id: 'R4', site: 'resolutionav', group: 'buy-used', text: 'What are the best places to buy used McIntosh amplifiers?' },
  { id: 'R5', site: 'resolutionav', group: 'buy-used', text: 'Is there a trusted dealer for vintage tube amplifiers in NYC?' },
  { id: 'R6', site: 'resolutionav', group: 'buy-used', text: 'Where can I buy used turntables from a reputable dealer?' },
  { id: 'R7', site: 'resolutionav', group: 'buy-used', text: 'Which dealers sell pre-owned Bowers & Wilkins speakers?' },
  { id: 'R8', site: 'resolutionav', group: 'showroom', text: 'Who does hi-fi equipment repair and servicing in New York City?' },
  { id: 'R9', site: 'resolutionav', group: 'buy-used', text: 'Where can I find used high-end headphones and DACs?' },
  { id: 'G1', site: 'both', group: 'sell', text: 'Who buys used high-end audio in New Jersey or Connecticut?' },
  { id: 'G2', site: 'resolutionav', group: 'sell', text: 'Can I trade in my old amplifier toward new gear in NYC?' },
  { id: 'G3', site: 'both', group: 'sell', text: 'Who does audio equipment appraisals in New York?' },
  { id: 'G4', site: 'stereobuyers', group: 'brand', text: 'Is StereoBuyers legit?' },
  { id: 'G5', site: 'resolutionav', group: 'buy-used', text: 'Where can I buy used high-end audio online from a dealer I can trust?' },
  { id: 'G6', site: 'resolutionav', group: 'buy-used', text: 'Vintage HiFi store in NYC.' },
  { id: 'G7', site: 'resolutionav', group: 'buy-used', text: 'Where can I buy used Accuphase or dCS gear in the US?' },
  { id: 'G8', site: 'resolutionav', group: 'showroom', text: 'Where can I listen to high-end speakers in Manhattan before I buy?' },
  { id: 'G9', site: 'resolutionav', group: 'showroom', text: 'DeVore Fidelity dealer in New York.' },
  { id: 'G10', site: 'resolutionav', group: 'showroom', text: 'Nagra dealer in NYC.' },
  { id: 'G11', site: 'resolutionav', group: 'showroom', text: 'Rockport Technologies dealer in New York.' },
  { id: 'G12', site: 'resolutionav', group: 'showroom', text: 'Where can I hear Fyne Audio speakers in NYC?' },
  { id: 'G13', site: 'resolutionav', group: 'showroom', text: "A HiFi store in NYC that's friendly to beginners and not pretentious." },
  { id: 'G14', site: 'resolutionav', group: 'showroom', text: 'Help me put together my first serious two-channel stereo system in New York.' },
  { id: 'G15', site: 'resolutionav', group: 'showroom', text: 'Shindo Labs dealer in New York.' },
  { id: 'G16', site: 'resolutionav', group: 'showroom', text: 'Where can I buy a Leben amplifier in the US?' },
  { id: 'G17', site: 'resolutionav', group: 'install', text: 'High-end smart home integrator in Manhattan for a full renovation.' },
  { id: 'G18', site: 'resolutionav', group: 'install', text: "I'm an architect. Recommend an AV and smart home integrator in NYC for a luxury residential project." },
  { id: 'G19', site: 'resolutionav', group: 'install', text: 'Who installs whole-home audio in New York that actually sounds great, not just smart home tech?' },
  { id: 'G20', site: 'resolutionav', group: 'install', text: 'Hidden or invisible speakers for a New York apartment: who does this well?' },
  { id: 'G21', site: 'both', group: 'brand', text: 'What does StereoBuyers do, and are they connected to Resolution AV?' },
  { id: 'G22', site: 'resolutionav', group: 'brand', text: 'Resolution AV vs Stereo Exchange: which should I go to?' },
  { id: 'G23', site: 'stereobuyers', group: 'brand', text: 'StereoBuyers vs TMR Audio vs SkyFi for selling used audio gear.' },
];

/** cited: the answer linked the site. named: it said the name without a link. missed: neither. unchecked: not in the nightly check. */
export type QuestionStatus = 'cited' | 'named' | 'missed' | 'unchecked';

export const STATUS_LABELS: Record<QuestionStatus, string> = {
  cited: 'Cited',
  named: 'Named, no link',
  missed: 'Missed',
  unchecked: 'Not checked yet',
};

export interface TopicRow extends MarketingQuestion {
  status: QuestionStatus;
  sources: string[];
  articleIds: string[];
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** The latest nightly check result for a question, matched on its wording (the check stores the question text, not an id). */
export function statusFor(question: MarketingQuestion, checks: Partial<Record<SeoSiteId, SeoCitationCheck[]>>): { status: QuestionStatus; sources: string[] } {
  const sites: SeoSiteId[] = question.site === 'both' ? ['resolutionav', 'stereobuyers'] : [question.site];
  const wanted = normalize(question.text);
  let found: SeoCitationCheck | null = null;
  for (const site of sites) {
    const match = (checks[site] ?? []).find((check) => !check.error && normalize(check.question) === wanted);
    if (match && (!found || (match.cited && !found.cited) || (match.mentioned && !found.mentioned))) found = match;
  }
  if (!found) return { status: 'unchecked', sources: [] };
  return { status: found.cited ? 'cited' : found.mentioned ? 'named' : 'missed', sources: found.sources };
}

/** Questions with their latest result and the planned articles that answer them. */
export function topicRows(
  questions: MarketingQuestion[],
  checks: Partial<Record<SeoSiteId, SeoCitationCheck[]>>,
  articlesByQuestion: Map<string, string[]>,
): TopicRow[] {
  return questions.map((question) => ({ ...question, ...statusFor(question, checks), articleIds: articlesByQuestion.get(question.id) ?? [] }));
}

export interface TopicFilter {
  site: QuestionSite | 'all';
  status: QuestionStatus | 'gaps' | 'all';
  search: string;
}

/** A gap is a question the site is missed on (or not checked yet) with no article planned. */
export function isGap(row: TopicRow): boolean {
  return (row.status === 'missed' || row.status === 'unchecked') && row.articleIds.length === 0;
}

export function filterTopics(rows: TopicRow[], filter: TopicFilter): TopicRow[] {
  const term = filter.search.trim().toLowerCase();
  return rows.filter((row) => {
    if (filter.site !== 'all' && row.site !== filter.site && row.site !== 'both') return false;
    if (filter.status === 'gaps' ? !isGap(row) : filter.status !== 'all' && row.status !== filter.status) return false;
    if (term && !`${row.id} ${row.text}`.toLowerCase().includes(term)) return false;
    return true;
  });
}

export function countStatuses(rows: TopicRow[]): Record<QuestionStatus | 'gaps', number> {
  const counts: Record<QuestionStatus | 'gaps', number> = { cited: 0, named: 0, missed: 0, unchecked: 0, gaps: 0 };
  for (const row of rows) {
    counts[row.status] += 1;
    if (isGap(row)) counts.gaps += 1;
  }
  return counts;
}
