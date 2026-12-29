-- CRM (tracker #80): who is answering a question, so My day can show one person's work. A teammate's email, as on deals and follow-ups.
ALTER TABLE inquiries ADD COLUMN owner_email text;
