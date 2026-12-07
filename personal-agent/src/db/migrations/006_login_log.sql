-- Giriş jurnalı: kim, nə vaxt, hansı cihazdan girməyə çalışıb.
CREATE TABLE login_events (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ip TEXT NOT NULL,
  ua TEXT NOT NULL DEFAULT '',
  outcome TEXT NOT NULL CHECK (outcome IN ('ok','wrong_password','wrong_code','locked'))
);
