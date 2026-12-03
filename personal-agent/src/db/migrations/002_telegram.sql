-- Telegram: göndərilmiş bildirişlərin qeydi (təkrar göndərməmək üçün).
CREATE TABLE sent_notifications (
  key TEXT PRIMARY KEY,
  sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
