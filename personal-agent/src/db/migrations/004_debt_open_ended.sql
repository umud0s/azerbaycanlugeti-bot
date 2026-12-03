-- migrate:no-fk
-- Ümumi məbləği olmayan davamlı öhdəliklər (məs. aylıq icarə): principal_q boş ola bilər.
-- SQLite sütun məhdudiyyətini dəyişməyə icazə vermir, cədvəl yenidən qurulur (12 addımlı rəsmi qayda).
-- debt_payments bu cədvələ ON DELETE CASCADE ilə bağlıdır, ona görə miqrasiya xarici açarlar söndürülmüş halda işləyir.
CREATE TABLE debts_new (
  id INTEGER PRIMARY KEY,
  person TEXT NOT NULL CHECK (length(trim(person)) > 0),
  direction TEXT NOT NULL CHECK (direction IN ('i_owe','owed_to_me')),
  principal_q INTEGER CHECK (principal_q IS NULL OR principal_q > 0),
  due_date TEXT,
  plan_note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  category TEXT NOT NULL DEFAULT 'other'
    CHECK (category IN ('bank','lombard','leasing','card','installment','friend','family','home','other')),
  pay_type TEXT NOT NULL DEFAULT 'once' CHECK (pay_type IN ('monthly','yearly','once')),
  installment_q INTEGER CHECK (installment_q IS NULL OR installment_q > 0),
  rate_pct REAL CHECK (rate_pct IS NULL OR (rate_pct >= 0 AND rate_pct <= 1000)),
  end_date TEXT,
  due_day INTEGER CHECK (due_day IS NULL OR (due_day BETWEEN 1 AND 31))
);
INSERT INTO debts_new (id, person, direction, principal_q, due_date, plan_note, created_at, updated_at, category, pay_type, installment_q, rate_pct, end_date, due_day)
  SELECT id, person, direction, principal_q, due_date, plan_note, created_at, updated_at, category, pay_type, installment_q, rate_pct, end_date, due_day FROM debts;
DROP TABLE debts;
ALTER TABLE debts_new RENAME TO debts;
