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
  /** Saves the form together with the new status; resolves true when the save succeeded. */
  saveWithStatus: (status: UsedGearWorkflowStatus) => Promise<boolean>;
}

export function buildWorkflowStatusMoveConfirmation(
  from: UsedGearWorkflowStatus | null,
  to: UsedGearWorkflowStatus,
  forwardWarnings: string[],
): ConfirmationRequest {
  const warnings = isForwardWorkflowMove(from, to) ? forwardWarnings.map((warning) => `Not done yet: ${warning}`) : [];
  const bullets = [
    ...warnings,
    ...(isRestrictedWorkflowStatus(to) ? ['This status is normally set by Shopify, eBay or the sale and shipping steps.'] : []),
  ];
  return {
    title: `Move to ${to}?`,
    message: `This saves your changes and moves the item from ${from ?? 'no status'} to ${to}.`,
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
  saveWithStatus,
}: UseWorkflowStatusMoveOptions) {
  const role = useAuthStore((state) => getCurrentUser(state.users, state.currentUserId)?.role ?? null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const options = useMemo(() => getSelectableWorkflowStatuses(role, currentStatus), [role, currentStatus]);

  const move = useCallback(async (to: UsedGearWorkflowStatus) => {
    if (!recordId || to === currentStatus) return;
    const confirmed = await requestConfirmation(buildWorkflowStatusMoveConfirmation(currentStatus, to, getForwardWarnings()));
    if (!confirmed || !(await saveWithStatus(to))) return;
    const nextPath = resolveUsedGearOperationalPath(recordId, { [USED_GEAR_WORKFLOW_STATUS_FIELD]: to });
    if (nextPath !== pathname) navigate(nextPath);
  }, [recordId, currentStatus, requestConfirmation, getForwardWarnings, saveWithStatus, pathname, navigate]);

  return { options, move };
}
