-- Hamı UTC ISO vaxt; pul tam ədəd qəpikdir (amount_q).
CREATE TABLE tasks (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  due_at TEXT, assignee TEXT, form TEXT, status TEXT NOT NULL DEFAULT 'planned',
  remind_before_min INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE meetings (
  id INTEGER PRIMARY KEY, topic TEXT NOT NULL CHECK (length(trim(topic)) > 0),
  at TEXT, with_whom TEXT, place TEXT, status TEXT NOT NULL DEFAULT 'planned', result TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE projects (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  kind TEXT, status TEXT NOT NULL DEFAULT 'active', progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  due_date TEXT, budget_q INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE accounts (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  kind TEXT NOT NULL DEFAULT 'cash', opening_balance_q INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE categories (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('income','expense')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (name, kind)
);
CREATE TABLE recurring (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, amount_q INTEGER NOT NULL CHECK (amount_q > 0),
  day_of_month INTEGER NOT NULL CHECK (day_of_month BETWEEN 1 AND 31),
  account_id INTEGER REFERENCES accounts(id), category_id INTEGER REFERENCES categories(id),
  ends_on TEXT, last_generated_month TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE transactions (
  id INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  kind TEXT NOT NULL CHECK (kind IN ('income','expense','transfer_out','transfer_in')),
  amount_q INTEGER NOT NULL CHECK (amount_q > 0),
  category_id INTEGER REFERENCES categories(id), note TEXT, at TEXT NOT NULL,
  transfer_group_id TEXT, recurring_id INTEGER REFERENCES recurring(id),
  status TEXT NOT NULL DEFAULT 'done' CHECK (status IN ('done','expected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_tx_account ON transactions(account_id);
CREATE INDEX idx_tx_at ON transactions(at);
CREATE TABLE debts (
  id INTEGER PRIMARY KEY, person TEXT NOT NULL CHECK (length(trim(person)) > 0),
  direction TEXT NOT NULL CHECK (direction IN ('i_owe','owed_to_me')),
  principal_q INTEGER NOT NULL CHECK (principal_q > 0), due_date TEXT, plan_note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE debt_payments (
  id INTEGER PRIMARY KEY, debt_id INTEGER NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
  amount_q INTEGER NOT NULL CHECK (amount_q > 0), at TEXT NOT NULL, account_id INTEGER REFERENCES accounts(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE bills (
  id INTEGER PRIMARY KEY, service TEXT NOT NULL, amount_q INTEGER NOT NULL CHECK (amount_q > 0), due_date TEXT,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','paid','late')),
  meter_reading TEXT, paid_tx_id INTEGER REFERENCES transactions(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE budgets (
  id INTEGER PRIMARY KEY, category_id INTEGER NOT NULL REFERENCES categories(id), month TEXT NOT NULL,
  limit_q INTEGER NOT NULL CHECK (limit_q > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (category_id, month)
);
CREATE TABLE savings_goals (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, target_q INTEGER NOT NULL CHECK (target_q > 0),
  saved_q INTEGER NOT NULL DEFAULT 0 CHECK (saved_q >= 0), due_date TEXT, monthly_q INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE health_entries (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL CHECK (length(trim(title)) > 0), kind TEXT, at TEXT,
  status TEXT NOT NULL DEFAULT 'planned', remind_before_min INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE movies (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL CHECK (length(trim(title)) > 0), genre TEXT, year INTEGER,
  runtime_min INTEGER, where_to_watch TEXT, with_whom TEXT, status TEXT NOT NULL DEFAULT 'to_watch', rating INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE home_ideas (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL CHECK (length(trim(title)) > 0), room TEXT, est_price_q INTEGER,
  priority TEXT NOT NULL DEFAULT 'medium', status TEXT NOT NULL DEFAULT 'idea',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE trips (
  id INTEGER PRIMARY KEY, place TEXT NOT NULL CHECK (length(trim(place)) > 0), dates_text TEXT, budget_q INTEGER,
  status TEXT NOT NULL DEFAULT 'idea', progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

INSERT INTO categories(name, kind) VALUES
 ('Ərzaq','expense'),('Nəqliyyat','expense'),('Kafe','expense'),('Sağlamlıq','expense'),
 ('Əyləncə','expense'),('Geyim','expense'),('Kommunal','expense'),('Borc ödənişi','expense'),('Digər','expense'),
 ('Əmək haqqı','income'),('Layihə','income'),('İcarə','income'),('Digər','income');
