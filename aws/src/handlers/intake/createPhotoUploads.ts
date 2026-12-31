import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { createDocumentUploadLinks, parseDocumentUploadRequests } from '../../providers/intake/documentUploads.js';
import { reservePhotoUploads, uploadsUnavailable } from '../../providers/intake/photoUploadLimits.js';
import { createPhotoUploadLinks, getPhotoUploadStoreFromEnv, parsePhotoUploadRequests } from '../../providers/intake/photoUploads.js';
import type { MediaStore } from '../../providers/media/mediaStore.js';
import { jsonOk } from '../../shared/http.js';
import { logInfo } from '../../shared/logging.js';
import { readClientIp } from './intakeRequest.js';
import { detectBotTrap, publicIntakeError, readPublicIntakeRequest, toPublicIntakeErrorResponse } from './publicIntakeGuard.js';

interface CreatePhotoUploadsDependencies {
  now?: () => number;
  store?: MediaStore | null;
  reserve?: typeof reservePhotoUploads;
}

export function createHandler(dependencies: CreatePhotoUploadsDependencies = {}) {
  const now = dependencies.now ?? Date.now;
  const reserve = dependencies.reserve ?? reservePhotoUploads;

  return async function createPhotoUploadsHandler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
    try {
      const { body, hashKey } = readPublicIntakeRequest(event);
      const trap = detectBotTrap(body, now());
      if (trap) {
        logInfo('Public photo upload trapped', { code: 'INTAKE_PUBLIC_TRAPPED', reason: trap });
        throw publicIntakeError(400, 'Please reload the page and try again.', 'INTAKE_PUBLIC_INVALID_FORM');
      }

      const documents = parseDocumentUploadRequests(body.documents);
      const photos = documents.length > 0 && body.photos === undefined ? [] : parsePhotoUploadRequests(body.photos);
      const store = dependencies.store === undefined ? getPhotoUploadStoreFromEnv() : dependencies.store;
      if (!store) throw uploadsUnavailable();
      await reserve(readClientIp(event), photos.length + documents.length, { hashKey });
      return jsonOk({
        uploads: await createPhotoUploadLinks(store, photos),
        ...(documents.length > 0 ? { documentUploads: await createDocumentUploadLinks(store, documents) } : {}),
      });
    } catch (error) {
      return toPublicIntakeErrorResponse(error, {
        label: 'Public photo upload',
        message: "Files can't be uploaded right now. You can remove them and send your request without them.",
        code: 'INTAKE_UPLOADS_FAILED',
      });
    }
  };
}

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  return createHandler()(event);
}
