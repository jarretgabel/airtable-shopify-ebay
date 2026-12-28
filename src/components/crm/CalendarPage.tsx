import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import type { UserRole } from '@/stores/auth/authTypes';
import { addMonths, byDay, CALENDAR_DAYS_AHEAD, inMonth, KIND_LABELS, monthDays, monthLabel, monthOf, type CalendarEvent, type CalendarKind, type CalendarMonth } from './calendar';
import { FilterChips, LoadError, NotReadyNote, PanelMessage, Toolbar } from './pageParts';
import { dayLabel, todayIso } from './pickups';
import { useCalendar } from './useCalendar';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHOWN_PER_DAY = 3;
const KIND_DOT: Record<CalendarKind, string> = { 'follow-up': 'bg-[var(--accent)]', pickup: 'bg-[var(--chip-success-ink)]', deal: 'bg-[var(--chip-warning-ink)]' };
const KIND_NAME: Record<CalendarKind, string> = { 'follow-up': 'Follow-up', pickup: 'Pickup', deal: 'Expected deal' };
const stepButton = 'inline-flex h-9 min-w-9 items-center justify-center rounded-lg border border-[var(--line)] px-3 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)]';

function DayCell({ day, month, today, events, selected, onSelect }: { day: string; month: CalendarMonth; today: string; events: CalendarEvent[]; selected: boolean; onSelect: () => void }) {
  const number = Number(day.slice(8));
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={`${dayLabel(day, new Date(`${today}T12:00`))}, ${events.length} ${events.length === 1 ? 'thing' : 'things'}`}
      className={`flex min-h-[4rem] min-w-0 flex-col gap-1 border-b border-r border-[var(--line)] p-1.5 text-left align-top transition hover:bg-[var(--accent-soft-bg)] lg:min-h-[7.25rem] lg:p-2 ${selected ? 'bg-[var(--accent-soft-bg)]' : ''} ${inMonth(day, month) ? '' : 'opacity-45'}`}
    >
      <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${day === today ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--ink)]'}`}>{number}</span>
      <span className="flex flex-wrap gap-1 lg:hidden" aria-hidden="true">{events.slice(0, 4).map((event) => <span key={event.id} className={`h-1.5 w-1.5 rounded-full ${KIND_DOT[event.kind]}`} />)}</span>
      <span className="hidden min-w-0 flex-col gap-1 lg:flex" aria-hidden="true">
        {events.slice(0, SHOWN_PER_DAY).map((event) => (
          <span key={event.id} className="flex min-w-0 items-center gap-1.5 text-xs text-[var(--ink)]"><span className={`h-1.5 w-1.5 shrink-0 rounded-full ${KIND_DOT[event.kind]}`} /><span className="truncate">{event.title}</span></span>
        ))}
        {events.length > SHOWN_PER_DAY ? <span className="text-xs text-[var(--muted)]">{events.length - SHOWN_PER_DAY} more</span> : null}
      </span>
    </button>
  );
}

