import { addAudit } from './crmHistory.js';
import { lockContacts } from './normalizeApply.js';
import type { Queryable } from './sellersSummary.js';

/** Merging contacts, and undoing it (#86). Run each in a transaction. */

type Row = Record<string, unknown>;
type Filled = Record<string, { from: unknown; to: unknown }>;

/** Everything that links to a contact, and the column it uses. */
const LINKED: Record<string, string> = {
  interactions: 'contact_id', inquiries: 'contact_id', follow_ups: 'contact_id', crm_leads: 'contact_id', crm_deals: 'contact_id',
  crm_wants: 'contact_id', crm_pickups: 'contact_id', crm_trade_ins: 'contact_id', items: 'seller_contact_id',
  // Contacts already merged into the one being merged now.
  contacts: 'merged_into',
};

export type MergeResult = { status: 'merged'; mergeIds: string[] } | { status: 'missing' | 'already-merged' | 'keep-one-with-email' };
export type UndoResult = 'undone' | 'missing' | 'merged-since';

const blank = (value: unknown): boolean => value == null || value === '';
const isPerson = (row: Row): boolean => !blank(row.first_name) || !blank(row.last_name) || !blank(row.name);

/** The kept contact's details win; only blanks are filled. Types add up, because someone can be both a seller and a buyer. */
function fillBlanks(kept: Row, merged: Row): Filled {
  const next: Row = {
    company: blank(kept.company) ? merged.company : kept.company,
    types: [...new Set([...(kept.types as string[]), ...(merged.types as string[])])],
    // A name is taken whole, so a first name never ends up beside someone else's last name.
    ...(isPerson(kept) ? {} : { name: merged.name, first_name: merged.first_name, last_name: merged.last_name }),
  };
  // Until staff save a profile, the number shown is the intake form's, which the seller sync owns. Saving switches to the
  // staff columns, so the number shown now has to move there first or it would disappear.
  const saved = !blank(kept.profile_saved_at);
  if (!saved && !blank(kept.best_phone)) next.mobile_phone = kept.best_phone;
  else if (blank(kept.best_phone)) {
    next.mobile_phone = blank(merged.profile_saved_at) ? merged.phone : merged.mobile_phone;
    next.office_phone = blank(merged.profile_saved_at) ? null : merged.office_phone;
  } else if (blank(kept.office_phone)) next.office_phone = merged.office_phone;
  const filled = Object.fromEntries(Object.entries(next)
    .filter(([column, to]) => JSON.stringify(kept[column] ?? null) !== JSON.stringify(to ?? null))
    .map(([column, to]) => [column, { from: kept[column] ?? null, to: to ?? null }]));
  const useful = Object.keys(filled).some((column) => column !== 'mobile_phone') || (blank(kept.best_phone) && !blank(next.mobile_phone));
  return useful || saved ? filled : {};
}

async function setColumns(db: Queryable, id: string, values: Row): Promise<void> {
  const entries = Object.entries(values);
  if (entries.length === 0) return;
  await db.query(`UPDATE contacts SET ${entries.map(([column], index) => `${column} = $${index + 2}`).join(', ')}, updated_at = now() WHERE id = $1`, [id, ...entries.map(([, value]) => value)]);
}

/** Contact rows as JSON, locked in id order so two merges can't wait on each other. */
async function lockRows(db: Queryable, ids: string[]): Promise<Map<string, Row>> {
  const { rows } = await db.query(`SELECT to_jsonb(c) AS row FROM contacts c WHERE id = ANY ($1::uuid[]) ORDER BY id FOR UPDATE`, [ids]);
  return new Map(rows.map(({ row }) => [String((row as Row).id), row as Row]));
}

