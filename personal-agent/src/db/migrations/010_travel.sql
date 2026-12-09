-- Səyahət planlaması: real tarixlər, hazırlıq siyahısı, gün-gün plan və xərclər
ALTER TABLE trips ADD COLUMN start_date TEXT;
ALTER TABLE trips ADD COLUMN end_date TEXT;
ALTER TABLE trips ADD COLUMN note TEXT;
CREATE TABLE trip_items (
  id INTEGER PRIMARY KEY, trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('pack','plan','expense')),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0,1)),
  day TEXT, time TEXT, amount_q INTEGER CHECK (amount_q IS NULL OR amount_q > 0), category TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_trip_items_trip ON trip_items(trip_id, kind);
