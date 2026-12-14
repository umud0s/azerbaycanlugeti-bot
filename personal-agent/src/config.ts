import path from 'node:path';

export type Config = {
  port: number;
  dbPath: string;
  backupDir: string;
  sessionSecret: string;
  ownerPasswordHash: string;
  tz: 'Asia/Baku';
  publicDir: string;
  /** Hər kəs özü qeydiyyatdan keçə bilirmi (REGISTRATION=closed ilə bağlanır). */
  registration: boolean;
  maxAccounts: number;
};

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const need = (k: string): string => {
    const v = env[k];
    if (!v) throw new Error(`Mühit dəyişəni çatışmır: ${k}`);
    return v;
  };
  const sessionSecret = need('SESSION_SECRET');
  const ownerPasswordHash = need('OWNER_PASSWORD_HASH');
  return {
    port: Number(env.PORT ?? 3000),
    dbPath: env.DB_PATH ?? './data/app.sqlite',
    backupDir: env.BACKUP_DIR ?? './data/backups',
    sessionSecret,
    ownerPasswordHash,
    tz: 'Asia/Baku',
    publicDir: path.resolve(env.PUBLIC_DIR ?? './public'),
    registration: (env.REGISTRATION ?? 'open') !== 'closed',
    maxAccounts: Number(env.MAX_ACCOUNTS ?? 500),
  };
}
