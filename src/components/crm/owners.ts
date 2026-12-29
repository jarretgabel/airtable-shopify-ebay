/** Signal Path CRM: whose work a record is, for My day (#80). An owner is a teammate's email; older trade-ins may have a typed name. */
import type { AppUser } from '@/stores/auth/authTypes';

export interface Owned { owner?: string | null }
export type WhoseWork = 'mine' | 'everyone';

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function isMine({ owner }: Owned, me: Pick<AppUser, 'name' | 'email'>): boolean {
  return Boolean(owner?.trim()) && (same(owner!, me.email) || same(owner!, me.name));
}

/** The rows to show, and how many were left out because nobody owns them, so they don't go unseen. */
export function forWhom<T extends Owned>(rows: T[], whose: WhoseWork, me: Pick<AppUser, 'name' | 'email'> | null): { rows: T[]; unowned: number } {
  if (whose === 'everyone' || !me) return { rows, unowned: 0 };
  return { rows: rows.filter((row) => isMine(row, me)), unowned: rows.filter((row) => !row.owner?.trim()).length };
}
