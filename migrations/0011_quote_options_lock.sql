-- Quote options (one quote per style the customer wants to compare) and design lock (Matt, 12 Dec 2026).
ALTER TABLE quotes ADD COLUMN option_name TEXT;
ALTER TABLE quote_versions ADD COLUMN locked_by_id INTEGER;
ALTER TABLE quote_versions ADD COLUMN locked_by_name TEXT;
ALTER TABLE quote_versions ADD COLUMN locked_at TEXT;
