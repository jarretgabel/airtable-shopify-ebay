import { QUOTE_FORM_SOURCES } from '../shared/contracts/workflowSource.js';

/** The quote form sources as SQL literals, for IN (...). They are fixed values from our own code, never input. */
export const QUOTE_SOURCES_SQL = QUOTE_FORM_SOURCES.map((source) => `'${source}'`).join(', ');
