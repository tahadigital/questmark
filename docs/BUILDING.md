# Building & Packaging Questmark v2.0.0

Questmark v2.0.0 is built from a single TypeScript + React + Vite web core (`web/`), packaged into:
- **Android APK & Google Play App Bundle** (`dist/Questmark-Android-debug.apk`, `dist/Questmark-Android.apk`, `dist/Questmark-Android.aab`) via a lean native Kotlin WebView shell (`android/`).
- **macOS Desktop App & DMG Installer** (`dist/Questmark.app`, `dist/Questmark-macOS.dmg`) via a native Swift `WKWebView` + loopback `NWListener` shell (`macos/`).
- **Web / PWA** (`web/dist/`) installable offline on any modern desktop or mobile browser.

---

## 1. Environment Setup

Every script sources [`scripts/env.sh`](../scripts/env.sh), which puts the local portable Node.js 24, `pnpm`, Azul Zulu JDK 17, Android SDK 35, Poppler (`pdftotext`), and compatible `MacOSX26.5.sdk` on `PATH` without mutating any global environment:

```bash
source scripts/env.sh
```

> **macOS Swift SDK Note**: On macOS hosts with Command Line Tools Swift 6.3.3, `MacOSX27.0.sdk` breaks Swift module compilation. `scripts/env.sh` and `scripts/build-macos.sh` automatically select `/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk`.

---

## 2. Web Core Development, Testing & Brand Icon Regeneration

```bash
source scripts/env.sh
cd web
pnpm install --frozen-lockfile
pnpm dev          # local dev server
pnpm typecheck    # TypeScript strict check
pnpm test         # Vitest unit tests (core, scheduler, cv, pdf, ai, archive, review, vault)
pnpm build        # production bundle -> web/dist/
```

### Regenerating v2.0 Brand Icons (`brand/*.svg` → Web, Android, macOS)

All production icons rasterize directly from master vector SVGs in `brand/` via headless Chrome (2048px Skia + Lanczos downsample):

```bash
# Regenerate Web/PWA/Play Store + Android mipmaps & VectorDrawable adaptive XMLs
python3 scripts/generate-icons.py

# Targeted modes:
python3 scripts/generate-icons.py --web-only
python3 scripts/generate-icons.py --android-only
python3 scripts/generate-icons.py --macos-only --macos-iconset /tmp/AppIcon.iconset
python3 scripts/generate-icons.py --preview   # renders brand/icon-mask-preview.png
```

---

## 3. Building Android v2.0.0 (Debug APK, R8 Release APK & Google Play `.aab`)

### 3.1 Local Build (Debug + Release APK + AAB)

```bash
./scripts/build-android.sh
# Reuse an existing Vite build:
./scripts/build-android.sh --prebuilt /path/to/web-dist
# Force icon regeneration before packaging:
./scripts/build-android.sh --refresh-icons
```

What `build-android.sh` does:
1. Ensures Android mipmaps and Material You adaptive `VectorDrawable` XMLs (`ic_launcher_{background,foreground,monochrome}.xml`) exist.
2. Builds `web/dist/` via `pnpm build` (or reuses `--prebuilt <dir>`) and copies it into `android/app/src/main/assets/www/` (served on `https://appassets.androidplatform.net/` via `WebViewAssetLoader`).
3. Writes `android/local.properties` pointing read-only to `$ANDROID_SDK_ROOT`.
4. Runs `./gradlew --no-daemon :app:assembleDebug :app:assembleRelease :app:bundleRelease` (Gradle `8.13`, AGP `8.13.2`, Kotlin `2.1.20`, `compileSdk 35`, `minSdk 26`, `targetSdk 35`, `versionCode = 2`, `versionName = "2.0.0"`).
   - Release builds enable **R8 code minification & resource shrinking** (`isMinifyEnabled = true`, `isShrinkResources = true`) with [`android/app/proguard-rules.pro`](../android/app/proguard-rules.pro) preserving `NativeBridge` `@JavascriptInterface` methods and `androidx.webkit`.
5. Copies artifacts to `dist/`:
   - `dist/Questmark-Android-debug.apk`
   - `dist/Questmark-Android.apk` (minified R8 release APK)
   - `dist/Questmark-Android.aab` (Google Play Store App Bundle)
6. Verifies `applicationId = com.questmark.app`, `versionName = 2.0.0`, `versionCode = 2` via `apkanalyzer`, APK signatures via `apksigner verify`, and AAB structure (`BundleConfig.pb`, `base/manifest/AndroidManifest.xml`, `base/dex/classes.dex`) via `jar tf`.

### 3.2 Native Android v2.0 Capabilities Included
- **Branded Splash Screen (API 26–35)**: `#F6F5F1` (light) / `#111315` (dark) launch background (`res/drawable/splash_background.xml`, `res/values*/themes.xml`) with centered Questmark emblem (`ic_splash_emblem.xml` & Android 12+ `ic_splash_icon_v31.xml`) and smooth fade into WebView with zero blank white flash.
- **OS Share Target (`ACTION_SEND` / `ACTION_SEND_MULTIPLE`)**: Students can share single or multiple images (`image/*`) or PDFs (`application/pdf`) directly from WhatsApp, Telegram, Gallery, or Files into Questmark (`MainActivity.kt` reads content URIs off the main thread with a 25 MB per-file safety cap, queues cold-start shares until `onPageFinished`, and dispatches into `window.__qmNative.dispatchShare(items)`).
- **Feynman Voice Notes Microphone Permission**: Declares `RECORD_AUDIO` (`android.hardware.microphone` `required="false"`) and handles WebView `PermissionRequest.RESOURCE_AUDIO_CAPTURE` runtime permission grants in `QmWebChromeClient.kt`.

