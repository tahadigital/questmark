# Google Play Console — Data Safety & Permissions Declaration (`com.questmark.app`)

Bu belge, Google Play Console → **App content → Data safety**, **UGC (User-Generated Content)** ve Android izin beyanlarını **Questmark v3.1.0** (`publish/landing/privacy.html`) ile %100 uyumlu doldurmak için hazırlanmış birebir yanıt rehberidir.

- **Uygulama:** Questmark (`com.questmark.app`)
- **Geliştirici & Moderasyon İletişimi:** Taha Yasin Altaş (`tahayasinaltas25@gmail.com`)
- **Canlı Gizlilik Politikası URL'si:** `https://questmark.pages.dev/privacy.html`

---

## 1. Data Safety Questionnaire — Exact Pre-Filled Answers

Questmark'ın temel YKS çalışma stüdyosu **%100 cihaz içi (local-first)** çalışır ve hiçbir kişisel çalışma kaydını sunucuya göndermez. **v3.0/v3.1** ile eklenen isteğe bağlı **Açık Beta Topluluk Alanı** (`/topluluk` ve uygulama içi `#/community`) kullanıcının açık tercihiyle gönüllü herkese açık içerik (UGC) göndermesine imkân tanıdığı için Google Play Data Safety formunda şeffaf biçimde aşağı şekilde beyan edilir:

| # | Play Console Question | Exact Answer | Rationale / Notes |
|---|---|---|---|
| 1 | **Does your app collect or share any of the required user data types?** | **Yes — Optional, user-initiated UGC only (No data shared with third parties)** | Core study studio (`IndexedDB`: scanned questions, FSRS logs, voice notes, exam scores, Instants/tools) is **100% on-device** and never leaves the device. Only if a user voluntarily submits a post, comment, image (≤3 MB), or PDF (≤5 MB) to the optional account-free **Open Beta Community Hub** (`https://questmark.pages.dev/topluluk`, backed by Cloudflare D1 + KV) is that submitted UGC transmitted to and stored on Questmark's Cloudflare backend. Zero accounts, zero analytics/crash SDKs, zero ad networks, zero third-party data sharing. |
| 2 | **Is all of the user data collected by your app encrypted in transit?** | **Yes** | All traffic to `https://questmark.pages.dev` / `https://questmark.mavie.workers.dev` and optional BYOK AI endpoints (Gemini, OpenAI, Anthropic, OpenRouter) uses **HTTPS/TLS** (`usesCleartextTraffic="false"` and HTTPS-only `network_security_config.xml`). |
| 3 | **Do you provide a way for users to request that their data is deleted?** | **Yes (No account creation required)** | • **Local study data:** Instant permanent deletion via **Ayarlar → Veriler → Tüm Verileri Temizle** or uninstalling the app.<br>• **Community UGC:** Every submitted post generates a device-local `deleteToken` (only its SHA-256 hash is stored server-side) allowing instant one-tap creator deletion (`Sil`), plus email takedown/moderation at `tahayasinaltas25@gmail.com` (`https://questmark.pages.dev/privacy.html`). |
| 4 | **Collected Data Types (Optional Community UGC only)** | • **Photos and videos / Files and docs** *(Optional — only when user attaches a question image or study PDF in Community Hub)*<br>• **Messages / Other user-generated content** *(Optional — voluntary public post title, body, comments, optional nickname)*<br>• **App functionality / Fraud prevention** *(Transient non-reversible daily-salted IP hash stored ≤24h in KV strictly for anti-spam rate limiting & abuse report deduplication; raw IP is never persisted)* | All marked **Optional (user chooses whether to submit)**, **Collected for App Functionality & Fraud Prevention/Security only**, and **Not shared with third parties**. |
| 5 | **Independent security review** | **No** | Standard optional Play badge; not required. |
| 6 | **User-initiated BYOK AI note (for Play review clarity)** | *(Not classified as developer collection under Play policy because data is never transmitted to developer or developer-selected third parties — it is user-configured BYOK transfer directly to the user's own API account, optional and disabled by default.)* | Documented transparently in `PRIVACY_POLICY.md` and `publish/landing/privacy.html`. |

### Expected Store Summary on Google Play
- **No data shared with third parties** — Zero ads, zero analytics, zero tracking SDKs, zero data brokers.
- **Data encrypted in transit** — Strict HTTPS/TLS (`usesCleartextTraffic="false"`).
- **You can request that data be deleted** — Instant in-app local wipe, creator `deleteToken` post deletion, and `tahayasinaltas25@gmail.com` moderation channel.

> **Pre-Submission Verification (Verified in v3.1.0):** `android/app/build.gradle.kts` contains zero analytics/ad/crash SDKs; `AndroidManifest.xml` enforces `android:usesCleartextTraffic="false"` + `android:allowBackup="false"` + `android:fullBackupContent="false"` + HTTPS-only `res/xml/network_security_config.xml`.

---

## 2. Android Permissions Declaration & Review Justification

| Permission | Required? | In-App Feature Using It | On-Device Only? | Play Console Review Justification (Copy-Paste Ready) |
|---|---|---|---|---|
| `android.permission.CAMERA` | Optional (`required="false"`) | Belge Tarayıcı (4-corner perspective scan) & Hızlı Soru Ekleme | **Yes (100% on-device)** | Used only when the student taps Scan or Camera Capture to photograph printed YKS practice exam questions for their personal mistake notebook. Images are processed locally on-device and never uploaded automatically. |
| `android.permission.RECORD_AUDIO` | Optional (runtime request on tap) | Sesli Kendine Anlatım (Feynman voice note, max 90s per question) | **Yes (100% on-device)** | Used only when the student explicitly presses the Record button on a question card to save a short voice explanation to themselves. Audio blobs are stored solely in local IndexedDB storage on the device and never transmitted off-device. |
| `android.permission.INTERNET` | Optional features only | (1) İsteğe bağlı Açık Beta Topluluk Alanı (`#/community` ↔ `questmark.pages.dev/api/*`) & (2) İsteğe bağlı BYOK Sokratik AI Rehberi | Opt-in HTTPS only | Core study, scanning, FSRS review, Instants, YKS tools, and PDF book publishing run 100% offline. Internet access is used strictly when the user opens the optional account-free Open Beta Community Hub (`https://questmark.pages.dev`) to browse/share YKS study notes or manually configures their own BYOK AI API key in Settings. |
| `android.permission.VIBRATE` | Standard normal permission | Tekrar Stüdyosu swipe, Instants & Mini Deneme dokunsal geri bildirim | **Yes** | Provides subtle haptic feedback when swiping study cards, playing Instants, or submitting answers in timed mini-exams. |

### Android Intents & Share Target (`MainActivity`)
- `ACTION_SEND` / `ACTION_SEND_MULTIPLE` for raster images (`image/jpeg`, `image/png`, `image/webp` — SVG blocked), `application/pdf`, and `.qmark` archives (`content://` URIs only): Allows students to share screenshots or PDF exam booklets from gallery/messaging/PDF apps directly into Questmark's local Capture or PDF Cropper screens without requesting `READ_EXTERNAL_STORAGE` or `MANAGE_EXTERNAL_STORAGE` (fully compliant with Google Play's Photo & Video Permissions policy).

