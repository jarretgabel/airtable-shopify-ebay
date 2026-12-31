import { randomUUID } from 'node:crypto';
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { parseUploadedDocuments, requireUploadedDocuments, type UploadedDocument } from '../../providers/intake/documentUploads.js';
import { dispatchIntakeFiles, type IntakePhotoJob } from '../../providers/intake/photoArchive.js';
import { getPhotoUploadStoreFromEnv, parseUploadIds, requireUploadedPhotos } from '../../providers/intake/photoUploads.js';
import { sendPublicIntakeVolumeAlert } from '../../providers/intake/publicIntakeAlert.js';
import {
  checkAndRecordPublicIntake,
  parsePublicIntakeLimits,
  toLimitError,
} from '../../providers/intake/publicRateLimits.js';
import { buildSubmissionFromIntakeFields, resolveIntakeFieldName } from '../../providers/jotform/fieldSubmission.js';
import { createIngestJotFormFieldsSubmission, type JotFormWorkflowIngestItemResult } from '../../providers/jotform/workflowIngest.js';
import { mapJotFormSubmissionToWorkflowItems } from '../../providers/jotform/workflowIngestMapper.js';
import type { MediaStore } from '../../providers/media/mediaStore.js';
import { JOTFORM_ITEM_SLOTS, JOTFORM_SELLER_FIELDS } from '../../shared/contracts/jotformIntakeFields.js';
import { SB_FORM_ID } from '../../shared/contracts/workflowSource.js';
import { jsonOk } from '../../shared/http.js';
import { logError, logInfo } from '../../shared/logging.js';
import { getOptionalSecret } from '../../shared/secrets.js';
import { readClientIp } from './intakeRequest.js';
import { detectBotTrap, publicIntakeError, readPublicIntakeRequest, toPublicIntakeErrorResponse } from './publicIntakeGuard.js';

// Public intake for the stereobuyers.com form. The form posts through the site's CloudFront
// distribution (same origin), which adds a secret header and runs WAF before requests get here.
// Responses carry no CORS headers on purpose. See docs/used-gear-workflow/intake-api.md.

const PICTURE_FIELD_SLOTS = new Map(JOTFORM_ITEM_SLOTS.map((slot) => [slot.pictures, slot.slotIndex]));

/** Takes the picture fields out of the form fields: this route accepts our own upload IDs there, never URLs. */
function splitPhotos(raw: unknown): { fields: Record<string, unknown>; uploadIdsBySlot: Map<number, string[]> } {
  const fields: Record<string, unknown> = {};
  const uploadIdsBySlot = new Map<number, string[]>();
  for (const [key, value] of Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})) {
    const slotIndex = PICTURE_FIELD_SLOTS.get(resolveIntakeFieldName(key) ?? '');
    if (slotIndex === undefined) {
      fields[key] = value;
      continue;
    }
    const ids = parseUploadIds(value);
    if (ids.length > 0) uploadIdsBySlot.set(slotIndex, ids);
  }
  return { fields, uploadIdsBySlot };
}

function buildPhotoJobs(items: JotFormWorkflowIngestItemResult[], uploadIdsBySlot: Map<number, string[]>): IntakePhotoJob[] {
  return items.flatMap(({ recordId, submissionId }) => {
    const uploadIds = uploadIdsBySlot.get(Number(submissionId.match(/-slot(\d+)$/)?.[1]));
    return uploadIds ? [{ recordId, uploadIds }] : [];
  });
}

function readEmail(fields: Record<string, unknown>): string | undefined {
  const entry = Object.entries(fields).find(([key]) => resolveIntakeFieldName(key) === JOTFORM_SELLER_FIELDS.email);
  return typeof entry?.[1] === 'string' && entry[1].trim() ? entry[1] : undefined;
}

interface SubmitPublicIntakeDependencies {
  now?: () => number;
  checkAndRecord?: typeof checkAndRecordPublicIntake;
  ingestFieldsSubmission?: ReturnType<typeof createIngestJotFormFieldsSubmission>;
  sendVolumeAlert?: typeof sendPublicIntakeVolumeAlert;
  photoStore?: MediaStore | null;
  dispatchFiles?: typeof dispatchIntakeFiles;
}

