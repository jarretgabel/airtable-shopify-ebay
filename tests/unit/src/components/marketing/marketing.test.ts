import { describe, expect, it } from 'vitest';
import { isCrmPath, isMarketingPath, MARKETING_SUB_PATHS } from '@/app/sectionPaths';
import {
  articlesByQuestion, contentByFact, groupContent, rankFacts, readiness, STARTER_CONTENT, STARTER_FACTS,
  MARKETING_CONTENT_PATH, MARKETING_FACTS_PATH,
} from '@/components/marketing/contentPlan';
import { changedFields, contentInput, draftFromContent, emptyContent, factInput, factsWarning, validateContent, validateFact } from '@/components/marketing/drafts';
import { countStatuses, filterTopics, isGap, QUESTIONS, statusFor, topicRows } from '@/components/marketing/questionBank';
import { change, formatChange, formatScore, pagesLabel, MARKETING_TOPICS_PATH, MARKETING_VISIBILITY_PATH, siteVisibility } from '@/components/marketing/visibility';
import type { ContentInput, MarketingFact } from '@/services/app-api/marketing';
import type { SeoCitationCheck, SeoSummary } from '@/services/app-api/seo';

const check = (question: string, mentioned: boolean, cited: boolean, extra: Partial<SeoCitationCheck> = {}): SeoCitationCheck => ({
  question, mentioned, cited, sources: [], answer: '', error: null, ...extra,
});

describe('question bank', () => {
  it('has the 18 baseline and 23 gap questions with unique ids', () => {
    expect(QUESTIONS).toHaveLength(41);
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(41);
  });

  it('reads the nightly result by wording, ignoring case and punctuation', () => {
    const s8 = QUESTIONS.find((q) => q.id === 'S8')!;
    expect(statusFor(s8, { stereobuyers: [check('what is the BEST way to sell my used hi-fi equipment', false, true)] }).status).toBe('cited');
    expect(statusFor(s8, { stereobuyers: [check(s8.text, true, false)] }).status).toBe('named');
    expect(statusFor(s8, { stereobuyers: [check(s8.text, false, false)] }).status).toBe('missed');
    expect(statusFor(s8, { resolutionav: [check(s8.text, true, true)] }).status).toBe('unchecked');
  });

  it('skips failed checks', () => {
    const r1 = QUESTIONS.find((q) => q.id === 'R1')!;
    expect(statusFor(r1, { resolutionav: [check(r1.text, true, true, { error: 'timeout' })] }).status).toBe('unchecked');
  });

  it('marks a gap only when missed or unchecked and no article is planned', () => {
    const rows = topicRows(QUESTIONS, { stereobuyers: [check('Who buys used high-end stereo equipment for cash?', false, false)] }, articlesByQuestion(STARTER_CONTENT));
    const s6 = rows.find((row) => row.id === 'S6')!;
    expect(s6.status).toBe('missed');
    expect(s6.articleIds).toEqual(['a6']);
    expect(isGap(s6)).toBe(false);
    expect(isGap(rows.find((row) => row.id === 'G17')!)).toBe(true);
    const counts = countStatuses(rows);
    expect(counts.missed).toBe(1);
    expect(counts.unchecked).toBe(40);
  });

  it('filters by site (both-site questions show on either), status and search', () => {
    const rows = topicRows(QUESTIONS, {}, new Map());
    const rav = filterTopics(rows, { site: 'resolutionav', status: 'all', search: '' });
    expect(rav.some((row) => row.id === 'G21')).toBe(true);
    expect(rav.some((row) => row.id === 'S1')).toBe(false);
    expect(filterTopics(rows, { site: 'all', status: 'all', search: 'mcintosh' }).map((row) => row.id)).toEqual(['S1', 'R4']);
    expect(filterTopics(rows, { site: 'all', status: 'gaps', search: '' })).toHaveLength(41);
  });
});

