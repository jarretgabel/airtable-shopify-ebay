import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ConfirmationModal } from '@/components/app/ConfirmationModal';
import { crmAppApi } from '@/services/app-api';
import { AppApiHttpError } from '@/services/app-api/errors';

interface DeleteContactControlProps {
  contactId: string;
  name: string;
  onMailingList: boolean;
  onDeleted: () => void;
}

/** Deletes a contact made by mistake. The server refuses when anything else belongs to them, and this shows why. */
export function DeleteContactControl({ contactId, name, onMailingList, onDeleted }: DeleteContactControlProps) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setConfirming(false);
    setDeleting(true);
    setError(null);
    try {
      await crmAppApi.deleteCrmContact(contactId);
      onDeleted();
    } catch (caught) {
      const refused = caught instanceof AppApiHttpError && caught.statusCode === 409;
      setError(refused ? `${caught.message}.` : `Could not delete (${caught instanceof Error ? caught.message : 'unknown error'}).`);
      setDeleting(false);
    }
  };

  return (
    <div className="px-5">
      <button
        type="button"
        disabled={deleting}
        onClick={() => setConfirming(true)}
        className="text-xs font-semibold text-[var(--chip-danger-ink)] hover:underline disabled:cursor-not-allowed disabled:opacity-45"
      >
        {deleting ? 'Deleting…' : 'Delete contact'}
      </button>
      {error ? <p role="alert" className="m-0 mt-1 text-xs text-[var(--chip-danger-ink)]">{error}</p> : null}
      {/* In the body, because the page's sticky column would put it behind the sidebar. */}
      {createPortal(
        <ConfirmationModal
          open={confirming}
          tone="danger"
          title={`Delete ${name}?`}
          message={`Only for contacts made by mistake. This can't be undone.${onMailingList ? ' They also come off the mailing list, but a new quote request can put them back.' : ''}`}
          confirmLabel="Delete"
          onConfirm={() => void remove()}
          onCancel={() => setConfirming(false)}
        />,
        document.body,
      )}
    </div>
  );
}
