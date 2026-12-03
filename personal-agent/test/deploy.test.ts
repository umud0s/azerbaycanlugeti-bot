import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const sh = (args: string[], env: Record<string, string> = {}) =>
  spawnSync('bash', args, { encoding: 'utf8', env: { PATH: process.env.PATH ?? '', ...env } });

import os from 'node:os';
import path from 'node:path';

describe('apply-site.sh', () => {
  function run(site: string, env = 'FOO=1\nSITE_ADDRESS=1-2-3-4.sslip.io\nBAR=2\n') {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
    fs.writeFileSync(path.join(dir, '.env'), env);
    fs.writeFileSync(path.join(dir, 'site-address'), site);
    const r = sh(['deploy/apply-site.sh', path.join(dir, '.env'), path.join(dir, 'site-address')]);
    return { code: r.status, env: fs.readFileSync(path.join(dir, '.env'), 'utf8'), err: r.stderr };
  }
  it('has valid bash syntax', () => { expect(sh(['-n', 'deploy/apply-site.sh']).status).toBe(0); });
  it('only comments → nothing changes', () => {
    const r = run('# yalnız şərh\n');
    expect(r.code).toBe(1);
    expect(r.env).toContain('SITE_ADDRESS=1-2-3-4.sslip.io');
  });
  it('writes one or several domains, keeps the other variables, is idempotent', () => {
    const r = run('# şərh\nbayqush.example.com\n1-2-3-4.sslip.io\n');
    expect(r.code).toBe(0);
    expect(r.env).toContain('FOO=1');
    expect(r.env).toContain('BAR=2');
    expect(r.env).toContain('SITE_ADDRESS="bayqush.example.com, 1-2-3-4.sslip.io"');
    expect(r.env.match(/SITE_ADDRESS=/g)).toHaveLength(1);
    const again = run('bayqush.example.com, 1-2-3-4.sslip.io', r.env);
    expect(again.code).toBe(1);
  });
  it('rejects anything that is not a plain host name (no injection into .env or the Caddyfile)', () => {
    for (const bad of ['evil.com {\nrespond hi\n}', 'a b$(id).com', 'http://x.com', 'x.com/path', '-x.com']) {
      const r = run(bad);
      expect(r.code, bad).toBe(2);
      expect(r.env).not.toContain('evil');
    }
  });
});

describe('deploy scripts', () => {
  it.each(['deploy/bootstrap.sh', 'deploy/update.sh'])('%s has valid bash syntax', (f) => {
    expect(sh(['-n', f]).status).toBe(0);
  });
  it('bootstrap refuses an empty password before touching the system', () => {
    const r = sh(['deploy/bootstrap.sh'], { OWNER_PASSWORD: '', NONINTERACTIVE: '1' });
    expect(r.status).toBe(2);
    expect(r.stderr + r.stdout).toMatch(/parol/i);
  });
  it('bootstrap refuses a short password', () => {
    expect(sh(['deploy/bootstrap.sh'], { OWNER_PASSWORD: 'qisa', NONINTERACTIVE: '1' }).status).toBe(2);
  });
  it('caddy proxies to the app and docker compose wires both services', () => {
    expect(fs.readFileSync('Caddyfile', 'utf8')).toContain('reverse_proxy app:3000');
    const compose = fs.readFileSync('docker-compose.yml', 'utf8');
    expect(compose).toMatch(/caddy:/);
    expect(compose).toMatch(/\.\/data:\/data/);
    expect(compose).toMatch(/restart: unless-stopped/);
  });
  it('bootstrap accepts a ready-made password hash (for unattended installs) and validates its shape', () => {
    const good = 'scrypt:' + 'a'.repeat(32) + ':' + 'b'.repeat(128);
    expect(sh(['deploy/bootstrap.sh'], { OWNER_PASSWORD_HASH: good, NONINTERACTIVE: '1', DRY_RUN: '1' }).status).toBe(0);
    expect(sh(['deploy/bootstrap.sh'], { OWNER_PASSWORD_HASH: 'scrypt:zz:yy', NONINTERACTIVE: '1', DRY_RUN: '1' }).status).toBe(2);
  });
  it('the data directory is writable by the unprivileged container user', () => {
    expect(fs.readFileSync('deploy/bootstrap.sh', 'utf8')).toMatch(/chown 1000:1000 data/);
  });
  it('caddy only receives SITE_ADDRESS, not the app secrets', () => {
    const caddy = fs.readFileSync('docker-compose.yml', 'utf8').split('  caddy:')[1];
    expect(caddy).toMatch(/SITE_ADDRESS/);
    expect(caddy).not.toMatch(/env_file/);
  });
  it('docker compose config parses (when the plugin is available)', () => {
    const r = spawnSync('docker', ['compose', 'config', '-q'], { encoding: 'utf8', env: { ...process.env, SITE_ADDRESS: 'x.example', SESSION_SECRET: 'x', OWNER_PASSWORD_HASH: 'x' } });
    if (r.error || /unknown shorthand|is not a docker command|not found/.test(r.stderr)) return; // plugin yoxdur
    expect(r.status, r.stderr).toBe(0);
  });
});

describe('python password hasher', () => {
  it('produces a hash that the server accepts (same scrypt parameters and format)', async () => {
    const { verifyPassword } = await import('../src/auth.js');
    const r = spawnSync('python3', ['deploy/hash_password.py'], { input: 'sifre-ünvan-ə-123\n', encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    const hash = r.stdout.trim();
    expect(hash.startsWith('scrypt:')).toBe(true);
    expect(await verifyPassword('sifre-ünvan-ə-123', hash)).toBe(true);
    expect(await verifyPassword('basqa-parol-123', hash)).toBe(false);
  });
  it('rejects a short password', () => {
    expect(spawnSync('python3', ['deploy/hash_password.py'], { input: 'qisa\n', encoding: 'utf8' }).status).not.toBe(0);
  });
});
