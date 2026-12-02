# Şəxsi Agent: dizayn sənədi

Tarix: 2 dekabr 2026. Status: təsdiq gözləyir.
Qeyd: bu layihə bu repodakı lüğət botundan ayrıdır və `personal-agent/` qovluğunda qurulacaq. İstəsəniz sonradan ayrıca repoya köçürülə bilər.

## 1. Məqsəd və niyə

Tək istifadəçi (sahibi) üçün telefonda işləyən şəxsi dəstək agenti. Üç ana hissə: **İş**, **Maliyyə**, **Şəxsi**. Ən vacib fərq: agent yalnız məlumat saxlamır, sahibin tapşırığı ilə **onun yerinə araşdırma aparır** (xidmət və ya mal alışı olsun, otel olsun, texnika olsun, usta olsun), seçimləri müqayisə edib göstərir, sahib seçəndən sonra icranı hazırlayır. Sahib vaxtını bazar araşdırmasına sərf etmək istəmir.

Dizayn prototipi təsdiqlənib: https://claude.ai/artifact/FJua3F4Ctfsy4XFbKFbqbi (zümrüd və fil dişi rəngləri, League Spartan şrifti, 3 ana kart, 2 sütunlu alt kartlar, yuxarı sağda «Agent» düyməsi).

## 2. Məqsədlər, qeyri-məqsədlər, qadağalar

**Məqsədlər**
- Prototipdəki bütün ekranlar real işləyir (əlavə et, düzəlt, sil, süz).
- Maliyyə bölməsi tam virtual mühasib kimi işləyir: hesablar, gəlir, xərc, köçürmə, borc, kommunal, daimi ödəniş, büdcə, yığım, hesabat.
- Vaxtı çatan iş, görüş, ödəniş və dərman üçün Telegramda xəbərdarlıq.
- Hər səhər agentin hesabatı.
- Agent istənilən mal və xidmət tapşırığı üçün araşdırır və seçimləri aydın, müqayisəli göstərir.

**Qeyri-məqsədlər (v1)**
- Çoxlu istifadəçi, qeydiyyat, paylaşma.
- App Store və Play Store tətbiqi.
- Bank hesablarına avtomatik qoşulma.

**Qadağalar (heç bir halda pozulmamalıdır)**
- Agent **heç vaxt ödəniş etmir və kart məlumatını görmür, saxlamır**. Ödənişi yalnız sahib özü edir.
- Agent sahibin təsdiqi olmadan xaricə təsir edən heç nə etmir (sifariş vermək, forma göndərmək, mesaj yazmaq, əlaqə saxlamaq).
- Sağlamlıq və maliyyə məlumatı agentin söhbətinə yalnız tapşırıq onu açıq-aşkar tələb edəndə daxil olur.

## 3. Seçilmiş yanaşma və niyə

Seçim: **A. Veb tətbiq (PWA) + sahibin DigitalOcean serveri + Telegram bildirişləri.**
- B (Flutter tətbiqi) rədd edildi: mağaza və imza yükü, dizaynın yenidən yazılması, şəxsi istifadə üçün artıq.
- C (yalnız Telegram) rədd edildi: bəyənilmiş üç kartlı dizayn itirilir.
- Seçilmiş yolda eyni server həm məlumatı saxlayır, həm agenti işlədir. Telefona ana ekrana əlavə edilərək tətbiq kimi qurulur. Bildirişlər iPhone-da veb push etibarsız olduğuna görə Telegram ilə gedir.

## 4. Agentin işləmə qaydası

**Tapşırıq:** sahib mətn yazır (məsələn «Bakıda 2 nəfərlik 5 ulduzlu otel, büdcə 300 ₼, 5–6 dekabr» və ya «500 ₼-ə qədər robot tozsoran» və ya «mənzilə santexnik»). Üstəlik büdcə hədd və tarix.

**Gediş:**
1. Agent tapşırığı başa düşür. Əksik, nəticəni dəyişən məlumat varsa (ölçü, ünvan, tarix) **bir qısa sual** verir. Yoxsa özü fərz edib hansı fərzi etdiyini yazır.
2. Axtarır və oxuyur: veb axtarış, səhifələri oxumaq, qiymət və şərtləri çıxarmaq. Azərbaycandan əlçatan mənbələrə və AZN qiymətə, Bakıya çatdırılmaya üstünlük verir. Valyuta fərqli olsa, çevirməni göstərir.
3. 3 ilə 5 arası **seçim kartı** hazırlayır: ad, qiymət (AZN), mənbə linki, əsas üstünlük, risk (gizli ödəniş, ləğv şərti, çatdırılma müddəti, şübhəli rəylər), büdcəyə uyğunluq. Birini tövsiyə edir və niyə etdiyini bir iki cümləylə yazır. Büdcəni aşan variantı göstərə bilər, amma açıq işarələyir.
4. Sahibə «təsdiq gözləyir» kartı gedir (tətbiqdə və Telegramda).
5. Sahib birini seçir. Agent **icranı hazırlayır**:
   - alışda: ödəniş səhifəsinə qədər hazır link, adresi və qeydi tam doldurulmuş hesabla;
   - rezervdə və xidmətdə: satıcıya göndəriləcək rəsmi sorğu mətni hazırlayır, sahib təsdiq edərsə göndərir (e-poçt ilə, v2-də);
   - ödəniş addımı **həmişə sahibə qalır**.
6. Agent nəticəni Maliyyə bölməsinə **gözlənilən xərc** kimi yazır, təqvimə tarix əlavə edir və hesabat yazır: nə etdi, niyə bunu seçdi, nə qədərdir.

