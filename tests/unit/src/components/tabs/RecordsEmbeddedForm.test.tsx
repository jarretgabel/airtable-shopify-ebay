import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { RecordsEmbeddedForm } from '@/components/tabs/RecordsEmbeddedForm';

/** The status dropdown navigates after a move, so the form needs a router. */
const renderForm = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

vi.mock('@/services/usedGearQueue', () => ({
  markPendingReviewUnqualified: vi.fn(),
  permanentlyDeleteTrashRecord: vi.fn(),
  restoreTrashRecord: vi.fn(),
}));

vi.mock('@/services/usedGearPickupSetPricing', () => ({
  loadPickupSetPricing: vi.fn().mockResolvedValue({
    pickUpId: 'PU-9',
    confirmedGrandTotal: '',
    allocationMode: 'Equal Split',
    allocationNotes: '',
    items: [
      { recordId: 'rec-intake-1', title: 'McIntosh MC252', sku: '', offerAmount: '', paidAmount: '' },
      { recordId: 'rec-intake-2', title: 'McIntosh C22', sku: '', offerAmount: '', paidAmount: '' },
    ],
  }),
  parsePickupSetAmount: (value: string) => (value.trim() ? Number(value) : null),
  savePickupSetPricing: vi.fn(),
}));

vi.mock('@/services/manualIntakeForm', () => ({
  loadManualIntakeFormOptionSets: vi.fn(),
  loadManualIntakeFormValues: vi.fn(),
  submitManualIntakeForm: vi.fn(),
}));

import {
  loadManualIntakeFormOptionSets,
  loadManualIntakeFormValues,
  submitManualIntakeForm,
} from '@/services/manualIntakeForm';
import { restoreTrashRecord } from '@/services/usedGearQueue';
import { savePickupSetPricing } from '@/services/usedGearPickupSetPricing';
import { createManualIntakeFormDefaults } from '@/components/tabs/manual-intake/manualIntakeFormSchema';

const OPTION_SETS = {
  'Component Type': ['Amplifier', 'Receiver'],
  'Original Box': ['Yes', 'No'],
  Manual: ['Included', 'Missing'],
  Remote: ['Included', 'Missing'],
  'Power Cable': ['Included', 'Missing'],
  'Shipping Method': ['Freight', 'UPS'],
  'Seller Location': ['Greater NYC'],
  'How Did You Hear': ['Friend'],
  'Original Owner': ['Yes', 'No'],
  'Smoke Exposure': ['Smoke Free', 'Unknown'],
};

