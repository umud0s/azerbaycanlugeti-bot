/* Yalnız yoxlama üçün: mobil tətbiqin real serverə qarşı testləri (mobile/test/live_test.dart). Müvəqqəti bazada işləyir. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';
import { Tenants } from '../src/tenants.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bq-live-'));
const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('owner-parol-12345'), DB_PATH: path.join(dir, 'app.sqlite') });
const db = openDb(config.dbPath); migrate(db);
const app = buildApp({ config, db, tenants: Tenants.open(config, db) });
const url = await app.listen({ port: Number(process.env.PORT ?? 4599), host: '127.0.0.1' });
console.log(`listening ${url}`);
