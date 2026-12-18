import { useLocation } from 'react-router-dom';
import { SeoTab } from '@/components/SeoTab';
import { ContentPage } from './ContentPage';
import { FactsPage } from './FactsPage';
import { TopicsPage } from './TopicsPage';
import { VisibilityPage } from './VisibilityPage';
import { MARKETING_CONTENT_PATH, MARKETING_FACTS_PATH } from './contentPlan';
import { MARKETING_TOPICS_PATH, MARKETING_VISIBILITY_PATH } from './visibility';

/** The Marketing pages share the SEO page permission (`seo`), so no one's page access changes. /seo itself stays the RAV SEO report. */
export function MarketingPage() {
  const path = useLocation().pathname.replace(/\/+$/, '');
  if (path === MARKETING_VISIBILITY_PATH) return <VisibilityPage />;
  if (path === MARKETING_TOPICS_PATH) return <TopicsPage />;
  if (path === MARKETING_CONTENT_PATH) return <ContentPage />;
  if (path === MARKETING_FACTS_PATH) return <FactsPage />;
  return <SeoTab site="resolutionav" />;
}
