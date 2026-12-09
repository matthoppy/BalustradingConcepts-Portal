-- One-time staff invites. The token is shown only to someone who can manage staff.
-- No passwords are stored here.

CREATE TABLE staff_invites (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  role_id INTEGER NOT NULL,
  token TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by INTEGER,
  revoked_at TEXT,
  accepted_at TEXT
);

-- Safa-Slat is quoted again. The rules live in the app catalogue until an admin saves the system.
UPDATE systems
SET active = 1,
    family = 'framed_baluster',
    completeness = 'complete',
    summary = 'Horizontal or vertical aluminium slats on a framed post. SAF is 50 x 16 mm; Structa-Slat STH is 70 x 19 mm.',
    decision_notes = 'Matt confirmed BCL still sells Safa-Slat. Post centres are a placeholder until the fabricators manual table is entered. The public brochure does not publish that table.'
WHERE code = 'safa-slat';
