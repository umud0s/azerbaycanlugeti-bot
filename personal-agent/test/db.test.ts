import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { openDb, migrate } from '../src/db/index.js';

describe('migrations', () => {
  it('is idempotent and records the latest schema_version', () => {
    const db = openDb(':memory:');
    migrate(db);
    migrate(db);
    const row = db.prepare('SELECT MAX(version) AS v FROM schema_version').get() as { v: number };
    expect(row.v).toBe(fs.readdirSync('src/db/migrations').filter((f) => /^\d+_.*\.sql$/.test(f)).length);
  });
  it('rejects a bad transaction kind', () => {
    const db = openDb(':memory:');
    migrate(db);
    db.prepare("INSERT INTO accounts(name,kind,opening_balance_q) VALUES('a','cash',0)").run();
    expect(() =>
      db.prepare("INSERT INTO transactions(account_id,kind,amount_q,at) VALUES(1,'bad',100,'2026-12-01T00:00:00Z')").run(),
    ).toThrow(/CHECK/);
  });
  it('rejects a transaction for a missing account', () => {
    const db = openDb(':memory:');
    migrate(db);
    expect(() =>
      db.prepare("INSERT INTO transactions(account_id,kind,amount_q,at) VALUES(99,'expense',100,'2026-12-01T00:00:00Z')").run(),
    ).toThrow(/FOREIGN KEY/);
  });
});
