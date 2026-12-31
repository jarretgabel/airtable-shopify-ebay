import { getPostgresPool } from '../../db/pool.js';
import { findSavedDocuments } from '../../db/requestDocuments.js';
import { sendDataCheckEmail } from '../../services/dataCheckEmail.js';
import { runDataCheck, type DataCheckResult } from '../../services/dataCheckRun.js';
import { createStateStore, findKnownSubmissions, listPhotoFiles, loadItems, loadSubmissions } from '../../services/dataCheckSources.js';
import { logInfo } from '../../shared/logging.js';
import { requireSecret } from '../../shared/secrets.js';

/** Scheduled daily. Reads the database, JotForm and photo storage; its only write is its own photo list in the backup bucket. */
export async function handler(): Promise<Omit<DataCheckResult, 'problems'> & { problems: number }> {
  const db = getPostgresPool();
  const mediaBucket = requireSecret('MEDIA_BUCKET');
  const state = createStateStore(requireSecret('BACKUP_BUCKET'));
  const { problems, ...counts } = await runDataCheck({
    loadItems: () => loadItems(db),
    loadSubmissions: (since) => loadSubmissions(since),
    findKnownSubmissions: (ids) => findKnownSubmissions(db, ids),
    findSavedDocuments: (ids) => findSavedDocuments(db, ids),
    listPhotoFiles: () => listPhotoFiles(mediaBucket),
    readState: state.read,
    saveState: state.save,
    sendEmail: sendDataCheckEmail,
  });
  const summary = { ...counts, problems: problems.length };
  logInfo('Daily data check', summary);
  return summary;
}
