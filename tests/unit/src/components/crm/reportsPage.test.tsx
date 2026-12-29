import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ReportsPage } from '@/components/crm/ReportsPage';
import { crmAppApi, dashboardAppApi } from '@/services/app-api';

vi.mock('@/components/crm/useLeads', () => ({ useLeads: () => ({ data: { leads: [] }, failed: false }) }));
vi.mock('@/components/crm/useDeals', () => ({ useDeals: () => ({ data: { ready: true, deals: [] }, failed: false }) }));

it('has the seller report from the old People page', async () => {
  vi.spyOn(crmAppApi, 'listCrmStatusEvents').mockRejectedValue(new Error('not needed'));
  vi.spyOn(dashboardAppApi, 'getSellersSummary').mockResolvedValue({
    totals: { contacts: 3, sellersWithItems: 2, repeatSellers: 1, mailingListOptIns: 1 },
    topSellers: [{ email: 'a@x.com', location: 'NYC', mailingListOptIn: true, itemCount: 2, lastItemDate: '2026-05-01' }],
  } as Awaited<ReturnType<typeof dashboardAppApi.getSellersSummary>>);
  render(<ReportsPage currentUserRole="developer" />);
  fireEvent.click(screen.getByText('Sellers'));
  expect(await screen.findByText('a@x.com')).toBeInTheDocument();
  expect(screen.getByLabelText('Arrived from')).toBeInTheDocument();
});
