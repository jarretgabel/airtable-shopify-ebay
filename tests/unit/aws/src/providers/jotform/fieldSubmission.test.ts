import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSubmissionFromIntakeFields, isAcceptedImageUrl } from '../../../../../../aws/src/providers/jotform/fieldSubmission.js';
import { mapJotFormSubmissionToWorkflowItems } from '../../../../../../aws/src/providers/jotform/workflowIngestMapper.js';
import { createIngestJotFormFieldsSubmission } from '../../../../../../aws/src/providers/jotform/workflowIngest.js';
import { HttpError } from '../../../../../../aws/src/shared/errors.js';

const sampleFields = {
  name: { first: 'Pat', last: 'Seller' },
  email: 'pat@example.com',
  typeA19: '555-0100',
  zipCode: '97201',
  joinOur: ['Yes'],
  brand243: 'McIntosh',
  model244: 'MC275',
  cosmeticCondition247: 'Excellent condition',
  anyIssues250: 'Minor scratches',
  pictures249: ['https://files.example.com/front.jpg'],
  // JotForm's own form-post naming (q{id}_{name}) is accepted too.
  q234_brand234: 'Marantz',
  q235_model235: '2270',
};

test('intake fields map to the same Airtable fields as a JotForm submission', () => {
  const { submission, ignoredFields } = buildSubmissionFromIntakeFields({ submissionId: 'abc12345', fields: sampleFields });
  assert.equal(submission.id, 'api-abc12345');
  assert.deepEqual(ignoredFields, []);

  const items = mapJotFormSubmissionToWorkflowItems(submission);
  assert.equal(items.length, 2);
  assert.equal(items[0].submissionId, 'api-abc12345-slot1');
  assert.deepEqual(items[0].imageUrls, ['https://files.example.com/front.jpg']);
  assert.equal(items[0].airtableFields['Acquired From'], 'Pat Seller');
  assert.equal(items[0].airtableFields.Make, 'McIntosh');
  assert.equal(items[0].airtableFields['Customer Cosmetic Notes'], 'Excellent condition');
  assert.equal(items[0].airtableFields['Seller Email'], 'pat@example.com');
  assert.equal(items[0].airtableFields['Mailing List Opt In'], true);
  assert.equal(items[0].airtableFields['Workflow Status'], 'Pending Review');
  assert.equal(items[1].airtableFields.Make, 'Marantz');
  assert.equal(items[1].airtableFields['Pick Up ID'], 'api-abc12345');
});

test('intake fields generate a submission id when none is sent and report unknown fields', () => {
  const { submission, ignoredFields } = buildSubmissionFromIntakeFields({ fields: { brand243: 'NAD', favoriteColor: 'blue' } });
  assert.match(submission.id, /^api-[0-9a-f-]{36}$/);
  assert.equal(submission.form_id, 'intake-api');
  assert.deepEqual(ignoredFields, ['favoriteColor']);
});

test('intake fields reject bad input', () => {
  const expectCode = (body: unknown, code: string) => assert.throws(
    () => buildSubmissionFromIntakeFields(body),
    (error: unknown) => error instanceof HttpError && error.code === code && error.statusCode === 400,
  );
  expectCode({}, 'INTAKE_INVALID_FIELDS');
  expectCode({ fields: [] }, 'INTAKE_INVALID_FIELDS');
  expectCode({ submissionId: 'bad id!', fields: {} }, 'INTAKE_INVALID_SUBMISSION_ID');
  expectCode({ fields: { pictures249: ['http://files.example.com/a.jpg'] } }, 'INTAKE_INVALID_IMAGE_URL');
  expectCode({ fields: { brand243: 'a', q243_brand243: 'b' } }, 'INTAKE_DUPLICATE_FIELD');
  expectCode({ fields: { brand243: 'x'.repeat(5001) } }, 'INTAKE_FIELD_TOO_LONG');
});

test('image URLs must be public https hosts', () => {
  assert.equal(isAcceptedImageUrl('https://files.example.com/a.jpg'), true);
  assert.equal(isAcceptedImageUrl('http://files.example.com/a.jpg'), false);
  assert.equal(isAcceptedImageUrl('https://localhost/a.jpg'), false);
  assert.equal(isAcceptedImageUrl('https://169.254.169.254/latest'), false);
  assert.equal(isAcceptedImageUrl('https://[::1]/a.jpg'), false);
  assert.equal(isAcceptedImageUrl('not a url'), false);
});

test('fields ingest rejects submissions with no items before saving anything', async () => {
  let created = 0;
  const ingest = createIngestJotFormFieldsSubmission({
    getConfiguredRecords: async () => [],
    createConfiguredRecord: async () => {
      created += 1;
      throw new Error('should not be called');
    },
  });
  const { submission } = buildSubmissionFromIntakeFields({ fields: { email: 'pat@example.com' } });
  await assert.rejects(ingest(submission), (error: unknown) => error instanceof HttpError && error.code === 'INTAKE_NO_ITEMS');
  assert.equal(created, 0);
});

test('fields ingest saves through the shared workflow path', async () => {
  const createdFields: Array<Record<string, unknown>> = [];
  const ingest = createIngestJotFormFieldsSubmission({
    getConfiguredRecords: async () => [],
    createConfiguredRecord: async (_source, fields) => {
      createdFields.push(fields);
      return { id: `rec-${createdFields.length}`, createdTime: '', fields: { ...fields } };
    },
    updateConfiguredRecord: async (_source, id, fields) => ({ id, createdTime: '', fields }),
    archiveIntakeImagesForRecord: async () => [],
  });
  const { submission } = buildSubmissionFromIntakeFields({ submissionId: 'abc12345', fields: sampleFields });
  const result = await ingest(submission);
  assert.deepEqual(result.items.map((item) => item.action), ['created', 'created']);
  assert.equal(createdFields[0]['JotForm Submission ID'], 'api-abc12345-slot1');
  assert.equal(createdFields[0]['Workflow Source'], 'JotForm');
});

test('only our own Stereo Buyers form is labelled SB form', () => {
  const sourceFor = (formId?: string) => mapJotFormSubmissionToWorkflowItems(
    buildSubmissionFromIntakeFields({ formId, submissionId: 'abc12345', fields: sampleFields }).submission,
  ).map((item) => item.airtableFields['Workflow Source']);
  assert.deepEqual(sourceFor('stereobuyers-web'), ['SB form', 'SB form']);
  assert.deepEqual(sourceFor(), ['JotForm', 'JotForm']);
});

test('create-only saves skip the existing-row lookup', async () => {
  let listed = 0;
  const ingest = createIngestJotFormFieldsSubmission({
    getConfiguredRecords: async () => {
      listed += 1;
      return [];
    },
    createConfiguredRecord: async (_source, fields) => ({ id: 'rec-1', createdTime: '', fields: { ...fields } }),
    updateConfiguredRecord: async (_source, id, fields) => ({ id, createdTime: '', fields }),
    archiveIntakeImagesForRecord: async () => [],
  });
  const { submission } = buildSubmissionFromIntakeFields({ fields: { brand243: 'NAD' } });
  const result = await ingest(submission, { createOnly: true });
  assert.equal(result.items[0].action, 'created');
  assert.equal(listed, 0);
});
