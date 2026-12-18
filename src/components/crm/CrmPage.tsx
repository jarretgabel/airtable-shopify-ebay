import { useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import type { UserRole } from '@/stores/auth/authTypes';
import { ContactProfilePage } from './ContactProfilePage';
import { ContactsPage } from './ContactsPage';
import { DuplicatesPage } from './DuplicatesPage';
import { FollowUpsPage } from './FollowUpsPage';
import { CRM_MY_DAY_PATH, MyDayPage } from './MyDayPage';
import { ReviewRequestsPage } from './ReviewRequestsPage';
import { SavedRepliesPage } from './SavedRepliesPage';
import { CRM_DUPLICATES_PATH } from './duplicates';
import { CRM_REVIEWS_PATH } from './reviewRequests';
import { CRM_REPLIES_PATH } from './savedReplies';
import { InboxPage } from './InboxPage';
import { PipelinePage } from './PipelinePage';
import { VendorsPage } from './VendorsPage';
import { WantListPage } from './WantListPage';
import { PickupsPage } from './PickupsPage';
import { TradeInsPage } from './TradeInsPage';
import { CRM_WANTS_PATH } from './wantList';
import { CRM_PICKUPS_PATH } from './pickups';
import { CRM_TRADE_INS_PATH } from './tradeIns';
import { parseProfileRef } from './contactProfile';
import { CRM_FOLLOW_UPS_PATH } from './followUpList';
import { CRM_INBOX_PATH } from './inbox';
import { CRM_PIPELINE_PATH } from './pipeline';
import { CRM_VENDORS_PATH } from './vendors';

/** The CRM pages share the Contacts page permission (`people`), so no one's page access changes. */
export function CrmPage({ currentUserRole, currentUserName }: { currentUserRole: UserRole; currentUserName?: string }) {
  const { pathname } = useLocation();
  const path = pathname.replace(/\/+$/, '');
  const profileRef = useMemo(() => parseProfileRef(path), [path]);
  if (path === CRM_FOLLOW_UPS_PATH) return <FollowUpsPage currentUserRole={currentUserRole} />;
  if (path === CRM_MY_DAY_PATH) return <MyDayPage currentUserRole={currentUserRole} currentUserName={currentUserName} />;
  if (path === CRM_DUPLICATES_PATH) return <DuplicatesPage currentUserRole={currentUserRole} />;
  if (path === CRM_REPLIES_PATH) return <SavedRepliesPage currentUserRole={currentUserRole} currentUserName={currentUserName} />;
  if (path === CRM_REVIEWS_PATH) return <ReviewRequestsPage currentUserRole={currentUserRole} currentUserName={currentUserName} />;
  if (path === CRM_PIPELINE_PATH) return <PipelinePage currentUserRole={currentUserRole} />;
  if (path === CRM_INBOX_PATH) return <InboxPage currentUserRole={currentUserRole} currentUserName={currentUserName} />;
  if (path === CRM_WANTS_PATH) return <WantListPage currentUserRole={currentUserRole} currentUserName={currentUserName} />;
  if (path === CRM_PICKUPS_PATH) return <PickupsPage currentUserRole={currentUserRole} />;
  if (path === CRM_TRADE_INS_PATH) return <TradeInsPage currentUserRole={currentUserRole} />;
  if (path === CRM_VENDORS_PATH) return <VendorsPage currentUserRole={currentUserRole} />;
  if (profileRef) return <ContactProfilePage currentUserRole={currentUserRole} profileRef={profileRef} />;
  return <ContactsPage currentUserRole={currentUserRole} />;
}
