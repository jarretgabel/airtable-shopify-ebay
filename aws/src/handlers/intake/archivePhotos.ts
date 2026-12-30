import { archiveIntakePhotos, type IntakePhotoJob } from '../../providers/intake/photoArchive.js';

/** Invoked in the background by the public intake route. Not reachable over HTTP. */
export async function handler(event: { jobs: IntakePhotoJob[] }): Promise<void> {
  await archiveIntakePhotos(event.jobs);
}
