import { loadConfig } from './config.js';
import { buildApp } from './app.js';
import { openDb, migrate } from './db/index.js';
import { startBackupSchedule } from './backup.js';
import { startTelegram } from './telegram/scheduler.js';

const config = loadConfig(process.env);
const db = openDb(config.dbPath);
migrate(db);
const app = buildApp({ config, db });
startBackupSchedule(db, config.backupDir);
startTelegram(db);
app.listen({ port: config.port, host: '0.0.0.0' }).then(() => {
  console.log(`Şəxsi Agent ${config.port} portunda işləyir`);
});
