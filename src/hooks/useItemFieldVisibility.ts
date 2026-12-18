import { useCallback } from 'react';
import { canViewFinance, FINANCE_ONLY_ITEM_FIELDS } from '@/auth/roleAccess';
import { getCurrentUser } from '@/stores/auth/authContextHelpers';
import { useAuthStore } from '@/stores/auth/authStore';

/** Whether the signed-in user may see an item field; Cost and seller contact are finance-only. */
export function useItemFieldVisibility(): (fieldName: string) => boolean {
  const role = useAuthStore((state) => getCurrentUser(state.users, state.currentUserId)?.role ?? null);
  const finance = role !== null && canViewFinance(role);
  return useCallback((fieldName: string) => finance || !FINANCE_ONLY_ITEM_FIELDS.includes(fieldName), [finance]);
}