async function mergeOne(db: Queryable, keptId: string, merged: Row, by: string): Promise<string> {
  const mergedId = String(merged.id);
  const kept = (await lockRows(db, [keptId])).get(keptId) as Row;
  // First, so that anything saved from here on already goes to the kept contact.
  await db.query(`UPDATE contacts SET merged_into = $1, updated_at = now() WHERE id = $2`, [keptId, mergedId]);
  const moved: Record<string, string[]> = {};
  for (const [table, column] of Object.entries(LINKED)) {
    const { rows } = await db.query(`UPDATE ${table} SET ${column} = $1 WHERE ${column} = $2 RETURNING id`, [keptId, mergedId]);
    if (rows.length > 0) moved[table] = rows.map((row) => String(row.id));
  }
  const filled = fillBlanks(kept, merged);
  if (Object.keys(filled).length > 0 && blank(kept.profile_saved_at)) {
    Object.assign(filled, { profile_saved_at: { from: null, to: merged.profile_saved_at ?? new Date().toISOString() }, profile_saved_by: { from: null, to: by } });
  }
  await setColumns(db, keptId, Object.fromEntries(Object.entries(filled).map(([column, { to }]) => [column, to])));
  const saved = await db.query(
    `INSERT INTO crm_contact_merges (kept_id, merged_id, moved, filled, merged_by) VALUES ($1, $2, $3::jsonb, $4::jsonb, $5) RETURNING id`,
    [keptId, mergedId, JSON.stringify(moved), JSON.stringify(filled), by],
  );
  await addAudit(db, 'contact', keptId, 'update', { merged_from: { from: null, to: mergedId }, ...filled }, by);
  await addAudit(db, 'contact', mergedId, 'update', { merged_into: { from: null, to: keptId } }, by);
  return String(saved.rows[0].id);
}

/** Moves everything from the merged contacts to the kept one and hides them. */
export async function mergeContacts(db: Queryable, keptId: string, mergedIds: string[], by: string): Promise<MergeResult> {
  // The seller sync takes the same lock, so it can't link items while they are moving.
  await lockContacts(db);
  const rows = await lockRows(db, [keptId, ...mergedIds]);
  const kept = rows.get(keptId);
  const merged = mergedIds.map((id) => rows.get(id));
  if (!kept || merged.some((row) => !row)) return { status: 'missing' };
  if ([kept, ...merged].some((row) => row?.merged_into)) return { status: 'already-merged' };
  // An email stays on its own row, where the sync looks for it, so the contact people see must already have one.
  if (blank(kept.email) && merged.some((row) => !blank(row?.email))) return { status: 'keep-one-with-email' };
  const mergeIds: string[] = [];
  for (const row of merged) mergeIds.push(await mergeOne(db, keptId, row as Row, by));
  return { status: 'merged', mergeIds };
}

/**
 * Puts back what the merge moved, and the blanks it filled. Anything added or changed since then stays with the kept
 * contact, except the seller sync: it links each item by its own form's email again.
 */
export async function undoMerge(db: Queryable, mergeId: string, by: string): Promise<UndoResult> {
  await lockContacts(db);
  const merge = (await db.query(`SELECT * FROM crm_contact_merges WHERE id = $1 AND undone_at IS NULL FOR UPDATE`, [mergeId])).rows[0];
  if (!merge) return 'missing';
  const [keptId, mergedId] = [String(merge.kept_id), String(merge.merged_id)];
  const kept = (await lockRows(db, [keptId, mergedId])).get(keptId) as Row;
  // Its rows have moved on to a third contact. That merge has to be undone first.
  if (kept.merged_into) return 'merged-since';
  await db.query(`UPDATE contacts SET merged_into = NULL, updated_at = now() WHERE id = $1`, [mergedId]);
  const moved = merge.moved as Record<string, string[]>;
  for (const [table, column] of Object.entries(LINKED)) {
    if (moved[table]) await db.query(`UPDATE ${table} SET ${column} = $1 WHERE ${column} = $2 AND id = ANY ($3::uuid[])`, [mergedId, keptId, moved[table]]);
  }
  const filled = merge.filled as Filled;
  const untouched = Object.entries(filled).filter(([column, { to }]) => column.startsWith('profile_saved') || JSON.stringify(kept[column] ?? null) === JSON.stringify(to));
  // Once staff have saved the profile themselves, it stays a saved profile.
  const staffSaved = untouched.length < Object.keys(filled).length || (filled.profile_saved_by && !sameTime(kept.profile_saved_at, filled.profile_saved_at?.to));
  const restored = Object.fromEntries(untouched.filter(([column]) => !(staffSaved && column.startsWith('profile_saved'))).map(([column, { from }]) => [column, from]));
  await setColumns(db, keptId, restored);
  await db.query(`UPDATE crm_contact_merges SET undone_by = $2, undone_at = now() WHERE id = $1`, [mergeId, by]);
  await addAudit(db, 'contact', keptId, 'update', { merged_from: { from: mergedId, to: null } }, by);
  await addAudit(db, 'contact', mergedId, 'update', { merged_into: { from: keptId, to: null } }, by);
  return 'undone';
}

const sameTime = (a: unknown, b: unknown): boolean => new Date(String(a)).getTime() === new Date(String(b)).getTime();
