-- Roles, job types, and the fuller job and customer fields.
-- No passwords and no customer rows are inserted here.

CREATE TABLE roles (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  built_in TEXT,
  permissions TEXT NOT NULL
);

INSERT INTO roles (id, name, built_in, permissions) VALUES
  (1, 'Admin', 'admin', '{"invoicing":1,"financials":1,"costs":1,"pricing_rules":1,"settings":1,"staff":1}'),
  (2, 'Office', NULL, '{"invoicing":1,"financials":1,"costs":0,"pricing_rules":0,"settings":0,"staff":0}');

ALTER TABLE staff_users ADD COLUMN role_id INTEGER;
UPDATE staff_users SET role_id = 1 WHERE role = 'admin';
UPDATE staff_users SET role_id = 2 WHERE role_id IS NULL;

CREATE TABLE job_types (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  barrier TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

INSERT INTO job_types (code, name, barrier, sort_order) VALUES
  ('residential', 'Residential', 'housing', 1),
  ('commercial', 'Commercial', 'other', 2),
  ('pool', 'Pool fence', 'pool', 3),
  ('heat_pump', 'Heat pump cover', 'none', 4);

INSERT OR IGNORE INTO customer_classes (code, name, discount_pct) VALUES ('retail', 'Retail', 0);

ALTER TABLE customers ADD COLUMN code TEXT;
ALTER TABLE customers ADD COLUMN kind TEXT NOT NULL DEFAULT 'person';
ALTER TABLE customers ADD COLUMN mobile TEXT;
ALTER TABLE customers ADD COLUMN address TEXT;
ALTER TABLE customers ADD COLUMN main_contact TEXT;
ALTER TABLE customers ADD COLUMN account_type TEXT NOT NULL DEFAULT 'cash';
ALTER TABLE customers ADD COLUMN credit_limit REAL;
ALTER TABLE customers ADD COLUMN tax_exempt INTEGER NOT NULL DEFAULT 0;
ALTER TABLE customers ADD COLUMN tax_exemption_code TEXT;
ALTER TABLE customers ADD COLUMN salesperson_id INTEGER;

ALTER TABLE contacts ADD COLUMN mobile TEXT;
ALTER TABLE contacts ADD COLUMN use_for_email INTEGER NOT NULL DEFAULT 0;

ALTER TABLE jobs ADD COLUMN job_type_code TEXT NOT NULL DEFAULT 'residential';
ALTER TABLE jobs ADD COLUMN lead_source TEXT;
ALTER TABLE jobs ADD COLUMN assignee_id INTEGER;
ALTER TABLE jobs ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal';
ALTER TABLE jobs ADD COLUMN tags TEXT;
ALTER TABLE jobs ADD COLUMN customer_ref TEXT;
ALTER TABLE jobs ADD COLUMN variation_code TEXT;
ALTER TABLE jobs ADD COLUMN region TEXT;
ALTER TABLE jobs ADD COLUMN comments TEXT;
ALTER TABLE jobs ADD COLUMN access_notes TEXT;
ALTER TABLE jobs ADD COLUMN floor_level TEXT;
ALTER TABLE jobs ADD COLUMN substrate TEXT;
ALTER TABLE jobs ADD COLUMN fixing TEXT;
ALTER TABLE jobs ADD COLUMN consent_required INTEGER;
ALTER TABLE jobs ADD COLUMN consent_number TEXT;
ALTER TABLE jobs ADD COLUMN styles TEXT;
ALTER TABLE jobs ADD COLUMN approx_metres REAL;
ALTER TABLE jobs ADD COLUMN glass_spec TEXT;
ALTER TABLE jobs ADD COLUMN finish_colour TEXT;
ALTER TABLE jobs ADD COLUMN scope TEXT;
ALTER TABLE jobs ADD COLUMN enquiry_date TEXT;
ALTER TABLE jobs ADD COLUMN rfq_date TEXT;
ALTER TABLE jobs ADD COLUMN quote_date TEXT;
ALTER TABLE jobs ADD COLUMN quote_due TEXT;
ALTER TABLE jobs ADD COLUMN quote_closed TEXT;
ALTER TABLE jobs ADD COLUMN measure_date TEXT;
ALTER TABLE jobs ADD COLUMN install_date TEXT;
ALTER TABLE jobs ADD COLUMN lead_time_days INTEGER;
ALTER TABLE jobs ADD COLUMN builder_name TEXT;
ALTER TABLE jobs ADD COLUMN architect_name TEXT;
ALTER TABLE jobs ADD COLUMN site_contact_name TEXT;
ALTER TABLE jobs ADD COLUMN site_contact_phone TEXT;
ALTER TABLE jobs ADD COLUMN site_contact_email TEXT;

UPDATE jobs SET job_type_code = 'pool' WHERE occupancy = 'pool';
UPDATE jobs SET job_type_code = 'commercial' WHERE occupancy = 'other';
UPDATE jobs SET children_present = 1;

CREATE TABLE job_parties (
  job_id INTEGER NOT NULL,
  role TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'customer',
  name TEXT,
  address TEXT,
  contact_name TEXT,
  phone TEXT,
  email TEXT,
  PRIMARY KEY (job_id, role)
);

CREATE TABLE job_files (
  id INTEGER PRIMARY KEY,
  job_id INTEGER NOT NULL,
  r2_key TEXT NOT NULL,
  filename TEXT NOT NULL,
  content_type TEXT,
  size_bytes INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

ALTER TABLE job_events ADD COLUMN actor_name TEXT;
