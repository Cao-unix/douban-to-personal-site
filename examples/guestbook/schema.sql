CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  work_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  delete_hash TEXT NOT NULL
);

CREATE INDEX messages_time ON messages(created_at);
