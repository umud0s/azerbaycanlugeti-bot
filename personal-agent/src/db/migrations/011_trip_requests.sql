-- Səyahət köməkçisi: yazılı tapşırıq, araşdırma nəticəsi (təklif) və yaranan səyahət
CREATE TABLE trip_requests (
  id INTEGER PRIMARY KEY,
  prompt TEXT NOT NULL CHECK (length(trim(prompt)) > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','failed')),
  proposal TEXT,
  error TEXT,
  trip_id INTEGER REFERENCES trips(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
