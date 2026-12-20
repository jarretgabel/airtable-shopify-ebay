import { getUnfinishedListingPhotoReason } from '@shared/workflowImages';
import type { ConfirmationRequest } from '@/hooks/useConfirmationDialog';

export type UnfinishedPhotoAction = 'publish' | 'approve' | 'update';

const ACTION_LABELS: Record<UnfinishedPhotoAction, { verb: string; confirmLabel: string }> = {
  publish: { verb: 'Publishing', confirmLabel: 'Publish anyway' },
  approve: { verb: 'Approving', confirmLabel: 'Approve anyway' },
  update: { verb: 'Updating the live listing', confirmLabel: 'Update anyway' },
};

/** The warning shown before a Shopify or eBay publish or approval that has no finished photo (#50), or null when it has one. */
export function buildUnfinishedListingPhotoConfirmation(
  fields: Record<string, unknown>,
  action: UnfinishedPhotoAction,
  channelLabel: string,
): ConfirmationRequest | null {
  const reason = getUnfinishedListingPhotoReason(fields);
  if (!reason) return null;
  const { verb, confirmLabel } = ACTION_LABELS[action];
  return {
    title: 'No finished photos',
    message: `${verb} to ${channelLabel} now would put this item up without finished photos.`,
    confirmLabel,
    cancelLabel: 'Go back',
    tone: 'danger',
    bullets: [reason, 'Finish the photos in Photography first, or continue if this is intended.'],
  };
}

/** Warn, don't block: resolves true when there is nothing to warn about or the user confirms past the warning. */
export async function confirmUnfinishedListingPhotos(
  fields: Record<string, unknown>,
  action: UnfinishedPhotoAction,
  channelLabel: string,
  requestConfirmation: (request: ConfirmationRequest) => Promise<boolean>,
): Promise<boolean> {
  const request = buildUnfinishedListingPhotoConfirmation(fields, action, channelLabel);
  return request ? requestConfirmation(request) : true;
}
