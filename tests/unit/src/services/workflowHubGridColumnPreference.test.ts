import { beforeEach, describe, expect, it } from 'vitest';
import { loadWorkflowHubGridColumnNames, saveWorkflowHubGridColumnNames } from '@/services/workflowHubGridColumnPreference';

describe('workflowHubGridColumnPreference', () => {
  beforeEach(() => window.localStorage.clear());

  it('keeps each user their own columns and clears back to the defaults', () => {
    saveWorkflowHubGridColumnNames('user-1', ['Make', 'Cost']);
    expect(loadWorkflowHubGridColumnNames('user-1')).toEqual(['Make', 'Cost']);
    expect(loadWorkflowHubGridColumnNames('user-2')).toBeNull();

    saveWorkflowHubGridColumnNames('user-1', null);
    expect(loadWorkflowHubGridColumnNames('user-1')).toBeNull();
  });

  it('ignores a saved value it cannot read', () => {
    window.localStorage.setItem('workflow-hub-grid-columns:user-1', '{not json');
    expect(loadWorkflowHubGridColumnNames('user-1')).toBeNull();
    window.localStorage.setItem('workflow-hub-grid-columns:user-1', '[1, 2]');
    expect(loadWorkflowHubGridColumnNames('user-1')).toBeNull();
  });

  it('keeps each grid its own pick', () => {
    saveWorkflowHubGridColumnNames('user-1', ['Tested'], 'testing-grid-columns');
    expect(loadWorkflowHubGridColumnNames('user-1', 'testing-grid-columns')).toEqual(['Tested']);
    expect(loadWorkflowHubGridColumnNames('user-1')).toBeNull();
  });
});
