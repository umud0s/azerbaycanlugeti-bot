-- Peşə rejimləri (taksi, mühasib, həkim). Hər rejimin öz cədvəlləri var: rejim dəyişəndə heç nə silinmir.
CREATE TABLE taxi_earnings (
  id INTEGER PRIMARY KEY, day TEXT NOT NULL, platform TEXT,
  amount_q INTEGER NOT NULL CHECK (amount_q > 0), trips INTEGER NOT NULL DEFAULT 0 CHECK (trips >= 0),
  km INTEGER CHECK (km IS NULL OR km >= 0), note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE taxi_costs (
  id INTEGER PRIMARY KEY, day TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'fuel' CHECK (kind IN ('fuel','wash','repair','fine','commission','other')),
  amount_q INTEGER NOT NULL CHECK (amount_q > 0), note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE taxi_services (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  due_on TEXT NOT NULL, remind_days INTEGER NOT NULL DEFAULT 7 CHECK (remind_days BETWEEN 0 AND 120), note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE acc_clients (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  tax_id TEXT, phone TEXT, monthly_fee_q INTEGER CHECK (monthly_fee_q IS NULL OR monthly_fee_q > 0), note TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE acc_deadlines (
  id INTEGER PRIMARY KEY, client_id INTEGER REFERENCES acc_clients(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0), due_on TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
  repeat TEXT NOT NULL DEFAULT 'none' CHECK (repeat IN ('none','monthly','quarterly','yearly')),
  remind_days INTEGER NOT NULL DEFAULT 3 CHECK (remind_days BETWEEN 0 AND 60), note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE acc_fees (
  id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES acc_clients(id) ON DELETE CASCADE,
  month TEXT NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  amount_q INTEGER NOT NULL CHECK (amount_q > 0), paid_on TEXT, note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (client_id, month)
);

CREATE TABLE doc_patients (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  phone TEXT, birth_date TEXT, note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE doc_visits (
  id INTEGER PRIMARY KEY, patient_id INTEGER REFERENCES doc_patients(id) ON DELETE SET NULL,
  at TEXT NOT NULL, reason TEXT, fee_q INTEGER CHECK (fee_q IS NULL OR fee_q > 0),
  paid INTEGER NOT NULL DEFAULT 0 CHECK (paid IN (0,1)),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','done','cancelled','no_show')),
  follow_up_on TEXT, note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
