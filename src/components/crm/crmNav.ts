import type { AppTab } from '@/components/app/appFrameTypes';
import { isCrmPath } from '@/app/sectionPaths';
import { CRM_DUPLICATES_PATH } from './duplicates';
import { CRM_DEALS_PATH, DEAL_VIEWS, dealViewFrom, dealViewPath } from './deals';
import { CRM_CALENDAR_PATH } from './calendar';
import { CRM_SETTINGS_PATH } from './crmSettings';
import { CRM_EMAIL_PATH } from './email';
import { CRM_REPORTS_PATH } from './reports';
import { CRM_FOLLOW_UPS_PATH } from './followUpList';
import { CRM_INBOX_PATH } from './inbox';
import { CRM_LEADS_PATH, LEAD_VIEWS, leadViewFrom, leadViewPath, type LeadCounts } from './leads';
import { CRM_MY_DAY_PATH } from './MyDayPage';
import { CRM_PICKUPS_PATH } from './pickups';
import { CRM_REVIEWS_PATH } from './reviewRequests';
import { CRM_REPLIES_PATH } from './savedReplies';
import { CRM_TRADE_INS_PATH } from './tradeIns';
import { CRM_VENDORS_PATH } from './vendors';
import { CRM_WANTS_PATH } from './wantList';

export interface CrmNavSection {
  id: string;
  title: string | null;
  tabs: AppTab[];
}

interface CrmNavInput {
  /** The Contacts tab (`people` permission); every CRM page rides on it. */
  peopleTab?: AppTab;
  /** The Revenue tab (/sales, `sales` permission), only for those who have it. */
  revenueTab?: AppTab;
  path: string;
  search: string;
  navigate: (to: string) => void;
  dueFollowUps?: number;
  /** Known once the Leads page has loaded. */
  leadCounts?: LeadCounts | null;
}

/** The CRM section's own menu: what Ed works in first, then tools, then the numbers. */
export function buildCrmNav({ peopleTab, revenueTab, path, search, navigate, dueFollowUps, leadCounts }: CrmNavInput): CrmNavSection[] {
  const manage: CrmNavSection = { id: 'manage', title: 'Manage', tabs: revenueTab ? [revenueTab] : [] };
  if (!peopleTab) return manage.tabs.length ? [manage] : [];

  const page = (id: string, label: string, to: string, extra: Partial<AppTab> = {}): AppTab => (
    { ...peopleTab, id, label, badgeCount: undefined, active: peopleTab.active && path === to, onClick: () => navigate(to), ...extra }
  );
  const onLeads = peopleTab.active && path === CRM_LEADS_PATH;
  const onLead = peopleTab.active && path.startsWith(`${CRM_LEADS_PATH}/`);
  const view = leadViewFrom(search);
  const onDeals = peopleTab.active && path === CRM_DEALS_PATH;
  const onDeal = peopleTab.active && path.startsWith(`${CRM_DEALS_PATH}/`);
  const dealView = dealViewFrom(search);

  return [
    {
      id: 'work',
      title: null,
      tabs: [
        page('crm-my-day', 'My day', CRM_MY_DAY_PATH),
        page('crm-inbox', 'Inbox', CRM_INBOX_PATH),
        page('crm-email', 'Email', CRM_EMAIL_PATH, { active: peopleTab.active && (path === CRM_EMAIL_PATH || path.startsWith(`${CRM_EMAIL_PATH}/`)) }),
        // On the list, the open view is the current page; on one lead, Leads itself is.
        page('crm-leads', 'Leads', CRM_LEADS_PATH, { active: onLead }),
        ...LEAD_VIEWS.map(({ value, label }) => page(`crm-leads-${value}`, label, leadViewPath(value), {
          parentId: 'crm-leads', active: onLeads && view === value, badgeCount: leadCounts?.[value] || undefined,
        })),
        page('crm-deals', 'Deals', CRM_DEALS_PATH, { active: onDeal }),
        ...DEAL_VIEWS.map(({ value, label }) => page(`crm-deals-${value}`, label, dealViewPath(value), {
          parentId: 'crm-deals', active: onDeals && dealView === value,
        })),
        page('crm-trade-ins', 'Trade-ins', CRM_TRADE_INS_PATH, { parentId: 'crm-deals' }),
        page('crm-pickups', 'Pickups', CRM_PICKUPS_PATH, { parentId: 'crm-deals' }),
        // Contacts is the page itself: active on the list, the old /people path, duplicates and a contact's profile.
        { ...peopleTab, active: peopleTab.active && (!isCrmPath(path) || path === '/crm/contacts' || path === CRM_DUPLICATES_PATH || path.startsWith('/crm/contacts/')) },
        page('crm-vendors', 'Vendors', CRM_VENDORS_PATH),
      ],
    },
    {
      id: 'tools',
      title: 'Tools',
      tabs: [
        page('crm-calendar', 'Calendar', CRM_CALENDAR_PATH),
        page('crm-follow-ups', 'Follow-ups', CRM_FOLLOW_UPS_PATH, { badgeCount: dueFollowUps || undefined }),
        page('crm-replies', 'Saved replies', CRM_REPLIES_PATH),
        page('crm-wants', 'Want list', CRM_WANTS_PATH),
        page('crm-reviews', 'Reviews', CRM_REVIEWS_PATH),
      ],
    },
    { ...manage, tabs: [page('crm-reports', 'Reports', CRM_REPORTS_PATH), ...manage.tabs, page('crm-settings', 'CRM settings', CRM_SETTINGS_PATH)] },
  ].filter((section) => section.tabs.length > 0);
}

const isView = (tab: AppTab): boolean => /^crm-(?:leads|deals)-/.test(tab.id ?? '');

/** Every CRM page once, without the Leads and Deals views, for the main menu's badge and ⌘K. */
export function crmPages(sections: CrmNavSection[]): AppTab[] {
  const tabs = sections.flatMap((section) => section.tabs);
  const viewParent = tabs.find((tab) => isView(tab) && tab.active)?.parentId;
  return tabs.filter((tab) => !isView(tab)).map((tab) => (tab.id === viewParent && viewParent ? { ...tab, active: true } : tab));
}

export function isInCrm(sections: CrmNavSection[]): boolean {
  return sections.some((section) => section.tabs.some((tab) => tab.active));
}
