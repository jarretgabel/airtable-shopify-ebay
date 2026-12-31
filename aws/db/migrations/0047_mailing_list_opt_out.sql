-- Mailing list opt-out (tracker #111). mailing_list_opt_in alone can't tell "never joined" from "asked to leave", and
-- the seller sync sets it again from any old quote request with the box ticked. The latest of these two dates wins.
ALTER TABLE contacts
  -- When staff took them off the list.
  ADD COLUMN mailing_list_left_at    timestamptz,
  -- When they came back after leaving: a newer request with the box ticked, or staff put them back.
  ADD COLUMN mailing_list_joined_at  timestamptz;
