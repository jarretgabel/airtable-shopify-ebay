import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIntakeImageFilename, createIngestJotFormSubmissionWorkflow, parseWorkflowImageMetadata, replaceIntakeImageMetadata, serializeWorkflowImageMetadata } from '../../../../../../aws/src/providers/jotform/workflowIngest.js';
import { HttpError } from '../../../../../../aws/src/shared/errors.js';
import type { JotFormSubmission } from '../../../../../../aws/src/providers/jotform/client.js';

test('refreshing intake preserves saved eBay caches on listing photos', () => {
  const cache = { url: 'https://i.ebayimg.com/photo.jpg', sha256: 'a'.repeat(64) };
  const metadata = parseWorkflowImageMetadata(JSON.stringify([{
    url: 'https://drive.google.com/uc?id=photo', sourceStage: 'photos', ebayHostedImageCache: cache,
  }]));
  const replaced = replaceIntakeImageMetadata(metadata, [{ id: 'intake', url: 'https://drive.google.com/uc?id=intake', filename: 'intake.jpg' }]);
  const saved = JSON.parse(serializeWorkflowImageMetadata(replaced));
  assert.deepEqual(saved.find((entry: { sourceStage: string }) => entry.sourceStage === 'photos').ebayHostedImageCache, cache);
});

function buildSubmission(overrides: Partial<JotFormSubmission> = {}): JotFormSubmission {
  return {
    id: 'sub-123',
    form_id: 'form-abc',
    ip: '127.0.0.1',
    created_at: '2026-05-28 12:00:00',
    status: 'ACTIVE',
    new: '1',
    flag: '0',
    notes: '',
    answers: {
      // Shared fields — filled once per submission
      '3': {
        name: 'name',
        order: '3',
        text: 'Name',
        type: 'control_fullname',
        answer: 'Pat Seller',
        prettyFormat: 'Pat Seller',
      },
      // Slot 1 item fields (order range 40-49)
      '243': {
        name: 'brand243',
        order: '40',
        text: 'Brand',
        type: 'control_textbox',
        answer: 'McIntosh',
      },
      '244': {
        name: 'model244',
        order: '41',
        text: 'Model',
        type: 'control_textbox',
        answer: 'MC275',
      },
      '247': {
        name: 'cosmeticCondition247',
        order: '44',
        text: 'Cosmetic Condition',
        type: 'control_dropdown',
        answer: 'Excellent condition',
      },
      '249': {
        name: 'pictures249',
        order: '46',
        text: 'Pictures',
        type: 'control_fileupload',
        answer: ['https://files.example.com/front.jpg', 'https://files.example.com/rear.jpg'],
      },
      '250': {
        name: 'anyIssues250',
        order: '47',
        text: 'Any issues? Anything else included?',
        type: 'control_textarea',
        answer: 'Minor cosmetic scratches',
      },
    },
    ...overrides,
  };
}

function buildRecord(id: string, fields: Record<string, unknown>) {
  return {
    id,
    createdTime: '2026-05-28T12:00:00.000Z',
    fields,
  };
}

