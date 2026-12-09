#!/bin/bash
# Builds "CC Reader.app" (Mac stand-in for the iPad app) and registers its ccreader:// link.

set -euo pipefail
cd "$(dirname "$0")"

# Settings shared with the iPad app: ../settings.xcconfig, overridden by ../settings.local.xcconfig.
setting () {
  local value="" file line
  for file in ../settings.xcconfig ../settings.local.xcconfig; do
    [ -f "$file" ] || continue
    line=$(grep -E "^[[:space:]]*$1[[:space:]]*=" "$file" | tail -1) && value=$(echo "${line#*=}" | xargs)
  done
  echo "$value"
}
RELAY_HOSTS=$(setting RELAY_HOSTS)
BUNDLE_ID_PREFIX=$(setting BUNDLE_ID_PREFIX)
[ -n "$RELAY_HOSTS" ] || echo "Note: RELAY_HOSTS is empty, so the app accepts only localhost test links."

swift build -c release --product CCReaderMac

APP="../../build/CC Reader.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS"
cp .build/release/CCReaderMac "$APP/Contents/MacOS/CCReader"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleIdentifier</key><string>$BUNDLE_ID_PREFIX.ccreader.mac</string>
	<key>CFBundleName</key><string>CC Reader</string>
	<key>CFBundleExecutable</key><string>CCReader</string>
	<key>CFBundlePackageType</key><string>APPL</string>
	<key>CFBundleShortVersionString</key><string>0.1</string>
	<key>CFBundleVersion</key><string>1</string>
	<key>LSMinimumSystemVersion</key><string>13.0</string>
	<key>NSHighResolutionCapable</key><true/>
	<key>CCRelayHosts</key><string>$RELAY_HOSTS</string>
	<key>CFBundleURLTypes</key>
	<array>
		<dict>
			<key>CFBundleURLName</key><string>$BUNDLE_ID_PREFIX.ccreader</string>
			<key>CFBundleURLSchemes</key><array><string>ccreader</string></array>
		</dict>
	</array>
</dict>
</plist>
PLIST

# CryptoTokenKit only hands out the slot manager to binaries with the smart-card entitlement.
codesign --force --sign - --entitlements ccreader.entitlements "$APP"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$APP"
echo "Built and registered: $(cd "$(dirname "$APP")" && pwd)/CC Reader.app"
