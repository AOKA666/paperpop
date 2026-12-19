-- Aggregate site events from the platform kit (POST /api/_site/events).
-- Aggregate mode: no visitor identifiers are stored — no sid, no attempt_id,
-- no checkout references. props keeps only retry/probe/funnel tags.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '',
  props TEXT NOT NULL DEFAULT '{}',
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_name_ts ON shipsite_events (name, ts);