test('workflowIngest creates a workflow row and persists archived intake metadata for a new submission', async () => {
  const createCalls: Array<Record<string, unknown>> = [];
  const updateCalls: Array<{ recordId: string; fields: Record<string, unknown> }> = [];
  const archiveCalls: Array<{ recordId: string; imageUrls: string[] }> = [];

  const ingest = createIngestJotFormSubmissionWorkflow({
    getSubmission: async () => buildSubmission(),
    getConfiguredRecords: async () => [],
    createConfiguredRecord: async (_source, fields) => {
      createCalls.push(fields);
      return buildRecord('rec-new-1', fields);
    },
    updateConfiguredRecord: async (_source, recordId, fields) => {
      updateCalls.push({ recordId, fields });
      return buildRecord(recordId, fields);
    },
    archiveIntakeImagesForRecord: async (recordId, imageUrls) => {
      archiveCalls.push({ recordId, imageUrls });
      return [
        { id: 'drive-1', url: 'https://drive.google.com/uc?export=view&id=drive-1', filename: 'front.jpg' },
        { id: 'drive-2', url: 'https://drive.google.com/uc?export=view&id=drive-2', filename: 'rear.jpg' },
      ];
    },
  });

  const result = await ingest('form-abc', 'sub-123');

  assert.equal(createCalls.length, 1);
  assert.equal(updateCalls.length, 1);
  assert.equal(archiveCalls.length, 1);
  assert.equal(archiveCalls[0]?.recordId, 'rec-new-1');
  assert.deepEqual(archiveCalls[0]?.imageUrls, ['https://files.example.com/front.jpg', 'https://files.example.com/rear.jpg']);
  assert.equal(createCalls[0]?.['Workflow Source'], 'JotForm');
  assert.equal(createCalls[0]?.['Workflow Status'], 'Pending Review');
  assert.equal(createCalls[0]?.['JotForm Submission ID'], 'sub-123-slot1');
  assert.equal(createCalls[0]?.['Pick Up ID'], 'sub-123');
  assert.equal(createCalls[0]?.['Item Title'], 'McIntosh MC275');
  const metadataPayload = String(updateCalls[0]?.fields['Workflow Image Metadata JSON'] || '');
  const metadata = JSON.parse(metadataPayload) as Array<Record<string, unknown>>;
  assert.equal(metadata.length, 2);
  assert.equal(metadata[0]?.sourceStage, 'intake');
  assert.equal(metadata[0]?.includedInListing, false);
  assert.deepEqual(result, {
    formId: 'form-abc',
    submissionId: 'sub-123',
    items: [{ recordId: 'rec-new-1', submissionId: 'sub-123-slot1', action: 'created', imageCount: 2 }],
  });
});

test('workflowIngest updates an existing pending-review row and replaces intake metadata', async () => {
  const updateCalls: Array<{ recordId: string; fields: Record<string, unknown> }> = [];
  const existingMetadata = JSON.stringify([
    {
      attachmentId: 'old-intake',
      url: 'https://drive.google.com/uc?export=view&id=old-intake',
      filename: 'old-intake.jpg',
      alt: '',
      sortOrder: 1,
      sourceStage: 'intake',
      includedInListing: false,
    },
    {
      attachmentId: 'testing-1',
      url: 'https://drive.google.com/uc?export=view&id=testing-1',
      filename: 'testing.jpg',
      alt: '',
      sortOrder: 2,
      sourceStage: 'testing',
      includedInListing: true,
    },
  ]);

  const ingest = createIngestJotFormSubmissionWorkflow({
    getSubmission: async () => buildSubmission(),
    getConfiguredRecords: async () => [buildRecord('rec-existing-1', {
      'JotForm Submission ID': 'sub-123-slot1',
      'Workflow Status': 'Pending Review',
      'Workflow Image Metadata JSON': existingMetadata,
    })],
    createConfiguredRecord: async () => {
      throw new Error('createConfiguredRecord should not be called for existing rows');
    },
    updateConfiguredRecord: async (_source, recordId, fields) => {
      updateCalls.push({ recordId, fields });
      return buildRecord(recordId, fields);
    },
    archiveIntakeImagesForRecord: async () => [
      { id: 'drive-new', url: 'https://drive.google.com/uc?export=view&id=drive-new', filename: 'new-intake.jpg' },
    ],
  });

  const result = await ingest('form-abc', 'sub-123');

  assert.equal(updateCalls.length, 2);
  assert.equal(updateCalls[0]?.recordId, 'rec-existing-1');
  assert.equal(updateCalls[0]?.fields['Workflow Status'], 'Pending Review');
  assert.equal(updateCalls[0]?.fields['Item Title'], 'McIntosh MC275');
  const metadataPayload = String(updateCalls[1]?.fields['Workflow Image Metadata JSON'] || '');
  const metadata = JSON.parse(metadataPayload) as Array<Record<string, unknown>>;
  assert.equal(metadata.length, 2);
  assert.equal(metadata[0]?.attachmentId, 'drive-new');
  assert.equal(metadata[0]?.sourceStage, 'intake');
  assert.equal(metadata[1]?.attachmentId, 'testing-1');
  assert.equal(metadata[1]?.sourceStage, 'testing');
  assert.deepEqual(result, {
    formId: 'form-abc',
    submissionId: 'sub-123',
    items: [{ recordId: 'rec-existing-1', submissionId: 'sub-123-slot1', action: 'updated', imageCount: 2 }],
  });
});

