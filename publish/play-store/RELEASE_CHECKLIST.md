# Google Play Store Release Checklist (`com.questmark.app` — v3.0)

Bu kontrol listesi, Questmark Android uygulamasının yerel imzalı `.aab` derlemesinden Google Play Store yayınına ve Cloudflare canlı yayınına kadar tüm adımları sırayla özetler.

- **Geliştirici / Developer:** Taha Yasin Altaş (`tahayasinaltas25@gmail.com`)
- **Birincil Canlı Site (Temiz URL):** `https://questmark.pages.dev`
- **Yedek Worker URL:** `https://questmark.mavie.workers.dev`
- **Gizlilik Politikası URL (Play Console):** `https://questmark.pages.dev/privacy.html`
- **Açık Beta Topluluk URL:** `https://questmark.pages.dev/topluluk`

---

## Faz 1 — Yayın İmzası (Upload Keystore) Hazırlığı

> **Kritik:** Upload keystore dosyasını (`.jks`) **asla Git deposuna eklemeyin**. Güvenli bir parola yöneticisinde ve çevrimdışı yedekte saklayın.

1. Upload keystore üretin:
   ```bash
   keytool -genkeypair -v \
     -keystore "$HOME/questmark-upload.jks" \
     -storetype PKCS12 \
     -keyalg RSA -keysize 2048 -validity 10000 \
     -alias questmark-upload \
     -dname "CN=Taha Yasin Altas, OU=Questmark, O=Questmark, L=Istanbul, ST=Istanbul, C=TR"
   ```
2. İmzalama ortam değişkenlerini ayarlayın (shell oturumunda veya CI secret olarak):
   ```bash
   export QM_KEYSTORE_PATH="$HOME/questmark-upload.jks"
   export QM_KEYSTORE_PASS="<strong-store-password>"
   export QM_KEY_ALIAS="questmark-upload"
   export QM_KEY_PASS="<strong-key-password>"
   ```
3. Google Play Console'da **Play App Signing**'i etkinleştirin (yeni uygulamalarda zorunludur; yüklediğiniz keystore *upload key* olarak görev yapar).

---

## Faz 2 — İkon, Web Paketi & İmzalı `.aab` Üretimi

1. Master marka SVG'lerinden tüm ikon ve Android adaptive XML katmanlarını güncelleyin:
   ```bash
   python3 scripts/generate-icons.py --root .
   ```
2. Web testleri, tip kontrolü ve üretim paketini doğrulayın:
   ```bash
   source scripts/env.sh
   cd web && pnpm typecheck && pnpm test && pnpm build
   ```
3. İmzalı Android App Bundle (`.aab`) ve doğrulama APK'sı üretin:
   ```bash
   ./scripts/build-android.sh --aab   # veya cd android && ./gradlew --no-daemon :app:bundleRelease
   ```
4. Çıktı doğrulaması:
   - `applicationId` = `com.questmark.app`
   - `versionName` = `3.0.0`, `versionCode` >= `3` (her Play yüklemesinde kesin artmalı)
   - `targetSdk` = `35`, `minSdk` = `26`
   - `jarsigner -verify -verbose -certs dist/Questmark-Android.aab` → **jar verified** (debug sertifikasıyla değil upload keystore ile imzalanmış olmalı!)
   - `aapt2 dump badging` / `apkanalyzer` ile izinlerin yalnızca `CAMERA`, `RECORD_AUDIO`, `INTERNET`, `VIBRATE` olduğu doğrulandı.

---

## Faz 3 — Canlı Cloudflare Sitesi, Topluluk API & Gizlilik Politikası

1. Worker + Pages paketini derleyin ve yayınlayın:
   ```bash
   ./scripts/deploy-cloudflare.sh
   ```
2. Aşağıdaki canlı adreslerin HTTPS üzerinden `200 OK` döndüğünü doğrulayın:
   - [x] `https://questmark.pages.dev/` (Liquid Glass ürün tanıtım sayfası)
   - [x] `https://questmark.pages.dev/topluluk` (Hesapsız Açık Beta Topluluk & PDF Paylaşım Alanı)
   - [x] `https://questmark.pages.dev/privacy.html` (Google Play Console **Privacy Policy URL**)
   - [x] `https://questmark.pages.dev/api/posts` (Cloudflare D1 + KV REST API)
   - [x] `https://questmark.mavie.workers.dev/` (Yedek Worker URL)
