#!/usr/bin/env bash
if [[ -n "${BASH_SOURCE[0]:-}" ]]; then
  QM_SOURCE="${BASH_SOURCE[0]}"
elif [[ -n "${ZSH_VERSION:-}" ]]; then
  QM_SOURCE="${(%):-%x}"
else
  QM_SOURCE="$0"
fi
QM_SCRIPT_DIR="$(cd "$(dirname "$QM_SOURCE")" && pwd)"
export QM_ROOT="${QM_ROOT:-$(cd "$QM_SCRIPT_DIR/.." && pwd)}"

if [[ -d "/Users/tahay/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin" ]]; then
  export NODE_HOME="${NODE_HOME:-/Users/tahay/.cache/codex-runtimes/codex-primary-runtime/dependencies/node}"
  export PATH="$NODE_HOME/bin:$PATH"
fi

if [[ -d "$QM_ROOT/scripts/bin" ]]; then
  export PATH="$QM_ROOT/scripts/bin:$PATH"
fi

if [[ -z "${JAVA_HOME:-}" && -d "/Users/tahay/Documents/projelerim/LinkmyMac/.tools/jdk/Contents/Home" ]]; then
  export JAVA_HOME="/Users/tahay/Documents/projelerim/LinkmyMac/.tools/jdk/Contents/Home"
fi
if [[ -n "${JAVA_HOME:-}" && -d "$JAVA_HOME/bin" ]]; then
  export PATH="$JAVA_HOME/bin:$PATH"
fi

if [[ -z "${ANDROID_SDK_ROOT:-}" ]]; then
  if [[ -n "${ANDROID_HOME:-}" && -d "$ANDROID_HOME" ]]; then
    export ANDROID_SDK_ROOT="$ANDROID_HOME"
  elif [[ -d "/Users/tahay/Documents/projelerim/LinkmyMac/.tools/android-sdk" ]]; then
    export ANDROID_SDK_ROOT="/Users/tahay/Documents/projelerim/LinkmyMac/.tools/android-sdk"
  fi
fi
if [[ -n "${ANDROID_SDK_ROOT:-}" ]]; then
  export ANDROID_HOME="$ANDROID_SDK_ROOT"
  export ANDROID_EMULATOR="$ANDROID_SDK_ROOT/emulator/emulator"
  export PATH="$ANDROID_SDK_ROOT/platform-tools:$ANDROID_SDK_ROOT/cmdline-tools/latest/bin:$PATH"
fi

if [[ -z "${MACOS_SDK:-}" && -d "/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk" ]]; then
  export MACOS_SDK="/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk"
fi

if [[ -z "${POPPLER:-}" && -d "/Users/tahay/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/poppler" ]]; then
  export POPPLER="/Users/tahay/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/poppler"
fi

export PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD="${PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD:-1}"
