// Which fields each spreadsheet grid offers (#31, #44, #46). Kept free of imports so queue loaders can read it.

/**
 * Fields the Workflow Hub grid can show and edit (#31, #44), in column order; the hub loads all of them.
 * Operations fields only: listing copy, channel IDs, buyer and seller contact details and long notes stay
 * on their forms. Workflow Status stays read-only so status moves keep their confirmation and role rules.
 */
export const WORKFLOW_HUB_GRID_FIELD_NAMES = [
  'Make',
  'Model',
  'Component Type',
  'Condition',
  'Voltage',
  'Storage Location',
  'Cost',
  'Serial Number',
  'Arrival Date',
  'Audiogon Rating',
  'Original Box',
  'Manual',
  'Remote',
  'Power Cable',
  'Tested',
  'Testing Time',
  "Photo'd",
  'Service Time',
  'Shipping Weight',
  'Shipping Dims',
  'Shipping Method',
] as const;

/** Columns shown until the user picks their own. */
export const WORKFLOW_HUB_GRID_DEFAULT_FIELD_NAMES: readonly string[] = [
  'Make',
  'Model',
  'Component Type',
  'Storage Location',
  'Cost',
  'Serial Number',
  'Shipping Weight',
];

/** One page's grid: its fields in column order, the ones shown until a person picks, and where that pick is kept. */
export interface WorkflowGridConfig {
  fieldNames: readonly string[];
  defaultFieldNames: readonly string[];
  /** localStorage key prefix for the person's column pick. */
  columnPreferenceKey: string;
}

export const WORKFLOW_HUB_GRID_CONFIG: WorkflowGridConfig = {
  fieldNames: WORKFLOW_HUB_GRID_FIELD_NAMES,
  defaultFieldNames: WORKFLOW_HUB_GRID_DEFAULT_FIELD_NAMES,
  columnPreferenceKey: 'workflow-hub-grid-columns',
};

/**
 * The Testing queue grid (#46): what testers fill in on the Testing form, minus long notes and images.
 * Workflow Status stays read-only: items move one at a time from their own page.
 */
export const TESTING_GRID_CONFIG: WorkflowGridConfig = {
  fieldNames: [
    'Make',
    'Model',
    'Component Type',
    'Serial Number',
    'Voltage',
    'Audiogon Rating',
    'Tested',
    'Testing Time',
    'Service Time',
    'Original Box',
    'Manual',
    'Remote',
    'Power Cable',
    'Storage Location',
    'Cost',
    'Shipping Weight',
    'Shipping Dims',
    'Shipping Method',
  ],
  defaultFieldNames: ['Serial Number', 'Voltage', 'Audiogon Rating', 'Tested', 'Testing Time', 'Storage Location'],
  columnPreferenceKey: 'testing-grid-columns',
};

/** The Photography queue grid (#46): what photographers fill in on the Photos form, minus notes and images. */
export const PHOTOGRAPHY_GRID_CONFIG: WorkflowGridConfig = {
  fieldNames: [
    'Make',
    'Model',
    'Component Type',
    "Photo'd",
    'Original Box',
    'Manual',
    'Remote',
    'Power Cable',
    'Storage Location',
  ],
  defaultFieldNames: ["Photo'd", 'Original Box', 'Manual', 'Remote', 'Power Cable', 'Storage Location'],
  columnPreferenceKey: 'photography-grid-columns',
};
