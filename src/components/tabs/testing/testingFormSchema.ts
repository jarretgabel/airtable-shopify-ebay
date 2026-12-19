import { STORAGE_LOCATION_FIELD_NAME, STORAGE_LOCATION_HELP, STORAGE_LOCATION_LABEL } from '@/services/storageLocation';

export type TestingFormOptionFieldName =
  | 'Status'
  | 'Component Type'
  | 'Audiogon Rating'
  | 'Original Box'
  | 'Manual'
  | 'Remote'
  | 'Power Cable'
  | 'Shipping Method';

export interface TestingFormValues {
  sku: string;
  arrivalDate: string;
  acquiredFrom: string;
  make: string;
  model: string;
  componentType: string;
  cost: string;
  inventoryNotes: string;
  serialNumber: string;
  voltage: string;
  audiogonRating: string;
  cosmeticConditionNotes: string;
  originalBox: string;
  manual: string;
  remote: string;
  powerCable: string;
  additionalItems: string;
  storageLocation: string;
  shippingWeight: string;
  shippingDims: string;
  shippingMethod: string;
  imageFiles: File[];
  testingNotes: string;
  testingTimeMinutes: string;
  serviceNotes: string;
  serviceTimeMinutes: string;
  testingDate: string;
  status: string;
}

export type TestingFormFieldType = 'text' | 'date' | 'currency' | 'textarea' | 'select' | 'searchable-select' | 'number' | 'file';

export interface TestingFormFieldDefinition {
  name: keyof TestingFormValues;
  airtableFieldName: string;
  label: string;
  type: TestingFormFieldType;
  required?: boolean;
  placeholder?: string;
  description?: string;
  optionFieldName?: TestingFormOptionFieldName;
  rows?: number;
}

export function createTestingFormDefaults(): TestingFormValues {
  return {
    sku: '',
    arrivalDate: '',
    acquiredFrom: '',
    make: '',
    model: '',
    componentType: '',
    cost: '',
    inventoryNotes: '',
    serialNumber: '',
    voltage: '',
    audiogonRating: '',
    cosmeticConditionNotes: '',
    originalBox: '',
    manual: '',
    remote: '',
    powerCable: '',
    additionalItems: '',
    storageLocation: '',
    shippingWeight: '',
    shippingDims: '',
    shippingMethod: '',
    imageFiles: [],
    testingNotes: '',
    testingTimeMinutes: '',
    serviceNotes: '',
    serviceTimeMinutes: '',
    testingDate: '',
    status: '',
  };
}

