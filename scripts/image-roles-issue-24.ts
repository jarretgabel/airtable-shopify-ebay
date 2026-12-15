/**
 * Issue #24: replace the shared photo image-role list with Ed's list (Title Case, approved by Jarret).
 *
 *   npm run image-roles:issue-24:plan     reads the current roles and prints the changes (no writes)
 *   npm run image-roles:issue-24:apply    makes them (needs Jarret's OK; writes live data)
 *
 * Roles live in Postgres (source `workflow-image-roles`); Airtable is not read or written.
 * Removing a role only hides it from the dropdown: the row is soft-deleted (deleted_at + audit_log),
 * and saved images keep their own role text, filenames and alt text.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { getListingStore } from '../aws/src/store/index.js';
import { resolveDataBackend } from '../aws/src/store/backend.js';
import { planImageRoleList, type ImageRoleRow } from '../aws/src/db/imageRoleListPlan.js';

const SOURCE = 'workflow-image-roles' as const;
const NAME_FIELD = 'Name';
const APPLY_CONFIRM_TOKEN = 'REPLACE_IMAGE_ROLES_ISSUE_24';
const RUNS_DIR = path.join(process.cwd(), 'tmp', 'image-roles-issue-24');

const TARGET_ROLES = [
  'Accessories', 'Battery Pack', 'Bottom', 'Cartridge', 'Connections', 'Connections Detail', 'Connectors',
  'Connectors Detail', 'Cosmetic Detail', 'Crossover', 'Cushions', 'Driver', 'Front', 'Front Angle',
  'Front Angle Left', 'Front Angle Right', 'Front Close Left', 'Front Close Right', 'Headband', 'Headshell',
  'Leads', 'Logo', 'Manual', 'Original Box', 'Power Supply Front', 'Power Supply Rear', 'Power Supply Side',
  'Rear', 'Rear Angle', 'Rear Close Left', 'Rear Close Right', 'Remote Control', 'Serial Plate', 'Side Left',
  'Side Left Angle', 'Side Right', 'Side Right Angle', 'Tonearm', 'Tonearm Detail', 'Top', 'Top Detail',
  'Top Mat', 'Top Open', 'Top Platter', 'Top Weight', 'Tubes',
];

// Ed wrote "side angle right"; Jarret confirmed it is the existing "Side, Right Angle".
const ALIASES = { 'side angle right': 'Side Right Angle' };

function nameOf(fields: Record<string, unknown>): string {
  const value = fields[NAME_FIELD];
  return typeof value === 'string' ? value.trim() : '';
}

async function main(): Promise<void> {
  const mode = process.argv[2] ?? 'plan';
  if (mode !== 'plan' && mode !== 'apply') throw new Error('Usage: image-roles-issue-24.ts plan|apply --confirm TOKEN');

  const backend = resolveDataBackend(SOURCE);
  if (backend !== 'postgres') throw new Error(`Refusing to run: ${SOURCE} resolves to the "${backend}" backend, not postgres.`);

  const store = getListingStore(SOURCE);
  const records = await store.getRecords(SOURCE, { maxRecords: 1000 });
  const current: ImageRoleRow[] = records.map((record) => ({ id: record.id, name: nameOf(record.fields ?? {}) }));
  const plan = planImageRoleList(current, TARGET_ROLES, ALIASES);

  console.log(`Current roles: ${current.length}. Target roles: ${TARGET_ROLES.length}.`);
  console.log(`Unchanged (${plan.keep.length})`);
  console.log(`Rename (${plan.rename.length}):`);
  plan.rename.forEach((change) => console.log(`  ${change.id}  "${change.from}" -> "${change.to}"`));
  console.log(`Add (${plan.create.length}):`);
  plan.create.forEach((name) => console.log(`  "${name}"`));
  console.log(`Remove (${plan.remove.length + plan.duplicates.length}):`);
  [...plan.remove, ...plan.duplicates].forEach((row) => console.log(`  ${row.id}  "${row.name}"`));

  if (mode === 'plan') {
    console.log('\nPlan only; nothing written.');
    return;
  }

  const confirmIndex = process.argv.indexOf('--confirm');
  if (process.argv[confirmIndex + 1] !== APPLY_CONFIRM_TOKEN) throw new Error(`apply needs --confirm ${APPLY_CONFIRM_TOKEN}`);

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const logPath = path.join(RUNS_DIR, `apply-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  const log = { before: current, renamed: [] as unknown[], created: [] as unknown[], removed: [] as unknown[] };
  const save = () => fs.writeFileSync(logPath, JSON.stringify(log, null, 2));
  save();

  for (const change of plan.rename) {
    await store.updateRecord(SOURCE, change.id, { [NAME_FIELD]: change.to });
    log.renamed.push(change); save();
  }
  for (const name of plan.create) {
    const created = await store.createRecord(SOURCE, { [NAME_FIELD]: name }, { typecast: true });
    log.created.push({ id: created.id, name }); save();
  }
  for (const row of [...plan.remove, ...plan.duplicates]) {
    await store.deleteRecord(SOURCE, row.id);
    log.removed.push(row); save();
  }

  console.log(`\nApplied. Run log (with every id, for undoing): ${logPath}`);
}

main().then(() => process.exit(0), (error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
