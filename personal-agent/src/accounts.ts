import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export type Device = { id: string; tenant_id: string; name: string; platform: string; created_at: string; last_seen_at: string; revoked: number };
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
    this.db.exec(`CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      name TEXT NOT NULL,
      platform TEXT NOT NULL,
      refresh_hash TEXT NOT NULL,
      prev_hash TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
      refresh_expires INTEGER NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0
    )`);
    this.db.exec('CREATE INDEX IF NOT EXISTS devices_tenant ON devices(tenant_id)');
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
  setHash(id: string, hash: string): void { this.db.prepare('UPDATE accounts SET hash = ?, sv = sv + 1 WHERE id = ?').run(hash, id); this.revokeAllDevices(id); }
  revokeSessions(id: string): void { this.db.prepare('UPDATE accounts SET sv = sv + 1 WHERE id = ?').run(id); this.revokeAllDevices(id); }
  remove(id: string): boolean { this.db.prepare('DELETE FROM devices WHERE tenant_id = ?').run(id); return this.db.prepare('DELETE FROM accounts WHERE id = ?').run(id).changes > 0; }
  hasPassword(id: string): boolean { return !!this.byId(id)?.hash; }

  // --- Mobil cihazlar: hər cihazın öz yenilənmə (refresh) tokeni var, istənilən vaxt ləğv edilir. ---
  private sha(v: string): string { return crypto.createHash('sha256').update(v).digest('hex'); }
  /** Yeni cihaz sessiyası açır, bir dəfə göstərilən refresh tokeni qaytarır. */
  createDevice(tenantId: string, name: string, platform: string, now: number, ttlMs: number): { id: string; refresh: string } {
    const id = `d${crypto.randomBytes(8).toString('hex')}`;
    const refresh = crypto.randomBytes(32).toString('base64url');
    this.db.prepare('INSERT INTO devices(id, tenant_id, name, platform, refresh_hash, refresh_expires) VALUES(?,?,?,?,?,?)')
      .run(id, tenantId, name.slice(0, 60), platform.slice(0, 20), this.sha(refresh), now + ttlMs);
    return { id, refresh };
  }
  device(id: string): (Device & { refresh_expires: number }) | undefined {
    return this.db.prepare('SELECT * FROM devices WHERE id = ?').get(id) as (Device & { refresh_expires: number }) | undefined;
  }
  deviceActive(id: string, tenantId: string, now: number): boolean {
    const d = this.device(id);
    return !!d && d.tenant_id === tenantId && d.revoked === 0 && d.refresh_expires > now;
  }
  /**
   * Refresh tokenini dəyişir (hər dəfə yenisi verilir). Köhnə token təkrar işlədilərsə, bu oğurlanma əlamətidir:
   * cihaz sessiyası tamamilə ləğv edilir.
   */
  rotate(refresh: string, now: number, ttlMs: number): { id: string; tenantId: string; refresh: string } | 'reuse' | null {
    const h = this.sha(refresh);
    const cur = this.db.prepare('SELECT * FROM devices WHERE refresh_hash = ?').get(h) as (Device & { refresh_expires: number }) | undefined;
    if (cur) {
      if (cur.revoked || cur.refresh_expires <= now) return null;
      const next = crypto.randomBytes(32).toString('base64url');
      this.db.prepare("UPDATE devices SET refresh_hash = ?, prev_hash = ?, refresh_expires = ?, last_seen_at = datetime('now') WHERE id = ?").run(this.sha(next), h, now + ttlMs, cur.id);
      return { id: cur.id, tenantId: cur.tenant_id, refresh: next };
    }
    const stale = this.db.prepare('SELECT id FROM devices WHERE prev_hash = ?').get(h) as { id: string } | undefined;
    if (stale) { this.db.prepare('UPDATE devices SET revoked = 1 WHERE id = ?').run(stale.id); return 'reuse'; }
    return null;
  }
  devices(tenantId: string): Device[] {
    return this.db.prepare('SELECT id, tenant_id, name, platform, created_at, last_seen_at, revoked FROM devices WHERE tenant_id = ? AND revoked = 0 ORDER BY last_seen_at DESC').all(tenantId) as Device[];
  }
  revokeDevice(tenantId: string, id: string): boolean {
    return this.db.prepare('UPDATE devices SET revoked = 1 WHERE id = ? AND tenant_id = ? AND revoked = 0').run(id, tenantId).changes > 0;
  }
  revokeAllDevices(tenantId: string): void { this.db.prepare('UPDATE devices SET revoked = 1 WHERE tenant_id = ?').run(tenantId); }

  close(): void { this.db.close(); }
}
