// A grid's chosen columns (#44, #46), kept in this browser per signed-in user and per grid.
const DEFAULT_KEY_PREFIX = 'workflow-hub-grid-columns';

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function storageKey(userId: string | null, prefix: string): string {
  return `${prefix}:${userId ?? 'anonymous'}`;
}

/** The saved column names, or null when the user never picked (or the saved value is unreadable). */
export function loadWorkflowHubGridColumnNames(userId: string | null, prefix = DEFAULT_KEY_PREFIX): string[] | null {
  try {
    const parsed: unknown = JSON.parse(getStorage()?.getItem(storageKey(userId, prefix)) ?? 'null');
    return Array.isArray(parsed) && parsed.every((name) => typeof name === 'string') ? parsed : null;
  } catch {
    return null;
  }
}

/** Saves the picked names; null clears the pick so the defaults show again. */
export function saveWorkflowHubGridColumnNames(userId: string | null, names: string[] | null, prefix = DEFAULT_KEY_PREFIX): void {
  const storage = getStorage();
  if (!storage) return;
  if (names === null) storage.removeItem(storageKey(userId, prefix));
  else storage.setItem(storageKey(userId, prefix), JSON.stringify(names));
}
