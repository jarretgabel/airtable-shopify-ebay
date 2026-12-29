-- CRM (tracker #86): two contacts that are the same person become one.
-- The merged contact stays as a hidden row that points to the one that was kept. The seller sync (normalizeApply.ts)
-- finds a seller's contact by email, so deleting the row would only make the sync add it again.
ALTER TABLE contacts
  -- Always the kept contact itself, never another merged one.
  ADD COLUMN merged_into uuid REFERENCES contacts (id) ON DELETE RESTRICT,
  ADD CHECK (merged_into <> id);
CREATE INDEX contacts_merged_into_idx ON contacts (merged_into) WHERE merged_into IS NOT NULL;

-- A page opened before a merge can still save against the merged contact. This files it under the kept one.
-- The row lock makes a save wait for a merge that is still running. Items are left out: the seller sync links those.
CREATE FUNCTION use_kept_contact() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  kept uuid;
BEGIN
  SELECT merged_into INTO kept FROM contacts WHERE id = NEW.contact_id FOR KEY SHARE;
  NEW.contact_id := coalesce(kept, NEW.contact_id);
  RETURN NEW;
END
$$;

CREATE TRIGGER interactions_kept_contact BEFORE INSERT OR UPDATE OF contact_id ON interactions
  FOR EACH ROW WHEN (NEW.contact_id IS NOT NULL) EXECUTE FUNCTION use_kept_contact();
CREATE TRIGGER inquiries_kept_contact BEFORE INSERT OR UPDATE OF contact_id ON inquiries
  FOR EACH ROW WHEN (NEW.contact_id IS NOT NULL) EXECUTE FUNCTION use_kept_contact();
CREATE TRIGGER follow_ups_kept_contact BEFORE INSERT OR UPDATE OF contact_id ON follow_ups
  FOR EACH ROW WHEN (NEW.contact_id IS NOT NULL) EXECUTE FUNCTION use_kept_contact();
CREATE TRIGGER crm_leads_kept_contact BEFORE INSERT OR UPDATE OF contact_id ON crm_leads
  FOR EACH ROW WHEN (NEW.contact_id IS NOT NULL) EXECUTE FUNCTION use_kept_contact();
CREATE TRIGGER crm_deals_kept_contact BEFORE INSERT OR UPDATE OF contact_id ON crm_deals
  FOR EACH ROW WHEN (NEW.contact_id IS NOT NULL) EXECUTE FUNCTION use_kept_contact();
CREATE TRIGGER crm_wants_kept_contact BEFORE INSERT OR UPDATE OF contact_id ON crm_wants
  FOR EACH ROW WHEN (NEW.contact_id IS NOT NULL) EXECUTE FUNCTION use_kept_contact();
CREATE TRIGGER crm_pickups_kept_contact BEFORE INSERT OR UPDATE OF contact_id ON crm_pickups
  FOR EACH ROW WHEN (NEW.contact_id IS NOT NULL) EXECUTE FUNCTION use_kept_contact();
CREATE TRIGGER crm_trade_ins_kept_contact BEFORE INSERT OR UPDATE OF contact_id ON crm_trade_ins
  FOR EACH ROW WHEN (NEW.contact_id IS NOT NULL) EXECUTE FUNCTION use_kept_contact();
