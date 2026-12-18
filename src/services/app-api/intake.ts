import { postJson } from './http';

export interface IntakeRequestBody {
  submissionId?: string;
  fields: Record<string, string | string[]>;
}

export interface IntakeTestItemPreview {
  submissionId: string;
  airtableFields: Record<string, unknown>;
  imageUrls: string[];
}

export interface IntakeTestItemResult {
  recordId: string;
  submissionId: string;
  action: 'created' | 'updated' | 'skipped';
  imageCount: number;
}

export interface IntakeTestResponse {
  dryRun: boolean;
  formId: string;
  submissionId: string;
  ignoredFields: string[];
  preview: IntakeTestItemPreview[];
  items: IntakeTestItemResult[];
}

// Developer-only: maps (dryRun) or saves an intake API body using the signed-in session.
export async function submitIntakeTest(body: IntakeRequestBody, dryRun: boolean): Promise<IntakeTestResponse> {
  return postJson<IntakeTestResponse>('/api/intake/test-submissions', { ...body, dryRun });
}
