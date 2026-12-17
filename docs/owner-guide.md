# Beynim: sahibin işləri (addım-addım)

Bu sənəd yalnız **sizin** əlinizlə görülməli işləri yazır. Kod, test, dizayn, mağaza mətnləri, ekran görüntüləri, qurma (build) işlərini mən görürəm. Pul ödənişləri, hesab açmaq, açar yaratmaq və mağazaya göndərmək sizdədir. API açarlarını və parolları söhbətə yazmayın.

Google və başqa saytların düymə adları bəzən dəyişir. Adlar bir az fərqli görünsə, eyni mənalı düyməni axtarın.

## Qısa cədvəl

| № | İş | Kim | Nə vaxt |
| --- | --- | --- | --- |
| 1 | Google Cloud layihəsini Bayquş → Beynim adlandırmaq, giriş ekranını (consent screen) düzəltmək | Siz | İndi |
| 2 | Google OAuth müştəri ID-lərini yaratmaq | Siz | İndi |
| 3 | Serverdə `.env` faylına 2 sətir yazmaq | Siz | İndi |
| 4 | Test APK-nı telefona qurmaq | Siz | Giriş ekranı hazır olanda |
| 5 | Firebase layihəsi (telefon bildirişləri) | Siz | 7-ci addım |
| 6 | E-poçt göndərən xidmət (doğrulama, parol sıfırlama) | Siz | Təhlükəsizlik 3-cü mərhələ |
| 7 | Google Play Console: tətbiqin yaradılması və göndərilməsi | Siz | 9-cu addım |
| 8 | Domen almaq (istəyə bağlı) | Siz | İstədiyiniz vaxt |

---

## 1. Google Cloud: «Bayquş» adını «Beynim» ilə əvəzləmək

Bəli, əvəzləmək olar. Layihənin adı və giriş ekranındakı ad istənilən vaxt dəyişir. Yalnız layihənin **ID-si** (məsələn `bayqus-123456`) dəyişmir. İstifadəçilər onu görmür, narahat olmayın.

Əvvəl bir şeyi bilin: sizdə «Google Cloud Console» layihəsi olmaya da bilər (məsələn, yalnız Gemini açarını AI Studio-dan götürmüsünüzsə). Yoxlayın: https://console.cloud.google.com ünvanını açın, yuxarıdakı layihə adına toxunun. «Bayquş» adlı layihə görürsünüzsə, onu seçin. Yoxdursa, «New project» düyməsi ilə `Beynim` adlı yeni layihə açın, sonra 1.2-ni keçin.

**1.1 Layihənin adını dəyişin**
1. Sol üst küncdəki ☰ menyusu → **IAM & Admin** → **Settings**.
2. **Project name** xanasını `Beynim` edin → **Save**.

**1.2 Giriş ekranının (consent screen) adını və loqosunu dəyişin**
Menyuda **Google Auth Platform** bölməsini açın (köhnə görünüşdə: **APIs & Services → OAuth consent screen**).
1. İlk dəfədirsə, **Get started** düyməsi çıxır: App name `Beynim`, User support email (öz Gmail-inizi seçin), Audience: **External**, Contact email, razılaşma işarəsi → **Create**.
2. Sol menyuda **Branding** açın:
   - **App name:** `Beynim`
   - **User support email:** Gmail ünvanınız
   - **App logo:** `docs/brand/beynim-logo-120.png` faylını yükləyin (120×120, mən hazırlamışam, söhbətə də göndərirəm).
   - **Application home page:** `https://SAYTINIZ` (hazırda `https://baygus.online`)
   - **Application privacy policy link:** `https://SAYTINIZ/privacy`
   - **Application terms of service link:** `https://SAYTINIZ/terms`
   - **Authorized domains:** əsas domen, məsələn `baygus.online`
   - **Developer contact information:** e-poçt ünvanınız
   - **Save**.
   Google domenin sizə məxsus olduğunu yoxlamaq istəyə bilər. Bu halda: https://search.google.com/search-console → **Add property** → **Domain** → domeni yazın → sizə bir TXT sətri verəcək → domeni aldığınız saytda (DNS ayarları) həmin TXT qeydini əlavə edin → Search Console-da **Verify**. Bir neçə dəqiqədən bir neçə saata qədər çəkir.
