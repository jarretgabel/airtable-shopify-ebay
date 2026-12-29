import { useCallback, useEffect, useMemo, useState } from 'react';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi, shopifyAppApi } from '@/services/app-api';
import type { CrmWant, CrmWantInput, WantStatus } from '@/services/app-api/crm';
import type { UserRole } from '@/stores/auth/authTypes';
import { formatDay } from './contactDirectory';
import { saveOff } from './formParts';
import { FilterChips, LoadError, NotReadyNote, PanelMessage, PrimaryButton, SearchBox, Toolbar } from './pageParts';
import { formatCents } from './pipeline';
import { WantFormDrawer } from './WantForm';
import { filterWants, matchWants, WANT_STATUS_LABELS, wantLabel, type StockItem } from './wantList';
import { WantPanel } from './WantPanel';

const STORE_ORIGIN = 'https://resolutionavnyc.com';

type Drawer = { mode: 'view' | 'edit'; id: string } | { mode: 'new' } | null;

function toStock(products: Awaited<ReturnType<typeof shopifyAppApi.getProducts>>): StockItem[] {
  return products
    .filter((product) => product.status === 'active')
    .map((product) => {
      const price = Number(product.variants?.[0]?.price);
      return {
        id: String(product.id),
        title: product.title,
        vendor: product.vendor ?? null,
        url: product.handle ? `${STORE_ORIGIN}/products/${product.handle}` : null,
        priceCents: Number.isFinite(price) && price > 0 ? Math.round(price * 100) : null,
      };
    });
}

