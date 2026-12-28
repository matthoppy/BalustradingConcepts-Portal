-- Designs customers send from the balustrade and fence designer, on the website or in SetOut. One row for each design as it was sent.
CREATE TABLE job_designs (
  id INTEGER PRIMARY KEY,
  -- The sender's own ids for the job and the design on it. The same design and revision sent again is not a second job.
  external_job_id TEXT NOT NULL,
  external_id TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  reference TEXT,
  url TEXT,
  -- Empty until the job is made.
  job_id INTEGER,
  version_id INTEGER,
  -- The customer's picture, in job_files.
  picture_file_id INTEGER,
  files_kept INTEGER NOT NULL DEFAULT 0,
  -- What was sent, and what became of it.
  payload_json TEXT NOT NULL,
  plan_json TEXT,
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (external_id, revision)
);
CREATE INDEX idx_job_designs_job ON job_designs (job_id);
CREATE INDEX idx_job_designs_external_job ON job_designs (external_job_id);
