import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { openDb, migrate } from '../src/db/index.js';
import { runBackup } from '../src/backup.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bk-'));

describe('runBackup', () => {
  it('writes a readable copy that keeps the rows', async () => {
    const db = openDb(':memory:');
    migrate(db);
    db.prepare("INSERT INTO tasks(title) VALUES('saxla')").run();
    const dir = tmp();
    const file = await runBackup(db, dir, new Date('2026-12-03T10:00:00Z'));
    expect(path.basename(file)).toBe('backup-2026-12-03.sqlite');
    const copy = new Database(file, { readonly: true });
    expect((copy.prepare('SELECT title FROM tasks').get() as { title: string }).title).toBe('saxla');
    copy.close();
  });
  it('deletes backups older than 14 days and keeps newer ones', async () => {
    const db = openDb(':memory:');
    migrate(db);
    const dir = tmp();
    fs.writeFileSync(path.join(dir, 'backup-2026-11-18.sqlite'), 'x'); // 15 gün əvvəl
    fs.writeFileSync(path.join(dir, 'backup-2026-11-20.sqlite'), 'x'); // 13 gün əvvəl
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'toxunma');
    await runBackup(db, dir, new Date('2026-12-03T10:00:00Z'));
    const names = fs.readdirSync(dir).sort();
    expect(names).toEqual(['backup-2026-11-20.sqlite', 'backup-2026-12-03.sqlite', 'notes.txt']);
  });
  it('uses the Baku day for the file name', async () => {
    const db = openDb(':memory:');
    migrate(db);
    const file = await runBackup(db, tmp(), new Date('2026-12-02T21:00:00Z'));
    expect(path.basename(file)).toBe('backup-2026-12-03.sqlite');
  });
});
