-- Təkliflər (satış boru kəməri): göndərildi → danışıqda → qazanıldı / itirildi
CREATE TABLE proposals (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  amount_q INTEGER NOT NULL CHECK (amount_q > 0),
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','talk','won','lost')),
  sent_at TEXT, decision_date TEXT, closed_at TEXT,
  lost_reason TEXT CHECK (lost_reason IS NULL OR lost_reason IN ('budget','timing','silence','fit','other')),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_proposals_contact ON proposals(contact_id);
CREATE INDEX idx_proposals_status ON proposals(status);
