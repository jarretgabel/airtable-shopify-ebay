import { describe, expect, it } from 'vitest';
import type { AppTab } from '@/components/app/appFrameTypes';
import { sidebarRows } from '@/components/app/sidebarRows';

const tab = (id: string, extra: Partial<AppTab> = {}): AppTab => ({ key: 'people', id, label: id, active: false, onClick: () => {}, ...extra });

describe('sidebarRows', () => {
  const tabs = [
    tab('pipeline'),
    tab('wants', { parentId: 'pipeline' }),
    tab('inbox'),
    tab('follow-ups', { parentId: 'inbox', badgeCount: 3 }),
    tab('replies', { parentId: 'inbox' }),
  ];

  it('folds children away and rolls their badges up to the parent', () => {
    const rows = sidebarRows(tabs);
    expect(rows.map((row) => row.tab.id)).toEqual(['pipeline', 'inbox']);
    expect(rows[1]).toMatchObject({ hasChildren: true, expanded: false, rollupBadge: 3 });
  });

  it('opens a branch when the parent or a child is the current page', () => {
    expect(sidebarRows(tabs.map((t) => (t.id === 'inbox' ? { ...t, active: true } : t))).map((row) => row.tab.id)).toEqual(['pipeline', 'inbox', 'follow-ups', 'replies']);
    const onChild = sidebarRows(tabs.map((t) => (t.id === 'wants' ? { ...t, active: true } : t)));
    expect(onChild.map((row) => [row.tab.id, row.child])).toEqual([['pipeline', false], ['wants', true], ['inbox', false]]);
  });

  it('shows everything when asked (collapsed-rail flyout) and keeps orphans visible', () => {
    expect(sidebarRows(tabs, { showAllChildren: true })).toHaveLength(5);
    expect(sidebarRows([tab('lonely', { parentId: 'missing' })]).map((row) => row.tab.id)).toEqual(['lonely']);
  });

  it('lets the arrow open or close a branch, but never hides the page you are on', () => {
    const opened = sidebarRows(tabs, { toggled: new Map([['pipeline', true]]) });
    expect(opened.map((row) => row.tab.id)).toEqual(['pipeline', 'wants', 'inbox']);
    const closedWhileOnParent = sidebarRows(tabs.map((t) => (t.id === 'inbox' ? { ...t, active: true } : t)), { toggled: new Map([['inbox', false]]) });
    expect(closedWhileOnParent.map((row) => row.tab.id)).toEqual(['pipeline', 'inbox']);
    const onChild = sidebarRows(tabs.map((t) => (t.id === 'replies' ? { ...t, active: true } : t)), { toggled: new Map([['inbox', false]]) });
    expect(onChild.find((row) => row.tab.id === 'inbox')).toMatchObject({ expanded: true, childActive: true });
  });
});
