import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TodayFlowStrip } from '@/components/dashboard/TodayFlowStrip';
import { getTodayGreeting } from '@/components/dashboard/todayGreeting';
import type { UsedGearWorkflowAnalyticsSnapshot } from '@/services/usedGearWorkflowAnalytics';

const counts = {
  'Pending Review': 1499,
  'Accepted - Awaiting Arrival': 46,
  'Accepted - Arrived, Awaiting SKU': 152,
  'Accepted - Arrived, Awaiting Missing Item': 9,
  'Testing In Progress': 23,
  'Photography In Progress': 126,
  'Awaiting Pre-Listing Review': 539,
  Shipped: 1282,
} as unknown as UsedGearWorkflowAnalyticsSnapshot['statusCounts'];

describe('TodayFlowStrip', () => {
  it('shows each stage count in pipeline order and opens the stage on click', () => {
    const onSelectTab = vi.fn();
    render(<TodayFlowStrip counts={counts} accessiblePages={['manual-intake', 'inventory', 'listings']} onSelectTab={onSelectTab} />);

    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('1,499');
    expect(items[0]).toHaveTextContent('Pending review');
    expect(screen.getByText('161')).toBeInTheDocument();
    expect(screen.queryByText('Stale listings')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('listitem', { name: /Open Ready to list/ }));
    expect(onSelectTab).toHaveBeenCalledWith('listings');
  });

  it('greets by first name and time of day', () => {
    expect(getTodayGreeting('Ed Smith · Admin', new Date(2026, 11, 15, 9))).toBe('Good morning, Ed.');
    expect(getTodayGreeting('', new Date(2026, 11, 15, 15))).toBe('Good afternoon.');
    expect(getTodayGreeting('Madison', new Date(2026, 11, 15, 19))).toBe('Good evening, Madison.');
  });
});