---

## 3. Additional App Content Declarations (Play Console)

- **Privacy Policy URL:** `https://questmark.pages.dev/privacy.html` (bilingual TR/EN, live on Cloudflare Pages, 100% synchronized with this declaration).
- **Ads:** **No, my app does not contain ads.**
- **App Access:** **All functionality is available without special access** (no login wall; reviewers can immediately tap **"Örnek verilerle dene"** on first launch to evaluate every feature).
- **Content Rating (IARC) & User-Generated Content (UGC) Policy:**
  - Educational YKS study utility with an **optional, account-free Open Beta Community Hub** (`/topluluk` & `#/community`) where students can exchange study strategies, exam question images, and PDF study notes.
  - **Built-in UGC Safety & Moderation Controls** (required by Google Play UGC Policy):
    1. **In-app Reporting (`Bildir`):** Every community post includes a one-tap **Bildir** button; per-IP deduplicated reports automatically hide a post from public feeds upon reaching the threshold (`>= 5` reports).
    2. **Creator Self-Deletion (`Sil`):** Submitting a post stores a local `deleteToken` so creators can permanently delete their post, comments, and attached KV file anytime.
    3. **Strict Upload Validation & Anti-Spam:** Server-side magic-byte validation restricts uploads strictly to genuine PDF (≤5 MB) and PNG/JPEG/WebP (≤3 MB) served under `Content-Security-Policy: default-src 'none'; sandbox`; SVG/HTML/executables are rejected; rate limits prevent spam floods.
    4. **Direct Moderator Takedown Channel:** Clear notice against sharing personal information (phone/ID) + direct moderation/takedown email: `tahayasinaltas25@gmail.com` (**Taha Yasin Altaş**).
- **Target Audience:** **13–15, 16–17, and 18 and over** (YKS is a Turkish high-school & university entrance exam; avoids under-13 Families program overhead while remaining completely ad-free and account-free).
- **Financial Features / Health / Government Apps:** **None / Not applicable**.
- **AI-Generated Content Policy (Play Console):** Check **"Contains optional user-configured AI features"** if prompted, and note that Socratic AI includes clear Turkish educational disclaimers and requires explicit user BYOK configuration (disabled by default).
