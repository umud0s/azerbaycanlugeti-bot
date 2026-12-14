import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export type Account = { id: string; email: string; name: string; hash: string; sv: number; created_at: string };

/**
 * Qeydiyyatdan keçən hesabların mərkəzi siyahısı (yalnız ad, e-poçt, parol heşi və sessiya nömrəsi).
 * İstifadəçinin özünün məlumatı burada deyil: hər kəsin ayrı bazası var.
 */
export class Accounts {
  private db: Database.Database;
  constructor(file: string) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    this.db = new Database(file);
    if (file !== ':memory:') this.db.pragma('journal_mode = WAL');
    this.db.exec(`CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      hash TEXT NOT NULL,
      sv INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`);
    if (file !== ':memory:') fs.chmodSync(file, 0o600);
  }
  count(): number { return (this.db.prepare('SELECT COUNT(*) n FROM accounts').get() as { n: number }).n; }
  all(): Account[] { return this.db.prepare('SELECT * FROM accounts ORDER BY created_at').all() as Account[]; }
  byId(id: string): Account | undefined { return this.db.prepare('SELECT * FROM accounts WHERE id = ?').get(id) as Account | undefined; }
  byEmail(email: string): Account | undefined { return this.db.prepare('SELECT * FROM accounts WHERE email = ?').get(email) as Account | undefined; }
  create(email: string, name: string, hash: string): Account {
    const id = `a${crypto.randomBytes(6).toString('hex')}`;
    this.db.prepare('INSERT INTO accounts(id, email, name, hash) VALUES(?,?,?,?)').run(id, email, name, hash);
    return this.byId(id)!;
  }
  /** Parolu dəyişir və bütün köhnə sessiyaları ləğv edir. */
  setHash(id: string, hash: string): void { this.db.prepare('UPDATE accounts SET hash = ?, sv = sv + 1 WHERE id = ?').run(hash, id); }
  revokeSessions(id: string): void { this.db.prepare('UPDATE accounts SET sv = sv + 1 WHERE id = ?').run(id); }
  remove(id: string): boolean { return this.db.prepare('DELETE FROM accounts WHERE id = ?').run(id).changes > 0; }
  close(): void { this.db.close(); }
}