### 3.3 Creating a Google Play Upload Keystore & Signing a Play Store Release

Generate a dedicated RSA-4096 PKCS12 upload keystore **outside** the git repository (`~/.questmark-keys/questmark-upload.jks`):

```bash
./scripts/create-release-keystore.sh
```

The script refuses to write inside the repository, sets strict `600` file permissions, and prints the SHA-1 / SHA-256 fingerprints for Google Play Console (**App Integrity**). Then build a Play-signed `.aab` & `.apk`:

```bash
export QM_KEYSTORE_PATH="$HOME/.questmark-keys/questmark-upload.jks"
export QM_KEY_ALIAS="questmark-upload"
export QM_KEYSTORE_PASS="<your-keystore-password>"
export QM_KEY_PASS="<your-key-password>"
./scripts/build-android.sh
```

Without `QM_KEYSTORE_PATH`, local release builds automatically fall back to `~/.android/debug.keystore`. If `QM_KEYSTORE_PATH` is set to a nonexistent path, Gradle fails fast so a Play release is never silently signed with a debug key.

### 3.4 Android Emulator Smoke Test

```bash
./scripts/android-smoke.sh
```

Boots AVD `VrelioQA35` (unless a device is already connected), installs `dist/Questmark-Android-debug.apk`, launches `com.questmark.app/.MainActivity`, asserts zero `FATAL EXCEPTION` in `logcat`, and captures `dist/shots/android-home.png`.

---

## 4. Building macOS v2.0.0 Desktop App & DMG Installer

### 4.1 Build `.app` (and optionally `.dmg`)

```bash
./scripts/build-macos.sh
# Or build both Questmark.app and Questmark-macOS.dmg in one command:
./scripts/build-macos.sh --dmg
# Or reuse an existing web build:
./scripts/build-macos.sh --prebuilt /path/to/web-dist --dmg
```

### 4.2 Build Compressed `.dmg` Standalone

```bash
./scripts/build-macos-dmg.sh
# Or rebuild Questmark.app first:
./scripts/build-macos-dmg.sh --build
```

What the macOS pipeline does:
1. Builds `web/dist/` (or reuses `--prebuilt <dir>`).
2. Generates the Apple HIG squircle `AppIcon.icns` via `python3 scripts/generate-icons.py --macos-only --macos-iconset ...` + `iconutil`.
3. Renders `Contents/Info.plist` with `CFBundleShortVersionString = 2.0.0`, `CFBundleVersion = 2`, `NSCameraUsageDescription`, and `NSMicrophoneUsageDescription`.
4. Compiles `macos/{LocalServer,Bridge,QuestmarkApp}.swift` with `swiftc -O -sdk "$MACOS_SDK" -target arm64-apple-macosx14.0 -parse-as-library` (no Xcode required), including native Turkish menu shortcuts:
   - **Yeni Soru** (`⌘N`), **Belge Tara** (`⌘⇧N`), **PDF'den Kırp** (`⌘⇧I`)
   - **Yedekle** (`⌘E`), **İçe Aktar** (`⌘I`)
   - **Tekrar Başla** (`⌘R`), **Soru Kasası** (`⌘2`), **Kitap Atölyesi** (`⌘3`)
   - **ÖSYM Mini Deneme** (`⌘⇧D`), **Altın Kurallar** (`⌘⇧K`), **Müfredat Haritası** (`⌘⇧M`)
   - Standard macOS **Questmark'ı Gizle** (`⌘H`) preserved untouched.
5. Embeds `web/dist/` into `dist/Questmark.app/Contents/Resources/www/` (served over loopback `http://127.0.0.1:47831` so IndexedDB persists reliably across launches).
6. Ad-hoc signs with `codesign --force --deep --sign -` and verifies with `codesign --verify --deep --strict`.
7. `build-macos-dmg.sh` packages `Questmark.app` + `/Applications` symlink into compressed `dist/Questmark-macOS.dmg` (`UDZO`, zlib level 9) and verifies integrity with `hdiutil verify`.

### 4.3 macOS Desktop Smoke Test

```bash
./scripts/macos-smoke.sh
```

Verifies code signature, runs `Questmark.app` in `--smoke` mode (asserts `#root` renders and `window.webkit.messageHandlers.questmarkNative` is attached, writes `dist/smoke-macos.json` and `dist/shots/macos-home.png`), and verifies IndexedDB persistence across two consecutive launches via `--smoke-seed`.

---

## 5. Offline Two-Way Sync (Android ⇄ Desktop via `.qmark` v2)

Questmark has zero cloud lock-in. Sync between phone and computer using portable `.qmark` archives (`appVersion: 2.0.0`, `schemaVersion: 2`):
1. On **Android**: open **Ayarlar → Yedekleme & Aktarım (.qmark)** → tap **Paylaş / Gönder** and transfer the `.qmark` file via Quick Share, Telegram Saved Messages, Google Drive, or USB.
2. On **macOS / Desktop**: open **Ayarlar → Yedekleme & Aktarım** (or press `⌘I`), select or drag-drop the `.qmark` file, review the preview summary, and choose **Birleştir (Önerilen)**.
3. **v2 Archive Coverage & Backwards Compatibility**:
   - Includes `data/miniExams.json` (ÖSYM Mini Deneme history, merged via deterministic LWW `updatedAt` + `deletedAt` tombstones) in `full` and `compact` presets.
   - Includes Feynman voice note `'audio'` blobs referenced by `question.audioNoteId` across `full`, `compact`, **and** `questions_only` presets (SHA-256 content-addressed deduplication & ID remapping).
   - Legacy **v1.0.0** `.qmark` backups without `data/miniExams.json` import cleanly (`miniExams = []`).
   - AI API keys are **excluded** from `.qmark` backups by default unless explicitly opted in.
