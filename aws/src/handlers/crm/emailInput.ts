import type { EmailThreadChanges } from '../../db/crmEmail.js';
import { badRequest, UUID } from './shared.js';

const invalid = (message: string) => badRequest(message, 'CRM_INVALID_BODY');

function optionalFlag(value: unknown, label: string): boolean | undefined {
  if (value === undefined || typeof value === 'boolean') return value;
  throw invalid(`${label} must be true or false`);
}

/** What the team can change on a conversation. A null dealId takes the link off. */
export function parseEmailThreadChanges(body: Record<string, unknown>): EmailThreadChanges {
  const { dealId } = body;
  if (dealId !== undefined && dealId !== null && !(typeof dealId === 'string' && UUID.test(dealId))) throw invalid('dealId is not valid');
  const changes: EmailThreadChanges = { archived: optionalFlag(body.archived, 'archived'), unread: optionalFlag(body.unread, 'unread'), dealId: dealId as string | null | undefined };
  if (Object.values(changes).every((value) => value === undefined)) throw invalid('Nothing to change');
  return changes;
}
