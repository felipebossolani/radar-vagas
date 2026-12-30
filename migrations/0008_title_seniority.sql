-- Level read from the title by a keyword rule (src/classify.ts), computed when a job is written.
-- Used when the LLM did not find a level or never reads the posting. Null when the title does not settle it.
-- Rows stored before this migration stay null until the posting changes.
ALTER TABLE jobs ADD COLUMN title_seniority TEXT;
