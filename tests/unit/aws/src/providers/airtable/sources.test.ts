import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../../../../../../aws/src/shared/errors.js';
import { USED_GEAR_POST_PUBLISH_FIELDS } from '../../../../../../aws/src/shared/contracts/usedGearPostPublish.js';
import {
  airtableSourceDependencies,
  clearAirtableSourceCaches,
  getConfiguredRecords,
  getConfiguredRecordsSummary,
  updateConfiguredRecord,
  uploadConfiguredAttachment,
} from '../../../../../../aws/src/providers/airtable/sources.js';

beforeEach(() => {
  clearAirtableSourceCaches();
});

function buildRecord(fields: Record<string, unknown>) {
  return {
    id: 'rec123',
    createdTime: new Date().toISOString(),
    fields,
  };
}

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

test('getConfiguredRecordsSummary counts eBay approvals using alternate approved field names', async () => {
  const original = airtableSourceDependencies.getRecords;

  airtableSourceDependencies.getRecords = async () => [
    buildRecord({ 'eBay Approved': true }),
    buildRecord({ Approved: 'yes' }),
    buildRecord({ 'Shopify Approved': false }),
  ];

  try {
    const summary = await getConfiguredRecordsSummary('approval-ebay');
    assert.deepEqual(summary, { total: 3, approved: 2, pending: 1 });
  } finally {
    airtableSourceDependencies.getRecords = original;
  }
});

test('getConfiguredRecordsSummary counts Shopify approvals using Shopify Approved before fallback', async () => {
  const original = airtableSourceDependencies.getRecords;

  airtableSourceDependencies.getRecords = async () => [
    buildRecord({ 'Shopify Approved': 'Approved' }),
    buildRecord({ 'Shopify Approved': 'Pending' }),
    buildRecord({ Approved: true }),
  ];

  try {
    const summary = await getConfiguredRecordsSummary('approval-shopify');
    assert.deepEqual(summary, { total: 3, approved: 2, pending: 1 });
  } finally {
    airtableSourceDependencies.getRecords = original;
  }
});

test('uploadConfiguredAttachment supports used-gear-workflow sources', async () => {
  const original = airtableSourceDependencies.uploadAttachment;
  const originalWorkflowReference = process.env.AIRTABLE_COMBINED_LISTINGS_TABLE_REF;
  const originalWorkflowTableName = process.env.AIRTABLE_COMBINED_LISTINGS_TABLE_NAME;
  const originalBaseId = process.env.AIRTABLE_BASE_ID;
  const calls: Array<{ baseId: string; recordId: string; fieldId: string }> = [];

  process.env.AIRTABLE_COMBINED_LISTINGS_TABLE_REF = 'appWorkflow/tblWorkflow';
  process.env.AIRTABLE_COMBINED_LISTINGS_TABLE_NAME = 'Workflow Table';
  process.env.AIRTABLE_BASE_ID = '';
  airtableSourceDependencies.uploadAttachment = async (baseId, recordId, fieldId) => {
    calls.push({ baseId, recordId, fieldId });
  };

  try {
    await uploadConfiguredAttachment('used-gear-workflow', 'recWorkflow1', 'fld1zIzmZEciQECah', {
      filename: 'photo.jpg',
      contentType: 'image/jpeg',
      file: 'abc123',
    });

    assert.deepEqual(calls, [{
      baseId: 'appWorkflow',
      recordId: 'recWorkflow1',
      fieldId: 'fld1zIzmZEciQECah',
    }]);
  } finally {
    airtableSourceDependencies.uploadAttachment = original;
    restoreEnv('AIRTABLE_COMBINED_LISTINGS_TABLE_REF', originalWorkflowReference);
    restoreEnv('AIRTABLE_COMBINED_LISTINGS_TABLE_NAME', originalWorkflowTableName);
    restoreEnv('AIRTABLE_BASE_ID', originalBaseId);
  }
});