describe('content plan', () => {
  it('starts with the 10 planned articles, all waiting on facts, each fact known', () => {
    expect(STARTER_CONTENT).toHaveLength(10);
    expect(STARTER_CONTENT.every((item) => item.stage === 'facts')).toBe(true);
    const factIds = new Set(STARTER_FACTS.map((fact) => fact.id));
    expect(STARTER_CONTENT.flatMap((item) => item.factIds).every((id) => factIds.has(id))).toBe(true);
    expect(STARTER_FACTS.every((fact) => fact.status === 'to-confirm' && fact.answer === null)).toBe(true);
    const questionIds = new Set(QUESTIONS.map((q) => q.id));
    expect(STARTER_CONTENT.flatMap((item) => item.questionIds).every((id) => questionIds.has(id))).toBe(true);
  });

  it('counts confirmed facts per article and treats unknown ids as missing', () => {
    const facts: MarketingFact[] = STARTER_FACTS.map((fact) => (fact.id === 'pickup' ? { ...fact, status: 'confirmed', answer: 'Yes' } : fact));
    const a6 = STARTER_CONTENT.find((item) => item.id === 'a6')!;
    expect(readiness(a6, facts)).toMatchObject({ confirmed: 1, needed: 2 });
    expect(readiness({ ...a6, factIds: ['nope'] }, facts).missing[0].id).toBe('nope');
  });

  it('groups by stage and filters by site and search', () => {
    const columns = groupContent(STARTER_CONTENT, 'stereobuyers', '');
    expect(columns.map((column) => column.stage)).toEqual(['idea', 'facts', 'drafting', 'review', 'published']);
    expect(columns[1].items).toHaveLength(4);
    expect(groupContent(STARTER_CONTENT, 'all', 'turntable')[1].items.map((item) => item.id)).toEqual(['a8']);
  });

  it('ranks the facts holding up the most articles first, confirmed ones last', () => {
    const ranked = rankFacts(STARTER_FACTS, STARTER_CONTENT);
    expect(ranked[0].id).toBe('pickup');
    expect(ranked[0].blocks).toHaveLength(4);
    const withConfirmed = rankFacts(STARTER_FACTS.map((fact) => (fact.id === 'pickup' ? { ...fact, status: 'confirmed' as const } : fact)), STARTER_CONTENT);
    expect(withConfirmed[withConfirmed.length - 1].id).toBe('pickup');
    expect(contentByFact([{ ...STARTER_CONTENT[0], stage: 'published' }]).size).toBe(0);
  });

  it('needs a title, known questions, a real date and https links', () => {
    expect(validateContent(emptyContent())).toEqual({ title: 'Add a title.' });
    expect(validateContent({ ...emptyContent(['s8', 'S99'], 'A title'), dueOn: '12/31', draftUrl: 'docs.google.com/x', publishedUrl: 'https://a.com/b' })).toEqual({
      questionIds: 'Not on the Article topics page: S99.', dueOn: 'Due date should look like 2026-12-31.', draftUrl: 'Links start with https://',
    });
    expect(emptyContent(['S8'], 'Q', 'stereobuyers')).toMatchObject({ questionIds: 'S8', title: 'Q', site: 'stereobuyers', stage: 'idea' });
  });
});

describe('drafts', () => {
  const a1 = STARTER_CONTENT[0];

  it('sends an untouched article back unchanged, and only what changed otherwise', () => {
    expect(changedFields<ContentInput>(a1, contentInput(draftFromContent(a1)))).toEqual({});
    expect(changedFields<ContentInput>(a1, contentInput({ ...draftFromContent(a1), stage: 'drafting', questionIds: 's8 g2, S8' }))).toEqual({ stage: 'drafting', questionIds: ['S8', 'G2'] });
  });

  it('warns once an article is being written with unconfirmed facts', () => {
    expect(factsWarning(a1, STARTER_FACTS)).toBeNull();
    expect(factsWarning({ ...a1, stage: 'drafting' }, STARTER_FACTS)).toContain('4 facts are not confirmed yet');
    expect(factsWarning({ ...a1, stage: 'published' }, STARTER_FACTS.map((fact) => ({ ...fact, status: 'confirmed' as const })))).toBeNull();
  });

  it('needs an answer before a fact is confirmed', () => {
    const draft = { topic: 'Selling', question: 'Pickup?', answer: ' ', confirmed: true };
    expect(validateFact(draft)).toEqual({ answer: 'Add the answer before confirming it.' });
    expect(factInput({ ...draft, confirmed: false })).toEqual({ topic: 'Selling', question: 'Pickup?', answer: null, status: 'to-confirm' });
  });
});

