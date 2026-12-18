import { describe, expect, it } from 'vitest';
import { buildWorkflowGuideContentFromRecords, buildUserGuideEditableRecords } from '@/services/userGuideContent';
import type { AirtableRecord } from '@/types/airtable';

function buildRecord(id: string, fields: Record<string, unknown>): AirtableRecord {
  return {
    id,
    createdTime: '2026-05-27T00:00:00.000Z',
    fields,
  };
}

describe('userGuideContent', () => {
  it('maps seeded Airtable rows into workflow guide content', () => {
    const content = buildWorkflowGuideContentFromRecords([
      buildRecord('rec-role-admin', {
        'Content Key': 'role-guide.admin',
        'Content Type': 'role-guide',
        'Role Summary': 'Admin Airtable summary.',
        'Quick Start Title': 'Admin quick start from Airtable',
        'Quick Start Summary': 'Admin Airtable quick start summary.',
        'Quick Start Item 1': 'First Airtable item',
        'Flow Summary': 'Admin flow summary from Airtable.',
        'Flow Step 1 Title': 'Airtable first step',
        'Flow Step 1 Detail': 'Airtable first step detail',
        'Question 1': 'Airtable admin question?',
        'Answer 1': 'Airtable admin answer.',
      }),
      buildRecord('rec-page-dashboard', {
        'Content Key': 'page-guide.01',
        'Content Type': 'page-guide',
        Name: 'Page - Dashboard Airtable',
        Summary: 'Dashboard summary from Airtable.',
        'Module 1': 'Airtable module 1',
        'Workflow Use 1': 'Airtable workflow use 1',
        'Page 1': 'dashboard',
      }),
    ]);

    expect(content.roleGuides.admin.roleSummary).toBe('Admin Airtable summary.');
    expect(content.roleGuides.admin.quickStartTitle).toBe('Admin quick start from Airtable');
    expect(content.roleGuides.admin.flowSteps[0].title).toBe('Airtable first step');
    expect(content.roleGuides.admin.questions[0].question).toBe('Airtable admin question?');
    expect(content.pageCards[0].title).toBe('Dashboard Airtable');
    expect(content.pageCards[0].summary).toBe('Dashboard summary from Airtable.');
    expect(content.pageCards[0].modules[0]).toBe('Airtable module 1');
  });

  it('builds editable records with sort order and editable fields', () => {
    const records = buildUserGuideEditableRecords([
      buildRecord('rec-page-dashboard', {
        Name: 'Page - Dashboard Airtable',
        'Content Key': 'page-guide.01',
        'Content Type': 'page-guide',
        'Sort Order': 120,
        Summary: 'Dashboard summary from Airtable.',
        'Module 1': 'Airtable module 1',
      }),
    ]);

    expect(records).toEqual([
      expect.objectContaining({
        id: 'rec-page-dashboard',
        contentKey: 'page-guide.01',
        contentType: 'page-guide',
        sortOrder: 120,
        fieldValues: expect.objectContaining({
          Name: 'Page - Dashboard Airtable',
          Summary: 'Dashboard summary from Airtable.',
          'Module 1': 'Airtable module 1',
        }),
      }),
    ]);
  });

  it('ignores leftover Airtable rows for the retired processor role', () => {
    const rows = [
      buildRecord('rec-role-processor', {
        Name: 'Processor quick start',
        'Content Key': 'role-guide.processor',
        'Content Type': 'role-guide',
        'Role Summary': 'Old processor summary.',
      }),
      buildRecord('rec-start-processor', {
        Name: 'Start - processor - Start fresh intake here',
        'Content Key': 'role-start-point.processor.01',
        'Content Type': 'role-start-point',
        Summary: 'Start fresh intake here',
      }),
      buildRecord('rec-role-admin', {
        Name: 'Admin quick start',
        'Content Key': 'role-guide.admin',
        'Content Type': 'role-guide',
      }),
    ];

    expect(buildWorkflowGuideContentFromRecords(rows).roleGuides).not.toHaveProperty('processor');
    expect(buildUserGuideEditableRecords(rows).map((record) => record.contentKey)).toEqual(['role-guide.admin']);
  });
});
