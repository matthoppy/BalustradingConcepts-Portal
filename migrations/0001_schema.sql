-- Staff CRM schema. SQLite / D1. Foreign keys are declared for readers;
-- the app does not rely on the engine enforcing them.

CREATE TABLE staff_users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff',
  password_hash TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE customer_classes (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  discount_pct REAL NOT NULL
);

CREATE TABLE customers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  class_code TEXT NOT NULL DEFAULT 'home_owner',
  phone TEXT,
  email TEXT,
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE contacts (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  role TEXT,
  phone TEXT,
  email TEXT
);

CREATE TABLE sites (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  address TEXT,
  notes TEXT
);

CREATE TABLE job_counter (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  next_no INTEGER NOT NULL
);
CREATE TABLE quote_counter (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  next_no INTEGER NOT NULL
);
CREATE TABLE po_counter (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  next_no INTEGER NOT NULL
);
INSERT INTO job_counter (id, next_no) VALUES (1, 1);
INSERT INTO quote_counter (id, next_no) VALUES (1, 1);
INSERT INTO po_counter (id, next_no) VALUES (1, 1);

CREATE TABLE jobs (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL,
  site_id INTEGER,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'lead',
  occupancy TEXT NOT NULL DEFAULT 'housing',
  children_present INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE job_events (
  id INTEGER PRIMARY KEY,
  job_id INTEGER NOT NULL,
  status TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE quotes (
  id INTEGER PRIMARY KEY,
  job_id INTEGER NOT NULL,
  number TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE quote_versions (
  id INTEGER PRIMARY KEY,
  quote_id INTEGER NOT NULL,
  version_no INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  discount_pct REAL,
  manual_discount INTEGER NOT NULL DEFAULT 0,
  valid_days INTEGER,
  notes TEXT,
  cost_total REAL,
  gross_total REAL,
  nett_total REAL,
  gst_total REAL,
  sell_total REAL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (quote_id, version_no)
);

CREATE TABLE quote_items (
  id INTEGER PRIMARY KEY,
  version_id INTEGER NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  system_code TEXT NOT NULL,
  description TEXT,
  input_json TEXT NOT NULL,
  result_json TEXT,
  price_json TEXT,
  manual_sell REAL
);

CREATE TABLE suppliers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  notes TEXT
);

CREATE TABLE profiles (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  library TEXT,
  classification TEXT,
  stock_length_mm INTEGER NOT NULL DEFAULT 6000
);

CREATE TABLE profile_prices (
  id INTEGER PRIMARY KEY,
  profile_id INTEGER NOT NULL,
  finish_group TEXT NOT NULL,
  cost_per_m REAL,
  price_list_name TEXT NOT NULL DEFAULT 'seed',
  effective_from TEXT NOT NULL DEFAULT '2026-01-01',
  effective_to TEXT
);

CREATE TABLE components (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  unit TEXT NOT NULL DEFAULT 'each'
);

CREATE TABLE component_prices (
  id INTEGER PRIMARY KEY,
  component_id INTEGER NOT NULL,
  cost_each REAL,
  price_list_name TEXT NOT NULL DEFAULT 'seed',
  effective_from TEXT NOT NULL DEFAULT '2026-01-01',
  effective_to TEXT
);

CREATE TABLE fills (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  library TEXT,
  thickness_mm REAL,
  cost_per_m2 REAL,
  legacy INTEGER NOT NULL DEFAULT 0,
  unusable INTEGER NOT NULL DEFAULT 0,
  preferred INTEGER NOT NULL DEFAULT 0,
  price_list_name TEXT NOT NULL DEFAULT 'seed'
);

CREATE TABLE systems (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  family TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  completeness TEXT NOT NULL,
  postless INTEGER NOT NULL DEFAULT 0,
  uses_glass INTEGER NOT NULL DEFAULT 0,
  summary TEXT,
  decision_notes TEXT,
  definition_json TEXT NOT NULL
);

CREATE TABLE labour_rates (
  area TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  rate_per_hour REAL NOT NULL,
  placeholder INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  gst REAL NOT NULL,
  markup_aluminium REAL NOT NULL,
  markup_hardware REAL NOT NULL,
  markup_glass REAL NOT NULL,
  markup_labour REAL NOT NULL,
  max_discount REAL NOT NULL,
  kerf_mm REAL NOT NULL,
  min_offcut_mm REAL NOT NULL,
  extrusion_cost_basis TEXT NOT NULL,
  edge_polish_per_m REAL NOT NULL,
  quote_valid_days INTEGER NOT NULL,
  xero_sales_account TEXT NOT NULL,
  deposit_pct REAL NOT NULL
);

CREATE TABLE purchase_orders (
  id INTEGER PRIMARY KEY,
  job_id INTEGER,
  quote_version_id INTEGER,
  number TEXT NOT NULL UNIQUE,
  supplier_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE purchase_order_lines (
  id INTEGER PRIMARY KEY,
  po_id INTEGER NOT NULL,
  code TEXT NOT NULL,
  description TEXT,
  qty REAL NOT NULL,
  unit TEXT NOT NULL,
  length_mm INTEGER,
  notes TEXT
);

CREATE TABLE offcuts (
  id INTEGER PRIMARY KEY,
  profile_code TEXT NOT NULL,
  length_mm INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'available',
  source_job TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE xero_tokens (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  access_token TEXT,
  refresh_token TEXT,
  expires_at TEXT,
  tenant_id TEXT,
  tenant_name TEXT
);

CREATE TABLE xero_links (
  id INTEGER PRIMARY KEY,
  job_id INTEGER,
  quote_version_id INTEGER,
  xero_invoice_id TEXT,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_jobs_status ON jobs (status);
CREATE INDEX idx_jobs_customer ON jobs (customer_id);
CREATE INDEX idx_quotes_job ON quotes (job_id);
CREATE INDEX idx_versions_quote ON quote_versions (quote_id);
CREATE INDEX idx_items_version ON quote_items (version_id);
CREATE INDEX idx_offcuts_profile ON offcuts (profile_code, status);
CREATE INDEX idx_profile_prices ON profile_prices (profile_id, finish_group);
