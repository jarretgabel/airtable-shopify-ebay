import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { CrmDrawer } from '@/components/crm/CrmDrawer';
import { DetailList, FilterChips, NotReadyNote, PanelHeading, PanelMessage, SearchBox, Toolbar } from '@/components/crm/pageParts';
import { seoAppApi } from '@/services/app-api';
import type { SeoCitationCheck, SeoSiteId } from '@/services/app-api/seo';
import { ContentFormDrawer } from './ContentForm';
import { articlesByQuestion, MARKETING_CONTENT_PATH } from './contentPlan';
import { emptyContent } from './drafts';
import {
  countStatuses, filterTopics, QUESTION_GROUP_LABELS, QUESTIONS, SITE_LABELS, STATUS_LABELS, topicRows,
  type QuestionStatus, type TopicFilter, type TopicRow,
} from './questionBank';
import { useMarketingContent } from './useMarketingContent';
import { SITE_DOMAINS } from './visibility';

const STATUS_TONE: Record<QuestionStatus, string> = {
  cited: 'border-[var(--chip-success-border)] bg-[var(--chip-success-bg)] text-[var(--chip-success-ink)]',
  named: 'border-[var(--chip-success-border)] text-[var(--chip-success-ink)]',
  missed: 'border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] text-[var(--chip-warning-ink)]',
  unchecked: 'border-[var(--line)] text-[var(--muted)]',
};

const SITES: SeoSiteId[] = ['resolutionav', 'stereobuyers'];
const OWN_DOMAINS = new Set(Object.values(SITE_DOMAINS));

type Drawer = { mode: 'view'; row: TopicRow } | { mode: 'plan'; row: TopicRow } | null;