test('getConfiguredRecords resolves inventory-directory through the combined listings source', async () => {
  const original = airtableSourceDependencies.getRecords;
  const originalInventoryReference = process.env.AIRTABLE_COMBINED_LISTINGS_TABLE_REF;
  const originalInventoryTableName = process.env.AIRTABLE_COMBINED_LISTINGS_TABLE_NAME;
  const originalBaseId = process.env.AIRTABLE_BASE_ID;
  const calls: Array<{ baseId: string; tableName: string; viewId?: string; fields?: string[] }> = [];

  process.env.AIRTABLE_COMBINED_LISTINGS_TABLE_REF = 'apprsAm2FOohEmL2u/tbl0K0nFQL64jQMx8/viwZdrQSBohX1m35D';
  process.env.AIRTABLE_COMBINED_LISTINGS_TABLE_NAME = 'tbl0K0nFQL64jQMx8';
  process.env.AIRTABLE_BASE_ID = 'appLocalBase';
  airtableSourceDependencies.getRecords = async (baseId, tableName, viewId, options) => {
    calls.push({ baseId, tableName, viewId, fields: options?.fields });
    return [];
  };

  try {
    await getConfiguredRecords('inventory-directory', { fields: ['SKU', 'Status'] });

    assert.deepEqual(calls, [{
      baseId: 'apprsAm2FOohEmL2u',
      tableName: 'tbl0K0nFQL64jQMx8',
      viewId: 'viwZdrQSBohX1m35D',
      fields: ['SKU', 'Status'],
    }]);
  } finally {
    airtableSourceDependencies.getRecords = original;
    restoreEnv('AIRTABLE_COMBINED_LISTINGS_TABLE_REF', originalInventoryReference);
    restoreEnv('AIRTABLE_COMBINED_LISTINGS_TABLE_NAME', originalInventoryTableName);
    restoreEnv('AIRTABLE_BASE_ID', originalBaseId);
  }
});

test('getConfiguredRecords drops unknown requested fields and retries', async () => {
  const original = airtableSourceDependencies.getRecords;
  const calls: string[][] = [];

  airtableSourceDependencies.getRecords = async (_baseId, _tableName, _viewId, options) => {
    const fields = options?.fields ?? [];
    calls.push(fields);

    if (fields.includes('Approved')) {
      throw new HttpError(422, 'Unknown field name: "Approved"', {
        service: 'airtable',
        code: 'AIRTABLE_HTTP_ERROR',
      });
    }

    return [buildRecord({ 'Workflow Status': 'Pending' })];
  };

  try {
    const records = await getConfiguredRecords('approval-combined', {
      fields: ['Workflow Status', 'Approved', 'eBay Offer Status'],
    });

    assert.equal(records.length, 1);
    assert.deepEqual(calls, [
      ['Workflow Status', 'Approved', 'eBay Offer Status'],
      ['Workflow Status', 'eBay Offer Status'],
    ]);
  } finally {
    airtableSourceDependencies.getRecords = original;
  }
});

test('getConfiguredRecords drops multiple unknown fields from plural Airtable errors', async () => {
  const original = airtableSourceDependencies.getRecords;
  const calls: string[][] = [];

  airtableSourceDependencies.getRecords = async (_baseId, _tableName, _viewId, options) => {
    const fields = options?.fields ?? [];
    calls.push(fields);

    if (fields.includes('Approved') || fields.includes('Shopify Approved')) {
      throw new HttpError(422, 'Unknown field names: Approved, Shopify Approved', {
        service: 'airtable',
        code: 'AIRTABLE_HTTP_ERROR',
      });
    }

    return [buildRecord({ 'Workflow Status': 'Pending' })];
  };

  try {
    const records = await getConfiguredRecords('approval-combined', {
      fields: ['Workflow Status', 'Approved', 'Shopify Approved', 'eBay Offer Status'],
    });

    assert.equal(records.length, 1);
    assert.deepEqual(calls, [
      ['Workflow Status', 'Approved', 'Shopify Approved', 'eBay Offer Status'],
      ['Workflow Status', 'eBay Offer Status'],
    ]);
  } finally {
    airtableSourceDependencies.getRecords = original;
  }
});

