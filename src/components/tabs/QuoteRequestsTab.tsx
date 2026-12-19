import { useLocation, useNavigate } from 'react-router-dom';
import { SecondaryActionButton } from '@/components/app/SecondaryActionButton';
import { WorkflowQueuePageTemplate } from '@/components/app/WorkflowQueuePageTemplate';
import { IntakeQueueList } from '@/components/tabs/ParkingLotTab';
import { UsedGearTrashList } from '@/components/tabs/UsedGearTrashList';

/** URL param for the Trash view of Quote Requests; Trash Review folded in here (#30). */
export const QUOTE_REQUESTS_VIEW_PARAM = 'view';
export const QUOTE_REQUESTS_TRASH_VIEW = 'trash';

const VIEWS = [
  { value: 'review', label: 'Pending Review' },
  { value: QUOTE_REQUESTS_TRASH_VIEW, label: 'Trash' },
] as const;

interface QuoteRequestsTabProps {
  currentUserName: string;
  /** Opens the raw quote form feed; omitted when the user cannot open it. */
  onOpenFormFeed?: () => void;
}

/** Quote requests waiting for review, with rejected ones under the Trash view. Accepted items move to Parking Lot. */
export function QuoteRequestsTab({ currentUserName, onOpenFormFeed }: QuoteRequestsTabProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const view = new URLSearchParams(location.search).get(QUOTE_REQUESTS_VIEW_PARAM) === QUOTE_REQUESTS_TRASH_VIEW ? QUOTE_REQUESTS_TRASH_VIEW : 'review';

  const setView = (nextView: string) => {
    // Each view keeps its own search and sort params, so switching starts the other view fresh.
    const nextSearch = nextView === QUOTE_REQUESTS_TRASH_VIEW ? `?${QUOTE_REQUESTS_VIEW_PARAM}=${QUOTE_REQUESTS_TRASH_VIEW}` : '';
    navigate({ pathname: location.pathname, search: nextSearch }, { replace: true });
  };

  return (
    <WorkflowQueuePageTemplate
      eyebrow="Intake"
      title="Quote Requests"
      actions={(
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Quote Requests view" className="inline-flex h-[42px] shrink-0 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-1">
            {VIEWS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={view === option.value}
                onClick={() => setView(option.value)}
                className={[
                  'rounded-lg px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40',
                  view === option.value ? 'bg-[var(--line)] text-[var(--ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]',
                ].join(' ')}
              >
                {option.label}
              </button>
            ))}
          </div>
          {onOpenFormFeed ? <SecondaryActionButton onClick={onOpenFormFeed}>Raw Form Feed</SecondaryActionButton> : null}
        </div>
      )}
    >
      {view === QUOTE_REQUESTS_TRASH_VIEW
        ? <UsedGearTrashList />
        : <IntakeQueueList currentUserName={currentUserName} stage="pending-review" />}
    </WorkflowQueuePageTemplate>
  );
}
