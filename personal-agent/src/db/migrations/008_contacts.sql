-- Əlaqə (müştəri) siyahısı və tapşırıq/görüş/əməliyyatların müştəriyə, tapşırığın layihəyə bağlanması
CREATE TABLE contacts (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL CHECK (length(trim(name)) > 0), phone TEXT, company TEXT, note TEXT,
  last_contact TEXT,
  remind_days INTEGER NOT NULL DEFAULT 30 CHECK (remind_days BETWEEN 0 AND 365),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
ALTER TABLE tasks ADD COLUMN contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL;
ALTER TABLE tasks ADD COLUMN project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL;
ALTER TABLE meetings ADD COLUMN contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL;
ALTER TABLE transactions ADD COLUMN contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL;
CREATE INDEX idx_tasks_contact ON tasks(contact_id);
CREATE INDEX idx_tasks_project ON tasks(project_id);
CREATE INDEX idx_meetings_contact ON meetings(contact_id);
CREATE INDEX idx_tx_contact ON transactions(contact_id);
