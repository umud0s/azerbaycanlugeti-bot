import { loadConfig } from './config.js';
import { buildApp } from './app.js';
import { openDb, migrate } from './db/index.js';
import { startBackupSchedule } from './backup.js';
import { makePushSender } from './push/index.js';
import { startTelegram } from './telegram/scheduler.js';

const config = loadConfig(process.env);
const db = openDb(config.dbPath);
migrate(db);
const push = makePushSender(db);
const app = buildApp({ config, db, push });
startBackupSchedule(db, config.backupDir);
startTelegram(db, undefined, push);
app.listen({ port: config.port, host: '0.0.0.0' }).then(() => {
  console.log(`Şəxsi Agent ${config.port} portunda işləyir`);
});
