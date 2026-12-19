-- Drop the assistant_feedback table (#5). The thumbs up/down buttons and the feedback view were
-- removed earlier, and the /api/assistant/feedback endpoint is gone, so nothing writes or reads it.
-- Question history stays in assistant_usage (migration 0020).

DROP TABLE IF EXISTS assistant_feedback;
