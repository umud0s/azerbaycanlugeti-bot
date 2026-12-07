-- İş: təkrarlanan tapşırıq, görüş müddəti, əməliyyatın layihəyə bağlanması.
-- Şəxsi: dərman cədvəli, çəki/nəbz ölçüləri, filmin IMDb məlumatı.
ALTER TABLE tasks ADD COLUMN repeat TEXT CHECK (repeat IS NULL OR repeat IN ('daily','weekly','monthly'));
ALTER TABLE meetings ADD COLUMN duration_min INTEGER NOT NULL DEFAULT 60 CHECK (duration_min BETWEEN 5 AND 1440);
ALTER TABLE transactions ADD COLUMN project_id INTEGER REFERENCES projects(id);
CREATE INDEX idx_tx_project ON transactions(project_id);
CREATE TABLE medications (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL CHECK (length(trim(name)) > 0), dose TEXT,
  times TEXT NOT NULL, start_date TEXT, end_date TEXT, active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE health_metrics (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('weight','pulse')), value REAL NOT NULL CHECK (value > 0),
  at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_metrics_kind_at ON health_metrics(kind, at);
ALTER TABLE movies ADD COLUMN imdb_rating REAL;
ALTER TABLE movies ADD COLUMN imdb_id TEXT;
ALTER TABLE movies ADD COLUMN poster_url TEXT;