test('workflowIngest skips rows that have already advanced beyond pending review', async () => {
  let archiveCalled = false;
  let createCalled = false;
  let updateCalled = false;

  const ingest = createIngestJotFormSubmissionWorkflow({
    getSubmission: async () => buildSubmission(),
    getConfiguredRecords: async () => [buildRecord('rec-existing-2', {
      'JotForm Submission ID': 'sub-123-slot1',
      'Workflow Status': 'Testing In Progress',
    })],
    createConfiguredRecord: async () => {
      createCalled = true;
      return buildRecord('rec-unexpected', {});
    },
    updateConfiguredRecord: async () => {
      updateCalled = true;
      return buildRecord('rec-unexpected', {});
    },
    archiveIntakeImagesForRecord: async () => {
      archiveCalled = true;
      return [];
    },
  });

  const result = await ingest('form-abc', 'sub-123');

  assert.equal(createCalled, false);
  assert.equal(updateCalled, false);
  assert.equal(archiveCalled, false);
  assert.deepEqual(result, {
    formId: 'form-abc',
    submissionId: 'sub-123',
    items: [{ recordId: 'rec-existing-2', submissionId: 'sub-123-slot1', action: 'skipped', imageCount: 2 }],
  });
});

test('every seller photo gets its own file name, and a re-run reuses it', () => {
  const base = 'https://www.jotform.com/uploads/Sellers/1/2';
  const urls = [`${base}/IMG_7850.jpeg`, `${base}/IMG_7852.jpeg`, `${base}/DSCF1234.JPG`, `${base}/other/IMG_7850.jpeg`];
  const names = urls.map((url) => buildIntakeImageFilename(url, 'intake-1.jpg'));
  assert.equal(new Set(names).size, urls.length);
  assert.deepEqual(urls.map((url) => buildIntakeImageFilename(url, 'intake-9.jpg')), names);
  for (const name of names) assert.match(name, /^[a-z0-9-]+-[0-9a-f]{10}\.jpg$/);
  assert.match(buildIntakeImageFilename('not a link', 'intake-1.jpg'), /-[0-9a-f]{10}\.jpg$/);
});

test('every item is saved before any photo is copied, with one lookup of existing rows', async () => {
  const steps: string[] = [];
  const slot = (first: number, order: number, brand: string) => ({
    [String(first)]: { name: `brand${first}`, order: String(order), text: 'Brand', type: 'control_textbox', answer: brand },
    [String(first + 1)]: { name: `model${first + 1}`, order: String(order + 1), text: 'Model', type: 'control_textbox', answer: 'One' },
    [String(first + 6)]: { name: `pictures${first + 6}`, order: String(order + 6), text: 'Pictures', type: 'control_fileupload', answer: [`https://files.example.com/${brand}.jpg`] },
  });
  const ingest = createIngestJotFormSubmissionWorkflow({
    getSubmission: async () => buildSubmission({ answers: { ...slot(243, 40, 'McIntosh'), ...slot(234, 31, 'Marantz') } }),
    getConfiguredRecords: async () => { steps.push('lookup'); return []; },
    createConfiguredRecord: async (_source, fields) => { steps.push('create'); return buildRecord(`rec-${steps.length}`, fields); },
    updateConfiguredRecord: async (_source, recordId, fields) => buildRecord(recordId, fields),
    archiveIntakeImagesForRecord: async () => { steps.push('photos'); return []; },
  });
  await ingest('form-abc', 'sub-123');
  assert.deepEqual(steps, ['lookup', 'create', 'create', 'photos', 'photos']);
});

function buildRetryHarness(responses: Array<JotFormSubmission | HttpError | null>) {
  const calls = { fetches: 0, waits: [] as number[], created: [] as unknown[], lookups: 0 };
  const ingest = createIngestJotFormSubmissionWorkflow({
    getSubmission: async () => {
      const response = responses[Math.min(calls.fetches, responses.length - 1)];
      calls.fetches += 1;
      if (response instanceof HttpError) throw response;
      return response as JotFormSubmission;
    },
    wait: async (ms) => { calls.waits.push(ms); },
    getConfiguredRecords: async () => { calls.lookups += 1; return []; },
    createConfiguredRecord: async (_source, fields) => {
      calls.created.push(fields['JotForm Submission ID']);
      return buildRecord('rec-new-1', fields);
    },
    updateConfiguredRecord: async (_source, recordId, fields) => buildRecord(recordId, fields),
    archiveIntakeImagesForRecord: async () => [],
  });
  return { calls, ingest };
}

