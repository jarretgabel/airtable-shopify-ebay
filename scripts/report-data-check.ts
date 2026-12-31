import dotenv from 'dotenv';
import { getPostgresPool } from '../aws/src/db/pool.js';
import { findSavedDocuments } from '../aws/src/db/requestDocuments.js';
import { buildDataCheckEmail } from '../aws/src/services/dataCheckEmail.js';
import { runDataCheck } from '../aws/src/services/dataCheckRun.js';
import { findKnownSubmissions, listPhotoFiles, loadItems, loadSubmissions } from '../aws/src/services/dataCheckSources.js';

// Read-only: prints what the daily check would email today, without yesterday's photo list. Sends and saves nothing.
// Usage: npm run data:check   (reads DATABASE_URL, MEDIA_BUCKET and the JotForm key)
dotenv.config({ path: '.env.local' });
dotenv.config({ path: '.env' });
process.env.JOTFORM_API_KEY ??= process.env.VITE_JOTFORM_API_KEY;
const bucket = process.env.MEDIA_BUCKET?.trim();
if (!bucket) throw new Error('MEDIA_BUCKET is required.');

const db = getPostgresPool();
// The item list takes about 9 seconds to reach a computer outside AWS; the app's own limit is 5.
db.options.query_timeout = 60_000;
try {
  const { problems, ...counts } = await runDataCheck({
    loadItems: () => loadItems(db),
    loadSubmissions: (since) => loadSubmissions(since),
    findKnownSubmissions: (ids) => findKnownSubmissions(db, ids),
    findSavedDocuments: (ids) => findSavedDocuments(db, ids),
    listPhotoFiles: () => listPhotoFiles(bucket),
    readState: async () => null,
    saveState: async () => undefined,
    sendEmail: async () => undefined,
  });
  console.log({ ...counts, problems: problems.length });
  if (problems.length > 0) console.log(buildDataCheckEmail(problems, 0, process.env.APP_BASE_URL ?? '').body);
} finally {
  await db.end();
}
