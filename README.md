# Questmark.

**Yanlışlarını tara, hızla kavra, kendi kitabını bas.**

YKS (TYT · AYT · YDT) hazırlanan öğrenciler için **%100 yerel (local-first)**, aboneliksiz, reklamsız ve hesap gerektirmeyen aktif tekrar, Instants mini oyunları, belge tarayıcı ve kişisel ÖSYM PDF soru kitabı atölyesi.

- **Canlı Site:** https://questmark.pages.dev/
- **Açık Beta Topluluk (Hesapsız Blog, Soru & PDF Paylaşımı):** https://questmark.pages.dev/topluluk
- **Gizlilik Politikası:** https://questmark.pages.dev/privacy.html

---

## Özellikler

- **Tekrar Stüdyosu (`FSRS` + `Kör Nokta`):** Kaydırmalı (swipe) tekrar kartları, A–E şık kontrolü, kart üstü karalama tahtası, 90 sn Feynman sesli anlatım notları, Mini Deneme ve Sokratik AI rehberi (BYOK).
- **Instants & YKS Mini Oyunlar (`#/play`):** Instagram tarzı dikey hatırlama kartları (Sola = Hâlâ Anlamadım · Sağa = Anladım kombo), 60 sn ÖSYM Tuzak Avı, Kavram/Formül/Eser-Yazar Eşleştirme ve Flaş Soru Avı.
- **YKS Araçları (`#/tools`):** Güncel ÖSYM katsayılarıyla TYT · AYT (SAY/EA/SÖZ) · YDT puan/OBP/Kırık OBP hesaplayıcı, Pomodoro & 165/180 dk sınav kronometresi (çevrimdışı ambiyans sesli) ve Sınav Haftası kontrol listesi.
- **Belge Tarayıcı & PDF Kırpıcı (`#/scanner`):** Perspektif düzeltme, gölge temizleme, uyarlamalı siyah-beyaz filtre, tek sayfadan çoklu soru bölme ve PDF deneme kırpma.
- **Kitap Atölyesi (`#/books`):** Gömülü Türkçe font destekli (`Noto Sans`) 2-sütun ÖSYM PDF soru kitabı, cevap anahtarı, yazdırılabilir A–E optik cevap formu ve Son 48 Saat Altın Kurallar Cep Özet PDF’i.
- **Bulutsuz Taşınabilirlik (`.qmark`):** Tüm sorular, görseller, ses kayıtları ve deneme geçmişi tek bir `.qmark` ZIP arşivinde Android ⇄ macOS ⇄ Web arasında taşınır (API anahtarları varsayılan olarak dışarıda tutulur).
- **Açık Beta Topluluk (`#/community` & `/topluluk`):** İsteğe bağlı, hesapsız öğrenci blogu, soru görseli (≤3 MB) ve PDF ders notu (≤5 MB) paylaşım alanı (Cloudflare D1 + KV).

---

## Mimari & Platformlar

| Katman | Dizin | Teknoloji |
|---|---|---|
| **Web / PWA Çekirdeği** | `web/` | TypeScript · React 18 · Vite 5 · Dexie 4 (IndexedDB) · pdf-lib · pdfjs-dist |
| **Android (API 26–35)** | `android/` | Kotlin · Edge-to-Edge WebView · Predictive Back · Launcher Shortcuts · `ACTION_SEND` |
| **macOS (14+)** | `macos/` | Swift · WKWebView · Loopback Server · `NSOpenPanel`/`NSSavePanel` · `.app` / `.dmg` |
| **Cloudflare Edge & Site** | `cloudflare/`, `publish/landing/` | Cloudflare Pages `_worker.js` · D1 (SQLite) · KV · Strict CSP |
| **Dokümantasyon & Mağaza** | `docs/`, `publish/play-store/` | Mimari notlar, Play Store metinleri & Veri Güvenliği |

---

## Hızlı Başlangıç

```bash
# Taşınabilir araç zincirini yükle (Node / pnpm / JDK / Android SDK / macOS SDK)
source scripts/env.sh

# Web geliştirme, test ve derleme
cd web
pnpm install
pnpm typecheck && pnpm test && pnpm build
```

### Platform Derlemeleri

```bash
# Android Debug APK, Release R8 APK ve Google Play AAB
bash scripts/build-android.sh

# macOS .app ve .dmg
bash scripts/build-macos.sh --prebuilt web/dist
bash scripts/build-macos-dmg.sh

# Tam Cloudflare Pages paketi (/ + /topluluk + /app/ PWA + /downloads/ APK & DMG)
bash scripts/deploy-cloudflare.sh --stage-only
source scripts/env.sh && pnpm dlx wrangler@latest login
bash scripts/deploy-cloudflare.sh --deploy
```

---

## Otomatik Derleme & Yayın (GitHub Actions)

- **CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)):** Her `main` push ve PR'da `pnpm typecheck`, 29/29 birim testi (`poppler-utils` ile PDF UTF-8 doğrulaması dahil), Cloudflare Worker sözdizimi ve Android derleme kontrolünü çalıştırır.
- **Release ([`.github/workflows/release.yml`](.github/workflows/release.yml)):** `v*` etiketi gönderildiğinde (veya Actions sekmesinden manuel tetiklendiğinde) otomatik olarak:
  1. `ubuntu-latest` üzerinde Web PWA + Android Release APK + Google Play AAB derler.
  2. `macos-15` (Apple Silicon) üzerinde macOS `.app` ve `.dmg` paketler.
  3. `SHA256SUMS.txt` üretip tüm paketleri **GitHub Releases** altında yayınlar.
  4. Depo Secrets'ında `CLOUDFLARE_API_TOKEN` tanımlıysa tam siteyi (`/`, `/topluluk`, `/app/` PWA) otomatik olarak `https://questmark.pages.dev` adresine yayınlar.

---

## Geliştirici & Lisans

- **Geliştirici:** Taha Yasin Altaş (`tahayasinaltas25@gmail.com`)
- **Lisans:** [MIT](LICENSE)
