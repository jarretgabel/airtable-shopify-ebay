import type { ReactNode } from 'react';
import { useNotificationStore, type NotificationTone } from '@/stores/notificationStore';

const toneClassMap: Record<NotificationTone, string> = {
  info: 'border-[var(--chip-info-border)] bg-[var(--chip-info-bg)] text-[var(--chip-info-ink)]',
  success: 'border-[var(--chip-success-border)] bg-[var(--chip-success-bg)] text-[var(--chip-success-ink)]',
  warning: 'border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] text-[var(--chip-warning-ink)]',
  error: 'border-[var(--chip-danger-border)] bg-[var(--chip-danger-bg)] text-[var(--chip-danger-ink)]',
};

function NotificationCard({
  id,
  tone,
  title,
  message,
  actionLabel,
  onAction,
  dismissible,
}: {
  id: string;
  tone: NotificationTone;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  dismissible: boolean;
}): ReactNode {
  const dismiss = useNotificationStore((state) => state.dismiss);

  function handleAction() {
    onAction?.();
    dismiss(id);
  }

  return (
    <article className={`rounded-xl border px-4 py-3 shadow-[0_10px_24px_rgba(2,6,23,0.26)] ${toneClassMap[tone]}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[0.82rem] font-extrabold uppercase tracking-[0.07em]">{title}</p>
          <p className="mt-1 text-[0.84rem] leading-relaxed text-[var(--ink)]">{message}</p>
        </div>

        {dismissible && (
          <button
            type="button"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--line)] text-sm font-bold text-[var(--muted)] transition hover:bg-white/10 hover:text-[var(--ink)]"
            onClick={() => dismiss(id)}
            aria-label="Dismiss notification"
          >
            ×
          </button>
        )}
      </div>

      {actionLabel && onAction && (
        <div className="mt-3">
          <button
            type="button"
            onClick={handleAction}
            className="inline-flex items-center rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-[0.78rem] font-bold uppercase tracking-[0.05em] text-[var(--ink)] transition hover:bg-white/18"
          >
            {actionLabel}
          </button>
        </div>
      )}
    </article>
  );
}

export function AppNotifications(): ReactNode {
  const notifications = useNotificationStore((state) => state.notifications);
  const visibleNotifications = notifications.slice(0, 4);

  return (
    <div
      className="pointer-events-none fixed right-3 top-20 z-[80] w-[min(420px,calc(100vw-1.5rem))] space-y-2 sm:right-4 sm:top-24"
      aria-live="polite"
      aria-label="Action notifications"
    >
      {visibleNotifications.map((notification) => (
        <div key={notification.id} className="pointer-events-auto">
          <NotificationCard
            id={notification.id}
            tone={notification.tone}
            title={notification.title}
            message={notification.message}
            actionLabel={notification.actionLabel}
            onAction={notification.onAction}
            dismissible={notification.dismissible}
          />
        </div>
      ))}
    </div>
  );
}
