import { archiveIntakeFiles, type IntakeFileJobs } from '../../providers/intake/photoArchive.js';

/** Invoked in the background by the public intake route. Not reachable over HTTP. */
export async function handler(event: IntakeFileJobs): Promise<void> {
  await archiveIntakeFiles(event);
}
