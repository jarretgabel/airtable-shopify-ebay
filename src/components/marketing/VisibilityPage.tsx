import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { seoAppApi } from '@/services/app-api';
import type { SeoSiteId, SeoSummary } from '@/services/app-api/seo';
import { formatDay } from '@/components/crm/contactDirectory';
import { SITE_LABELS } from './questionBank';
import { MARKETING_TOPICS_PATH } from './visibility';
import {
  formatChange, formatScore, pagesLabel, PILLARS, SITE_DOMAINS, SITE_SEO_PATHS, siteCheckLabel, siteVisibility, type IssueLine, type SiteVisibility,
} from './visibility';

const SITES: SeoSiteId[] = ['resolutionav', 'stereobuyers'];

type Loaded = { summary: SeoSummary } | { error: string };

/** Marketing overview: SEO, AEO and GEO side by side for each site, from the nightly SEO and AI checks. Read-only. */
export function VisibilityPage() {
  const [loaded, setLoaded] = useState<Partial<Record<SeoSiteId, Loaded>>>({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoaded({});
    // One site at a time: each summary runs many queries, and two at once can use up the database connections.
    void (async () => {
      for (const site of SITES) {
        if (cancelled) return;
        try {
          const summary = await seoAppApi.getSeoSummary(site);
          if (!cancelled) setLoaded((current) => ({ ...current, [site]: { summary } }));
        } catch {
          if (!cancelled) setLoaded((current) => ({ ...current, [site]: { error: 'Could not load. The database may be busy; try again in a moment.' } }));
        }
      }
    })();
    return () => { cancelled = true; };
  }, [attempt]);

  const views = useMemo(() => SITES.map((site) => {
    const entry = loaded[site];
    return { site, entry, view: entry && 'summary' in entry ? siteVisibility(site, entry.summary) : null };
  }), [loaded]);

  return (
    <AppPageLayout>
      <WorkflowPageHeader eyebrow="Marketing" title="Overview" detail="Search, answers and AI, for both sites" />

      <dl className="m-0 grid gap-2 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 text-sm sm:grid-cols-3">
        {Object.values(PILLARS).map((pillar) => (
          <div key={pillar.label}>
            <dt className="font-semibold text-[var(--ink)]">{pillar.label} <span className="font-normal text-[var(--muted)]">· {pillar.name}</span></dt>
            <dd className="m-0 mt-0.5 text-[var(--muted)]">{pillar.hint}</dd>
          </div>
        ))}
      </dl>

      {views.map(({ site, entry, view }) => (
        <section key={site} aria-label={SITE_LABELS[site]} className="flex flex-col gap-3">
          <SiteHeader site={site} view={view} />
          {!entry ? (
            <p className="m-0 rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-8 text-center text-sm text-[var(--muted)]">Loading {SITE_LABELS[site]}…</p>
          ) : 'error' in entry ? (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-8 text-center text-sm text-[var(--muted)]">
              <p className="m-0">{entry.error}</p>
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-4 rounded-lg border border-[var(--line)] px-4 py-2 font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Try again</button>
            </div>
          ) : view ? (
            <div className="grid gap-3 lg:grid-cols-3">
              <SeoCard view={view} />
              <AeoCard view={view} />
              <GeoCard view={view} />
            </div>
          ) : null}
        </section>
      ))}

      <p className="m-0 text-xs text-[var(--muted)]">Scores come from the app's nightly page check (out of 100). Clicks are Google Search Console, last 28 days against the 28 before. The AI check asks Claude (with web search) the questions listed under Article topics each night. The 23 questions from the GMG plan were added at the end of December 2026, so totals before and after that don't compare directly.</p>
    </AppPageLayout>
  );
}

function SiteHeader({ site, view }: { site: SeoSiteId; view: SiteVisibility | null }) {
  const navigate = useNavigate();
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h3 data-own-color className="font-display m-0 text-[1.35rem] font-normal text-[var(--heading-ink)]">{SITE_LABELS[site]}</h3>
        <p className="m-0 text-xs text-[var(--muted)]">{SITE_DOMAINS[site]}{view ? ` · ${pagesLabel(view.pages)} checked${view.checkedAt ? ` ${formatDay(view.checkedAt)}` : ''}` : ''}</p>
      </div>
      <button type="button" onClick={() => navigate(SITE_SEO_PATHS[site])} className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Full report →</button>
    </div>
  );
}

function Card({ pillar, score, scoreLabel, children }: { pillar: keyof typeof PILLARS; score: string; scoreLabel: string; children: ReactNode }) {
  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
      <header className="flex items-baseline justify-between gap-2">
        <h4 data-own-color className="m-0 text-[0.72rem] font-bold uppercase tracking-[0.14em] text-[var(--heading-ink)]">{PILLARS[pillar].label} <span className="font-normal normal-case tracking-normal text-[var(--muted)]">· {PILLARS[pillar].name}</span></h4>
      </header>
      <p className="m-0 flex items-baseline gap-2">
        <span className="font-display text-[2.2rem] leading-none text-[var(--ink)]">{score}</span>
        <span className="text-xs text-[var(--muted)]">{scoreLabel}</span>
      </p>
      {children}
    </article>
  );
}

