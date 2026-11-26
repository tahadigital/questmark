# Building & Packaging Questmark

Questmark is built from a single TypeScript + React + Vite web core (`web/`), packaged into:
- **Android APK** (`dist/Questmark-Android.apk` & `dist/Questmark-Android-debug.apk`) via a lean native Kotlin WebView shell (`android/`).
- **macOS Desktop App** (`dist/Questmark.app`) via a native Swift `WKWebView` + loopback `NWListener` shell (`macos/`).
- **Web / PWA** (`web/dist/`) installable offline on any modern desktop or mobile browser.

---

## 1. Environment Setup

Every script sources [`scripts/env.sh`](../scripts/env.sh), which puts the local portable Node.js 24, `pnpm`, Azul Zulu JDK 17, Android SDK 35, and compatible `MacOSX26.5.sdk` on `PATH` without mutating any global environment:

```bash
source scripts/env.sh
```

> **macOS Swift SDK Note**: On macOS hosts with Command Line Tools Swift 6.3.3, `MacOSX27.0.sdk` breaks Swift module compilation. `scripts/env.sh` and `scripts/build-macos.sh` automatically select `/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk`.

---

## 2. Web Core Development & Testing

```bash
source scripts/env.sh
cd web
pnpm install --frozen-lockfile
pnpm dev          # local dev server
pnpm typecheck    # TypeScript strict check
pnpm test         # Vitest unit tests (core, scheduler, cv, pdf, ai, archive, vault)
pnpm build        # production bundle -> web/dist/
```

Regenerating icons (PWA, Android adaptive/legacy mipmaps, macOS `.iconset`):

```bash
python3 scripts/generate-icons.py
```

---

## 3. Building the Android APK

```bash
./scripts/build-android.sh
```

What it does:
1. Builds `web/dist/` via `pnpm build` (or pass `--prebuilt <dir>` to reuse an existing web build).
2. Copies `web/dist/` into `android/app/src/main/assets/www/` (served on `https://appassets.androidplatform.net/` via `WebViewAssetLoader`).
3. Writes `android/local.properties` pointing read-only to `$ANDROID_SDK_ROOT`.
4. Runs `./gradlew --no-daemon :app:assembleDebug :app:assembleRelease` using Gradle `8.13`, AGP `8.13.2`, Kotlin `2.1.20`, `compileSdk 35`, `minSdk 26`, `targetSdk 35`.
5. Copies signed APKs to:
   - `dist/Questmark-Android-debug.apk`
   - `dist/Questmark-Android.apk` (release build signed with `~/.android/debug.keystore` by default, or custom keystore via `QM_KEYSTORE_PATH`, `QM_KEYSTORE_PASS`, `QM_KEY_ALIAS`, `QM_KEY_PASS`).
6. Verifies `applicationId = com.questmark.app` with `apkanalyzer`.

### Android Emulator Smoke Test

```bash
./scripts/android-smoke.sh
```

Boots AVD `VrelioQA35` (unless a device is already connected), installs `dist/Questmark-Android-debug.apk`, launches `com.questmark.app/.MainActivity`, asserts zero `FATAL EXCEPTION` in `logcat`, and captures `dist/shots/android-home.png`.

---

## 4. Building the macOS Desktop App

```bash
./scripts/build-macos.sh
# Optional DMG installer:
./scripts/build-macos.sh --dmg
```

What it does:
1. Builds `web/dist/` (or reuses `--prebuilt <dir>`).
2. Generates `AppIcon.icns` via `scripts/generate-icons.py` + `iconutil`.
3. Compiles `macos/{LocalServer,Bridge,QuestmarkApp}.swift` with `swiftc -O -sdk "$MACOS_SDK" -target arm64-apple-macosx14.0 -parse-as-library` (no Xcode required).
4. Embeds `web/dist/` into `dist/Questmark.app/Contents/Resources/www/` (served over loopback `http://127.0.0.1:47831` so IndexedDB persists reliably across launches).
5. Ad-hoc signs with `codesign --force --deep --sign -` and verifies with `codesign --verify --deep --strict`.

### macOS Desktop Smoke Test

```bash
./scripts/macos-smoke.sh
```

Verifies code signature, runs `Questmark.app` in `--smoke` mode (asserts `#root` renders and `window.webkit.messageHandlers.questmarkNative` is attached, writes `dist/smoke-macos.json` and `dist/shots/macos-home.png`), and verifies IndexedDB persistence across two consecutive launches via `--smoke-seed`.

---

## 5. Offline Two-Way Sync (Android ⇄ Desktop via `.qmark`)

Questmark has zero cloud lock-in. Sync between phone and computer using portable `.qmark` archives:
1. On **Android**: open **Ayarlar → Yedekleme & Aktarım (.qmark)** → tap **Paylaş / Gönder** and transfer the `.qmark` file via Quick Share, Telegram Saved Messages, Google Drive, or USB.
2. On **macOS / Desktop**: open **Ayarlar → Yedekleme & Aktarım** (or press `⌘I`), select or drag-drop the `.qmark` file, review the preview summary, and choose **Birleştir (Önerilen)**.
3. Merging uses deterministic Last-Writer-Wins (`updatedAt`) with tombstones (`deletedAt`) and SHA-256 content-addressed media deduplication — importing the same archive multiple times is strictly idempotent.
4. AI API keys are **excluded** from `.qmark` backups by default unless explicitly opted in.
