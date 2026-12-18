import type { ReactNode, Ref } from 'react';
import type { AppPage } from '@/auth/pages';

export interface AppTab {
  key: AppPage;
  /** Set when two menu items share one page key (CRM Contacts and Follow-ups both use `people`). */
  id?: string;
  label: string;
  active: boolean;
  badgeCount?: number;
  disabled?: boolean;
  disabledReason?: string;
  onClick: () => void;
  /** Sidebar only: the `id` of the item this one sits under. Shown indented while that item or a sibling is open. */
  parentId?: string;
}

export interface ExportProgress {
  current: number;
  total: number;
  label: string;
}

export interface AppFrameProps {
  shellRef?: Ref<HTMLElement>;
  currentUserLabel: string;
  tabs: AppTab[];
  intakeTabs: AppTab[];
  listingsTabs: AppTab[];
  postPublishTabs: AppTab[];
  inventoryProcessingTabs: AppTab[];
  postEbayTabs: AppTab[];
  businessTabs?: AppTab[];
  utilityTabs: AppTab[];
  exportDisabled: boolean;
  onExportCurrentPage: () => void;
  onExportAllPages: () => void;
  onOpenNotifications: () => void;
  onOpenSettings: () => void;
  onOpenUserManagement: () => void;
  canManageUsers: boolean;
  onLogout: () => void;
  exportProgress: ExportProgress | null;
  exporting: boolean;
  children: ReactNode;
}

export type OpenDropdown = 'intake' | 'listings' | 'inventory-processing' | 'business' | 'utilities' | 'notifications' | 'account' | 'mobile-nav' | null;