3. **Audience** açın. Burada **Publishing status** «Testing» ola bilər. Testing halında yalnız əl ilə yazdığınız 100 nəfər girə bilir. Hər kəsin girməsi üçün **Publish app** → **Confirm** (statusu «In production» olur). Yalnız e-poçt, ad və şəkil istədiyimiz üçün Google-un uzun yoxlaması tələb olunmur. Loqo yüklədiyiniz üçün Google qısa «brand» yoxlaması istəyə bilər, bir neçə gün çəkə bilər. Bu müddətdə giriş işləyir, sadəcə ekranda xəbərdarlıq görünə bilər.
4. **Data Access** açın → **Add or remove scopes** → bu üçünü seçin: `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` → **Update** → **Save**. Başqa icazə seçməyin.

**1.3 Köhnə «Bayquş» adlı müştərilər**
**Clients** bölməsində «Bayquş» adlı OAuth müştərisi varsa, üzərinə toxunub adını `Beynim Web` edin və ya istifadə etmirsinizsə silin.

## 2. OAuth müştəri ID-lərini yaratmaq

**Google Auth Platform → Clients → Create client.**

**2.1 Web müştərisi (server üçün vacibdir)**
- Application type: **Web application**
- Name: `Beynim Web`
- «Authorized JavaScript origins» və «redirect URIs» boş qalır.
- **Create**. Çıxan pəncərədə **Client ID** görünür, kopyalayın: `123456789-abcdef.apps.googleusercontent.com`.
- **Client secret** görürsünüz, onu heç yerə yazmayın və mənə göndərməyin. Bizə lazım deyil.

**2.2 Android müştərisi (telefon üçün)**
- Application type: **Android**
- Name: `Beynim Android (test)`
- Package name: `app.beynim.agent`
- SHA-1 certificate fingerprint: `CD:10:7D:B0:86:12:FA:34:13:F0:C5:30:B1:4D:0D:0E:BA:9A:00:67`
  (Bu, mənim hazırladığım test açarının izidir. Test APK-lar bu açarla imzalanır.)
- **Create**.

Sonra Play Store-a çıxanda eyni yerdə **ikinci Android müştərisi** əlavə edəcəyik (Google Play-in öz imza izi ilə). O vaxt sizə yazacağam.

**Client ID-ni (yalnız Web olanı) mənə yazın.** O gizli açar deyil, söhbətdə yazmaq təhlükəsizdir. Mən kodda `serverClientId` olaraq istifadə edəcəyəm.

## 3. Serverdə `.env` faylı

