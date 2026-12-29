-- CRM Stage 7 (tracker #93, #94): the articles RAV plans to publish, and the facts Adam confirms before one is written.
-- Changes are kept in crm_audit_log. Ids are text so the starter rows keep the ids the app already uses.

CREATE TABLE marketing_facts (
  id            text        PRIMARY KEY DEFAULT gen_random_uuid()::text,
  topic         text        NOT NULL,
  question      text        NOT NULL,
  answer        text,
  status        text        NOT NULL DEFAULT 'to-confirm' CHECK (status IN ('to-confirm', 'confirmed')),
  confirmed_by  text,
  confirmed_on  date,
  created_by    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    text,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  -- An article may only lean on an answer somebody stood behind.
  CHECK (status = 'to-confirm' OR (answer IS NOT NULL AND confirmed_by IS NOT NULL AND confirmed_on IS NOT NULL))
);

CREATE TABLE marketing_content (
  id             text        PRIMARY KEY DEFAULT gen_random_uuid()::text,
  title          text        NOT NULL,
  site           text        NOT NULL CHECK (site IN ('resolutionav', 'stereobuyers', 'both')),
  stage          text        NOT NULL DEFAULT 'idea' CHECK (stage IN ('idea', 'facts', 'drafting', 'review', 'published')),
  -- Ids from the question bank in the app, such as S8.
  question_ids   text[]      NOT NULL DEFAULT '{}',
  -- marketing_facts ids. Checked when saved; facts are never deleted.
  fact_ids       text[]      NOT NULL DEFAULT '{}',
  owner          text,
  due_on         date,
  draft_url      text,
  published_url  text,
  notes          text,
  created_by     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     text,
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- The starter plan the pages already show, from the GMG first-10 article plan (2026-12-14). Nothing is confirmed yet.
INSERT INTO marketing_facts (id, topic, question) VALUES
  ('seller-site', 'Selling', 'Should seller articles name StereoBuyers, Resolution AV or both?'),
  ('pickup', 'Selling', 'Pickup: free in the tri-state? Large speakers? Shipping or movers outside the area?'),
  ('payment', 'Selling', 'Payment: on the spot or later, which method, and timing for shipped gear?'),
  ('consignment', 'Selling', 'Consignment and appraisals: offered or not, and on what terms?'),
  ('estates', 'Selling', 'Estates and whole collections: handled, and any size limits?'),
  ('brands-bought', 'Selling', 'Are Audio Research, Krell, JBL, Altec and Klipsch bought?'),
  ('trade-ins', 'Trade-ins', 'Do trade-ins apply to new, pre-owned or both? How is a trade value set? Which brands?'),
  ('testing', 'Pre-owned', 'What are the testing steps for pre-owned gear, who does them, and how is it packed and shipped?'),
  ('warranty', 'Pre-owned', 'Warranty and returns on pre-owned: what applies, if anything?'),
  ('mcintosh', 'Pre-owned', 'What does RAV check and restore on McIntosh? Is there stock on hand?'),
  ('turntables', 'Pre-owned', 'Which turntable brands are in stock? Is setup or service offered with a sale?'),
  ('listening-room', 'Showroom', 'Listening-room address, hours and how to book, after the move?'),
  ('demo-brands', 'Showroom', 'Which brands can be heard in the room now? Appointment only or walk-in?'),
  ('first-visit', 'Showroom', 'What is a first visit like? Share budget ranges or not?');

INSERT INTO marketing_content (id, title, site, stage, question_ids, fact_ids) VALUES
  ('a1', 'What is the best way to sell used hi-fi equipment?', 'stereobuyers', 'facts', '{S8}', '{consignment,payment,pickup,seller-site}'),
  ('a2', 'Can I trade in my old amplifier toward new gear?', 'resolutionav', 'facts', '{G2}', '{trade-ins}'),
  ('a3', 'Buying used McIntosh: what to check before you buy', 'resolutionav', 'facts', '{R4}', '{mcintosh,warranty}'),
  ('a4', 'How is pre-owned hi-fi tested before it ships?', 'resolutionav', 'facts', '{R3,R5,G5}', '{testing,warranty}'),
  ('a5', 'How do I sell an inherited or estate stereo collection?', 'stereobuyers', 'facts', '{S4}', '{estates,consignment,pickup}'),
  ('a6', 'Downsizing? How to sell your stereo without the hassle', 'stereobuyers', 'facts', '{S6}', '{pickup,payment}'),
  ('a7', 'Who buys used Audio Research and Krell amplifiers?', 'stereobuyers', 'facts', '{S7}', '{brands-bought,pickup}'),
  ('a8', 'Buying a used turntable: dealer or marketplace?', 'resolutionav', 'facts', '{R6}', '{turntables,warranty}'),
  ('a9', 'Your first serious two-channel system in New York', 'resolutionav', 'facts', '{G14,G13}', '{listening-room,first-visit}'),
  ('a10', 'Where to hear DeVore, Leben and Fyne speakers in NYC', 'resolutionav', 'facts', '{G8,G9,G12}', '{demo-brands,listening-room}');
-- The list falls back to created_at, so space the rows out to keep the plan's ranked order.
UPDATE marketing_content SET created_at = created_at + substr(id, 2)::int * interval '1 millisecond';
