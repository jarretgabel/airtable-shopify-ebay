/** Stored Workflow Source values. */
export const JOTFORM_SOURCE = 'JotForm';
export const SB_FORM_SOURCE = 'SB form';
export const MANUAL_ENTRY_SOURCE = 'Manual Entry';

/** Sources that are a seller's quote request. Code that looks for quote requests should accept all of these. */
export const QUOTE_FORM_SOURCES: readonly string[] = [JOTFORM_SOURCE, SB_FORM_SOURCE];

/** Form ID the public intake route gives to submissions from our own Stereo Buyers form. */
export const SB_FORM_ID = 'stereobuyers-web';
