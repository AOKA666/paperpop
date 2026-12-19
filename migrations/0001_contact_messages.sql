-- The contact form's store (backend contract, migration 001_contact_messages).
CREATE TABLE shipsite_contact_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT NOT NULL, email TEXT NOT NULL, ip_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_contact_created ON shipsite_contact_messages (created_at);
