import { useCallback } from 'react';
import type { AppPage } from '@/auth/pages';
import { canUserAccessPage, getCurrentUser } from '@/stores/auth/authContextHelpers';
import { useAuthStore } from '@/stores/auth/authStore';

/** Whether the signed-in user may open a page; re-renders when the signed-in user changes. */
export function usePageAccess(): (page: AppPage) => boolean {
  const currentUser = useAuthStore((state) => getCurrentUser(state.users, state.currentUserId));
  return useCallback((page: AppPage) => canUserAccessPage(currentUser, page), [currentUser]);
}
