const BASE_MIN_WIDTH_REM = 47.5; // 760px
const FLEXIBLE_COLUMN_MIN_REM = 14;
export const GROUP_COLUMN_REM = 4.5; // Fits the sortable "Group" header with its arrows.
export const GROUP_ACTION_COLUMN_REM = 4.75;

/** A plain rem or px length, in rem; null for anything else (fr, minmax, %, unset), which the table treats as flexible. */
export function toRem(width: string | undefined): number | null {
  const match = width ? /^(\d+(?:\.\d+)?)(rem|px)$/.exec(width.trim()) : null;
  if (!match) return null;
  const value = Number(match[1]);
  return match[2] === 'px' ? value / 16 : value;
}

/** Wide enough for every fixed column plus room for each flexible one, so narrow screens scroll instead of squashing. */
export function getIntakeItemsMatrixMinWidthRem(widths: Array<string | undefined>, extraFixedRem = 0): number {
  const total = widths.reduce((sum, width) => sum + (toRem(width) ?? FLEXIBLE_COLUMN_MIN_REM), extraFixedRem);
  return Math.max(BASE_MIN_WIDTH_REM, total);
}
