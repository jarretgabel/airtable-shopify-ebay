import { useCallback, useState } from 'react';

export type SelectionState = 'all' | 'some' | 'none';

export interface RecordSelection {
  selectedIds: ReadonlySet<string>;
  isSelected: (id: string) => boolean;
  /** Whether all, some or none of these ids are selected. */
  stateOf: (ids: string[]) => SelectionState;
  toggle: (id: string) => void;
  /** Selects every id, or clears them all when they were all selected already. */
  toggleMany: (ids: string[]) => void;
  remove: (ids: string[]) => void;
  clear: () => void;
}

/** A set of selected row ids for tables with checkboxes. */
export function useRecordSelection(): RecordSelection {
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());

  const stateOf = useCallback((ids: string[]): SelectionState => {
    const count = ids.filter((id) => selectedIds.has(id)).length;
    if (count === 0) return 'none';
    return count === ids.length ? 'all' : 'some';
  }, [selectedIds]);

  const toggle = useCallback((id: string) => setSelectedIds((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  }), []);

  const toggleMany = useCallback((ids: string[]) => setSelectedIds((current) => {
    const next = new Set(current);
    const allSelected = ids.length > 0 && ids.every((id) => current.has(id));
    ids.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
    return next;
  }), []);

  const remove = useCallback((ids: string[]) => setSelectedIds((current) => {
    if (!ids.some((id) => current.has(id))) return current;
    const next = new Set(current);
    ids.forEach((id) => next.delete(id));
    return next;
  }), []);

  const clear = useCallback(() => setSelectedIds(new Set()), []);

  return {
    selectedIds,
    isSelected: (id) => selectedIds.has(id),
    stateOf,
    toggle,
    toggleMany,
    remove,
    clear,
  };
}
