-- Filters for the search page, computed when a job is written (see src/classify.ts).
ALTER TABLE jobs ADD COLUMN brazil INTEGER NOT NULL DEFAULT 0;
ALTER TABLE jobs ADD COLUMN tech INTEGER NOT NULL DEFAULT 0;

-- Clearing the version makes the next crawl rewrite every open job, which fills the new columns.
UPDATE jobs SET version = '' WHERE closed_at IS NULL;

CREATE INDEX jobs_open_filters ON jobs (closed_at, brazil, tech, published_at DESC);
