import { useCallback, useMemo, useState } from 'react';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { formatDay } from '@/components/crm/contactDirectory';
import { FilterChips, LoadError, NotReadyNote, PanelMessage, PrimaryButton, Toolbar } from '@/components/crm/pageParts';
import type { FactInput, MarketingFact } from '@/services/app-api/marketing';
import { rankFacts } from './contentPlan';
import { FactFormDrawer } from './FactForm';
import { useMarketingContent } from './useMarketingContent';

type Show = 'open' | 'confirmed' | 'all';

/**
 * Facts library: what RAV does, confirmed once by Adam, so every article says the same true thing.
 * Nothing is written into an article until its fact is confirmed here.
 */
export function FactsPage() {
  const { ready, items, facts, error, loading, retry, off, saveFact } = useMarketingContent();
  const [show, setShow] = useState<Show>('open');
  const [drawer, setDrawer] = useState<{ fact?: MarketingFact } | null>(null);
  const close = useCallback(() => setDrawer(null), []);
  const save = (before?: MarketingFact) => async (input: FactInput) => { await saveFact(input, before); close(); };
  const topics = useMemo(() => [...new Set(facts.map((fact) => fact.topic))].sort(), [facts]);
  const ranked = useMemo(() => rankFacts(facts, items), [facts, items]);
  const open = ranked.filter((fact) => fact.status !== 'confirmed').length;
  const shown = ranked.filter((fact) => show === 'all' || (show === 'open' ? fact.status !== 'confirmed' : fact.status === 'confirmed'));

  return (
    <AppPageLayout>
      <WorkflowPageHeader eyebrow="Marketing" title="Facts library" detail={loading ? undefined : `${open} to confirm with Adam`} actions={<PrimaryButton onClick={() => setDrawer({})}>+ New fact</PrimaryButton>} />

      {!loading && !ready && !error ? (
        <NotReadyNote>
          Starter list from the GMG plan. Adam's answers can't be saved yet: that needs a facts table (Jarret). Until then, take these to Adam as a list; sorted so the ones holding up the most articles come first.
        </NotReadyNote>
      ) : null}

      <Toolbar>
        <FilterChips
          label="Show"
          value={show}
          onChange={setShow}
          options={[{ value: 'open', label: 'To confirm', count: open }, { value: 'confirmed', label: 'Confirmed', count: ranked.length - open }, { value: 'all', label: 'All', count: ranked.length }]}
        />
      </Toolbar>

      {error ? <LoadError message={error} onRetry={retry} /> : loading ? <PanelMessage>Loading facts…</PanelMessage> : shown.length === 0 ? (
        <PanelMessage>{show === 'confirmed' ? 'Nothing confirmed yet.' : 'Every fact is confirmed.'}</PanelMessage>
      ) : (
        <ol className="m-0 list-none divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-0">
          {shown.map((fact) => (
            <li key={fact.id} className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
              <span className="w-24 shrink-0 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">{fact.topic}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-[var(--ink)]">{fact.question}</span>
                {fact.status === 'confirmed' && fact.answer ? (
                  <span className="mt-1 block text-sm text-[var(--chip-success-ink)]">{fact.answer}{fact.confirmedBy ? <span className="text-xs text-[var(--muted)]"> · {fact.confirmedBy}{fact.confirmedOn ? `, ${formatDay(fact.confirmedOn)}` : ''}</span> : null}</span>
                ) : null}
                {fact.status !== 'confirmed' && fact.answer ? <span className="mt-1 block text-sm text-[var(--muted)]">Not confirmed yet: {fact.answer}</span> : null}
                {fact.blocks.length ? (
                  <span className="mt-1 block text-xs text-[var(--muted)]">Needed for: {fact.blocks.map((item) => item.title).join(' · ')}</span>
                ) : null}
              </span>
              <span className={`shrink-0 self-start rounded-full border px-2.5 py-0.5 text-xs font-semibold ${fact.status === 'confirmed' ? 'border-[var(--chip-success-border)] text-[var(--chip-success-ink)]' : 'border-[var(--chip-warning-border)] text-[var(--chip-warning-ink)]'}`}>
                {fact.status === 'confirmed' ? 'Confirmed' : fact.blocks.length ? `Holds up ${fact.blocks.length} article${fact.blocks.length === 1 ? '' : 's'}` : 'To confirm'}
              </span>
              <button type="button" onClick={() => setDrawer({ fact: facts.find((row) => row.id === fact.id) })} aria-label={`${fact.answer ? 'Edit' : 'Add answer'}: ${fact.question}`} className="shrink-0 self-start rounded-lg border border-[var(--line)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)]">{fact.answer ? 'Edit' : 'Add answer'}</button>
            </li>
          ))}
        </ol>
      )}

      <p className="m-0 text-xs text-[var(--muted)]">Rule for every article: no prices, speeds, guarantees or terms unless Adam confirmed them here.</p>

      {drawer ? <FactFormDrawer fact={drawer.fact} topics={topics} off={off} onSave={save(drawer.fact)} onClose={close} /> : null}
    </AppPageLayout>
  );
}