/** LLM article topics: the questions people ask AI assistants, whether each site shows up, and the article that answers it. */
export function TopicsPage() {
  const navigate = useNavigate();
  const content = useMarketingContent();
  const [checks, setChecks] = useState<Partial<Record<SeoSiteId, SeoCitationCheck[]>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<TopicFilter>({ site: 'all', status: 'all', search: '' });
  const [drawer, setDrawer] = useState<Drawer>(null);

  useEffect(() => {
    let cancelled = false;
    setChecks(null);
    setError(null);
    // One site at a time: two summaries at once can use up the database connections.
    void (async () => {
      const result: Partial<Record<SeoSiteId, SeoCitationCheck[]>> = {};
      try {
        for (const site of SITES) {
          if (cancelled) return;
          result[site] = (await seoAppApi.getSeoSummary(site)).citations.checks;
        }
        if (!cancelled) setChecks(result);
      } catch {
        // Still show the questions; they read as "Not checked" until the results load.
        if (!cancelled) { setChecks({}); setError('The nightly AI check results could not load (the database may be busy), so every question shows as not checked.'); }
      }
    })();
    return () => { cancelled = true; };
  }, [attempt]);

  const rows = useMemo(() => topicRows(QUESTIONS, checks ?? {}, articlesByQuestion(content.items)), [checks, content.items]);
  const counts = useMemo(() => countStatuses(rows), [rows]);
  const shown = useMemo(() => filterTopics(rows, filter), [rows, filter]);
  const titleFor = useMemo(() => new Map(content.items.map((item) => [item.id, item.title])), [content.items]);
  const close = useCallback(() => setDrawer(null), []);

  return (
    <AppPageLayout>
      <WorkflowPageHeader eyebrow="Marketing" title="Article topics" detail={checks ? `${counts.gaps} questions with no article yet` : undefined} />

      <p className="m-0 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-sm text-[var(--muted)]">
        What people ask ChatGPT, Claude and Gemini when they want to buy, sell or hear hi-fi. A question the site misses is an article to write. S and R come from the nightly AI check; G are the extra questions from the GMG plan, not checked yet.
      </p>

      <Toolbar>
        <FilterChips
          label="Site"
          value={filter.site}
          onChange={(site) => setFilter((current) => ({ ...current, site }))}
          options={[{ value: 'all', label: 'Both sites' }, { value: 'resolutionav', label: SITE_LABELS.resolutionav }, { value: 'stereobuyers', label: SITE_LABELS.stereobuyers }]}
        />
        <FilterChips
          label="Result"
          value={filter.status}
          onChange={(status) => setFilter((current) => ({ ...current, status }))}
          options={[
            { value: 'all', label: 'All', count: rows.length },
            { value: 'gaps', label: 'No article yet', count: counts.gaps },
            { value: 'missed', label: 'Missed', count: counts.missed },
            { value: 'named', label: 'Named', count: counts.named },
            { value: 'cited', label: 'Cited', count: counts.cited },
            { value: 'unchecked', label: 'Not checked', count: counts.unchecked },
          ]}
        />
        <SearchBox label="Search questions" value={filter.search} onChange={(search) => setFilter((current) => ({ ...current, search }))} placeholder="Search questions" />
      </Toolbar>

      {error ? (
        <NotReadyNote>
          {error}{' '}
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="font-semibold underline">Try again</button>
        </NotReadyNote>
      ) : null}

      {checks === null ? (
        <PanelMessage>Loading the AI check results…</PanelMessage>
      ) : shown.length === 0 ? (
        <PanelMessage>No questions match.</PanelMessage>
      ) : (
        <ul className="m-0 list-none divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-0">
          {shown.map((row) => (
            <li key={row.id}>
              <button type="button" onClick={() => setDrawer({ mode: 'view', row })} className="flex w-full flex-col gap-1.5 px-4 py-3 text-left hover:bg-[var(--accent-soft-bg)] sm:flex-row sm:items-center sm:gap-4">
                <span className="w-9 shrink-0 text-xs font-semibold text-[var(--muted)]">{row.id}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-[var(--ink)]">{row.text}</span>
                  <span className="block truncate text-xs text-[var(--muted)]">
                    {SITE_LABELS[row.site]} · {QUESTION_GROUP_LABELS[row.group]}
                    {row.articleIds.length ? ` · Article: ${row.articleIds.map((id) => titleFor.get(id) ?? id).join('; ')}` : ''}
                  </span>
                </span>
                <span className={`shrink-0 self-start rounded-full border px-2.5 py-0.5 text-xs font-semibold sm:self-center ${STATUS_TONE[row.status]}`}>{STATUS_LABELS[row.status]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="m-0 text-xs text-[var(--muted)]">Cited: the answer linked the site. Named: it said the name without a link. Adding the G questions to the nightly check is a small change for Jarret.</p>

      {drawer?.mode === 'view' ? (
        <QuestionPanel row={drawer.row} titleFor={titleFor} onClose={close} onPlan={() => setDrawer({ mode: 'plan', row: drawer.row })} onOpenBoard={() => navigate(MARKETING_CONTENT_PATH)} />
      ) : null}
      {drawer?.mode === 'plan' ? (
        <ContentFormDrawer title="New article" subtitle={`Answers ${drawer.row.id}`} initial={emptyContent([drawer.row.id], drawer.row.text, drawer.row.site)} facts={content.facts} off={content.off} onSave={async (input) => { await content.saveItem(input); close(); }} onClose={close} />
      ) : null}
    </AppPageLayout>
  );
}

function QuestionPanel({ row, titleFor, onClose, onPlan, onOpenBoard }: { row: TopicRow; titleFor: Map<string, string>; onClose: () => void; onPlan: () => void; onOpenBoard: () => void }) {
  // The nightly check stores bare domains (e.g. tmraudio.com); shown as text, not links.
  const domains = [...new Set(row.sources.map((source) => source.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]).filter(Boolean))];
  return (
    <CrmDrawer title={row.text} subtitle={`${row.id} · ${SITE_LABELS[row.site]}`} onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 sm:px-6">
        <DetailList rows={[
          ['Last check', STATUS_LABELS[row.status]],
          ['Topic', QUESTION_GROUP_LABELS[row.group]],
          ['Article', row.articleIds.length ? row.articleIds.map((id) => titleFor.get(id) ?? id).join('; ') : 'None planned yet'],
        ]} />
        {row.status !== 'unchecked' ? (
          <section>
            <PanelHeading>Sources the AI used</PanelHeading>
            {domains.length === 0 ? <p className="m-0 text-sm text-[var(--muted)]">No sources listed.</p> : (
              <ul className="m-0 flex flex-wrap list-none gap-1.5 p-0 text-xs">
                {domains.slice(0, 10).map((domain) => {
                  const ours = OWN_DOMAINS.has(domain);
                  return <li key={domain} className={`rounded-full border px-2.5 py-0.5 ${ours ? 'border-[var(--chip-success-border)] text-[var(--chip-success-ink)]' : 'border-[var(--line)] text-[var(--ink)]'}`}>{domain}</li>;
                })}
              </ul>
            )}
            <p className="m-0 mt-2 text-xs text-[var(--muted)]">The sites the AI leaned on for this answer: the competition to beat. Ours are in green.</p>
          </section>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-[var(--line)] px-5 py-4 sm:px-6">
        <button type="button" onClick={onPlan} className="inline-flex items-center justify-center rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] hover:brightness-110">Plan an article</button>
        <button type="button" onClick={onOpenBoard} className="inline-flex items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Content board</button>
      </div>
    </CrmDrawer>
  );
}
