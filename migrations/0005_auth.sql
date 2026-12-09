-- Login throttling and the one-time admin bootstrap flag.
-- No passwords are stored here.

CREATE TABLE login_attempts (
  id INTEGER PRIMARY KEY,
  bucket TEXT NOT NULL,
  attempted_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_login_attempts_bucket ON login_attempts (bucket, attempted_at);

CREATE TABLE bootstrap (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  used_at TEXT
);

INSERT INTO bootstrap (id, used_at) VALUES (1, NULL);