3. [x] `privacy.html`, `PRIVACY_POLICY.md`, `index.html`, `topluluk.html` ve mağaza metinlerindeki geliştirici iletişim adresi **`tahayasinaltas25@gmail.com`** (Taha Yasin Altaş) olarak güncellendi.

---

## Faz 4 — Google Play Console Mağaza Varlıkları

| Varlık | Dosya / Kaynak | Play Gereksinimi | Durum |
|---|---|---|---|
| Geliştirici İletişim E-Postası | `tahayasinaltas25@gmail.com` | Aktif destek e-postası | [x] Hazır |
| Privacy Policy URL | `https://questmark.pages.dev/privacy.html` | HTTPS, 200 OK | [x] Hazır |
| Uygulama İkonu | `web/public/icons/play-store-512.png` | `512 × 512 px`, 32-bit opak PNG, ≤1 MB | [x] Hazır |
| Özellik Grafiği (Feature Graphic) | `publish/play-store/feature-graphic-1024x500.png` | `1024 × 500 px`, opak PNG/JPG, ≤15 MB | [x] Hazır |
| Mağaza Metni (`tr-TR` — varsayılan) | `publish/play-store/LISTING_TR.md` | Ad ≤30, Kısa ≤80, Tam ≤4000 | [x] Hazır |
| Mağaza Metni (`en-US` — ek dil) | `publish/play-store/LISTING_EN.md` | Ad ≤30, Kısa ≤80, Tam ≤4000 | [x] Hazır |
| Data Safety & İzin Beyanı | `publish/play-store/DATA_SAFETY.md` | İsteğe bağlı Topluluk & yerel çekirdek açıklamalı | [x] Hazır |
| Telefon Ekran Görüntüleri (2–8 adet) | `publish/play-store/screenshots/` | `1080 × 1920` / `1080 × 2400` | [x] Hazır |

---

## Faz 5 — Test Kanalları & Üretime Çıkış (Play Rollout Akışı)

1. **Internal Testing (Dahili Test):**
   - `Questmark-Android.aab` dosyasını Internal Testing kanalına yükleyin.
   - Play Console **Pre-launch report** sonuçlarını (çökme, ANR, erişilebilirlik, güvenlik uyarıları) inceleyin.
   - Kendi Android cihazınızda Play Store test linkinden indirip kamera, mikrofon (ses notu), paylaşım hedefi (`Share`), Instants mini oyunları, YKS araçları, Açık Beta Topluluk, PDF kitap dışa aktarma ve `.qmark` yedekleme akışlarını test edin.
2. **Closed Testing (Kapalı Test — Kişisel Geliştirici Hesapları İçin Zorunlu):**
   - Yeni kişisel Google Play geliştirici hesaplarında üretim erişimi açılmadan önce **en az 12 test kullanıcısının kesintisiz 14 gün** boyunca kapalı testte opt-in kalması gerekir.
   - YKS hazırlanan arkadaşlarınızdan/test grubunuzdan en az 14–15 kişiyi (fire payı için) e-posta listesiyle ekleyin, geri bildirimleri toplayın ve gerekirse `versionCode` artırarak düzeltme paketi yayınlayın.
3. **Production Access & Aşamalı Yayın (Staged Rollout):**
   - 14 günlük kapalı test tamamlandığında **Apply for Production Access** formunu doldurun.
   - Onay sonrası üretime **%20 staged rollout** ile başlayın → 48 saat çökmesiz gözlem sonrası **%50 → %100** açın.

---

## Faz 6 — Yayın Sonrası Doğrulama

- [ ] Play Store arama ve mağaza sayfasında Türkçe ad, kısa açıklama, ikon ve `1024×500` özellik grafiği kesintisiz görünüyor.
- [ ] Android 13/14/15 cihazlarda Material You temalı ikon (`ic_launcher_monochrome`) düzgün renklendiriliyor.
- [ ] Play Store Gizlilik Politikası linki (`https://questmark.pages.dev/privacy.html`) ve geliştirici e-postası (`tahayasinaltas25@gmail.com`) doğru görünüyor.
- [ ] `https://questmark.pages.dev/topluluk` üzerinden canlı paylaşım, PDF yükleme ve silme sorunsuz çalışıyor.
