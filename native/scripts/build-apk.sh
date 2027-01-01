#!/usr/bin/env bash
# Build a signed release APK for sideloading. Keystore stays out of git.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="$(cd "$ROOT/.." && pwd)"
cd "$ROOT"

export JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-21-openjdk-amd64}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/android-sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"

KEYSTORE_DIR="${HAUL_YEAH_KEYSTORE_DIR:-$HOME/.haul-yeah-signing}"
KEYSTORE_FILE="${HAUL_YEAH_KEYSTORE:-$KEYSTORE_DIR/haul-yeah-release.keystore}"
KEY_ALIAS="${HAUL_YEAH_KEY_ALIAS:-haulyeah}"
PROPS_FILE="$KEYSTORE_DIR/keystore.properties"

mkdir -p "$KEYSTORE_DIR" "$ROOT/dist"

if [[ ! -f "$KEYSTORE_FILE" ]]; then
  echo "No keystore at $KEYSTORE_FILE"
  echo "Run native/scripts/create-keystore.sh first."
  exit 1
fi

if [[ ! -f "$PROPS_FILE" ]]; then
  echo "Missing $PROPS_FILE"
  exit 1
fi

# shellcheck disable=SC1090
source "$PROPS_FILE"

npm run copy-web
python3 "$ROOT/scripts/make-icons.py"
npx cap sync android

# local.properties is gitignored; Gradle needs sdk.dir
printf 'sdk.dir=%s\n' "$ANDROID_HOME" > "$ROOT/android/local.properties"

cd "$ROOT/android"
./gradlew assembleRelease --no-daemon \
  -Pandroid.injected.signing.store.file="$KEYSTORE_FILE" \
  -Pandroid.injected.signing.store.password="$storePassword" \
  -Pandroid.injected.signing.key.alias="$keyAlias" \
  -Pandroid.injected.signing.key.password="$keyPassword"

APK_SRC="$ROOT/android/app/build/outputs/apk/release/app-release.apk"
APK_DST="$ROOT/dist/HaulYeah-1.2.1-release.apk"
cp "$APK_SRC" "$APK_DST"

# Also drop a copy where this cloud agent can hand it off.
if [[ -d /opt/cursor/artifacts ]]; then
  cp "$APK_DST" /opt/cursor/artifacts/HaulYeah-1.2.1-release.apk
fi

echo "Signed APK: $APK_DST"
ls -lh "$APK_DST"
"$ANDROID_HOME/build-tools/36.0.0/apksigner" verify --print-certs "$APK_DST" | head -20