**«Agent nə etdi?» jurnalı:** hər addım (axtarış, oxunan səhifə, atılan variant və səbəbi) bazada saxlanılır və prototipdə göstərilən kimi açılır.

**Səlahiyyət səviyyələri (tapşırıq başına seçilir):**
- *Yalnız araşdır*: seçimləri göstərir, başqa heç nə.
- *Araşdır və təsdiqdən sonra hazırla* (susmaya görə): yuxarıdakı gediş.
- Prototipdəki «büdcə daxilində özün rezerv et» **çıxarılır**, çünki ödəniş həmişə təsdiq tələb edir.

**Texniki quruluş:** Anthropic API (Claude, model `.env`-də dəyişdirilə bilər). Alətlər: veb axtarış, səhifə oxu, `seçim_təklif_et`, `sahibə_sual_ver`, `xərc_yaz`, `təqvimə_əlavə_et`, `bildiriş_göndər`. Hər tapşırığa addım limiti və xərc limiti qoyulur. Gündəlik ümumi API xərc limiti var. Ödəniş və xarici göndərmə aləti agentə verilmir: yalnız sahib təsdiqindən sonra server özü icra edir. Bunu yoxlayan test yazılır.

## 5. Digər tərəflər

**Agentin daxili qərarları (v3):** geri qaytarıla bilən və yalnız tətbiqin içindəki işlərdə agent özü qərar verir və hesabatda «geri al» düyməsi ilə bildirir: tapşırıq tarixini təqvim toqquşmasına görə keçirmək, xərcləri kateqoriyalara bölmək, kommunal ödənişlərin vaxtını xatırlatmaq. Pul və xarici təsir buraya daxil deyil.

**Maliyyə məntiqi:** əsas valyuta AZN (USD və EUR əl ilə kurs ilə sonradan). Hesabın qalığı əməliyyatlardan hesablanır, əl ilə yazılmır. Köçürmə iki hesaba toxunur. Borc ödənişləri qalığı azaldır. Kommunal sayğac göstəriciləri saxlanılır. Daimi ödənişlər vaxtı çatanda gözlənilən xərc yaradır. Büdcə kateqoriya üzrə aylıq limitdir, aşanda xəbərdarlıq edir. Hesabat: həftə, ay, il, yığım norması, növbəti 30 gün üçün proqnoz.

**Bildirişlər:** server hər dəqiqə vaxtı çatanları yoxlayır. Telegram botu yalnız sahibin hesabına cavab verir (başqa hesablar bloklanır). Səhər 08:30 (Bakı vaxtı) gündəlik hesabat.

## 6. Məhdudiyyətlər

- İstifadəçi tək, telefon istifadəsi. Dil Azərbaycan dili, vaxt zonası Asia/Baku, pul AZN.
- Mən sahibin DigitalOcean serverinə qoşula bilmirəm. Quraşdırma və yenilənmə sahibin tərəfindən bir əmrlə işləməlidir.
- Təhlükəsizlik: server HTTPS arxasında, giriş uzun parolla, sessiya kukisi, cəhd limiti. Parol, API açarı, bot tokeni yalnız serverdəki `.env` faylında. Hər gecə bazanın nüsxəsi (14 gün saxlanılır).
- Agentin etdiyi hər şey jurnala yazılır. Xərc limitləri açıqdır.

## 7. Texniki seçimlər (mənim qərarlarım)

- Server: Node.js və TypeScript, SQLite (tək fayl, ehtiyat nüsxəsi asan), Docker Compose, HTTPS üçün Caddy.
- Ön tərəf: prototipdəki dizayn və kod əsasında yüngül veb tətbiq, serverdən təqdim olunur, ana ekrana əlavə olunan (manifest, ikon).
- Alt quruluş seçimi (mənim qərarım): domen yoxdursa pulsuz `sslip.io` ünvanı ilə HTTPS qurulur.

## 8. Mərhələlər (hər biri ayrıca işlək və yoxlanıla bilən)

1. **Əsas:** server, giriş, baza, bütün ekranların real əməliyyatları, maliyyə hesablamaları, quraşdırma sənədi və bir əmrlik deploy.
2. **Xəbərdarlıq:** Telegram botu, vaxtı çatan işlərin bildirişi, gündəlik səhər hesabatı.
3. **Agent araşdırması:** tapşırıq, axtarış, seçim kartları, təsdiq axını, hazırlanmış alış və sorğu, jurnal, xərc limitləri.
4. **Agent qərarları və e-poçt:** geri qaytarıla bilən qərarlar, təsdiqlə e-poçt göndərmə, cilalama.

## 9. Sahibdən lazım olacaq

Mərhələ 1 üçün: DigitalOcean serverinin ünvanı və SSH ilə bir dəfə deploy əmrini işlətmək, domen adı varsa onu.
Mərhələ 2 üçün: @BotFather ilə yaradılan Telegram bot tokeni və öz Telegram hesab nömrəsi.
Mərhələ 3 üçün: Anthropic API açarı (xərc istifadə ilə hesablanır).

## 10. Builder üçün qalanlar

Verilənlər bazası sxeminin detalı, API marşrutları, ön tərəfin quruluşu, test planı. Bütün bunlar planda dəqiqləşir.

## 11. Mənim etdiyim qərarlar (yoxlayın)

- Qovluq: `personal-agent/` bu repoda.
- SQLite və Caddy, domen yoxdursa sslip.io.
- Əsas valyuta AZN, USD və EUR sonradan.
- «Özün rezerv et» rejimi çıxarıldı.
- Agent qərarları v3-ə və yalnız geri qaytarıla bilən daxili işlərə aid edildi.
