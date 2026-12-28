import { useCallback, useId, useMemo, useState, type ReactNode } from 'react';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import type { UserRole } from '@/stores/auth/authTypes';
import { CrmDrawer } from './CrmDrawer';
import {
  fillReply, filterReplies, mailtoHref, openBlanks, REPLY_CATEGORIES, REPLY_CATEGORY_LABELS, STARTER_REPLIES, validateReply,
  type ReplyCategory, type ReplyDraft, type ReplyErrors, type ReplyField, type SavedReply,
} from './savedReplies';

const fieldClass = 'w-full rounded-lg border bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--accent)]';
const buttonClass = 'inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]';
const primaryClass = `${buttonClass} !border-transparent bg-[var(--accent)] !text-[var(--accent-ink)] hover:brightness-110`;

type Drawer = { mode: 'view'; reply: SavedReply } | { mode: 'edit'; reply: SavedReply } | { mode: 'new' } | null;

/** Signal Path CRM: saved answers to common questions. Starter set only; saving needs a table (Jarret). */
export function SavedRepliesPage({ currentUserRole, currentUserName }: { currentUserRole: UserRole; currentUserName?: string }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const [category, setCategory] = useState<ReplyCategory | 'all'>('all');
  const [search, setSearch] = useState('');
  const [drawer, setDrawer] = useState<Drawer>(null);
  const shown = useMemo(() => filterReplies(STARTER_REPLIES, category, search), [category, search]);
  const close = useCallback(() => setDrawer(null), []);

  if (!fullAccess) {
    return (
      <AppPageLayout>
        <WorkflowPageHeader eyebrow="CRM" title="Saved replies" />
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">Saved replies are limited to admin, owner and developer accounts.</p>
      </AppPageLayout>
    );
  }

  return (
    <AppPageLayout>
      <WorkflowPageHeader
        eyebrow="CRM"
        title="Saved replies"
        detail={`${STARTER_REPLIES.length} starter replies`}
        actions={<button type="button" onClick={() => setDrawer({ mode: 'new' })} className="inline-flex items-center rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-sm font-semibold text-[var(--accent-ink)] hover:brightness-110">+ New reply</button>}
      />

      <p className="m-0 rounded-xl border border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] px-4 py-3 text-sm text-[var(--chip-warning-ink)]">
        Draft wording for Adam and the team to edit. Anything in [square brackets] is a fact only RAV can fill in, like shipping or pickup terms. Saving your own replies needs a table first (Jarret).
      </p>

      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-3 lg:flex-row lg:items-center">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 focus-within:border-[var(--accent)] lg:min-w-[14rem]">
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input type="search" aria-label="Search replies" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search replies" className="min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted)]" />
        </label>
        <div role="tablist" aria-label="Category" className="flex flex-wrap gap-1.5">
          {(['all', ...REPLY_CATEGORIES] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={category === key}
              onClick={() => setCategory(key)}
              className={`rounded-full border px-3 py-1 text-sm font-semibold transition ${category === key ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'}`}
            >
              {key === 'all' ? 'All' : REPLY_CATEGORY_LABELS[key]}
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">No replies match.</p>
      ) : (
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((reply) => {
            const blanks = openBlanks(reply.body).length;
            return (
              <li key={reply.id} className="min-w-0">
                <button type="button" onClick={() => setDrawer({ mode: 'view', reply })} aria-label={`Open ${reply.title}`} className="flex h-full w-full flex-col gap-2 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 text-left transition hover:border-[var(--accent)]">
                  <span className="text-[0.7rem] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">{REPLY_CATEGORY_LABELS[reply.category]}</span>
                  <span className="text-[0.95rem] font-semibold text-[var(--ink)]">{reply.title}</span>
                  <span className="line-clamp-3 text-sm text-[var(--muted)]">{fillReply(reply.body, { my_name: currentUserName ?? '' }).replace(/\s+/g, ' ')}</span>
                  {blanks ? <span className="mt-auto text-xs font-semibold text-[var(--chip-warning-ink)]">{blanks} blank{blanks === 1 ? '' : 's'} for RAV to fill in</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {drawer?.mode === 'view' ? (
        <CrmDrawer title={drawer.reply.title} subtitle={REPLY_CATEGORY_LABELS[drawer.reply.category]} onClose={close}>
          <ReplyPreview reply={drawer.reply} values={{ my_name: currentUserName ?? '' }} to={null} extraAction={<button type="button" onClick={() => setDrawer({ mode: 'edit', reply: drawer.reply })} className={buttonClass}>Edit reply</button>} />
        </CrmDrawer>
      ) : null}
      {drawer?.mode === 'edit' ? <ReplyFormDrawer title={drawer.reply.title} initial={drawer.reply} onClose={close} /> : null}
      {drawer?.mode === 'new' ? <ReplyFormDrawer title="New reply" onClose={close} /> : null}
    </AppPageLayout>
  );
}

/** The filled-in reply with Copy and Open in email. Used on this page and from an Inbox question. */
export function ReplyPreview({ reply, values, to, extraAction }: { reply: SavedReply; values: Partial<Record<ReplyField, string | null>>; to: string | null; extraAction?: ReactNode }) {
  const [subject, setSubject] = useState(() => fillReply(reply.subject, values));
  const [body, setBody] = useState(() => fillReply(reply.body, values));
  const [copied, setCopied] = useState(false);
  const blanks = openBlanks(body);
  const id = useId();

  const copy = () => {
    navigator.clipboard?.writeText(body).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); }).catch(() => setCopied(false));
  };

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-5 sm:px-6">
        <div>
          <label htmlFor={`${id}-subject`} className="mb-1.5 block text-xs font-semibold text-[var(--ink)]">Subject</label>
          <input id={`${id}-subject`} value={subject} onChange={(event) => setSubject(event.target.value)} className={`${fieldClass} border-[var(--line)]`} />
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          <label htmlFor={`${id}-body`} className="mb-1.5 block text-xs font-semibold text-[var(--ink)]">Message <span className="font-normal text-[var(--muted)]">(edit before sending)</span></label>
          <textarea id={`${id}-body`} value={body} onChange={(event) => setBody(event.target.value)} rows={12} className={`${fieldClass} min-h-[14rem] flex-1 resize-y border-[var(--line)] leading-relaxed`} />
        </div>
        {blanks.length ? (
          <div className="rounded-xl border border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] px-3 py-2 text-xs text-[var(--chip-warning-ink)]">
            <p className="m-0 font-semibold">Fill in before sending:</p>
            <ul className="m-0 mt-1 list-disc pl-4">{blanks.map((blank) => <li key={blank}>{blank}</li>)}</ul>
          </div>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-[var(--line)] px-5 py-4 sm:px-6">
        <a href={mailtoHref(to, subject, body)} className={primaryClass}>Open in email</a>
        <button type="button" onClick={copy} className={buttonClass}>{copied ? 'Copied' : 'Copy text'}</button>
        {extraAction}
      </div>
    </>
  );
}

/** Pick a saved reply for one question, then preview it filled in. */
export function ReplyPickerDrawer({ to, values, subtitle, onClose }: { to: string | null; values: Partial<Record<ReplyField, string | null>>; subtitle?: string; onClose: () => void }) {
  const [picked, setPicked] = useState<SavedReply | null>(null);
  if (picked) {
    return (
      <CrmDrawer title={picked.title} subtitle={subtitle} onClose={onClose}>
        <ReplyPreview reply={picked} values={values} to={to} extraAction={<button type="button" onClick={() => setPicked(null)} className={buttonClass}>Pick another</button>} />
      </CrmDrawer>
    );
  }
  return (
    <CrmDrawer title="Use a saved reply" subtitle={subtitle} onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-5 sm:px-6">
        {REPLY_CATEGORIES.map((category) => {
          const replies = STARTER_REPLIES.filter((reply) => reply.category === category);
          if (!replies.length) return null;
          return (
            <section key={category}>
              <h4 data-own-color className="m-0 mb-2 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">{REPLY_CATEGORY_LABELS[category]}</h4>
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {replies.map((reply) => (
                  <li key={reply.id}>
                    <button type="button" onClick={() => setPicked(reply)} className="block w-full rounded-lg border border-[var(--line)] px-3 py-2 text-left text-sm text-[var(--ink)] hover:border-[var(--accent)]">{reply.title}</button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </CrmDrawer>
  );
}

function ReplyFormDrawer({ title, initial, onClose }: { title: string; initial?: SavedReply; onClose: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState<ReplyDraft>(() => ({ title: initial?.title ?? '', category: initial?.category ?? 'general', subject: initial?.subject ?? '', body: initial?.body ?? '' }));
  const [touched, setTouched] = useState<Partial<Record<keyof ReplyErrors, boolean>>>({});
  const errors = useMemo(() => validateReply(draft), [draft]);
  const problems = Object.keys(errors).length;
  const set = <K extends keyof ReplyDraft>(key: K, value: ReplyDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const shown = (key: keyof ReplyErrors) => (touched[key] ? errors[key] : undefined);
  const border = (key: keyof ReplyErrors) => (shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]');

  return (
    <CrmDrawer title={title} subtitle={initial ? 'Editing reply' : 'A reply the team can reuse.'} onClose={onClose}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => event.preventDefault()} noValidate aria-label="Saved reply">
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-5 sm:px-6">
          <div>
            <label htmlFor={`${id}-title`} className="mb-1.5 block text-xs font-semibold text-[var(--ink)]">Name</label>
            <input id={`${id}-title`} value={draft.title} onChange={(event) => set('title', event.target.value)} onBlur={() => setTouched((t) => ({ ...t, title: true }))} className={`${fieldClass} ${border('title')}`} />
            {shown('title') ? <p className="m-0 mt-1 text-xs text-[var(--chip-danger-ink)]">{errors.title}</p> : null}
          </div>
          <div>
            <label htmlFor={`${id}-cat`} className="mb-1.5 block text-xs font-semibold text-[var(--ink)]">Category</label>
            <select id={`${id}-cat`} value={draft.category} onChange={(event) => set('category', event.target.value as ReplyCategory)} className={`${fieldClass} border-[var(--line)]`}>
              {REPLY_CATEGORIES.map((key) => <option key={key} value={key}>{REPLY_CATEGORY_LABELS[key]}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={`${id}-subject`} className="mb-1.5 block text-xs font-semibold text-[var(--ink)]">Subject</label>
            <input id={`${id}-subject`} value={draft.subject} onChange={(event) => set('subject', event.target.value)} className={`${fieldClass} border-[var(--line)]`} />
          </div>
          <div>
            <label htmlFor={`${id}-body`} className="mb-1.5 flex items-baseline justify-between gap-2 text-xs font-semibold text-[var(--ink)]">
              <span>Reply</span>
              <span className="font-normal text-[var(--muted)]">Use {'{first_name}'}, {'{item}'}, {'{my_name}'}</span>
            </label>
            <textarea id={`${id}-body`} rows={12} value={draft.body} onChange={(event) => set('body', event.target.value)} onBlur={() => setTouched((t) => ({ ...t, body: true }))} className={`${fieldClass} resize-y leading-relaxed ${border('body')}`} />
            {shown('body') ? <p className="m-0 mt-1 text-xs text-[var(--chip-danger-ink)]">{errors.body}</p> : null}
          </div>
        </div>
        <div className="border-t border-[var(--line)] px-5 py-4 sm:px-6">
          <p id={`${id}-note`} className="m-0 mb-3 flex items-center gap-2 text-xs text-[var(--muted)]">
            <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${problems === 0 ? 'bg-[var(--chip-success-ink)]' : 'bg-[var(--chip-warning-ink)]'}`} aria-hidden="true" />
            <span>{problems === 0 ? 'Ready to save.' : `${problems} thing${problems === 1 ? '' : 's'} to finish.`} Saving is off in this preview. The database needs a saved replies table first.</span>
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className={`${buttonClass} flex-1`}>Cancel</button>
            <button type="submit" disabled aria-describedby={`${id}-note`} className="inline-flex flex-1 cursor-not-allowed items-center justify-center rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] opacity-45">Save reply</button>
          </div>
        </div>
      </form>
    </CrmDrawer>
  );
}
