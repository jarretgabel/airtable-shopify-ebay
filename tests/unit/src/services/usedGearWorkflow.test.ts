import { describe, expect, it } from 'vitest';

import {
  canEnterAwaitingPreListingReview,
  deriveUsedGearIntakeDecision,
  deriveUsedGearNextTeams,
  hasPhotographySignoff,
  hasTestingSignoff,
  isAcceptedUsedGearWorkflowStatus,
  isUsedGearWorkflowStatus,
} from '@/services/usedGearWorkflow';

describe('usedGearWorkflow', () => {
  it('recognizes approved workflow statuses', () => {
    expect(isUsedGearWorkflowStatus('Pending Review')).toBe(true);
    expect(isUsedGearWorkflowStatus('Awaiting Pre-Listing Review')).toBe(true);
    expect(isUsedGearWorkflowStatus('Needs Initial Processing')).toBe(false);
    // Retired in #41; migration 0028 moves stored rows to Awaiting Pre-Listing Review.
    expect(isUsedGearWorkflowStatus('Approved for Publish')).toBe(false);
  });

  it('derives intake decision from workflow status', () => {
    expect(deriveUsedGearIntakeDecision('Pending Review')).toBe('Pending');
    expect(deriveUsedGearIntakeDecision('Unqualified')).toBe('Unqualified');
    expect(deriveUsedGearIntakeDecision('Testing In Progress')).toBe('Accepted');
    expect(isAcceptedUsedGearWorkflowStatus('Listed, Shopify')).toBe(true);
  });

  it('routes active work to the next required team in sequence', () => {
    expect(deriveUsedGearNextTeams('Testing In Progress')).toEqual(['Testing']);
    expect(deriveUsedGearNextTeams('Photography In Progress')).toEqual(['Photography']);
    expect(deriveUsedGearNextTeams('Awaiting Pre-Listing Review')).toEqual(['Listing']);
  });

  it('requires both concurrent signoffs before listing review', () => {
    expect(hasTestingSignoff({ testingSignedBy: 'Taylor' })).toBe(false);
    expect(hasPhotographySignoff({ photographySignedAt: '2026-05-07T11:15:00.000Z' })).toBe(false);

    expect(canEnterAwaitingPreListingReview({
      testingSignedBy: 'Taylor',
      testingSignedAt: '2026-05-07T10:00:00.000Z',
      photographySignedBy: 'Jordan',
      photographySignedAt: '2026-05-07T11:15:00.000Z',
    })).toBe(true);
  });
});