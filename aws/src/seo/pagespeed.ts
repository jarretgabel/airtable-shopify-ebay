import type { Queryable } from '../db/sellersSummary.js';
import { logError, logInfo } from '../shared/logging.js';
import { DEFAULT_SEO_SITE, seoSiteUrl, type SeoSiteId } from './sites.js';

const ENDPOINT = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
const REQUEST_TIMEOUT_MS = 70_000;
export const PER_TYPE_SAMPLE = 2;
export const PAGE_SPEED_BATCH_SIZE = 200;
const DEFAULT_CONCURRENCY = 3;
const MAX_CONCURRENCY = 4;
const DEFAULT_BACKOFF_MS = 15_000;

export interface PageSpeedResult {
  performance: number | null;
  accessibility: number | null;
  bestPractices: number | null;
  seo: number | null;
  lcpMs: number | null;
  fcpMs: number | null;
  tbtMs: number | null;
  cls: number | null;
}

export type JsonFetcher = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

interface PageSpeedCandidate {
  url: string;
  pageType: string;
  checkedAt: string | null;
}

interface LighthouseResponse {
  lighthouseResult?: {
    categories?: Record<string, { score?: number | null }>;
    audits?: Record<string, { numericValue?: number }>;
  };
}

const percent = (score: number | null | undefined) => (typeof score === 'number' ? Math.round(score * 100) : null);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class PageSpeedRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export function parsePageSpeed(body: LighthouseResponse): PageSpeedResult | null {
  const result = body.lighthouseResult;
  if (!result?.categories) return null;
  const audit = (id: string) => {
    const value = result.audits?.[id]?.numericValue;
    return typeof value === 'number' ? value : null;
  };
  const round = (value: number | null) => (value === null ? null : Math.round(value));
  return {
    performance: percent(result.categories.performance?.score),
    accessibility: percent(result.categories.accessibility?.score),
    bestPractices: percent(result.categories['best-practices']?.score),
    seo: percent(result.categories.seo?.score),
    lcpMs: round(audit('largest-contentful-paint')),
    fcpMs: round(audit('first-contentful-paint')),
    tbtMs: round(audit('total-blocking-time')),
    cls: audit('cumulative-layout-shift'),
  };
}

export function buildPageSpeedUrl(pageUrl: string, apiKey?: string | null): string {
  const params = new URLSearchParams({ url: pageUrl, strategy: 'mobile' });
  for (const category of ['performance', 'accessibility', 'best-practices', 'seo']) params.append('category', category);
  if (apiKey) params.set('key', apiKey);
  return `${ENDPOINT}?${params.toString()}`;
}

async function fetchPageSpeed(fetcher: JsonFetcher, pageUrl: string, apiKey?: string | null): Promise<PageSpeedResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetcher(buildPageSpeedUrl(pageUrl, apiKey), { signal: controller.signal });
    if (!response.ok) {
      throw new PageSpeedRequestError(
        response.status === 429 ? 'PageSpeed quota reached (add a PAGESPEED_API_KEY for a higher limit)' : `PageSpeed returned HTTP ${response.status}`,
        response.status,
      );
    }
    const parsed = parsePageSpeed(await response.json() as LighthouseResponse);
    if (!parsed) throw new Error('PageSpeed returned no scores');
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

const oldestFirst = (left: PageSpeedCandidate, right: PageSpeedCandidate) => {
  if (left.checkedAt === null && right.checkedAt !== null) return -1;
  if (left.checkedAt !== null && right.checkedAt === null) return 1;
  const dateOrder = (left.checkedAt ?? '').localeCompare(right.checkedAt ?? '');
  return dateOrder || left.url.localeCompare(right.url);
};