/** Signal Path CRM: customers waiting for a specific piece, checked against what's live on Shopify. */
export function WantListPage({ currentUserRole, currentUserName }: { currentUserRole: UserRole; currentUserName?: string }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const [wants, setWants] = useState<{ ready: boolean; rows: CrmWant[] } | null>(null);
  const [stock, setStock] = useState<StockItem[] | null>(null);
  const [stockError, setStockError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<WantStatus | 'all'>('open');
  const [search, setSearch] = useState('');
  const [drawer, setDrawer] = useState<Drawer>(null);

  useEffect(() => {
    if (!fullAccess) return;
    let cancelled = false;
    setWants(null);
    setError(null);
    crmAppApi.listCrmWants()
      .then((result) => { if (!cancelled) setWants(result); })
      .catch(() => { if (!cancelled) setError('The want list could not load. Try again in a moment.'); });
    shopifyAppApi.getProducts(250)
      .then((products) => { if (!cancelled) { setStock(toStock(products)); setStockError(false); } })
      .catch(() => { if (!cancelled) { setStock([]); setStockError(true); } });
    return () => { cancelled = true; };
  }, [attempt, fullAccess]);

  const rows = useMemo(() => wants?.rows ?? [], [wants]);
  const matches = useMemo(() => new Map(matchWants(rows, stock ?? []).map((match) => [match.want.id, match])), [rows, stock]);
  const shown = useMemo(() => filterWants(rows, status, search), [rows, status, search]);
  const counts = useMemo(() => ({
    open: rows.filter((want) => want.status === 'open').length,
    told: rows.filter((want) => want.status === 'told').length,
    closed: rows.filter((want) => want.status === 'closed').length,
    withMatch: [...matches.values()].filter((match) => match.items.length > 0).length,
  }), [rows, matches]);
  const close = useCallback(() => setDrawer(null), []);
  const openWant = drawer && drawer.mode !== 'new' ? rows.find((want) => want.id === drawer.id) : undefined;
  const keep = (saved: CrmWant) => setWants((current) => current && { ...current, rows: [...current.rows.filter((want) => want.id !== saved.id), saved].sort((a, b) => a.createdAt.localeCompare(b.createdAt)) });
  const saveWant = (id?: string) => async (input: CrmWantInput) => {
    const saved = id ? await crmAppApi.updateCrmWant(id, { details: input }) : await crmAppApi.addCrmWant(input);
    keep(saved);
    setDrawer({ mode: 'view', id: saved.id });
  };

  if (!fullAccess) {
    return (
      <AppPageLayout>
        <WorkflowPageHeader eyebrow="CRM" title="Want list" />
        <PanelMessage>Customer data is limited to admin, owner and developer accounts.</PanelMessage>
      </AppPageLayout>
    );
  }

  return (
    <AppPageLayout>
      <WorkflowPageHeader
        eyebrow="CRM"
        title="Want list"
        detail={wants?.ready ? `${counts.open} waiting · ${counts.withMatch} with a match in stock` : undefined}
        actions={<PrimaryButton onClick={() => setDrawer({ mode: 'new' })}>+ Add want</PrimaryButton>}
      />

      <p className="m-0 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-sm text-[var(--muted)]">
        Customers waiting for a specific piece. Each want is checked against what's live on the store, so when one comes in you see who to tell.
      </p>

      {wants && !wants.ready ? (
        <NotReadyNote>Saving is off until the database has a wants table. You can already try Add want: it checks live Shopify stock as you type.</NotReadyNote>
      ) : null}

      <Toolbar>
        <FilterChips
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'open', label: WANT_STATUS_LABELS.open, count: counts.open },
            { value: 'told', label: WANT_STATUS_LABELS.told, count: counts.told },
            { value: 'closed', label: WANT_STATUS_LABELS.closed, count: counts.closed },
            { value: 'all', label: 'All', count: rows.length },
          ]}
        />
        <SearchBox label="Search wants" value={search} onChange={setSearch} placeholder="Search brand, model or customer" />
      </Toolbar>

      {error ? <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} /> : wants === null ? (
        <PanelMessage>Loading the want list…</PanelMessage>
      ) : shown.length === 0 ? (
        <PanelMessage>{wants.ready ? 'No wants here.' : 'Nothing saved yet.'}</PanelMessage>
      ) : (
        <ul className="m-0 list-none divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-0">
          {shown.map((want) => {
            const match = matches.get(want.id);
            const found = match?.items.length ?? 0;
            return (
              <li key={want.id}>
                <button type="button" onClick={() => setDrawer({ mode: 'view', id: want.id })} className="flex w-full flex-col gap-1.5 px-4 py-3 text-left hover:bg-[var(--accent-soft-bg)] sm:flex-row sm:items-center sm:gap-4">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-[var(--ink)]">{wantLabel(want)}</span>
                    <span className="block truncate text-xs text-[var(--muted)]">{[want.contactName ?? want.contactEmail, want.maxPriceCents !== null ? `up to ${formatCents(want.maxPriceCents)}` : null, `since ${formatDay(want.createdAt)}`].filter(Boolean).join(' · ')}</span>
                  </span>
                  {want.status === 'open' ? (
                    <span className={`shrink-0 self-start rounded-full border px-2.5 py-0.5 text-xs font-semibold sm:self-center ${found ? 'border-[var(--chip-success-border)] bg-[var(--chip-success-bg)] text-[var(--chip-success-ink)]' : 'border-[var(--line)] text-[var(--muted)]'}`}>
                      {stock === null ? 'Checking stock…' : found ? `${found} in stock` : 'None in stock'}
                    </span>
                  ) : <span className="shrink-0 text-xs text-[var(--muted)]">{WANT_STATUS_LABELS[want.status]}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <p className="m-0 text-xs text-[var(--muted)]">
        {stockError ? 'Shopify stock could not load, so matches are not shown. ' : ''}Matches check the first 250 products the app loads from Shopify (active ones only), by brand and model. Telling a customer opens a draft in your own email; nothing sends from the app.
      </p>

      {openWant && drawer?.mode === 'view' ? (
        <WantPanel
          key={openWant.id}
          match={matches.get(openWant.id) ?? { want: openWant, items: [], inBudget: [] }}
          senderName={currentUserName ?? ''}
          onStatus={async (next) => keep(await crmAppApi.updateCrmWant(openWant.id, { status: next }))}
          onEdit={() => setDrawer({ mode: 'edit', id: openWant.id })}
          onClose={close}
        />
      ) : null}
      {openWant && drawer?.mode === 'edit' ? <WantFormDrawer stock={stock} editing={openWant} onSave={saveWant(openWant.id)} onClose={close} /> : null}
      {drawer?.mode === 'new' ? <WantFormDrawer stock={stock} off={saveOff(wants !== null, wants?.ready === true, 'wants')} onSave={saveWant()} onClose={close} /> : null}
    </AppPageLayout>
  );
}
