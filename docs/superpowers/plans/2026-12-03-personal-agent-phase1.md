# Şəxsi Agent, Mərhələ 1 (Əsas) İcra Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prototipdəki bütün ekranları real əməliyyatlarla işləyən, sahibin DigitalOcean serverində HTTPS arxasında qurulan şəxsi tətbiqə çevirmək (agent və Telegram sonrakı mərhələlərdədir).

**Architecture:** Tək Node.js prosesi: Fastify HTTP API + SQLite (better-sqlite3) + eyni prosesdən təqdim olunan statik veb tətbiq (PWA). Pul məntiqi API-dən ayrı, təmiz funksiyalar modulunda (`money/`) yazılır və ayrıca test olunur. Caddy HTTPS-i təmin edir. Hamısı Docker Compose ilə, bir əmrlə qurulur və yenilənir.

**Tech Stack:** Node 22, TypeScript, Fastify 5, better-sqlite3, zod, vitest, Playwright (yalnız E2E), Docker Compose, Caddy 2. Frontend: əlavə çərçivəsiz, TypeScript modulları (prototipin strukturu).

**Spec:** `docs/superpowers/specs/2026-12-02-personal-agent-design.md` (prototip: https://claude.ai/artifact/FJua3F4Ctfsy4XFbKFbqbi)

## Global Constraints

- Hər şey `personal-agent/` qovluğunda. Repo kökündəki lüğət botuna toxunulmur.
- Pul **tam ədəd qəpiklə** saxlanılır (`amount_q: INTEGER`), 1 ₼ = 100 qəpik. Float yoxdur. Əsas valyuta `AZN`.
- Vaxt zonası `Asia/Baku` (UTC+4). Gün sərhədləri Bakı vaxtı ilə hesablanır, bazada UTC ISO yazılır.
- Interfeys dili Azərbaycan dili. Pul formatı `1 920 ₼` (nazik boşluq), tarix `2 dekabr`.
- Rənglər: fil dişi `#fbf8ec`, tünd zümrüd `#0a3f30`, boz-yaşıl `#58766a`, xətt `#ddd8c2`, yumşaq `#efebd9`, mavi `#2438ff`, xəbərdarlıq `#b3261e`. Tünd rejim yoxdur.
- Şrift: League Spartan 500–800. Şrift pilləsi: 56 / 32 / 24 / 19 / 16 / 13 px (giriş kartı → bölmə başlığı → alt kart başlığı → siyahı başlığı → mətn → meta).
- Giriş ekranında yalnız 3 ana kart. Alt kartlar 2 sütun, tək qalan sonuncu kart tam eninə.
- Tək istifadəçi. Hər API marşrutu (giriş və sağlamlıq yoxlaması istisna) autentifikasiya tələb edir.
- Kart məlumatı heç bir yerdə saxlanılmır.
- Sirlər yalnız `.env`-də, repoya düşmür (`.gitignore`).
- UI ilə eyni sahələr: prototipdəki alt bölmə adları, sahələr və süzgəclər dəyişmir.

## Review Focus

1. **Köçürmə gəlir/xərc sayılmır:** hesablar arası köçürmə aylıq gəlir və xərc hesabatında görünməməlidir, yalnız hesab qalıqlarını dəyişir.
2. **Hesab silinəndə:** əməliyyatı olan hesab silinmir (açıq xəta), boş hesab silinir.
3. **Ayın 31-i:** daimi ödəniş «hər ayın 31-i» fevralda 28/29-da, 30 günlü aylarda 30-da yaranır, ay atlanmır.
4. **Bakı gün sərhədi:** 23:30 UTC-də yazılan əməliyyat Bakı vaxtı ilə ertəsi günə düşür, «bu gün» və aylıq cəm buna uyğun hesablanır.
5. **Yanlış məbləğ:** sıfır, mənfi, `NaN`, 2 onluq işarədən çox, `10^12`-dən böyük məbləğ rədd edilir. Süzgəc və axtarışda `İ`/`ı` fərqləri düzgün (Azərbaycan lokalı ilə) işləyir.

---

### Task 1: İskele, konfiqurasiya və sağlamlıq marşrutu

**Files:**
- Create: `personal-agent/package.json`, `personal-agent/tsconfig.json`, `personal-agent/vitest.config.ts`, `personal-agent/.gitignore`, `personal-agent/.env.example`
- Create: `personal-agent/src/config.ts`, `personal-agent/src/app.ts`, `personal-agent/src/server.ts`
- Test: `personal-agent/test/health.test.ts`

**Interfaces:**
- Produces: `loadConfig(env: NodeJS.ProcessEnv): Config` where `Config = { port: number; dbPath: string; sessionSecret: string; ownerPasswordHash: string; tz: 'Asia/Baku'; publicDir: string }`. Çatışmayan `SESSION_SECRET` və ya `OWNER_PASSWORD_HASH` üçün xəta atır.
- Produces: `buildApp(deps: { config: Config; db: Db }): FastifyInstance`.

- [ ] **Step 1: Test yaz:** `health.test.ts` içində `GET /api/health` → `200` və `{ ok: true }`. `loadConfig({})` xəta atır, mesajda `SESSION_SECRET` var.
- [ ] **Step 2: Testi işlət, uğursuz olduğunu gör:** `cd personal-agent && npx vitest run test/health.test.ts` → FAIL (modul yoxdur).
- [ ] **Step 3: `loadConfig` və `buildApp` yaz.** `buildApp` yalnız `/api/health`-i qeydiyyata alır, statik fayllar `publicDir`-dən `@fastify/static` ilə verilir.
- [ ] **Step 4: Testi işlət, keçdiyini gör.**
- [ ] **Step 5: Commit:** `feat: server skeleton and health route`.

### Task 2: Baza qatı və miqrasiyalar

**Files:**
- Create: `personal-agent/src/db/index.ts`, `personal-agent/src/db/migrations/001_init.sql`
- Test: `personal-agent/test/db.test.ts`

**Interfaces:**
- Produces: `openDb(path: string): Db` (`Db` = `better-sqlite3` `Database`, `PRAGMA foreign_keys=ON`, `journal_mode=WAL`), `migrate(db: Db): void` (nömrəli `.sql` fayllarını sıra ilə, `schema_version` cədvəli ilə).
- Cədvəllər (hamısında `id INTEGER PK`, `created_at`, `updated_at` UTC ISO): `tasks(title, due_at, assignee, form, status, remind_before_min)`, `meetings(topic, at, with_whom, place, status, result)`, `projects(name, kind, status, progress, due_date, budget_q)`, `accounts(name, kind, opening_balance_q)`, `categories(name, kind)`, `transactions(account_id, kind CHECK in ('income','expense','transfer_out','transfer_in'), amount_q, category_id, note, at, transfer_group_id, recurring_id, status CHECK in ('done','expected'))`, `debts(person, direction CHECK in ('i_owe','owed_to_me'), principal_q, due_date, plan_note)`, `debt_payments(debt_id, amount_q, at, account_id)`, `bills(service, amount_q, due_date, status CHECK in ('waiting','paid','late'), meter_reading, paid_tx_id)`, `recurring(name, amount_q, day_of_month, account_id, category_id, ends_on, last_generated_month)`, `budgets(category_id, month, limit_q)`, `savings_goals(name, target_q, saved_q, due_date, monthly_q)`, `health_entries(title, kind, at, status, remind_before_min)`, `movies(title, genre, year, runtime_min, where_to_watch, with_whom, status, rating)`, `home_ideas(title, room, est_price_q, priority, status)`, `trips(place, dates_text, budget_q, status, progress)`, `settings(key PK, value)`.

- [ ] **Step 1: Test yaz:** `migrate` iki dəfə çağırılanda səhv vermir və `schema_version` 1-dir; `transactions.kind`-a `'bad'` yazmaq `CHECK` səhvi verir; mövcud olmayan `account_id` yazmaq `FOREIGN KEY` səhvi verir.
- [ ] **Step 2: Testi işlət, uğursuz olduğunu gör.**
- [ ] **Step 3: Sxemi və `openDb`/`migrate` yaz.** Yaddaşda baza (`:memory:`) testlər üçün işləməlidir.
- [ ] **Step 4: Testi işlət, keçdiyini gör.**
- [ ] **Step 5: Commit:** `feat: sqlite schema and migrations`.

### Task 3: Giriş (parol, sessiya, cəhd limiti)

**Files:**
- Create: `personal-agent/src/auth.ts`, `personal-agent/scripts/hash-password.ts`
- Modify: `personal-agent/src/app.ts` (auth qeydiyyatı, `/api/*` qoruması)
- Test: `personal-agent/test/auth.test.ts`

**Interfaces:**
- Consumes: `Config.ownerPasswordHash`, `Config.sessionSecret`.
- Produces: `hashPassword(plain: string): Promise<string>` (scrypt, format `scrypt$salt$hash`), `verifyPassword(plain: string, stored: string): Promise<boolean>`. Marşrutlar: `POST /api/login {password}` → `204` + `HttpOnly; Secure; SameSite=Strict` kuki (365 gün), `POST /api/logout`, `GET /api/me` → `{ ok: true }`. Giriş və sağlamlıq xaricində hər `/api/*` autentifikasiyasız `401` qaytarır.

- [ ] **Step 1: Test yaz:** yanlış parol `401`; doğru parol `204` və kuki; kuki ilə `GET /api/me` `200`, kukisiz `401`; `5` yanlış cəhddən sonra altıncı cəhd (doğru parolla belə) 15 dəqiqə `429`; dəyişdirilmiş kuki `401`.
- [ ] **Step 2: Testi işlət, uğursuz olduğunu gör.**
- [ ] **Step 3: Yaz.** Cəhd sayğacı yaddaşda, IP üzrə. Sessiya kukisi HMAC ilə imzalanmış `exp` daşıyır. `hash-password.ts` parolu stdin-dən oxuyub `.env`-ə qoyulacaq heşi çap edir.
- [ ] **Step 4: Testi işlət, keçdiyini gör.**
- [ ] **Step 5: Commit:** `feat: single-owner login`.

### Task 4: Pul modulu (təmiz funksiyalar)

**Files:**
- Create: `personal-agent/src/money/amount.ts`, `personal-agent/src/money/balances.ts`, `personal-agent/src/money/recurring.ts`, `personal-agent/src/money/budget.ts`, `personal-agent/src/money/reports.ts`, `personal-agent/src/money/dates.ts`
- Test: `personal-agent/test/money/*.test.ts` (hər fayl üçün bir test faylı)

**Interfaces:**
- `parseAmount(input: string | number): number` qəpik qaytarır; `0`, mənfi, `NaN`, 2-dən çox onluq, `> 10^12` qəpik → `RangeError`. `parseAmount('12,50') === 1250`, `parseAmount('1 920') === 192000`.
- `formatAmount(q: number): string` → `'1 920 ₼'`, `'12,50 ₼'`.
- `bakuDay(utcIso: string): string` → `'YYYY-MM-DD'` Bakı vaxtı ilə. `bakuMonth(utcIso: string): string` → `'YYYY-MM'`.
- `accountBalance(opening_q: number, txs: Tx[]): number` yalnız `status==='done'` əməliyyatları sayır (`income`/`transfer_in` +, `expense`/`transfer_out` −).
- `monthSummary(txs: Tx[], month: string): { income_q: number; expense_q: number; net_q: number; savingsRate: number | null }` köçürmələri **sayımır**; `income_q === 0` olduqda `savingsRate` `null`.
- `dueDayFor(month: string, dayOfMonth: number): string` ayın son gününə qısaldır (`'2027-02', 31` → `'2027-02-28'`).
- `materializeRecurring(rec: Recurring, month: string, existing: Tx[]): NewTx | null` eyni `recurring_id` ilə həmin ayda artıq varsa `null`; `ends_on` keçibsə `null`; gələcək tarixlidirsə `status: 'expected'`.
- `budgetStatus(limit_q: number, spent_q: number): { pct: number; over: boolean }` (`pct` 100-də kəsilir, `over` `spent_q > limit_q`).
- `forecast30(today: string, balance_q: number, upcoming: { due: string; amount_q: number; sign: 1 | -1 }[]): number` `today`-dən 30 gün daxilindəkiləri toplayır.

- [ ] **Step 1: Testləri yaz** hər funksiya üçün, Review Focus 1, 3, 4, 5-i dəqiq qiymətlərlə: `monthSummary` köçürmələrlə ədədləri dəyişmir; `dueDayFor('2027-02', 31)`; `bakuDay('2026-12-02T20:30:00Z') === '2026-12-03'`; `parseAmount('abc')`, `'-5'`, `'1.234'` atır.
- [ ] **Step 2: Testləri işlət, uğursuz olduğunu gör:** `npx vitest run test/money`.
- [ ] **Step 3: Funksiyaları yaz.** Bakı gün hesabı `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baku' })` ilə.
- [ ] **Step 4: Testləri işlət, keçdiyini gör.**
- [ ] **Step 5: Commit:** `feat: money module`.

### Task 5: İş və Şəxsi modulları üçün CRUD API

**Files:**
- Create: `personal-agent/src/routes/crud.ts`, `personal-agent/src/routes/resources.ts`
- Modify: `personal-agent/src/app.ts`
- Test: `personal-agent/test/crud.test.ts`

**Interfaces:**
- Consumes: `Db`, auth qoruması.
- Produces: `registerCrud(app: FastifyInstance, db: Db, spec: ResourceSpec): void`, `ResourceSpec = { path: string; table: string; schema: ZodObject; searchFields: string[]; orderBy: string }`. Hər resurs üçün `GET /api/<path>?q=&status=`, `POST`, `PATCH /:id`, `DELETE /:id`. Resurslar: `tasks`, `meetings`, `projects`, `health`, `movies`, `home-ideas`, `trips`.
- `?q=` axtarışı `toLocaleLowerCase('az')` ilə işləyir (`İş` ↔ `iş`, `I` ↔ `ı`).

- [ ] **Step 1: Test yaz:** `POST /api/tasks` → `201` və qaytarılan `id`; `GET /api/tasks?status=late` yalnız həmin statuslu; `PATCH` statusu dəyişir; `DELETE` → `204`, sonra `GET` yoxdur; boş `title` `400`; `?q=İŞ` başlığı `iş...` olanı tapır.
- [ ] **Step 2: Testi işlət, uğursuz olduğunu gör.**
- [ ] **Step 3: Yaz.** Ümumi `registerCrud`, resurs sxemləri `resources.ts`-də. Pul sahələri girişdə `parseAmount` ilə qəpiyə çevrilir.
- [ ] **Step 4: Testi işlət, keçdiyini gör.**
- [ ] **Step 5: Commit:** `feat: crud api for work and personal modules`.

### Task 6: Maliyyə API

**Files:**
- Create: `personal-agent/src/routes/finance.ts`
- Modify: `personal-agent/src/app.ts`
- Test: `personal-agent/test/finance.test.ts`

**Interfaces:**
- Consumes: Task 4 funksiyaları, `registerCrud`.
- Produces: `GET /api/accounts` (hər hesabda hesablanmış `balance_q`), `POST/PATCH/DELETE /api/accounts` (əməliyyatı olan hesab `409 {error:'ACCOUNT_HAS_TRANSACTIONS'}`); `GET/POST/PATCH/DELETE /api/transactions?month=&category=&account=`; `POST /api/transfers {from, to, amount, at}` iki `transfer_out`/`transfer_in` sətrini eyni `transfer_group_id` ilə **tək transaksiyada** yaradır; `GET /api/debts` (qalıq = `principal_q` − ödənişlər), `POST /api/debts/:id/payments` (borc ödənişi həm borcu azaldır, həm hesabdan xərc yazır); `GET/POST/PATCH /api/bills`, `POST /api/bills/:id/pay` (hesabdan xərc yazır, `status='paid'`); `GET/POST/PATCH/DELETE /api/recurring`, `POST /api/recurring/run?month=` (Task 4-ün `materializeRecurring`); `GET/PUT /api/budgets?month=`; `GET/POST/PATCH/DELETE /api/savings-goals`; `GET /api/reports/summary?period=week|month|year&date=` (`monthSummary`, kateqoriya bölgüsü, `forecast30`).

- [ ] **Step 1: Testləri yaz:** hesab `opening 1000 ₼`, gəlir `+200`, xərc `-50`, köçürmə `100`-ün çıxışı → qalıqlar `1050` və `+100`; köçürmə `summary`-də gəlir/xərc dəyişmir; transaksiya ortasında xəta olsa heç bir sətir qalmır (səhv hədəf hesab); əməliyyatı olan hesab silinmir, boş silinir; borc ödənişi sonrası qalıq azalır; `bills/:id/pay` iki dəfə çağırılanda ikinci dəfə `409`; `recurring/run` iki dəfə işlədilsə eyni ayda tək sətir; büdcə `over` `true`.
- [ ] **Step 2: Testləri işlət, uğursuz olduğunu gör.**
- [ ] **Step 3: Yaz.** Hər çoxsətirli yazı `db.transaction(...)` içində.
- [ ] **Step 4: Testləri işlət, keçdiyini gör.**
- [ ] **Step 5: Commit:** `feat: finance api`.

### Task 7: Veb tətbiq qabığı (prototipin portu)

**Files:**
- Create: `personal-agent/public/index.html`, `personal-agent/public/app.css`, `personal-agent/public/js/router.ts`, `personal-agent/public/js/api.ts`, `personal-agent/public/js/ui.ts`, `personal-agent/public/js/screens/home.ts`, `personal-agent/public/js/screens/section.ts`, `personal-agent/public/js/screens/login.ts`, `personal-agent/public/manifest.webmanifest`, `personal-agent/public/icons/` (192, 512 PNG)
- Modify: `personal-agent/package.json` (frontend build skripti, `esbuild`)
- Test: `personal-agent/test/e2e/shell.spec.ts` (Playwright, 390×844)

**Interfaces:**
- Consumes: `/api/login`, `/api/me`.
- Produces: `api<T>(method: 'GET'|'POST'|'PATCH'|'DELETE', path: string, body?: unknown): Promise<T>` (`401` olanda giriş ekranına yönləndirir); `navigate(hash: string): void`; hash marşrutları prototiplə eyni (`#is`, `#maliyye`, `#sexsi`, `#tapshiriqlar` və s.); `fmtMoney(q: number): string`.
- Prototipin CSS tokenləri və şrift pilləsi `app.css`-ə olduğu kimi köçürülür (`:root` tokenləri Global Constraints-dəki rənglərlə). «Agent» düyməsi bu mərhələdə gizlidir (`hidden`).

- [ ] **Step 1: E2E test yaz:** login səhifəsi görünür; doğru parolla giriş ekranında yalnız 3 ana kart (`İş`, `Maliyyə`, `Şəxsi`); `#maliyye` 9 alt kart 2 sütunda; başlıqlarda `ə`, `ı`, `İ` düzgün şriftlə (`document.fonts.check('700 20px "League Spartan"')`); 390 px enində üfüqi sürüşmə yoxdur.
- [ ] **Step 2: Testi işlət, uğursuz olduğunu gör:** `npx playwright test test/e2e/shell.spec.ts`.
- [ ] **Step 3: Prototipi (`scratchpad/sexsi-agent.html` mənbəyi) modullara böl və portla.** Məlumat uydurma massivlərdən deyil, API-dən gəlir. Boş vəziyyət: «Burada hələ heç nə yoxdur. İlk qeydi əlavə et.».
- [ ] **Step 4: Testi işlət, keçdiyini gör.**
- [ ] **Step 5: Commit:** `feat: web app shell and navigation`.

### Task 8: İş və Şəxsi ekranları (real əməliyyatlar)

**Files:**
- Create: `personal-agent/public/js/screens/leaf.ts`, `personal-agent/public/js/screens/leaf-specs.ts`, `personal-agent/public/js/sheet.ts`
- Test: `personal-agent/test/e2e/work-personal.spec.ts`

**Interfaces:**
- Consumes: Task 5 API, `api()`, `navigate()`.
- Produces: `LeafSpec = { id: string; parent: string; title: string; endpoint: string; tiles: (items) => Tile[]; chips: Chip[]; fields: Field[]; row: (item) => RowView }`. 7 alt bölmənin (Tapşırıqlar, Görüşlər, Layihələr, Sağlamlıq, Filmlər, Ev, Səyahət) spesifikasiyası prototipdəki sahə və süzgəclərlə eynidir. Tək `openSheet(spec, item?)` həm əlavə, həm düzəliş forması açır, siyahı sətrinə toxunanda düzəliş açılır, silmək üçün sətrdə ayrıca təsdiq addımı var.

- [ ] **Step 1: E2E test yaz:** «Yeni tapşırıq» doldurulur, saxlanılır, siyahıda görünür, səhifə yenilənəndən sonra da qalır; süzgəc «Gecikən» yalnız gecikəni göstərir; sətrə toxunub statusu «Bitib» etmək xülasə lövhəsini yeniləyir; silmək ikinci toxunuşla təsdiqlənir.
- [ ] **Step 2: Testi işlət, uğursuz olduğunu gör.**
- [ ] **Step 3: Yaz.** Xülasə lövhələri (`Açıq`, `Bu gün`, `Gecikən`) bakı gününə görə hesablanır (`bakuDay`).
- [ ] **Step 4: Testi işlət, keçdiyini gör.**
- [ ] **Step 5: Commit:** `feat: work and personal screens`.

### Task 9: Maliyyə ekranları (real əməliyyatlar)

**Files:**
- Create: `personal-agent/public/js/screens/finance-specs.ts`, `personal-agent/public/js/screens/transfer.ts`
- Modify: `personal-agent/public/js/screens/leaf.ts`
- Test: `personal-agent/test/e2e/finance.spec.ts`

**Interfaces:**
- Consumes: Task 6 API, `LeafSpec`/`openSheet` (Task 8), `fmtMoney`.
- Produces: 9 alt bölmənin (Hesablar, Gəlirlər, Xərclər, Borclar, Kommunal, Daimi, Büdcə, Yığım, Hesabatlar) spesifikasiyaları. «Hesablar»da ayrıca «Köçürmə» düyməsi. «Kommunal»da «Ödə» düyməsi. «Borclar»da «Ödəniş yaz». «Büdcə» və «Yığım» sətirlərində irəliləyiş çubuğu, limit aşanda qırmızı.

- [ ] **Step 1: E2E test yaz:** hesab yarat (`1000 ₼`), xərc `50 ₼` yaz → qalıq `950 ₼`; köçürmə iki hesab qalığını dəyişir, Hesabatlar-da gəlir/xərc dəyişmir; kommunal «Ödə» statusu `Ödənilib` edir və Xərclərdə sətir yaranır; büdcə limiti aşılanda sətir qırmızı olur; `0` və `-5` məbləğ formada xəta göstərir, saxlamır.
- [ ] **Step 2: Testi işlət, uğursuz olduğunu gör.**
- [ ] **Step 3: Yaz.**
- [ ] **Step 4: Testi işlət, keçdiyini gör.**
- [ ] **Step 5: Commit:** `feat: finance screens`.

### Task 10: Ehtiyat nüsxə

**Files:**
- Create: `personal-agent/src/backup.ts`
- Modify: `personal-agent/src/server.ts` (gündəlik 03:00 Bakı vaxtı planlayıcı)
- Test: `personal-agent/test/backup.test.ts`

**Interfaces:**
- Produces: `runBackup(db: Db, dir: string, now: Date, keepDays = 14): string` (`better-sqlite3`-ün `db.backup()` ilə `backup-YYYY-MM-DD.sqlite` yazır, `keepDays`-dən köhnələri silir, fayl yolunu qaytarır).

- [ ] **Step 1: Test yaz:** nüsxə açılır və eyni cədvəl sətirlərini saxlayır; 15 günlük fayllar silinir, 13 günlük qalır.
- [ ] **Step 2: Testi işlət, uğursuz olduğunu gör.**
- [ ] **Step 3: Yaz.**
- [ ] **Step 4: Testi işlət, keçdiyini gör.**
- [ ] **Step 5: Commit:** `feat: nightly sqlite backup`.

### Task 11: Quraşdırma və avto-yenilənmə

**Files:**
- Create: `personal-agent/Dockerfile`, `personal-agent/docker-compose.yml`, `personal-agent/Caddyfile`, `personal-agent/deploy/bootstrap.sh`, `personal-agent/deploy/update.sh`, `personal-agent/deploy/cloud-init.yaml`, `personal-agent/README.md`
- Test: `personal-agent/test/deploy.test.sh` (yerli `docker compose config` və `shellcheck`)

**Interfaces:**
- Produces: `bootstrap.sh <domain|IP> <owner-password>`: Docker qurur, kodu repodan çəkir, `.env` yaradır (`SESSION_SECRET` təsadüfi, `OWNER_PASSWORD_HASH` `hash-password` ilə), `docker compose up -d`, systemd timer qurur. `update.sh`: `git pull`, yalnız dəyişiklik varsa `docker compose up -d --build`, uğursuzluqda əvvəlki imici saxlayır. Domen verilməyibsə `<ip-tire>.sslip.io` ünvanı ilə HTTPS. Mövcud serverdə başqa xidmətin (məsələn `TelegroBot`) portları və fayllarına toxunmur, yalnız 80/443 üstündə Caddy qurur və bunlar artıq istifadədədirsə dayanıb səbəbi yazır.

- [ ] **Step 1: Test yaz:** `docker compose config` səhvsizdir, `shellcheck deploy/*.sh` təmizdir, `bootstrap.sh` boş `OWNER_PASSWORD` ilə çağırılanda sıfırdan fərqli kodla çıxır.
- [ ] **Step 2: Testi işlət, uğursuz olduğunu gör.**
- [ ] **Step 3: Yaz.** README-də bir səhifəlik: quraşdırma, yeniləmə, geri alma, ehtiyat nüsxəni yükləmə.
- [ ] **Step 4: Testi işlət, keçdiyini gör.**
- [ ] **Step 5: Commit:** `feat: docker, caddy and bootstrap`.

### Task 12: Son yoxlama

**Files:**
- Test: `personal-agent/test/e2e/full.spec.ts`

- [ ] **Step 1: Tam E2E yaz:** təzə bazadan giriş, hər üç ana bölmədə bir qeyd, hesab və xərc, köçürmə, səhifə yenilənməsi, çıxış. Hamısı 390×844-də və konsolda xəta olmadan.
- [ ] **Step 2: Bütün testləri işlət:** `npx vitest run && npx playwright test`. Gözlənilən: hamısı keçir.
- [ ] **Step 3: Docker imicini yerli qur və `curl -s localhost/api/health` yoxla.** Gözlənilən: `{"ok":true}`.
- [ ] **Step 4: Commit:** `test: full end-to-end pass`.