describe('visibility', () => {
  const summary = (extra: Partial<SeoSummary> = {}): SeoSummary => ({
    searchConsole: {
      syncedAt: '2026-12-16', error: null, rangeEnd: '2026-12-15',
      current: { clicks: 120, impressions: 5000, ctr: 0.02, position: 8.4 },
      previous: { clicks: 100, impressions: 5000, ctr: 0.02, position: 9 },
      daily: [], queries: [], pages: [],
    },
    latestRun: {
      id: 1, startedAt: '2026-12-16', finishedAt: '2026-12-16T09:00:00Z', status: 'completed', pageCount: 574, avgSeoScore: 99.6, avgAioScore: 98.2,
      siteChecks: [{ id: 'llms-txt', label: 'llms.txt', pass: true }, { id: 'robots', label: 'robots', pass: false }],
    },
    running: false,
    trend: [],
    byType: [],
    topIssues: [
      { id: 'a', kind: 'aio', label: 'Answer text', pages: 40, pointsLost: 1 },
      { id: 'b', kind: 'seo', label: 'Short page', pages: 5, pointsLost: 1 },
      { id: 'c', kind: 'aio', label: 'Specs', pages: 90, pointsLost: 1 },
    ],
    pages: [],
    pagesTruncated: false,
    pageSpeed: [
      { url: '/', pageType: 'home', performance: 80, accessibility: null, bestPractices: null, seo: null, lcpMs: null, fcpMs: null, tbtMs: null, cls: null, error: null, checkedAt: null },
      { url: '/b', pageType: 'p', performance: 60, accessibility: null, bestPractices: null, seo: null, lcpMs: null, fcpMs: null, tbtMs: null, cls: null, error: null, checkedAt: null },
      { url: '/c', pageType: 'p', performance: null, accessibility: null, bestPractices: null, seo: null, lcpMs: null, fcpMs: null, tbtMs: null, cls: null, error: 'x', checkedAt: null },
    ],
    citations: {
      running: false,
      latestRun: { id: 9, finishedAt: '2026-12-16T09:31:00Z', status: 'completed', questionCount: 3, mentionedCount: 1, citedCount: 2, error: null },
      checks: [check('q1', true, true), check('q2', false, true), check('q3', false, false)],
      history: [{ finishedAt: 'a', questionCount: 3, mentionedCount: 0, citedCount: 0 }, { finishedAt: 'b', questionCount: 3, mentionedCount: 1, citedCount: 2 }],
    },
    ...extra,
  });

  it('splits one site summary into SEO, AEO and GEO', () => {
    const view = siteVisibility('resolutionav', summary());
    expect(view.pages).toBe(574);
    expect(view.seo.clicks).toEqual({ now: 120, before: 100, pct: 20 });
    expect(view.seo.medianSpeed).toBe(70);
    expect(view.seo.issues.map((issue) => issue.id)).toEqual(['b']);
    expect(view.aeo.issues.map((issue) => issue.id)).toEqual(['c', 'a']);
    expect(view.aeo.failing).toBe(1);
    expect(view.geo).toMatchObject({ questions: 3, named: 1, cited: 2, showedUp: 2, trend: [0, 1], missed: ['q3'] });
  });

  it('copes with no Search Console, no run and a failed AI check', () => {
    const view = siteVisibility('stereobuyers', summary({
      searchConsole: null,
      latestRun: null,
      citations: { running: false, latestRun: { id: 1, finishedAt: null, status: 'failed', questionCount: 9, mentionedCount: 0, citedCount: 0, error: 'boom' }, checks: [], history: [] },
    }));
    expect(view.seo.clicks).toBeNull();
    expect(view.seo.score).toBeNull();
    expect(view.geo.questions).toBe(0);
  });

  it('formats changes', () => {
    expect(formatChange(change(5, 0))).toBe('');
    expect(formatChange(change(10, 10))).toBe('flat');
    expect(formatChange(change(9, 10))).toBe('-10%');
    expect(formatChange(change(15, 10))).toBe('+50%');
    expect(formatScore(99.6)).toBe('99.6');
    expect(formatScore(99.96)).toBe('100');
    expect(formatScore(null)).toBe('–');
    expect(pagesLabel(1)).toBe('1 page');
    expect(pagesLabel(1200)).toBe('1,200 pages');
  });
});

describe('section paths', () => {
  it('knows every Marketing page and the CRM pages', () => {
    for (const path of [MARKETING_VISIBILITY_PATH, MARKETING_TOPICS_PATH, MARKETING_CONTENT_PATH, MARKETING_FACTS_PATH]) {
      expect(MARKETING_SUB_PATHS).toContain(path);
      expect(isMarketingPath(path)).toBe(true);
    }
    expect(isMarketingPath('/seo')).toBe(false);
    expect(isCrmPath('/crm/contacts/abc-123')).toBe(true);
    expect(isCrmPath('/crm/contacts/a/b')).toBe(false);
    expect(isCrmPath('/crm/nope')).toBe(false);
  });
});
