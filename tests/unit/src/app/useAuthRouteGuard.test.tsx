import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useAuthRouteGuard } from '@/app/useAuthRouteGuard';
import type { AppPage } from '@/auth/pages';

function GuardHarness({
  normalizedPath,
  search,
  hash,
  canAccessPage = () => true,
  navigate = vi.fn(),
}: {
  normalizedPath: string;
  search?: string;
  hash?: string;
  canAccessPage?: (tab: AppPage) => boolean;
  navigate?: ReturnType<typeof vi.fn>;
}) {
  useAuthRouteGuard({
    authReady: true,
    currentUser: { id: 'user-1' },
    requiresPasswordChange: false,
    isLoginPath: false,
    isResetPasswordPath: false,
    normalizedPath,
    search,
    hash,
    firstAccessibleTab: 'dashboard',
    canAccessPage,
    navigate,
  });

  return null;
}

describe('useAuthRouteGuard', () => {
  it('allows inventory price editor routes without redirecting away', () => {
    const navigate = vi.fn();

    render(
      <GuardHarness
        normalizedPath="/workflow-hub/price/rec-stale-1"
        canAccessPage={(tab) => tab === 'inventory' || tab === 'dashboard'}
        navigate={navigate}
      />,
    );

    expect(navigate).not.toHaveBeenCalled();
  });

  it('allows the workflow guide route when the user has access', () => {
    const navigate = vi.fn();

    render(
      <GuardHarness
        normalizedPath="/workflow-guide"
        canAccessPage={(tab) => tab === 'workflow-guide' || tab === 'dashboard'}
        navigate={navigate}
      />,
    );

    expect(navigate).not.toHaveBeenCalled();
  });

  it('allows the workflow guide editor route when the user has access', () => {
    const navigate = vi.fn();

    render(
      <GuardHarness
        normalizedPath="/workflow-guide/edit"
        canAccessPage={(tab) => tab === 'workflow-guide' || tab === 'workflow-guide-editor' || tab === 'dashboard'}
        navigate={navigate}
      />,
    );

    expect(navigate).not.toHaveBeenCalled();
  });

  it('allows the post-publish route when the user has access', () => {
    const navigate = vi.fn();

    render(
      <GuardHarness
        normalizedPath="/post-publish"
        canAccessPage={(tab) => tab === 'post-publish' || tab === 'dashboard'}
        navigate={navigate}
      />,
    );

    expect(navigate).not.toHaveBeenCalled();
  });

  it('allows sold-ready listings detail routes when the user has access', () => {
    const navigate = vi.fn();

    render(
      <GuardHarness
        normalizedPath="/sold-ready/rec-sold-1"
        canAccessPage={(tab) => tab === 'post-publish' || tab === 'dashboard'}
        navigate={navigate}
      />,
    );

    expect(navigate).not.toHaveBeenCalled();
  });

  it('allows post-publish detail routes when the user has access', () => {
    const navigate = vi.fn();

    render(
      <GuardHarness
        normalizedPath="/post-publish/rec-post-1"
        canAccessPage={(tab) => tab === 'post-publish' || tab === 'dashboard'}
        navigate={navigate}
      />,
    );

    expect(navigate).not.toHaveBeenCalled();
  });

  it('allows Parking Lot arrival-stage record review routes when the user has access', () => {
    const navigate = vi.fn();

    render(
      <GuardHarness
        normalizedPath="/parking-lot/arrival/rec-lot-two-1"
        canAccessPage={(tab) => tab === 'parking-lot' || tab === 'dashboard'}
        navigate={navigate}
      />,
    );

    expect(navigate).not.toHaveBeenCalled();
  });

  it('allows Parking Lot arrival-stage grouped review routes when the user has access', () => {
    const navigate = vi.fn();

    render(
      <GuardHarness
        normalizedPath="/parking-lot/arrival/group/pickup%3Apickup-100"
        canAccessPage={(tab) => tab === 'parking-lot' || tab === 'dashboard'}
        navigate={navigate}
      />,
    );

    expect(navigate).not.toHaveBeenCalled();
  });

  it('allows grouped trash review routes when the user has access', () => {
    const navigate = vi.fn();

    render(
      <GuardHarness
        normalizedPath="/trash-review/group/trash-set-a"
        canAccessPage={(tab) => tab === 'trash-review' || tab === 'dashboard'}
        navigate={navigate}
      />,
    );

    expect(navigate).not.toHaveBeenCalled();
  });

  it('redirects the old Manual Intake list to the Parking Lot filtered by source', () => {
    const navigate = vi.fn();

    render(<GuardHarness normalizedPath="/manual-intake" navigate={navigate} />);

    expect(navigate).toHaveBeenCalledWith('/parking-lot?workflowParkingLotSource=Manual+Entry', { replace: true });
  });

  it('keeps /quote-requests as the Quote Requests page', () => {
    const navigate = vi.fn();

    render(<GuardHarness normalizedPath="/quote-requests" navigate={navigate} />);

    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    ['/jotform', '/quote-requests?view=trash#used-gear-trash'],
    ['/jotform/rec%201', '/quote-requests/rec%201?view=trash#used-gear-trash'],
  ])('redirects the old %s link and keeps its filters', (path, target) => {
    const navigate = vi.fn();

    render(<GuardHarness normalizedPath={path} search="?view=trash" hash="#used-gear-trash" navigate={navigate} />);

    expect(navigate).toHaveBeenCalledWith(target, { replace: true });
  });

  it.each(['/manual-intake/rec-1', '/quote-requests/rec-1'])('keeps the %s record route', (path) => {
    const navigate = vi.fn();

    render(<GuardHarness normalizedPath={path} navigate={navigate} />);

    expect(navigate).not.toHaveBeenCalled();
  });

  it('allows the create-intake-item route when the user has access', () => {
    const navigate = vi.fn();

    render(
      <GuardHarness
        normalizedPath="/create-intake-item"
        canAccessPage={(tab) => tab === 'create-intake-item' || tab === 'dashboard'}
        navigate={navigate}
      />,
    );

    expect(navigate).not.toHaveBeenCalled();
  });

  it('allows the jotform audit route when the user has access', () => {
    const navigate = vi.fn();

    render(
      <GuardHarness
        normalizedPath="/jotform-audit"
        canAccessPage={(tab) => tab === 'jotform-audit' || tab === 'dashboard'}
        navigate={navigate}
      />,
    );

    expect(navigate).not.toHaveBeenCalled();
  });

  it('keeps the testing route as the queue landing surface', () => {
    const navigate = vi.fn();

    render(
      <GuardHarness
        normalizedPath="/testing"
        canAccessPage={(tab) => tab === 'testing-queue' || tab === 'dashboard'}
        navigate={navigate}
      />,
    );

    expect(navigate).not.toHaveBeenCalled();
  });


  it('sends the old People address to CRM Contacts, keeping a search', () => {
    const navigate = vi.fn();
    render(<GuardHarness normalizedPath="/people" search="?contactSearch=pat" navigate={navigate} />);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/crm/contacts?contactSearch=pat', { replace: true });
  });

  it('sends someone without the CRM away from its pages', () => {
    for (const normalizedPath of ['/crm/leads', '/crm/deals/d1', '/crm/contacts']) {
      const navigate = vi.fn();
      render(<GuardHarness normalizedPath={normalizedPath} canAccessPage={(tab) => tab !== 'people'} navigate={navigate} />);
      expect(navigate).toHaveBeenCalledWith('/dashboard', { replace: true });
    }
  });
});
