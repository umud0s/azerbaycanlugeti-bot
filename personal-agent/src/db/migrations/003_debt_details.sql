-- Borcun təfərrüatı: kateqoriya, ödəniş növü, hər ödənişin məbləği, faiz, son tarix.
-- due_date artıq «növbəti ödənişin tarixi» deməkdir; due_day ayın hansı günü olduğunu yadda saxlayır (31-dən 28-ə düşüb qaçmasın).
ALTER TABLE debts ADD COLUMN category TEXT NOT NULL DEFAULT 'other'
  CHECK (category IN ('bank','lombard','leasing','card','installment','friend','family','home','other'));
ALTER TABLE debts ADD COLUMN pay_type TEXT NOT NULL DEFAULT 'once' CHECK (pay_type IN ('monthly','yearly','once'));
ALTER TABLE debts ADD COLUMN installment_q INTEGER CHECK (installment_q IS NULL OR installment_q > 0);
ALTER TABLE debts ADD COLUMN rate_pct REAL CHECK (rate_pct IS NULL OR (rate_pct >= 0 AND rate_pct <= 1000));
ALTER TABLE debts ADD COLUMN end_date TEXT;
ALTER TABLE debts ADD COLUMN due_day INTEGER CHECK (due_day IS NULL OR (due_day BETWEEN 1 AND 31));
UPDATE debts SET due_day = CAST(substr(due_date, 9, 2) AS INTEGER) WHERE due_date IS NOT NULL;
