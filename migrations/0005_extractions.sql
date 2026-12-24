-- What the LLM read in each posting. Kept apart from jobs: the crawl owns that table, and this one can be rebuilt.
CREATE TABLE extractions (
  job_id TEXT PRIMARY KEY REFERENCES jobs (id),
  version TEXT NOT NULL,            -- jobs.version that was read; a different one means the posting changed
  area TEXT,
  seniority TEXT,
  workplace TEXT,                   -- used only when the source does not say
  stack TEXT,                       -- JSON array
  salary_min REAL,
  salary_max REAL,
  salary_currency TEXT,
  salary_period TEXT,
  model TEXT,
  extracted_at TEXT,                -- null while no attempt at this version has worked
  attempts INTEGER NOT NULL DEFAULT 0
);

-- Problems already reported by email, so each one is sent once when it starts and once when it ends.
CREATE TABLE alerts (
  id TEXT PRIMARY KEY,
  message TEXT NOT NULL,
  since TEXT NOT NULL
);
