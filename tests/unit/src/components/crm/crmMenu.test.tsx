import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AppTab } from '@/components/app/appFrameTypes';
import { CrmMenu } from '@/components/crm/CrmMenu';
import { buildCrmNav, crmPages, isInCrm } from '@/components/crm/crmNav';

const contacts = (active: boolean): AppTab => ({ key: 'crm', label: 'Contacts', active, onClick: vi.fn() });
const revenue: AppTab = { key: 'sales', label: 'Revenue', active: false, onClick: vi.fn() };
const nav = (path: string, search = '', navigate = vi.fn()) => buildCrmNav({ contactsTab: contacts(true), revenueTab: revenue, path, search, navigate });
const activeIds = (sections: ReturnType<typeof nav>) => sections.flatMap((section) => section.tabs).filter((tab) => tab.active).map((tab) => tab.id ?? tab.key);

describe('CRM menu', () => {
  it('marks exactly one page as current', () => {
    expect(activeIds(nav('/crm/leads'))).toEqual(['crm-leads-open']);
    expect(activeIds(nav('/crm/leads', '?view=due'))).toEqual(['crm-leads-due']);
    expect(activeIds(nav('/crm/leads/sub-1'))).toEqual(['crm-leads']);
    expect(activeIds(nav('/crm/deals', '?view=closed'))).toEqual(['crm-deals-closed']);
    expect(activeIds(nav('/crm/deals/d1'))).toEqual(['crm-deals']);
    expect(activeIds(nav('/crm/contacts/c1'))).toEqual(['crm']);
    expect(activeIds(nav('/crm/pickups'))).toEqual(['crm-pickups']);
    expect(activeIds(nav('/crm/email/t1'))).toEqual(['crm-email']);
    expect(activeIds(nav('/crm/calendar'))).toEqual(['crm-calendar']);
    expect(activeIds(nav('/crm/reports'))).toEqual(['crm-reports']);
    expect(activeIds(nav('/crm/settings'))).toEqual(['crm-settings']);
  });

  it('knows when someone is in the CRM, and leaves the lead views out of the main menu', () => {
    expect(isInCrm(nav('/crm/leads'))).toBe(true);
    expect(isInCrm(buildCrmNav({ contactsTab: contacts(false), revenueTab: revenue, path: '/workflow-hub', search: '', navigate: vi.fn() }))).toBe(false);
    const pages = crmPages(nav('/crm/leads'));
    expect(pages.filter((tab) => tab.id?.startsWith('crm-leads')).map((tab) => [tab.id, tab.active])).toEqual([['crm-leads', true]]);
    expect(crmPages(nav('/crm/deals')).filter((tab) => tab.active).map((tab) => tab.id)).toEqual(['crm-deals']);
    expect(pages.map((tab) => tab.id)).toEqual(expect.arrayContaining(['crm-trade-ins', 'crm-pickups']));
  });

  it('shows only Revenue to someone without the Contacts permission', () => {
    const sections = buildCrmNav({ revenueTab: revenue, path: '/sales', search: '', navigate: vi.fn() });
    expect(crmPages(sections).map((tab) => tab.label)).toEqual(['Revenue']);
    expect(buildCrmNav({ path: '/', search: '', navigate: vi.fn() })).toEqual([]);
  });

  it('never adds the overlapping lead views up on a folded Leads row', () => {
    const sections = buildCrmNav({
      contactsTab: contacts(true), path: '/crm/deals', search: '', navigate: vi.fn(), leadCounts: { open: 40, new: 5, reply: 0, due: 2, cold: 0, junk: 0, deal: 0, unqualified: 3 },
    });
    render(<CrmMenu sections={sections} mobileOpen={false} onCloseMobile={vi.fn()} onShowMain={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Leads' })).toBeInTheDocument();
    expect(screen.queryByText('50')).not.toBeInTheDocument();
  });

  it('opens a page, and goes back to the main menu on a phone', () => {
    const navigate = vi.fn();
    const onShowMain = vi.fn();
    const onCloseMobile = vi.fn();
    render(<CrmMenu sections={nav('/crm/leads', '', navigate)} mobileOpen onCloseMobile={onCloseMobile} onShowMain={onShowMain} />);
    expect(screen.getByRole('button', { name: 'All open' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(screen.getByRole('button', { name: 'Follow-up due' }));
    expect(navigate).toHaveBeenCalledWith('/crm/leads?view=due');
    expect(onCloseMobile).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /All of Signal Path/ }));
    expect(onShowMain).toHaveBeenCalled();
  });
});
