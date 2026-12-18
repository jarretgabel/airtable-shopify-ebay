import type { AppTab } from '@/components/app/appFrameTypes';

export interface SidebarRow {
  tab: AppTab;
  child: boolean;
  hasChildren: boolean;
  expanded: boolean;
  /** True on a parent while one of its children is the current page. */
  childActive: boolean;
  /** Badge shown on a parent while its children are folded away. */
  rollupBadge?: number;
}

export const rowId = (tab: AppTab): string => tab.id ?? tab.key;

/**
 * Lays out a group's items: children (parentId) sit indented under their parent.
 * A branch is open when one of its children is the current page (always), when the person
 * opened or closed it with the arrow (`toggled`), and otherwise when the parent is the current page.
 */
export function sidebarRows(tabs: AppTab[], options: { showAllChildren?: boolean; toggled?: ReadonlyMap<string, boolean> } = {}): SidebarRow[] {
  const ids = new Set(tabs.map(rowId));
  const childrenOf = new Map<string, AppTab[]>();
  for (const tab of tabs) {
    if (tab.parentId && ids.has(tab.parentId)) childrenOf.set(tab.parentId, [...(childrenOf.get(tab.parentId) ?? []), tab]);
  }
  const rows: SidebarRow[] = [];
  for (const tab of tabs) {
    if (tab.parentId && ids.has(tab.parentId)) continue;
    const kids = childrenOf.get(rowId(tab)) ?? [];
    const childActive = kids.some((kid) => kid.active);
    const expanded = kids.length > 0 && (options.showAllChildren || childActive || (options.toggled?.get(rowId(tab)) ?? tab.active));
    const hidden = kids.reduce((sum, kid) => sum + (kid.badgeCount ?? 0), 0);
    rows.push({ tab, child: false, hasChildren: kids.length > 0, expanded, childActive, rollupBadge: !expanded && hidden > 0 ? (tab.badgeCount ?? 0) + hidden : undefined });
    if (expanded) for (const kid of kids) rows.push({ tab: kid, child: true, hasChildren: false, expanded: false, childActive: false });
  }
  return rows;
}
