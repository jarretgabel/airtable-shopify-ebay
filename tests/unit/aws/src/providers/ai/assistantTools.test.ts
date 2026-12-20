import test from 'node:test';
import assert from 'node:assert/strict';
import { getAssistantToolDefinitions, runAssistantTool } from '../../../../../../aws/src/providers/ai/assistant/tools.js';
import { resolveAssistantScope } from '../../../../../../aws/src/providers/ai/assistant/scope.js';

const names = (role: 'admin' | 'tester' | 'photographer', pages: string[]) =>
  getAssistantToolDefinitions(resolveAssistantScope({ role, allowedPages: pages })).map((tool) => tool.name);

test('customer tools are offered to full-access roles only', () => {
  assert.ok(names('admin', ['dashboard']).includes('get_seller_history'));
  assert.ok(names('admin', ['inventory', 'listings']).includes('search_customers'));
  assert.ok(!names('photographer', ['photos']).includes('search_customers'));
  assert.ok(!names('tester', ['testing']).includes('get_customer'));
});

test('customer tools refuse testers and photographers even if invoked', async () => {
  const scope = resolveAssistantScope({ role: 'tester', allowedPages: ['testing'] });
  assert.deepEqual(await runAssistantTool(scope, 'search_customers', { query: 'a' }), { error: 'You do not have access to customer data.' });
  assert.deepEqual(await runAssistantTool(scope, 'get_seller_history', { email: 'a@b.c' }), { error: 'You do not have access to customer data.' });
});

test('intake drafting tool is offered only to roles with intake pages', () => {
  assert.ok(names('admin', ['manual-intake']).includes('propose_intake_item'));
  assert.ok(!names('tester', ['testing']).includes('propose_intake_item'));
});

test('intake drafting tool refuses roles without intake pages', async () => {
  const scope = resolveAssistantScope({ role: 'tester', allowedPages: ['testing'] });
  assert.deepEqual(await runAssistantTool(scope, 'propose_intake_item', { make: 'X' }), { error: 'You do not have access to create intake items.' });
});

test('stage form drafting follows the testing and photos pages', async () => {
  assert.ok(names('tester', ['testing']).includes('propose_stage_update'));
  assert.ok(names('photographer', ['photos']).includes('propose_stage_update'));
  assert.ok(!names('tester', ['dashboard']).includes('propose_stage_update'));
  const scope = resolveAssistantScope({ role: 'tester', allowedPages: ['testing'] });
  assert.deepEqual(await runAssistantTool(scope, 'propose_stage_update', { stage: 'photos', record_id: 'recAAAAAAAAAAAA' }), { error: 'You do not have access to that form.' });
});

test('cleanSearchQuery drops label words but keeps the identifier', async () => {
  const { cleanSearchQuery } = await import('../../../../../../aws/src/providers/ai/assistant/tools.js');
  assert.equal(cleanSearchQuery('SKU 11750'), '11750');
  assert.equal(cleanSearchQuery('sku #11750'), '11750');
  assert.equal(cleanSearchQuery('McIntosh MC275'), 'McIntosh MC275');
  assert.equal(cleanSearchQuery('sku'), 'sku');
});

test('mergeItemSummaries reports a record present in both tables once', async () => {
  const { mergeItemSummaries } = await import('../../../../../../aws/src/providers/ai/assistant/tools.js');
  const merged = mergeItemSummaries(
    [{ id: 'rec1', link: '/workflow-hub/rec1', 'Workflow Status': 'Testing In Progress' }],
    [{ id: 'rec1', link: '/listings/rec1', 'Workflow Status': 'Awaiting Pre-Listing Review', publishReadiness: { state: 'ready to publish' } }, { id: 'rec2', link: '/listings/rec2' }],
  );
  assert.equal(merged.length, 2);
  assert.equal(merged[0].listingLink, '/listings/rec1');
  assert.equal(merged[0].listingStatus, 'Awaiting Pre-Listing Review');
  assert.deepEqual(merged[0].publishReadiness, { state: 'ready to publish' });
  assert.equal(merged[1].id, 'rec2');
});

test('displayStatus shows the merged Ready to List label', async () => {
  const { displayStatus } = await import('../../../../../../aws/src/providers/ai/assistant/tools.js');
  assert.equal(displayStatus('Awaiting Pre-Listing Review'), 'Ready to List');
  assert.equal(displayStatus('Testing In Progress'), 'Testing In Progress');
});

