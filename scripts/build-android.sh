#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=env.sh
source "$SCRIPT_DIR/env.sh"

PREBUILT_WEB=""
REFRESH_ICONS=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --prebuilt)
      PREBUILT_WEB="$2"
      shift 2
      ;;
    --refresh-icons)
      REFRESH_ICONS=1
      shift
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

DIST_DIR="$QM_ROOT/dist"
ANDROID_DIR="$QM_ROOT/android"
ASSETS_WWW="$ANDROID_DIR/app/src/main/assets/www"

mkdir -p "$DIST_DIR"

if [[ "$REFRESH_ICONS" -eq 1 ]] \
  || [[ ! -f "$ANDROID_DIR/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png" ]] \
  || [[ ! -f "$ANDROID_DIR/app/src/main/res/drawable/ic_launcher_monochrome.xml" ]]; then
  echo "==> Generating Questmark Android adaptive icons & mipmaps..."
  python3 "$QM_ROOT/scripts/generate-icons.py" --root "$QM_ROOT" --android-only
fi

if [[ -n "$PREBUILT_WEB" ]]; then
  if [[ ! -f "$PREBUILT_WEB/index.html" ]]; then
    echo "ERROR: Prebuilt web directory missing index.html: $PREBUILT_WEB" >&2
    exit 1
  fi
  WEB_OUT="$PREBUILT_WEB"
  echo "==> Using prebuilt web bundle: $WEB_OUT"
else
  echo "==> Building Questmark web bundle..."
  (
    cd "$QM_ROOT/web"
    pnpm install --frozen-lockfile
    pnpm build
  )
  WEB_OUT="$QM_ROOT/web/dist"
fi

echo "==> Syncing web assets into android/app/src/main/assets/www..."
rm -rf "$ASSETS_WWW"
mkdir -p "$(dirname "$ASSETS_WWW")"
cp -R "$WEB_OUT" "$ASSETS_WWW"

if [[ -z "${ANDROID_SDK_ROOT:-}" || ! -d "$ANDROID_SDK_ROOT" ]]; then
  echo "ERROR: ANDROID_SDK_ROOT is not set or does not exist." >&2
  exit 1
fi

echo "==> Writing android/local.properties (read-only SDK reference)..."
printf 'sdk.dir=%s\n' "$ANDROID_SDK_ROOT" > "$ANDROID_DIR/local.properties"

# Normalize empty signing env vars (e.g. unset GitHub Actions secrets exported as "")
# so Gradle's `System.getenv(...) ?: "android"` fallback receives null instead of "".
[[ -z "${QM_KEYSTORE_PATH:-}" ]] && unset QM_KEYSTORE_PATH
[[ -z "${QM_KEYSTORE_PASS:-}" ]] && unset QM_KEYSTORE_PASS
[[ -z "${QM_KEY_ALIAS:-}" ]] && unset QM_KEY_ALIAS
[[ -z "${QM_KEY_PASS:-}" ]] && unset QM_KEY_PASS

if [[ -n "${QM_KEYSTORE_PATH:-}" ]]; then
  echo "==> Release signing: custom keystore ($QM_KEYSTORE_PATH, alias=${QM_KEY_ALIAS:-unset})"
else
  DEFAULT_DEBUG_KEYSTORE="${HOME}/.android/debug.keystore"
  if [[ ! -f "$DEFAULT_DEBUG_KEYSTORE" ]]; then
    echo "==> Generating fallback debug keystore at $DEFAULT_DEBUG_KEYSTORE..."
    mkdir -p "$(dirname "$DEFAULT_DEBUG_KEYSTORE")"
    keytool -genkeypair -noprompt \
      -keystore "$DEFAULT_DEBUG_KEYSTORE" \
      -storepass android \
      -alias androiddebugkey \
      -keypass android \
      -keyalg RSA \
      -keysize 2048 \
      -validity 10000 \
      -dname "CN=Android Debug,O=Android,C=US"
  fi
  echo "==> Release signing: local fallback ($DEFAULT_DEBUG_KEYSTORE)"
fi

echo "==> Building Android Debug APK, Release APK (R8), and Google Play AAB via Gradle..."
(
  cd "$ANDROID_DIR"
  ./gradlew --no-daemon :app:assembleDebug :app:assembleRelease :app:bundleRelease
)

DEBUG_APK="$ANDROID_DIR/app/build/outputs/apk/debug/app-debug.apk"
RELEASE_APK="$ANDROID_DIR/app/build/outputs/apk/release/app-release.apk"
RELEASE_AAB="$ANDROID_DIR/app/build/outputs/bundle/release/app-release.aab"

