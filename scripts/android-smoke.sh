#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=env.sh
source "$SCRIPT_DIR/env.sh"

AVD_NAME="${QM_AVD_NAME:-VrelioQA35}"
APK_PATH="${1:-$QM_ROOT/dist/Questmark-Android.apk}"
SHOT_PATH="${2:-$QM_ROOT/dist/shots/android-home.png}"
SHORTCUT_SHOT_PATH="${3:-}"
LOGCAT_PATH="/tmp/qm-android-smoke-logcat.txt"

if [[ ! -f "$APK_PATH" ]]; then
  echo "ERROR: APK not found at $APK_PATH. Run scripts/build-android.sh first." >&2
  exit 1
fi

mkdir -p "$(dirname "$SHOT_PATH")"

STARTED_EMULATOR=0
EMU_PID=""
cleanup() {
  if [[ "$STARTED_EMULATOR" -eq 1 ]]; then
    echo "==> Stopping smoke emulator..."
    adb emu kill >/dev/null 2>&1 || true
    if [[ -n "$EMU_PID" ]]; then
      kill "$EMU_PID" >/dev/null 2>&1 || true
    fi
  fi
}
trap cleanup EXIT

ONLINE_COUNT="$(adb devices | awk 'NR>1 && $2=="device" {c++} END {print c+0}')"
if [[ "$ONLINE_COUNT" -eq 0 ]]; then
  echo "==> Booting Android emulator AVD '$AVD_NAME'..."
  "$ANDROID_EMULATOR" -avd "$AVD_NAME" -no-snapshot -no-audio -no-boot-anim -gpu swiftshader_indirect >/tmp/qm-emulator.log 2>&1 &
  EMU_PID=$!
  STARTED_EMULATOR=1

  adb wait-for-device
  echo "==> Waiting for Android boot completion..."
  BOOTED=0
  for _ in $(seq 1 90); do
    if [[ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == "1" ]]; then
      BOOTED=1
      break
    fi
    sleep 2
  done
  if [[ "$BOOTED" -ne 1 ]]; then
    echo "ERROR: Emulator did not finish booting in time." >&2
    exit 1
  fi
  sleep 3
fi

echo "==> Installing $APK_PATH..."
adb logcat -c
adb install -r "$APK_PATH" || { adb uninstall com.questmark.app >/dev/null 2>&1 || true; adb install "$APK_PATH"; }

echo "==> Unlocking emulator display & launching com.questmark.app/.MainActivity..."
adb shell input keyevent KEYCODE_WAKEUP >/dev/null 2>&1 || true
adb shell wm dismiss-keyguard >/dev/null 2>&1 || true
adb shell am start -W -n com.questmark.app/.MainActivity
sleep 8

APP_PID="$(adb shell pidof com.questmark.app 2>/dev/null | tr -d '\r' || true)"
if [[ -z "$APP_PID" ]]; then
  adb logcat -d > "$LOGCAT_PATH" || true
  echo "ERROR: com.questmark.app is not running after launch! See $LOGCAT_PATH" >&2
  grep -E "FATAL EXCEPTION|AndroidRuntime" "$LOGCAT_PATH" | tail -n 40 >&2 || true
  exit 1
fi

adb logcat -d > "$LOGCAT_PATH"
if grep -q "FATAL EXCEPTION" "$LOGCAT_PATH"; then
  echo "ERROR: FATAL EXCEPTION detected in logcat!" >&2
  grep -A 25 "FATAL EXCEPTION" "$LOGCAT_PATH" >&2
  exit 1
fi

echo "==> Capturing home screenshot to $SHOT_PATH..."
adb exec-out screencap -p > "$SHOT_PATH"
SHOT_SIZE="$(wc -c < "$SHOT_PATH" | tr -d ' ')"
if [[ "$SHOT_SIZE" -lt 10000 ]]; then
  echo "ERROR: Screenshot looks empty/corrupt ($SHOT_SIZE bytes)" >&2
  exit 1
fi

echo "==> Verifying registered launcher static shortcuts..."
SHORTCUT_DUMP="$(adb shell dumpsys shortcut 2>/dev/null | grep -E "shortcut_(review|capture|play|tools)" || true)"
for sid in shortcut_review shortcut_capture shortcut_play shortcut_tools; do
  if ! printf '%s\n' "$SHORTCUT_DUMP" | grep -q "$sid"; then
    echo "ERROR: Static launcher shortcut '$sid' not registered in ShortcutManager!" >&2
    exit 1
  fi
done
echo "  All 4 static launcher shortcuts verified in Android ShortcutManager."

echo "==> Testing launcher shortcut deep-link intent (#/tools)..."
adb shell "am start -W -n com.questmark.app/.MainActivity -a com.questmark.app.ACTION_OPEN_ROUTE --es com.questmark.app.EXTRA_ROUTE '#/tools'"
sleep 4

APP_PID_AFTER="$(adb shell pidof com.questmark.app 2>/dev/null | tr -d '\r' || true)"
if [[ -z "$APP_PID_AFTER" ]]; then
  adb logcat -d > "$LOGCAT_PATH" || true
  echo "ERROR: com.questmark.app crashed after shortcut deep-link intent! See $LOGCAT_PATH" >&2
  grep -E "FATAL EXCEPTION|AndroidRuntime" "$LOGCAT_PATH" | tail -n 40 >&2 || true
  exit 1
fi

adb logcat -d > "$LOGCAT_PATH"
if grep -q "FATAL EXCEPTION" "$LOGCAT_PATH"; then
  echo "ERROR: FATAL EXCEPTION detected in logcat after shortcut deep-link!" >&2
  grep -A 25 "FATAL EXCEPTION" "$LOGCAT_PATH" >&2
  exit 1
fi

if [[ -n "$SHORTCUT_SHOT_PATH" ]]; then
  mkdir -p "$(dirname "$SHORTCUT_SHOT_PATH")"
  echo "==> Capturing shortcut deep-link screenshot to $SHORTCUT_SHOT_PATH..."
  adb exec-out screencap -p > "$SHORTCUT_SHOT_PATH"
fi

echo "==> Android smoke test PASSED (pid=$APP_PID_AFTER, zero FATAL EXCEPTION, shortcut deep-link OK, screenshot=${SHOT_SIZE}B at $SHOT_PATH)."
