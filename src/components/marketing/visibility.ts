import type { SeoSiteCheck, SeoSiteId, SeoSummary } from '@/services/app-api/seo';

export const MARKETING_VISIBILITY_PATH = '/marketing/visibility';
export const MARKETING_TOPICS_PATH = '/marketing/topics';

export const SITE_DOMAINS: Record<SeoSiteId, string> = {
  resolutionav: 'resolutionavnyc.com',
  stereobuyers: 'stereobuyers.com',
};

export const SITE_SEO_PATHS: Record<SeoSiteId, string> = {
  resolutionav: '/seo',
  stereobuyers: '/seo-stereobuyers',
};

/** Plain-words definitions shown on the page, so everyone means the same thing by the three letters. */
export const PILLARS = {
  seo: { label: 'SEO', name: 'Search engines', hint: 'Showing up and getting clicks in Google.' },
  aeo: { label: 'AEO', name: 'Answer engines', hint: 'Pages built so Google answers and AI tools can quote them: clear answers, questions, specs, schema.' },
  geo: { label: 'GEO', name: 'Generative AI', hint: 'Being named and linked when people ask ChatGPT, Claude or Gemini.' },
} as const;

export interface Change {
  now: number;
  before: number;
  /** Percent change, rounded; null when there is nothing to compare with. */
  pct: number | null;
}

export function change(now: number, before: number): Change {
  return { now, before, pct: before > 0 ? Math.round(((now - before) / before) * 100) : null };
}

export interface IssueLine {
  id: string;
  label: string;
  pages: number;
}

export interface SiteVisibility {
  site: SeoSiteId;
  checkedAt: string | null;
  pages: number;
  seo: {
    score: number | null;
    clicks: Change | null;
    impressions: Change | null;
    position: number | null;
    medianSpeed: number | null;
    issues: IssueLine[];
  };
  aeo: {
    score: number | null;
    checks: SeoSiteCheck[];
    failing: number;
    issues: IssueLine[];
  };
  geo: {
    checkedAt: string | null;
    questions: number;
    named: number;
    cited: number;
    /** Answers that named or linked the site at all. */
    showedUp: number;
    trend: number[];
    missed: string[];
  };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/** Splits one site's SEO summary into the three things RAV cares about. Read-only; every number comes from the summary. */
export function siteVisibility(site: SeoSiteId, summary: SeoSummary, issueLimit = 3): SiteVisibility {
  const gsc = summary.searchConsole && !summary.searchConsole.error ? summary.searchConsole : null;
  const issues = (kind: 'seo' | 'aio') => summary.topIssues
    .filter((issue) => issue.kind === kind)
    .sort((a, b) => b.pages - a.pages)
    .slice(0, issueLimit)
    .map((issue) => ({ id: issue.id, label: issue.label, pages: issue.pages }));
  const checks = summary.latestRun?.siteChecks ?? [];
  const citations = summary.citations;
  const latest = citations.latestRun && !citations.latestRun.error ? citations.latestRun : null;
  return {
    site,
    checkedAt: summary.latestRun?.finishedAt ?? null,
    pages: summary.latestRun?.pageCount ?? 0,
    seo: {
      score: summary.latestRun?.avgSeoScore ?? null,
      clicks: gsc ? change(gsc.current.clicks, gsc.previous.clicks) : null,
      impressions: gsc ? change(gsc.current.impressions, gsc.previous.impressions) : null,
      position: gsc?.current.position ?? null,
      medianSpeed: median(summary.pageSpeed.map((row) => row.performance).filter((value): value is number => typeof value === 'number')),
      issues: issues('seo'),
    },
    aeo: {
      score: summary.latestRun?.avgAioScore ?? null,
      checks,
      failing: checks.filter((check) => !check.pass).length,
      issues: issues('aio'),
    },
    geo: {
      checkedAt: latest?.finishedAt ?? null,
      questions: latest?.questionCount ?? 0,
      named: latest?.mentionedCount ?? 0,
      cited: latest?.citedCount ?? 0,
      showedUp: latest ? citations.checks.filter((check) => !check.error && (check.mentioned || check.cited)).length : 0,
      trend: citations.history.map((point) => point.mentionedCount),
      missed: citations.checks.filter((check) => !check.error && !check.mentioned && !check.cited).map((check) => check.question),
    },
  };
}

/** One decimal, so 99.6 doesn't read as a perfect 100. */
export function formatScore(score: number | null): string {
  if (score === null) return '–';
  const rounded = Math.round(score * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function pagesLabel(count: number): string {
  return `${count.toLocaleString()} page${count === 1 ? '' : 's'}`;
}

export function formatChange(value: Change | null): string {
  if (!value || value.pct === null) return '';
  if (value.pct === 0) return 'flat';
  return `${value.pct > 0 ? '+' : ''}${value.pct}%`;
}

const SITE_CHECK_LABELS: Record<string, string> = {
  robots: 'robots.txt lets search engines in',
  'ai-crawlers': 'AI crawlers allowed',
  sitemap: 'Sitemap found',
  'llms-txt': 'llms.txt for AI tools',
  'organization-schema': 'Business details (schema)',
};

export function siteCheckLabel(check: SeoSiteCheck): string {
  return SITE_CHECK_LABELS[check.id] ?? check.label;
}
