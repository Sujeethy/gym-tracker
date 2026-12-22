#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ANDROID_SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
PLATFORM_DIR="${PLATFORM_DIR:-$ANDROID_SDK/platforms/android-35}"

if [[ -z "${TOOLS_DIR:-}" ]]; then
	TOOLS_DIR="$(find "$ANDROID_SDK/build-tools" -maxdepth 1 -mindepth 1 -type d -name '35.*' | sort -V | tail -n 1 || true)"
fi

if [[ -z "$TOOLS_DIR" || ! -d "$TOOLS_DIR" ]]; then
	echo "Android Build Tools 35.x not found under $ANDROID_SDK/build-tools (set TOOLS_DIR)." >&2
	exit 1
fi

JAR="$PLATFORM_DIR/android.jar"
if [[ ! -f "$JAR" ]]; then
	echo "Android SDK platform 35 android.jar not found at $JAR (set PLATFORM_DIR)." >&2
	exit 1
fi

OUT_APK="${OUT_APK:-$PWD/IronLog-Rest.apk}"
case "$OUT_APK" in
	/*) ;;
	*) OUT_APK="$PWD/$OUT_APK" ;;
esac

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

cd "$SCRIPT_DIR"

mkdir -p "$WORK/classes" "$WORK/res/drawable"
cp ../public/icons/icon-192.png "$WORK/res/drawable/ironlog.png"

"$TOOLS_DIR/aapt2" compile --dir "$WORK/res" -o "$WORK/assets.zip"
"$TOOLS_DIR/aapt2" link "$WORK/assets.zip" -I "$JAR" --manifest AndroidManifest.xml -o "$WORK/base.apk"

javac --release 8 -encoding UTF-8 -classpath "$JAR" -d "$WORK/classes" Bell.java Rest.java Setup.java
jar cf "$WORK/code.jar" -C "$WORK/classes" .

if [[ -f "$TOOLS_DIR/lib/d8.jar" ]]; then
	java -cp "$TOOLS_DIR/lib/d8.jar" com.android.tools.r8.D8 --min-api 26 --lib "$JAR" --output "$WORK" "$WORK/code.jar"
else
	"$TOOLS_DIR/d8" --min-api 26 --lib "$JAR" --output "$WORK" "$WORK/code.jar"
fi

jar u0Mf "$WORK/base.apk" -C "$WORK" classes.dex
"$TOOLS_DIR/zipalign" -f 4 "$WORK/base.apk" "$WORK/aligned.apk"

ALIAS="${ANDROID_KEY_ALIAS:-rest}"
if [[ -n "${ANDROID_KEYSTORE_BASE64:-}" && -n "${ANDROID_KEYSTORE_PASS:-}" ]]; then
	printf '%s' "$ANDROID_KEYSTORE_BASE64" | tr -d '\r\n' | base64 -d > "$WORK/rest.p12"
	printf '%s' "$ANDROID_KEYSTORE_PASS" > "$WORK/rest.pass"
	chmod 600 "$WORK/rest.p12" "$WORK/rest.pass"
else
	openssl_hex=""
	if command -v openssl >/dev/null 2>&1; then
		openssl_hex="$(openssl rand -hex 16)"
	else
		openssl_hex="$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"
	fi
	printf '%s' "$openssl_hex" > "$WORK/rest.pass"
	chmod 600 "$WORK/rest.pass"
	keytool -genkeypair \
		-alias "$ALIAS" \
		-keystore "$WORK/rest.p12" \
		-storetype PKCS12 \
		-storepass:file "$WORK/rest.pass" \
		-keyalg RSA \
		-keysize 3072 \
		-validity 10000 \
		-dname "CN=IronLog Rest Local"
	chmod 600 "$WORK/rest.p12"
fi

mkdir -p "$(dirname "$OUT_APK")"

if [[ -f "$TOOLS_DIR/lib/apksigner.jar" ]]; then
	APKSIGNER=(java -jar "$TOOLS_DIR/lib/apksigner.jar")
else
	APKSIGNER=("$TOOLS_DIR/apksigner")
fi

"${APKSIGNER[@]}" sign \
	--ks "$WORK/rest.p12" \
	--ks-key-alias "$ALIAS" \
	--ks-pass "file:$WORK/rest.pass" \
	--out "$OUT_APK" \
	"$WORK/aligned.apk"

"${APKSIGNER[@]}" verify --verbose "$OUT_APK"
sha256sum "$OUT_APK"
