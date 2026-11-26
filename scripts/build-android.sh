#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=env.sh
source "$SCRIPT_DIR/env.sh"

PREBUILT_WEB=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --prebuilt)
      PREBUILT_WEB="$2"
      shift 2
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

if [[ ! -f "$QM_ROOT/web/public/icons/icon-1024.png" ]] || [[ ! -f "$ANDROID_DIR/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png" ]]; then
  echo "==> Generating Questmark icons..."
  python3 "$QM_ROOT/scripts/generate-icons.py" --root "$QM_ROOT"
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

echo "==> Writing android/local.properties (read-only SDK reference)..."
printf 'sdk.dir=%s\n' "$ANDROID_SDK_ROOT" > "$ANDROID_DIR/local.properties"

echo "==> Building Android Debug & Release APKs via Gradle..."
(
  cd "$ANDROID_DIR"
  ./gradlew --no-daemon :app:assembleDebug :app:assembleRelease
)

DEBUG_APK="$ANDROID_DIR/app/build/outputs/apk/debug/app-debug.apk"
RELEASE_APK="$ANDROID_DIR/app/build/outputs/apk/release/app-release.apk"

cp "$DEBUG_APK" "$DIST_DIR/Questmark-Android-debug.apk"
cp "$RELEASE_APK" "$DIST_DIR/Questmark-Android.apk"

echo "==> Verifying APK manifests via apkanalyzer..."
DEBUG_APP_ID="$(apkanalyzer manifest application-id "$DIST_DIR/Questmark-Android-debug.apk")"
RELEASE_APP_ID="$(apkanalyzer manifest application-id "$DIST_DIR/Questmark-Android.apk")"

echo "  Debug APK:   $DIST_DIR/Questmark-Android-debug.apk ($(du -h "$DIST_DIR/Questmark-Android-debug.apk" | awk '{print $1}')) [applicationId=$DEBUG_APP_ID]"
echo "  Release APK: $DIST_DIR/Questmark-Android.apk ($(du -h "$DIST_DIR/Questmark-Android.apk" | awk '{print $1}')) [applicationId=$RELEASE_APP_ID]"

if [[ "$DEBUG_APP_ID" != "com.questmark.app" ]] || [[ "$RELEASE_APP_ID" != "com.questmark.app" ]]; then
  echo "ERROR: Unexpected applicationId!" >&2
  exit 1
fi

echo "==> Android build succeeded."
