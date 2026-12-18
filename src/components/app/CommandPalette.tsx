import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { PAGE_DEFINITIONS } from '@/auth/pages';
import type { SidebarGroup } from '@/components/app/AppSidebar';
import { NavIcon } from '@/components/app/navIcons';
import { OPEN_COMMAND_PALETTE_EVENT } from '@/components/app/commandPaletteEvents';

interface PaletteEntry {
  id: string;
  label: string;
  group: string;
  hint?: string;
  icon: string;
  run: () => void;
}

function matches(label: string, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = label.toLowerCase();
  return words.every((word) => haystack.includes(word));
}

/**
 * Signal Path ⌘K palette: jump to any page the user can open, or search the Workflow Hub.
 * Read-only: every entry only navigates.
 */
export function CommandPalette({ groups }: { groups: SidebarGroup[] }): ReactNode {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    const onOpen = () => setOpen(true);
    document.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpen);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setCursor(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open]);

  const hubTab = useMemo(() => groups.flatMap((group) => group.tabs).find((tab) => tab.key === 'inventory' && !tab.disabled), [groups]);
  const contactsTab = useMemo(() => groups.flatMap((group) => group.tabs).find((tab) => tab.key === 'people' && !tab.disabled), [groups]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const pages: PaletteEntry[] = groups.flatMap((group) => group.tabs
      .filter((tab) => !tab.disabled)
      .map((tab) => ({
        id: `page-${tab.id ?? tab.key}`,
        label: tab.label,
        group: group.id === 'main' ? 'Pages' : group.title,
        hint: tab.active ? 'Current page' : undefined,
        icon: tab.key,
        run: tab.onClick,
      })));
    const filtered = query.trim() ? pages.filter((entry) => matches(`${entry.label} ${entry.group}`, query)) : pages;
    const term = query.trim();
    if (term && hubTab) {
      filtered.push({
        id: 'search-hub',
        label: `Search the Workflow Hub for “${term}”`,
        group: 'Items',
        hint: 'SKU, make, model',
        icon: 'inventory',
        run: () => navigate(`${PAGE_DEFINITIONS.inventory.path}?inventoryDirectorySearch=${encodeURIComponent(term)}`),
      });
    }
    if (term && contactsTab) {
      filtered.push({
        id: 'search-contacts',
        label: `Search contacts for “${term}”`,
        group: 'People',
        hint: 'Name, email, phone',
        icon: 'people',
        run: () => navigate(`${PAGE_DEFINITIONS.people.path}?contactSearch=${encodeURIComponent(term)}`),
      });
    }
    return filtered;
  }, [contactsTab, groups, hubTab, navigate, query]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  if (!open) return null;

  function choose(entry: PaletteEntry | undefined) {
    if (!entry) return;
    setOpen(false);
    entry.run();
  }

  function onInputKey(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') { event.preventDefault(); setOpen(false); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); setCursor((value) => Math.min(value + 1, entries.length - 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setCursor((value) => Math.max(value - 1, 0)); }
    else if (event.key === 'Enter') { event.preventDefault(); choose(entries[cursor]); }
  }

  let lastGroup = '';

  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center bg-black/55 px-4 pt-[12vh] backdrop-blur-[2px]" data-export-ignore="true" onMouseDown={() => setOpen(false)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search or jump to"
        className="w-full max-w-[38rem] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] shadow-[0_30px_70px_rgba(0,0,0,0.55)]"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--line)] px-5 py-4">
          <NavIcon page="search" className="h-5 w-5 shrink-0 text-[var(--accent)]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKey}
            placeholder="Search or jump to…"
            aria-label="Search or jump to"
            className="min-w-0 flex-1 bg-transparent text-base text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
          />
          <kbd className="rounded-md border border-[var(--line)] px-1.5 py-0.5 text-[0.7rem] text-[var(--muted)]">Esc</kbd>
        </div>
        <div ref={listRef} role="listbox" aria-label="Results" className="max-h-[52vh] overflow-y-auto p-2">
          {entries.length === 0 ? (
            <p className="m-0 px-3 py-6 text-center text-sm text-[var(--muted)]">No pages match “{query}”.</p>
          ) : entries.map((entry, index) => {
            const showGroup = entry.group !== lastGroup;
            lastGroup = entry.group;
            return (
              <div key={entry.id}>
                {showGroup ? <p className="m-0 px-3 pb-1 pt-3 text-[0.66rem] font-bold uppercase tracking-[0.16em] text-[var(--muted)]">{entry.group}</p> : null}
                <button
                  type="button"
                  role="option"
                  aria-selected={index === cursor}
                  data-index={index}
                  onMouseMove={() => setCursor(index)}
                  onClick={() => choose(entry)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm ${index === cursor ? 'bg-[var(--accent-soft-bg)] text-[var(--ink)]' : 'text-[var(--ink)]'}`}
                >
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--panel-soft)] text-[var(--accent)]">
                    <NavIcon page={entry.icon} className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                  {entry.hint ? <span className="shrink-0 text-xs text-[var(--muted)]">{entry.hint}</span> : null}
                </button>
              </div>
            );
          })}
        </div>
        <div className="flex gap-4 border-t border-[var(--line)] px-5 py-2.5 text-[0.7rem] text-[var(--muted)]">
          <span>↑↓ to move</span><span>Enter to open</span><span>⌘K to toggle</span>
        </div>
      </div>
    </div>
  );
}
