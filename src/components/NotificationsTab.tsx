import { useMemo, useState } from 'react';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { PageTitleHeader } from '@/components/app/PageTitleHeader';
import { QueueSearchToolbar } from '@/components/app/QueueSearchToolbar';
import { useNotificationStore, type NotificationTone } from '@/stores/notificationStore';

const toneLabelMap: Record<NotificationTone, string> = {
  info: 'Info',
  success: 'Success',
  warning: 'Warning',
  error: 'Error',
};



function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function dayLabel(timestamp: number, now = new Date()): string {
  const day = new Date(timestamp);
  const startOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(day)) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return day.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

/** Signal Path: each tone gets a small icon tile instead of a loud chip. */
const toneIconClassMap: Record<NotificationTone, string> = {
  info: 'bg-[var(--accent-soft-bg)] text-[var(--accent)]',
  success: 'bg-[var(--chip-success-bg)] text-[var(--chip-success-ink)]',
  warning: 'bg-[var(--chip-warning-bg)] text-[var(--chip-warning-ink)]',
  error: 'bg-[var(--chip-danger-bg)] text-[var(--chip-danger-ink)]',
};

const toneIconPath: Record<NotificationTone, string> = {
  info: 'M12 8h.01M11 12h1v5h1',
  success: 'M5 12.5l4.5 4.5L19 7.5',
  warning: 'M12 9v4M12 17h.01M10.3 4.3 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z',
  error: 'M12 8v5M12 16.5h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
};