const blankAnswers: JotFormSubmission['answers'] = {
  '243': { name: 'brand243', order: '40', text: 'Brand', type: 'control_textbox' },
  '244': { name: 'model244', order: '41', text: 'Model', type: 'control_textbox', answer: ' ' },
  '249': { name: 'pictures249', order: '46', text: 'Pictures', type: 'control_fileupload', answer: [] },
};

test('a submission that is empty at first is read again and saved once', async () => {
  const { calls, ingest } = buildRetryHarness([
    buildSubmission({ answers: {} }),
    buildSubmission({ answers: blankAnswers }),
    buildSubmission(),
  ]);
  const result = await ingest('form-abc', 'sub-123');
  assert.deepEqual(calls.waits, [2000, 4000]);
  assert.equal(calls.fetches, 3);
  assert.deepEqual(calls.created, ['sub-123-slot1']);
  assert.equal(result.items.length, 1);
});

test('a submission that stays empty stops after the last retry with an error and saves nothing', async () => {
  for (const empty of [null, buildSubmission({ answers: {} }), buildSubmission({ answers: blankAnswers })]) {
    const { calls, ingest } = buildRetryHarness([empty]);
    await assert.rejects(ingest('form-abc', 'sub-123'), { statusCode: 502, code: 'JOTFORM_SUBMISSION_EMPTY' });
    assert.deepEqual(calls.waits, [2000, 4000, 8000]);
    assert.equal(calls.fetches, 4);
    assert.deepEqual(calls.created, []);
    assert.equal(calls.lookups, 0);
  }
});

test('a normal submission is read once with no wait', async () => {
  const { calls, ingest } = buildRetryHarness([buildSubmission()]);
  await ingest('form-abc', 'sub-123');
  assert.equal(calls.fetches, 1);
  assert.deepEqual(calls.waits, []);
  assert.deepEqual(calls.created, ['sub-123-slot1']);
});

test('answers without a brand or model finish without an error or a blank item', async () => {
  const { calls, ingest } = buildRetryHarness([buildSubmission({
    answers: { '3': { name: 'name', order: '3', text: 'Name', type: 'control_fullname', answer: { first: 'Pat', last: 'Seller' } } },
  })]);
  assert.deepEqual((await ingest('form-abc', 'sub-123')).items, []);
  assert.equal(calls.fetches, 4);
  assert.deepEqual(calls.created, []);
});

function jotFormHttpError(statusCode: number): HttpError {
  return new HttpError(statusCode, `JotForm API error: HTTP ${statusCode} on /submission/sub-123`, {
    service: 'jotform', code: 'JOTFORM_HTTP_ERROR', retryable: statusCode >= 500,
  });
}

test('a submission JotForm cannot find at first is read again and saved once', async () => {
  const { calls, ingest } = buildRetryHarness([jotFormHttpError(404), buildSubmission({ answers: {} }), buildSubmission()]);
  const result = await ingest('form-abc', 'sub-123');
  assert.deepEqual(calls.waits, [2000, 4000]);
  assert.equal(calls.fetches, 3);
  assert.deepEqual(calls.created, ['sub-123-slot1']);
  assert.equal(result.items.length, 1);
});

test('a submission JotForm never finds raises the 404 after the last retry and saves nothing', async () => {
  const { calls, ingest } = buildRetryHarness([jotFormHttpError(404)]);
  await assert.rejects(ingest('form-abc', 'sub-123'), { statusCode: 404, code: 'JOTFORM_HTTP_ERROR' });
  assert.deepEqual(calls.waits, [2000, 4000, 8000]);
  assert.equal(calls.fetches, 4);
  assert.deepEqual(calls.created, []);
  assert.equal(calls.lookups, 0);
});

test('other JotForm errors are raised at once without a retry', async () => {
  for (const statusCode of [401, 403, 429, 500]) {
    const { calls, ingest } = buildRetryHarness([jotFormHttpError(statusCode)]);
    await assert.rejects(ingest('form-abc', 'sub-123'), { statusCode });
    assert.equal(calls.fetches, 1);
    assert.deepEqual(calls.waits, []);
  }
});
