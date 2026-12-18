/**
 * Read-only fields derived from workflow_status_events and added to records on read (never stored or written):
 * when and by whom the record entered its current Workflow Status. Absent when the latest event does not match
 * the current status (e.g. the record has no events yet).
 */
export const WORKFLOW_STATUS_CHANGED_AT_FIELD = 'Workflow Status Changed At';
export const WORKFLOW_STATUS_CHANGED_BY_FIELD = 'Workflow Status Changed By';

const DERIVED_FIELDS = [WORKFLOW_STATUS_CHANGED_AT_FIELD, WORKFLOW_STATUS_CHANGED_BY_FIELD];

export interface WorkflowStatusEventColumns {
  status_changed_at?: Date | null;
  status_changed_by?: string | null;
}

/** Whether a read asks for the derived fields: every field (no projection) or a projection naming one. */
export function wantsWorkflowStatusReadFields(projection: string[] | undefined): boolean {
  return !projection || projection.length === 0 || projection.some((name) => DERIVED_FIELDS.includes(name));
}

/** SELECT columns and LATERAL join for `FROM records`; the event counts only when it led to the current status. */
export const WORKFLOW_STATUS_EVENT_SELECT = `,
  CASE WHEN wse.to_status IS NOT DISTINCT FROM records.workflow_status THEN wse.changed_at END AS status_changed_at,
  CASE WHEN wse.to_status IS NOT DISTINCT FROM records.workflow_status THEN wse.changed_by END AS status_changed_by`;

export const WORKFLOW_STATUS_EVENT_JOIN = ` LEFT JOIN LATERAL (
  SELECT ev.to_status, ev.changed_at, ev.changed_by FROM workflow_status_events ev
  WHERE ev.base_id = records.base_id AND ev.table_id = records.table_id AND ev.record_id = records.record_id
  ORDER BY ev.changed_at DESC, ev.id DESC LIMIT 1
) wse ON true`;

export function withWorkflowStatusReadFields(
  fields: Record<string, unknown>,
  row: WorkflowStatusEventColumns,
  projection: string[] | undefined,
): Record<string, unknown> {
  if (!row.status_changed_at) return fields;
  const include = (name: string) => !projection || projection.length === 0 || projection.includes(name);
  const next = { ...fields };
  if (include(WORKFLOW_STATUS_CHANGED_AT_FIELD)) next[WORKFLOW_STATUS_CHANGED_AT_FIELD] = row.status_changed_at.toISOString();
  if (include(WORKFLOW_STATUS_CHANGED_BY_FIELD) && row.status_changed_by) next[WORKFLOW_STATUS_CHANGED_BY_FIELD] = row.status_changed_by;
  return next;
}