Server DigitalOcean-dadır, qovluq `/opt/personal-agent`-dir.
1. Kompüterdən (və ya telefondan SSH tətbiqi ilə) bağlanın: `ssh root@SERVERIN_IP_ÜNVANI`. (IP ünvanını https://cloud.digitalocean.com → Droplets bölməsində görürsünüz. Droplet-in «Console» düyməsi brauzerdə eyni işi görür və heç nə qurmağı tələb etmir.)
2. `cd /opt/personal-agent && nano .env`
3. Faylın sonuna bu sətirləri əlavə edin (ID-ni özünüzünkü ilə əvəz edin):
   ```
   GOOGLE_CLIENT_IDS=123456789-abcdef.apps.googleusercontent.com
   CONTACT_EMAIL=sizin-əlaqə-ünvanınız@example.com
   ```
   `CONTACT_EMAIL` məxfilik səhifəsində göstəriləcək, ona görə ictimaiyyətə açıq ola biləcək ünvan yazın (ayrıca bir Gmail açmaq yaxşıdır).
4. `Ctrl+O`, `Enter`, `Ctrl+X` ilə saxlayın.
5. `docker compose up -d --force-recreate app`
6. Yoxlayın: brauzerdə `https://SAYTINIZ/privacy` açılır və altında e-poçtunuz görünür.

Qeydiyyatı müvəqqəti bağlamaq istəsəniz: eyni faylda `REGISTRATION=closed` yazın və 5-ci addımı təkrarlayın.

## 4. Test APK-nı telefona qurmaq

Mən APK faylını söhbətə göndərəcəyəm (adı `beynim-debug.apk`).
1. Faylı telefonda yükləyin (Claude tətbiqində faylın kartına toxunun).
2. Yüklənənlər qovluğunda faylı açın. Telefon «Naməlum mənbələrdən qurmağa icazə verin» deyəcək: **Settings**-ə toxunun və həmin tətbiq (Chrome / Files) üçün icazəni açın, geri qayıdın.
3. «Play Protect» xəbərdarlığı çıxa bilər («tanınmayan tətbiq»). **More details → Install anyway** seçin. Bu normaldır: tətbiq hələ mağazada deyil.
4. Qurulduqdan sonra «Beynim» ikonu çıxır.
5. Yeni versiya göndərəndə köhnənin üstündən qurursunuz, məlumat itmir.

## 5. Firebase (telefon bildirişləri, 7-ci addımda)

1. https://console.firebase.google.com → **Add project** → **mövcud Google Cloud layihənizi (Beynim) seçin**.
2. Google Analytics-i **söndürün** (lazım deyil, məxfilik siyasətimizdə «izləmə yoxdur» yazırıq).
3. Layihə yarandıqdan sonra **Project settings (⚙)** → **Your apps** → **Android** simvolu: package `app.beynim.agent`, nickname `Beynim`, SHA-1 yuxarıdakı test izi → **Register app**.
4. **google-services.json** faylını yükləyin və mənə göndərin. Bu fayl gizli deyil (hər Android tətbiqinin içində olur).
5. **Project settings → Service accounts → Generate new private key.** Bu fayl **gizlidir**. Onu söhbətə göndərməyin. Serverə qoyacağıq: `/opt/personal-agent/data/fcm.json` (nano ilə yeni fayl açıb məzmunu yapışdırırsınız). Dəqiq əmrləri o vaxt yazacağam.

## 6. E-poçt göndərən xidmət (təhlükəsizlik 3-cü mərhələ)

E-poçt doğrulaması və parol sıfırlama üçün server e-poçt göndərməlidir. Pulsuz planı olan xidmət seçin (məsələn Brevo: gündə 300 e-poçt pulsuz; Resend: ayda 3000 pulsuz). Addımlar:
1. Qeydiyyatdan keçin, göndərən ünvanı (məsələn `no-reply@saytiniz`) təsdiqləyin. Öz domenindən göndərmək üçün xidmətin göstərdiyi SPF və DKIM qeydlərini domenin DNS-inə əlavə edin (xidmət düymə-düymə göstərir).
2. «API key» yaradın. **Açarı yalnız tətbiqin Ayarlar səhifəsində** (administrator bölməsində) yazacaqsınız. Mən bu səhifəni hazırlayacağam.

## 7. Google Play Console (9-cu addım)

Developer hesabınız təsdiqlənib. İki hal ola bilər:
- **Şəxsi hesab** (2023-dən sonra açılıb): ilk buraxılışdan əvvəl **qapalı test** keçməlisiniz: ən azı **12 test istifadəçisi**, **14 ardıcıl gün** tətbiqə qoşulu qalmalıdır. Bunun şərti Google tərəfindən dəyişə bilər: Play Console → **Dashboard → «Release production»** bölməsində güncəl tələbi yazılıb. Test nəfərlərini tanış-dostlarınızdan yığmaq lazımdır (Gmail ünvanları).
- **Təşkilat hesabı:** bu tələb yoxdur.
Mən hər halda hazırlıq işlərini görürəm. Sizin etdikləriniz:
1. Play Console → **Create app** → ad: `Beynim`, dil: Azərbaycan (əsas), Free, «App» (oyun deyil).
2. İmza açarı (upload key): mən yaradıb sizə faylı və şifrəsini bir dəfə verəcəyəm. Siz onu GitHub-da **Settings → Secrets and variables → Actions** bölməsinə əlavə edəcəksiniz (mən addımları göstərəcəyəm) və faylın ehtiyat nüsxəsini parol menecerində saxlayacaqsınız.
3. Mən `.aab` faylını qurub verəcəyəm. Siz **Test and release → Closed testing → Create release** altında yükləyirsiniz.
4. Store listing: mən mətnləri (qısa və uzun təsvir, az + en), ekran görüntülərini və 512 ikonunu hazırlayıram. Siz yalnız yükləyirsiniz.
5. Forma doldurma: **App content** bölməsindəki bütün formalar (Privacy policy, Data safety, Content rating, Target audience, Ads, App access, Government apps, Financial features). Cavabları mən yazıram, siz seçirsiniz.
6. Play yüklənən faylı yoxlayır (bir neçə saatdan 7 günə qədər).
7. Play Console → **App integrity → App signing key certificate** altındakı SHA-1 izini mənə göndərin, mən onu Google Cloud-dakı ikinci Android müştərisinə necə əlavə edəcəyinizi yazım.

## 8. Domen (istəyə bağlı)

`beynim.online`, `beynim.app` və ya `beynim.az` alın. Almaq üçün domen satan hər hansı saytdan (Namecheap, Porkbun, Azərbaycan üçün `.az` qeydiyyatçıları) istifadə edin. Sonra DNS-də `A` qeydini serverin IP-sinə yönəldin. Sonra mən `deploy/site-address` faylını yeniləyirəm, köhnə `baygus.online` yeniyə yönləndirilir. Domeni dəyişmək Google Cloud-dakı «Authorized domains» və məxfilik/şərtlər linklərinin yenilənməsini tələb edir. Bunu da birlikdə edərik.
