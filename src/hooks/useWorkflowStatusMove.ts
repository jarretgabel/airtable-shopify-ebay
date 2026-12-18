import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { ConfirmationRequest } from '@/hooks/useConfirmationDialog';
import { getCurrentUser } from '@/stores/auth/authContextHelpers';
import { useAuthStore } from '@/stores/auth/authStore';
import { resolveUsedGearOperationalPath } from '@/services/usedGearOperationalRouting';
import { USED_GEAR_WORKFLOW_STATUS_FIELD, type UsedGearWorkflowStatus } from '@/services/usedGearWorkflow';
import {
  getSelectableWorkflowStatuses,
  isForwardWorkflowMove,
  isRestrictedWorkflowStatus,
} from '@/services/usedGearWorkflowStatusMove';

interface UseWorkflowStatusMoveOptions {
  recordId: string | null | undefined;
  currentStatus: UsedGearWorkflowStatus | null;
  requestConfirmation: (request: ConfirmationRequest) => Promise<boolean>;
  /** What this stage still lacks; shown as warnings on a forward move, never a block. */
  getForwardWarnings: () => string[];
  /** A reason the move may not happen at all (checked before confirming), or null. */
  getBlocker?: (to: UsedGearWorkflowStatus) => string | null;
  /** Shows a blocker returned by getBlocker. */
  onBlocked?: (message: string) => void;
  /** Saves the form together with the new status; resolves true when the save succeeded. */
  saveWithStatus: (status: UsedGearWorkflowStatus) => Promise<boolean>;
  /** Called instead of navigating when the new status is owned by the page already open. */
  onStayedOnPage?: () => void;
  /** False when the move changes only the status, not the page's other fields. */
  savesPageEdits?: boolean;
}

export function buildWorkflowStatusMoveConfirmation(
  from: UsedGearWorkflowStatus | null,
  to: UsedGearWorkflowStatus,
  forwardWarnings: string[],
  savesPageEdits = true,
): ConfirmationRequest {
  const warnings = isForwardWorkflowMove(from, to) ? forwardWarnings.map((warning) => `Not done yet: ${warning}`) : [];
  const bullets = [
    ...warnings,
    ...(isRestrictedWorkflowStatus(to) ? ['This status is normally set by Shopify, eBay or the sale and shipping steps.'] : []),
  ];
  return {
    title: `Move to ${to}?`,
    message: `${savesPageEdits ? 'This saves your changes and moves' : 'This moves'} the item from ${from ?? 'no status'} to ${to}.`,
    confirmLabel: warnings.length > 0 ? 'Move anyway' : 'Move item',
    cancelLabel: 'Cancel',
    tone: bullets.length > 0 ? 'danger' : 'default',
    bullets: bullets.length > 0 ? bullets : undefined,
  };
}

/** Workflow Status dropdown behaviour shared by the workflow forms: options by role, confirm, save, then go to the owning page. */
export function useWorkflowStatusMove({
  recordId,
  currentStatus,
  requestConfirmation,
  getForwardWarnings,
  getBlocker,
  onBlocked,
  saveWithStatus,
  onStayedOnPage,
  savesPageEdits = true,
}: UseWorkflowStatusMoveOptions) {
  const role = useAuthStore((state) => getCurrentUser(state.users, state.currentUserId)?.role ?? null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const options = useMemo(() => getSelectableWorkflowStatuses(role, currentStatus), [role, currentStatus]);

  const move = useCallback(async (to: UsedGearWorkflowStatus) => {
    if (!recordId || to === currentStatus) return;
    const blocker = getBlocker?.(to);
    if (blocker) {
      onBlocked?.(blocker);
      return;
    }
    const confirmed = await requestConfirmation(buildWorkflowStatusMoveConfirmation(currentStatus, to, getForwardWarnings(), savesPageEdits));
    if (!confirmed || !(await saveWithStatus(to))) return;
    const nextPath = resolveUsedGearOperationalPath(recordId, { [USED_GEAR_WORKFLOW_STATUS_FIELD]: to });
    if (nextPath !== pathname) navigate(nextPath);
    else onStayedOnPage?.();
  }, [recordId, currentStatus, requestConfirmation, getForwardWarnings, getBlocker, onBlocked, saveWithStatus, onStayedOnPage, savesPageEdits, pathname, navigate]);

  return { options, move };
}