cp "$DEBUG_APK" "$DIST_DIR/Questmark-Android-debug.apk"
cp "$RELEASE_APK" "$DIST_DIR/Questmark-Android.apk"
cp "$RELEASE_AAB" "$DIST_DIR/Questmark-Android.aab"

echo "==> Verifying APK manifests via apkanalyzer..."
APKANALYZER="$(command -v apkanalyzer || true)"
if [[ -z "$APKANALYZER" && -d "$ANDROID_SDK_ROOT/cmdline-tools" ]]; then
  APKANALYZER="$(find "$ANDROID_SDK_ROOT/cmdline-tools" -maxdepth 3 -type f -name apkanalyzer 2>/dev/null | sort -V | tail -n 1 || true)"
fi
if [[ -z "$APKANALYZER" || ! -x "$APKANALYZER" ]]; then
  echo "ERROR: apkanalyzer not found in PATH or $ANDROID_SDK_ROOT/cmdline-tools." >&2
  exit 1
fi

DEBUG_APP_ID="$("$APKANALYZER" manifest application-id "$DIST_DIR/Questmark-Android-debug.apk")"
RELEASE_APP_ID="$("$APKANALYZER" manifest application-id "$DIST_DIR/Questmark-Android.apk")"
RELEASE_VER_NAME="$("$APKANALYZER" manifest version-name "$DIST_DIR/Questmark-Android.apk")"
RELEASE_VER_CODE="$("$APKANALYZER" manifest version-code "$DIST_DIR/Questmark-Android.apk")"

echo "  Debug APK:   $DIST_DIR/Questmark-Android-debug.apk ($(du -h "$DIST_DIR/Questmark-Android-debug.apk" | awk '{print $1}')) [applicationId=$DEBUG_APP_ID]"
echo "  Release APK: $DIST_DIR/Questmark-Android.apk ($(du -h "$DIST_DIR/Questmark-Android.apk" | awk '{print $1}')) [applicationId=$RELEASE_APP_ID, v${RELEASE_VER_NAME} (${RELEASE_VER_CODE})]"
echo "  Release AAB: $DIST_DIR/Questmark-Android.aab ($(du -h "$DIST_DIR/Questmark-Android.aab" | awk '{print $1}'))"

if [[ "$DEBUG_APP_ID" != "com.questmark.app" ]] || [[ "$RELEASE_APP_ID" != "com.questmark.app" ]]; then
  echo "ERROR: Unexpected applicationId!" >&2
  exit 1
fi

RELEASE_MANIFEST="$("$APKANALYZER" manifest print "$DIST_DIR/Questmark-Android.apk")"
if ! printf '%s\n' "$RELEASE_MANIFEST" | grep -q 'android:usesCleartextTraffic="false"'; then
  echo "ERROR: Release manifest missing android:usesCleartextTraffic=\"false\"!" >&2
  exit 1
fi
if ! printf '%s\n' "$RELEASE_MANIFEST" | grep -q 'android:allowBackup="false"'; then
  echo "ERROR: Release manifest missing android:allowBackup=\"false\"!" >&2
  exit 1
fi
if ! printf '%s\n' "$RELEASE_MANIFEST" | grep -q 'android:name="android.app.shortcuts"'; then
  echo "ERROR: Release manifest missing android.app.shortcuts metadata!" >&2
  exit 1
fi
if printf '%s\n' "$RELEASE_MANIFEST" | grep -q 'android:debuggable="true"'; then
  echo "ERROR: Release APK MUST NOT be debuggable!" >&2
  exit 1
fi

APKSIGNER="$(find "$ANDROID_SDK_ROOT/build-tools" -maxdepth 2 -name apksigner 2>/dev/null | sort -V | tail -n 1 || true)"
if [[ -n "$APKSIGNER" && -x "$APKSIGNER" ]]; then
  echo "==> Verifying APK signatures via apksigner..."
  APKSIGNER_CERTS="$("$APKSIGNER" verify --print-certs "$DIST_DIR/Questmark-Android.apk")"
  printf '%s\n' "$APKSIGNER_CERTS" | head -n 6 || true
  "$APKSIGNER" verify "$DIST_DIR/Questmark-Android-debug.apk"
fi

echo "==> Verifying Google Play AAB archive structure via jar..."
AAB_LIST="$(jar tf "$DIST_DIR/Questmark-Android.aab")"
for required in "BundleConfig.pb" "base/manifest/AndroidManifest.xml" "base/dex/classes.dex"; do
  if ! printf '%s\n' "$AAB_LIST" | grep -qx "$required"; then
    echo "ERROR: AAB missing required entry: $required" >&2
    exit 1
  fi
done

echo "==> Android v${RELEASE_VER_NAME} (${RELEASE_VER_CODE}) APK + Play Store AAB build succeeded."
