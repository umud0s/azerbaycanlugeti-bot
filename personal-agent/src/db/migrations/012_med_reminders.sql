-- Dərman xatırlatması: hər dərman üçün açıb-söndürmə, əvvəlcədən xəbərdarlıq və qəbul qeydi
ALTER TABLE medications ADD COLUMN remind INTEGER NOT NULL DEFAULT 1 CHECK (remind IN (0,1));
ALTER TABLE medications ADD COLUMN remind_before_min INTEGER NOT NULL DEFAULT 0 CHECK (remind_before_min BETWEEN 0 AND 120);
CREATE TABLE med_intakes (
  id INTEGER PRIMARY KEY, med_id INTEGER NOT NULL REFERENCES medications(id) ON DELETE CASCADE,
  day TEXT NOT NULL, time TEXT NOT NULL,
  taken_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (med_id, day, time)
);
