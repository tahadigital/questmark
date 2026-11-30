# Google Play Store Release Checklist (`com.questmark.app` — v2.0)

Bu kontrol listesi, Questmark Android uygulamasının yerel imzalı `.aab` derlemesinden Google Play Store yayınına kadar tüm adımları sırayla özetler.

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
     -dname "CN=Questmark, OU=Mobile, O=Questmark, L=Istanbul, ST=Istanbul, C=TR"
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
   - `versionName` = `2.0.0`, `versionCode` >= `2` (her Play yüklemesinde kesin artmalı)
   - `targetSdk` = `35`, `minSdk` = `26`
   - `jarsigner -verify -verbose -certs dist/Questmark-Android.aab` → **jar verified** (debug sertifikasıyla değil upload keystore ile imzalanmış olmalı!)
   - `aapt2 dump badging` / `apkanalyzer` ile izinlerin yalnızca `CAMERA`, `RECORD_AUDIO`, `INTERNET`, `VIBRATE` olduğu doğrulandı.

---

## Faz 3 — Gizlilik Politikası & Ürün Sayfasının Canlıya Alınması

1. `publish/landing/` klasörünü statik bir HTTPS sunucusuna (GitHub Pages, Cloudflare Pages veya Netlify) yayınlayın.
2. Aşağıdaki adreslerin HTTPS üzerinden hatasız açıldığını doğrulayın:
   - `https://<domain>/` (Ürün tanıtım ve indirme sayfası)
   - `https://<domain>/privacy.html` (Google Play Console **Privacy Policy URL**)
3. `privacy.html` ve `PRIVACY_POLICY.md` içindeki iletişim e-posta adresini gerçek destek e-postanızla güncelleyin.

---

## Faz 4 — Google Play Console Mağaza Varlıkları

| Varlık | Dosya / Kaynak | Play Gereksinimi | Durum |
|---|---|---|---|
| Uygulama İkonu | `web/public/icons/play-store-512.png` | `512 × 512 px`, 32-bit opak PNG, ≤1 MB | [x] Hazır |
| Özellik Grafiği (Feature Graphic) | `publish/play-store/feature-graphic-1024x500.png` | `1024 × 500 px`, opak PNG/JPG, ≤15 MB | [x] Hazır |
| Mağaza Metni (`tr-TR` — varsayılan) | `publish/play-store/LISTING_TR.md` | Ad ≤30, Kısa ≤80, Tam ≤4000 | [x] Hazır |
| Mağaza Metni (`en-US` — ek dil) | `publish/play-store/LISTING_EN.md` | Ad ≤30, Kısa ≤80, Tam ≤4000 | [x] Hazır |
| Data Safety & İzin Beyanı | `publish/play-store/DATA_SAFETY.md` | Tüm sorular eksiksiz | [x] Hazır |
| Telefon Ekran Görüntüleri (2–8 adet) | `1080 × 1920` veya `1080 × 2400` (9:16 / 9:20) | Tekrar Stüdyosu, Belge Tarayıcı, Mini Deneme, Altın Kurallar, Hakimiyet Haritası, Kitap Atölyesi | [ ] Wave 2 QA yakalayacak |
| 7" / 10" Tablet Ekran Görüntüsü (önerilen) | `1200 × 1920` veya `1600 × 2560` | Masaüstü / geniş ekran raylı düzen | [ ] İsteğe bağlı |

---

## Faz 5 — Test Kanalları & Üretime Çıkış (Play Rollout Akışı)

1. **Internal Testing (Dahili Test):**
   - `Questmark-Android.aab` dosyasını Internal Testing kanalına yükleyin.
   - Play Console **Pre-launch report** sonuçlarını (çökme, ANR, erişilebilirlik, güvenlik uyarıları) inceleyin.
   - Kendi Android cihazınızda Play Store test linkinden indirip kamera, mikrofon (ses notu), paylaşım hedefi (`Share`), PDF kitap dışa aktarma ve `.qmark` yedekleme akışlarını test edin.
2. **Closed Testing (Kapalı Test — Kişisel Geliştirici Hesapları İçin Zorunlu):**
   - Yeni kişisel Google Play geliştirici hesaplarında üretim erişimi açılmadan önce **en az 12 test kullanıcısının kesintisiz 14 gün** boyunca kapalı testte opt-in kalması gerekir.
   - YKS hazırlanan arkadaşlarınızdan/test grubunuzdan en az 14–15 kişiyi (fire payı için) e-posta listesiyle ekleyin, geri bildirimleri toplayın ve gerekirse `versionCode` artırarak düzeltme paketi yayınlayın.
3. **Production Access & Aşamalı Yayın (Staged Rollout):**
   - 14 günlük kapalı test tamamlandığında **Apply for Production Access** formunu doldurun (test bulguları ve yapılan iyileştirmeleri özetleyin).
   - Onay sonrası üretime **%20 staged rollout** ile başlayın → 48 saat çökmesiz gözlem sonrası **%50 → %100** açın.

---

## Faz 6 — Yayın Sonrası Doğrulama

- [ ] Play Store arama ve mağaza sayfasında Türkçe ad, kısa açıklama, ikon ve `1024×500` özellik grafiği kesintisiz görünüyor.
- [ ] Android 13/14/15 cihazlarda Material You temalı ikon (`ic_launcher_monochrome`) düzgün renklendiriliyor.
- [ ] Play Store Data Safety rozetinde **"Veri toplanmaz / Üçüncü taraflarla paylaşılmaz"** doğru görünüyor.
- [ ] `publish/landing/` üzerindeki Google Play bağlantısı ve macOS `.dmg` indirme bağlantısı güncellendi.
