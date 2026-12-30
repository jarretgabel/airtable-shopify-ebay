import { render as baseRender, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkflowSnapshotPage } from '@/components/tabs/WorkflowSnapshotPage';
import { getRoleDefaultPages } from '@/auth/roleAccess';
import { useAuthStore } from '@/stores/auth/authStore';
import type { AppUser, UserRole } from '@/stores/auth/authTypes';

const {
  loadUsedGearOperationalRecordContextMock,
} = vi.hoisted(() => ({
  loadUsedGearOperationalRecordContextMock: vi.fn(),
}));

vi.mock('@/services/usedGearQueue', () => ({
  loadUsedGearOperationalRecordContext: loadUsedGearOperationalRecordContextMock,
}));

vi.mock('@/components/approval/ListingApprovalWorkflowSummary', () => ({
  ListingApprovalWorkflowProcessCard: () => <div>Workflow timeline</div>,
  buildListingApprovalWorkflowSummaryData: () => null,
}));

vi.mock('@/components/app/usePageSectionTracking', () => ({
  usePageSectionTracking: () => ({
    activeSectionId: 'overview',
    scrollToSection: vi.fn(),
  }),
}));

vi.mock('@/components/app/MainPageSectionNav', () => ({
  MainPageSectionNav: () => <div>Section nav</div>,
}));

vi.mock('@/services/usedGearWorkflowLifecycle', () => ({
  getUsedGearWorkflowPostPublishSnapshot: () => null,
}));

// The page's Workflow Status control needs a router.
const render = (ui: ReactElement) => baseRender(ui, { wrapper: MemoryRouter });

describe('WorkflowSnapshotPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadUsedGearOperationalRecordContextMock.mockResolvedValue({
      record: {
        id: 'rec-workflow-1',
        createdTime: '2026-05-27T00:00:00.000Z',
        fields: {
          SKU: 'SKU-777',
          Make: 'McIntosh',
          Model: 'MC240',
          'Workflow Status': 'Photography In Progress',
          'Testing Notes': 'Passed bench test.',
          'Testing Cosmetic Notes': 'Minor top-cover wear.',
          'Testing Time': 3600,
          Tested: '2026-05-20',
          'Photography Cosmetic Notes': 'Hero image ready.',
          "Photo'd": '2026-05-21',
          'Additional Items': 'Tube cage',
          Cost: 450,
          'Acquired From': 'Pat Seller',
          'Seller Email': 'pat@example.com',
          Images: [
            { id: 'att-testing', url: 'https://v5.airtableusercontent.com/current/testing-processed.jpg', filename: 'testing-processed.jpg' },
            { id: 'att-photo', url: 'https://v5.airtableusercontent.com/current/photo-processed.jpg', filename: 'photo-processed.jpg' },
          ],
          'Workflow Image Metadata JSON': JSON.stringify([
            {
              attachmentId: 'att-testing',
              url: '/api/media/used-gear-workflow/uc?export=view&id=testing-file',
              filename: 'testing-processed.jpg',
              alt: 'Bench shot',
              sortOrder: 1,
              sourceStage: 'testing',
              includedInListing: true,
            },
            {
              attachmentId: 'att-photo',
              url: '/api/media/used-gear-workflow/uc?export=view&id=photo-file',
              filename: 'photo-processed.jpg',
              alt: 'Hero angle',
              sortOrder: 2,
              sourceStage: 'photos',
              includedInListing: true,
            },
            {
              attachmentId: 'att-airtable-only',
              url: 'https://v5.airtableusercontent.com/image.jpg',
              filename: 'airtable-only.jpg',
              alt: 'Airtable attachment',
              sortOrder: 3,
              sourceStage: 'intake',
              includedInListing: false,
            },
          ]),
        },
      },
      group: null,
    });
  });

  it('renders workflow snapshot scaffolding from operational record context', async () => {
    render(
      <WorkflowSnapshotPage
        recordId="rec-workflow-1"
        onBackToDirectory={vi.fn()}
        onOpenIntake={vi.fn()}
        onOpenTesting={vi.fn()}
        onOpenPhotos={vi.fn()}
        onOpenListings={vi.fn()}
        onOpenPostPublish={vi.fn()}
      />,
    );

    expect(await screen.findByText('Workflow timeline')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'McIntosh MC240 - workflow-1' })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getAllByAltText('testing-processed.jpg').length).toBeGreaterThan(0);
      expect(screen.getAllByAltText('photo-processed.jpg').length).toBeGreaterThan(0);
    });
    // Airtable-only attachments are never shown or requested.
    expect(screen.queryByAltText('airtable-only.jpg')).not.toBeInTheDocument();
  });

  function signInAs(role: UserRole) {
    const user = { id: `u-${role}`, name: role, email: `${role}@example.com`, role, allowedPages: getRoleDefaultPages(role) } as unknown as AppUser;
    useAuthStore.setState({ users: [user], currentUserId: user.id });
  }

  function renderSnapshot() {
    render(
      <WorkflowSnapshotPage
        recordId="rec-workflow-1"
        onBackToDirectory={vi.fn()}
        onOpenIntake={vi.fn()}
        onOpenTesting={vi.fn()}
        onOpenPhotos={vi.fn()}
        onOpenListings={vi.fn()}
        onOpenPostPublish={vi.fn()}
      />,
    );
  }

  it.each(['tester', 'photographer'] as const)('hides Cost and seller contact from a %s', async (role) => {
    signInAs(role);
    renderSnapshot();

    expect(await screen.findByText('Workflow timeline')).toBeInTheDocument();
    expect(screen.getAllByText('SKU').length).toBeGreaterThan(0);
    expect(screen.queryByText('Cost')).not.toBeInTheDocument();
    expect(screen.queryByText('Seller Email')).not.toBeInTheDocument();
    expect(screen.queryByText('pat@example.com')).not.toBeInTheDocument();
    expect(screen.queryByText('Pat Seller')).not.toBeInTheDocument();
  });

  it('shows Cost and seller contact to an admin', async () => {
    signInAs('admin');
    renderSnapshot();

    expect(await screen.findByText('Workflow timeline')).toBeInTheDocument();
    expect(screen.getAllByText('Cost').length).toBeGreaterThan(0);
    expect(screen.getByText('pat@example.com')).toBeInTheDocument();
  });

  it('shows a tester only the stage buttons for pages they can open', async () => {
    signInAs('tester');
    renderSnapshot();

    expect(await screen.findByText('Workflow timeline')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open Testing' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open Intake' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open Photos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open Listings' })).not.toBeInTheDocument();
  });

  it('shows an admin every stage button', async () => {
    signInAs('admin');
    renderSnapshot();

    expect(await screen.findByText('Workflow timeline')).toBeInTheDocument();
    for (const name of ['Open Intake', 'Open Testing', 'Open Photos']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });
});
