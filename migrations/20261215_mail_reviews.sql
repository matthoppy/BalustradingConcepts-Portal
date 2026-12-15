CREATE TABLE IF NOT EXISTS mail_reviews (
 id INTEGER PRIMARY KEY,
 job_id INTEGER REFERENCES jobs(id),
 original_status TEXT,
 summary TEXT NOT NULL,
 follow_up TEXT NOT NULL,
 due TEXT,
 submitted_by TEXT NOT NULL,
 submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 decision TEXT,
 reviewed_by TEXT,
 reviewed_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS mail_pending ON mail_reviews(ifnull(job_id,0),summary) WHERE decision IS NULL;
CREATE TRIGGER IF NOT EXISTS mail_review_approve AFTER UPDATE OF decision ON mail_reviews
WHEN OLD.decision IS NULL AND NEW.decision IN ('note','accepted','in_production','installed')
BEGIN
 UPDATE jobs SET status=NEW.decision, updated_at=CURRENT_TIMESTAMP
 WHERE id=NEW.job_id AND NEW.decision!='note' AND status=NEW.original_status;
 INSERT INTO job_events(job_id,status,note,actor_name)
 SELECT id,status,'Email review #'||NEW.id||' · '||NEW.summary||' · '||NEW.follow_up||coalesce(' · Due '||NEW.due,''),NEW.reviewed_by FROM jobs WHERE id=NEW.job_id;
END;
