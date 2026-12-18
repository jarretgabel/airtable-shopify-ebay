import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  createConfiguredRecordMock,
  getConfiguredRecordsMock,
  updateConfiguredRecordMock,
} = vi.hoisted(() => ({
  createConfiguredRecordMock: vi.fn(),
  getConfiguredRecordsMock: vi.fn(),
  updateConfiguredRecordMock: vi.fn(),
}));

vi.mock('@/services/app-api/airtable', () => ({
  createConfiguredRecord: createConfiguredRecordMock,
  getConfiguredRecords: getConfiguredRecordsMock,
  updateConfiguredRecord: updateConfiguredRecordMock,
}));

import {
  createNotificationPreferencesForRole,
  createDefaultRoleWorkflowNotificationDefaults,
  loadRoleWorkflowNotificationDefaults,
  normalizeNotificationPreferencesForRole,
  setRoleWorkflowNotificationDefaults,
  syncRoleWorkflowNotificationDefaultsFromAirtable,
  updateStoredRoleWorkflowNotificationDefault,
} from '@/services/roleNotificationDefaults';

describe('roleNotificationDefaults', () => {
  beforeEach(() => {
    createConfiguredRecordMock.mockReset();
    getConfiguredRecordsMock.mockReset();
    updateConfiguredRecordMock.mockReset();
    setRoleWorkflowNotificationDefaults(createDefaultRoleWorkflowNotificationDefaults());
  });

  it('falls back to the built-in role defaults when storage is empty', () => {
    expect(loadRoleWorkflowNotificationDefaults()).toEqual(createDefaultRoleWorkflowNotificationDefaults());
  });

  it('includes owner defaults alongside the other roles', () => {
    expect(loadRoleWorkflowNotificationDefaults().owner).toEqual({
      pendingReview: true,
      processing: true,
      testing: true,
      photography: true,
      preListingReview: true,
    });
  });

  it('no longer keeps defaults for the retired processor role', () => {
    expect(loadRoleWorkflowNotificationDefaults()).not.toHaveProperty('processor');
  });

  it('allows tester users to opt into extra alerts without changing role defaults', () => {
    expect(normalizeNotificationPreferencesForRole('tester', {
      workflowEvents: {
        pendingReview: true,
        photography: true,
      },
    }).workflowEvents).toEqual({
      pendingReview: true,
      processing: false,
      testing: true,
      photography: true,
      preListingReview: false,
    });
  });

  it('keeps developer workflow defaults disabled by default', () => {
    expect(loadRoleWorkflowNotificationDefaults().developer).toEqual({
      pendingReview: false,
      processing: false,
      testing: false,
      photography: false,
      preListingReview: false,
    });
  });

  it('loads per-role workflow alert defaults from users config records and drops retired event keys', async () => {
    getConfiguredRecordsMock.mockResolvedValue([
      {
        id: 'rec-role-defaults-tester',
        fields: {
          'User Id': '__role-defaults__:tester',
          Notifications: JSON.stringify({
            workflowEvents: {
              testing: false,
              approvedForPublish: true,
            },
          }),
        },
      },
    ]);

    await syncRoleWorkflowNotificationDefaultsFromAirtable();

    expect(loadRoleWorkflowNotificationDefaults().tester).toEqual({
      pendingReview: false,
      processing: false,
      testing: false,
      photography: false,
      preListingReview: false,
    });
  });

  it('creates a shared Airtable-backed role defaults record when one does not exist', async () => {
    getConfiguredRecordsMock.mockResolvedValue([]);
    createConfiguredRecordMock.mockResolvedValue({ id: 'rec-role-defaults-photographer', fields: {} });

    await updateStoredRoleWorkflowNotificationDefault('photographer', 'photography', false);
    await updateStoredRoleWorkflowNotificationDefault('photographer', 'preListingReview', true);

    expect(createConfiguredRecordMock).toHaveBeenCalledTimes(2);
    expect(createConfiguredRecordMock).toHaveBeenLastCalledWith('users', expect.objectContaining({
      'User Id': '__role-defaults__:photographer',
      Email: 'role-defaults+photographer@internal.invalid',
      Notifications: JSON.stringify({
        workflowEvents: {
          pendingReview: false,
          processing: false,
          testing: false,
          photography: false,
          preListingReview: true,
        },
      }),
    }), { typecast: true });
  });

  it('builds role notification preferences from the cached shared defaults', () => {
    setRoleWorkflowNotificationDefaults({
      ...createDefaultRoleWorkflowNotificationDefaults(),
      developer: createDefaultRoleWorkflowNotificationDefaults().developer,
      owner: createDefaultRoleWorkflowNotificationDefaults().owner,
      photographer: {
        pendingReview: false,
        processing: false,
        testing: false,
        photography: false,
        preListingReview: false,
      },
    });

    expect(createNotificationPreferencesForRole('photographer').workflowEvents).toEqual({
      pendingReview: false,
      processing: false,
      testing: false,
      photography: false,
      preListingReview: false,
    });
  });

  it('merges stored role defaults with explicit per-user overrides', () => {
    setRoleWorkflowNotificationDefaults({
      ...createDefaultRoleWorkflowNotificationDefaults(),
      developer: createDefaultRoleWorkflowNotificationDefaults().developer,
      owner: createDefaultRoleWorkflowNotificationDefaults().owner,
      tester: {
        pendingReview: false,
        processing: false,
        testing: true,
        photography: true,
        preListingReview: true,
      },
    });

    expect(normalizeNotificationPreferencesForRole('tester', {
      workflowEvents: {
        processing: true,
      } as Partial<ReturnType<typeof createNotificationPreferencesForRole>['workflowEvents']>,
    }).workflowEvents).toEqual({
      pendingReview: false,
      processing: true,
      testing: true,
      photography: true,
      preListingReview: true,
    });
  });

  it('drops retired event keys from stored per-user preferences', () => {
    const workflowEvents = normalizeNotificationPreferencesForRole('admin', {
      workflowEvents: { testing: false, approvedForPublish: true } as Partial<ReturnType<typeof createNotificationPreferencesForRole>['workflowEvents']>,
    }).workflowEvents;

    expect(workflowEvents).not.toHaveProperty('approvedForPublish');
    expect(workflowEvents.testing).toBe(false);
    expect(workflowEvents.preListingReview).toBe(true);
  });
});