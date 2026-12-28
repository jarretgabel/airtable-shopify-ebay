import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppSidebar } from '@/components/app/AppSidebar';
import type { AppTab } from '@/components/app/appFrameTypes';

function tab(key: AppTab['key'], label: string, extra: Partial<AppTab> = {}): AppTab {
  return { key, label, active: false, onClick: vi.fn(), ...extra };
}

function renderSidebar(props: Partial<Parameters<typeof AppSidebar>[0]> = {}) {
  const dashboard = tab('dashboard', 'Dashboard', { active: true });
  const jotform = tab('jotform', 'JotForm');
  const issues = tab('issues', 'Issues', { badgeCount: 2 });
  render(
    <AppSidebar
      groups={[
        { id: 'main', title: 'Main', tabs: [dashboard] },
        { id: 'intake', title: 'Intake', tabs: [jotform] },
        { id: 'utilities', title: 'Utilities', tabs: [issues] },
      ]}
      collapsed={false}
      mobileOpen={false}
      exportDisabled={false}
      onToggleCollapsed={vi.fn()}
      onCloseMobile={vi.fn()}
      onExportCurrentPage={vi.fn()}
      onExportAllPages={vi.fn()}
      currentUserLabel="Dana Doe · admin"
      canManageUsers
      onOpenNotifications={vi.fn()}
      onOpenSettings={vi.fn()}
      onOpenUserManagement={vi.fn()}
      onLogout={vi.fn()}
      {...props}
    />,
  );
  return { dashboard, jotform, issues };
}

describe('AppSidebar', () => {
  it('closes the mobile menu from its close button', () => {
    const onCloseMobile = vi.fn();
    renderSidebar({ mobileOpen: true, onCloseMobile });
    fireEvent.click(screen.getByRole('button', { name: 'Close navigation menu' }));
    expect(onCloseMobile).toHaveBeenCalledTimes(1);
  });

  it('shows main tabs, collapses other groups until opened, and navigates', () => {
    const { jotform } = renderSidebar();
    expect(screen.getByRole('button', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('button', { name: 'JotForm' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Intake/ }));
    fireEvent.click(screen.getByRole('button', { name: 'JotForm' }));
    expect(jotform.onClick).toHaveBeenCalled();
  });

  it('shows a group badge while the group is closed', () => {
    renderSidebar();
    expect(screen.getByRole('button', { name: /Utilities/ })).toHaveTextContent('2');
  });

  it('collapses to an icon rail with one icon per group and a flyout of pages', () => {
    const onToggleCollapsed = vi.fn();
    const { jotform } = renderSidebar({ collapsed: true, onToggleCollapsed });
    expect(screen.getByRole('button', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'JotForm' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Intake' }));
    fireEvent.click(screen.getByRole('button', { name: 'JotForm' }));
    expect(jotform.onClick).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    expect(onToggleCollapsed).toHaveBeenCalled();
  });

  it('goes to a section that has its own menu instead of unfolding it, and names the icons beside it', () => {
    const onOpen = vi.fn();
    const groups = [
      { id: 'main', title: 'Main', tabs: [tab('dashboard', 'Dashboard')] },
      { id: 'crm', title: 'CRM', tabs: [tab('people', 'Contacts', { active: true })], onOpen },
    ];
    renderSidebar({ groups, strip: true });
    expect(screen.queryByRole('button', { name: 'Contacts' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'CRM' })).toHaveTextContent('CRM');
    fireEvent.click(screen.getByRole('button', { name: 'CRM' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