test('getConfiguredRecords caches unknown field names to skip repeat retry calls', async () => {
  const original = airtableSourceDependencies.getRecords;
  const calls: string[][] = [];

  airtableSourceDependencies.getRecords = async (_baseId, _tableName, _viewId, options) => {
    const fields = options?.fields ?? [];
    calls.push(fields);

    if (fields.includes('Approved')) {
      throw new HttpError(422, 'Unknown field name: "Approved"', {
        service: 'airtable',
        code: 'AIRTABLE_HTTP_ERROR',
      });
    }

    return [buildRecord({ 'Workflow Status': 'Pending' })];
  };

  try {
    const request = {
      fields: ['Workflow Status', 'Approved', 'eBay Offer Status'],
    };

    const firstRecords = await getConfiguredRecords('approval-combined', request);
    const secondRecords = await getConfiguredRecords('approval-combined', request);

    assert.equal(firstRecords.length, 1);
    assert.equal(secondRecords.length, 1);
    assert.deepEqual(calls, [
      ['Workflow Status', 'Approved', 'eBay Offer Status'],
      ['Workflow Status', 'eBay Offer Status'],
      ['Workflow Status', 'eBay Offer Status'],
    ]);
  } finally {
    airtableSourceDependencies.getRecords = original;
  }
});

for (const priceField of ['Shopify Price', 'Shopify REST Variant 1 Price', 'Shopify Variant 1 Price', 'shopify_rest_variant_1_price']) {
  test(`updateConfiguredRecord surfaces unknown ${priceField} on fresh and cached writes instead of silently saving only other fields`, async () => {
    const original = airtableSourceDependencies.updateRecord;
    const calls: Array<Record<string, unknown>> = [];
    airtableSourceDependencies.updateRecord = async (_base, _table, _id, fields) => {
      calls.push({ ...fields });
      if (priceField in fields) {
        throw new HttpError(422, `Unknown field name: "${priceField}"`, {
          service: 'airtable', code: 'AIRTABLE_HTTP_ERROR', retryable: false,
        });
      }
      return buildRecord(fields);
    };

    try {
      const fields = { [priceField]: 3500, Description: 'Revised copy' };
      for (let attempt = 0; attempt < 2; attempt += 1) {
        await assert.rejects(
          updateConfiguredRecord('approval-combined', 'rec123', fields),
          (error: unknown) => error instanceof HttpError
            && error.statusCode === 422 && error.message.includes(priceField),
        );
      }
      assert.deepEqual(calls, [fields]);
    } finally {
      airtableSourceDependencies.updateRecord = original;
    }
  });
}

test('updateConfiguredRecord drops unknown fields and retries inside the provider', async () => {
  const original = airtableSourceDependencies.updateRecord;
  const originalReference = process.env.AIRTABLE_COMBINED_LISTINGS_TABLE_REF;
  const originalTableName = process.env.AIRTABLE_COMBINED_LISTINGS_TABLE_NAME;
  const calls: Array<Record<string, unknown>> = [];

  process.env.AIRTABLE_COMBINED_LISTINGS_TABLE_REF = 'appWorkflow/tblWorkflow';
  process.env.AIRTABLE_COMBINED_LISTINGS_TABLE_NAME = 'Workflow Table';
  airtableSourceDependencies.updateRecord = async (_baseId, _tableName, recordId, fields) => {
    calls.push({ ...fields });
    if ('Shopify REST Published Scope' in fields) {
      throw new HttpError(422, 'Unknown field name: "Shopify REST Published Scope"', {
        service: 'airtable',
        code: 'AIRTABLE_HTTP_ERROR',
      });
    }

    return { id: recordId, createdTime: 'now', fields };
  };

  try {
    const record = await updateConfiguredRecord('approval-combined', 'rec123', {
      'Workflow Status': 'Listed, Shopify',
      'Shopify REST Published Scope': 'web',
    }, { typecast: true });

    assert.equal(record.fields['Workflow Status'], 'Listed, Shopify');
    assert.deepEqual(calls, [
      {
        'Workflow Status': 'Listed, Shopify',
        'Shopify REST Published Scope': 'web',
      },
      {
        'Workflow Status': 'Listed, Shopify',
      },
    ]);
  } finally {
    airtableSourceDependencies.updateRecord = original;
    restoreEnv('AIRTABLE_COMBINED_LISTINGS_TABLE_REF', originalReference);
    restoreEnv('AIRTABLE_COMBINED_LISTINGS_TABLE_NAME', originalTableName);
  }
});