test('expandStatusFilter covers every stored Ready to List status', async () => {
  const { expandStatusFilter } = await import('../../../../../../aws/src/providers/ai/assistant/tools.js');
  assert.deepEqual(expandStatusFilter('Ready to List'), ['Awaiting Pre-Listing Review']);
  assert.deepEqual(expandStatusFilter('Testing In Progress'), ['Testing In Progress']);
  assert.deepEqual(expandStatusFilter(''), []);
});

test('finance tools are offered to admin only, never stage roles', () => {
  assert.ok(names('admin', ['dashboard']).includes('get_finance_summary'));
  assert.ok(names('admin', ['dashboard']).includes('get_buyers'));
  assert.ok(!names('photographer', ['photos']).includes('get_finance_summary'));
  assert.ok(!names('tester', ['testing']).includes('get_reports'));
});

test('finance tools refuse roles without finance access', async () => {
  const scope = resolveAssistantScope({ role: 'tester', allowedPages: ['testing'] });
  const result = await runAssistantTool(scope, 'get_finance_summary', {}) as { error?: string };
  assert.match(result.error ?? '', /do not have access/);
});

test('admins read seller fields and cost; stage roles read neither', () => {
  const admin = resolveAssistantScope({ role: 'admin', allowedPages: ['inventory'] });
  assert.ok(admin.fields.includes('Seller Email'));
  assert.ok(admin.fields.includes('Cost'));
  const tester = resolveAssistantScope({ role: 'tester', allowedPages: ['testing'] });
  assert.ok(!tester.fields.includes('Seller Email'));
  assert.ok(!tester.fields.includes('Cost'));
});

test('search_items offers includes and feature keywords', () => {
  const scope = resolveAssistantScope({ role: 'admin', allowedPages: ['inventory', 'listings'] });
  const searchItems = getAssistantToolDefinitions(scope).find((tool) => tool.name === 'search_items');
  const properties = (searchItems?.input_schema as { properties: Record<string, { items?: { enum?: string[] } }> }).properties;
  assert.deepEqual(properties.includes.items?.enum, ['box', 'manual', 'remote', 'powerCable']);
  assert.ok(properties.features);
});

test('search_items rejects unknown includes and points to features', async () => {
  const scope = resolveAssistantScope({ role: 'admin', allowedPages: ['inventory', 'listings'] });
  const result = await runAssistantTool(scope, 'search_items', { includes: ['stands'] }) as { error?: string };
  assert.match(result.error ?? '', /Unknown includes: stands/);
  assert.match(result.error ?? '', /features/);
});

test('status changes are offered to roles that work items, and only proposed, never applied', async () => {
  assert.ok(names('admin', ['dashboard']).includes('propose_status_change'));
  assert.ok(names('tester', ['testing']).includes('propose_status_change'));
  assert.ok(!names('tester', ['dashboard']).includes('propose_status_change'));
  const tester = resolveAssistantScope({ role: 'tester', allowedPages: ['testing'] });
  assert.deepEqual(await runAssistantTool(tester, 'propose_status_change', { record_id: 'nope', status: 'Testing In Progress' }), { error: 'Invalid record id.' });
  assert.match(String((await runAssistantTool(tester, 'propose_status_change', { record_id: 'recAAAAAAAAAAAA', status: 'Done' }) as { error: string }).error), /Unknown status/);
  assert.match(String((await runAssistantTool(tester, 'propose_status_change', { record_id: 'recAAAAAAAAAAAA', status: 'Shipped' }) as { error: string }).error), /cannot pick it by hand/);
  const dashboardOnly = resolveAssistantScope({ role: 'tester', allowedPages: ['dashboard'] });
  assert.deepEqual(await runAssistantTool(dashboardOnly, 'propose_status_change', { record_id: 'recAAAAAAAAAAAA', status: 'Testing In Progress' }), { error: 'You do not have access to change item statuses.' });
});

test('issue updates follow the Issues page and never touch assignees', async () => {
  assert.ok(names('tester', ['testing', 'issues']).includes('propose_issue_update'));
  assert.ok(names('photographer', ['photos', 'issues']).includes('propose_issue_update'));
  assert.ok(!names('tester', ['testing']).includes('propose_issue_update'));
  const tool = getAssistantToolDefinitions(resolveAssistantScope({ role: 'admin', allowedPages: ['issues'] })).find((t) => t.name === 'propose_issue_update');
  assert.deepEqual(Object.keys(tool?.input_schema.properties ?? {}).sort(), ['issue_id', 'priority', 'resolution_note', 'status']);
  const scope = resolveAssistantScope({ role: 'tester', allowedPages: ['testing'] });
  assert.deepEqual(await runAssistantTool(scope, 'propose_issue_update', { issue_id: 1, status: 'closed' }), { error: 'You do not have access to the Issues tracker.' });
});