export function createHandler(dependencies: SubmitPublicIntakeDependencies = {}) {
  const now = dependencies.now ?? Date.now;
  const checkAndRecord = dependencies.checkAndRecord ?? checkAndRecordPublicIntake;
  const ingest = dependencies.ingestFieldsSubmission ?? createIngestJotFormFieldsSubmission();
  const sendVolumeAlert = dependencies.sendVolumeAlert ?? sendPublicIntakeVolumeAlert;
  const dispatchFiles = dependencies.dispatchFiles ?? dispatchIntakeFiles;

  async function checkUploads(uploadIds: string[], documents: UploadedDocument[]): Promise<void> {
    if (uploadIds.length + documents.length === 0) return;
    const store = dependencies.photoStore === undefined ? getPhotoUploadStoreFromEnv() : dependencies.photoStore;
    if (!store) {
      throw publicIntakeError(400, "Files can't be sent right now. Please remove them and try again.", 'INTAKE_PUBLIC_PICTURES_NOT_SUPPORTED');
    }
    if (uploadIds.length > 0) await requireUploadedPhotos(store, uploadIds);
    await requireUploadedDocuments(store, documents);
  }

  return async function submitPublicIntakeHandler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
    try {
      const { body, hashKey } = readPublicIntakeRequest(event);

      // Bots get a normal-looking success so they don't adapt.
      const trap = detectBotTrap(body, now());
      if (trap) {
        logInfo('Public intake submission trapped', { code: 'INTAKE_PUBLIC_TRAPPED', reason: trap });
        return jsonOk({ received: true, reference: `api-${randomUUID()}` });
      }

      const { fields, uploadIdsBySlot } = splitPhotos(body.fields);
      const documents = parseUploadedDocuments(body.documents);

      // No client submissionId: the server always generates one, so nobody can target an existing row.
      const { submission, ignoredFields } = buildSubmissionFromIntakeFields({ formId: SB_FORM_ID, fields });
      if (mapJotFormSubmissionToWorkflowItems(submission).length === 0) {
        throw publicIntakeError(400, 'Please add at least one item with a brand or model.', 'INTAKE_NO_ITEMS');
      }
      await checkUploads([...uploadIdsBySlot.values()].flat(), documents);

      const limits = parsePublicIntakeLimits(getOptionalSecret('INTAKE_PUBLIC_RATE_LIMITS'));
      const decision = await checkAndRecord({ ip: readClientIp(event), email: readEmail(fields) }, { limits, hashKey });
      if (!decision.allowed && decision.reason) {
        logInfo('Public intake submission rate limited', { code: 'INTAKE_PUBLIC_RATE_LIMITED', reason: decision.reason });
        throw toLimitError(decision.reason);
      }
      if (decision.alert) {
        await sendVolumeAlert(limits.alertHour);
      }

      const result = await ingest(submission, { createOnly: true });
      const photoJobs = buildPhotoJobs(result.items, uploadIdsBySlot);
      if (photoJobs.length + documents.length > 0) {
        const files = { jobs: photoJobs, ...(documents.length > 0 ? { documents: { submissionId: result.submissionId, documents } } : {}) };
        // The items are saved, so an error here must not make the seller send everything again.
        // The uploads stay in the bucket for 7 days, and the logged files can be re-run by hand.
        await dispatchFiles(files).catch((error: unknown) => logError('Intake files were not queued', error, { code: 'INTAKE_PHOTOS_NOT_QUEUED', files }));
      }

      logInfo('Ingested public intake submission into workflow', {
        submissionId: result.submissionId,
        itemCount: result.items.length,
        photoCount: photoJobs.reduce((total, job) => total + job.uploadIds.length, 0),
        documentCount: documents.length,
        ignoredFieldCount: ignoredFields.length,
      });
      return jsonOk({ received: true, reference: result.submissionId });
    } catch (error) {
      return toPublicIntakeErrorResponse(error, {
        label: 'Public intake submission',
        message: 'Something went wrong sending your submission. Please try again, or call or email us.',
        code: 'INTAKE_PUBLIC_FAILED',
      });
    }
  };
}

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  return createHandler()(event);
}
