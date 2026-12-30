import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ConfirmationModal } from '@/components/app/ConfirmationModal';
import { crmAppApi } from '@/services/app-api';
import type { CrmContactDetail } from '@/services/app-api/crm';
import { formatDay } from './contactDirectory';
import { mailingListLabel } from './contactProfile';
import { useSave } from './useSave';

interface MailingListControlProps {
  contact: CrmContactDetail['contact'];
  name: string;
  /** After it saves. */
  onChange: (onList: boolean) => void;
}

/** Takes a contact off the mailing list, or puts them on. Putting someone on asks first, because they must have agreed to it. */
export function MailingListControl({ contact, name, onChange }: MailingListControlProps) {
  const [confirming, setConfirming] = useState(false);
  const { saving, error, run } = useSave();
  const onList = contact.mailingListOptIn;
  const leftAt = onList ? null : contact.mailingListLeftAt ?? null;
  const hasEmail = Boolean(contact.email || contact.mergedEmails?.length);
  const action = onList ? 'Take off list' : leftAt ? 'Put back on' : 'Add to list';

  const save = (next: boolean) => {
    setConfirming(false);
    void run(async () => {
      await crmAppApi.setCrmMailingList(contact.id, next);
      onChange(next);
    });
  };

  return (
    <>
      <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span role="status">{mailingListLabel(contact)}</span>
        {onList || hasEmail ? (
          <button
            type="button"
            disabled={saving}
            onClick={() => (onList ? save(false) : setConfirming(true))}
            className="text-xs font-semibold text-[var(--accent)] hover:underline disabled:cursor-not-allowed disabled:opacity-45"
          >
            {saving ? 'Saving…' : action}
          </button>
        ) : <span className="text-xs font-normal text-[var(--muted)]">Needs an email first</span>}
      </span>
      {error ? <span role="alert" className="mt-1 block text-xs text-[var(--chip-danger-ink)]">{error}</span> : null}
      {/* In the body, because the page's sticky column would put it behind the sidebar. */}
      {createPortal(
        <ConfirmationModal
          open={confirming}
          title={leftAt ? `Put ${name} back on the mailing list?` : `Add ${name} to the mailing list?`}
          message={`${leftAt ? `They were taken off on ${formatDay(leftAt)}. ` : ''}Only do this if they agreed to get emails from us.`}
          confirmLabel={action}
          onConfirm={() => save(true)}
          onCancel={() => setConfirming(false)}
        />,
        document.body,
      )}
    </>
  );
}
