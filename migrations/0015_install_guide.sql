-- Install guide (18 Dec 2026): set-out, laser datum and per-step progress for a job.
CREATE TABLE IF NOT EXISTS install_setouts (
  job_id INTEGER PRIMARY KEY REFERENCES jobs(id) ON DELETE CASCADE,
  setout_json TEXT NOT NULL,
  stack_json TEXT,
  ffl_reading INTEGER,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS install_records (
  job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  kind TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  reading_mm INTEGER,
  height_mm INTEGER,
  pedestal TEXT,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (job_id, label)
);
