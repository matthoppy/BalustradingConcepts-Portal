-- Installer field work. Additive only: one new role, one new table, new columns, and indexes.
-- No existing customer, job, quote, or staff row is updated or deleted.

INSERT INTO roles (name, built_in, permissions)
SELECT 'Installer', 'installer', '{"invoicing":0,"financials":0,"costs":0,"pricing_rules":0,"settings":0,"staff":0}'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE built_in = 'installer');

CREATE TABLE job_snags (
  id INTEGER PRIMARY KEY,
  job_id INTEGER NOT NULL,
  booking_id INTEGER,
  category TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'normal',
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  reported_by INTEGER,
  reported_name TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  assigned_to INTEGER,
  assigned_name TEXT,
  resolved_by INTEGER,
  resolved_name TEXT,
  resolved_at TEXT,
  resolution_note TEXT,
  return_booking_id INTEGER
);

CREATE INDEX idx_job_snags_job ON job_snags (job_id);
CREATE INDEX idx_job_snags_open ON job_snags (status);

ALTER TABLE schedule_bookings ADD COLUMN completed_at TEXT;
ALTER TABLE schedule_bookings ADD COLUMN completed_by INTEGER;
ALTER TABLE schedule_bookings ADD COLUMN completion_note TEXT;

ALTER TABLE job_files ADD COLUMN kind TEXT;
ALTER TABLE job_files ADD COLUMN snag_id INTEGER;
ALTER TABLE job_files ADD COLUMN booking_id INTEGER;

CREATE INDEX IF NOT EXISTS idx_jobs_status_updated ON jobs (status, updated_at);
