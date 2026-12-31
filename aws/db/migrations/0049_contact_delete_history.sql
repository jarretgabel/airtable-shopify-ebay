-- Deleting a contact made by mistake (tracker #114). The history keeps who deleted it and what it said.
ALTER TABLE crm_audit_log DROP CONSTRAINT crm_audit_log_op_check;
ALTER TABLE crm_audit_log ADD CONSTRAINT crm_audit_log_op_check CHECK (op IN ('create', 'update', 'delete'));
