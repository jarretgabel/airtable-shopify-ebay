import { KEPT_CONTACT_ID, type Queryable } from './sellersSummary.js';

/** What every CRM record keeps when it changes. Call these in the same transaction as the change. */

export type CrmEntity = 'lead' | 'deal';
export type AuditedEntity = CrmEntity | 'pickup' | 'trade-in' | 'inquiry' | 'contact' | 'email-thread';

export async function addAudit(db: Queryable, entity: AuditedEntity, id: string, op: 'create' | 'update' | 'delete', fields: Record<string, unknown>, by: string): Promise<void> {
  await db.query(`INSERT INTO crm_audit_log (entity, entity_id, op, fields, by_email) VALUES ($1, $2, $3, $4::jsonb, $5)`, [entity, id, op, JSON.stringify(fields), by]);
}

export async function addStatusChange(db: Queryable, entity: CrmEntity, id: string, from: string | null, to: string, reason: string | null, by: string): Promise<void> {
  await db.query(
    `INSERT INTO crm_status_events (entity, entity_id, from_status, to_status, reason, changed_by) VALUES ($1, $2, $3, $4, $5, $6)`,
    [entity, id, from, to, reason, by],
  );
}

/** The contact with this email, as SQL; `param` is a placeholder like $3. */
export const contactForEmail = (param: string): string => `(SELECT ${KEPT_CONTACT_ID} FROM contacts WHERE lower(email) = ${param} OR ${param} = ANY (SELECT lower(a) FROM unnest(alternate_emails) AS a) LIMIT 1)`;
