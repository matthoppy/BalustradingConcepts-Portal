-- Calendar bookings and a secret iCal token per staff user.
-- Additive only: new tables, new columns, and an index. No existing rows are updated or deleted.

CREATE TABLE schedule_bookings (
  id INTEGER PRIMARY KEY,
  job_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  title TEXT,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  address TEXT,
  notes TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_schedule_bookings_start ON schedule_bookings (starts_at);
CREATE INDEX idx_schedule_bookings_job ON schedule_bookings (job_id);

CREATE TABLE schedule_assignees (
  booking_id INTEGER NOT NULL,
  staff_id INTEGER NOT NULL,
  PRIMARY KEY (booking_id, staff_id)
);

ALTER TABLE jobs ADD COLUMN delivery_date TEXT;
ALTER TABLE jobs ADD COLUMN workshop_date TEXT;

ALTER TABLE staff_users ADD COLUMN calendar_token TEXT;
CREATE UNIQUE INDEX idx_staff_calendar_token ON staff_users (calendar_token);
