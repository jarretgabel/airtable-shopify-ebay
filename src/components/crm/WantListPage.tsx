import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi, shopifyAppApi } from '@/services/app-api';
import type { CrmWant, WantStatus } from '@/services/app-api/crm';
import type { UserRole } from '@/stores/auth/authTypes';
import { CrmDrawer } from './CrmDrawer';
import { formatDay } from './contactDirectory';
import { ContactPicker, Field, fieldClass, SaveOffFooter, Section } from './formParts';
import { DetailList, FilterChips, LoadError, NotReadyNote, PanelHeading, PanelMessage, PrimaryButton, SearchBox, Toolbar } from './pageParts';
import { formatCents, parseDollars } from './pipeline';
import { mailtoHref } from './savedReplies';
import {
  emptyWant, filterWants, matchWants, stockFits, validateWant, WANT_STATUS_LABELS, wantEmail, wantLabel,
  type StockItem, type WantDraft, type WantMatch,
} from './wantList';

const STORE_ORIGIN = 'https://resolutionavnyc.com';

type Drawer = { mode: 'view'; match: WantMatch } | { mode: 'new' } | null;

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
        <NotReadyNote>Not set up yet: wants need a table in the database (Jarret). You can already try Add want: it checks live Shopify stock as you type, but saving is off.</NotReadyNote>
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
                <button type="button" onClick={() => setDrawer({ mode: 'view', match: match ?? { want, items: [], inBudget: [] } })} className="flex w-full flex-col gap-1.5 px-4 py-3 text-left hover:bg-[var(--accent-soft-bg)] sm:flex-row sm:items-center sm:gap-4">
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

      {drawer?.mode === 'view' ? <WantPanel match={drawer.match} senderName={currentUserName ?? ''} onClose={close} /> : null}
      {drawer?.mode === 'new' ? (
        <CrmDrawer title="Add a want" subtitle="Someone waiting for a specific piece." onClose={close}>
          <WantForm stock={stock} onCancel={close} />
        </CrmDrawer>
      ) : null}
    </AppPageLayout>
  );
}

