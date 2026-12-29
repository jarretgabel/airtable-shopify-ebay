import { useCallback, useEffect, useMemo, useState } from 'react';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi } from '@/services/app-api';
import type { CrmVendorInput } from '@/services/app-api/crm';
import type { UserRole } from '@/stores/auth/authTypes';
import { CrmDrawer } from './CrmDrawer';
import { formatPhone } from './contactProfile';
import { saveOff } from './formParts';
import { VendorFormDrawer } from './VendorForm';
import {
  brandSummary, countByKind, draftFromVendor, filterVendors, VENDOR_KIND_LABELS, websiteHref,
  type CrmVendor, type VendorFilter,
} from './vendors';

const FILTERS: Array<{ key: VendorFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'distributor', label: 'Distributors' },
  { key: 'brand', label: 'Brands' },
  { key: 'service', label: 'Service' },
];

const KIND_CHIP: Record<CrmVendor['kind'], string> = {
  distributor: 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]',
  brand: 'border-[var(--chip-success-border)] bg-[var(--chip-success-bg)] text-[var(--chip-success-ink)]',
  service: 'border-[var(--chip-neutral-border)] bg-[var(--chip-neutral-bg)] text-[var(--chip-neutral-ink)]',
};

function KindChip({ kind }: { kind: CrmVendor['kind'] }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[0.7rem] font-semibold ${KIND_CHIP[kind]}`}>{VENDOR_KIND_LABELS[kind]}</span>;
}

function vendorInitials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? words[0]?.[1] ?? '')).toUpperCase() || '?';
}

type Drawer = { mode: 'view'; vendor: CrmVendor } | { mode: 'edit'; vendor: CrmVendor } | { mode: 'new' } | null;

/** Signal Path CRM: the companies Resolution AV buys from or works with. */
export function VendorsPage({ currentUserRole }: { currentUserRole: UserRole }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const [state, setState] = useState<{ ready: boolean; vendors: CrmVendor[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [brands, setBrands] = useState<string[]>([]);
  const [filter, setFilter] = useState<VendorFilter>('all');
  const [search, setSearch] = useState('');
  const [drawer, setDrawer] = useState<Drawer>(null);

  useEffect(() => {
    if (!fullAccess) return;
    let cancelled = false;
    setError(null);
    setState(null);
    crmAppApi.listCrmVendors()
      .then((result) => { if (!cancelled) setState(result); })
      .catch(() => { if (!cancelled) setError('Vendors could not load. The database may be busy; try again in a moment.'); });
    return () => { cancelled = true; };
  }, [attempt, fullAccess]);

  useEffect(() => {
    if (!fullAccess) return;
    let cancelled = false;
    crmAppApi.listBrandNames().then((names) => { if (!cancelled) setBrands(names); }).catch(() => { /* the picker still takes typed names */ });
    return () => { cancelled = true; };
  }, [fullAccess]);

  const vendors = useMemo(() => state?.vendors ?? [], [state]);
  const counts = useMemo(() => countByKind(vendors), [vendors]);
  const shown = useMemo(() => filterVendors(vendors, filter, search), [vendors, filter, search]);
  const close = useCallback(() => setDrawer(null), []);
  const save = (id?: string) => async (input: CrmVendorInput) => {
    const vendor = await crmAppApi.saveCrmVendor(input, id);
    setState((current) => ({ ready: true, vendors: [...(current?.vendors ?? []).filter((item) => item.id !== vendor.id), vendor] }));
    setDrawer({ mode: 'view', vendor });
  };
  const off = saveOff(state !== null, state?.ready === true, 'vendors');

  const newButton = (
    <button type="button" onClick={() => setDrawer({ mode: 'new' })} className="inline-flex items-center rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-sm font-semibold text-[var(--accent-ink)] hover:brightness-110">
      + New vendor
    </button>
  );

  if (!fullAccess) {
    return (
      <AppPageLayout>
        <WorkflowPageHeader eyebrow="CRM" title="Vendors" />
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">Vendor details are limited to admin, owner and developer accounts.</p>
      </AppPageLayout>
    );
  }

  const detail = state?.ready ? `${counts.all} vendor${counts.all === 1 ? '' : 's'}` : undefined;

  return (
    <AppPageLayout>
      <WorkflowPageHeader eyebrow="CRM" title="Vendors" detail={detail} actions={newButton} />

      {error ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">
          <p className="m-0">{error}</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-4 rounded-lg border border-[var(--line)] px-4 py-2 font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Try again</button>
        </div>
      ) : state === null ? (
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">Loading vendors…</p>
      ) : !state.ready || vendors.length === 0 ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-12 text-center">
          <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent-soft-bg)] text-[var(--accent)]" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6" /></svg>
          </span>
          <h3 data-own-color className="mb-1 mt-3 font-display text-xl text-[var(--ink)]">No vendors yet</h3>
          <p className="mx-auto my-0 max-w-md text-sm text-[var(--muted)]">
            {state.ready
              ? 'Add the distributors, brands and service companies you work with.'
              : 'The vendor list needs a vendors table in the database first. You can try the form now; saving is off.'}
          </p>
          <button type="button" onClick={() => setDrawer({ mode: 'new' })} className="mt-5 rounded-lg border border-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-bg)]">+ New vendor</button>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-3 sm:flex-row sm:items-center">
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 focus-within:border-[var(--accent)]">
              <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <input type="search" aria-label="Search vendors" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search vendors, reps or brands" className="min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted)]" />
            </label>
            <div role="tablist" aria-label="Vendor kind" className="flex flex-wrap gap-1.5">
              {FILTERS.map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  onClick={() => setFilter(key)}
                  className={`rounded-full border px-3 py-1 text-sm font-semibold transition ${filter === key ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'}`}
                >
                  {label} <span className="font-normal opacity-70">{counts[key]}</span>
                </button>
              ))}
            </div>
          </div>

          {shown.length === 0 ? (
            <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">No vendors match.</p>
          ) : (
            <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3">
              {shown.map((vendor) => (
                <li key={vendor.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setDrawer({ mode: 'view', vendor })}
                    aria-label={`Open ${vendor.name}`}
                    className="flex h-full w-full flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 text-left transition hover:border-[var(--accent)]"
                  >
                    <span className="flex w-full items-start gap-3">
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft-bg)] text-xs font-bold text-[var(--accent)]">{vendorInitials(vendor.name)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.95rem] font-semibold text-[var(--ink)]">{vendor.name}</span>
                        <span className="mt-1 block"><KindChip kind={vendor.kind} /></span>
                      </span>
                      {vendor.terms ? <span className="shrink-0 text-xs text-[var(--muted)]">{vendor.terms}</span> : null}
                    </span>
                    <span className="block text-sm text-[var(--muted)]">
                      {vendor.brands.length ? <span className="block truncate text-[var(--ink)] opacity-85">{brandSummary(vendor.brands, 3)}</span> : <span className="block italic">No brands listed</span>}
                      <span className="mt-0.5 block truncate">{[vendor.contactName, vendor.contactPhone ? formatPhone(vendor.contactPhone) : vendor.contactEmail].filter(Boolean).join(' · ') || 'No contact yet'}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <p className="m-0 text-xs text-[var(--muted)]">The brand picker uses the store's saved brand list.</p>

      {drawer?.mode === 'view' ? <VendorPanel vendor={drawer.vendor} onClose={close} onEdit={() => setDrawer({ mode: 'edit', vendor: drawer.vendor })} /> : null}
      {drawer?.mode === 'edit' ? <VendorFormDrawer title={drawer.vendor.name} subtitle="Editing vendor" initial={draftFromVendor(drawer.vendor)} allBrands={brands} off={off} onSave={save(drawer.vendor.id)} onClose={close} /> : null}
      {drawer?.mode === 'new' ? <VendorFormDrawer title="New vendor" subtitle="A distributor, brand or service company." allBrands={brands} off={off} onSave={save()} onClose={close} /> : null}
    </AppPageLayout>
  );
}

function VendorPanel({ vendor, onClose, onEdit }: { vendor: CrmVendor; onClose: () => void; onEdit: () => void }) {
  const rows: Array<[string, string]> = [
    ['Kind', VENDOR_KIND_LABELS[vendor.kind]],
    ['Website', vendor.website ?? '—'],
    ['Account number', vendor.accountNumber ?? '—'],
    ['Terms', vendor.terms ?? '—'],
    ['Contact', vendor.contactName ?? '—'],
    ['Email', vendor.contactEmail ?? '—'],
    ['Phone', vendor.contactPhone ? formatPhone(vendor.contactPhone) : '—'],
  ];
  const linkClass = 'inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]';
  return (
    <CrmDrawer title={vendor.name} subtitle={VENDOR_KIND_LABELS[vendor.kind]} onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 sm:px-6">
        <dl className="m-0 grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-[var(--muted)]">{label}</dt>
              <dd className="m-0 text-[var(--ink)] [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
        <section>
          <h4 data-own-color className="m-0 mb-2 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">Brands they carry ({vendor.brands.length})</h4>
          {vendor.brands.length ? (
            <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
              {vendor.brands.map((brand) => <li key={brand} className="rounded-full border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-0.5 text-xs text-[var(--ink)]">{brand}</li>)}
            </ul>
          ) : <p className="m-0 text-sm text-[var(--muted)]">None listed.</p>}
        </section>
        <section>
          <h4 data-own-color className="m-0 mb-2 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">Notes</h4>
          <p className="m-0 whitespace-pre-wrap text-sm text-[var(--ink)]">{vendor.notes || <span className="text-[var(--muted)]">No notes.</span>}</p>
        </section>
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-[var(--line)] px-5 py-4 sm:px-6">
        {vendor.contactEmail ? <a href={`mailto:${vendor.contactEmail}`} className={`${linkClass} !border-transparent bg-[var(--accent)] !text-[var(--accent-ink)] hover:brightness-110`}>Email</a> : null}
        {vendor.contactPhone ? <a href={`tel:${vendor.contactPhone}`} className={linkClass}>Call</a> : null}
        {vendor.website ? <a href={websiteHref(vendor.website)} target="_blank" rel="noreferrer noopener" className={linkClass}>Website</a> : null}
        <button type="button" onClick={onEdit} className={linkClass}>Edit vendor</button>
      </div>
    </CrmDrawer>
  );
}
