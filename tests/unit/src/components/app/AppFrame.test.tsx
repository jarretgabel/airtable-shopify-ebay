import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppFrame } from '@/components/app/AppFrame';
import type { AppTab } from '@/components/app/appFrameTypes';
import { getCrmDueFollowUps } from '@/services/app-api/dashboard';

vi.mock('@/services/app-api/dashboard', () => ({ getCrmDueFollowUps: vi.fn(async () => []) }));

const revenue: AppTab = { key: 'sales', label: 'Revenue', active: true, onClick: vi.fn() };
const contacts: AppTab = { key: 'people', label: 'Contacts', active: false, onClick: vi.fn() };

function renderFrame(businessTabs: AppTab[]) {
  render(
    <MemoryRouter initialEntries={['/sales']}>
      <AppFrame
        currentUserLabel="Test user"
        tabs={[]} intakeTabs={[]} listingsTabs={[]} postPublishTabs={[]} inventoryProcessingTabs={[]} postEbayTabs={[]} utilityTabs={[]}
        businessTabs={businessTabs}
        exportDisabled={false} canManageUsers={false} exportProgress={null} exporting={false}
        onExportCurrentPage={vi.fn()} onExportAllPages={vi.fn()} onOpenNotifications={vi.fn()} onOpenSettings={vi.fn()} onOpenUserManagement={vi.fn()} onLogout={vi.fn()}
      >
        <p>Page</p>
      </AppFrame>
    </MemoryRouter>,
  );
}

describe('AppFrame CRM access', () => {
  beforeEach(() => {
    vi.mocked(getCrmDueFollowUps).mockClear();
    window.localStorage.clear();
  });

  it('shows Revenue under Business, with no CRM menu or CRM request, to someone without the CRM', () => {
    renderFrame([revenue]);
    expect(screen.getByRole('button', { name: /Business/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /CRM/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /All of Signal Path/ })).not.toBeInTheDocument();
    expect(getCrmDueFollowUps).not.toHaveBeenCalled();
  });

  it('keeps the CRM menu for someone who has it', () => {
    renderFrame([revenue, contacts]);
    expect(screen.getByRole('button', { name: 'CRM' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Business/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leads' })).toBeInTheDocument();
  });
});
