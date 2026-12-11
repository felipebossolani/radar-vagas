-- One row per job posting, keyed by where it came from.
CREATE TABLE jobs (
  id TEXT PRIMARY KEY,              -- source:board:external_id
  source TEXT NOT NULL,             -- greenhouse | ashby
  board TEXT NOT NULL,              -- the company's board slug on that source
  external_id TEXT NOT NULL,
  company TEXT NOT NULL,
  title TEXT NOT NULL,
  department TEXT,
  location TEXT,
  workplace TEXT,                   -- remote | hybrid | onsite, when the source says
  url TEXT NOT NULL,
  description TEXT,                 -- plain text
  version TEXT NOT NULL,            -- changes when the posting changes; used to skip unchanged jobs
  published_at TEXT,
  first_seen_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  closed_at TEXT                    -- set when the job disappears from its board
);

CREATE INDEX jobs_by_board ON jobs (source, board);
CREATE INDEX jobs_open_recent ON jobs (closed_at, published_at DESC);

-- Last crawl result per board, for the stats endpoint and debugging.
CREATE TABLE boards (
  source TEXT NOT NULL,
  board TEXT NOT NULL,
  company TEXT NOT NULL,
  last_crawled_at TEXT,
  last_status TEXT,                 -- ok | error message
  open_jobs INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (source, board)
);
