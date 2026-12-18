-- Bərbər, SMM və foto/video rejimləri (hər birinin öz cədvəli).
CREATE TABLE bar_clients (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL CHECK (length(trim(name)) > 0), phone TEXT, note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE bar_services (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  price_q INTEGER NOT NULL CHECK (price_q > 0), duration_min INTEGER NOT NULL DEFAULT 30 CHECK (duration_min BETWEEN 5 AND 600),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE bar_appointments (
  id INTEGER PRIMARY KEY, client_id INTEGER REFERENCES bar_clients(id) ON DELETE SET NULL,
  service_id INTEGER REFERENCES bar_services(id) ON DELETE SET NULL,
  at TEXT NOT NULL, duration_min INTEGER NOT NULL DEFAULT 30 CHECK (duration_min BETWEEN 5 AND 600),
  price_q INTEGER CHECK (price_q IS NULL OR price_q > 0), paid INTEGER NOT NULL DEFAULT 0 CHECK (paid IN (0,1)),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','done','cancelled','no_show')), note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE smm_brands (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL CHECK (length(trim(name)) > 0), platforms TEXT,
  monthly_fee_q INTEGER CHECK (monthly_fee_q IS NULL OR monthly_fee_q > 0), contact TEXT, note TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE smm_posts (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES smm_brands(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0), platform TEXT, publish_on TEXT,
  format TEXT NOT NULL DEFAULT 'post' CHECK (format IN ('post','reels','story','carousel','video','other')),
  status TEXT NOT NULL DEFAULT 'idea' CHECK (status IN ('idea','draft','approved','published')),
  caption TEXT, note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE smm_tasks (
  id INTEGER PRIMARY KEY, brand_id INTEGER REFERENCES smm_brands(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0), due_on TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')), note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE ph_clients (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL CHECK (length(trim(name)) > 0), phone TEXT, note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE ph_jobs (
  id INTEGER PRIMARY KEY, client_id INTEGER REFERENCES ph_clients(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  kind TEXT NOT NULL DEFAULT 'photo' CHECK (kind IN ('photo','video','both')),
  shoot_at TEXT, place TEXT, price_q INTEGER CHECK (price_q IS NULL OR price_q > 0),
  paid_q INTEGER NOT NULL DEFAULT 0 CHECK (paid_q >= 0), deliver_by TEXT,
  status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','shot','editing','delivered','cancelled')), note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