function ToneIcon({ tone }: { tone: NotificationTone }) {
  return (
    <span className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${toneIconClassMap[tone]}`} title={toneLabelMap[tone]}>
      <svg viewBox="0 0 24 24" className="h-[1.05rem] w-[1.05rem]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {tone === 'info' ? <circle cx="12" cy="12" r="9" /> : null}
        <path d={toneIconPath[tone]} />
      </svg>
      <span className="sr-only">{toneLabelMap[tone]}</span>
    </span>
  );
}

type NotificationStatusFilter = 'all' | 'unread' | 'seen';
type NotificationSort = 'newest' | 'oldest' | 'unread-first' | 'tone';

const tonePriority: Record<NotificationTone, number> = {
  error: 0,
  warning: 1,
  info: 2,
  success: 3,
};

function ResetIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4">
      <path d="M16.25 5.833V10h-4.167" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15.26 11.667a5.833 5.833 0 1 1 .397-4.962L16.25 10" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const compactIconButtonClassName = 'inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--bg)] text-[var(--muted)] shadow-[0_4px_14px_rgba(17,32,49,0.04)] transition hover:-translate-y-0.5 hover:border-[var(--accent)] hover:bg-[var(--line)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-50';

export function NotificationsTab() {
  const notifications = useNotificationStore((state) => state.notifications);
  const markSeen = useNotificationStore((state) => state.markSeen);
  const markAllSeen = useNotificationStore((state) => state.markAllSeen);
  const dismiss = useNotificationStore((state) => state.dismiss);
  const clear = useNotificationStore((state) => state.clear);
  const [search, setSearch] = useState('');
  const [toneFilter, setToneFilter] = useState<'all' | NotificationTone>('all');
  const [statusFilter, setStatusFilter] = useState<NotificationStatusFilter>('all');
  const [sortBy, setSortBy] = useState<NotificationSort>('newest');
  const unreadCount = notifications.filter((notification) => !notification.seen).length;
  const hasActiveControls = search.trim().length > 0 || toneFilter !== 'all' || statusFilter !== 'all' || sortBy !== 'newest';

  const filteredNotifications = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return notifications
      .filter((notification) => {
        if (toneFilter !== 'all' && notification.tone !== toneFilter) return false;
        if (statusFilter === 'unread' && notification.seen) return false;
        if (statusFilter === 'seen' && !notification.seen) return false;

        if (!normalizedSearch) return true;
        const searchable = [
          notification.title,
          notification.message,
          notification.key,
          toneLabelMap[notification.tone],
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        return searchable.includes(normalizedSearch);
      })
      .sort((a, b) => {
        if (sortBy === 'oldest') return a.createdAt - b.createdAt;
        if (sortBy === 'unread-first') {
          if (a.seen === b.seen) return b.createdAt - a.createdAt;
          return a.seen ? 1 : -1;
        }
        if (sortBy === 'tone') {
          const toneDelta = tonePriority[a.tone] - tonePriority[b.tone];
          if (toneDelta !== 0) return toneDelta;
          return b.createdAt - a.createdAt;
        }
        return b.createdAt - a.createdAt;
      });
  }, [notifications, search, sortBy, statusFilter, toneFilter]);

  const groupedNotifications = useMemo(() => {
    const groups = new Map<string, typeof filteredNotifications>();
    for (const notification of filteredNotifications) {
      const label = dayLabel(notification.createdAt);
      groups.set(label, [...(groups.get(label) ?? []), notification]);
    }
    return [...groups.entries()];
  }, [filteredNotifications]);

  function resetControls(): void {
    setSearch('');
    setToneFilter('all');
    setStatusFilter('all');
    setSortBy('newest');
  }

  return (
    <AppPageLayout>
      <PageTitleHeader
        eyebrow="User"
        title="Notifications"
        actions={(
          <>
            <button
              type="button"
              onClick={markAllSeen}
              disabled={unreadCount === 0}
              className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3.5 py-2 text-sm font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Mark all seen
            </button>
            <button
              type="button"
              onClick={clear}
              disabled={notifications.length === 0}
              className="rounded-lg px-3.5 py-2 text-sm font-semibold text-[var(--muted)] transition hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Clear all
            </button>
          </>
        )}
      />
      <p className="-mt-2 mb-5 text-sm text-[var(--muted)]">
        <strong className="text-[var(--ink)]">{unreadCount}</strong> unread · {notifications.length} total
      </p>

      <section>
        <QueueSearchToolbar
          className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3"
          searchAriaLabel="Search notifications"
          searchPlaceholder="Search title, message, or key"
          searchValue={search}
          onSearchChange={setSearch}
          sortAriaLabel="Sort notifications"
          sortValue={sortBy}
          sortOptions={[
            { value: 'newest', label: 'Newest first' },
            { value: 'oldest', label: 'Oldest first' },
            { value: 'unread-first', label: 'Unread first' },
            { value: 'tone', label: 'Tone priority' },
          ]}
          onSortChange={(value) => setSortBy(value as NotificationSort)}
          filters={[
            {
              ariaLabel: 'Filter by notification tone',
              value: toneFilter,
              onChange: (value) => setToneFilter(value as 'all' | NotificationTone),
              options: [
                { value: 'all', label: 'All tones' },
                { value: 'info', label: 'Info' },
                { value: 'success', label: 'Success' },
                { value: 'warning', label: 'Warning' },
                { value: 'error', label: 'Error' },
              ],
            },
            {
              ariaLabel: 'Filter by read status',
              value: statusFilter,
              onChange: (value) => setStatusFilter(value as NotificationStatusFilter),
              options: [
                { value: 'all', label: 'All status' },
                { value: 'unread', label: 'Unread' },
                { value: 'seen', label: 'Seen' },
              ],
            },
          ]}
          compactFilters
          actions={(
            <button
              type="button"
              onClick={resetControls}
              disabled={!hasActiveControls}
              className={compactIconButtonClassName}
              aria-label="Reset notification search and filters"
              title="Reset"
            >
              <ResetIcon />
            </button>
          )}
        />

        {filteredNotifications.length === 0 ? (
          <p className="mt-5 rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-[0.9rem] text-[var(--muted)]">
            {notifications.length === 0 ? 'No active notifications right now.' : 'No notifications match your current search and filters.'}
          </p>
        ) : (
          <div className="mt-5 space-y-6">
            {groupedNotifications.map(([label, items]) => (
              <div key={label}>
                <h3 className="mb-2 text-[0.72rem] font-bold uppercase tracking-[0.16em]">{label}</h3>
                <ul className="m-0 list-none divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-0">
                  {items.map((notification) => (
                    <li
                      key={notification.id}
                      className={`group relative flex gap-4 px-5 py-4 transition-colors hover:bg-[var(--panel-soft)] ${notification.seen ? '' : 'bg-[linear-gradient(90deg,rgba(200,148,100,0.07),transparent_40%)]'}`}
                    >
                      {!notification.seen ? <span className="absolute inset-y-3 left-0 w-[3px] rounded-r-full bg-[var(--accent)]" aria-hidden="true" /> : null}
                      <ToneIcon tone={notification.tone} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                          <h4 data-own-color className={`m-0 text-[0.95rem] ${notification.seen ? 'font-medium text-[var(--muted)]' : 'font-bold text-[var(--ink)]'}`}>
                            {notification.title}
                            {!notification.seen ? <span className="sr-only"> (unread)</span> : null}
                          </h4>
                          <span className="text-[0.75rem] text-[var(--muted)]">{formatTime(notification.createdAt)}</span>
                          {notification.key ? <span className="truncate font-mono text-[0.68rem] text-[var(--muted)] opacity-60" title="Notification key">{notification.key}</span> : null}
                        </div>
                        <p className="m-0 mt-1 text-[0.86rem] leading-relaxed text-[var(--muted)]">{notification.message}</p>
                        {notification.actionLabel && notification.onAction ? (
                          <button
                            type="button"
                            onClick={() => {
                              markSeen(notification.id);
                              notification.onAction?.();
                              dismiss(notification.id);
                            }}
                            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[0.8rem] font-semibold text-[var(--accent-ink)] transition hover:brightness-110"
                          >
                            {notification.actionLabel}
                            <span aria-hidden="true">→</span>
                          </button>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-start gap-1">
                      {!notification.seen ? (
                        <button
                          type="button"
                          onClick={() => markSeen(notification.id)}
                          className="h-8 rounded-lg px-2.5 text-[0.78rem] font-semibold text-[var(--muted)] transition hover:bg-[var(--line)] hover:text-[var(--ink)]"
                        >
                          Mark seen
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => dismiss(notification.id)}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-lg text-[var(--muted)] opacity-60 transition hover:bg-[var(--line)] hover:text-[var(--ink)] hover:opacity-100 group-hover:opacity-100"
                        aria-label="Dismiss notification"
                        title="Dismiss"
                      >
                        ×
                      </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </AppPageLayout>
  );
}