function orderPageSpeedCandidates(candidates: PageSpeedCandidate[], siteUrl: string, batchSize: number): string[] {
  const home = new URL('/', siteUrl).toString();
  const homeCandidate = candidates.find((candidate) => candidate.pageType === 'home')
    ?? candidates.find((candidate) => candidate.url === home)
    ?? { url: home, pageType: 'home', checkedAt: null };
  const byType = new Map<string, PageSpeedCandidate[]>();
  for (const candidate of candidates) {
    if (candidate.url === homeCandidate.url || candidate.pageType === 'home') continue;
    const group = byType.get(candidate.pageType) ?? [];
    group.push(candidate);
    byType.set(candidate.pageType, group);
  }

  const representative = [...byType.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .flatMap(([, group]) => group.sort(oldestFirst).slice(0, PER_TYPE_SAMPLE));
  const selectedUrls = new Set([homeCandidate.url, ...representative.map((candidate) => candidate.url)]);
  const remaining = candidates.filter((candidate) => !selectedUrls.has(candidate.url)).sort(oldestFirst);
  return [homeCandidate, ...representative, ...remaining]
    .slice(0, Math.max(batchSize, selectedUrls.size))
    .map((candidate) => candidate.url);
}

/** Home, two oldest pages per type, then the globally oldest checks up to the batch size. */
export async function pickSamplePages(
  db: Queryable,
  siteUrl: string,
  site: SeoSiteId = DEFAULT_SEO_SITE,
  batchSize = PAGE_SPEED_BATCH_SIZE,
): Promise<string[]> {
  const { rows } = await db.query(
    `SELECT p.url, p.page_type, ps.checked_at
     FROM seo_pages p
     LEFT JOIN seo_pagespeed ps ON ps.url = p.url AND ps.strategy = 'mobile'
     WHERE p.site = $1 AND p.status_code = 200`,
    [site],
  );
  return orderPageSpeedCandidates(rows.map((row) => ({
    url: String(row.url),
    pageType: String(row.page_type),
    checkedAt: row.checked_at ? new Date(row.checked_at as string).toISOString() : null,
  })), siteUrl, batchSize);
}

async function savePageSpeed(db: Queryable, url: string, result: PageSpeedResult | null, error: string | null): Promise<void> {
  if (!result) {
    // Keep the last good scores and only note the failure.
    await db.query(
      `INSERT INTO seo_pagespeed (url, strategy, error, checked_at) VALUES ($1, 'mobile', $2, now())
       ON CONFLICT (url, strategy) DO UPDATE SET error = EXCLUDED.error, checked_at = now()`,
      [url, error],
    );
    return;
  }
  await db.query(
    `INSERT INTO seo_pagespeed (url, strategy, performance, accessibility, best_practices, seo, lcp_ms, fcp_ms, tbt_ms, cls, error, checked_at)
     VALUES ($1, 'mobile', $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
     ON CONFLICT (url, strategy) DO UPDATE SET performance = EXCLUDED.performance, accessibility = EXCLUDED.accessibility,
       best_practices = EXCLUDED.best_practices, seo = EXCLUDED.seo, lcp_ms = EXCLUDED.lcp_ms, fcp_ms = EXCLUDED.fcp_ms,
       tbt_ms = EXCLUDED.tbt_ms, cls = EXCLUDED.cls, error = EXCLUDED.error, checked_at = now()`,
    [url, result.performance, result.accessibility, result.bestPractices, result.seo, result.lcpMs, result.fcpMs, result.tbtMs, result.cls, error],
  );
}

export interface PageSpeedOptions {
  siteUrl?: string;
  site?: SeoSiteId;
  urls?: string[];
  fetcher?: JsonFetcher;
  apiKey?: string | null;
  /** Epoch ms after which no new page is started. */
  deadline?: number;
  delayMs?: number;
  concurrency?: number;
  backoffMs?: number;
}

/** Runs a bounded worker pool and never starts a request that could exceed the deadline. */
export async function runPageSpeedSample(db: Queryable, options: PageSpeedOptions = {}): Promise<{ checked: number; failed: number }> {
  const site = options.site ?? DEFAULT_SEO_SITE;
  const siteUrl = options.siteUrl ?? seoSiteUrl(site);
  const fetcher = options.fetcher ?? ((url, init) => fetch(url, init));
  const deadline = options.deadline ?? Date.now() + 8 * 60_000;
  const delayMs = options.delayMs ?? 500;
  const configuredConcurrency = options.concurrency ?? Number(process.env.PAGESPEED_CONCURRENCY || DEFAULT_CONCURRENCY);
  const concurrency = Math.max(1, Math.min(MAX_CONCURRENCY, Number.isFinite(configuredConcurrency) ? Math.floor(configuredConcurrency) : DEFAULT_CONCURRENCY));
  const backoffMs = options.backoffMs ?? DEFAULT_BACKOFF_MS;
  let checked = 0;
  let failed = 0;
  let nextIndex = 0;
  let quotaFailures = 0;
  let backoffUntil = 0;
  try {
    const pages = options.urls ?? await pickSamplePages(db, siteUrl, site);
    const worker = async () => {
      while (nextIndex < pages.length) {
        const waitMs = Math.max(0, backoffUntil - Date.now());
        if (waitMs > 0) await sleep(waitMs);
        if (Date.now() + REQUEST_TIMEOUT_MS > deadline) return;
        const url = pages[nextIndex];
        nextIndex += 1;
        try {
          await savePageSpeed(db, url, await fetchPageSpeed(fetcher, url, options.apiKey), null);
          checked += 1;
          quotaFailures = 0;
        } catch (error) {
          failed += 1;
          await savePageSpeed(db, url, null, error instanceof Error ? error.message : 'PageSpeed check failed');
          if (error instanceof PageSpeedRequestError && error.status === 429 && backoffMs > 0) {
            quotaFailures += 1;
            backoffUntil = Math.max(backoffUntil, Date.now() + Math.min(60_000, backoffMs * 2 ** (quotaFailures - 1)));
          }
        }
        if (delayMs > 0) await sleep(delayMs);
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, pages.length) }, () => worker()));
    logInfo('PageSpeed sample finished', { site, checked, failed, concurrency });
  } catch (error) {
    logError('PageSpeed sample failed', error, { site });
  }
  return { checked, failed };
}
