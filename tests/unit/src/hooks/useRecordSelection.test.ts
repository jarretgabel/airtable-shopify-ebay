import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useRecordSelection } from '@/hooks/useRecordSelection';

describe('useRecordSelection', () => {
  it('toggles rows and groups and reports all, some or none', () => {
    const { result } = renderHook(() => useRecordSelection());

    act(() => result.current.toggle('a'));
    expect(result.current.stateOf(['a', 'b'])).toBe('some');

    act(() => result.current.toggleMany(['a', 'b']));
    expect(result.current.stateOf(['a', 'b'])).toBe('all');

    act(() => result.current.toggleMany(['a', 'b']));
    expect(result.current.stateOf(['a', 'b'])).toBe('none');

    act(() => result.current.toggleMany(['a', 'b', 'c']));
    act(() => result.current.remove(['b']));
    expect([...result.current.selectedIds]).toEqual(['a', 'c']);

    act(() => result.current.clear());
    expect(result.current.selectedIds.size).toBe(0);
  });
});
