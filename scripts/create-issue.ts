// Files issues in the tracker from the command line (used for planned work and major changes).
// Usage: node --env-file=.env.local --import tsx scripts/create-issue.ts --site rav|stereo_buyers|signal_path --kind feature --title "..." [--description "..."] [--priority normal] [--area "..."]
//        node --env-file=.env.local --import tsx scripts/create-issue.ts --file issues.json   (array of {site,kind,title,description,priority,area})
import { readFileSync } from 'node:fs';
import { getPostgresPool } from '../aws/src/db/pool.js';
import { ISSUE_KINDS, ISSUE_PRIORITIES, ISSUE_SITES, createIssue, type IssueKind, type IssuePriority } from '../aws/src/db/issues.js';

const args = process.argv.slice(2);
const arg = (name: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required.');

const items: Array<Record<string, string>> = arg('file')
  ? JSON.parse(readFileSync(arg('file') as string, 'utf8'))
  : [{ site: arg('site') ?? '', kind: arg('kind') ?? 'feature', title: arg('title') ?? '', description: arg('description') ?? '', priority: arg('priority') ?? 'normal', area: arg('area') ?? '' }];

// Check every item before writing any, so a bad file files nothing.
const checked = items.map((item, index) => {
  const label = items.length > 1 ? `Item ${index + 1}: ` : '';
  if (!item.title?.trim()) throw new Error(`${label}every issue needs a title.`);
  const site = ISSUE_SITES.find((value) => value === item.site);
  if (!site) throw new Error(`${label}--site (or "site" in --file JSON) is required: ${ISSUE_SITES.join(' | ')}.`);
  return { ...item, site };
});

const client = getPostgresPool();
try {
  for (const item of checked) {
    const kind = (ISSUE_KINDS.find((value) => value === item.kind) ?? 'feature') as IssueKind;
    const priority = (ISSUE_PRIORITIES.find((value) => value === item.priority) ?? 'normal') as IssuePriority;
    const issue = await createIssue(client, { kind, title: item.title.trim().slice(0, 200), description: (item.description ?? '').slice(0, 5000), priority, site: item.site, area: item.area || null, source: 'app' }, { name: 'Copilot', email: 'copilot@assistant.local' });
    console.log(`#${issue.id} [${issue.site}] ${issue.title}`);
  }
} finally {
  await client.end();
}
