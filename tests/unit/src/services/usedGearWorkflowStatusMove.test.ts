import { describe, expect, it } from 'vitest';
import {
  buildPendingReviewAcceptFields,
  buildWorkflowStatusMoveFields,
  getSelectableWorkflowStatuses,
  getTestingCompleteBlocker,
  isForwardWorkflowMove,
} from '@/services/usedGearWorkflowStatusMove';
import { buildWorkflowStatusMoveConfirmation } from '@/hooks/useWorkflowStatusMove';

const NOW = '2026-12-18T15:00:00.000Z';

describe('getSelectableWorkflowStatuses', () => {
  it('gives admin and owner every status', () => {
    expect(getSelectableWorkflowStatuses('admin', 'Testing In Progress')).toContain('Shipped');
    expect(getSelectableWorkflowStatuses('owner', null)).toContain('Listed, eBay');
  });

  it('hides marketplace and sale statuses from other roles but keeps the current one', () => {
    const tester = getSelectableWorkflowStatuses('tester', 'Testing In Progress');
    expect(tester).toContain('Pending Review');
    expect(tester).toContain('Awaiting Pre-Listing Review');
    expect(tester).not.toContain('Listed, Shopify');
    expect(tester).not.toContain('Shipped');
    expect(getSelectableWorkflowStatuses('photographer', 'Sold - Ready to Ship')).toContain('Sold - Ready to Ship');
    expect(getSelectableWorkflowStatuses(null, null)).not.toContain('Stale Listing, eBay');
  });
});

describe('isForwardWorkflowMove', () => {
  it('compares workflow order and treats Unqualified as off the path', () => {
    expect(isForwardWorkflowMove('Testing In Progress', 'Photography In Progress')).toBe(true);
    expect(isForwardWorkflowMove('Testing In Progress', 'Awaiting Pre-Listing Review')).toBe(true);
    expect(isForwardWorkflowMove('Photography In Progress', 'Testing In Progress')).toBe(false);
    expect(isForwardWorkflowMove('Testing In Progress', 'Unqualified')).toBe(false);
    expect(isForwardWorkflowMove('Unqualified', 'Testing In Progress')).toBe(false);
    expect(isForwardWorkflowMove(null, 'Testing In Progress')).toBe(false);
  });
});

describe('buildWorkflowStatusMoveFields', () => {
  it('sets the status and a first-entry timestamp only when missing', () => {
    expect(buildWorkflowStatusMoveFields({}, 'Photography In Progress', NOW)).toEqual({ 'Workflow Status': 'Photography In Progress' });
    expect(buildWorkflowStatusMoveFields({}, 'Awaiting Pre-Listing Review', NOW)).toEqual({
      'Workflow Status': 'Awaiting Pre-Listing Review',
      'Awaiting Pre-Listing Review At': NOW,
    });
    expect(buildWorkflowStatusMoveFields({ 'Shipped At': '2026-12-01T00:00:00.000Z' }, 'Shipped', NOW)).toEqual({ 'Workflow Status': 'Shipped' });
    expect(buildWorkflowStatusMoveFields({ 'Listed At': ' ' }, 'Listed, eBay', NOW)).toEqual({ 'Workflow Status': 'Listed, eBay', 'Listed At': NOW });
  });
});

describe('buildWorkflowStatusMoveConfirmation', () => {
  it('shows unfinished checks as warnings on a forward move without blocking it', () => {
    const request = buildWorkflowStatusMoveConfirmation('Testing In Progress', 'Photography In Progress', ['Testing Notes is required.']);
    expect(request.title).toBe('Move to Photography In Progress?');
    expect(request.bullets).toEqual(['Not done yet: Testing Notes is required.']);
    expect(request.confirmLabel).toBe('Move anyway');
    expect(request.tone).toBe('danger');
  });

  it('skips stage warnings on a backward move', () => {
    const request = buildWorkflowStatusMoveConfirmation('Photography In Progress', 'Testing In Progress', ['Photo Date is required.']);
    expect(request.bullets).toBeUndefined();
    expect(request.confirmLabel).toBe('Move item');
    expect(request.tone).toBe('default');
  });

  it('says only the status changes when the page edits are not part of the move', () => {
    const request = buildWorkflowStatusMoveConfirmation('Awaiting Pre-Listing Review', 'Photography In Progress', [], false);
    expect(request.message).toBe('This moves the item from Awaiting Pre-Listing Review to Photography In Progress.');
  });

  it('notes when a status is normally set by marketplaces or sale steps', () => {
    const request = buildWorkflowStatusMoveConfirmation('Approved for Publish', 'Listed, Shopify', []);
    expect(request.bullets).toEqual(['This status is normally set by Shopify, eBay or the sale and shipping steps.']);
  });
});

describe('buildPendingReviewAcceptFields', () => {
  const pending = { 'Workflow Status': 'Pending Review' };

  it('accepts a Pending Review item moved into an accepted Parking Lot status', () => {
    expect(buildPendingReviewAcceptFields(pending, 'Accepted - Awaiting Arrival', 'Adam', NOW)).toEqual({
      'Qualification Complete': true,
      'Accepted By': 'Adam',
      'Accepted At': NOW,
      'Trash Status': null,
      'Unqualified Reason': null,
    });
  });

  it('also signs off processing when the item skips straight to Testing', () => {
    expect(buildPendingReviewAcceptFields(pending, 'Testing In Progress', 'Adam', NOW)).toEqual(expect.objectContaining({
      'Accepted By': 'Adam',
      'Processing Signed By': 'Adam',
      'Processing Signed At': NOW,
    }));
  });

  it('keeps an earlier acceptance', () => {
    const fields = buildPendingReviewAcceptFields({ ...pending, 'Accepted At': '2026-12-01T00:00:00.000Z' }, 'Testing In Progress', 'Adam', NOW);
    expect(fields).not.toHaveProperty('Accepted By');
    expect(fields).not.toHaveProperty('Accepted At');
  });

  it('adds nothing for moves that are not forward out of Pending Review', () => {
    expect(buildPendingReviewAcceptFields(pending, 'Unqualified', 'Adam', NOW)).toEqual({});
    expect(buildPendingReviewAcceptFields({ 'Workflow Status': 'Accepted - Awaiting Arrival' }, 'Testing In Progress', 'Adam', NOW)).toEqual({});
  });
});

describe('getTestingCompleteBlocker', () => {
  const message = 'Set Our Audiogon Rating before finishing Testing.';
  it('blocks a forward move out of Testing until our rating is set', () => {
    expect(getTestingCompleteBlocker('Testing In Progress', 'Photography In Progress', '')).toBe(message);
    expect(getTestingCompleteBlocker('Testing In Progress', 'Awaiting Pre-Listing Review', '  ')).toBe(message);
    expect(getTestingCompleteBlocker('Testing In Progress', 'Photography In Progress', '8/10')).toBeNull();
  });
  it('lets other moves through, including into Testing without a rating', () => {
    expect(getTestingCompleteBlocker('Accepted - Arrived, Awaiting SKU', 'Testing In Progress', '')).toBeNull();
    expect(getTestingCompleteBlocker('Testing In Progress', 'Accepted - Arrived, Awaiting SKU', '')).toBeNull();
    expect(getTestingCompleteBlocker('Testing In Progress', 'Unqualified', '')).toBeNull();
  });
});
