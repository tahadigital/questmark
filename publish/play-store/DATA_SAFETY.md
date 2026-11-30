# Google Play Console — Data Safety & Permissions Declaration (`com.questmark.app`)

Bu belge, Google Play Console → **App content → Data safety** formunu ve Android izin beyanlarını sıfır hata ile doldurmak için hazırlanmış birebir yanıt rehberidir.

---

## 1. Data Safety Questionnaire — Exact Pre-Filled Answers

| # | Play Console Question | Exact Answer | Rationale / Notes |
|---|---|---|---|
| 1 | **Does your app collect or share any of the required user data types?** | **No** | Questmark is 100% local-first (`IndexedDB` on-device). It has no backend server, no user accounts, no analytics, no crash reporting SDKs, and no ad networks. |
| 2 | **Is all of the user data collected by your app encrypted in transit?** | *(Not applicable when Q1 = No)* | For optional BYOK AI calls chosen by the user, all built-in provider endpoints (Gemini, OpenAI, Anthropic, OpenRouter) use `HTTPS/TLS`. |
| 3 | **Do you provide a way for users to request that their data is deleted?** | *(Not applicable when Q1 = No; local deletion still available)* | Users can delete all local data instantaneously via **Ayarlar → Veriler → Tüm Verileri Temizle** or by uninstalling the app. |
| 4 | **Independent security review** | **No** | Standard optional Play badge; not required. |
| 5 | **User-initiated BYOK AI note (for Play review clarity)** | *(Not classified as developer collection under Play policy because data is never transmitted to developer or third parties chosen by developer — it is user-configured BYOK transfer directly to user's own API account, optional and off by default.)* | Documented transparently in `PRIVACY_POLICY.md` and `publish/landing/privacy.html`. |

### Expected Store Badge Preview on Google Play
- **No data shared with third parties** — *"The developer says this app doesn't share user data with other companies or organizations."*
- **No data collected** — *"The developer says this app doesn't collect user data."*

> **Important Compliance Check before Submission:** Ensure `android/app/build.gradle.kts` contains zero Google Analytics / Firebase Analytics / AdMob / Crashlytics dependencies and that `android:usesCleartextTraffic` is restricted cleanly to `127.0.0.1` (local WebView asset bridge) via `network_security_config.xml` rather than broad cleartext internet access!

---

## 2. Android Permissions Declaration & Review Justification

| Permission | Required? | In-App Feature Using It | On-Device Only? | Play Console Review Justification (Copy-Paste Ready) |
|---|---|---|---|---|
| `android.permission.CAMERA` | Optional (`required="false"`) | Belge Tarayıcı (4-corner perspective scan) & Hızlı Soru Ekleme | **Yes (100% on-device)** | Used only when the student taps Scan or Camera Capture to photograph printed YKS practice exam questions for their personal mistake notebook. Images are processed locally on-device and never uploaded to any developer server. |
| `android.permission.RECORD_AUDIO` | Optional (runtime request on tap) | Sesli Kendine Anlatım (Feynman voice note, max 90s per question) | **Yes (100% on-device)** | Used only when the student explicitly presses the Record button on a question card to save a short voice explanation to themselves. Audio blobs are stored solely in local IndexedDB storage on the device and never transmitted off-device. |
| `android.permission.INTERNET` | Optional feature only | İsteğe bağlı BYOK Sokratik AI Rehberi (user enters own API key) | Direct user → chosen AI provider only | Core study, scanning, FSRS review, and PDF book publishing run 100% offline. Internet access is used solely if the user manually enters their own API key in Settings to request progressive study hints directly from their selected AI provider (Gemini, OpenAI, Anthropic, OpenRouter, or local Ollama). |
| `android.permission.VIBRATE` | Standard normal permission | Tekrar Stüdyosu swipe & Mini Deneme dokunsal geri bildirim | **Yes** | Provides subtle haptic feedback when swiping study cards or submitting answers in timed mini-exams. |

### Android Intents & Share Target (`MainActivity`)
- `ACTION_SEND` / `ACTION_SEND_MULTIPLE` for `image/*` and `application/pdf`: Allows students to share screenshots or PDF exam booklets from gallery/messaging/PDF apps directly into Questmark's Capture or PDF Cropper screens locally without requesting `READ_EXTERNAL_STORAGE` or `MANAGE_EXTERNAL_STORAGE` (fully compliant with Google Play's Photo & Video Permissions policy!).

---

## 3. Additional App Content Declarations (Play Console)

- **Privacy Policy URL:** Deploy `publish/landing/` (e.g., GitHub Pages / Cloudflare Pages / Netlify) and enter `https://<your-domain>/privacy.html`.
- **Ads:** **No, my app does not contain ads.**
- **App Access:** **All functionality is available without special access** (no login wall; reviewers can immediately tap **"Örnek verilerle dene"** on first launch to evaluate every feature!).
- **Content Rating (IARC):** Education utility, no violence/user-generated public social feed/gambling/purchases → **PEGI 3 / Everyone**.
- **Target Audience:** **13–15, 16–17, and 18 and over** (YKS is a Turkish high-school & university entrance exam; avoids under-13 Families program overhead while remaining completely ad-free and data-free).
- **Financial Features / Health / Government Apps:** **None / Not applicable**.
- **AI-Generated Content Policy (Play Console):** Check **"Contains optional user-configured AI features"** if prompted, and note that Socratic AI includes clear Turkish educational disclaimers and requires explicit user BYOK configuration (disabled by default).