function DayList({ events, onOpen }: { events: CalendarEvent[]; onOpen: (event: CalendarEvent) => void }) {
  if (!events.length) return <p className="m-0 px-5 py-6 text-sm text-[var(--muted)]">Nothing on this day.</p>;
  return (
    <ul className="m-0 list-none divide-y divide-[var(--line)] p-0">
      {events.map((event) => (
        <li key={event.id}>
          <button type="button" onClick={() => onOpen(event)} className="flex w-full items-start gap-3 px-5 py-3 text-left transition hover:bg-[var(--accent-soft-bg)]">
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${KIND_DOT[event.kind]}`} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-[var(--ink)] [overflow-wrap:anywhere]">{event.title}</span>
              <span className="block text-xs text-[var(--muted)]">{[KIND_NAME[event.kind], event.time].filter(Boolean).join(' · ')}</span>
              {event.detail && event.detail !== event.title ? <span className="mt-0.5 block text-sm text-[var(--ink)] opacity-85">{event.detail}</span> : null}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Signal Path CRM: one month of follow-ups, pickups and expected deals. Pick a day to see it in full. */
export function CalendarPage({ currentUserRole }: { currentUserRole: UserRole }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const navigate = useNavigate();
  const now = useMemo(() => new Date(), []);
  const today = todayIso(now);
  const [attempt, setAttempt] = useState(0);
  const [month, setMonth] = useState<CalendarMonth>(() => monthOf(now));
  const [day, setDay] = useState(today);
  const [kind, setKind] = useState<CalendarKind | 'all'>('all');
  const { data, failed } = useCalendar(fullAccess, attempt);
  const events = useMemo(() => (data?.events ?? []).filter((event) => kind === 'all' || event.kind === kind), [data, kind]);
  const days = useMemo(() => byDay(events), [events]);

  if (!fullAccess) {
    return <AppPageLayout><WorkflowPageHeader eyebrow="CRM" title="Calendar" /><PanelMessage>The calendar is limited to admin, owner and developer accounts.</PanelMessage></AppPageLayout>;
  }

  const show = (next: CalendarMonth) => { setMonth(next); setDay(inMonth(today, next) ? today : todayIso(new Date(next.year, next.month, 1))); };
  const kinds = (Object.keys(KIND_LABELS) as CalendarKind[]).filter((option) => !data?.missing.includes(option));
  const monthCount = events.filter((event) => inMonth(event.day, month)).length;

  return (
    <AppPageLayout>
      <WorkflowPageHeader eyebrow="CRM" title="Calendar" detail={data ? `${monthCount} in ${monthLabel(month)}` : undefined} />
      {failed ? <LoadError message="The calendar could not load. The database may be busy; try again in a moment." onRetry={() => setAttempt((value) => value + 1)} />
        : !data ? <PanelMessage>Loading calendar…</PanelMessage>
          : (
            <>
              {data.missing.length ? <NotReadyNote>{`${data.missing.map((option, index) => (index ? KIND_LABELS[option].toLowerCase() : KIND_LABELS[option])).join(' and ')} will show here once they have a table in the database. Follow-ups are live.`}</NotReadyNote> : null}
              <Toolbar>
                <div className="flex items-center gap-2">
                  <button type="button" aria-label="Previous month" onClick={() => show(addMonths(month, -1))} className={stepButton}>‹</button>
                  <button type="button" aria-label="Next month" onClick={() => show(addMonths(month, 1))} className={stepButton}>›</button>
                  <button type="button" onClick={() => show(monthOf(now))} className={stepButton}>Today</button>
                  <h3 data-own-color className="font-display m-0 ml-1 text-xl font-normal text-[var(--ink)]">{monthLabel(month)}</h3>
                </div>
                {kinds.length > 1 ? <div className="lg:ml-auto"><FilterChips label="Show" options={[{ value: 'all' as const, label: 'All' }, ...kinds.map((option) => ({ value: option, label: KIND_LABELS[option] }))]} value={kind} onChange={setKind} /></div> : null}
              </Toolbar>
              <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_19rem]">
                <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)]">
                  <div className="grid grid-cols-7 border-b border-[var(--line)]" aria-hidden="true">{WEEKDAYS.map((name) => <span key={name} className="px-2 py-2 text-[0.7rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">{name}</span>)}</div>
                  <div className="-mb-px -mr-px grid grid-cols-7">
                    {monthDays(month).map((item) => <DayCell key={item} day={item} month={month} today={today} events={days.get(item) ?? []} selected={item === day} onSelect={() => setDay(item)} />)}
                  </div>
                </div>
                <section aria-label="Selected day" className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)]">
                  <h3 data-own-color className="m-0 border-b border-[var(--line)] px-5 py-3 text-sm font-semibold text-[var(--ink)]">{dayLabel(day, now)}</h3>
                  <DayList events={days.get(day) ?? []} onOpen={(event) => navigate(event.to)} />
                </section>
              </div>
              <p className="m-0 text-xs text-[var(--muted)]">
                Shows what is still open. Follow-ups are read up to {CALENDAR_DAYS_AHEAD} days ahead.{data.partial ? ' Some coming up may be missing; the page reads a limited number of contacts.' : ''}
              </p>
            </>
          )}
    </AppPageLayout>
  );
}