test('getConfiguredRecords applies ready-for-publishing subset filter for approval-combined', async () => {
  const original = airtableSourceDependencies.getRecords;
  const calls: Array<{ fields?: string[]; filterByFormula?: string }> = [];

  airtableSourceDependencies.getRecords = async (_baseId, _tableName, _viewId, options) => {
    calls.push({
      fields: options?.fields,
      filterByFormula: options?.filterByFormula,
    });
    return [buildRecord({ 'Workflow Status': 'Approved for Publish', Title: 'Amp' })];
  };

  try {
    const records = await getConfiguredRecords('approval-combined', {
      fields: ['Workflow Status', 'Title'],
      subset: 'ready-for-publishing',
    });

    assert.equal(records.length, 1);
    assert.deepEqual(calls, [{
      fields: ['Workflow Status', 'Title'],
      filterByFormula: "OR({Workflow Status}='Awaiting Pre-Listing Review', {Workflow Status}='Approved for Publish')",
    }]);
  } finally {
    airtableSourceDependencies.getRecords = original;
  }
});

test('getConfiguredRecords filters the post-publish subset without limiting the number of records', async () => {
  const original = airtableSourceDependencies.getRecords;
  const calls: Array<{ fields?: string[]; filterByFormula?: string; maxRecords?: number }> = [];
  airtableSourceDependencies.getRecords = async (_base, _table, _view, options) => {
    calls.push({ fields: options?.fields, filterByFormula: options?.filterByFormula, maxRecords: options?.maxRecords });
    return [];
  };

  try {
    await getConfiguredRecords('used-gear-workflow', { subset: 'post-publish' });
    assert.deepEqual(calls, [{
      fields: [...USED_GEAR_POST_PUBLISH_FIELDS],
      filterByFormula: "OR({Workflow Status}='Listed, Shopify', {Workflow Status}='Listed, eBay', {Workflow Status}='Stale Listing, Shopify', {Workflow Status}='Stale Listing, eBay', {Workflow Status}='Sold - Ready to Ship', {Workflow Status}='Shipped')",
      maxRecords: undefined,
    }]);
    await assert.rejects(
      getConfiguredRecords('approval-combined', { subset: 'post-publish' }),
      /post-publish subset is only supported for used-gear-workflow/,
    );
  } finally {
    airtableSourceDependencies.getRecords = original;
  }
});

test('getConfiguredRecords canonicalizes search fields against metadata before building filter formulas', async () => {
  const originalGetRecords = airtableSourceDependencies.getRecords;
  const originalGetTableMetadata = airtableSourceDependencies.getTableMetadata;
  const calls: Array<{ filterByFormula?: string }> = [];

  airtableSourceDependencies.getTableMetadata = async () => [
    { id: 'fldTitle', name: 'Title', type: 'singleLineText' },
    { id: 'fldShopifyRestTitle', name: 'Shopify REST Title', type: 'singleLineText' },
    { id: 'fldBrand', name: 'Brand', type: 'singleLineText' },
  ];
  airtableSourceDependencies.getRecords = async (_baseId, _tableName, _viewId, options) => {
    calls.push({ filterByFormula: options?.filterByFormula });
    return [];
  };

  try {
    await getConfiguredRecords('approval-combined', {
      searchQuery: '11796',
      searchFields: ['title', 'shopify rest title', 'brand', 'unknown field'],
    });

    assert.equal(calls.length, 1);
    assert.equal(
      calls[0]?.filterByFormula,
      'OR(SEARCH("11796", LOWER({Title}&"")) > 0,SEARCH("11796", LOWER({Shopify REST Title}&"")) > 0,SEARCH("11796", LOWER({Brand}&"")) > 0)',
    );
  } finally {
    airtableSourceDependencies.getRecords = originalGetRecords;
    airtableSourceDependencies.getTableMetadata = originalGetTableMetadata;
  }
});

test('getConfiguredRecords skips search formula when no requested search fields exist in metadata', async () => {
  const originalGetRecords = airtableSourceDependencies.getRecords;
  const originalGetTableMetadata = airtableSourceDependencies.getTableMetadata;
  const calls: Array<{ filterByFormula?: string }> = [];

  airtableSourceDependencies.getTableMetadata = async () => [
    { id: 'fldSku', name: 'SKU', type: 'singleLineText' },
  ];
  airtableSourceDependencies.getRecords = async (_baseId, _tableName, _viewId, options) => {
    calls.push({ filterByFormula: options?.filterByFormula });
    return [];
  };

  try {
    await getConfiguredRecords('approval-combined', {
      searchQuery: '11796',
      searchFields: ['title', 'shopify title'],
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.filterByFormula, undefined);
  } finally {
    airtableSourceDependencies.getRecords = originalGetRecords;
    airtableSourceDependencies.getTableMetadata = originalGetTableMetadata;
  }
});