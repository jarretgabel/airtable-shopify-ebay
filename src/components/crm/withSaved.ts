/** Swaps in a row that was just saved, or adds it, so the page shows it without loading everything again. */
export function withSaved<T extends { id: string }>(rows: T[], saved: T): T[] {
  return [...rows.filter((row) => row.id !== saved.id), saved];
}
