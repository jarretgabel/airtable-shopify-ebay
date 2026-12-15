import { useState } from 'react';
import { DashboardSectionPanel } from '@/components/dashboard/dashboardPrimitives';
import type { GscRow, SeoCitationSummary, SeoPageSpeedRow, SeoSearchConsole } from '@/services/app-api/seo';

const dateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });
const tone = (score: number | null) => (score === null ? 'text-[var(--muted)]' : score >= 90 ? 'text-[var(--chip-success-ink)]' : score >= 50 ? 'text-[var(--chip-warning-ink)]' : 'text-[var(--chip-danger-ink)]');
const buttonClass = 'rounded-xl border border-[var(--line)] bg-[var(--bg)] px-4 py-2 text-sm font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] disabled:opacity-60';
const PAGE_SPEED_PAGE_SIZE = 25;

function shortUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}` || '/';
  } catch {
    return url;
  }
}

function ScoreCell({ value }: { value: number | null }) {
  return <td className={`py-1.5 pr-3 font-semibold ${tone(value)}`}>{value ?? '–'}</td>;
}

export function PageSpeedPanel({ rows }: { rows: SeoPageSpeedRow[] }) {
  const [pageType, setPageType] = useState('all');
  const [sortKey, setSortKey] = useState<'performance' | 'accessibility' | 'bestPractices' | 'seo'>('performance');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const checkedRows = rows.filter((row) => row.checkedAt !== null);
  const oldestCheckedAt = checkedRows.reduce<string | null>(
    (oldest, row) => !oldest || (row.checkedAt && row.checkedAt < oldest) ? row.checkedAt : oldest,
    null,
  );
  const pageTypes = [...new Set(rows.map((row) => row.pageType))].sort();
  const visibleRows = rows
    .filter((row) => pageType === 'all' || row.pageType === pageType)
    .sort((left, right) => {
      const leftScore = left[sortKey];
      const rightScore = right[sortKey];
      if (leftScore === null && rightScore !== null) return 1;
      if (leftScore !== null && rightScore === null) return -1;
      const scoreOrder = (leftScore ?? 0) - (rightScore ?? 0);
      return (sortDirection === 'asc' ? scoreOrder : -scoreOrder) || left.url.localeCompare(right.url);
    });
  const pageCount = Math.max(1, Math.ceil(visibleRows.length / PAGE_SPEED_PAGE_SIZE));
  const activePage = Math.min(page, pageCount);
  const pageRows = visibleRows.slice((activePage - 1) * PAGE_SPEED_PAGE_SIZE, activePage * PAGE_SPEED_PAGE_SIZE);
  return (
    <DashboardSectionPanel id="seo-pagespeed" title="Page speed (mobile)">
      <p className="m-0 text-[0.75rem] text-[var(--muted)]">
        Google PageSpeed (Lighthouse) checks the home page and a rotating oldest-first queue on every audit and nightly. Category scores are 0-100.
      </p>
      <p className="m-0 text-sm text-[var(--ink)]">
        <span className="font-semibold">{checkedRows.length} of {rows.length}</span> pages checked
        <span className="text-[var(--muted)]"> · oldest result {oldestCheckedAt ? dateTime.format(new Date(oldestCheckedAt)) : 'not available'}</span>
      </p>
      {rows.length === 0 ? (
        <p className="m-0 text-sm text-[var(--muted)]">No eligible pages have been crawled yet.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-[0.72rem] text-[var(--muted)]">
              Page type
              <select className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)]" value={pageType} onChange={(event) => { setPageType(event.target.value); setPage(1); }}>
                <option value="all">All page types</option>
                {pageTypes.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-[0.72rem] text-[var(--muted)]">
              Sort score
              <select className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)]" value={sortKey} onChange={(event) => { setSortKey(event.target.value as typeof sortKey); setPage(1); }}>
                <option value="performance">Speed</option>
                <option value="accessibility">Accessibility</option>
                <option value="bestPractices">Best practices</option>
                <option value="seo">SEO</option>
              </select>
            </label>
            <button type="button" className={buttonClass} onClick={() => { setSortDirection((current) => current === 'asc' ? 'desc' : 'asc'); setPage(1); }}>
              {sortDirection === 'asc' ? 'Low to high' : 'High to low'}
            </button>
            <span className="pb-2 text-[0.75rem] text-[var(--muted)]">{visibleRows.length} page{visibleRows.length === 1 ? '' : 's'}</span>
          </div>
          <div className="overflow-x-auto">
          <table className="w-full text-left text-[0.82rem] text-[var(--ink)]">
            <thead><tr className="text-[0.68rem] uppercase tracking-[0.08em] text-[var(--muted)]"><th className="py-1 pr-3">Page</th><th className="py-1 pr-3">Speed</th><th className="py-1 pr-3">Accessibility</th><th className="py-1 pr-3">Best practices</th><th className="py-1 pr-3">SEO</th><th className="py-1 pr-3">Checked</th></tr></thead>
            <tbody>
              {pageRows.map((row) => (
                <tr key={row.url} className="border-t border-[var(--line)]">
                  <td className="max-w-[20rem] py-1.5 pr-3" title={row.url}>
                    <a className="block truncate underline" href={row.url} target="_blank" rel="noreferrer">{shortUrl(row.url)}</a>
                    {row.error ? <span className="block text-[0.68rem] text-[var(--chip-danger-ink)]">Check failed: {row.error}</span> : null}
                  </td>
                  <ScoreCell value={row.performance} />
                  <ScoreCell value={row.accessibility} />
                  <ScoreCell value={row.bestPractices} />
                  <ScoreCell value={row.seo} />
                  <td className="min-w-[10rem] py-1.5 pr-3 text-[var(--muted)]">{row.checkedAt ? `Last checked ${dateTime.format(new Date(row.checkedAt))}` : 'Not checked yet'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--muted)]">
            <span>Page {activePage} of {pageCount}</span>
            <div className="flex gap-2">
              <button type="button" className={buttonClass} disabled={activePage === 1} onClick={() => setPage(activePage - 1)}>Previous</button>
              <button type="button" className={buttonClass} disabled={activePage === pageCount} onClick={() => setPage(activePage + 1)}>Next</button>
            </div>
          </div>
        </>
      )}
    </DashboardSectionPanel>
  );
}

export function CitationPanel({ domain, citations, busy, auditRunning = false, onRun }: { domain: string; citations: SeoCitationSummary; busy: boolean; auditRunning?: boolean; onRun: () => void }) {
  const [openQuestion, setOpenQuestion] = useState<string | null>(null);
  const run = citations.latestRun;
  const running = busy || citations.running;
  return (
    <DashboardSectionPanel id="seo-citations" title="AI answer check">
      <p className="m-0 text-[0.75rem] text-[var(--muted)]">
        Asks Claude (with web search) buyer-style questions and checks whether {domain} is named or cited in the answer. A spot check, not a ranking: answers vary run to run. Each run uses web searches, so it only runs when you ask.
      </p>
      <div className="flex flex-wrap items-center gap-3 text-[0.8rem] text-[var(--muted)]">
        <button type="button" className={buttonClass} disabled={running || auditRunning} onClick={onRun}>{running ? 'Checking…' : 'Run AI answer check'}</button>
        {auditRunning && !running ? <span>Available when the audit finishes.</span> : null}
        {run ? <span>Last check {run.finishedAt ? dateTime.format(new Date(run.finishedAt)) : ''}</span> : <span>No check has run yet.</span>}
      </div>
      {run?.status === 'failed' ? <p role="alert" className="m-0 text-sm text-[var(--chip-danger-ink)]">The last check failed: {run.error ?? citations.checks[0]?.error ?? 'unknown error'}</p> : null}
      {run && run.status === 'completed' ? (
        <>
          <p className="m-0 text-sm">
            Named in <span className="font-semibold">{run.mentionedCount}</span> of {run.questionCount} answers · cited as a source in <span className="font-semibold">{run.citedCount}</span>
            {citations.history.length > 1 ? <span className="text-[var(--muted)]"> · previous checks: {citations.history.slice(0, -1).map((point) => `${point.mentionedCount}/${point.questionCount}`).join(', ')}</span> : null}
          </p>
          <ul className="m-0 list-none space-y-2 p-0 text-[0.85rem]">
            {citations.checks.map((check) => (
              <li key={check.question} className="border-t border-[var(--line)] pt-2">
                <button type="button" className="w-full text-left" onClick={() => setOpenQuestion(openQuestion === check.question ? null : check.question)}>
                  <span className={check.error ? 'text-[var(--chip-danger-ink)]' : check.mentioned ? 'text-[var(--chip-success-ink)]' : 'text-[var(--muted)]'}>{check.error ? '!' : check.mentioned ? '✓' : '✕'}</span> {check.question}
                  {check.cited ? <span className="text-[var(--chip-success-ink)]"> · cited</span> : null}
                </button>
                {openQuestion === check.question ? (
                  <div className="mt-1 space-y-1 text-[var(--muted)]">
                    {check.error ? <p className="m-0">{check.error}</p> : <p className="m-0 whitespace-pre-wrap">{check.answer}</p>}
                    {check.sources.length > 0 ? <p className="m-0">Sources: {check.sources.join(', ')}</p> : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </DashboardSectionPanel>
  );
}

const pct = (value: number | null) => (value === null ? '–' : `${(value * 100).toFixed(1)}%`);

function Delta({ now, before, invert = false }: { now: number; before: number; invert?: boolean }) {
  if (!before) return null;
  const change = ((now - before) / before) * 100;
  const good = invert ? change < 0 : change > 0;
  return <span className={`ml-1 text-[0.72rem] ${Math.abs(change) < 0.5 ? 'text-[var(--muted)]' : good ? 'text-[var(--chip-success-ink)]' : 'text-[var(--chip-danger-ink)]'}`}>{change > 0 ? '+' : ''}{change.toFixed(0)}%</span>;
}

function GscStat({ label, value, now, before, invert }: { label: string; value: string; now: number; before: number; invert?: boolean }) {
  return (
    <div className="rounded-lg border border-[var(--line)] px-3 py-2">
      <div className="text-[0.68rem] uppercase tracking-[0.08em] text-[var(--muted)]">{label}</div>
      <div className="text-lg font-semibold text-[var(--ink)]">{value}<Delta now={now} before={before} invert={invert} /></div>
    </div>
  );
}

function GscTable({ title, rows, label }: { title: string; rows: Array<GscRow & { key: string; text: string }>; label: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[0.82rem] text-[var(--ink)]">
        <thead><tr className="text-[0.68rem] uppercase tracking-[0.08em] text-[var(--muted)]"><th className="py-1 pr-3">{title}</th><th className="py-1 pr-3">Clicks</th><th className="py-1 pr-3">Impr.</th><th className="py-1 pr-3">CTR</th><th className="py-1 pr-3">Pos.</th></tr></thead>
        <tbody>
          {rows.slice(0, 15).map((row) => (
            <tr key={row.key} className="border-t border-[var(--line)]" aria-label={label}>
              <td className="max-w-[18rem] truncate py-1.5 pr-3" title={row.text}>{row.text}</td>
              <td className="py-1.5 pr-3">{row.clicks}</td>
              <td className="py-1.5 pr-3">{row.impressions}</td>
              <td className="py-1.5 pr-3">{pct(row.ctr)}</td>
              <td className="py-1.5 pr-3">{row.position === null ? '–' : row.position.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SearchConsolePanel({ data, domain }: { data: SeoSearchConsole | null; domain: string }) {
  return (
    <DashboardSectionPanel id="seo-search-console" title="Search performance (Google Search Console)">
      {data === null ? (
        <p className="m-0 text-sm text-[var(--muted)]">Search Console is not connected for {domain} yet. Verify the site in Search Console and add the service account as a user.</p>
      ) : (
        <>
          <p className="m-0 text-[0.75rem] text-[var(--muted)]">
            Last 28 days{data.rangeEnd ? ` (to ${data.rangeEnd})` : ''} compared with the 28 days before. Synced daily{data.syncedAt ? `; last ${dateTime.format(new Date(data.syncedAt))}` : ''}.
          </p>
          {data.error ? <p className="m-0 text-sm text-[var(--chip-danger-ink)]">Last sync failed: {data.error}</p> : null}
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <GscStat label="Clicks" value={String(data.current.clicks)} now={data.current.clicks} before={data.previous.clicks} />
            <GscStat label="Impressions" value={String(data.current.impressions)} now={data.current.impressions} before={data.previous.impressions} />
            <GscStat label="CTR" value={pct(data.current.ctr)} now={data.current.ctr} before={data.previous.ctr} />
            <GscStat label="Avg position" value={data.current.position === null ? '–' : data.current.position.toFixed(1)} now={data.current.position ?? 0} before={data.previous.position ?? 0} invert />
          </div>
          <div className="grid gap-x-14 gap-y-10 lg:grid-cols-2">
            <GscTable title="Top queries" label="query" rows={data.queries.map((q) => ({ ...q, key: q.query, text: q.query }))} />
            <GscTable title="Top pages" label="page" rows={data.pages.map((p) => ({ ...p, key: p.url, text: shortUrl(p.url) }))} />
          </div>
        </>
      )}
    </DashboardSectionPanel>
  );
}
