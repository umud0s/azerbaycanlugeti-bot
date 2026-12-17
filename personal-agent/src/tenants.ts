import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Config } from './config.js';
import { openDb, migrate, type Db } from './db/index.js';
import { hashPassword, verifyPassword } from './auth.js';
import { makePushSender, type PushSender } from './push/index.js';
import { Accounts } from './accounts.js';

export type User = { id: string; name: string; owner: boolean; email?: string; registered?: boolean };
type Stored = { id: string; name: string; hash: string };
type Store = { id: string; db: Db };

export const MAX_USERS = 10;
export const OWNER_ID = 'owner';
/** Naməlum e-poçtla giriş cəhdində də eyni işi görmək üçün (cavab vaxtı e-poçtun olub-olmadığını açmasın). */
const DUMMY_HASH = `scrypt:${'00'.repeat(16)}:${'00'.repeat(64)}`;

/**
 * Hər istifadəçinin öz bazası var: məlumatlar bir-birinə qarışmır.
 * Əsas hesab (owner) köhnə baza və `.env`-dəki parolla qalır; qalanlar `users.json` + `users/<id>.sqlite`.
 */
export class Tenants {
  private als = new AsyncLocalStorage<Store>();
  private dbs = new Map<string, Db>();
  private pushers = new Map<string, PushSender>();
  /** Qeydiyyatdan keçən hesablar (yalnız çox istifadəçili rejimdə). */
  readonly accounts: Accounts | null;
  private listeners: { open: ((u: User, db: Db) => void)[]; close: ((id: string) => void)[] } = { open: [], close: [] };
  /** Cari sorğunun bazası kimi davranan obyekt: bütün route-lar bunu `db` kimi görür. */
  readonly db: Db;
  /** Cari istifadəçinin push göndərəni. */
  readonly push: PushSender;

  private constructor(private config: Config, ownerDb: Db, private usersFile: string | null, private dir: string | null) {
    this.dbs.set(OWNER_ID, ownerDb);
    this.accounts = dir ? new Accounts(path.join(dir, 'accounts.sqlite')) : null;
    const cur = () => {
      const s = this.als.getStore();
      if (!s) throw new Error('Sorğu istifadəçi konteksti xaricindədir');
      return s;
    };
    this.db = new Proxy({} as Db, {
      get: (_t, prop) => { const d = cur().db as unknown as Record<string | symbol, unknown>; const v = d[prop]; return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(d) : v; },
    });
    this.push = {
      get publicKey() { return ''; },
      send: (sub, payload) => this.senderFor(cur().id).send(sub, payload),
    } as PushSender;
    Object.defineProperty(this.push, 'publicKey', { get: () => this.senderFor(cur().id).publicKey });
  }

  /** Bir bazalı rejim (testlər): yalnız əsas hesab. */
  static single(config: Config, db: Db): Tenants { return new Tenants(config, db, null, null); }
  static open(config: Config, ownerDb: Db): Tenants {
    const dir = path.dirname(path.resolve(config.dbPath));
    return new Tenants(config, ownerDb, path.join(dir, 'users.json'), path.join(dir, 'users'));
  }

