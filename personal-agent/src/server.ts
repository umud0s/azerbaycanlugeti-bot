import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './config.js';
import { buildApp } from './app.js';
import { openDb, migrate } from './db/index.js';
import { startBackupSchedule } from './backup.js';
import { Tenants, OWNER_ID } from './tenants.js';
import { startTelegram, type TelegramRunner } from './telegram/scheduler.js';

const config = loadConfig(process.env);
const ownerDb = openDb(config.dbPath);
migrate(ownerDb);
const tenants = Tenants.open(config, ownerDb);

// Hər istifadəçinin öz xatırlatma dövrü və ehtiyat nüsxəsi var.
const running = new Map<string, { tg: TelegramRunner; backup: NodeJS.Timeout }>();
tenants.onOpen((u, db) => {
  const dir = u.id === OWNER_ID ? config.backupDir : path.join(config.backupDir, u.id);
  running.set(u.id, { tg: startTelegram(db, undefined, tenants.senderFor(u.id)), backup: startBackupSchedule(db, dir) });
});
tenants.onClose((id) => {
  const r = running.get(id);
  if (r) { r.tg.stop(); clearInterval(r.backup); running.delete(id); }
  // Hesab silinəndə onun ehtiyat nüsxələri də silinir (məxfilik siyasətində verilən söz).
  if (id !== OWNER_ID) fs.rmSync(path.join(config.backupDir, id), { recursive: true, force: true });
});
tenants.openAll();

const app = buildApp({ config, db: ownerDb, tenants });
app.listen({ port: config.port, host: '0.0.0.0' }).then(() => {
  console.log(`Şəxsi Agent ${config.port} portunda işləyir`);
});
