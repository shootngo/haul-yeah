#!/usr/bin/env bash
# Create a sideload signing key. Never commit the keystore or passwords.
set -euo pipefail

KEYSTORE_DIR="${HAUL_YEAH_KEYSTORE_DIR:-$HOME/.haul-yeah-signing}"
KEYSTORE_FILE="${HAUL_YEAH_KEYSTORE:-$KEYSTORE_DIR/haul-yeah-release.keystore}"
KEY_ALIAS="${HAUL_YEAH_KEY_ALIAS:-haulyeah}"
PROPS_FILE="$KEYSTORE_DIR/keystore.properties"

mkdir -p "$KEYSTORE_DIR"
chmod 700 "$KEYSTORE_DIR"

if [[ -f "$KEYSTORE_FILE" && -f "$PROPS_FILE" ]]; then
  echo "Keystore already exists: $KEYSTORE_FILE"
  exit 0
fi

PASS="$(python3 -c 'import secrets; print(secrets.token_urlsafe(24))')"

keytool -genkeypair -v \
  -keystore "$KEYSTORE_FILE" \
  -alias "$KEY_ALIAS" \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass "$PASS" -keypass "$PASS" \
  -dname "CN=Haul Yeah, OU=Sideload, O=Haul Yeah, L=Unknown, ST=Unknown, C=US"

cat > "$PROPS_FILE" <<EOF
storePassword=$PASS
keyPassword=$PASS
keyAlias=$KEY_ALIAS
storeFile=$KEYSTORE_FILE
EOF
chmod 600 "$KEYSTORE_FILE" "$PROPS_FILE"

echo "Created $KEYSTORE_FILE"
keytool -list -v -keystore "$KEYSTORE_FILE" -alias "$KEY_ALIAS" -storepass "$PASS" | grep -E 'SHA1:|SHA256:|Alias'
