/**
 * Plans replacing the shared image-role list (source `workflow-image-roles`) with a target list.
 * Roles match on a loose key (case, spaces, commas and hyphens ignored), the same way the app
 * matches a saved image's role to an option, so a match only changes how the label is written.
 * Pure: reads nothing and writes nothing.
 */

export interface ImageRoleRow {
  id: string;
  name: string;
}

export interface ImageRoleListPlan {
  keep: ImageRoleRow[];
  rename: Array<{ id: string; from: string; to: string }>;
  create: string[];
  remove: ImageRoleRow[];
  /** Rows with the same key as an earlier row; removed so each role is listed once. */
  duplicates: ImageRoleRow[];
}

export function imageRoleKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
}

export function planImageRoleList(current: ImageRoleRow[], target: string[], aliases: Record<string, string> = {}): ImageRoleListPlan {
  const plan: ImageRoleListPlan = { keep: [], rename: [], create: [], remove: [], duplicates: [] };
  const aliasByKey = new Map(Object.entries(aliases).map(([from, to]) => [imageRoleKey(from), imageRoleKey(to)]));

  const targetByKey = new Map<string, string>();
  for (const raw of target) {
    const name = raw.trim().replace(/\s+/g, ' ');
    const key = imageRoleKey(name);
    if (!key) continue;
    if (targetByKey.has(key)) throw new Error(`Target list names "${name}" twice.`);
    targetByKey.set(key, name);
  }

  const matched = new Set<string>();
  for (const row of current) {
    const ownKey = imageRoleKey(row.name);
    const key = aliasByKey.get(ownKey) ?? ownKey;
    const targetName = targetByKey.get(key);
    if (!targetName) {
      plan.remove.push(row);
    } else if (matched.has(key)) {
      plan.duplicates.push(row);
    } else {
      matched.add(key);
      if (row.name === targetName) plan.keep.push(row);
      else plan.rename.push({ id: row.id, from: row.name, to: targetName });
    }
  }

  for (const [key, name] of targetByKey) {
    if (!matched.has(key)) plan.create.push(name);
  }

  return plan;
}