describe('RecordsEmbeddedForm grouped intake', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(loadManualIntakeFormOptionSets).mockResolvedValue(OPTION_SETS);
  });

  it('submits one Airtable record per grouped item card', async () => {
    vi.mocked(submitManualIntakeForm)
      .mockResolvedValueOnce({ recordId: 'rec-group-1', action: 'created' })
      .mockResolvedValueOnce({ recordId: 'rec-group-2', action: 'created' });

    renderForm(<RecordsEmbeddedForm />);

    await screen.findAllByRole('button', { name: 'Add Another Item' });

    fireEvent.change(screen.getByLabelText('Pick Up ID *'), { target: { value: 'PU-GROUP-1' } });
    fireEvent.change(screen.getByLabelText('Cost *'), { target: { value: '2500' } });

    fireEvent.change(screen.getByLabelText('Make *'), { target: { value: 'McIntosh' } });
    fireEvent.change(screen.getByLabelText('Model *'), { target: { value: 'MC275' } });
    fireEvent.change(screen.getByPlaceholderText('Search component types'), { target: { value: 'Amplifier' } });

    fireEvent.click(screen.getAllByRole('button', { name: 'Add Another Item' })[0]!);

    fireEvent.change(screen.getAllByLabelText('Make *')[1]!, { target: { value: 'Marantz' } });
    fireEvent.change(screen.getAllByLabelText('Model *')[1]!, { target: { value: 'Model 8B' } });
    fireEvent.change(screen.getAllByPlaceholderText('Search component types')[1]!, { target: { value: 'Amplifier' } });

    fireEvent.click(screen.getByRole('button', { name: 'Create Intake' }));

    await waitFor(() => {
      expect(submitManualIntakeForm).toHaveBeenCalledTimes(2);
    });

    expect(submitManualIntakeForm).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        pickUpNumber: 'PU-GROUP-1',
        cost: '2500',
        make: 'McIntosh',
        model: 'MC275',
        componentType: 'Amplifier',
      }),
      null,
      { userName: '' },
    );

    expect(submitManualIntakeForm).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        pickUpNumber: 'PU-GROUP-1',
        cost: '2500',
        make: 'Marantz',
        model: 'Model 8B',
        componentType: 'Amplifier',
      }),
      null,
      { userName: '' },
    );

    expect(await screen.findByText('2 items saved to Parking Lot.')).toBeInTheDocument();
  });

  it('duplicates item fields into a new card', async () => {
    renderForm(<RecordsEmbeddedForm />);

    await screen.findAllByRole('button', { name: 'Add Another Item' });

    fireEvent.change(screen.getByLabelText('Make *'), { target: { value: 'Accuphase' } });
    fireEvent.change(screen.getByLabelText('Model *'), { target: { value: 'E-202' } });
    fireEvent.change(screen.getByPlaceholderText('Search component types'), { target: { value: 'Amplifier' } });

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));

    const makeInputs = screen.getAllByLabelText('Make *') as HTMLInputElement[];
    const modelInputs = screen.getAllByLabelText('Model *') as HTMLInputElement[];
    const componentTypeInputs = screen.getAllByPlaceholderText('Search component types') as HTMLInputElement[];

    expect(makeInputs).toHaveLength(2);
    expect(makeInputs[1]!.value).toBe('Accuphase');
    expect(modelInputs[1]!.value).toBe('E-202');
    expect(componentTypeInputs[1]!.value).toBe('Amplifier');
  });

  it('shows grouped item validation errors and blocks submit when a later item is incomplete', async () => {
    renderForm(<RecordsEmbeddedForm />);

    await screen.findAllByRole('button', { name: 'Add Another Item' });

    fireEvent.change(screen.getByLabelText('Pick Up ID *'), { target: { value: 'PU-GROUP-VAL' } });
    fireEvent.change(screen.getByLabelText('Cost *'), { target: { value: '1800' } });

    fireEvent.change(screen.getByLabelText('Make *'), { target: { value: 'Luxman' } });
    fireEvent.change(screen.getByLabelText('Model *'), { target: { value: 'L-550AX' } });
    fireEvent.change(screen.getByPlaceholderText('Search component types'), { target: { value: 'Amplifier' } });

    fireEvent.click(screen.getAllByRole('button', { name: 'Add Another Item' })[0]!);

    fireEvent.change(screen.getAllByLabelText('Model *')[1]!, { target: { value: 'Incomplete Item' } });

    fireEvent.click(screen.getByRole('button', { name: 'Create Intake' }));

    expect(await screen.findByText('Fix the highlighted grouped intake items and try again.')).toBeInTheDocument();
    expect(await screen.findByText('Item 2 is missing Make, Component Type.')).toBeInTheDocument();
    expect(submitManualIntakeForm).not.toHaveBeenCalled();
  });

  it('creates nothing when a later grouped item has a weight that is not one number', async () => {
    renderForm(<RecordsEmbeddedForm />);

    await screen.findAllByRole('button', { name: 'Add Another Item' });
    fireEvent.change(screen.getByLabelText('Pick Up ID *'), { target: { value: 'PU-WEIGHT' } });
    fireEvent.change(screen.getByLabelText('Cost *'), { target: { value: '1800' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add Another Item' })[0]!);
    for (const index of [0, 1]) {
      fireEvent.change(screen.getAllByLabelText('Make *')[index]!, { target: { value: 'Revel' } });
      fireEvent.change(screen.getAllByLabelText('Model *')[index]!, { target: { value: 'F208' } });
      fireEvent.change(screen.getAllByPlaceholderText('Search component types')[index]!, { target: { value: 'Amplifier' } });
    }
    fireEvent.change(screen.getAllByPlaceholderText('35 lbs')[1]!, { target: { value: '90 lbs each' } });

    fireEvent.click(screen.getByRole('button', { name: 'Create Intake' }));

    expect(await screen.findByText(/^Item 2: Weight must be one total number in pounds/)).toBeInTheDocument();
    expect(submitManualIntakeForm).not.toHaveBeenCalled();
  });

  it('collapses and expands grouped item details', async () => {
    renderForm(<RecordsEmbeddedForm />);

    await screen.findAllByRole('button', { name: 'Add Another Item' });

    fireEvent.change(screen.getByLabelText('Make *'), { target: { value: 'Nakamichi' } });

    fireEvent.click(screen.getByRole('button', { name: 'Collapse' }));

    expect(screen.queryByLabelText('Make *')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expand' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Expand' }));

    expect(screen.getByLabelText('Make *')).toBeInTheDocument();
  });

  it('shows an Open Listing Details button in edit mode for listing-phase records', async () => {
    vi.mocked(loadManualIntakeFormValues).mockResolvedValue({
      source: 'used-gear-workflow',
      itemTitle: 'McIntosh MA6900',
      workflowSource: 'Manual Entry',
      workflowStatus: 'Awaiting Pre-Listing Review',
      jotFormSubmissionId: '',
      values: createManualIntakeFormDefaults(),
    });

    const onOpenListingDetail = vi.fn();

    renderForm(<RecordsEmbeddedForm recordId="rec-listing-1" onOpenListingDetail={onOpenListingDetail} />);

    const button = await screen.findByRole('button', { name: 'Open Listing Details' });
    fireEvent.click(button);

    expect(onOpenListingDetail).toHaveBeenCalledWith('rec-listing-1');
  });

  it('does not show Open Listing Details button in edit mode for non-listing workflow status', async () => {
    vi.mocked(loadManualIntakeFormValues).mockResolvedValue({
      source: 'used-gear-workflow',
      itemTitle: 'McIntosh MA6900',
      workflowSource: 'Manual Entry',
      workflowStatus: 'Testing In Progress',
      jotFormSubmissionId: '',
      values: createManualIntakeFormDefaults(),
    });

    renderForm(<RecordsEmbeddedForm recordId="rec-testing-1" onOpenListingDetail={vi.fn()} />);

    await screen.findByRole('button', { name: 'Save Intake' });
    expect(screen.queryByRole('button', { name: 'Open Listing Details' })).not.toBeInTheDocument();
  });

  it('always shows SKU and Arrival Date, and offers the Workflow Status dropdown for workflow items', async () => {
    vi.mocked(loadManualIntakeFormValues).mockResolvedValue({
      source: 'used-gear-workflow',
      itemTitle: 'McIntosh MC252',
      workflowSource: 'Manual Entry',
      workflowStatus: 'Pending Review',
      jotFormSubmissionId: '',
      values: { ...createManualIntakeFormDefaults(), cost: '900', make: 'McIntosh', model: 'MC252', componentType: 'Amplifier' },
    });
    vi.mocked(submitManualIntakeForm).mockResolvedValue({ recordId: 'rec-intake-1', action: 'updated' });

    renderForm(<RecordsEmbeddedForm recordId="rec-intake-1" />);

    await screen.findByLabelText('Make *');
    expect(screen.getAllByLabelText(/^SKU/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Arrival Date').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Save Intake' }));
    await waitFor(() => expect(submitManualIntakeForm).toHaveBeenCalledWith(
      expect.any(Object), 'rec-intake-1', expect.not.objectContaining({ workflowStatus: expect.anything() }),
    ));

    fireEvent.change(screen.getByLabelText('Workflow Status'), { target: { value: 'Testing In Progress' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save & Move' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Move (item|anyway)$/ }));
    await waitFor(() => expect(submitManualIntakeForm).toHaveBeenLastCalledWith(
      expect.any(Object), 'rec-intake-1', expect.objectContaining({ workflowStatus: 'Testing In Progress' }),
    ));
  });
  it('shows the Review fields and Send to Trash for a workflow item, and saves the notes with Save Intake', async () => {
    vi.mocked(loadManualIntakeFormValues).mockResolvedValue({
      source: 'used-gear-workflow',
      itemTitle: 'McIntosh MC252',
      workflowSource: 'JotForm',
      workflowStatus: 'Pending Review',
      values: { ...createManualIntakeFormDefaults(), cost: '900', make: 'McIntosh', model: 'MC252', componentType: 'Amplifier' },
    });
    vi.mocked(submitManualIntakeForm).mockResolvedValue({ recordId: 'rec-intake-1', action: 'updated' });

    renderForm(<RecordsEmbeddedForm recordId="rec-intake-1" />);

    fireEvent.change(await screen.findByLabelText('Qualification Notes'), { target: { value: 'Clean unit' } });
    expect(screen.getByRole('button', { name: 'Send To Trash' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Save Intake' }));
    await waitFor(() => expect(submitManualIntakeForm).toHaveBeenCalledWith(
      expect.objectContaining({ qualificationNotes: 'Clean unit' }), 'rec-intake-1', expect.any(Object),
    ));
  });

  it('offers Restore and Delete instead of Send to Trash for an item in Trash', async () => {
    vi.mocked(loadManualIntakeFormValues).mockResolvedValue({
      source: 'used-gear-workflow',
      itemTitle: 'McIntosh MC252',
      workflowSource: 'JotForm',
      workflowStatus: 'Unqualified',
      inTrash: true,
      values: { ...createManualIntakeFormDefaults(), cost: '900', make: 'McIntosh', model: 'MC252', componentType: 'Amplifier' },
    });
    vi.mocked(restoreTrashRecord).mockResolvedValue({ id: 'rec-intake-1', createdTime: '', fields: {} });

    renderForm(<RecordsEmbeddedForm recordId="rec-intake-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    expect(screen.queryByRole('button', { name: 'Send To Trash' })).toBeNull();
    await screen.findByText('Restored to Pending Review.');
    expect(restoreTrashRecord).toHaveBeenCalledWith('rec-intake-1');
    expect(screen.getByRole('button', { name: 'Send To Trash' })).toBeInTheDocument();
  });

  it('hides the Review and Trash sections when creating an item', async () => {
    renderForm(<RecordsEmbeddedForm />);

    await screen.findByRole('button', { name: 'Create Intake' });
    expect(screen.queryByLabelText('Qualification Notes')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send To Trash' })).toBeNull();
  });
  it('shows the pickup set prices and saves them for every item in the set', async () => {
    vi.mocked(loadManualIntakeFormValues).mockResolvedValue({
      source: 'used-gear-workflow',
      itemTitle: 'McIntosh MC252',
      workflowSource: 'JotForm',
      workflowStatus: 'Pending Review',
      values: { ...createManualIntakeFormDefaults(), cost: '', make: 'McIntosh', model: 'MC252', componentType: 'Amplifier', pickUpNumber: 'PU-9' },
    });
    vi.mocked(savePickupSetPricing).mockResolvedValue(undefined);

    renderForm(<RecordsEmbeddedForm recordId="rec-intake-1" />);

    await screen.findByText('Pricing for pickup set PU-9');
    expect(screen.getByRole('button', { name: 'Save Prices' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Paid for McIntosh C22'), { target: { value: '450' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Prices' }));

    await waitFor(() => expect(savePickupSetPricing).toHaveBeenCalledWith(expect.objectContaining({
      items: expect.arrayContaining([expect.objectContaining({ recordId: 'rec-intake-2', paidAmount: '450' })]),
    })));
  });
});