function Stat({ label, value, note, good }: { label: string; value: string; note?: string; good?: boolean | null }) {
  const tone = good === true ? 'text-[var(--chip-success-ink)]' : good === false ? 'text-[var(--chip-warning-ink)]' : 'text-[var(--muted)]';
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="text-[var(--muted)]">{label}</span>
      <span className="text-right text-[var(--ink)]">{value}{note ? <span className={`ml-1.5 text-xs ${tone}`}>{note}</span> : null}</span>
    </div>
  );
}

function Issues({ title, issues }: { title: string; issues: IssueLine[] }) {
  if (issues.length === 0) return <p className="m-0 border-t border-[var(--line)] pt-2.5 text-xs text-[var(--muted)]">No common fixes left on the last check.</p>;
  return (
    <div className="border-t border-[var(--line)] pt-2.5">
      <p className="m-0 mb-1.5 text-xs font-semibold text-[var(--muted)]">{title}</p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-xs">
        {issues.map((issue) => (
          <li key={issue.id} className="flex justify-between gap-3"><span className="text-[var(--ink)]">{issue.label}</span><span className="shrink-0 text-[var(--muted)]">{pagesLabel(issue.pages)}</span></li>
        ))}
      </ul>
    </div>
  );
}

function SeoCard({ view }: { view: SiteVisibility }) {
  const { seo } = view;
  return (
    <Card pillar="seo" score={formatScore(seo.score)} scoreLabel="page score">
      <div className="flex flex-col gap-1.5">
        <Stat label="Google clicks" value={seo.clicks ? seo.clicks.now.toLocaleString() : 'Not synced'} note={formatChange(seo.clicks)} good={seo.clicks?.pct == null ? null : seo.clicks.pct >= 0} />
        <Stat label="Seen in Google" value={seo.impressions ? seo.impressions.now.toLocaleString() : '–'} note={formatChange(seo.impressions)} good={seo.impressions?.pct == null ? null : seo.impressions.pct >= 0} />
        <Stat label="Average position" value={seo.position === null ? '–' : seo.position.toFixed(1)} />
        <Stat label="Page speed (median)" value={seo.medianSpeed === null ? '–' : String(seo.medianSpeed)} />
      </div>
      <Issues title="Most common fixes" issues={seo.issues} />
    </Card>
  );
}

function AeoCard({ view }: { view: SiteVisibility }) {
  const { aeo } = view;
  return (
    <Card pillar="aeo" score={formatScore(aeo.score)} scoreLabel="answer-ready score">
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
        {aeo.checks.map((check) => (
          <li key={check.id} className="flex items-center gap-2">
            <span aria-hidden="true" className={check.pass ? 'text-[var(--chip-success-ink)]' : 'text-[var(--chip-warning-ink)]'}>{check.pass ? '✓' : '!'}</span>
            <span className="text-[var(--ink)]">{siteCheckLabel(check)}</span>
            <span className="sr-only">{check.pass ? 'passes' : 'needs a fix'}</span>
          </li>
        ))}
        {aeo.checks.length === 0 ? <li className="text-[var(--muted)]">No site checks yet.</li> : null}
      </ul>
      <Issues title="Most common fixes" issues={aeo.issues} />
    </Card>
  );
}

function GeoCard({ view }: { view: SiteVisibility }) {
  const navigate = useNavigate();
  const { geo } = view;
  const checked = geo.questions > 0;
  return (
    <Card pillar="geo" score={checked ? `${geo.showedUp}/${geo.questions}` : '–'} scoreLabel={checked ? 'AI answers that include the site' : 'not checked yet'}>
      <div className="flex flex-col gap-1.5">
        <Stat label="Named in the answer" value={checked ? `${geo.named} of ${geo.questions}` : '–'} />
        <Stat label="Linked as a source" value={checked ? `${geo.cited} of ${geo.questions}` : '–'} />
        <Stat label="Last check" value={geo.checkedAt ? formatDay(geo.checkedAt) : '–'} />
        {geo.trend.length > 1 ? <Stat label="Named, recent checks" value={geo.trend.slice(-6).join(' → ')} /> : null}
      </div>
      <div className="border-t border-[var(--line)] pt-2.5">
        <p className="m-0 mb-1.5 text-xs font-semibold text-[var(--muted)]">{geo.missed.length ? `Missed on ${geo.missed.length}` : 'Missed on none'}</p>
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-xs text-[var(--ink)]">
          {geo.missed.slice(0, 3).map((question) => <li key={question}>{question}</li>)}
        </ul>
        <button type="button" onClick={() => navigate(MARKETING_TOPICS_PATH)} className="mt-2 text-xs font-semibold text-[var(--accent)] hover:underline">See all questions and article ideas →</button>
      </div>
    </Card>
  );
}
