import { useCallback, useState } from 'react';
import { sendUsedGearRecordsToTrash } from '@/services/usedGearBulkTrash';

interface UseParkingLotBulkTrashOptions {
  selectedIds: ReadonlySet<string>;
  /** Called with the rows that reached Trash, so the list and selection can drop them. */
  onTrashed: (recordIds: string[]) => void;
}

export interface ParkingLotBulkTrash {
  dialogOpen: boolean;
  saving: boolean;
  error: string | null;
  notice: string | null;
  open: () => void;
  close: () => void;
  confirm: (reason: string) => Promise<void>;
  dismissNotice: () => void;
}

function itemCount(count: number): string {
  return count === 1 ? '1 item' : `${count} items`;
}

/** Runs the bulk Send to Trash flow for the selected Parking Lot rows. */
export function useParkingLotBulkTrash({ selectedIds, onTrashed }: UseParkingLotBulkTrashOptions): ParkingLotBulkTrash {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const open = useCallback(() => {
    setError(null);
    setNotice(null);
    setDialogOpen(true);
  }, []);

  const close = useCallback(() => setDialogOpen(false), []);

  const confirm = useCallback(async (reason: string) => {
    setSaving(true);
    setError(null);
    try {
      const { trashedIds, failed } = await sendUsedGearRecordsToTrash([...selectedIds], reason);
      if (trashedIds.length > 0) onTrashed(trashedIds);

      if (failed.length === 0) {
        setDialogOpen(false);
        setNotice(`Sent ${itemCount(trashedIds.length)} to Trash Review.`);
      } else {
        // Keep the dialog open: the failed rows stay selected so the user can retry them.
        const sent = trashedIds.length > 0 ? `Sent ${itemCount(trashedIds.length)} to Trash. ` : '';
        setError(`${sent}${itemCount(failed.length)} could not be sent: ${failed[0]!.message}`);
      }
    } catch (trashError) {
      setError(trashError instanceof Error ? trashError.message : 'Unable to send the selected items to Trash.');
    } finally {
      setSaving(false);
    }
  }, [onTrashed, selectedIds]);

  return {
    dialogOpen,
    saving,
    error,
    notice,
    open,
    close,
    confirm,
    dismissNotice: () => setNotice(null),
  };
}
