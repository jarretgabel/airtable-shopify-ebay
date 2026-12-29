import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { CrmDrawer } from '@/components/crm/CrmDrawer';
import { formatDay } from '@/components/crm/contactDirectory';
import { DetailList, FilterChips, LoadError, NotReadyNote, PanelHeading, PanelMessage, PrimaryButton, SearchBox, Toolbar } from '@/components/crm/pageParts';
import type { ContentInput, ContentItem, MarketingFact } from '@/services/app-api/marketing';
import { ContentFormDrawer } from './ContentForm';
import { CONTENT_STAGE_HINTS, CONTENT_STAGE_LABELS, groupContent, MARKETING_FACTS_PATH, readiness } from './contentPlan';
import { draftFromContent, factsWarning } from './drafts';
import { QUESTIONS, SITE_LABELS } from './questionBank';
import { useMarketingContent } from './useMarketingContent';

type Drawer = { mode: 'view'; item: ContentItem } | { mode: 'edit'; item: ContentItem } | { mode: 'new' } | null;

/** Content production: every article from idea to published, with the facts each one waits on. */
export function ContentPage() {
  const navigate = useNavigate();
  const { ready, items, facts, error, loading, retry, off, saveItem } = useMarketingContent();
  const [site, setSite] = useState<'all' | ContentItem['site']>('all');
  const [search, setSearch] = useState('');
  const [drawer, setDrawer] = useState<Drawer>(null);
  const columns = useMemo(() => groupContent(items, site, search), [items, site, search]);
  const close = useCallback(() => setDrawer(null), []);
  const save = (before?: ContentItem) => async (input: ContentInput) => {
    const item = await saveItem(input, before);
    setDrawer({ mode: 'view', item });
  };
  const waiting = items.filter((item) => item.stage === 'facts').length;

  return (
    <AppPageLayout>
      <WorkflowPageHeader
        eyebrow="Marketing"
        title="Content"
        detail={loading ? undefined : `${items.length} articles · ${waiting} waiting on facts`}
        actions={<PrimaryButton onClick={() => setDrawer({ mode: 'new' })}>+ New article</PrimaryButton>}
      />

      {!loading && !ready && !error ? (
        <NotReadyNote>
          Starter plan: the first 10 articles from the GMG plan (Dec 14), not saved anywhere yet. Moving cards and saving need a content table in the database (Jarret). Every article waits on facts only Adam can give; see the facts library.
        </NotReadyNote>
      ) : null}

      <Toolbar>
        <FilterChips
          label="Site"
          value={site}
          onChange={setSite}
          options={[{ value: 'all', label: 'Both sites' }, { value: 'resolutionav', label: SITE_LABELS.resolutionav }, { value: 'stereobuyers', label: SITE_LABELS.stereobuyers }]}
        />
        <SearchBox label="Search articles" value={search} onChange={setSearch} placeholder="Search titles, questions or writers" />
      </Toolbar>

      {/* Phones: stacked, empty stages hidden. Wider screens: the full board, scrolling sideways. */}
      {error ? <LoadError message={error} onRetry={retry} /> : loading ? <PanelMessage>Loading content…</PanelMessage> : (
        <div className="-mx-1 pb-2 md:overflow-x-auto" aria-label="Content board">
          <ol className="m-0 flex list-none flex-col gap-3 px-1 py-0 md:min-w-max md:flex-row">
            {columns.map((column) => (
              <li key={column.stage} className={`${column.items.length === 0 ? 'hidden md:flex' : 'flex'} w-full shrink-0 flex-col rounded-2xl border border-[var(--line)] bg-[var(--panel)] md:w-[17rem]`}>
                <div className="border-b border-[var(--line)] px-3.5 py-2.5">
                  <h3 data-own-color className="m-0 flex items-center gap-2 text-[0.72rem] font-bold uppercase tracking-[0.14em] text-[var(--heading-ink)]">
                    <span className={`inline-block h-2 w-2 rounded-full ${column.stage === 'published' ? 'bg-[var(--chip-success-ink)]' : column.stage === 'facts' ? 'bg-[var(--chip-warning-ink)]' : 'bg-[var(--accent)]'}`} aria-hidden="true" />
                    {CONTENT_STAGE_LABELS[column.stage]}
                    <span className="font-normal tracking-normal text-[var(--muted)]">{column.items.length}</span>
                  </h3>
                  <p className="m-0 mt-1 text-[0.72rem] leading-snug text-[var(--muted)]">{CONTENT_STAGE_HINTS[column.stage]}</p>
                </div>
                {column.items.length === 0 ? <p className="m-0 px-3.5 py-6 text-center text-xs text-[var(--muted)]">Nothing here yet.</p> : (
                  <ul className="m-0 flex list-none flex-col gap-2 p-2.5">
                    {column.items.map((item) => <ContentCard key={item.id} item={item} facts={facts} onOpen={() => setDrawer({ mode: 'view', item })} />)}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}

      {drawer?.mode === 'view' ? (
        <ContentPanel item={drawer.item} facts={facts} onClose={close} onEdit={() => setDrawer({ mode: 'edit', item: drawer.item })} onFacts={() => navigate(MARKETING_FACTS_PATH)} />
      ) : null}
      {drawer?.mode === 'edit' ? <ContentFormDrawer title={drawer.item.title} subtitle="Editing article" initial={draftFromContent(drawer.item)} facts={facts} off={off} onSave={save(drawer.item)} onClose={close} /> : null}
      {drawer?.mode === 'new' ? <ContentFormDrawer title="New article" subtitle="Start from a question people ask." facts={facts} off={off} onSave={save()} onClose={close} /> : null}
    </AppPageLayout>
  );
}

function factsLabel(left: number, needed: number): string {
  if (needed === 0) return 'No facts needed';
  if (left === 0) return 'Facts confirmed';
  if (left === needed) return `${needed} fact${needed === 1 ? '' : 's'} to confirm`;
  return `${left} of ${needed} facts left`;
}

function ContentCard({ item, facts, onOpen }: { item: ContentItem; facts: MarketingFact[]; onOpen: () => void }) {
  const ready = readiness(item, facts);
  const factsLeft = ready.needed - ready.confirmed;
  return (
    <li>
      <button type="button" onClick={onOpen} aria-label={`Open ${item.title}`} className="block w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-left transition hover:border-[var(--accent)]">
        <span className="block text-sm font-semibold leading-snug text-[var(--ink)] [overflow-wrap:anywhere]">{item.title}</span>
        <span className="mt-1 block truncate text-xs text-[var(--muted)]">{SITE_LABELS[item.site]} · {item.questionIds.join(', ') || 'No question linked'}</span>
        <span className="mt-2 flex items-center justify-between gap-2 text-xs">
          <span className={factsLeft > 0 ? 'font-semibold text-[var(--chip-warning-ink)]' : 'text-[var(--chip-success-ink)]'}>
            {factsLabel(factsLeft, ready.needed)}
          </span>
          <span className="text-[var(--muted)]">{item.owner ?? ''}</span>
        </span>
      </button>
    </li>
  );
}

function PageLink({ url }: { url: string | null }) {
  return url?.startsWith('https://') ? <a href={url} target="_blank" rel="noreferrer noopener" className="text-[var(--accent)] hover:underline">Open</a> : <>—</>;
}

function ContentPanel({ item, facts, onClose, onEdit, onFacts }: { item: ContentItem; facts: MarketingFact[]; onClose: () => void; onEdit: () => void; onFacts: () => void }) {
  const ready = readiness(item, facts);
  const warning = factsWarning(item, facts);
  const questions = QUESTIONS.filter((question) => item.questionIds.includes(question.id));
  return (
    <CrmDrawer title={item.title} subtitle={`${SITE_LABELS[item.site]} · ${CONTENT_STAGE_LABELS[item.stage]}`} onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 sm:px-6">
        <DetailList rows={[
          ['Stage', CONTENT_STAGE_LABELS[item.stage]],
          ['Writer', item.owner ?? '—'],
          ['Due', item.dueOn ? formatDay(item.dueOn) : '—'],
          ['Draft', <PageLink key="draft" url={item.draftUrl} />],
          ['Live page', <PageLink key="live" url={item.publishedUrl} />],
        ]} />
        {warning ? <NotReadyNote>{warning}</NotReadyNote> : null}
        <section>
          <PanelHeading>Answers</PanelHeading>
          {questions.length === 0 ? <p className="m-0 text-sm text-[var(--muted)]">No question linked.</p> : (
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm text-[var(--ink)]">
              {questions.map((question) => <li key={question.id}><span className="mr-2 text-xs font-semibold text-[var(--muted)]">{question.id}</span>{question.text}</li>)}
            </ul>
          )}
        </section>
        <section>
          <PanelHeading>Facts from Adam {ready.needed ? `(${ready.confirmed} of ${ready.needed})` : ''}</PanelHeading>
          {ready.needed === 0 ? <p className="m-0 text-sm text-[var(--muted)]">None needed.</p> : (
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
              {item.factIds.map((id) => {
                const fact = facts.find((row) => row.id === id);
                const done = fact?.status === 'confirmed';
                return (
                  <li key={id} className="flex gap-2">
                    <span aria-hidden="true" className={done ? 'text-[var(--chip-success-ink)]' : 'text-[var(--chip-warning-ink)]'}>{done ? '✓' : '○'}</span>
                    <span className="text-[var(--ink)]">{fact?.question ?? id}{done && fact?.answer ? <span className="block text-xs text-[var(--muted)]">{fact.answer}</span> : null}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        {item.notes ? (
          <section>
            <PanelHeading>Notes</PanelHeading>
            <p className="m-0 whitespace-pre-wrap text-sm text-[var(--ink)]">{item.notes}</p>
          </section>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-[var(--line)] px-5 py-4 sm:px-6">
        <button type="button" onClick={onFacts} className="inline-flex items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Facts library</button>
        <button type="button" onClick={onEdit} className="inline-flex items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Edit article</button>
      </div>
    </CrmDrawer>
  );
}
