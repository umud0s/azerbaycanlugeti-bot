import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type Db = Database.Database;

export function openDb(file: string): Db {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new Database(file);
  db.pragma('foreign_keys = ON');
  if (file !== ':memory:') db.pragma('journal_mode = WAL');
  return db;
}

/** upTo yalnız testlər üçündür: köhnə sxemdə məlumat yaradıb sonrakı miqrasiyanı yoxlamaq. */
export function migrate(db: Db, upTo = Infinity): void {
  db.exec('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)');
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');
  const files = fs.readdirSync(dir).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();
  const applied = new Set((db.prepare('SELECT version FROM schema_version').all() as { version: number }[]).map((r) => r.version));
  for (const f of files) {
    const v = Number(f.split('_')[0]);
    if (applied.has(v) || v > upTo) continue;
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    // «-- migrate:no-fk»: cədvəlin yenidən qurulması. Xarici açarlar tranzaksiyadan kənarda söndürülür (əks halda DROP
    // asılı sətirləri silər), qurtarandan sonra pozuntu yoxlanılır və geri qaytarılır.
    const noFk = /^--\s*migrate:no-fk/.test(sql);
    if (noFk) db.pragma('foreign_keys = OFF');
    try {
      db.transaction(() => {
        db.exec(sql);
        if (noFk && (db.pragma('foreign_key_check') as unknown[]).length > 0) throw new Error(`Miqrasiya ${f} xarici açar pozuntusu yaratdı`);
        db.prepare('INSERT INTO schema_version(version, applied_at) VALUES(?, ?)').run(v, new Date().toISOString());
      })();
    } finally {
      if (noFk) db.pragma('foreign_keys = ON');
    }
  }
}
