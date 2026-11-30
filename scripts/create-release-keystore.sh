#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=env.sh
source "$SCRIPT_DIR/env.sh"

KEYSTORE_PATH="${QM_KEYSTORE_PATH:-$HOME/.questmark-keys/questmark-upload.jks}"
KEY_ALIAS="${QM_KEY_ALIAS:-questmark-upload}"
DNAME="${QM_KEY_DNAME:-CN=Questmark, OU=Mobile, O=Questmark, L=Istanbul, C=TR}"
VALIDITY_DAYS="${QM_KEY_VALIDITY_DAYS:-10000}"
FORCE=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --path)
      KEYSTORE_PATH="$2"
      shift 2
      ;;
    --alias)
      KEY_ALIAS="$2"
      shift 2
      ;;
    --force)
      FORCE=1
      shift
      ;;
    -h|--help)
      cat <<EOF
Usage: $(basename "$0") [--path <keystore.jks>] [--alias <alias>] [--force]

Generates a Play Store Upload Keystore (PKCS12/JKS, RSA-4096) outside the git repo
at ~/.questmark-keys/questmark-upload.jks by default, then prints the exact export
env vars and SHA-256 certificate fingerprint for Google Play Console.

Optional non-interactive env vars:
  QM_KEYSTORE_PATH   Output keystore path (default: \$HOME/.questmark-keys/questmark-upload.jks)
  QM_KEY_ALIAS       Key alias (default: questmark-upload)
  QM_KEYSTORE_PASS   Keystore password (prompted securely if unset)
  QM_KEY_PASS        Key password (defaults to QM_KEYSTORE_PASS)
  QM_KEY_DNAME       Distinguished Name (default: $DNAME)
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

# Ensure keystore is never accidentally created inside the Questmark git repository
ABS_DIR="$(mkdir -p "$(dirname "$KEYSTORE_PATH")" && cd "$(dirname "$KEYSTORE_PATH")" && pwd)"
ABS_KEYSTORE="$ABS_DIR/$(basename "$KEYSTORE_PATH")"
if [[ "$ABS_KEYSTORE" == "$QM_ROOT"* ]]; then
  echo "ERROR: Refusing to create release keystore inside git repository ($QM_ROOT)." >&2
  echo "Store upload keys outside the repo, e.g. \$HOME/.questmark-keys/questmark-upload.jks" >&2
  exit 1
fi

if [[ -f "$ABS_KEYSTORE" ]]; then
  if [[ "$FORCE" -ne 1 ]]; then
    echo "ERROR: Keystore already exists at $ABS_KEYSTORE." >&2
    echo "Pass --force to overwrite (WARNING: losing a Play Store upload key requires a Play Console key reset)." >&2
    exit 1
  fi
  rm -f "$ABS_KEYSTORE"
fi

STORE_PASS="${QM_KEYSTORE_PASS:-}"
if [[ -z "$STORE_PASS" ]]; then
  read -r -s -p "Keystore password (min 6 chars): " STORE_PASS
  echo ""
  read -r -s -p "Confirm keystore password: " STORE_PASS_CONFIRM
  echo ""
  if [[ "$STORE_PASS" != "$STORE_PASS_CONFIRM" ]]; then
    echo "ERROR: Passwords do not match." >&2
    exit 1
  fi
fi

if [[ "${#STORE_PASS}" -lt 6 ]]; then
  echo "ERROR: Keystore password must be at least 6 characters." >&2
  exit 1
fi

KEY_PASS="${QM_KEY_PASS:-$STORE_PASS}"

chmod 700 "$ABS_DIR"

echo "==> Generating Questmark Play Store upload keystore (RSA 4096, PKCS12)..."
keytool -genkeypair \
  -v \
  -storetype PKCS12 \
  -keystore "$ABS_KEYSTORE" \
  -storepass "$STORE_PASS" \
  -alias "$KEY_ALIAS" \
  -keypass "$KEY_PASS" \
  -keyalg RSA \
  -keysize 4096 \
  -validity "$VALIDITY_DAYS" \
  -dname "$DNAME"

chmod 600 "$ABS_KEYSTORE"

echo ""
echo "==> Upload Key Certificate Fingerprints (for Google Play Console -> App Integrity):"
keytool -list -v \
  -keystore "$ABS_KEYSTORE" \
  -storepass "$STORE_PASS" \
  -alias "$KEY_ALIAS" \
  | grep -E "Alias name:|Owner:|Valid from:|SHA1:|SHA256:" || true

cat <<EOF

==> Keystore created successfully at:
    $ABS_KEYSTORE (mode 600, outside git repo)

==> Export these environment variables before running ./scripts/build-android.sh:

    export QM_KEYSTORE_PATH="$ABS_KEYSTORE"
    export QM_KEY_ALIAS="$KEY_ALIAS"
    export QM_KEYSTORE_PASS='<your-keystore-password>'
    export QM_KEY_PASS='<your-key-password>'
    ./scripts/build-android.sh

IMPORTANT: Back up $ABS_KEYSTORE and its password in a password manager. Never commit keystores to git.
EOF
