# Beynim

Telefonda işləyən şəxsi dəstək tətbiqi: İş, Maliyyə, Şəxsi. Tək istifadəçi üçündür.
Dizayn və qərarlar: `../docs/superpowers/specs/2026-12-02-personal-agent-design.md`.

## Serverdə quraşdırma (bir dəfə)

DigitalOcean panelində serveri açın, **Console** düyməsinə basın və bu sətri yapışdırın:

```bash
curl -fsSL https://raw.githubusercontent.com/umud0s/azerbaycanlugeti-bot/ccr-218e9ea7-z5pmr1/personal-agent/deploy/bootstrap.sh | sudo bash
```

Skript parol soruşur (ən azı 10 simvol), Docker və Caddy quraşdırır və HTTPS ünvanı çap edir
(`207-154-228-166.sslip.io` kimi). 80 və 443 portlarını başqa xidmət tutursa, heç nəyə toxunmadan dayanır.

Telefonda: ünvanı Safari-də açın → Paylaş → **Ana ekrana əlavə et**.

## Yeniləmə

Avtomatikdir. Server hər 5 dəqiqədən bir branşı yoxlayır və dəyişiklik varsa yenidən qurur.
Quruluş uğursuz olarsa köhnə versiya işləməyə davam edir.

Əl ilə: `sudo bash /opt/personal-agent/personal-agent/deploy/update.sh`

## Verilənlər və ehtiyat nüsxə

- Baza: `/opt/personal-agent/personal-agent/data/app.sqlite`
- Hər gecə (Bakı vaxtı 03:00-dan sonra) `data/backups/backup-YYYY-MM-DD.sqlite`, 14 gün saxlanılır.
- Bərpa: tətbiqi dayandırın (`docker compose stop app`), nüsxəni `app.sqlite` adı ilə köçürün, işə salın.

## Parolu dəyişmək

```bash
cd /opt/personal-agent/personal-agent
rm .env && sudo bash deploy/bootstrap.sh
```

`.env` yenidən yaradılır, verilənlər toxunulmaz qalır. Bütün cihazlarda yenidən daxil olmaq lazım olacaq.

## Yerli işə salma və testlər

```bash
npm install
npm test                      # vahid testlər
npm run test:e2e              # brauzer testləri (playwright quraşdırılmalıdır)
echo 'uzun-parol-12345' | node --import tsx scripts/hash-password.ts   # OWNER_PASSWORD_HASH üçün
cp .env.example .env          # doldurun
npm run build:web && npm start
```

## Mobil tətbiq və hesablar (`.env`)

| Dəyişən | Mənası |
| --- | --- |
| `REGISTRATION` | `closed` yazılsa, yeni qeydiyyat (e-poçt və Google) bağlanır. Boşdursa açıqdır. |
| `MAX_ACCOUNTS` | Ümumi hesab limiti (standart 500). |
| `GOOGLE_CLIENT_IDS` | Google OAuth müştəri ID-ləri, vergüllə ayrılmış. Gizli deyil, amma boşdursa «Google ilə giriş» bağlıdır. Android və web ID-lərini birlikdə yazın. |

Mobil API: `POST /api/mobile/{login,register,google,refresh,logout}`. Access token 15 dəqiqə, yenilənmə (refresh) tokeni 90 gün yaşayır və hər istifadədə dəyişir. Köhnə token təkrar işlədilərsə, cihaz tamamilə ləğv olunur. Cihazlar: `GET /api/account/devices`, `DELETE /api/account/devices/:id`.