export const testingFormFields: TestingFormFieldDefinition[] = [
  {
    name: 'sku',
    airtableFieldName: 'SKU',
    label: 'SKU',
    type: 'text',
    required: true,
  },
  {
    name: 'arrivalDate',
    airtableFieldName: 'Arrival Date',
    label: 'Arrival Date',
    type: 'date',
  },
  {
    name: 'acquiredFrom',
    airtableFieldName: 'Acquired From',
    label: 'Acquired From',
    type: 'text',
  },
  {
    name: 'make',
    airtableFieldName: 'Make',
    label: 'Make',
    type: 'text',
    required: true,
  },
  {
    name: 'model',
    airtableFieldName: 'Model',
    label: 'Model',
    type: 'text',
    required: true,
  },
  {
    name: 'componentType',
    airtableFieldName: 'Component Type',
    label: 'Component Type',
    type: 'searchable-select',
    optionFieldName: 'Component Type',
    required: true,
    description: 'Start typing to search, then choose a single component type.',
  },
  {
    name: 'cost',
    airtableFieldName: 'Cost',
    label: 'Cost',
    type: 'currency',
  },
  {
    name: 'inventoryNotes',
    airtableFieldName: 'Inventory Notes',
    label: 'Inventory Notes',
    type: 'textarea',
    rows: 4,
  },
  {
    name: 'serialNumber',
    airtableFieldName: 'Serial Number',
    label: 'Serial Number',
    type: 'text',
  },
  {
    name: 'voltage',
    airtableFieldName: 'Voltage',
    label: 'Voltage',
    type: 'text',
  },
  {
    name: 'audiogonRating',
    airtableFieldName: 'Audiogon Rating',
    label: 'Our Audiogon Rating',
    type: 'select',
    description: 'Listings use this rating. Moving the item on without it shows a warning.',
    optionFieldName: 'Audiogon Rating',
  },
  {
    name: 'cosmeticConditionNotes',
    airtableFieldName: 'Testing Cosmetic Notes',
    label: 'Cosmetic Notes',
    type: 'textarea',
    rows: 4,
    description: 'Anything rated below an 8 requires list of flaws',
  },
  {
    name: 'originalBox',
    airtableFieldName: 'Original Box',
    label: 'Original Box',
    type: 'select',
    optionFieldName: 'Original Box',
    description: 'Please confirm',
  },
  {
    name: 'manual',
    airtableFieldName: 'Manual',
    label: 'Manual',
    type: 'select',
    optionFieldName: 'Manual',
    description: 'Please confirm',
  },
  {
    name: 'remote',
    airtableFieldName: 'Remote',
    label: 'Remote',
    type: 'select',
    optionFieldName: 'Remote',
    description: 'Please confirm',
  },
  {
    name: 'powerCable',
    airtableFieldName: 'Power Cable',
    label: 'Power Cable',
    type: 'select',
    optionFieldName: 'Power Cable',
    description: 'Please confirm',
  },
  {
    name: 'additionalItems',
    airtableFieldName: 'Additional Items',
    label: 'Additional Items',
    type: 'textarea',
    rows: 3,
    description: 'Accessories, spikes, umbilicals, etc..',
  },
  {
    name: 'storageLocation',
    airtableFieldName: STORAGE_LOCATION_FIELD_NAME,
    label: STORAGE_LOCATION_LABEL,
    type: 'text',
    description: STORAGE_LOCATION_HELP,
  },
  {
    name: 'shippingWeight',
    airtableFieldName: 'Shipping Weight',
    label: 'Shipping Weight',
    type: 'text',
    description: 'Enter the total packaged weight in pounds (lbs), including the box and foam. Example: 22.',
  },
  {
    name: 'shippingDims',
    airtableFieldName: 'Shipping Dims',
    label: 'Shipping Dimensions',
    type: 'text',
    description: 'Enter package dimensions in inches as W x D x H. Keep weight separate; do not include it here. Example: 22 x 20 x 12.',
  },
  {
    name: 'shippingMethod',
    airtableFieldName: 'Shipping Method',
    label: 'Shipping Method',
    type: 'select',
    optionFieldName: 'Shipping Method',
  },
  {
    name: 'imageFiles',
    airtableFieldName: 'Images',
    label: 'Images',
    type: 'file',
    description: 'Boxes, internals, lights/screen ON shots, etc..',
  },
  {
    name: 'testingNotes',
    airtableFieldName: 'Testing Notes',
    label: 'Testing Notes',
    type: 'textarea',
    rows: 5,
    required: true,
    description: 'Functions as intended, or.. (please be detailed)',
  },
  {
    name: 'testingTimeMinutes',
    airtableFieldName: 'Testing Time',
    label: 'Testing Time',
    type: 'number',
    required: true,
    description: 'Time spent testing this unit.',
  },
  {
    name: 'serviceNotes',
    airtableFieldName: 'Service Notes',
    label: 'Service Notes',
    type: 'textarea',
    rows: 4,
    description: 'Part replacements, notable cleaning, fresh tubes, etc.. Provide costs if relevant.',
  },
  {
    name: 'serviceTimeMinutes',
    airtableFieldName: 'Service Time',
    label: 'Service Time',
    required: true,
    type: 'number',
    description: 'Enter total service time in minutes. Enter 0 if no service was performed.',
  },
  {
    name: 'testingDate',
    airtableFieldName: 'Tested',
    label: 'Testing Date',
    type: 'date',
    required: true,
  },
  {
    name: 'status',
    airtableFieldName: 'Status',
    label: 'Status',
    type: 'select',
    optionFieldName: 'Status',
    required: true,
  },
];
