-- Keep sales layouts with a specific quote revision and out of manufacturing.
ALTER TABLE quote_versions ADD COLUMN planner_json TEXT;
ALTER TABLE quote_versions ADD COLUMN planner_revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE quote_items ADD COLUMN sell_overrides TEXT;

INSERT OR IGNORE INTO job_types(code,name,barrier,sort_order) VALUES
  ('fencing','Boundary fencing','none',5),
  ('gates','Gates','none',6),
  ('handrails','Handrails','none',7),
  ('screens','Privacy screens','none',8),
  ('services','Services & extras','none',9);