function WantPanel({ match, senderName, onClose }: { match: WantMatch; senderName: string; onClose: () => void }) {
  const { want } = match;
  const email = want.contactEmail;
  const button = 'inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-[var(--line)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]';
  return (
    <CrmDrawer title={wantLabel(want)} subtitle={want.contactName ?? want.contactEmail ?? 'Unknown customer'} onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 sm:px-6">
        <DetailList rows={[
          ['Status', WANT_STATUS_LABELS[want.status]],
          ['Budget', want.maxPriceCents === null ? 'Not given' : `Up to ${formatCents(want.maxPriceCents)}`],
          ['Email', want.contactEmail ?? '—'],
          ['Phone', want.contactPhone ?? '—'],
          ['Waiting since', formatDay(want.createdAt)],
        ]} />
        <section>
          <PanelHeading>In stock now</PanelHeading>
          {match.items.length === 0 ? <p className="m-0 text-sm text-[var(--muted)]">Nothing live on the store fits yet.</p> : (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {match.items.map((item) => {
                const draft = wantEmail(want, item, senderName);
                const over = want.maxPriceCents !== null && item.priceCents !== null && item.priceCents > want.maxPriceCents;
                return (
                  <li key={item.id} className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3">
                    <span className="block text-sm font-semibold text-[var(--ink)]">{item.title}</span>
                    <span className={`block text-xs ${over ? 'text-[var(--chip-warning-ink)]' : 'text-[var(--muted)]'}`}>{formatCents(item.priceCents)}{over ? ' · over their budget' : ''}</span>
                    <span className="mt-2 flex flex-wrap gap-2">
                      {email ? <a href={mailtoHref(email, draft.subject, draft.body)} className={`${button} !border-transparent bg-[var(--accent)] !text-[var(--accent-ink)]`}>Tell them</a> : null}
                      {item.url ? <a href={item.url} target="_blank" rel="noreferrer noopener" className={button}>View on store</a> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        {want.notes ? (
          <section>
            <PanelHeading>Notes</PanelHeading>
            <p className="m-0 whitespace-pre-wrap text-sm text-[var(--ink)]">{want.notes}</p>
          </section>
        ) : null}
      </div>
      {want.contactPhone ? (
        <div className="border-t border-[var(--line)] px-5 py-4 sm:px-6">
          <a href={`tel:${want.contactPhone.replace(/[^\d+]/g, '')}`} className="inline-flex w-full items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]">Call</a>
        </div>
      ) : null}
    </CrmDrawer>
  );
}

function WantForm({ stock, onCancel }: { stock: StockItem[] | null; onCancel: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState<WantDraft>(emptyWant());
  const [touched, setTouched] = useState<Partial<Record<'contact' | 'brand' | 'maxPrice', boolean>>>({});
  const errors = useMemo(() => validateWant(draft), [draft]);
  const set = <K extends keyof WantDraft>(key: K, value: WantDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const shown = (key: 'contact' | 'brand' | 'maxPrice') => (touched[key] ? errors[key] : undefined);
  const border = (key: 'contact' | 'brand' | 'maxPrice') => (shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]');
  const preview = useMemo(() => {
    if (!stock || draft.brand.trim().length < 2) return null;
    const want = { brand: draft.brand, model: draft.model || null, category: draft.category || null };
    return stock.filter((item) => stockFits(want, item));
  }, [stock, draft.brand, draft.model, draft.category]);
  const budget = parseDollars(draft.maxPrice);

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => event.preventDefault()} noValidate aria-label="Want">
      <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-5 py-5 sm:px-6">
        <Section title="Who">
          <Field id={`${id}-contact`} label="Customer" error={shown('contact')}>
            <ContactPicker
              id={`${id}-contact`}
              draft={draft}
              invalid={Boolean(shown('contact'))}
              onPick={(contact) => setDraft((current) => ({ ...current, contactId: contact.id, contactLabel: contact.name ?? contact.email }))}
              onType={(text) => setDraft((current) => ({ ...current, contactId: null, contactLabel: text }))}
              onBlur={() => setTouched((current) => ({ ...current, contact: true }))}
            />
          </Field>
        </Section>
        <Section title="What they want">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={`${id}-brand`} label="Brand" error={shown('brand')}>
              <input id={`${id}-brand`} value={draft.brand} onChange={(event) => set('brand', event.target.value)} onBlur={() => setTouched((current) => ({ ...current, brand: true }))} placeholder="e.g. McIntosh" className={`${fieldClass} ${border('brand')}`} />
            </Field>
            <Field id={`${id}-model`} label="Model" hint="Optional">
              <input id={`${id}-model`} value={draft.model} onChange={(event) => set('model', event.target.value)} placeholder="e.g. MC275" className={`${fieldClass} border-[var(--line)]`} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={`${id}-category`} label="Kind" hint="If no model">
              <input id={`${id}-category`} value={draft.category} onChange={(event) => set('category', event.target.value)} placeholder="e.g. amplifier" className={`${fieldClass} border-[var(--line)]`} />
            </Field>
            <Field id={`${id}-budget`} label="Up to" hint="Optional" error={shown('maxPrice')}>
              <input id={`${id}-budget`} value={draft.maxPrice} onChange={(event) => set('maxPrice', event.target.value)} onBlur={() => setTouched((current) => ({ ...current, maxPrice: true }))} inputMode="decimal" placeholder="$0" className={`${fieldClass} ${border('maxPrice')}`} />
            </Field>
          </div>
          {preview ? (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-sm" aria-live="polite">
              <p className="m-0 font-semibold text-[var(--ink)]">{preview.length ? `${preview.length} in stock now` : 'Nothing in stock fits yet'}</p>
              <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0 text-xs text-[var(--muted)]">
                {preview.slice(0, 5).map((item) => (
                  <li key={item.id}>{item.title} · {formatCents(item.priceCents)}{typeof budget === 'number' && item.priceCents !== null && item.priceCents > budget ? ' (over budget)' : ''}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </Section>
        <Section title="Notes">
          <textarea aria-label="Notes" rows={3} maxLength={2000} value={draft.notes} onChange={(event) => set('notes', event.target.value)} placeholder="Finish, condition, how soon…" className={`${fieldClass} resize-y border-[var(--line)] leading-relaxed`} />
        </Section>
      </div>
      <SaveOffFooter id={id} problems={Object.keys(errors).length} note="Saving is off in this preview. The database needs a wants table first." saveLabel="Save want" onCancel={onCancel} />
    </form>
  );
}