  private read(): Stored[] {
    if (!this.usersFile || !fs.existsSync(this.usersFile)) return [];
    try { return JSON.parse(fs.readFileSync(this.usersFile, 'utf8')) as Stored[]; } catch { return []; }
  }
  private write(list: Stored[]): void {
    if (!this.usersFile) throw new Error('Çox istifadəçili rejim bağlıdır');
    fs.mkdirSync(path.dirname(this.usersFile), { recursive: true });
    const tmp = `${this.usersFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(list, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.usersFile);
  }

  /** Əsas hesab və owner-in əlavə etdiyi köhnə tip hesablar (parolla girən). */
  legacy(): User[] {
    return [{ id: OWNER_ID, name: 'Əsas hesab', owner: true }, ...this.read().map((u) => ({ id: u.id, name: u.name, owner: false }))];
  }
  list(): User[] {
    const reg = (this.accounts?.all() ?? []).map((a) => ({ id: a.id, name: a.name, owner: false, email: a.email, registered: true }));
    return [...this.legacy(), ...reg];
  }
  has(id: string): boolean {
    if (id === OWNER_ID) return true;
    if (this.accounts?.byId(id)) return true;
    return this.read().some((u) => u.id === id);
  }
  get(id: string): User | undefined {
    const a = this.accounts?.byId(id);
    if (a) return { id: a.id, name: a.name, owner: false, email: a.email, registered: true };
    return this.legacy().find((u) => u.id === id);
  }
  /** Sessiya nömrəsi: parol dəyişəndə və ya «hər yerdən çıx» deyəndə artır, köhnə cookie-lər etibarsız olur. 0 = köhnə tip hesab. */
  sessionVersion(id: string): number { return this.accounts?.byId(id)?.sv ?? 0; }

  /** Hər kəsin parolu fərqlidir: parola görə kimin girdiyi tapılır. */
  async findByPassword(pw: string): Promise<User | null> {
    if (await verifyPassword(pw, this.config.ownerPasswordHash)) return this.get(OWNER_ID)!;
    for (const u of this.read()) if (await verifyPassword(pw, u.hash)) return { id: u.id, name: u.name, owner: false };
    return null;
  }

  /** E-poçtla girən hesab. Tapılmasa da vaxt eyni qalsın deyə boş heşlə müqayisə edilir. */
  async findByEmail(email: string, pw: string): Promise<User | null> {
    const a = this.accounts?.byEmail(email.trim());
    const ok = await verifyPassword(pw, a?.hash ?? DUMMY_HASH);
    return a && ok ? this.get(a.id)! : null;
  }
  /** Google ilə təsdiqlənmiş e-poçt: hesab varsa ona girir, yoxdursa parolsuz hesab açır. */
  async signInWithGoogle(email: string, name: string, canCreate: () => boolean): Promise<User | null> {
    if (!this.accounts) return null;
    const existing = this.accounts.byEmail(email);
    if (existing) return this.get(existing.id)!;
    if (!canCreate()) return null;
    const a = this.accounts.create(email, name.trim() || email.split('@')[0], '');
    const user: User = { id: a.id, name: a.name, owner: false, email: a.email, registered: true };
    const db = this.dbOf(a.id);
    for (const l of this.listeners.open) l(user, db);
    return user;
  }
  /** Seçilmiş hesabın parolunu yoxlayır (hesabı silmək, parolu dəyişmək üçün). */
  async checkPassword(id: string, pw: string): Promise<boolean> {
    if (id === OWNER_ID) return verifyPassword(pw, this.config.ownerPasswordHash);
    const a = this.accounts?.byId(id);
    if (a) return verifyPassword(pw, a.hash);
    const u = this.read().find((x) => x.id === id);
    return !!u && verifyPassword(pw, u.hash);
  }
  async register(email: string, name: string, password: string): Promise<User> {
    if (!this.accounts) throw new Error('CLOSED');
    if (this.accounts.byEmail(email)) throw new Error('EMAIL_TAKEN');
    const a = this.accounts.create(email, name.trim(), await hashPassword(password));
    const user: User = { id: a.id, name: a.name, owner: false, email: a.email, registered: true };
    const db = this.dbOf(a.id);
    for (const l of this.listeners.open) l(user, db);
    return user;
  }

  dbOf(id: string): Db {
    let d = this.dbs.get(id);
    if (!d) {
      if (!this.dir) throw new Error('Naməlum istifadəçi');
      d = openDb(path.join(this.dir, `${id}.sqlite`));
      migrate(d);
      this.dbs.set(id, d);
    }
    return d;
  }
  senderFor(id: string): PushSender {
    let p = this.pushers.get(id);
    if (!p) { p = makePushSender(this.dbOf(id)); this.pushers.set(id, p); }
    return p;
  }
  /** Bu istifadəçinin bazası ilə çağırır (giriş kimi hələ sessiyası olmayan yerlər üçün). */
  run<T>(id: string, fn: () => T): T { return this.als.run({ id, db: this.dbOf(id) }, fn); }
  enter(id: string, done: () => void): void { this.als.run({ id, db: this.dbOf(id) }, done); }

  onOpen(fn: (u: User, db: Db) => void): void { this.listeners.open.push(fn); }
  onClose(fn: (id: string) => void): void { this.listeners.close.push(fn); }
  /** Başlanğıcda bütün bazaları açıb dinləyicilərə (xatırlatma, ehtiyat nüsxə) verir. */
  openAll(): void { for (const u of this.list()) for (const l of this.listeners.open) l(u, this.dbOf(u.id)); }

  async add(name: string, password: string): Promise<User> {
    const list = this.read();
    if (list.length + 1 >= MAX_USERS) throw new Error('LIMIT');
    if (await this.findByPassword(password)) throw new Error('PASSWORD_TAKEN');
    const id = `u${crypto.randomBytes(4).toString('hex')}`;
    list.push({ id, name: name.trim(), hash: await hashPassword(password) });
    this.write(list);
    const user: User = { id, name: name.trim(), owner: false };
    const db = this.dbOf(id);
    for (const l of this.listeners.open) l(user, db);
    return user;
  }
  async setPassword(id: string, password: string): Promise<void> {
    if (this.accounts?.byId(id)) { this.accounts.setHash(id, await hashPassword(password)); return; }
    const list = this.read();
    const u = list.find((x) => x.id === id);
    if (!u) throw new Error('NOT_FOUND');
    const other = await this.findByPassword(password);
    if (other && other.id !== id) throw new Error('PASSWORD_TAKEN');
    u.hash = await hashPassword(password);
    this.write(list);
  }
  remove(id: string): boolean {
    const list = this.read();
    const reg = !!this.accounts?.byId(id);
    if (!reg && !list.some((u) => u.id === id)) return false;
    for (const l of this.listeners.close) l(id);
    if (reg) this.accounts!.remove(id); else this.write(list.filter((u) => u.id !== id));
    this.dbs.get(id)?.close();
    this.dbs.delete(id); this.pushers.delete(id);
    if (this.dir) for (const ext of ['', '-wal', '-shm']) fs.rmSync(path.join(this.dir, `${id}.sqlite${ext}`), { force: true });
    return true;
  }
}
